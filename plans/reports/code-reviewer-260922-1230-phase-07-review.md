# Code Review: Phase 7 (week-08 end-to-end integration)

## Scope
- Files: `scripts/e2e.sh`, `tests/e2e/{assert-e2e-log,assert-e2e-log.test,capture-mqtt,remote-clear-after-checkout}.mjs`, `tests/e2e/fixtures/*`, `tests/helpers/mqtt-client.mjs`, `firmware/tests/w08-e2e.test.yaml`, `package.json`, `evidence/w08-*`, `docs/e2e-results.md`, `docs/weekly/week-08.md`, `README.md`, `docs/decisions/connectivity-spike.md`, the plan diff, and the untracked week-7 journal.
- Focus: the uncommitted diff on `week-08` (HEAD is still the `week-07` tip). Read-only review.
- What I ran:
  - Test suites: `test:unit` 25/25, `test:middleware` 15/15, `test:dashboard` 7/7, `test:e2e-assert` 7/7.
  - `assert-e2e-log.mjs` on w08 run1, w08 run2 and the calibration capture in `evidence/tmp`. It reproduces every number in the docs.
  - Syntax: `bash -n` and `node --check` on all new scripts.
  - Two 5 s captures into the scratchpad: one ended by its own timer, one by SIGTERM. Both flushed 3 complete lines.
  - bash 3.2 (`/bin/bash`) EXIT-trap probes in scratch for fail, SIGTERM, SIGHUP and process-group SIGINT. The trap ran and stopped the background child in every case. Only SIGKILL leaves orphans.
  - The `record_run` Python on a scratch copy of the budget doc.
  - Assert probes on real evidence (below).
- I checked the wait-serial semantics against the wokwi-cli **v0.27.1** source. `WaitSerialCommand` calls `client.waitForSerialBytes`, which adds a server-side `serial-bytes` pause point. The simulation pauses exactly at the match and stays paused through the following `set-control` steps. It resumes only when the next wait or delay arms its own pause point. `--timeout` is simulated milliseconds (`timeoutNanos = timeout * millis`).

## Overall
The implementation follows the updated spec. The runner, helpers and scenario worked on real runs, and the evidence and docs numbers match. There are no security defects and no regressions. There is one real flake in the assert: Latency A fails any run whose reply reaches the capture before its scan, and the evidence already shows a 0 ms sample. The reconnect metric has a blind spot in exactly the window the scenario reorder was designed around. Task 7.4 is not done until `evidence/w08-dashboard.png` exists, and two docs already link to that file.

## Critical
None.

## High

**H1. `latency-A-reply-before-scan` fails correct runs.** Location: `tests/e2e/assert-e2e-log.mjs:61`, applied to Latency A at `:102-107`.
Latency A is the capture's receive time of `display` minus its receive time of `rfid`. These two messages come from different publishers (the device and Node-RED). MQTT only guarantees order per publisher and topic, and HiveMQ Cloud routes them on different paths. In `evidence/w08-run2-mqtt.jsonl`, the Oreo `rfid` (seq 2) and its `PRODUCT_ADDED` both have `rxMs` 1790054837757 (lines 11–12, relative 59913), so the measured latency is 0 ms. Here the capture got the rfid about one full Node-RED round trip after Node-RED did.

Probe: I shifted that rfid by +1 ms and got `ok=false, latency-A-reply-before-scan`. So a correct run fails and costs about 2 of the 14 remaining Wokwi minutes. One of the 18 real samples already sits on the boundary. The ordinal pairing is still correct when this happens; only the guard misfires.

Fix: keep the negative check for B only (the device clock is monotonic, so a negative B really means mis-pairing). For A, clamp at 0 or report `min=` without failing. Also add the capture-side skew caveat to the LATENCY_A definition in `docs/e2e-results.md:32`. "Broker + middleware" cannot produce 0 ms.

## Medium

**M1. Task 7.4 is incomplete, and the docs already link its screenshot.**
- `evidence/w08-dashboard.png` does not exist, so the 7.4 Verify (`test -s … && echo SHOT_OK`) fails today.
- `docs/e2e-results.md:43` and `docs/weekly/week-08.md:12` cite the file. Committing without it leaves a dangling link.
- The rest of the 7.4 claim is verified. `middleware/node-red/data/logs/events.jsonl` has `CHECKOUT_SUCCESS source=dashboard` (05:31:37Z), `REMOTE_COMMAND cmd=beep source=dashboard` (05:31:41Z) and `CART_CLEARED source=dashboard` (05:31:44Z). In flows.json, `li_clear` links from both `lo_clear` and `lo_dash_clear`, and `li_checkout` links from both `lo_checkout` and `lo_dash_checkout`.

**M2. `RECONNECTS` misses drops after the last device event and miscounts a stale LWT.** Location: `assert-e2e-log.mjs:98`.
The count only includes offline statuses with `rxMs < lastDeviceMs`, and the last device event is `sensor ir=0`. The idle drop that the reorder was meant to contain happens during the final TAG_TIMEOUT wait, which comes after that event.

Probe on run2: I added a live offline status at ir=0+2 s and an online status at +4 s. The result was `ok=true, reconnects=0`.

The reverse error also exists. A late LWT from an earlier session, such as a manual w06-remote run just before, lands at the start of the capture and counts as a reconnect.

The docs state "không reconnect" as M4 stability evidence (`e2e-results.md:49`, `week-08.md:13`). The claim is true for the current evidence (each capture has exactly one live online and one terminal LWT), but the metric could not have detected a drop in that window.

Fix: after a valid terminal LWT, count the live `online:false` statuses that come after the first live `online:true` and before the terminal one. Add a fixture case for a drop after the last event.

**M3. A dead helper or capture wastes a Wokwi run.** Location: `scripts/e2e.sh:106-118`.
- The capture has a readiness gate (a non-empty file). The remote-clear helper has none, and nobody checks its liveness.
- In `remote-clear-after-checkout.mjs:11`, `connectTester` is outside the `try`. A connect failure (TLS, DNS, session limit) becomes an unhandled rejection, and the helper exits within about 1 s. Its output goes to a file nobody reads.
- The scenario then waits at `RX|display|type=CART_CLEARED|` until the 180 s simulated timeout.
- Likewise, if the capture's socket closes mid-run, the capture exits 0 silently (`reconnectPeriod: 0`, no `close` handler, only an unref'd timer). The run is spent, then the assert fails.

Fix:
- The helper prints `REMOTE_CLEAR_READY` after subscribing, and wraps the connect in the `try`.
- `e2e.sh` waits for that line, like the capture gate, and checks `kill -0 "$capture_pid" "$helper_pid"` right before `test-firmware.sh`.
- The capture exits non-zero with `CAPTURE_LOST` on an unexpected `close`.

**M4. A failed run can cost more than the budget reserves, and the gate conflicts with the doc's own rule.** This is a spec and user decision, so options are listed rather than a fix.
- The scenario finishes at about 17.6 s of simulated time (serial `ms=17603`). `--timeout 180000` (`e2e.sh:118`, the spec value) lets any missed wait burn 180 s of simulated time. Week 7 measured 120 s simulated taking 289 s of wall time, so one failure can take 3–7 min. The gate reserves 3 per run.
- The gate is `minutes_left ≥ runs×3` (`e2e.sh:94`). `connectivity-spike.md:52` says to stop CLI runs below 10 minutes. With 14 left, `--runs 2` passes and leaves about 10; a following `--runs 1` passes at 10 and leaves about 8.
- Options: (a) `--timeout 60000` (3× margin); (b) gate on `minutes_left - runs*3 >= 10`; (c) keep the current behaviour and reword line 52.

## Low
- **L1. `record_run` robustness** (`e2e.sh:66-82`).
  - The write is not atomic (`open(path,'w')`). An interrupt mid-write could truncate a tracked doc that holds uncommitted log rows.
  - If the doc layout changes (for example the log heading is renamed), `max()` raises `ValueError`. `set -e` then aborts without an `E2E_FAIL` line. On the failure path it aborts before `fail` prints the stage.
  - The budget is charged even when the failure came from `pio`, lint or clear-cart, before Wokwi started.
  - Verified: the Python edit is correct and leaves the file unchanged on error. 61 s gives ceil → −2, the row is inserted after the last table row, and the trailing newline is kept. The heading bytes match in the doc and the script. macOS decodes argv as UTF-8 regardless of locale.
  - Fix: write to a temp file and `os.replace`; `record_run … || printf 'E2E_WARN|stage=budget-log\n'`.
- **L2. Named-tag reruns overwrite tracked evidence without warning, and can mix invocations** (`e2e.sh:30-36,101-104`).
  - A later `--tag w08 --runs 1`, or a failing fix-loop rerun, replaces `w08-run1-*` but leaves `w08-run2-*` and the png from the earlier invocation.
  - A failing run's capture lands directly in `evidence/`, where `git add -A` will pick it up.
  - Fix: refuse when `evidence/<tag>-*` exists (or add `--force`), or stage outputs in `evidence/tmp` and move them only after `E2E_OK`.
- **L3. The LWT poll starts after `test-firmware.sh` returns** (`e2e.sh:122`). If the LWT arrives earlier (slow CLI teardown), the loop idles the full 45 s. The assert still passes, so this only costs time. Fix: poll for an LWT line after the last `/sensor` line.
- **L4. No preflight check on the R6 idle timeout.** The container has `CART_IDLE_TIMEOUT_S=300` (checked with `docker exec … printenv`). The week-7 evidence used 20 s, and a slow run at that setting would let R6 clear the cart mid-scenario. Optional fix: a preflight that requires ≥ 60.
- **L5. Capture stderr goes to the terminal** (`e2e.sh:106`). A DNS or TLS error from mqtt.js can include the broker host. Fix: redirect to `evidence/tmp/<tag>-run<k>-capture.txt`, as the helper already does.
- **L6. Docs.**
  - `week-08.md:34` says "4 trường hợp phải báo lỗi". There are 5: (a), (b), (c), (d) and missing-alert.
  - `README.md:53` says "khoảng 1,5 phút" per run, but the runner charges ceil(77–95 s) = 2.
  - `connectivity-spike.md:87` still says "Tài khoản 2 còn khoảng 23 phút", next to `WOKWI_MINUTES_LEFT=14`.
  - New log rows use the account label "hiện tại" instead of an account id, and put wall time including the build into the "Thời gian mô phỏng" column.
  - p50 is nearest-rank (the lower median for even n); state that in the definition.

## Informational
- The pairing differs from the plan text. The plan says "first later display"; the code uses ordinal k-th↔k-th pairing, which `e2e-results.md:34` documents. Ordinal pairing is the better choice because it tolerates reordering. Update the plan's Design line.
- Fixtures: `sample-run.jsonl` marks live `cart` messages `retain:true`, but real captures deliver them `retain:false`. No test covers "LWT present but before the last device event".
- Stable-artifact rule: test names `(a)`…`(e)` mirror plan labels, and `e2e-results.md:43` cites "Task 7.4".
- The week-7 journal is untracked on `week-08`. Commit it on its own (as in `516b223`), not inside the week-8 commits through `git add -A`.
- The remote helper's real maximum lifetime is 2 × maxSeconds, because each of its two waits gets its own `maxMs`.
- Pre-existing issue, not phase 7: `fn_device_status` decides "rebooted" from the uptime at connect. Both w08 simulation boots logged `scanTimestampsReset:false` (05:25:22Z uptime 9, 05:27:12Z uptime 13). The E2E is safe only because `--clear-cart`, checkout and remote clear reset `lastScan`. On real hardware, a reboot with a longer connect time keeps stale `lastScan`, and a scan landing within 2 s after an old `ms` gives a false DUPLICATE. Worth a week-9 look.

## Explicit checks requested
- **(a) Acceptance.**
  - 7.0 ✓ (re-run).
  - 7.1 ✓ (7/7).
  - 7.2 ✓ (the capture records the retained sys status and flushes on SIGTERM and on its timer).
  - 7.3 ✓ (`evidence/tmp/w08-e2e-output.txt` has `E2E_OK|tag=w08|runs=2` plus 2×A and 2×B lines; png present).
  - 7.4 ✗ (png pending, M1).
  - 7.5 not needed.
  - 7.6 pending: secret-scan, commits and push are not done yet. `grep -c PASS` gives 3; 6 w08 evidence files are present, plus the png once added.
- **(b) Ordinal pairing holds for every flow listed.**
  - `display` is never retained, and the capture drops retained messages anyway.
  - test01 traffic is not subscribed.
  - Pre-run and remote `CART_CLEARED`, R6 (CART_CLEARED + CART_ABANDONED), `TAG_TIMEOUT`, `CHECKOUT_OK` and `EMPTY_CART` are all outside the reply set.
  - `fn_scan` emits exactly one display per validated rfid. `INFO` (products not loaded) is outside the set and fails loudly.
  - The real weakness is H1.
  - Terminal LWT: a final LWT before the last device event cannot happen (about 10 s TAG_TIMEOUT window). A ping-triggered `online:true` is harmless unless it is the last status, and then the run correctly fails.
  - Regexes are unanchored, so they tolerate the wokwi-cli lost-newline concatenation (seen as `MQTT_OK|…|TX|rfid…` and `RX|command|cmd=beep|RX|display…`). The truncated trailing `TAG_TIMEOUT` line is not a reply type.
  - Empty inputs fail with every failure listed (probe).
- **(c) Runner.**
  - Preflight order matches the spec. Exit codes: usage 2, fail 1, success 0.
  - The EXIT trap covers every non-KILL path (tested on bash 3.2). Orphans after SIGKILL are bounded (capture 900 s, helper ≤ 1200 s). An orphaned helper stuck after a checkout could clear the cart after the next run's first Coca, so it is rare but real.
  - The LWT `grep -F` pattern matches line 43 of both run captures byte for byte, and `"retain":false` excludes the retained LWT.
  - Pipefail plus `grep -q` SIGPIPE is not a risk here because the tail is about 2 lines.
  - Screenshot: the relative path resolves to `evidence/tmp` (no stray `~/Documents/evidence`). The move per run leaves run 2's png, which the doc states. Tmp and named paths are correct.
- **(d) Helpers.**
  - The capture flushes on SIGTERM and on its timer.
  - `since: checkoutIndex + 1` is correct: `findIndex` pins the first live checkout even if several packets arrived in one tick, and `waitFor` scans earlier messages first.
  - The `onMessage` option is backward-compatible; the only other caller (the middleware test) passes 15/15.
- **(e) Scenario and wait-serial.**
  - Pause-point semantics mean `CART_CLEARED` cannot print before its wait is armed: the simulation is frozen from the Coca match through `set-control`. The helper's trigger (the Coca `cart`) plus a round trip then comes after the resume.
  - The only unwatched windows are `delay` steps. None of the awaited lines can print during them: Confirm TX fires on the debounced release (50 ms after the wait is armed), and IR TX fires 50 ms after the press.
  - The IR step depends on the remote clear emptying `lastScan`; otherwise `tagReadRecently` would suppress R4. It does empty it (`clearCart` → `emptyCart`).
  - Duplicate margin: the gap is 546 ms (run1) and 580 ms (run2) of device time against the 2000 ms window, about 1.4 s of headroom (worst device RTT observed was 366 ms).
- **(f) Docs vs evidence.**
  - Every latency, p50, max and wall time in `e2e-results.md` and `week-08.md` matches the assert output and the budget rows.
  - Versions match the Dockerfile, `platformio.ini` and `FW_VERSION`.
  - `WOKWI_MINUTES_LEFT=14` is consistent with 23 − (1+2+2+2) − 2 (the manual w06-remote run).
  - No broker host, credentials or token patterns in any new file or in `evidence/tmp/*wokwi.txt`.
- **(g) Regressions.** None found.

## Recommended actions
1. H1: drop the negative guard for A (keep it for B) and document the skew. This matters before any rerun, because a failure costs Wokwi minutes.
2. M1: add `evidence/w08-dashboard.png` before committing.
3. M3: add the helper READY gate, the liveness check and the capture `close` exit.
4. M2: fix the reconnect count and add a fixture case.
5. M4: ask the user to choose the timeout and gate option.
6. L1–L6 and the informational items as time allows. Commit the journal separately.

## Unresolved questions
- Does the user want the budget gate to include the 10-minute floor, or should `connectivity-spike.md:52` be reworded?
- Should named-tag reruns refuse to overwrite existing `evidence/<tag>-*`?

Status: DONE_WITH_CONCERNS
Summary: Phase 7 matches the updated spec, the evidence reproduces, and there are no security issues or regressions. One assert guard (Latency A reply-before-scan) can fail a correct run, as a real 0 ms sample shows.
Concerns/Blockers: Task 7.4 screenshot missing (docs link it); H1 flake; RECONNECTS blind after the last device event; Wokwi budget exposure (180 s timeout vs 3 min/run gate, 10-min floor conflict) needs a user decision.
