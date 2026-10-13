---
phase: 3
title: "Wokwi basket and device adapter"
status: pending
priority: P1
effort: "7h"
dependencies: [1, 2]
branch: redesign/uniqlo-wokwi-bulk-checkout
---

# Phase 3: Wokwi basket and device adapter

## Goal

Make six visible toggle controls compose a persistent basket in Wokwi, then make one `Place Basket` action capture that selection and publish two correlated inventory cycles through the existing ESP32 TLS/MQTT path.

## Context Links

- [Plan overview](./plan.md)
- [Inventory domain contract](./phase-02-inventory-domain-and-middleware.md)
- [Current firmware entry point](../../firmware/src/main.cpp)
- [Current MQTT adapter](../../firmware/src/mqtt_link.cpp)
- [Current Wokwi circuit](../../firmware/diagram.json)

## Key Insights

- The six controls emulate which tagged garments are already inside a UHF read zone; they are not six RFID readers.
- The existing yellow IR pushbutton is retained as the physical input and relabelled `Place Basket / IR`.
- Each momentary selector press toggles one persistent `selected[6]` bit and updates the LCD/serial selected count; sampling is one-shot, so later toggles affect only the next action.
- The mode projection is retained by Node-RED so firmware can disable MFRC522 reads in `BULK` and basket inventory in `LEGACY`; mutation input remains disabled until firmware consumes a valid current projection and publishes its status acknowledgement.
- A per-boot `bootId` distinguishes reboots; a new per-MQTT-handshake `connectionId` distinguishes graceful reconnect from a same-connection ping so middleware can abort exactly the unsafe case.

## Requirements

- Keep Wi-Fi, NTP, TLS, reconnect, LWT, command, display, LCD, LED, buzzer and offline behavior working.
- Store only fixed EPC identity in firmware; never store SKU, product name or price.
- Publish cycle 1 and cycle 2 non-blockingly from the captured set, with the second cycle marked complete.
- Keep every payload under the configured MQTT buffer and every LCD/display field within current validation limits.
- In `BULK`, transform the Place Basket press directly into inventory cycle 1 and keep its release local-only; preserve IR MQTT semantics only in `LEGACY`.

## Files to Create / Modify

| Action | Absolute path | Purpose |
|---|---|---|
| Modify | `/Users/cena/Documents/IoT_final/firmware/diagram.json` | Add six labelled garment selectors and relabel the basket action |
| Modify | `/Users/cena/Documents/IoT_final/firmware/src/config.h` | Declare six selector pins, bulk timing and a safe MQTT buffer size |
| Modify | `/Users/cena/Documents/IoT_final/firmware/src/mqtt_link.h` | Add inventory publish and retained mode callback contracts |
| Modify | `/Users/cena/Documents/IoT_final/firmware/src/mqtt_link.cpp` | Serialize inventory, subscribe/validate mode, retain existing transport behavior |
| Modify | `/Users/cena/Documents/IoT_final/firmware/src/main.cpp` | Sample basket, schedule cycles, arbitrate input mode and render correlated feedback |
| Create | `/Users/cena/Documents/IoT_final/firmware/src/inventory_codec.h` | Bounded inventory payload builder and MQTT packet-size calculation |
| Create | `/Users/cena/Documents/IoT_final/firmware/src/inventory_codec.cpp` | Checked ArduinoJson serialization and boot-time boundary self-test |
| Create | `/Users/cena/Documents/IoT_final/firmware/tests/bulk-device.test.yaml` | Deterministic Wokwi control/serial contract test |
| Create | `/Users/cena/Documents/IoT_final/firmware/tests/bulk-mode-cancel.test.yaml` | Cancel a pending session when the retained mode changes |
| Create | `/Users/cena/Documents/IoT_final/firmware/tests/bulk-reconnect.test.yaml` | Prove equal retained mode re-synchronizes after reconnect |
| Create | `/Users/cena/Documents/IoT_final/firmware/tests/bulk-legacy.test.yaml` | Prove mutually exclusive legacy RFID input |
| Create | `/Users/cena/Documents/IoT_final/scripts/verify-basket-circuit.mjs` | Verify selector part type, labels, exact pins, ground wiring and collisions |
| Create | `/Users/cena/Documents/IoT_final/scripts/assert-bulk-firmware-log.mjs` | Correlate captured serial/MQTT sessions and boundary cases |
| Create | `/Users/cena/Documents/IoT_final/scripts/test-bulk-firmware.sh` | Seed an isolated retained mode, run Wokwi cases, capture/assert, and clean up |
| Create | `/Users/cena/Documents/IoT_final/scripts/wokwi-accounting.mjs` | Locked write-ahead reservation/finalization for every Phase 3/4/6 Wokwi invocation |
| Modify | `/Users/cena/Documents/IoT_final/tests/helpers/mqtt-client.mjs` | Add bounded explicit retained seed/tombstone operations without exposing credentials |
| Create | `/Users/cena/Documents/IoT_final/tests/helpers/mqtt-client.test.mjs` | Credential-free unit tests for retained-operation allowlists and redaction |
| Modify | `/Users/cena/Documents/IoT_final/docs/decisions/connectivity-spike.md` | Record crash-safe invocation IDs, STARTED/final result and remaining budget |

## Architecture

```text
tag1..tag6 (debounced press toggles persistent selected bits)
        |
Place Basket / IR press
        |
capture immutable EPC set + sessionId
        |
cycle 1 complete=false ---- 300 ms ---- cycle 2 complete=true
        |                                      |
        +---------- smartcheckout/{id}/inventory ----------+
```

Selector assignments are fixed and documented:

| Control | Pin | Meaning |
|---|---:|---|
| `tag1` | GPIO 2 | Known EPC, garment SKU A |
| `tag2` | GPIO 4 | Different known EPC, same garment SKU A |
| `tag3` | GPIO 13 | Known EPC, garment SKU B |
| `tag4` | GPIO 14 | Known EPC, garment SKU C |
| `tag5` | GPIO 15 | Known EPC, garment SKU D |
| `tag6` | GPIO 17 | Intentionally unknown EPC |

The existing SPI, I2C, actuator, Confirm and IR pins remain unchanged. Because this product is explicitly Wokwi-only, the use of ESP32 strapping-capable pins in the simulated selector bank must be disclosed in wiring documentation rather than presented as a production PCB recommendation.

## Tasks & Steps

### Task 3.1 - Add the visible basket controls

- **Goal:** let an observer compose a multi-item basket without interacting with MFRC522 one card at a time.
- **Target files and symbols:** `firmware/diagram.json` parts `irSensor`, new `tag1` through `tag6`; `firmware/src/config.h::AppConfig`.
- **Steps:**
  1. Change the `irSensor` label to `Place Basket / IR` without changing GPIO 33 or active-low wiring.
  2. Add six `wokwi-pushbutton` parts labelled with short garment names; use `bounce: "0"` so scenario timing is deterministic. A press toggles presence rather than representing a held electrical level.
  3. Wire one side of each selector to its declared GPIO and the other side to ground; configure each pin as `INPUT_PULLUP` and debounce release into a persistent `selected[index]` toggle.
  4. Arrange the selectors as one clearly bounded `BASKET TAGS` group near the ESP32, not as separate readers.
  5. Keep MFRC522 visible and label it `Legacy RFID` so the fallback remains demonstrable.
  6. Print `SELECTOR|tag=<1-6>|selected=<0|1>|count=<n>|` and show `TAG <n> ON|OFF` plus `SELECTED <count>` on LCD after every toggle so a presenter can identify both membership and total without hidden state.
  7. Implement `verify-basket-circuit.mjs` against the exact six-entry pin table: require `wokwi-pushbutton`, declared labels, GPIO-to-GND connection, no duplicate part/pin and no collision with SPI/I2C/actuator/IR/Confirm pins.
  8. Add a manual usability checkpoint in the scenario: toggle tag 6 on and off and require the visible LCD state to identify the changed tag and count before Place Basket.
- **Success criteria:** exactly six debounced toggles persist independently, the observer can see which tag changed and compose five tags sequentially, and the circuit verifier proves wiring/labels/collisions rather than IDs alone.
- **Verify:** `node scripts/verify-basket-circuit.mjs` exits 0 and prints exactly `BASKET_CIRCUIT_OK`.

### Task 3.2 - Publish bounded inventory payloads

- **Goal:** expose the Phase 1 MQTT contract from the transport layer without disturbing existing messages.
- **Target files and symbols:** `mqtt_link.h::MqttLink`, `mqtt_link.cpp::attemptConnect`, `receive`, `publishJson`; add `publishInventory`; `config.h::MQTT_BUFFER_SIZE`.
- **Steps:**
  1. Add a `ModeMessage { mode, uint64_t modeEpoch }`, `ModeHandler` and link-state callback to `MqttLink::begin()` while retaining the existing handlers.
  2. Subscribe QoS 1 to `smartcheckout/{deviceId}/mode` in `attemptConnect()` and allow only the exact retained projection fields with matching `deviceId`, `BULK|LEGACY`, a non-negative JavaScript-safe integer epoch and revision.
  3. Add `InventoryCodec::build(...)` plus `publishInventory(sessionId, modeEpoch, bootId, connectionId, cycle, complete, epcs, count, sequence, inputMs)` and serialize exactly the schema from Phase 1.
  4. Extend RFID and sensor/Confirm publishers with `bootId`, `connectionId` and `modeEpoch`; bulk Confirm also carries the last accepted ready `sessionId`.
  5. Generate a new eight-hex `connectionId` before every MQTT connection handshake and put it in that connection's LWT, online status and every uplink. A status response to ping reuses the current connection ID. Add boot, connection, current mode and epoch to online status; republish it immediately after consuming a newer retained mode.
  6. Reject counts above 16 and serialization overflow; print a value-free `TX_REJECTED|inventory|reason=...|` record instead of a partial payload.
  7. Raise the PubSubClient buffer to 1024 bytes. Require `measureJson(document)+1 <= localBuffer`, verify `serializeJson()` returns exactly the measured payload length, and conservatively include MQTT fixed/remaining-length bytes, QoS packet ID and full topic bytes when proving the packet is `<1024`.
  8. Run a deterministic boot-time codec self-test using 16 synthetic valid EPCs, then 17 EPCs and an undersized buffer. Log only `BULK_CODEC_OK|maxPayload=<n>|packet=<n>|` after the success/rejection assertions; fail startup test with a reason code otherwise.
  9. Extend display validation only with explicitly used bulk types plus bounded `sessionId`, `modeEpoch` and optional `orderId`; do not loosen printable-text or hold-time checks.
  10. Freeze exact value-bounded correlation logs for later E2E parsing. After acknowledgement status succeeds, print `MODE_SYNC|boot=<8hex>|conn=<8hex>|mode=<BULK|LEGACY>|epoch=<safeint>|ms=<n>|`. For every validated display, preserve the existing type/line prefix and append `session=<id|->|epoch=<safeint>|order=<id|->|ms=<n>|`; `BASKET_READY` must carry session/epoch and `CHECKOUT_OK` must also carry order ID. Reject uncorrelated bulk success displays.
- **Success criteria:** legacy payload fields/semantics remain and gain only required correlation fields; 16 EPCs fit without truncation, 17/overflow fail closed, and malformed mode input produces `RX_INVALID`.
- **Verify:** `./scripts/test-bulk-firmware.sh --case codec` builds firmware, runs the boot self-test in Wokwi, exits 0 and prints exactly `BULK_FIRMWARE_CODEC_OK`.

### Task 3.3 - Implement the non-blocking basket session

- **Goal:** make one press publish a stable two-cycle snapshot while keeping the device loop responsive.
- **Target files and symbols:** `main.cpp`: `BASKET_EPCS`, `showReady`, `handleMqttDisplay`, new `handleMqttMode`, `captureBasket`, `startInventorySession`, `updateInventorySession`, existing `readRfid`, `readIrChange`, `loop`.
- **Steps:**
  1. Define one fixed 24-hex EPC for each selector in the named `BASKET_EPCS` constant; ensure the first five match the registry and selector 6 does not. Verification and E2E assertions parse this production constant instead of copying another EPC fixture.
  2. Generate a random 32-bit `bootId` once during setup and a distinct random `connectionId` before each MQTT handshake. Start in explicit default `BULK`, epoch 0, but set `modeKnown:false`; do not accept mutation input until a valid retained mode has been consumed and status acknowledgement for the current boot/connection succeeds.
  3. On a synchronized `BULK` `IR=1` edge, transform that physical press directly into cycle 1: reserve its sequence, sample all selectors into a private array once and create `INV-<bootId>-<startSeqHex>` with both numeric components zero-padded to eight uppercase hex characters. Do not publish a separate BULK sensor event; treat the release edge as local debounce only.
  4. Copy the currently retained `modeEpoch` into the session and into both inventory cycles; do not read a newer epoch between cycles.
  5. Publish cycle 1 immediately with `complete:false`; schedule cycle 2 at least 300 ms later with the same captured set and `complete:true`. Use signed-delta `millis()` comparisons so wraparound is safe and never call `delay()`.
  6. Reserve but do not commit the next sequence until publish succeeds. Successful cycles use consecutive sequence values and scope replay ordering to `(bootId, seq)`.
  7. Arm `expectResponse("inventory")` only after cycle 2 succeeds. Clear it only for a display whose mode epoch and session match; unrelated displays cannot satisfy the watchdog.
  8. Store an active ready session only from a correlated `BASKET_READY` display. Bulk Confirm publishes that session, boot, connection, epoch and next sequence; reject if no current ready session exists, and disarm locally immediately after a successful Confirm publish.
  9. If either publish fails, cancel the pending session and show the existing offline/no-response error path without retrying a partial session under the same ID.
  10. Clear pending and ready sessions on every disconnect/reconnect, a new Place Basket action, accepted mode change, and correlated checkout/clear/attention/expiry display. After reconnect, reject Confirm and basket input until fresh live mode acknowledgement; even with the same boot, the previous ready session can never be restored and the user must Place Basket again.
  11. On reconnect set `modeKnown:false`. While unknown, accept a valid retained pair even when it equals local `BULK/0`, republish acknowledgement status and unlock input. Once known, reject a lower epoch and same-epoch/different-mode; equal pair is idempotent, higher epoch applies and clears sessions.
  12. In `BULK`, skip `readRfid()`; in `LEGACY`, skip basket capture and retain MFRC522/IR behavior while adding boot/connection/epoch fields.
  13. Log `TX|inventory|session=<id>|conn=<8hex>|cycle=<n>|count=<n>|seq=<n>|ms=<n>|sig=<8hex>|` and successful confirmations as `TX|confirm|session=<id>|boot=<8hex>|conn=<8hex>|epoch=<safeint>|seq=<n>|ms=<n>|`, without names, prices or credentials. A press with no active ready session logs only `CONFIRM_REJECTED|reason=no-ready-session|ms=<n>|` and must not publish a sensor/confirm event.
- **Success criteria:** selector changes after cycle 1 do not alter cycle 2, exactly two records share session/epoch/signature with consecutive sequences and >=300 ms device-time spacing, and no stale ready session can confirm.
- **Verify:** `./scripts/test-bulk-firmware.sh --case stable` uses an isolated `bulkfw-<pid>` device topic, captures serial+MQTT, exits 0 and prints exactly `BULK_FIRMWARE_STABLE_OK`.

### Task 3.4 - Lock the firmware regression boundary

- **Goal:** prove the isolated bulk scheduler, mode cancellation and legacy input boundary, then explicitly defer middleware-dependent downlink regressions until Phase 4.
- **Target files and symbols:** all four new firmware YAML scenarios; `scripts/test-bulk-firmware.sh`; `scripts/assert-bulk-firmware-log.mjs`; existing connected scenarios as deferred Phase-4 inputs.
- **Steps:**
  1. In the bulk scenario, press/release tags 1-5 sequentially, assert selector count 5, press `Place Basket / IR`, and capture serial plus MQTT.
  2. Change tag 5 after cycle 1 in a dedicated step and assert cycle 2 still reports the captured count; then start a new action and assert the changed count.
  3. In the cancel scenario, the helper watches cycle 1 on MQTT and immediately publishes retained `LEGACY` with the next epoch; assert mode acknowledgement and no cycle 2/third event for that session.
  4. In the reconnect scenario, seed and acknowledge `BULK/0`, complete one session and send a correlated `BASKET_READY`. First send ping and prove status keeps the same connection ID and the ready session remains confirmable. Build a second ready session, then publish `command {"cmd":"reconnect"}`; assert `MQTT_OK|reconnects=1|` with a different connection ID, old-session Confirm is locally rejected, and Place Basket is rejected while mode is unknown. Re-seed the equal `BULK/0` projection, require matching status acknowledgement for the new connection, then prove only a new Place Basket can become ready.
  5. In the legacy scenario, seed retained `LEGACY`, prove basket action cannot publish inventory, then read one MFRC522 preset and prove one correlated RFID uplink.
  6. Extend `tests/helpers/mqtt-client.mjs` with explicit `publishJson(topic,payload,{qos,retain,allowRetained})` and `clearRetained(topic,{allowRetained})`. Keep `retain:false` as the default. Retained JSON or zero-byte tombstones require an explicit opt-in, a configured safe device ID, one of the four exact non-wildcard topics `smartcheckout/{deviceId}/mode`, `/status`, `/session` or `/cart`, and the existing byte bound; reject every other retained topic, wildcard, unsafe device and oversize value. Export a pure guard for credential-free tests. Credentials remain environment-only and no helper result/log contains connection options.
  7. Make `test-bulk-firmware.sh` load credentials silently, export an isolated valid configured test `DEVICE_ID`, and use that bounded Node MQTT helper for retained mode seed, capture and owner-scoped mode/status tombstone cleanup so passwords never appear in process arguments or URLs. Capture only topic/payload and serial, and install an owner-aware `EXIT` trap that clears only the isolated retained topics and temporary files. Add helper tests for default non-retained behavior, allowed seed/clear, disallowed topic/wildcard/device, oversize payload and credential-free diagnostics.
  8. The outermost Phase 3/4/6 runner is the sole owner that acquires `evidence/tmp/locks/device-<safe-device-id>.lock` before any broker mutation, helper launch or budget reservation and holds it through cleanup plus final accounting. A standalone `test-bulk-firmware.sh` is an outer runner and acquires/releases its own lease. When invoked by `run-connected-regression.sh` or `e2e.sh`, it receives a 0600 inherited-lease token file inside the parent's owned attempt directory, verifies device ID, nonce, owner PID/liveness and matching lock metadata before any action, and neither acquires nor releases the device lease. A forged, stale, mismatched or caller-controlled-outside-attempt token fails closed.
  9. `wokwi-accounting.mjs` validates the owner or inherited lease token and never reacquires the device lease. Under the distinct short-lived mutex `evidence/tmp/locks/wokwi-ledger.lock`, `STARTED` atomically checks and reserves/decrements remaining minutes, records one unique invocation ID by same-directory temp-file write, file sync and rename, then releases the mutex before launch. Finalization reacquires only the ledger mutex, changes that invocation to PASS/FAIL without a second charge, and releases it. A stale `STARTED` remains charged and visible; SIGKILL cannot refund it.
  10. Enforce the only legal lock order: optional tag lock -> outer-owned device execution lease -> short-lived ledger mutex. Never acquire a tag/device lock while the ledger mutex is held, never keep the ledger mutex during Wokwi, and never reenter a lock; nested children only validate inheritance. Add deterministic standalone/parent-child/cross-entry contention, forged/stale child token, child-release denial, reverse-order/deadlock, concurrent reservation, crash-after-STARTED, atomic-rename and no-double-charge fixtures.
  11. Make `assert-bulk-firmware-log.mjs` correlate exact `MODE_SYNC`, inventory, Confirm and display markers by boot/connection/session/epoch/sequence/order; assert EPC/signature equality, `complete:false/true`, consecutive seq, >=300 ms delta, exactly two/no-third, 16/17 codec bounds, ping same-connection preservation, reconnect new-connection abort/re-ack/new-basket requirement, local inactive-confirm rejection and mode-cancel behavior.
  12. Preserve command/display/offline/no-response behavior through compile/static regression here; execute the existing connected middleware-dependent scenarios again after Phase 4 is available.
- **Success criteria:** stable, mode-cancel, reconnect and legacy isolated cases are deterministic, cleanup leaves no retained test-device state, and captures contain no credential.
- **Verify:** `node --test tests/helpers/mqtt-client.test.mjs && ./scripts/test-bulk-firmware.sh --case mode-cancel && ./scripts/test-bulk-firmware.sh --case reconnect && ./scripts/test-bulk-firmware.sh --case legacy && bash -lc '. scripts/load-env.sh && .venv/bin/pio check -d firmware -e esp32dev && .venv/bin/pio run -d firmware -e esp32dev'` exits 0, the helper TAP reports `# fail 0`, prints `BULK_FIRMWARE_MODE_CANCEL_OK`, `BULK_FIRMWARE_RECONNECT_OK`, `BULK_FIRMWARE_LEGACY_OK`, and PlatformIO `SUCCESS`.

## Todo

- [ ] Six visible selectors and the Place Basket action are wired without collision.
- [ ] MQTT mode and inventory contracts are bounded and validated.
- [ ] One action emits exactly two cycles from one captured set.
- [ ] Bulk mode and legacy mode disable each other's device input path.
- [ ] Firmware build, check and deterministic Wokwi scenario pass.

## Test Scenario Matrix

| Priority | Scenario | Planned evidence |
|---|---|---|
| Critical | Five selected known tags | Two same-session serial cycles with count 5 |
| Critical | Selector toggles after cycle 1 | Cycle 2 remains equal to captured cycle 1; next session sees the new selection |
| Critical | Mode switch during pending inventory | Pending session cancelled; no cycle 2 |
| Critical | Ping versus graceful reconnect | Ping keeps connection/session; reconnect changes connection ID, aborts session, then re-acknowledges before a new basket |
| Critical | 16 vs 17 EPC codec input | 16 fits packet; 17 and buffer overflow reject without publish |
| High | Sixth unknown selector | Valid EPC identity reaches MQTT, no product data |
| High | Broker unavailable on Place Basket | Existing offline/no-response feedback |
| Medium | `LEGACY` MFRC522 read | Existing single-UID serial/MQTT behavior |

## Dependency Map

- Uses the payload limits, EPC values and mode semantics fixed in Phases 1-2.
- Produces the live `inventory` and `mode` device boundaries consumed by Phase 4.
- Phase 5 relies on the display types and session correlation chosen here.

## Risk Assessment

- **Scenario control mismatch:** use the already-proven `wokwi-pushbutton` `pressed` control, not an unverified custom chip or DIP control.
- **MQTT truncation:** fail serialization and publish explicitly; never send a truncated JSON document.
- **Mode race on boot:** default to `BULK`, consume the retained mode before user interaction, and log the received epoch.
- **Response watchdog cleared by cycle 1:** arm it only after complete cycle publication.
- **Pin suitability misunderstood:** state clearly that the selector bank is a Wokwi-only control surface.

## Security Considerations

- Validate retained mode messages just as strictly as display messages.
- Do not accept product metadata or arbitrary EPC input over a downlink.
- Keep broker credentials in build flags loaded by the existing script.
- Never print payload buffers or environment values in failure logs.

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


## Execution sync — 2026-10-11

Firmware/diagram delivered; final compile succeeded in 5.19 seconds (47,048 bytes RAM, 957,861 bytes flash). Wokwi CLI deferred. One build failure from missing `DisplayMessage.revision` was repaired after advisory counsel. Overall execution uses `redesign/uniqlo-dayo`. The user requested compile-only implementation with no tests, test scripts or shell scripts. Original acceptance checkboxes remain unchecked until their full evidence is available; no Wokwi/live pass is claimed. See [implementation ledger](./plan.md#execution-override-and-implementation-ledger--2026-10-11).
