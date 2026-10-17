---
phase: 4
title: "Node-RED persistence writer"
status: pending
priority: P1
effort: "9h"
dependencies: [3]
---

# Phase 4: Node-RED persistence writer (collect + keep_alive → Neon)

## Goal

Persist committed orders, committed inventory cycles, live status beats (keep_alive) and runtime events into Neon. Writes go asynchronously through a durable file outbox, so checkout never waits on the database and a database outage never crashes Node-RED.

## Context

- **Runtime entry point:** `middleware/node-red/data/lib/bulk-orchestration.cjs`, `createRuntime(options)` → `dispatch(msg, g)`.
  - **`apply(t)` (around line 102):** commits a transition with compare-and-swap. It returns `false` when the commit loses.
  - **Orders:** appended inside `apply(t)` at `if(!history.some(o=>o.orderId===t.order.orderId)) { g.set('orders', core.appendOrder(history, t.order)); … }` (around lines 130–131).
  - **Event validation:** the event branch starts at `const p=parsed.payload,check=core.validateEvent(msg.topic,p,allowed),s=states[deviceId];` (around line 172). The `else {` block that follows handles valid events. Inside it:
    - `leaf==='status'` updates `lastSeen` and `statusDiagnostics` (around line 177);
    - `leaf==='inventory'` calls `t=core.applyInventoryCycle(...)` (around line 180).
  - **Logs:** `log(deviceId, event, fields)` returns `{deviceId, event, fields}`. Entries are collected in `logs` and returned as the 4th output.
- **Order object shape:** `{orderId, items:[{sku,name,qty,price,subtotal}], itemCount, totalQty, total, status, ts, deviceId, mode, modeEpoch, sessionId}`. It comes from `checkout-core.cjs applyCheckout` and `cartItems`, plus `inventory-core.cjs:180`.
- **Status beat:**
  - Firmware calls `publishStatus()` every 20 s. The message is published retained (`mqtt_link.cpp`, `publishJson("status", payload, true)`).
  - Node-RED's live subscription receives it with `retain=0`, because the broker connection uses MQTT 3.1.1.
  - **Do not change the firmware retain flag.**
  - Fields: `deviceId, bootId, connectionId, online, mode, modeEpoch, fw, ip, rssi, uptimeS`.
- **Runtime construction:** `settings.js` builds the runtime in `functionGlobalContext.bulkRuntime`.
- **Docker image:** the official image resolves modules installed in `/usr/src/node-red` from `/data` (`bcryptjs` works this way today). Install `pg` there.
- **Isolated system tests:**
  - `tests/helpers/isolated-stack.mjs` starts Mosquitto and Node-RED on a private Docker network, and this phase adds TimescaleDB;
  - `scripts/test-system.mjs` runs all system test files against **one shared stack** with `--test-timeout=30000`.
- **Neon URL in Node:** rewrite `sslmode=require` to `sslmode=verify-full` in memory before passing it to `pg`. The behaviour is identical, and it avoids `pg`'s deprecation warning (verified 2026-10-17).

## Files to Create / Modify

- Modify: `middleware/node-red/Dockerfile`
- Modify: `middleware/docker-compose.yml`
- Create: `middleware/node-red/data/lib/db-writer.cjs`
- Modify: `middleware/node-red/data/lib/bulk-orchestration.cjs`
- Modify: `middleware/node-red/data/settings.js`
- Modify: `.gitignore`
- Modify: `tests/helpers/isolated-stack.mjs`
- Create: `tests/middleware/db-persistence.test.mjs`

## Tasks

### Task 4.1 — Add `pg` to the Node-RED image
- **Target file:** `middleware/node-red/Dockerfile`
- **Steps:**
  1. Append `pg@8.23.1` to the existing `npm install` line, so it ends with `@flowfuse/node-red-dashboard@1.31.0 pg@8.23.1`.
  2. Run `docker compose --env-file .env -f middleware/docker-compose.yml build`.
- **Verify:** `docker run --rm --entrypoint node n18-node-red:local -e "require('pg');console.log('pg ok')"` prints `pg ok`.

### Task 4.2 — Pass the DB settings into the container
- **Target file:** `middleware/docker-compose.yml`, service `node-red`, `environment`.
- **Steps:** add these lines, each with the comment shown:
  ```yaml
      # Neon pooled URL; empty disables persistence (checkout keeps working).
      NEON_DATABASE_URL: ${NEON_DATABASE_URL:-}
      # Upper bound of the writer retry backoff.
      DB_WRITER_MAX_BACKOFF_MS: ${DB_WRITER_MAX_BACKOFF_MS:-60000}
  ```
- **Verify:** `docker compose --env-file .env -f middleware/docker-compose.yml config | grep -c 'NEON_DATABASE_URL\|DB_WRITER_MAX_BACKOFF_MS'` prints `2`. Never print the matching lines.

### Task 4.3 — Implement `db-writer.cjs`
- **Goal:** a non-blocking, idempotent, crash-safe writer.
- **Target file:** `middleware/node-red/data/lib/db-writer.cjs`
- **Interface (exact):** `module.exports = {createWriter, toPgUrl}`.
  - `toPgUrl(url)` returns `url.replace('sslmode=require', 'sslmode=verify-full')`.
  - `createWriter({url, outboxPath, flushMs = 2000, maxBackoffMs = Number(process.env.DB_WRITER_MAX_BACKOFF_MS) || 60000, maxLines = 10000, log = console})` returns:
    - `{order(order, atIso), tagReads(event, atIso), statusBeat(status, atIso), deviceEvent(entry, atIso), flushNow(): Promise<void>, close(): Promise<void>, pending(): number}`.
- **Behaviour:**
  1. **Disabled mode:** if `url` is empty or undefined, return a writer whose methods are no-ops, with `pending()` returning 0. Log `DB_WRITER_DISABLED` once.
  2. **Record:** each enqueue method builds `{id: crypto.randomUUID(), kind, at: atIso, data}`, where `kind` is `order`, `tag_reads`, `heartbeat` or `event`. `id` is the idempotency key:
     - `order_uid` for orders;
     - `event_id` for events.
  3. **Persist on enqueue:** call `fs.mkdirSync(path.dirname(outboxPath), {recursive:true})`, then `fs.appendFileSync(outboxPath, JSON.stringify(record) + '\n')`, then push the record to the in-memory array.
  4. **Single pool:** create one `pg.Pool` lazily, at the first flush, with `{connectionString: toPgUrl(url), max: 2, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000}`. **Immediately** register `pool.on('error', e => log.warn('DB_WRITER_RETRY|reason=' + (e.code || e.name)))`. Without this listener, an idle connection dropped by Neon or Docker crashes Node-RED.
  5. **Timer:** `setInterval(tick, flushMs).unref()`. `tick` returns immediately if a flush is running or if `Date.now() < nextAttemptAt`.
  6. **Flush:**
     - take the first 200 records, as references;
     - `const c = await pool.connect()`, then `BEGIN`;
     - for each record: `SAVEPOINT r`, run its inserts, then `RELEASE SAVEPOINT r`. If an insert throws an error whose `code` starts with `22` or `23` (bad data or a constraint violation):
       - `ROLLBACK TO SAVEPOINT r`;
       - append the record to `outboxPath + '.dead'`;
       - log `DB_WRITER_DEADLETTER|kind=<kind>|code=<code>`;
       - treat the record as done.
     - `COMMIT`, then `c.release()` in `finally`. On error, call `c.release(err)`.
  7. **Inserts.** Every query is parameterised with `$n`; never interpolate values.
     - **order:**
       - `INSERT INTO orders (order_uid, order_id, device_id, session_id, mode, total_qty, total_vnd, created_at) VALUES (...) ON CONFLICT (order_uid) DO NOTHING RETURNING order_uid`, with `created_at = data.ts`. If no row is returned, log `DB_WRITER_ORDER_CONFLICT|order_id=<id>`;
       - for each item: `INSERT INTO order_items (order_uid, sku, name, qty, unit_price_vnd) … ON CONFLICT DO NOTHING`, with `unit_price_vnd = item.price`.
     - **tag_reads:** one row per EPC: `(time = record.at, device_ts = to_timestamp(data.ts), device_id, session_id, cycle, epc, known)`, with `ON CONFLICT DO NOTHING`. `known` comes from the runtime; the writer needs no registry.
     - **heartbeat:** `INSERT INTO device_heartbeat (time, device_id, boot_id, connection_id, rssi, uptime_s, fw) VALUES (record.at, …) ON CONFLICT DO NOTHING`.
     - **event:** `INSERT INTO device_events (time, event_id, device_id, event, detail) VALUES (record.at, record.id, entry.deviceId, entry.event, entry.fields)`, with `ON CONFLICT DO NOTHING`. `detail` is `entry.fields` (JSON).
  8. **Success:**
     - remove the flushed records **by identity**, keeping `r => !flushed.has(r)`, because `maxLines` may drop records during the flush;
     - rewrite the outbox: write `outboxPath + '.tmp'` with the remaining records, then `fs.renameSync` it over the outbox;
     - reset `delay = flushMs`, and set `nextAttemptAt = 0`;
     - log `DB_WRITER_READY` once.
  9. **Connection or timeout error** (any other error): keep the records, log `DB_WRITER_RETRY|reason=<code or name>`, set `delay = Math.min(delay * 2, maxBackoffMs)`, and `nextAttemptAt = Date.now() + delay`. Never log the URL or row data.
  10. **Startup:** load existing outbox lines into memory, skipping malformed lines.
  11. **Overflow:** when memory exceeds `maxLines`, drop the oldest records and log `DB_WRITER_DROPPED|count=<n>`.
- **Verify:** `node -e "const w=require('./middleware/node-red/data/lib/db-writer.cjs').createWriter({url:''});console.log(typeof w.order, w.pending())"` prints `function 0`.

### Task 4.4 — Hook the writer into the runtime, and harden keep_alive
- **Target files:** `middleware/node-red/data/lib/bulk-orchestration.cjs`, `middleware/node-red/data/settings.js`, `.gitignore`
- **Steps:**
  1. In `createRuntime(options={})`, add:
     ```js
     const persist = options.persist || {order(){}, tagReads(){}, statusBeat(){}, deviceEvent(){}};
     const lastUptime = {};  // deviceId -> {bootId, connectionId, uptimeS}
     ```
  2. **Orders:** in `apply(t)`, directly after `g.set('orders', core.appendOrder(history, t.order));`, call `persist.order(t.order, now);`.
  3. **Inventory:** in the `leaf==='inventory'` branch, replace `t=core.applyInventoryCycle(s,p,registry,catalog,now);` so the cycle is persisted **only if its transition commits**. Record a flag and call `persist.tagReads` after `apply(t)` returns `true`:
     ```js
     persist.tagReads({deviceId, sessionId:p.sessionId, cycle:p.cycle, ts:p.ts, epcs:p.epcs.map(epc=>({epc, known:Object.hasOwn(registry,epc)}))}, now);
     ```
     Read the code after the leaf branches to find where `apply(t)` is called for this event, and add the call next to it, guarded by `leaf==='inventory'`. Rejected baskets (unknown EPC) are committed transitions, so they are recorded; replays and stale cycles are not.
  4. **Status (keep_alive), inside `if(p.online===true&&!msg.retain&&p.mode===s.mode&&p.modeEpoch===s.modeEpoch)`:**
     - refresh `lastSeen` and persist only when the beat is new for this boot and connection:
       ```js
       const prev = lastUptime[deviceId];
       const fresh = !prev || prev.bootId!==p.bootId || prev.connectionId!==p.connectionId || p.uptimeS > prev.uptimeS;
       ```
     - when `fresh`: set `lastUptime[deviceId] = {bootId:p.bootId, connectionId:p.connectionId, uptimeS:p.uptimeS}`, update `lastSeen` and `statusDiagnostics` as today, and call `persist.statusBeat(p, now)`;
     - when not fresh: push `log(deviceId,'REJECTED',{reason:'stale-status'})` and do not touch `lastSeen`. This blocks a replayed old status from faking presence.
  5. **Events:** before the final `return [...]` of `dispatch`, add `for (const entry of logs) persist.deviceEvent(entry, now);`.
  6. **`settings.js`:** change `bulkRuntime` to:
     ```js
     bulkRuntime: require('./lib/bulk-orchestration.cjs').createRuntime({
       persist: require('./lib/db-writer.cjs').createWriter({url: process.env.NEON_DATABASE_URL, outboxPath: '/data/outbox/db-outbox.jsonl'}),
     }),
     ```
  7. **`.gitignore`:** add `middleware/node-red/data/outbox/`.
- **Verify:** `npm run test:unit && npm run test:integration` exits 0. Behaviour is unchanged, because `persist` defaults to no-ops and real devices increase `uptimeS`. If an existing test sends two statuses with equal `uptimeS` on one connection and fails, follow the Failure Protocol; do not weaken the check.

### Task 4.5 — Add TimescaleDB to the isolated test stack
- **Target file:** `tests/helpers/isolated-stack.mjs`
- **Steps:**
  1. In `startStack()`, add a third container `${network}-db`:
     - image `timescale/timescaledb:2.24.0-pg18`;
     - env `POSTGRES_PASSWORD=<random hex>`;
     - the stack network, and **no published port**.
  2. Wait for the DB exactly as Phase 3, Task 3.5 does: TCP `pg_isready -h 127.0.0.1` plus `select 1`, with a 60 s deadline.
  3. Run `scripts/db.sh migrate` and `scripts/db.sh seed` with `DB_DOCKER_NETWORK=<network>` and `DB_URL=postgres://postgres:<pw>@<db>:5432/postgres?sslmode=disable`.
  4. Pass to the Node-RED container, through the existing `variables` object:
     - `NEON_DATABASE_URL` set to that in-network URL;
     - `DB_WRITER_MAX_BACKOFF_MS=3000`.
  5. Add to the returned `env`: `TEST_DB_CONTAINER=<db container name>`.
     - Tests query with `docker exec <db> psql -h 127.0.0.1 -U postgres -Atc "<sql>"`. This avoids a host port, which Docker may change after a restart.
     - Export a helper `dbQuery(sql)` from the same module that runs this command and returns trimmed stdout.
  6. Add the db container to the removal list in `stop()`.
- **Verify:** `npm run test:system` exits 0 and prints `# fail 0`. This proves the existing system tests still pass with persistence enabled.

### Task 4.6 — System test for persistence and outage tolerance
- **Target file:** `tests/middleware/db-persistence.test.mjs`
- **Steps:**
  1. Use the existing helpers:
     - `liveDevice` from `tests/helpers/live-device.mjs`, the same way `tests/middleware/middleware-mqtt.test.mjs` does;
     - `connectTester` to capture the `checkout` and `cart` messages;
     - `dbQuery` from Task 4.5.
  2. **Test "persists a checkout":** perform ack → basket with the 5 EPCs → confirm. From the MQTT `checkout` message, read `orderId` and `sessionId`. Poll every 500 ms for up to 15 s until a row exists for that `order_id`, then assert, **scoped to that order and session**:
     - `total_vnd = 1995000`;
     - `select sum(i.qty) from order_items i join orders o using (order_uid) where o.order_id='<orderId>'` = 5;
     - `tag_reads` count for that `session_id` = 10;
     - `device_heartbeat` count for that `boot_id` ≥ 1;
     - `device_events` has an `event = 'SUCCESS'` row.
  3. **Test "survives a DB outage"**, declared with `{timeout: 120000}`:
     - `docker stop` the db container;
     - perform a second checkout and assert the MQTT `checkout` message arrives within 5 s, which proves checkout is not blocked;
     - assert the Node-RED container is still running: `docker inspect -f '{{.State.Running}}' <app>` prints `true`;
     - `docker start` the db container, then wait for `pg_isready` as above;
     - poll for up to 60 s until the second order's `order_id` row exists.
- **Verify:** `node scripts/test-system.mjs tests/middleware/db-persistence.test.mjs` exits 0 and prints `# pass 2`.

### Task 4.7 — Live check against Neon and commit
- **Steps:**
  1. Run `./scripts/middleware.sh down && ./scripts/middleware.sh up`.
  2. Wait 20 s, then run `./scripts/middleware.sh logs 2>&1 | grep -E 'DB_WRITER_(READY|RETRY|DISABLED|DEADLETTER)' | tail -3`.
  3. User action: start the Wokwi simulation in VS Code and leave it running for 60 s.
  4. Run `scripts/db.sh psql -c "select count(*) from device_heartbeat where time > now() - interval '5 minutes'"`.
  5. Run `npm test`.
  6. Run `git add middleware/node-red/Dockerfile middleware/docker-compose.yml middleware/node-red/data/lib/db-writer.cjs middleware/node-red/data/lib/bulk-orchestration.cjs middleware/node-red/data/settings.js .gitignore tests/helpers/isolated-stack.mjs tests/middleware/db-persistence.test.mjs`, then `bash scripts/secret-scan.sh`.
  7. Run `git commit -m "feat(middleware): persist orders, tag reads, status beats and events to Neon"`.
- **Verify:**
  - Step 2 output contains `DB_WRITER_READY`.
  - Step 4 prints a number ≥ 1.
  - Step 5 exits 0.
  - Step 6 prints `SECRET_SCAN_OK`.

## Failure Protocol
If any Verify step does not meet its stated pass condition, STOP this phase.
Do not improvise a fix, retry blindly, or reason around the failure.
Spawn the `kongming` subagent for next-step counsel and pass:
- the phase and task id,
- what you attempted (the steps you ran),
- the exact command and its full output,
- the pass condition it failed to meet.
Apply kongming's guidance, then re-run the Verify step.
If `kongming` cannot be spawned in this environment, STOP and report the same
failure evidence to the user. Never continue by self-reasoning.

## Execution Notes (2026-10-17)

Accepted deviations, each with kongming counsel:
- **Test DB startup:** `tests/helpers/test-db.mjs` starts the throwaway TimescaleDB with `POSTGRES_INITDB_ARGS=--no-sync`, `NO_TS_TUNE=true`, `fsync=off`, `full_page_writes=off`, and waits up to 180 s (plan: 60 s). Docker Desktop startup took 25–195 s with defaults. `synchronous_commit` stays on so committed rows survive the outage test's `docker stop -t 30`.
- **Isolated stack readiness:** waits up to 90 s (plan: 30 s) for HTTP 401 **and** the retained `mode` topic on the test broker, and reports the Node-RED log tail on failure.
- **Fixtures:** `runtimeHarness().ack()` derives `uptimeS` from the mocked clock and `liveDevice.ack()` increments it, matching the firmware. A new integration test proves an equal-uptime replay is rejected as `stale-status`. Production code is unchanged.
- **Writer:** the order insert also runs `INSERT INTO devices … ON CONFLICT DO NOTHING`, so an unseeded device cannot dead-letter its orders.

Verification: `npm test` exit 0 (unit 81, integration 27, db 1, e2e-assert 9, system 13) on an idle host; the run failed under a host load average of ~20 from unrelated applications. Live `DB_WRITER_READY` against Neon confirmed. Task 4.7 step 4 (heartbeat in Neon) waits for the Phase 1 Wokwi run.
