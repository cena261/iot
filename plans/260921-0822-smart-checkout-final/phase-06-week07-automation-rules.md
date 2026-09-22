---
phase: 6
title: "W7 automation rules and abnormal scenarios"
status: completed
priority: P1
effort: "3h"
dependencies: [5]
branch: week-07
---

# Phase 6: W7 automation rules and abnormal scenarios

<!-- Updated: Red-team 2026-09-21 - R5 prev-undefined and retained semantics, memory-store deviceOnline, sys topic excluded by level, PIR timing attrs + edge proof, no-timeout via --fail-text, E1 6000 ms, guide state machine mapping, TC10/TC11 marked manual -->
<!-- Updated: 2026-09-21 - R4 timer waits 10 s of Node-RED time (5 s rule + 5 s network margin): in Wokwi the tag message reached Node-RED 5.2 s after IR although the device read it 1 s after IR, so a 5 s wall-clock timer raised a false TAG_TIMEOUT (user chose this over a device-side timer). R5 adds the first-ever-online row. The tag-cancel scenario ends after the 12 s wait: with the Confirm/CHECKOUT_OK tail, a slow Wokwi Cloud run (≈2.4× real time) let HiveMQ drop the idle device (keepalive runs on simulated time, broker grace on wall time), so checkout is proven by w05 and the black-box tests instead. Keepalive stays 15 s (raising it cannot help while the slowdown exceeds 1.5× and would delay offline alerts). -->

## Goal

Add the remaining automation and fault handling so the system has six middleware rules and two device-side protections, each with test evidence: IR/PIR tag timeout, device offline (LWT), abandoned-cart scheduler, and a device-side "no response" timeout when the middleware is down.

## Workbook W7 row

3h more automation; 2h abnormal/error scenarios; 1h test timeout/threshold/scheduler/state machine. Deliverable: ≥2 automation rules + ≥1 abnormal/alert scenario + test evidence. Manual on/off only is not accepted.

## Rule inventory after this phase

| # | Rule | Where | Trigger → Action |
|---|---|---|---|
| R1 | Unknown UID | Node-RED | UID not in Product DB → `UNKNOWN_ITEM` display, `UNKNOWN_UID` alert, total unchanged (phase 4) |
| R2 | Duplicate scan | Node-RED | same UID < 2000 ms on the device clock → `DUPLICATE` display, `DUPLICATE_SCAN` alert (phase 4) |
| R3 | Checkout validation | Node-RED | confirm on empty cart → `EMPTY_CART`; non-empty → order + `CHECKOUT_OK` + reset (phase 4) |
| R4 | Tag timeout | Node-RED | `sensor ir=1` and no validated `rfid` from the same device within 5000 ms (Node-RED timer 10 s: 5 s rule + 5 s network margin) → `TAG_TIMEOUT` display (`TAG NOT FOUND`/`SCAN AGAIN`), alert |
| R5 | Device offline | Node-RED | live (non-retained) `status online=false` (LWT) → `DEVICE_OFFLINE` alert, dashboard offline; live `online=true` after offline → `DEVICE_ONLINE` log line only |
| R6 | Abandoned cart | Node-RED scheduler | cart `SCANNING` and no activity for `CART_IDLE_TIMEOUT_S` (default 300) → clear, `CART_ABANDONED` alert, `CART_CLEARED` display |
| E1 | No response | ESP32 | after publishing `rfid` or `button`, no `display` within 6000 ms → LCD `NO RESPONSE`/`CHECK SERVER`, red LED, serial `NO_RESPONSE|after=<rfid|button>|` (6000 ms > the 4000 ms E2E latency ceiling in phase 7) |
| E2 | Offline scan | ESP32 | MQTT down → scan rejected locally (phase 4) |

R5 semantics (exact): `deviceStatusEvent(prevOnline, status, retained)` → if `retained` is true: record state only, no alert (prevents stale LWT alerts on every Node-RED restart); else if `status.online === false` and `prevOnline !== false` → `DEVICE_OFFLINE`; else if `status.online === true` and `prevOnline === false` → `DEVICE_ONLINE` (log); else nothing. Live LWTs arrive with retain flag 0 to existing subscribers, so real offline events still alert. `global.deviceOnline` lives in the `memory` store. `smartcheckout/+/status` never matches `smartcheckout/sys/middleware/status` (different level count).

State machine (document in `docs/node-red-flow.md`, mapped to the guide section 8): cart state `IDLE → SCANNING` (first item) → `SCANNING` (more items) → checkout → `SUCCESS` (display hold 3000 ms, cart state back to `IDLE`) ; error branch → `ERROR` display hold (unknown/duplicate/timeout/empty, 1500–2000 ms) → previous state. `SUCCESS`/`ERROR` are display states on the device; the cart itself only stores `IDLE`/`SCANNING`. Write this mapping as part of "Khác biệt so với hướng dẫn".

## File inventory

| Action | Path |
|---|---|
| Modify | `middleware/node-red/data/lib/checkout-core.cjs` (`findAbandoned(carts, nowMs, timeoutMs)`, `tagTimeoutDisplay()`, `deviceStatusEvent(prev, status, retained)`) |
| Modify | `middleware/node-red/data/flows.json` (R4 trigger node per `msg.topic`=deviceId with reset on rfid; R5 status handler; R6 inject every 10 s) |
| Modify | `middleware/docker-compose.yml` (`CART_IDLE_TIMEOUT_S: ${CART_IDLE_TIMEOUT_S:-300}`) |
| Modify | `firmware/src/main.cpp` (E1 response timer, `FW_VERSION "w07"`) |
| Modify | `tests/unit/checkout-core.test.mjs`, `tests/middleware/middleware-mqtt.test.mjs` |
| Create | `firmware/tests/w07-tag-timeout.test.yaml`, `firmware/tests/w07-tag-cancel.test.yaml`, `firmware/tests/w07-no-response.test.yaml` |
| Create | `docs/test-cases.md` (TC01–TC11) |
| Create | `evidence/w07-cart-abandoned.png`, `evidence/w07-*.log` |
| Create | `docs/weekly/week-07.md` |
| Modify | `README.md` |

## Tasks

### Task 6.0 — Pre-phase scout
- **Steps:** `git switch week-06 && git switch -c week-07`; read `PIR_CONTROL` from `docs/decisions/connectivity-spike.md` and the remaining Wokwi budget; start middleware.
- **Verify:** `npm run test:unit && npm run test:middleware && npm run test:dashboard` print `# fail 0` each.

### Task 6.1 — Pure rule helpers (test-first)
- **Steps:** unit tests: `findAbandoned` returns only `SCANNING` carts older than the timeout; `deviceStatusEvent` table: `(true,{online:false},false)` → `DEVICE_OFFLINE`; `(undefined,{online:false},false)` → `DEVICE_OFFLINE`; `(false,{online:false},false)` → none; `(false,{online:true},false)` → `DEVICE_ONLINE`; `(true,{online:true},false)` → none; any `(…, …, true)` → none; `tagTimeoutDisplay()` lines ≤ 16 chars. Then implement.
- **Verify:** `npm run test:unit` prints `# fail 0`.

### Task 6.2 — Flows for R4, R5, R6
- **Steps:** R4: validated `sensor` `ir` value 1 → `msg.topic = deviceId` → trigger node (send nothing, then after 5 s send the timeout msg, handle each `msg.topic` independently); every validated `rfid` for that device sends `{topic: deviceId, reset: true}`. Timeout → function → `display` + `alert` + log. R5: `mqtt in smartcheckout/+/status` → function using `msg.retain` → alert/log; dashboard status updates. R6: inject every 10 s → `findAbandoned` over `global.carts` → `clearCart` + `CART_ABANDONED` + `CART_CLEARED`.
- **Verify:** extend `middleware-mqtt.test.mjs`: (a) `test01/sensor ir=1`, no rfid → within 13 s live `display TAG_TIMEOUT` and `alert TAG_TIMEOUT`; (b) `ir=1` then a known `rfid` after 1 s → no `TAG_TIMEOUT` within 12 s; (c) publish non-retained `test01/status {"deviceId":"test01","online":true}`, then non-retained `{"deviceId":"test01","online":false}` → `alert DEVICE_OFFLINE` within 5 s. Retained-message semantics are covered by the unit table only: a broker delivers a new retained publish to already-connected subscribers with retain flag 0, so it cannot be black-box tested without restarting Node-RED; the Node-RED restart case is checked manually once (`./scripts/middleware.sh down && up` after an E2E run → no `DEVICE_OFFLINE` toast). `npm run test:middleware` prints `# fail 0` on two consecutive runs.

### Task 6.3 — Device response timeout (E1)
- **Steps:** after each `rfid`/`button` publish arm a 6000 ms timer; any `display` disarms it; on expiry show `NO RESPONSE`/`CHECK SERVER`, red LED, error beep, print `NO_RESPONSE|after=<kind>|`.
- **Verify:** `./scripts/middleware.sh down`; `./scripts/test-firmware.sh --serial-log evidence/w07-no-response.log tests/w07-no-response.test.yaml` (scenario: `MQTT_OK|reconnects=0|` → card 0 → `wait-serial: 'NO_RESPONSE|after=rfid|'`) prints `TEST_FIRMWARE_OK|…`; then `./scripts/middleware.sh up`.

### Task 6.4 — Rules scenarios on the device
- **Steps:**
  1. `w07-tag-timeout.test.yaml`: `MQTT_OK`; trigger IR with the recorded control (or press `irSensor`) → `wait-serial: 'TX|sensor|type=ir|value=1|'` (proves the edge) → `wait-serial: 'RX|display|type=TAG_TIMEOUT|'`.
  2. `w07-tag-cancel.test.yaml`: `MQTT_OK`; trigger IR → `TX|sensor|type=ir|value=1|` → `delay: 1000ms` → card 0 → `RX|display|type=PRODUCT_ADDED|` → `delay: 12000ms` (end; no `TAG_TIMEOUT` may appear). Run with `--fail-text 'RX|display|type=TAG_TIMEOUT|'` so any timeout fails the run.
  3. R6 manual evidence (TC10): `CART_IDLE_TIMEOUT_S=20 ./scripts/middleware.sh up`, scan one item in the VS Code Wokwi simulator, wait 30 s, screenshot the dashboard alert to `evidence/w07-cart-abandoned.png` (agent-browser or user); restore with `./scripts/middleware.sh up`.
- **Verify:** `./scripts/test-firmware.sh --clear-cart --serial-log evidence/w07-tag-timeout.log tests/w07-tag-timeout.test.yaml` and `./scripts/test-firmware.sh --clear-cart --fail-text 'RX|display|type=TAG_TIMEOUT|' --serial-log evidence/w07-tag-cancel.log tests/w07-tag-cancel.test.yaml` both print `TEST_FIRMWARE_OK|…`; `test -s evidence/w07-cart-abandoned.png && echo SHOT_OK` prints `SHOT_OK`.

### Task 6.5 — Test case table, docs, commit, push
- **Steps:** `docs/test-cases.md`: TC01 scan Coca, TC02 scan Oreo/total, TC03 unknown UID, TC04 duplicate (<2 s ignored, ≥2 s accepted), TC05 empty-cart checkout, TC06 checkout success + reset, TC07 IR tag timeout (+ cancel), TC08 device offline (LWT), TC09 middleware down → NO RESPONSE, TC10 abandoned cart, TC11 remote dashboard actions — each with input, processing, expected output, verification type (Automated: test path | Manual with evidence: file path). TC10 and TC11 are "Manual with evidence". Update `docs/node-red-flow.md` (R4–R6, R5 semantics, state machine mapping); `docs/weekly/week-07.md`; README; `git add -A` → `./scripts/secret-scan.sh` → commits `feat(middleware): add tag timeout, offline and abandoned-cart rules`, `feat(firmware): add middleware response timeout`, `test: add rule scenarios and middleware rule tests`, `docs: add test case table and week 7 report` → push `week-07`.
- **Verify:** `grep -c '^| TC' docs/test-cases.md` prints `11`; `git ls-files 'evidence/w07-*' | wc -l | tr -d ' '` prints ≥ 4; `git ls-remote --heads origin week-07` prints one line.

## Test scenario matrix

| Priority | Scenario | Test |
|---|---|---|
| Critical | R4 fires / is cancelled by scan | black-box + Wokwi (`--fail-text`) |
| Critical | E1 middleware down → device warns | Wokwi |
| High | R5 live offline alerts; retained does not | black-box (c, d) + real LWT in phase 7 |
| High | R6 abandoned cart | unit + manual screenshot |

## Dependency map

- Needs phase 5. Blocks phase 7.

## Risks

- Wokwi runs this phase: 3 (log them in the budget file).

## Security

- No new secrets.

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
