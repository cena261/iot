---
phase: 4
title: "W5 middleware"
status: completed
priority: P1
effort: "4h"
dependencies: [3]
branch: week-05
---

# Phase 4: W5 middleware (Node-RED automation engine)

<!-- Updated: Red-team 2026-09-21 - checkout-core.cjs, committed flows_cred.json with placeholders (credentialSecret false), device-clock duplicate rule, lastScan reset, env allowlist, mandatory auth, single-instance guard, sys status topic, retained-aware test helper, global history, exact npm scripts, --clear-cart, correct bcrypt command -->
<!-- Updated: 2026-09-21 - explicit display holdMs per type (firmware treats a missing holdMs as 0 and returns to READY at once), offline screen clears the remote hold, runtime check that only cart is retained -->

## Goal

Node-RED 4.1 runs in Docker (one instance for the whole team, on the demo machine), connects to HiveMQ Cloud, owns the Product DB, per-device carts, totals, the unknown-UID and duplicate-scan rules, checkout with order IDs, and an event log, and publishes `display` commands back to the device. The ESP32 becomes a thin edge node.

## Workbook W5 row

3h flows/rules; 2h threshold/scheduler/state; 1h logging. Deliverables: middleware flow export, ≥1 automation rule, log/event history, command sent back down. Condition: middleware must process, not only forward.

## Architecture

```
mqtt in smartcheckout/+/rfid ──┐
mqtt in smartcheckout/+/sensor ├─► validate ► [checkout-core.cjs] ──► mqtt out display / cart / checkout / alert
mqtt in smartcheckout/+/request┘
inject(once) ► file in /data/products.json ► json ► global.products
every publish point ─► log line ─► file /data/logs/events.jsonl + global.history[deviceId] (memory store, last 50)
on broker connect ─► retained smartcheckout/sys/middleware/status {online, instance, host}
```

- Pure logic lives in `middleware/node-red/data/lib/checkout-core.cjs` (CommonJS, `.cjs` so the repo-root `"type":"module"` cannot change how it loads). `settings.js`: `functionGlobalContext: { checkoutCore: require('./lib/checkout-core.cjs') }`; Function nodes call `global.get('checkoutCore')`.
- State: `global.carts[deviceId] = { items: { [sku]: {sku,name,price,qty} }, state: 'IDLE'|'SCANNING', lastScan: { [uid]: deviceMs }, updatedAt }` in the default `localfilesystem` store (plain objects only). `global.orderSeq = {date, n}` in `localfilesystem`. `global.history` and `global.deviceOnline` in the `memory` store.
- Duplicate rule: window 2000 ms per device+UID measured on the device clock (`payload.ms`), so network latency cannot change the result; falls back to Node-RED receive time only when `ms` is missing. A blocked scan does not refresh the timestamp. `clearCart` and a successful checkout reset `lastScan` (same as W3 `clearCart`).
- Credentials: mqtt-broker `user`/`password` fields hold `${HIVEMQ_NODERED_USER}` / `${HIVEMQ_NODERED_PASS}` (env substitution on credentials confirmed in Node-RED 4.1.15 source). `settings.js` sets `credentialSecret: false`, so `flows_cred.json` stores only these placeholders in plain text and is committed; any real secret typed into the editor would be caught by `scripts/secret-scan.sh`.
- Container env: `docker-compose.yml` uses an `environment:` allowlist (no `env_file`), fed from the repo `.env` via `docker compose --env-file "$REPO_ROOT/.env"` (wrapped by `scripts/middleware.sh`): `HIVEMQ_HOST`, `HIVEMQ_NODERED_USER`, `HIVEMQ_NODERED_PASS`, `NODE_RED_ADMIN_USER`, `NODE_RED_ADMIN_HASH`, `NODE_RED_INSTANCE`, `DEVICE_ID`, `TZ=Asia/Ho_Chi_Minh`.
- Auth is mandatory: `settings.js` throws at startup if `NODE_RED_ADMIN_USER` or `NODE_RED_ADMIN_HASH` is empty.
- Single instance: client id `n18-nodered-${NODE_RED_INSTANCE}`; `restart: "no"`; the retained sys status carries `instance`; `scripts/middleware.sh up` refuses to start if the retained sys status says `online:true` with a different instance.
- LCD money format `TOTAL 30,000` (≤ 16 chars); dashboard `30.000 đ`.

### `checkout-core.cjs` API (exact exports)

| Function | Input | Output |
|---|---|---|
| `applyScan(cart, uid, products, eventMs)` | cart or undefined, UID, products `{uid: {sku,name,price}}`, device ms | `{ cart, result: 'ADDED'|'DUPLICATE'|'UNKNOWN', product?, display, alert? }` (display `holdMs`: `PRODUCT_ADDED` 10000 so the running total stays visible, `DUPLICATE`/`UNKNOWN_ITEM` 3000) |
| `applyCheckout(cart, orderId, nowIso)` | cart, preallocated id, time | `{ cart, result: 'SUCCESS'|'EMPTY', order?, display, alert? }` (success resets items, `lastScan`, state `IDLE`; display `CHECKOUT_OK` `holdMs 3000`) |
| `clearCart(cart)` | cart | `{ cart, display }` (resets items and `lastScan`; display `CART_CLEARED` `holdMs 1500`) |
| `cartView(deviceId, cart, nowIso)` | cart | payload for `cart` |
| `nextOrderId(seqState, dateYmd)` | `{date, n}` | `{ seqState, orderId: 'ORD-YYYYMMDD-NNNN' }` |
| `formatVnd(n)` / `lcdTotal(n)` | integer | `30.000 đ` / `TOTAL 30,000` |
| `validateEvent(topic, payload)` | topic, parsed JSON (or null) | `{ ok, deviceId, leaf, reason? }` — rejects null/empty payload, deviceId `sys`, UID not 8–14 uppercase hex, topic/payload deviceId mismatch |
| `logLine(deviceId, event, fields, nowIso)` | | `{ts, deviceId, event, ...fields}` |

## File inventory

| Action | Path | Notes |
|---|---|---|
| Create | `middleware/docker-compose.yml` | service `node-red`, build `./node-red`, `environment:` allowlist, ports `127.0.0.1:1880:1880`, volume `./node-red/data:/data`, `restart: "no"` |
| Create | `middleware/node-red/Dockerfile` | `FROM nodered/node-red:4.1.15-22` (tag verified on Docker Hub) |
| Create | `middleware/node-red/data/settings.js` | flowFile `flows.json`, `credentialSecret: false`, contextStorage `{default: localfilesystem, memory: memory}`, functionGlobalContext, mandatory adminAuth, `editorTheme.projects.enabled=false` |
| Create | `middleware/node-red/data/package.json` | `{"name":"n18-node-red-data","private":true}` (no `type` field; Node-RED expects it in userDir) |
| Create | `middleware/node-red/data/flows.json`, `middleware/node-red/data/flows_cred.json` | tabs "Ingest", "Checkout logic", "Logging"; creds = placeholders only |
| Create | `middleware/node-red/data/products.json` | 5 SKUs keyed by UID (W3 catalog) |
| Create | `middleware/node-red/data/lib/checkout-core.cjs` | pure logic |
| Create | `package.json` (repo root) | `"type":"module"`, devDependency `mqtt` (exact current 5.x), scripts below |
| Create | `package-lock.json` | from `npm install` |
| Create | `tests/unit/checkout-core.test.mjs` | node:test, loads the module via `createRequire` |
| Create | `tests/helpers/mqtt-client.mjs` | tester creds + CA; `waitFor(topicPattern, predicate, timeoutMs)` ignores messages with `retain=true` unless asked |
| Create | `tests/middleware/middleware-mqtt.test.mjs` | black-box over HiveMQ, device `test01` |
| Modify | `scripts/test-firmware.sh` | implement `--clear-cart` (publishes `request clear` for `$DEVICE_ID` via `mosquitto_pub` and waits for a live `display CART_CLEARED` with `mosquitto_sub -C 1 -W 10`) |
| Create | `scripts/middleware.sh` | `up|down|logs|status`; `docker compose --env-file "$REPO_ROOT/.env" -f "$REPO_ROOT/middleware/docker-compose.yml" …`; single-instance preflight |
| Modify | `.env.example` | add `NODE_RED_INSTANCE=`, `NODE_RED_ADMIN_USER=admin`, `NODE_RED_ADMIN_HASH=`, `NODE_RED_ADMIN_PASS=` |
| Modify | `docs/setup-guide.md` | section "Node-RED" with the working hash command |
| Modify | `firmware/src/main.cpp` | remove catalog/cart/duplicate/checkout; thin edge; `FW_VERSION "w05"` |
| Delete | `firmware/tests/checkout.test.yaml` | W3-local scenario (kept on `week-03`) |
| Create | `firmware/tests/w05-middleware.test.yaml` | device ↔ Node-RED round trip |
| Create | `docs/node-red-flow.md` | flow explanation, rules, state, "Khác biệt so với hướng dẫn" |
| Create | `docs/weekly/week-05.md` | weekly report |
| Modify | `README.md` | week-05 row; quick start `./scripts/middleware.sh up && ./scripts/test-firmware.sh --clear-cart tests/w05-middleware.test.yaml` |

npm scripts (exact): `"test:unit": "node --test --test-reporter=tap \"tests/unit/**/*.test.mjs\""`, `"test:middleware": "node --env-file=.env --test --test-reporter=tap \"tests/middleware/**/*.test.mjs\""`. (Node 24 treats a bare directory argument as a module path, so the scripts pass a glob that `node --test` expands itself; the TAP reporter prints the `# fail 0` line the Verify steps check.)

## Tasks

### Task 4.0 — Pre-phase scout
- **Steps:** `git switch week-04 && git switch -c week-05`; re-read `docs/mqtt-topics.md`; `docker info --format '{{.ServerVersion}}'`.
- **Verify:** branch is `week-05`; docker prints a version; `./scripts/mqtt-smoke.sh` prints `MQTT_SMOKE_OK`.

### Task 4.1 — Setup-guide section and USER ACTION GATE: Node-RED admin
- **Steps:**
  1. Add the Node-RED keys to `.env.example`. Add a setup-guide section: choose a password (charset `A-Za-z0-9_-`), hash it with `docker run --rm -it --entrypoint npx nodered/node-red:4.1.15-22 node-red admin hash-pw`, put the plaintext in `NODE_RED_ADMIN_PASS` and the hash (single-quoted) in `NODE_RED_ADMIN_HASH`; set `NODE_RED_INSTANCE` to a short machine name (e.g. `demo-mac`).
  2. Self-check the command non-interactively: `printf 'probe-pass\n' | docker run --rm -i --entrypoint npx nodered/node-red:4.1.15-22 node-red admin hash-pw` → output contains a string matching `\$2[aby]\$`.
  3. Ask the user to fill the keys and reply "done" (no values in chat).
- **Verify:** step 2 output matches `\$2[aby]\$`; `grep -Eq '^NODE_RED_ADMIN_HASH=.\$2[aby]\$' .env && grep -Eq '^NODE_RED_ADMIN_PASS=[A-Za-z0-9_-]{8,}$' .env && grep -Eq '^NODE_RED_INSTANCE=[A-Za-z0-9_-]+$' .env && echo NR_ENV_OK` prints `NR_ENV_OK`.

### Task 4.2 — Pure logic + unit tests (test-first)
- **Target files:** `middleware/node-red/data/lib/checkout-core.cjs`, `tests/unit/checkout-core.test.mjs`, `package.json`, `package-lock.json`.
- **Steps:**
  1. Write `package.json` with the exact scripts; `npm install --save-dev mqtt@<exact 5.x>`.
  2. Unit tests first: add known (total 10000, `PRODUCT_ADDED`, line2 `TOTAL 10,000`, `name/price/total` present); same UID at eventMs +300 → `DUPLICATE`, total unchanged, alert `DUPLICATE_SCAN`; same UID at +2200 → qty 2; blocked duplicate does not refresh the timestamp (+1500 blocked, +2100 from first accepted); unknown → `UNKNOWN`, alert `UNKNOWN_UID`; Coca+Oreo+Milk → 30000; `clearCart` then same UID at +100 → `ADDED` (lastScan reset); checkout empty → `EMPTY`, alert `EMPTY_CART`, display `holdMs 3000`; checkout non-empty → `SUCCESS`, order has items/itemCount/totalQty/total, cart empty, state `IDLE`, `holdMs 3000`; `nextOrderId` increments and resets on a new date; `validateEvent` rejects null payload, `sys`, lowercase/short UID, topic/payload mismatch; `lcdTotal(30000)` = `TOTAL 30,000`; all display lines ≤ 16 chars; every display has an integer `holdMs` > 0 and ≤ 10000.
  3. Run → fails (module missing). Implement `checkout-core.cjs`.
- **Verify:** red: `npm run test:unit` exits non-zero before implementation (expected). Green: `npm run test:unit` exits 0 and prints `# fail 0`.

### Task 4.3 — Node-RED container and settings
- **Target files:** `middleware/docker-compose.yml`, `middleware/node-red/Dockerfile`, `middleware/node-red/data/settings.js`, `middleware/node-red/data/package.json`, `middleware/node-red/data/products.json`, `scripts/middleware.sh`.
- **Steps:** write files per Architecture; `./scripts/middleware.sh up` (build + start).
- **Verify:** `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:1880/` prints `200`; `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:1880/flows` prints `401`; `docker compose --env-file .env -f middleware/docker-compose.yml exec -T node-red node -e "process.exit(/^\\\$2[aby]\\\$/.test(process.env.NODE_RED_ADMIN_HASH||'')?0:1)"; echo "hash_exit=$?"` prints `hash_exit=0`; `docker compose --env-file .env -f middleware/docker-compose.yml exec -T node-red sh -c 'test -z "$HIVEMQ_TESTER_PASS" && test -z "$HIVEMQ_DEVICE_PASS" && echo ALLOWLIST_OK'` prints `ALLOWLIST_OK`.

### Task 4.4 — Flows
- **Target files:** `middleware/node-red/data/flows.json`, `middleware/node-red/data/flows_cred.json`.
- **Steps:**
  1. One `mqtt-broker` config node: server `${HIVEMQ_HOST}`, port 8883, TLS on (`tls-config`, verify server cert; if the handshake fails use CA file `/data/certs/isrgrootx1.pem` copied from `certs/`), client id `${NODE_RED_CLIENT_ID}` (compose sets `n18-nodered-${NODE_RED_INSTANCE}`; Node-RED substitutes only whole-value `${VAR}` properties), username `${HIVEMQ_NODERED_USER}`, password `${HIVEMQ_NODERED_PASS}`, no broker birth message (it would race the announce below and drop `instance`), close and will `{"online":false}` retained. A broker-connected status node triggers a function that is the only publisher of the retained `{"online":true,"instance":env.get('NODE_RED_INSTANCE'),"host":env.get('HOSTNAME')}` on the same topic.
  2. "Ingest": `mqtt in` `smartcheckout/+/rfid`, `smartcheckout/+/sensor`, `smartcheckout/+/request` (QoS 1, parsed JSON) → function "validate" → switch → link-out "scan" / "checkout-request" / "clear-request".
  3. "Checkout logic": link-in "scan" → function "apply scan" (`global.carts`, `global.products`) → one `mqtt out` with dynamic `msg.topic` for `display`, `cart` (retain true), `alert`. Link-in "checkout-request" (button sensor or `request checkout`) → "apply checkout" (allocates order id, publishes `checkout`, `display`, `cart`, alert on empty). Link-in "clear-request" → "clear cart".
  4. Product DB loader: inject (once, 0.5 s) → file-in `/data/products.json` → json → `global.products`.
  5. "Logging": link-in from every publish point → function `logLine` → file append `/data/logs/events.jsonl` (create dirs) and `global.history[deviceId]` ring buffer (memory store, last 50).
  6. Commit both `flows.json` and `flows_cred.json` as saved by the editor.
- **Verify:** `./scripts/middleware.sh logs | grep -c 'Connected to broker'` prints ≥ 1; `grep -c 'HIVEMQ_NODERED_USER' middleware/node-red/data/flows_cred.json` prints ≥ 1 (placeholder stored, no real value). The fresh-clone check runs in Task 4.7 after the commit.

### Task 4.5 — Middleware black-box tests over HiveMQ (device `test01`)
- **Target files:** `tests/helpers/mqtt-client.mjs`, `tests/middleware/middleware-mqtt.test.mjs`.
- **Steps:** before each test publish `request {"action":"clear"}` for `test01` and wait for a live (non-retained) `display` `CART_CLEARED`. Every scan payload carries explicit `ms` so duplicate timing is deterministic. Cases: known scan (`ms` 1000) → `display PRODUCT_ADDED` within 8 s and live `cart.total 10000`; same UID `ms` 1300 → `DUPLICATE` + alert `DUPLICATE_SCAN`; same UID `ms` 3300 → qty 2; unknown → `UNKNOWN_ITEM` + `UNKNOWN_UID`; guide scenario → `cart.total 30000`; `sensor button confirm` → `checkout.status SUCCESS`, `orderId` matches `/^ORD-\d{8}-\d{4}$/`, then live `cart.totalQty 0`; confirm on empty → `EMPTY_CART` display + alert; invalid UID `zz` → no display within 2 s; across the whole run no `display` or `alert` message arrives with `retain=true` (only `cart` is retained); retained sys status has `instance` equal to `process.env.NODE_RED_INSTANCE`.
- **Verify:** `npm run test:middleware` exits 0 and prints `# fail 0`.

### Task 4.6 — Thin firmware + round-trip scenario
- **Target files:** `firmware/src/main.cpp`, `firmware/tests/w05-middleware.test.yaml`, `scripts/test-firmware.sh` (`--clear-cart`).
- **Steps:**
  1. Remove `PRODUCTS`, cart, `isDuplicate`, `addProduct`, local `handleCheckout`. Keep RFID read + UID normalization + Wokwi NFC canonicalization, debounced Confirm, IR input, display rendering, feedback timers.
  2. MQTT disconnected → a scan shows `OFFLINE`/`PLEASE WAIT`, red LED + error beep, prints `SCAN_REJECTED|reason=offline|`, nothing queued. Like every local screen, the offline screen clears `remoteDisplayActive`.
  3. Implement `--clear-cart` in `scripts/test-firmware.sh`.
  4. Scenario: `MQTT_OK|reconnects=0|`; card 0 → `RX|display|type=PRODUCT_ADDED|line1=Coca Cola|line2=TOTAL 10,000|`; card 1 → `…line2=TOTAL 22,000|`; card 5 → `RX|display|type=UNKNOWN_ITEM|`; Confirm → `RX|display|type=CHECKOUT_OK|`; Confirm → `RX|display|type=EMPTY_CART|`.
- **Verify:** `./scripts/test-firmware.sh --clear-cart tests/w05-middleware.test.yaml` prints `TEST_FIRMWARE_OK|scenario=tests/w05-middleware.test.yaml`.

### Task 4.7 — Docs, evidence, commit, push
- **Steps:** `docs/node-red-flow.md` (Vietnamese: từng nhóm node, rule unknown/duplicate/checkout, cấu trúc state, vì sao logic ở middleware, "Khác biệt so với hướng dẫn"); `grep '"deviceId":"checkout01"' middleware/node-red/data/logs/events.jsonl | tail -20 > evidence/w05-events-sample.jsonl`; `docs/weekly/week-05.md`; README; `git add -A` → `./scripts/secret-scan.sh` → commits `feat(middleware): add Node-RED cart and checkout engine`, `refactor(firmware): make device a thin MQTT edge node`, `test: add middleware unit and MQTT black-box tests`, `docs: explain middleware flow and week 5 report`; fresh-clone check (below); `git push -u origin week-05`.
- **Fresh-clone check (run after the commits, before push):**
  ```bash
  ./scripts/middleware.sh down
  rm -rf "$SCRATCH/fresh" && git clone -q --branch week-05 . "$SCRATCH/fresh" && cp .env "$SCRATCH/fresh/"
  (cd "$SCRATCH/fresh" && ./scripts/middleware.sh up && sleep 20 && ./scripts/middleware.sh logs | grep -c 'Connected to broker'; ./scripts/middleware.sh down)
  ./scripts/middleware.sh up
  ```
- **Verify:** the fresh clone prints a count ≥ 1; `./scripts/secret-scan.sh` prints `SECRET_SCAN_OK`; `test -s evidence/w05-events-sample.jsonl && grep -c test01 evidence/w05-events-sample.jsonl` prints `0`; `git ls-remote --heads origin week-05` prints one line.

## Test scenario matrix

| Priority | Scenario | Test |
|---|---|---|
| Critical | lookup + cart + total (guide 30,000 VND) | unit + black-box |
| Critical | unknown UID, duplicate on device clock, lastScan reset | unit + black-box |
| Critical | checkout with order id; empty-cart rejection | unit + black-box + Wokwi |
| Critical | fresh clone connects (committed placeholders) | Task 4.4 |
| High | single-instance guard; env allowlist; auth mandatory | Task 4.3, 4.5 |
| High | state survives restart | manual: `down && up`, cart retained |

## Dependency map

- Needs phase 3. Blocks phase 5.

## Risks

- The editor rewrites `flows.json` formatting; commit what it saves.
- Wokwi runs this phase: 1.

## Security

- Localhost-only port, mandatory adminAuth, env allowlist, placeholders only in committed credential file.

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
