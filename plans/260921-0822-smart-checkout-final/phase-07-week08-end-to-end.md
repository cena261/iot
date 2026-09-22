---
phase: 7
title: "W8 end-to-end integration"
status: completed
priority: P1
effort: "3h"
dependencies: [6]
branch: week-08
---

# Phase 7: W8 end-to-end integration (milestone M4)

<!-- Updated: Red-team 2026-09-21 - event-triggered remote clear, seq-based latency pairing with 4000 ms ceiling, device-side RTT from serial, evidence tags (no overwrite), single-instance preflight, live-only status checks, dashboard-driven downlink evidence, Wokwi budget -->
<!-- Updated: 2026-09-22 - scenario order (user-approved split): the IR tag-timeout step moved to the very end, so no checkout depends on the link after that open-ended wait (a slow Wokwi Cloud run lets HiveMQ drop an idle device); still one Wokwi sim per E2E run. Assert tolerates and reports mid-run reconnects (fixture e). Budget read from a machine line WOKWI_MINUTES_LEFT= in the budget file, decremented by the runner. npm scripts use the glob + TAP form. Task 7.4 reuses w06-remote with the user clicking Thanh toán, Thử còi, Xóa giỏ. The user approved switching Wokwi accounts if minutes run short. -->

## Goal

`./scripts/e2e.sh --tag w08 --runs 2` runs the full demo path twice in a row and produces evidence for Sensor/Input → Network → Middleware → Application and Application → Middleware → Device → Actuator: the guide's normal scenario (30,000 VND), fault scenarios, a real LWT offline event, and measured latencies.

## Workbook W8 row

3h integrate; 2h test both directions; 1h fix integration errors. Deliverable: E2E demo in both directions. M4: uplink + downlink stable. No new features this week.

## Design

- `tests/e2e/capture-mqtt.mjs <out.jsonl>`: subscribes (tester creds) to `smartcheckout/checkout01/#` and `smartcheckout/sys/middleware/status`; writes `{rxMs, topic, retain, payload}` per message; exits on SIGTERM.
- `tests/e2e/remote-clear-after-checkout.mjs`: after the first `checkout` message, waits for the next live `cart` with `totalQty 1` containing `SP001`, then publishes `request {"action":"clear"}` once and exits. Event-triggered, so latency cannot reorder it. It uses the same link-in node as the dashboard "Xóa giỏ" button.
- `firmware/tests/w08-e2e.test.yaml` (≤ 200 steps): `MQTT_OK|reconnects=0|` → Coca (`TOTAL 10,000`) → Oreo (`TOTAL 22,000`) → Oreo again after `delay: 300ms` (`DUPLICATE`; device-clock rule, deterministic) → Milk (`TOTAL 30,000`) → Key Fob (`UNKNOWN_ITEM`) → Confirm (`CHECKOUT_OK`, screenshot `lcd1` → `../../evidence/tmp/e2e-lcd-checkout.png`, which `e2e.sh` moves to `evidence/<tag>-lcd-checkout.png` after a named-tag run) → Coca (`TOTAL 10,000`) → `RX|display|type=CART_CLEARED|` (remote clear) → Confirm (`EMPTY_CART`) → IR (`TX|sensor|type=ir|value=1|`) without scan (`TAG_TIMEOUT`) as the last step.
- `tests/e2e/assert-e2e-log.mjs <mqtt.jsonl> <serial.log>`: asserts exactly one `checkout` with `total 30000`, `totalQty 3`, `itemCount 3`, 3 distinct SKUs; alerts contain `DUPLICATE_SCAN`, `UNKNOWN_UID`, `TAG_TIMEOUT`, `EMPTY_CART`; a live (retain false) `status online:true` during the run and a live `status online:false` (LWT) after the last device event; earlier live offline/online pairs are broker drops that recovered and are reported as `RECONNECTS|n=`. Latency A (broker+middleware, laptop view): the k-th `rfid` pairs with the k-th `display` whose type ∈ {`PRODUCT_ADDED`,`DUPLICATE`,`UNKNOWN_ITEM`} (scans are handled in order; A is clamped at 0 because the two publishers can arrive in either order); latency B (device round trip): from the serial log, `RX|display|…|ms=` minus `TX|rfid|…|ms=` of the same scan. Prints `LATENCY_A|n=|p50=|max=` and `LATENCY_B|n=|p50=|max=`; fails if either max > 4000 ms.
- `scripts/e2e.sh [--tag NAME] [--runs N]` (defaults: tag `tmp-<timestamp>` written under `evidence/tmp/`, runs 1; a named tag writes `evidence/<tag>-*`): preflight — middleware up; retained sys status is `online:true` with `instance == $NODE_RED_INSTANCE` (else `E2E_FAIL|stage=foreign-middleware`); `mqtt-smoke` OK; remaining Wokwi budget ≥ runs × 3 min (machine line `WOKWI_MINUTES_LEFT=` in `docs/decisions/connectivity-spike.md`, else `E2E_FAIL|stage=wokwi-budget`). Per run: clear `checkout01`; start capture + remote-clear helper; `./scripts/test-firmware.sh --timeout 60000 --serial-log <out>-run<k>-serial.log tests/w08-e2e.test.yaml` (was 180000; the scenario needs about 20 s of simulated time and a stuck run could burn 3–7 wall minutes — user decision 2026-09-22); wait up to 45 s for the LWT; stop helpers (trap); assert; append the run to the budget log and lower `WOKWI_MINUTES_LEFT` by the run's wall-clock minutes. Prints `E2E_OK|tag=<tag>|runs=<N>`.

## File inventory

| Action | Path |
|---|---|
| Create | `tests/e2e/capture-mqtt.mjs`, `tests/e2e/remote-clear-after-checkout.mjs`, `tests/e2e/assert-e2e-log.mjs` |
| Create | `tests/e2e/assert-e2e-log.test.mjs`, `tests/e2e/fixtures/sample-run.jsonl`, `tests/e2e/fixtures/sample-serial.log` |
| Modify | `package.json` (`"test:e2e-assert": "node --test --test-reporter=tap \"tests/e2e/**/*.test.mjs\""`, `"e2e": "./scripts/e2e.sh"`) |
| Create | `firmware/tests/w08-e2e.test.yaml` |
| Create | `scripts/e2e.sh` |
| Create | `evidence/w08-*` (generated, tracked) |
| Create | `docs/e2e-results.md` |
| Create | `docs/weekly/week-08.md` |
| Modify | `README.md` (quick start `./scripts/e2e.sh --runs 1`) |
| Modify | only bug fixes found by E2E, each with a regression test |

## Tasks

### Task 7.0 — Pre-phase scout
- **Steps:** `git switch week-07 && git switch -c week-08`; list scenarios and test scripts; start middleware; read the Wokwi budget.
- **Verify:** `npm run test:unit && npm run test:middleware && npm run test:dashboard` print `# fail 0` each.

### Task 7.1 — Assertion script (test-first against fixtures)
- **Steps:** hand-write realistic fixtures matching the contract; `assert-e2e-log.test.mjs` asserts the script passes on them and fails when (a) the checkout total is 29000, (b) the live LWT line is removed, (c) a `PRODUCT_ADDED` display arrives 4500 ms after its `rfid`, (d) `TAG_TIMEOUT` display is the only display after an `rfid` (must not be paired); (e) a mid-run live offline/online pair is reported as a reconnect and not mistaken for the final LWT. Then implement.
- **Verify:** `npm run test:e2e-assert` prints `# fail 0`.

### Task 7.2 — Capture and remote helpers
- **Steps:** implement both helpers on `tests/helpers/mqtt-client.mjs`.
- **Verify:** `node --env-file=.env tests/e2e/capture-mqtt.mjs evidence/tmp/capture-check.jsonl & cap=$!; sleep 5; ./scripts/mqtt-smoke.sh; kill $cap; grep -c 'sys/middleware/status' evidence/tmp/capture-check.jsonl` prints ≥ 1.

### Task 7.3 — Scenario and runner
- **Steps:** write the scenario and `scripts/e2e.sh`; add npm scripts.
- **Verify:** `./scripts/e2e.sh --tag w08 --runs 2` prints `E2E_OK|tag=w08|runs=2` and two `LATENCY_A|…` + two `LATENCY_B|…` lines; `test -s evidence/w08-lcd-checkout.png && echo SHOT_OK` prints `SHOT_OK`.

### Task 7.4 — Dashboard-driven downlink evidence
- **Steps:** with a background `test-firmware.sh` run of `tests/w06-remote.test.yaml` (it scans one item, then waits for a beep and a cleared cart), the user presses "Thanh toán", then "Thử còi", then "Xóa giỏ" on the dashboard, and save `evidence/w08-dashboard.png`; record in `docs/e2e-results.md` that the dashboard buttons and the MQTT `request` topic feed the same link-in nodes.
- **Verify:** `test -s evidence/w08-dashboard.png && echo SHOT_OK` prints `SHOT_OK`.

### Task 7.5 — Fix loop (only if 7.3 fails)
- **Steps:** Failure Protocol for any failure; every accepted fix gets a reproducing unit/black-box test; re-run the narrow test, then `./scripts/e2e.sh --tag w08 --runs 2`. No new features.
- **Verify:** same as 7.3.

### Task 7.6 — Results doc, weekly report, commit, push
- **Steps:** `docs/e2e-results.md`: date, CLI/firmware/Node-RED versions, per-run PASS/FAIL, LATENCY_A and LATENCY_B p50/max with their definitions, links to evidence, both data-flow directions spelled out. `docs/weekly/week-08.md` (M4). README. `git add -A` → `./scripts/secret-scan.sh` → commits `test: add end-to-end runner with latency measurement`, `docs: add end-to-end results and week 8 report` → push `week-08`.
- **Verify:** `grep -c 'PASS' docs/e2e-results.md` prints ≥ 2; `git ls-files 'evidence/w08-*' | wc -l | tr -d ' '` prints ≥ 5; `git ls-remote --heads origin week-08` prints one line.

## Test scenario matrix

| Priority | Scenario | Evidence |
|---|---|---|
| Critical | guide scenario 30,000 VND end-to-end | assert + LCD screenshot |
| Critical | remote clear (Application → Device) reaches LCD | `CART_CLEARED` serial + dashboard screenshot |
| Critical | repeatability: 2 consecutive runs | `E2E_OK|tag=w08|runs=2` |
| High | real LWT after sim stops | assert (live status) |
| High | latencies measured and bounded | `LATENCY_A/B` ≤ 4000 ms |

## Dependency map

- Needs phases 3–6. Blocks phase 8.

## Risks

- Wokwi runs this phase: ≤ 4 (2 + at most 2 fix-loop runs); the runner refuses to start when the budget is short.
- LWT timing: keepalive 15 s × 1.5 ≈ 23 s; capture waits 45 s.

## Security

- Evidence holds topics/payloads only; the scan runs before commit.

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
