---
title: "Neon TimescaleDB, signed device auth, analytics web app and hardware BOM"
description: "Align the Uniqlo-style Smart Checkout with the lecturer's reference architecture: persistent Neon/TimescaleDB storage, explicit device authentication, a data-analysis web app and a full hardware BOM."
status: completed
priority: P1
effort: 59h
branch: redesign/uniqlo-dayo
tags: [feature, database, auth, frontend, embedded, docs]
blockedBy: []
blocks: []
created: 2026-10-17
---

# Neon TimescaleDB, signed device auth, analytics web app and hardware BOM

## Overview

Extend the working bulk checkout on `redesign/uniqlo-dayo` so every block of the lecturer's reference slide ("Smart Hydroponic Farming — System Design") has a concrete counterpart:

- **Part 1:** device and a full hardware BOM.
- **Part 2:** Node-RED auth, collect, control and keep_alive services.
- **Part 3:** a web app for data representation, DB query and data analysis.
- **Database:** Neon PostgreSQL 18 with TimescaleDB 2.24.

Hardware stays simulated in Wokwi; nothing is purchased.

Source decision record: [brainstorm report](../reports/brainstorm-261017-1436-uniqlo-neon-timescale-auth.md). This plan supersedes two points of that report, both verified against source on 2026-10-17:

1. **keep_alive already exists.** Firmware republishes `status` every 20 s with `rssi` and `uptimeS` (`firmware/src/mqtt_link.cpp:74`). It is published retained, and Node-RED's live subscription receives it with `retain=0` (MQTT 3.1.1). Middleware aborts after 45 s of silence (`bulk-orchestration.cjs:224`). No new heartbeat topic is added. Existing status beats are persisted, and a monotonic `uptimeS` check stops replayed beats from faking presence.
2. **The device auth design is corrected.**
   - HMAC verification needs the shared secret itself, so the DB cannot store only a hash of it.
   - HiveMQ Free has no per-topic ACL, so any key published on MQTT would be readable by every broker client.
   - The design therefore derives a **session key on both ends**, never transmits it, and **signs every uplink**. Node-RED's `auth_result` is MAC'd with the shared secret too, so the handshake authenticates both ends.

## Scope Challenge

- **Existing code reused:**
  - bulk-v1 protocol and its validation (`inventory-core.cjs` `validateEvent`, `parseEventPayload`);
  - the canonical runtime (`bulk-orchestration.cjs` `createRuntime`/`dispatch`);
  - the isolated Docker test stack (`tests/helpers/isolated-stack.mjs`);
  - firmware MQTT link (`firmware/src/mqtt_link.*`);
  - env parsing (`scripts/load-env.sh`);
  - the KLCN Arc component library (`/Users/cena/Documents/IWCM_SPADE_KLCN/frontend/src/components/arc`).
- **Mode:** HARD with `--advice`. Research was completed during brainstorm (Neon docs, DB-Engines ranking, UHF hardware). Scouting was done on firmware, middleware, tests and the reference frontend.
- **Selected scope:** HOLD. Every phase below is in the accepted brainstorm contract.

## Outcome Contract

- **Outcome:** a reviewer can trace each block of the reference slide to running code, a database table or a document, and watch real demo data appear in the analytics web app.
- **Constraints:**
  - bulk-v1 behaviour and the existing tests stay green; the protocol only changes where this plan says so, with tests.
  - No secret enters git, logs or chat.
  - Checkout never waits on Neon.
  - Wokwi simulation only.
  - Node-RED 4.1.15 in Docker; HiveMQ Cloud TLS 8883.
- **Non-goals:**
  - real payment;
  - purchasing hardware;
  - rewriting the realtime customer screen;
  - signing downlinks (residual risk is documented);
  - TimescaleDB compression or continuous aggregates (not available on Neon);
  - deploying the web app publicly.
- **Acceptance:**
  1. `docs/hardware/bom.md` lists specification, standard, type, supplier, link and price for every line, including power, switches and every screw, and the screw counts match the enclosure drawing.
  2. A device without the correct secret cannot get an uplink accepted. System tests prove PASS, FAIL, replay and wrong-MAC cases.
  3. After one live Wokwi demo, Neon contains the order, its order items, the tag reads and status beats for that session.
  4. The web app shows at least three analysis charts read from Neon.
  5. The architecture diagram maps 1:1 onto the reference slide.

## Target Architecture

```mermaid
flowchart LR
  subgraph P1[Part 1 Device ESP32]
    Sel[6 tag selectors = UHF R200 output] --> FW[Firmware]
    IR[Place Basket IR] --> FW
    BTN[Confirm] --> FW
    FW --> ACT[LCD / LED / buzzer]
  end
  subgraph BR[HiveMQ Cloud TLS]
    T1[auth / auth_result]
    T2[inventory / sensor / rfid  signed]
    T3[mode / display / command]
    T4[status = keep_alive]
  end
  subgraph P2[Part 2 Node-RED services]
    AUTH[auth service]
    COL[collect service]
    CTL[control service]
    KA[keep_alive service]
    DBW[db writer + outbox]
  end
  subgraph P3[Part 3 Web]
    NRD[Node-RED Dashboard: live checkout + operations]
    WEB[Next.js analytics app]
  end
  DB[(Neon Postgres 18 + TimescaleDB)]
  FW <--> T1 <--> AUTH
  FW --> T2 --> COL
  CTL --> T3 --> FW
  FW --> T4 --> KA
  COL --> DBW
  KA --> DBW
  AUTH --> DBW
  DBW --> DB
  AUTH -. devices registry .-> DB
  WEB --> DB
  COL --> NRD
```

## Phases

| # | Phase | Effort | Depends on | Status |
|---|---|---|---|---|
| 1 | [Live Wokwi baseline](./phase-01-live-wokwi-baseline.md) | 1h | — | Done |
| 2 | [Hardware BOM and enclosure design](./phase-02-hardware-bom-and-enclosure.md) | 8h | — | Done |
| 3 | [Neon schema and DB tooling](./phase-03-neon-schema-and-db-tooling.md) | 5h | — | Done |
| 4 | [Node-RED persistence writer](./phase-04-nodered-persistence-writer.md) | 9h | 3 | Done |
| 5 | [Signed device authentication](./phase-05-signed-device-auth.md) | 16h | 1, 4 | Done |
| 6 | [Analytics web app](./phase-06-analytics-web-app.md) | 14h | 3, 4 | Done |
| 7 | [Architecture docs and final evidence](./phase-07-architecture-docs-and-evidence.md) | 6h | 2, 5, 6 | Done |

Phases 2 and 3 are independent and may run in either order. Phase 5 must not start until Phase 1 has passed. Phase 6 may run before Phase 5, because it seeds its own test data. Never run Phases 5 and 6 in parallel: both edit `.env.example`, `package.json` and `.gitignore`.

## Environment Variables (new)

| Name | Consumer | Notes |
|---|---|---|
| `NEON_DATABASE_URL` | Node-RED container, `scripts/db.sh`, web app | Already present in `.env` (pooled, sslmode=require). Read only via `scripts/load-env.sh`. **Never** `source .env` directly: the URL contains `&`. |
| `DEVICE_AUTH_SECRET` | firmware build flag, Node-RED container | 64 lowercase hex characters (32 random bytes). Generated in Phase 5. |
| `DEVICE_REGISTRY_REFRESH_MS` | Node-RED container | Default 600000. Neon is only queried while the device is active, which keeps Free compute asleep. Tests use 1000. |
| `DB_WRITER_MAX_BACKOFF_MS` | Node-RED container | Upper bound of the writer retry backoff. Default 60000; tests use 3000. |
| `WEB_SESSION_SECRET` | web app | 64 hex characters; signs the session cookie. The web app logs in with the existing `DASHBOARD_USER` / `DASHBOARD_HASH`. |

## Success Criteria

- [x] All seven phases are completed with their Verify steps passing.
- [x] `npm test` exits 0. It runs the unit, integration, e2e-assert and system suites, including the new DB and auth system tests.
- [x] Firmware build exits 0.
- [x] Live Wokwi evidence of one signed bulk checkout is stored under `evidence/w09-*`, and the matching rows are visible in Neon.

## Risks

| Risk | Mitigation |
|---|---|
| The Wokwi CLI cloud runs slower than real time and drops MQTT keepalive (seen on 2026-10-17) | Live checks run in VS Code Wokwi (real time). The CLI is optional and its minutes are recorded in `docs/decisions/connectivity-spike.md`. |
| Neon Free compute suspends after 5 min idle, so the first query is slow | Writes go through the outbox asynchronously, and checkout never awaits them. The web app shows a loading state. |
| Neon Free allows only 100 CU-hours a month | The registry polls only while the device is active, every 10 min. Stop the middleware when not demoing. |
| A database outage could crash Node-RED through an unhandled `pg` pool `'error'` event | Every `pg.Pool` registers an `'error'` listener. The outage is covered by a system test. |
| The auth change touches every uplink and many test fixtures | Signing lives in one C++ helper and one CJS helper. Fixtures sign through one test helper. Phase 5 is gated by the full `npm test`. |
| The UHF band legality in Vietnam is unverified | Phase 2, task 2.1 resolves it from the official circular before choosing the module variant. |

## Validation Log

### Session 1 — 2026-10-17 (advisory red-team by kongming)

Verdict before fixes: **ready-after-fixes** (5 critical, 8 high, 11 medium, 10 low). All findings were applied to the phase files:

- **Critical:**
  - C1: `pg.Pool` `'error'` listener → Tasks 4.3 and 5.3.
  - C2: the outage test → `{timeout:120000}`, `DB_WRITER_MAX_BACKOFF_MS=3000`, queries via `docker exec` (Tasks 4.5 and 4.6).
  - C3: the disabled-device test restores state in `finally` (Task 5.7).
  - C4: `publishRaw`, `live-device.mjs` signs, the replay test uses the same wire text, and `runtimeHarness` auto-signs (Task 5.6).
  - C5: all 7 Radix packages pinned (Task 6.1).
- **High:**
  - H1: TCP `pg_isready` plus `select 1`.
  - H2: per-record SAVEPOINT plus a dead-letter file.
  - H3: `T0` kept in `evidence/tmp/t0`.
  - H4: explicit `git add`, then the secret scan, then commit.
  - H5: auth validation before the `bad-clock` check, plus a `bad-request` reply.
  - H6: monotonic `uptimeS`.
  - H7: `order_uid uuid` primary key.
  - H8: registry poll every 600 s, and only while the device is active.
- **Medium:**
  - M1: server time for `tag_reads`, persisted only after a commit.
  - M2: writer backoff and removal by identity.
  - M3: scoped assertions.
  - M4: Vietnam-time day buckets.
  - M5: server-side order check in live verifies.
  - M6: legacy Wokwi scenarios declared historical.
  - M7: stop the web app by port owner.
  - M8: import-free `session-token.ts`.
  - M9: the user runs the screenshot script.
  - M10: `PG_OK` check.
  - M11: logic-level column in the BOM.
- **Low:** topic labels, retain wording, shared-secret wording, the RFC 4231 vector, the 74-byte codec guard, the server MAC on `auth_result`, `DB_TARGET` output, `ORDER BY` outside views, the screw-count script.

### Verification Results
- Claims checked: 14 (orchestrator) plus a full code read by kongming.
- Verified: 14 | Failed: 0 | Unverified: 0.
  - `cfg_hivemq` id exists.
  - `middleware.sh status` is `docker compose ps`.
  - `cartItems` keys are `{sku,name,qty,price,subtotal}`.
  - The `timescale/timescaledb:2.24.0-pg18` tag exists.
  - `pg` is 8.23.1 and `bcryptjs` is 3.0.3.
  - The KLCN lockfile versions are pinned in Task 6.1.
  - The `mqtt in` datatype is `utf8`.
  - NTP exists (`configTime`).
  - The status publish is retained.
  - `validateEvent` uses exact field lists.
  - `liveDevice` is used by the middleware, telegram and dashboard system tests.
  - The RFC 4231 test case 2 digest was recomputed.
  - Node `pg` connects to Neon (`PG_OK`). The URL contains `channel_binding`.
  - The Neon probe left no tables (it rolled back).
- Tier: Full (7 phases).

### Session 2 — 2026-10-17 (user decisions)
- Web app login: **shared with the Node-RED Dashboard** (`DASHBOARD_USER`/`DASHBOARD_HASH`). `WEB_USER`/`WEB_HASH` were removed from Phases 6 and 7 and from the env table.
- Phase order: **5 before 6**, unchanged.

### Whole-Plan Consistency Sweep
- Searched all plan files for these stale terms: `auth/request`, `non-retained status`, `per-device secret`, `session.ts`, `pkill`, an unpersisted `$T0`, `WEB_USER`, `WEB_HASH`, `order_items` joined by `order_id`. No stale occurrence remains.
- `ak plan validate` reports `[OK]`.
