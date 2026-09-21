---
phase: 3
title: "W4 connected device"
status: completed
priority: P1
effort: "3h"
dependencies: [2]
branch: week-04
---

# Phase 3: W4 connected device (milestone M2)

<!-- Updated: Red-team 2026-09-21 - system topic moved to smartcheckout/sys, device ms clock in payloads, terminated serial tokens, single event-triggered reconnect, guide-compatible display fields, retained-aware evidence checks, honest blocking note -->
<!-- Updated: 2026-09-21 - QoS split (PubSubClient 2.8 publishes QoS 0 only) and live-message evidence checks; runner publishes a one-shot downlink sequence after the Confirm uplink, including invalid display cases; connect timeouts, reconnect-command guard, W3 scenario waits for MQTT_OK -->

## Goal

The Wokwi ESP32 connects to HiveMQ Cloud over TLS, publishes RFID/sensor/status events, subscribes to `command` and `display`, reconnects on its own, and the MQTT topic map with sample payloads is documented. W3 local cart logic stays on the device this week (the workbook moves processing to middleware in W5).

## Workbook W4 row

2h topic/payload design; 2h publish telemetry/event; 2h subscribe command and test reconnect. Deliverables: MQTT topic map, sample payloads, Publish + Subscribe logs, device receives command from the network. M2: prove uplink and downlink.

## Canonical MQTT contract (write verbatim into `docs/mqtt-topics.md`)

Device topics: `smartcheckout/{deviceId}/{leaf}`; demo device `checkout01`, test device `test01`; `sys` is a reserved deviceId. JSON UTF-8. With the required `PubSubClient@2.8`, device application publishes (`rfid`, `sensor`, online `status`) are QoS 0; LWT is retained QoS 1; `command`/`display` publishers use QoS 1 and the device requests QoS 1 when subscribing. Leaf names follow the guide section 6.1. This corrects the earlier blanket QoS 1 wording, which PubSubClient cannot implement for outbound publishes through its public API.

| Topic leaf | Direction | Publisher → Subscriber | Retained | Payload example |
|---|---|---|---|---|
| `rfid` | uplink | ESP32 → Node-RED | no | `{"deviceId":"checkout01","uid":"A1B2C3D4","seq":12,"ms":84211,"ts":1790000000}` |
| `sensor` | uplink | ESP32 → Node-RED | no | `{"deviceId":"checkout01","type":"ir","value":1,"seq":13,"ms":85020,"ts":1790000001}` / `{"deviceId":"checkout01","type":"button","value":"confirm","seq":14,"ms":90011,"ts":1790000006}` |
| `status` | uplink | ESP32 → Node-RED | yes (+ LWT) | `{"deviceId":"checkout01","online":true,"fw":"w04","ip":"10.10.0.2","rssi":-45,"uptimeS":12}`; LWT `{"deviceId":"checkout01","online":false}` |
| `display` | downlink | Node-RED → ESP32 | no | `{"type":"PRODUCT_ADDED","line1":"Coca Cola","line2":"TOTAL 22,000","led":"green","beep":"ok","holdMs":1500,"name":"Coca Cola","price":10000,"total":22000}` |
| `command` | downlink | Node-RED/Dashboard → ESP32 | no | `{"cmd":"ping"}` / `{"cmd":"beep"}` / `{"cmd":"reconnect"}` |
| `request` | app → middleware | Dashboard/tests → Node-RED | no | `{"action":"clear"}` / `{"action":"checkout"}` (handled from phase 4) |
| `cart` | middleware → app | Node-RED → Dashboard/log | yes | `{"deviceId":"checkout01","items":[{"sku":"SP001","name":"Coca Cola","qty":2,"price":10000,"subtotal":20000}],"totalQty":2,"total":20000,"state":"SCANNING","updatedAt":"2026-09-21T10:00:00+07:00"}` |
| `checkout` | middleware → app | Node-RED → Dashboard/log | no | `{"deviceId":"checkout01","orderId":"ORD-20260921-0001","items":[…],"itemCount":3,"totalQty":3,"total":30000,"status":"SUCCESS","ts":"2026-09-21T10:01:00+07:00"}` |
| `alert` | middleware → app | Node-RED → Dashboard/log | no | `{"deviceId":"checkout01","code":"UNKNOWN_UID","severity":"warning","uid":"C0FFEE99","message":"Unknown product","ts":"…"}` |

System topic: `smartcheckout/sys/middleware/status` (4 levels, so it never matches `smartcheckout/+/status`), retained. Birth `{"online":true}`, close and will `{"online":false}`; right after connecting, Node-RED also publishes retained `{"online":true,"instance":"<NODE_RED_INSTANCE>","host":"<hostname>"}` (phase 4).

Field rules:
- `display.type` ∈ {`READY`,`PRODUCT_ADDED`,`UNKNOWN_ITEM`,`DUPLICATE`,`EMPTY_CART`,`CHECKOUT_OK`,`CART_CLEARED`,`TAG_TIMEOUT`,`INFO`}; `led` ∈ {`green`,`red`,`off`}; `beep` ∈ {`ok`,`error`,`none`}; `line1`/`line2` ASCII ≤ 16 chars (LCD1602 has no Vietnamese glyphs; device truncates); `holdMs` 0–10000, then the device shows READY. `CHECKOUT_OK` uses `holdMs: 3000`. A new `display` always replaces the current one; the device accepts scans during a hold (no gating).
- `name`, `price`, `total` are optional guide-compatible fields (present on `PRODUCT_ADDED`, `CHECKOUT_OK`); the device renders `line1`/`line2` only.
- `ms` = device `millis()` at the moment of the input; the middleware duplicate rule uses it (phase 4). `seq` increments per published input.
- Alert codes: `UNKNOWN_UID`, `DUPLICATE_SCAN`, `EMPTY_CART`, `TAG_TIMEOUT`, `DEVICE_OFFLINE`, `CART_ABANDONED`. `DEVICE_ONLINE` is log-only (never on `alert`).

"Khác biệt so với hướng dẫn" (write into `docs/mqtt-topics.md`): `display` carries ready-to-render `line1/line2/led/beep/holdMs` in addition to the guide's `name/price/total` so the device stays thin; `checkout.items` is the item array and `itemCount` is the guide's count; `sensor` also carries the Confirm button; added `request`, `ms`, `seq`, and the `sys` status topic.

## Serial contract additions (device prints after acting)

`WIFI_OK|ip=<ip>|`, `NTP_OK|`, `MQTT_OK|reconnects=<n>|`, `MQTT_DOWN|rc=<state>|`, `TX|rfid|uid=<UID>|seq=<n>|ms=<ms>|`, `TX|sensor|type=<ir|button>|value=<v>|seq=<n>|ms=<ms>|`, `TX|status|online=1|`, `RX|command|cmd=<cmd>|`, `RX|display|type=<TYPE>|line1=<text>|line2=<text>|ms=<ms>|`, `RX_INVALID|topic=<leaf>|`. Every token ends with `|` so `wait-serial` substring matches cannot confuse `reconnects=1|` with `reconnects=10|`. W3 lines (`ITEM_ADDED|…` etc.) remain unchanged this week.

## File inventory

| Action | Path | Notes |
|---|---|---|
| Modify | `firmware/platformio.ini` | add `knolleary/PubSubClient@2.8`, `bblanchon/ArduinoJson@<exact 7.x from pio pkg show>`, `build_flags` from `sysenv` |
| Create | `firmware/src/config.h` | pins (PIR/IR GPIO33), timings, topic builders, `DEVICE_ID`, `FW_VERSION "w04"`, `static_assert` that credentials are non-empty |
| Create | `firmware/src/ca_cert.h` | ISRG Root X1 PEM raw string from `certs/isrgrootx1.pem` |
| Create | `firmware/src/mqtt_link.h`, `firmware/src/mqtt_link.cpp` | Wi-Fi, NTP, TLS, connect/LWT, reconnect with backoff 1 s → 2 s → 5 s cap, publish helpers, JSON dispatch |
| Modify | `firmware/src/main.cpp` | keep W3 logic; `mqttLink.loop()`; publish events; `command` + `display` handlers |
| Modify | `firmware/diagram.json` | `irSensor` `wokwi-pushbutton` labelled "IR" on GPIO33, active-low (`PIR_CONTROL=none`, see `docs/decisions/connectivity-spike.md`); scenario control `pressed` |
| Create | `firmware/tests/w04-connected.test.yaml` | scenario |
| Create | `scripts/test-connected.sh` | sim + MQTT capture + downlink injection |
| Create | `docs/mqtt-topics.md` | contract above, Vietnamese explanations |
| Create | `docs/weekly/week-04.md` | weekly report |
| Modify | `README.md` | week-04 row, quick start scenario |
| Create | `evidence/w04-mqtt-uplink.log`, `evidence/w04-serial.log` | generated, tracked |

## Tasks

### Task 3.0 — Pre-phase scout
- **Steps:** on `week-04`; read `docs/decisions/connectivity-spike.md` (PIR control, NTP, run budget); re-read `firmware/src/main.cpp` symbols `handleUid`, `handleCheckout`, `readConfirmPress`, `setFeedback`, `printPaddedLine`, `readRfid`.
- **Verify:** `grep -E '^PIR_CONTROL=' docs/decisions/connectivity-spike.md` prints one line; `./scripts/mqtt-smoke.sh` prints `MQTT_SMOKE_OK`.

### Task 3.1 — MQTT contract doc
- **Target files:** `docs/mqtt-topics.md`.
- **Steps:** copy the contract, field rules, "Khác biệt so với hướng dẫn", and serial additions; add a mermaid sequence for one uplink (scan) and one downlink (command ping); add "Cách test bằng mosquitto" using env variables and `--cafile certs/isrgrootx1.pem`, and the credential/topic permission table from phase 2.
- **Verify:** `grep -c 'smartcheckout/' docs/mqtt-topics.md` prints ≥ 10 and `grep -c 'Khác biệt so với hướng dẫn' docs/mqtt-topics.md` prints ≥ 1.

### Task 3.2 — Networking module
- **Target files:** `firmware/platformio.ini`, `firmware/src/config.h`, `firmware/src/ca_cert.h`, `firmware/src/mqtt_link.h`, `firmware/src/mqtt_link.cpp`.
- **Steps:**
  1. Reuse the spike's connection sequence (Wi-Fi `Wokwi-GUEST` ch 6 → NTP → TLS `setCACert` → PubSubClient `setBufferSize(768)`, keepalive 15 s, client id `n18-<DEVICE_ID>`, LWT on `status` retained QoS 1).
  2. After connect: publish retained `status` online, subscribe `command` and `display` (QoS 1), print `MQTT_OK|reconnects=<n>|`.
  3. Outside connection attempts `loop()` is non-blocking; a TLS connect attempt blocks for up to a few seconds (documented in `docs/mqtt-topics.md`: inputs pressed during a connect attempt may be missed). Backoff between attempts; Wi-Fi loss → `WiFi.reconnect()`.
  4. Incoming JSON parsed with ArduinoJson (`JsonDocument`); invalid → `RX_INVALID|topic=<leaf>|`.
  5. `DEVICE_ID` from build flag `${sysenv.DEVICE_ID}`, default `checkout01` when empty.
- **Verify:** `(. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev)` exits 0 and prints `SUCCESS`.

### Task 3.3 — Wire events and handlers into `main.cpp`
- **Steps:**
  1. In `readRfid()` after normalization: publish `rfid` with `seq`, `ms=millis()`, print `TX|rfid|…|`, then run the existing local `handleUid`.
  2. On Confirm: publish `sensor` button, print `TX|sensor|…|`, then existing `handleCheckout`.
  3. GPIO33 (IR pushbutton, `INPUT_PULLUP`, active-low, debounced like `readConfirmPress()`): stable LOW (pressed) → publish `sensor` `ir` value 1; stable HIGH (released) → value 0.
  4. `command`: `ping` → republish status; `beep` → `setFeedback(true, 300)`; `reconnect` → `mqttLink.dropForTest()` (clean disconnect, reconnect path runs).
  5. `display`: render `line1`/`line2` via `printPaddedLine`, set LED/beep, READY after `holdMs`; print `RX|display|…|`.
- **Verify:** the Task 3.2 build command exits 0 and prints `SUCCESS`.

### Task 3.4 — Connected scenario and runner
- **Target files:** `firmware/tests/w04-connected.test.yaml`, `scripts/test-connected.sh`.
- **Steps:**
  1. Scenario: `wait-serial: 'MQTT_OK|reconnects=0|'`; card 0 → `wait-serial: 'TX|rfid|uid=A1B2C3D4|seq=1|'` and `ITEM_ADDED|uid=A1B2C3D4|sku=SP001|qty=1|total=10000`; trigger IR (control from the spike decision) → `TX|sensor|type=ir|value=1|`; press Confirm → `TX|sensor|type=button|value=confirm|`; `wait-serial: 'RX|command|cmd=ping|'`; `wait-serial: 'RX|display|type=INFO|line1=HELLO N18|'`; `wait-serial: 'RX|command|cmd=reconnect|'`; `wait-serial: 'MQTT_OK|reconnects=1|'`.
  2. Runner (bash, no `set -x`): preflight kills a stale loop recorded in `evidence/tmp/test-connected.pid`; source env; start `mosquitto_sub -q 1 -F '%q %r %t %p' -t "smartcheckout/checkout01/#"` (tester creds, `--cafile`) → `evidence/w04-mqtt-uplink.log`; fail fast if the capture process is not alive after 2 s; start one background publisher (PID appended to the pidfile, after the runner PID) that waits for the first capture line matching `smartcheckout/checkout01/sensor .*"button"` and then publishes QoS 1, 2 s apart: `{"cmd":"ping"}` on `command`, `{"type":"INFO","line1":"HELLO N18","line2":"DOWNLINK OK","led":"green","beep":"ok","holdMs":1500}` on `display`, two invalid displays (`|` and a newline in `line1`), a `holdMs: 0` display, and `{"cmd":"reconnect"}` exactly once (publishing only after the device's own uplink proves it is subscribed); run `./scripts/test-firmware.sh --timeout 150000 --serial-log evidence/w04-serial.log tests/w04-connected.test.yaml`; a `trap` kills all background jobs and removes the pidfile; print `TEST_CONNECTED_OK` when the test passes.
- **Verify:** `./scripts/test-connected.sh` prints `TEST_CONNECTED_OK`; `grep -c '^0 0 smartcheckout/checkout01/rfid' evidence/w04-mqtt-uplink.log` prints ≥ 1; `grep -c '^0 0 smartcheckout/checkout01/status .*"online":true' evidence/w04-mqtt-uplink.log` prints ≥ 1 (first field QoS 0; retain flag 0 = live message from this run, not a stale retained one); `grep -c 'cmd=reconnect|' evidence/w04-serial.log` prints `1`.

### Task 3.5 — W3 regression
- **Verify:** `./scripts/test-firmware.sh tests/checkout.test.yaml` prints `TEST_FIRMWARE_OK|scenario=tests/checkout.test.yaml`.

### Task 3.6 — Weekly report, commit, push
- **Target files:** `docs/weekly/week-04.md` (W4 row mapping: topic map → `docs/mqtt-topics.md`; payload samples; pub/sub logs → `evidence/w04-*.log`; command from network → serial `RX|…`; reconnect → `MQTT_OK|reconnects=1|`), `README.md` (week-04 row; quick start `./scripts/test-connected.sh`).
- **Steps:** `git add -A` → `./scripts/secret-scan.sh` → commits `feat(firmware): connect device to HiveMQ Cloud over TLS MQTT`, `test: add connected-device scenario and runner`, `docs: add MQTT topic map and week 4 report` → `git push -u origin week-04`.
- **Verify:** `git ls-files evidence/w04-mqtt-uplink.log evidence/w04-serial.log | wc -l | tr -d ' '` prints `2`; `(. scripts/load-env.sh && grep -c -F "$HIVEMQ_HOST" evidence/w04-mqtt-uplink.log evidence/w04-serial.log)` prints `:0` for both files; `git ls-remote --heads origin week-04` prints one line.

## Test scenario matrix

| Priority | Scenario | Evidence |
|---|---|---|
| Critical | uplink rfid/sensor/status reach broker (live, not retained) | `w04-mqtt-uplink.log` |
| Critical | downlink command + display handled | serial `RX|…|` |
| High | exactly one reconnect, recovered | `MQTT_OK|reconnects=1|` |
| High | W3 behaviour unchanged | `checkout.test.yaml` |
| Medium | invalid JSON ignored | manual: `mosquitto_pub … -m 'not-json'` → `RX_INVALID|topic=display|` |

## Dependency map

- Needs phase 2. Blocks phase 4 (middleware consumes this contract).

## Risks

- The ping/display loop may publish before the device subscribes; it repeats every 3 s.
- Wokwi runs this phase: 2 (budget in `docs/decisions/connectivity-spike.md`; log each run there).

## Security

- Capture logs contain topics/payloads only; the runner never prints env values.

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
