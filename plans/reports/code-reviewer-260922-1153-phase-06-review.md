# Code Review – Phase 6 (week-07 automation rules)

## Scope
- Files: checkout-core.cjs, flows.json (fn_validate, lo_ir/li_ir, fn_tag_arm, fn_tag_cancel, trig_tag, fn_tag_timeout, fn_device_status, out_ingest_alert, inj_abandon, fn_abandon), docker-compose.yml, firmware main.cpp/config.h, unit + middleware tests, 3 Wokwi scenarios, evidence/w07-*, docs (test-cases, node-red-flow, week-07, README, connectivity-spike), plan diff, untracked week-6 journal.
- Focus: uncommitted diff on `week-07`. Read-only.
- Checks I ran: unit 23/23, middleware 13/13, dashboard 7/7, `pio run` SUCCESS (RAM 14.3%, Flash 72.3%). Flows lint: no dangling wires or links, output counts match wires, every function body parses. Value-based secret scan of all 21 changed/new files in a scratch repo: `SECRET_SCAN_OK`.
- Trigger node semantics checked against the container's `89-trigger.js`: `bytopic` gives one timer per `msg.topic`; `reset` deletes only that topic's timer; `op2type pay` sends a clone of the arming msg (so `deviceId` and `payload.ms` survive); with `extend:false` a repeat IR while armed is ignored.
- Broker `protocolVersion: 4` means `rap:true` has no effect, so live retained LWTs reach the existing subscription with retain=0. This confirms the R5 premise.

## Overall
The implementation matches the spec, and the tests and build pass. There are no blocking or security defects. The main risks are two R4 edge cases that cause false `TAG_TIMEOUT` on the real device, and docs that were only partly updated (node-red-flow.md still describes week-6 behaviour in several places).

## Critical
None.

## High
None.

## Medium

**M1. R4 false timeout when the tag is read before the IR edge.** Location: flows.json `fn_tag_arm` / `li_ir`.
`fn_tag_cancel` resets only a timer that is already running. If `rfid` reaches Node-RED before `sensor ir=1`, the timer starts after the reset and fires 10 s later. Two ways this happens:
- the reader picks up the tag as the item approaches, before the item breaks the IR beam;
- both happen in the same loop, where `readRfid()` runs before `readIrChange()` (main.cpp:325-327).

Failure: the customer scans Coca, then the IR edge arrives. The device shows `Coca Cola / TOTAL 10,000`, but about 10 s later it shows `TAG NOT FOUND / SCAN AGAIN` and a `TAG_TIMEOUT` alert appears on the dashboard, even though the scan worked. PRODUCT_ADDED holds for 10 s, so the error replaces it right when it expires. The Wokwi and black-box tests always send IR first, so they cannot catch this.

Fix: in `fn_tag_arm`, skip arming when the device accepted a tag shortly before the IR edge, using the device clock. For example, return null if some `v` in `Object.values(carts[id]?.lastScan||{})` satisfies `0 <= irMs - v < 5000`. Or have `fn_tag_cancel` record `lastTagMs[deviceId]` in the memory store and compare against that.

**M2. R4 timer survives checkout, clear and abandon.** Location: flows.json. Only `li_scan` feeds `fn_tag_cancel`; `li_checkout`, `li_clear` and `fn_abandon` do not.
Failure: IR=1 (the customer puts a bag down), then Confirm within 10 s. The device shows `CHECKOUT OK`, and 10 s later `TAG NOT FOUND` plus a `TAG_TIMEOUT` alert for a closed transaction. The same happens after the dashboard "Xóa giỏ".
Fix: also wire `li_checkout`, `li_clear` and `fn_abandon` into `fn_tag_cancel`. `fn_abandon` would need a third output or a link. Alternatively, `fn_tag_timeout` can drop the event when the cart's `updatedAt` is later than the IR arrival time.

**M3. `docs/node-red-flow.md` is stale beyond the new sections.**
- The mermaid flowchart (lines 13-40) has no trigger, `fn_tag_timeout`, R6 inject or R5 alert path.
- The node table (lines 46-56) still says "IR và tin bị từ chối → chỉ ghi log". R5 is described as "ghi log khi thay đổi", which is no longer true: it now alerts on offline and logs only offline and recovery. There are no rows for `per-device timer` / `tag window` / `tag timeout` / `abandoned carts`.
- "Giới hạn đã biết" (around line 123) still says the device gets no feedback when Node-RED is down. E1 now covers that case.

**M4. The tag-cancel evidence contradicts the docs' "no long idle" claim.** `evidence/w07-tag-cancel.log` ends with `MQTT_DOWN|rc=-3|` → `MQTT_OK|reconnects=1|` inside the 12 s wait. Meanwhile `docs/test-cases.md` (Ghi chú) and `week-07.md` ("scenario R4 không còn đứng yên lâu…") say the scenario no longer depends on idling, and the spike log row says only "đạt".

The pass is still valid, and here is why. `PRODUCT_ADDED` arrived on the original connection. Node-RED handles scan and reset in the same synchronous pass. Any earlier timeout would have been published before PRODUCT_ADDED on the same ordered connection, and it was not received. After the reset no timer exists. The docs should state this reasoning and the drop, not claim the drop is gone.

## Low

**L1. Numbers and root cause in the docs are inconsistent.**
- `week-07.md` says "R4 (timer 5 s)"; the timer is 10 s.
- It says "7 lần chạy", but the spike log lists 6 phase-6 runs: no-response, tag-timeout, then 4 tag-cancel runs.
- The 5.2 s delay is called "độ trễ mạng" in node-red-flow.md (R4 paragraph and Khác biệt) and in test-cases.md. week-07.md and the spike log attribute it to Wokwi slowdown ("1 s thiết bị ≈ 5 s thật"). The plan says ≈2.4×. Pick one explanation (simulator slowdown) and use it everywhere.

**L2. Unescaped `|` inside code spans in tables breaks GFM cells.**
- `docs/test-cases.md` TC09 (`NO_RESPONSE|after=rfid|`) and TC11 (`RX|command|…`, `RX|display|…`): the extra cells are dropped or shifted, so the "Kiểm chứng" column shows fragments.
- `week-07.md` results rows for the Wokwi commands and outputs have the same problem.
- week-03.md already uses `\|`; follow that convention. week-06.md line 12 has the same pre-existing bug.

**L3. Blank lines split the run-log table in `docs/decisions/connectivity-spike.md`** (lines around 72-80). Rows after a blank line render as plain text. There was one pre-existing blank line; this diff adds two more.

**L4. E1 edge cases (main.cpp:169-183).**
- `responsePending` is not cleared on MQTT disconnect. A pending E1 fires `NO RESPONSE / CHECK SERVER` over the `OFFLINE` screen from E2.
- If Node-RED is slow rather than down (reply > 6 s), the late PRODUCT_ADDED still lands. A customer who rescans after `NO RESPONSE` more than 2 s later gets the item added twice.
- Neither blocks this phase, since the phase-7 latency ceiling is 4 s. Consider disarming on link loss and noting the double-add risk in the limitations.

**L5. `CART_IDLE_TIMEOUT_S` is not validated.** Location: `fn_abandon`. `Number(env) || 300` accepts negative values. With `-1`, every SCANNING cart is cleared on the next 10 s tick. Clamp it, for example `idleS > 0 ? idleS : 300`.

**L6. `fn_device_status` does not validate the device id.** It takes `deviceId` straight from the topic (pre-existing) and now also publishes alerts with it. For example, `smartcheckout/sys/status {"online":false}` produces an alert on `smartcheckout/sys/alert`. Prototype names are harmless here: I checked `__proto__` and `constructor`, and uptime comparisons return false. Still, reusing `DEVICE_ID_PATTERN` + `RESERVED_DEVICE_IDS` (for example via a small `validDeviceId` export) keeps the check in one place.

**L7. R5 blind spot, not documented.** If the device drops while Node-RED is disconnected from the broker, the LWT is replayed as retained when Node-RED resubscribes. The state is recorded but no alert is raised. This follows from the spec, but it should be listed in the known limitations.

**L8. R6 notes.**
- The screenshot evidence came from MQTT-injected `checkout01` scans, not the VS Code simulator the spec asked for. week-07.md discloses this.
- The screenshot is consistent: last scan 09:19:37, alert 09:20:06, which is 29 s with the 20 s timeout plus the 10 s tick. Docs could say the effective idle is timeout + up to 10 s.
- `test01` carts left SCANNING by the black-box run are abandoned 5 min later, which adds `CART_ABANDONED` noise to events.jsonl. This cannot flake tests because `beforeEach` clears the cart.

**L9. Trivial.** The main.cpp header comment still says "(week 5)".

## Verified correct
- **R4.** Isolation per device (topic = deviceId). Reset cancels only that device's timer. Unknown, duplicate and products-not-loaded scans all cancel, which is right because a tag was physically read. Retained IR is rejected before arming. IR=0 never arms.
- **R5.**
  - The truth table matches the spec, plus the first-ever-online row.
  - Retained messages only record state.
  - The reboot reset block is unchanged and only runs for live messages.
  - The alert payload `{deviceId, code, severity, message, ts}` matches the `alert` contract and code list in docs/mqtt-topics.md, with `retain:false`.
- **R6.**
  - `updatedAt` is refreshed by every processed scan (added, duplicate, unknown), by checkout (including empty-cart), by clear and by abandon. IR and products-not-loaded scans do not refresh it.
  - The flow functions are synchronous, so there is no get/set interleaving with scans.
  - Clear and abandon log separately (`CART_CLEARED` vs `CART_ABANDONED`).
- **E1.**
  - Armed only after a successful publish; offline rejects do not arm it.
  - Any valid display disarms it, including `holdMs:0`.
  - The local screen cancels the remote hold, and the wrap-safe comparison is correct.
  - `TAG_TIMEOUT` is in the firmware's display type allow-list.
- **No regressions to phases 3-5:** all existing tests pass.

## Phase-6 acceptance
- Task 6.1: done. Unit table covers all 6 spec rows, plus the first-ever-online and retained rows.
- Task 6.2: done. Black-box (a), (b) and (c) pass (13/13, run by me). The Node-RED restart check was manual (reported by lead).
- Task 6.3 and 6.4: done. The logs show `NO_RESPONSE|after=rfid|` and `RX|display|type=TAG_TIMEOUT|`, and tag-cancel has no timeout (see M4). The PNG exists and contains no secrets.
- Task 6.5, partly done:
  - `grep -c '^| TC'` = 11.
  - There are 4 `evidence/w07-*` files, but they are untracked. The `git ls-files` ≥ 4 check will pass only after commit.
  - Commits, secret-scan on the real index, and push are pending.
- Wokwi budget: 6 logged runs against 3 planned, with the reasons recorded.

## Recommended actions
1. Fix M1: skip arming when a tag was read shortly before IR. Add a black-box case: rfid first, then IR → no `TAG_TIMEOUT` within 12 s.
2. Fix M2: wire checkout, clear and abandon to the R4 reset.
3. Update node-red-flow.md for M3, correct M4 and L1 in test-cases.md, week-07.md and the spike log, and fix L2 and L3.
4. Optional: L4 (disarm E1 on link loss), L5 (clamp the timeout), L6 (shared device-id check).

## Metrics
- Tests: unit 23/23, middleware 13/13, dashboard 7/7; firmware build OK.
- Lint/type: no TS/linter in repo scope; flows function bodies parse.
- Secret scan (scratch index of all changed files): OK.

## Unresolved questions
- Physical layout on real hardware: can the RFID read happen before the IR edge? This decides whether M1 is theoretical or will show up in demos.
- Should R4 be suppressed while the cart is in checkout or after a clear (M2)? This is a product decision; I recommend yes.

Status: DONE_WITH_CONCERNS
Summary: Phase 6 meets its acceptance criteria and all tests and the build pass with no secrets. Two R4 edge cases cause false TAG_TIMEOUT alerts (tag read before the IR edge; timer not cancelled by checkout/clear), and several docs are stale or inconsistent.
Concerns/Blockers: M1/M2 correctness on real hardware; node-red-flow.md sections still describe week-6 behaviour; the tag-cancel evidence shows an MQTT drop that the docs say no longer happens.
