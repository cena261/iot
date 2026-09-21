# Phase 3 (W4 connected device) review

Branch `week-04`, uncommitted tree. Spec: `plans/260921-0822-smart-checkout-final/phase-03-week04-connected-device.md`.

## Scope
- Files: firmware/src/{main.cpp, config.h, ca_cert.h, mqtt_link.h, mqtt_link.cpp}, firmware/{platformio.ini, diagram.json}, firmware/tests/w04-connected.test.yaml, scripts/test-connected.sh, docs/mqtt-topics.md, docs/weekly/week-04.md, README.md, plan phase-03 diff, evidence/w04-*.log
- About 960 LOC added
- Checks I ran: `pio run` gave SUCCESS (RAM 14.3%, Flash 72.4%). `bash -n` on the runner passed. `static_assert` fires on empty creds (host-compiled with a stub `Arduino.h`). DEVICE_ID "" falls back to `checkout01`. The embedded CA matches `certs/isrgrootx1.pem`. Host and device-user counts in both evidence logs are 0. `secret-scan.sh` printed SECRET_SCAN_OK. I checked library behaviour in PubSubClient 2.8 and arduino-esp32 2.0.17 sources. I made no Wokwi runs.

## Overall
The MQTT contract is mostly implemented as specified. Input validation on `display` and `command` is solid and the serial output cannot be injected. The main problems:
- The remote-display timer can overwrite W3 LCD screens.
- A connect attempt can block for far longer than the "a few seconds" the docs claim.
- The W3 regression (Task 3.5) has no recorded run, even though the new connect blocking could plausibly break it.

## Contract checklist (a)
| Item | Result |
|---|---|
| Topics `smartcheckout/{id}/{leaf}` | OK (mqtt_link.cpp:255) |
| Uplink QoS 0 / LWT retained QoS 1 / subscribe QoS 1 | OK (mqtt_link.cpp:109-119) |
| Online status retained, and it replaces the LWT on every connect | OK (:188). A clean `disconnect()` on the reconnect command suppresses the LWT, which is correct |
| rfid/sensor/status fields | OK. Evidence matches |
| display enums: type/led/beep | OK (:220-236) |
| line1/2: ASCII, no `|`, no control chars | OK (:24-34). Truncated to 16 by `strlcpy` into `char[17]` |
| holdMs 0-10000 | Only partly (see M3) |
| cmd ping/beep/reconnect, unknown gives `RX_INVALID|topic=command|` | OK (main.cpp:152-166) |
| Backoff 1 s → 2 s → 5 s cap, reset on success | OK (mqtt_link.cpp:128-135, 122) |
| keepalive 15, buffer 768, client id `n18-<id>` | OK |
| DEVICE_ID default, static_assert, FW "w04" | OK (config.h) |
| Wi-Fi loss calls `WiFi.reconnect()` (Task 3.2 step 3) | **Missing** (see M4) |
| Serial tokens | OK. `RX|command` is printed after acting |

## High

### H1. The remote-display timer overwrites W3 LCD screens
Where: main.cpp:187-194 (`updateRemoteDisplay`), called from loop before the `checkoutPending` gate (main.cpp:441-446).

`remoteDisplayActive` is only cleared when its own timer expires. Nothing in `handleUid`/`handleCheckout`/`showError` clears it.

Failure scenario:
1. A `display` arrives with `holdMs: 3000` (the spec's CHECKOUT_OK value), or the runner's `HELLO N18` with 1500.
2. The user scans a card within that window. The spec explicitly allows scans during a hold. The LCD shows "Coca Cola / Q1 T10000".
3. When the hold expires, `showReady()` wipes the running total. W3 would have kept it on screen until the next event.

The same happens if the hold expires inside the 1.5 s checkout view: "CHECKOUT OK" is replaced by READY before `CART_RESET`.

Serial lines are unchanged, so `checkout.test.yaml` will not catch this. Phase 4, where Node-RED sends a `display` per scan, will hit it constantly.

Fix: set `remoteDisplayActive = false` wherever a local screen is drawn (the `showItemAdded`/`showError`/`showCheckout` paths). "A new display always replaces the current one" should apply both ways.

### H2. Connect attempts can block far longer than documented, and W3 stops responding
Where: mqtt_link.cpp:109 (`client_.connect`). Timeouts are never set on `tlsClient_` or `client_`.

With arduino-esp32 2.0.17 defaults:
- WiFiClientSecure `_timeout` is 30000 ms (WiFiClientSecure.cpp:35).
- `handshake_timeout` is 120000 ms (:40).
- PubSubClient waits up to `MQTT_SOCKET_TIMEOUT` 15 s for CONNACK.

A blackholed broker or stalled handshake freezes `loop()` for up to about 165 s per attempt, retried every 5 s. RFID, Confirm, IR, and the LED/buzzer timers all stop.

Even the normal case costs something. Every retry (for example on wrong credentials, rc=5) does a full TLS handshake, taking about 1-3 s on the ESP32. With a 5 s cap, the device is blocked 20-40% of the time while the broker rejects it.

"W3 still works offline" only holds when Wi-Fi itself is down (mqtt_link.cpp:73-79 returns immediately).

docs/mqtt-topics.md:63-64 says "block vài giây" (blocks a few seconds), which is inaccurate. Fix: in `begin()`, add `tlsClient_.setTimeout(5)`, `tlsClient_.setHandshakeTimeout(5)` and `client_.setSocketTimeout(5)`, then update the doc.

### H3. The W3 regression (Task 3.5) has no evidence, and H2 makes it plausibly flaky
`checkout.test.yaml` now runs with Wi-Fi, NTP and TLS live. The spike measured `MQTT_OK` at about 10.6 s of sim time, which falls inside the W3 scenario.

- **AC03** (duplicate within 2000 ms): the scenario scans, releases, waits 250 ms, then rescans. If the TLS connect block lands between the two reads and lasts more than about 1.75 s, `handleUid` sees a delta of 2000 ms or more. It adds a second item instead of `DUPLICATE_IGNORED`, and the test fails.
- **The 100 ms Confirm press** (checkout.test.yaml:46) is missed if it overlaps a connect.

The run log in docs/decisions/connectivity-spike.md has no Phase 3 entries: neither the W4 run that produced the evidence nor a W3 run. Yet docs/weekly/week-04.md:16 claims "toàn bộ AC01–AC07 vẫn xanh" (all AC01-AC07 still green), and week-04.md:44-45 claims the results are logged in that file.

Required: run Task 3.5 once and log both runs. The claim in week-04.md stays unverified until then.

## Medium

### M1. A retained `command` `{"cmd":"reconnect"}` causes a reconnect loop with no backoff
Where: main.cpp:159-160 and mqtt_link.cpp:61-65.

Topics have no ACLs, so any holder of the three credentials can publish, and the device cannot see the retain flag through PubSubClient. After an accidental `mosquitto_pub -r`, every connect receives the retained reconnect command. The device then disconnects and sets `nextAttemptAt_ = millis()`, so it reconnects immediately.

The result is an endless loop of TLS handshakes, which blocks W3 per H2 and grows `reconnects` without bound. The loop stops only when someone clears the retained message.

Fix: ignore `reconnect` for a few seconds after connect, or route the drop through `scheduleRetry()` so backoff applies. Also state in docs/mqtt-topics.md that `command` and `display` must never be retained.

### M2. The implementer changed the spec and its Verify pass conditions
The diff to phase-03-week04-connected-device.md rewrites the "verbatim" contract from "QoS 1" to the QoS 0/1 split and changes the Verify greps from `^0 smartcheckout…` to `^0 0 smartcheckout…`.

The technical reason is correct: PubSubClient 2.8 `publish()` has no QoS parameter (PubSubClient.cpp:437-441). Only `subscribe` and the will accept QoS.

However, the Failure Protocol says to stop and consult kongming rather than edit pass conditions, and a contract change is a user decision. This needs explicit lead/user sign-off before commit.

### M3. `holdMs` with the wrong type is silently accepted as 0
Where: mqtt_link.cpp:232 (`document["holdMs"] | 0`). With ArduinoJson 7, anything that is not an `int` falls back to 0 and passes validation instead of producing `RX_INVALID`. That includes `"1500"`, `1500.5`, and values above `INT_MAX`. The display is drawn and then immediately replaced by READY.

The same applies to non-string `line1`/`line2`/`led`/`beep`, which fall back to defaults. Negative values are correctly rejected (they wrap above 10000).

Fix: require `document["holdMs"].is<uint32_t>()` when the key is present.

### M4. Wi-Fi loss handling differs from the spec, and `MQTT_DOWN` is inconsistent
- mqtt_link.cpp:73-79 never calls `WiFi.reconnect()`. It relies on the default auto-reconnect, which in 2.0.x only fires for some disconnect reasons.
- On Wi-Fi loss it prints `MQTT_DOWN|rc=<client_.state()>`, which can still be 0 ("connected") because PubSubClient has not noticed yet.
- When the broker drops the connection (keepalive timeout) while Wi-Fi is up, no `MQTT_DOWN` is printed at all. It appears only if the next attempt fails.

Fix: call `WiFi.reconnect()` on a throttled timer. Print `MQTT_DOWN` whenever the state changes from connected to disconnected.

### M5. Runner: a dead subscriber or missing tool burns about 2.5 Wokwi minutes
Where: scripts/test-connected.sh:114-118 and 121-123.

If `mosquitto_sub` exits (bad tester credentials, missing binary, DNS failure), `sleep 2` does not detect it. The publisher then polls forever, and Wokwi runs the full 150 s timeout, waiting for `RX|command|cmd=ping|`. The budget is 50 minutes per account.

The same happens if any `mosquitto_pub` in the publisher subshell fails: `set -e` kills the subshell silently.

Fix: after the sleep, check `kill -0 "$subscriber_pid" || exit 1`. Better, do a round-trip probe (publish a non-retained marker and grep the capture) before starting Wokwi.

### M6. Runner pidfile differs from the spec, and orphans from a SIGKILLed run can break the next run
The plan says the pidfile holds the background-loop PID and the preflight kills stale loops. The implementation stores `$$` and refuses to start if that PID is alive (test-connected.sh:16-23, 103).

After a SIGKILL of the runner, the orphaned `mosquitto_sub` and publisher are never recorded, so they are never killed:
- The orphaned publisher reads the newly truncated capture log. When the new run's button event appears, it publishes a second full sequence. That makes two `cmd=reconnect`, so `reconnect_count -eq 1` fails.
- The orphaned subscriber keeps writing at its old file offset, which corrupts the evidence.

A recycled PID can also block the runner with a false "already running".

Fix: write the child PIDs (or the process group) to the pidfile and kill them in the preflight.

## Low
- **L1.** `/bin/bash` on macOS is 3.2.57. Under `set -u`, `"${empty[@]}"` aborts: I confirmed `a[@]: unbound variable`. `cleanup` (test-connected.sh:54, 59, 64, 72, 77, 82) crashes before `rm -f "$pidfile"` in two cases: when it runs before any job starts (for example, an unset `HIVEMQ_TESTER_USER` at line 105), or when all jobs have already exited. Use `${arr[@]+"${arr[@]}"}`.
- **L2.** `DEVICE_ID` is not validated. `/`, `+`, `#` or a length over about 59 truncates or corrupts `clientId[64]` and `topic[96]`, and `sys` is accepted even though it is reserved. `load-env.sh` already rejects `"`, `\`, `$` and space. The value comes from a trusted build-time env, so this is low.
- **L3.** The firmware hard-codes port 8883 (config.h:35) while the runner honours `HIVEMQ_PORT`.
- **L4.** A payload larger than 768 bytes is dropped by PubSubClient without calling the callback, so no `RX_INVALID` appears. Document it.
- **L5.** An IR edge while `checkoutPending` is true is never seen (loop returns early at main.cpp:446), so a short IR pulse during the 1.5 s checkout view is lost. It matters for the W7 TC07 IR timeout. The answer to (b) otherwise: `mqttLink.loop()`, `updateFeedback`, `updateCheckout` and `updateRemoteDisplay` all run before the early return, so MQTT and display are not starved.
- **L6.** If NTP never succeeds, MQTT is never attempted and nothing is printed. Consider an `NTP_WAIT` token or a timeout message.
- **L7.** The README quick start (README.md:38-41) implies W3 builds without `.env`. The build now fails the `static_assert` without HIVEMQ creds. Note this next to the W3 command.
- **L8.** `setBufferSize(768)` returns a bool (the malloc result), which is not checked.

## Verified OK (risk calibration)
- **Callback re-entrancy.** `ping` publishes inside the PubSubClient callback. This is safe because ArduinoJson 7 copies the strings, the handler uses no `topic`/`payload` after publishing, and PUBACK uses a saved `msgId` (PubSubClient.cpp:402-411). The QoS 1 reconnect command is PUBACKed before `disconnect()`, so it is not redelivered.
- **millis overflow.** All deadlines use signed-difference or subtraction comparisons.
- **Offline behaviour.** `publish*` returns false quickly, `seq` is not consumed, and `handleUid`/`handleCheckout` run unchanged. W3 serial lines are untouched.
- **Serial injection.** `RX|display` echoes only enum values and text validated to 0x20-0x7E without `|`. Commands are echoed only after matching the whitelist.
- **Evidence.** The logs contain no host or user. The IP is the Wokwi-internal address. The retained `1 1 status online:false` first line is a stale LWT and is correctly excluded by the `0 0` greps.
- **Docs.** mqtt-topics.md matches the code except for the blocking claim (H2) and the missing retained-command warning (M1).

## Recommended actions
1. H1: clear `remoteDisplayActive` on local screens.
2. H2: set the TLS, handshake and socket timeouts to about 5 s, and fix the doc wording.
3. H3: run `checkout.test.yaml` once, log both Phase 3 runs in connectivity-spike.md, and only then keep the "AC01–AC07 xanh" claim.
4. M1: reconnect guard. M3: `holdMs` type check.
5. M5/M6/L1: runner preflight and pidfile hardening.
6. M2: get sign-off on the plan edits before commit.

## Metrics
- Build: SUCCESS, no compiler warnings in the filtered output
- Tests: not run by me (Wokwi budget); evidence shows the W4 scenario completed through `MQTT_OK|reconnects=1|`
- Lint: `bash -n` OK

## Plan follow-ups
- Tasks 3.1-3.4: implemented, with the deviations above.
- Task 3.5: not evidenced.
- Task 3.6: docs written; commit and push not done.

## Unresolved questions
- Did the user or lead approve the plan edits in M2 (QoS split and Verify grep change)?
- Should a remote `display` pre-empt the W3 checkout view, or is the checkout view supposed to be gated?

Status: DONE_WITH_CONCERNS
Summary: The MQTT contract is largely met and input validation is sound, but the remote-display timer overwrites W3 LCD state (H1), connect attempts can block for up to about 165 s (H2), and the W3 regression has no recorded run while the new blocking plausibly breaks AC03 (H3).
Concerns/Blockers: H1-H3 should be fixed or verified before commit, and the plan-file edits need sign-off.
