---
phase: 6
title: "End-to-end harness and atomic live evidence"
status: pending
priority: P1
effort: "9h"
dependencies: [1, 2, 3, 4, 5]
branch: redesign/uniqlo-wokwi-bulk-checkout
---

# Phase 6: End-to-end harness and atomic live evidence

## Goal

Prove the complete Wokwi basket journey twice with exact device, MQTT, Node-RED and same-run Dashboard correlation, then publish the complete evidence set atomically so a partial or failed attempt can never masquerade as the final tag.

## Context Links

- [Plan overview](./plan.md)
- [Firmware adapter](./phase-03-wokwi-basket-and-device-adapter.md)
- [Session orchestration](./phase-04-nodered-session-orchestration.md)
- [Customer dashboard](./phase-05-checkout-dashboard-experience.md)
- [Current E2E runner](../../scripts/e2e.sh)
- [Current log assertion](../../tests/e2e/assert-e2e-log.mjs)

## Key Insights

- A green log is meaningful only when boot, epoch, session, revision and order correlations agree; array order is not correlation.
- Host latency is measured at causally ordered entry/commit-publish points inside one Node-RED process with one monotonic clock. Device latency compares firmware `millis()` within one boot. Capture arrival order across different MQTT publishers is never used as a clock and host/device clocks are never subtracted.
- Phase 5 seeded-browser tests prove UI states in isolation; a read-only browser observer must also prove that each real Wokwi run reached the Dashboard.
- Immutable evidence means a completed tag directory published all at once, not individual files written into their final names while the run is still fallible.

## Requirements

- Run credential-free assertions before spending Wokwi minutes, and use exactly one healthy local Node-RED instance.
- Measure complete-cycle-to-ready and confirm-to-feedback paths against the 4000 ms ceiling on both valid host and device clocks.
- Exercise local Confirm rejection in `NEEDS_ATTENTION` and after checkout; neither press may produce a Confirm uplink or another order.
- Treat terminal LWT, helper health, cleanup, same-run Dashboard observation and all two-run assertions as mandatory gates.
- Publish only redacted final artifacts; `.env`, broker host, credentials, helper diagnostics and failed attempts remain outside the final evidence directory.
- Acquire the path-safe tag lock and the shared per-device execution lease before any broker mutation, helper launch or budget reservation, and hold both through cleanup/promotion/ledger completion. Accounting uses a separate short-lived ledger mutex and never reacquires either long-lived lock.

## Files to Create / Modify

| Action | Absolute path | Purpose |
|---|---|---|
| Create | `/Users/cena/Documents/IoT_final/firmware/tests/bulk-checkout-e2e.test.yaml` | Full selector, error, recovery and checkout Wokwi scenario |
| Modify | `/Users/cena/Documents/IoT_final/scripts/e2e.sh` | Add bulk mode, CAS preflight/cleanup, supervised helpers and atomic tag publication |
| Create | `/Users/cena/Documents/IoT_final/tests/e2e/assert-bulk-e2e-log.mjs` | Correlated bulk MQTT, serial and Dashboard assertions with latency metrics |
| Create | `/Users/cena/Documents/IoT_final/tests/e2e/assert-bulk-e2e-log.test.mjs` | Good fixture and named invariant-mutation tests |
| Create | `/Users/cena/Documents/IoT_final/tests/e2e/fixtures/sample-bulk-run.jsonl` | Redacted deterministic MQTT fixture |
| Create | `/Users/cena/Documents/IoT_final/tests/e2e/fixtures/sample-bulk-run-serial.log` | Matching deterministic device fixture |
| Create | `/Users/cena/Documents/IoT_final/tests/e2e/fixtures/sample-bulk-run-dashboard.json` | Matching redacted browser-observer fixture |
| Create | `/Users/cena/Documents/IoT_final/tests/e2e/observe-dashboard.mjs` | Authenticated read-only Playwright observer for the same Wokwi run |
| Create | `/Users/cena/Documents/IoT_final/scripts/redact-bulk-evidence.mjs` | Convert private raw capture into an exact allowlisted, infrastructure-free publish set |
| Create | `/Users/cena/Documents/IoT_final/scripts/verify-bulk-e2e.mjs` | Require exact assertion cases, ordered scenario, runner safety and final artifact contract |
| Create | `/Users/cena/Documents/IoT_final/scripts/system-fingerprint-inputs.json` | Versioned exact path, node/function and package JSON-pointer allowlist for the Phase 1-6 runtime/test fingerprint |
| Modify | `/Users/cena/Documents/IoT_final/scripts/test-firmware.sh` | Accept a validated scenario path and require the Phase 4 internal adapter for any clear operation |
| Modify | `/Users/cena/Documents/IoT_final/scripts/wokwi-accounting.mjs` | Reuse the locked write-ahead STARTED/final-result ledger from Phases 3-4 |
| Modify | `/Users/cena/Documents/IoT_final/middleware/node-red/data/flows.json` | Emit causal, monotonic, correlation-only host timing receipts from winning commits |
| Modify | `/Users/cena/Documents/IoT_final/middleware/node-red/data/lib/bulk-orchestration.cjs` | Compute bounded host timings from one process clock without wall-clock subtraction |
| Modify | `/Users/cena/Documents/IoT_final/package.json` | Include bulk assertion/verifier commands in normal scripts |
| Modify | `/Users/cena/Documents/IoT_final/package-lock.json` | Lock the semantic YAML parser used by the scenario verifier |
| Modify | `/Users/cena/Documents/IoT_final/docs/decisions/connectivity-spike.md` | Account once for every Wokwi invocation and append final two-run result |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/run1-mqtt.jsonl` | First MQTT proof |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/run1-serial.log` | First device proof |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/run1-lcd-checkout.png` | First device downlink proof |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/run1-dashboard.json` | First same-run Dashboard correlation proof |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/run1-dashboard-ready.png` | First same-run customer READY view |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/run2-mqtt.jsonl` | Second MQTT proof |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/run2-serial.log` | Second device proof |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/run2-lcd-checkout.png` | Second device downlink proof |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/run2-dashboard.json` | Second same-run Dashboard correlation proof |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/run2-dashboard-ready.png` | Second same-run customer READY view |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-final/summary.json` | Schema-1 two-run IDs, catalog-derived item/totals, hashes, correlations, latencies, reconnect/LWT and cleanup receipt |

## End-to-End Scenario

```text
seed canonical BULK/IDLE -> start capture + Dashboard observer -> boot device
  -> live MODE_SYNC matches retained mode/epoch before any selector action
  -> select tags 1-3 -> Place Basket -> READY qty 3
  -> Place Basket again with same selectors -> new session, qty remains 3
  -> force one same-boot reconnect -> canonical ABORTED/IDLE + disabled checkout
  -> fresh live boot/connection/mode acknowledgement -> Place Basket again -> READY qty 3
  -> add tags 4-5 -> READY qty 5 (two EPCs share one SKU)
  -> remove tag 3 -> READY qty 4
  -> add unknown tag 6 -> NEEDS_ATTENTION
  -> press Confirm -> local no-ready rejection; no Confirm uplink/checkout
  -> remove tag 6 + restore tag 3 -> READY qty 5
  -> same-run customer view observes exact READY revision/total
  -> press Confirm -> one checkout/order/receipt and device feedback
  -> press Confirm again -> local no-ready rejection; no second uplink/order
  -> customer SUCCESS observes the same order -> terminal LWT -> safe cleanup
```

The second three-tag Place Basket action is a new session proving set replacement. Exact byte-equivalent MQTT replay remains covered by the Phase 2 and Phase 4 unit/black-box suites and must not be relabelled as this E2E step.

## Tasks & Steps

### Task 6.1 - Build the offline assertion contract first

- **Goal:** make false pairing, false latency and missing proof fail deterministically before any cloud run.
- **Target files and symbols:** `assert-bulk-e2e-log.mjs::assertBulkE2e`, its test and three fixtures; `scripts/verify-bulk-e2e.mjs --group assertion`; `package.json::test:e2e-assert`.
- **Steps:**
  1. Parse exact Phase 3 `MODE_SYNC`, `TX|inventory`, `TX|confirm`, `CONFIRM_REJECTED` and correlation-bearing `RX|display` records, including firmware `millis()`.
  2. Parse live MQTT inventory, status, session, cart, alert, sensor/confirm, checkout, display and correlation-only timing receipts. Wall-clock `rxMs` remains capture metadata, not a latency endpoint. Retained bootstrap messages may establish a precondition but never count as live scenario events.
  3. Parse the browser observer receipt and correlate its operations-page session/revision plus customer READY total and SUCCESS order to the MQTT session/cart/checkout events.
  4. Correlate by `bootId`, `connectionId`, `modeEpoch`, `sessionId`, revision, sequence, causal transition ID and order ID as applicable; never by array position. Host timing receipts are computed from `process.hrtime.bigint()` entry/commit-publish pairs inside one middleware process and include no absolute clock. A response-before-request device timestamp or invalid monotonic duration fails rather than being clamped.
  5. Parse production `main.cpp::BASKET_EPCS`, `tag-registry.json` and `catalog.json` to derive expected SKUs, names, duplicate-SKU quantity, integer subtotals and total. Assert observed quantities `3, 3, 5, 4`, unknown block, recovered quantity 5, one checkout and one order.
  6. Read the two host metrics from same-process monotonic receipts: accepted complete cycle 2 entry -> winning READY projection publish, and accepted Confirm entry -> winning checkout-display publish. Compute the two device metrics only within one boot's firmware `millis()`: cycle 2 TX -> READY display RX, and Confirm TX -> checkout display RX. Require all four values independently in `[0,4000]`; MQTT observer reordering cannot make a valid run negative or be clamped away.
  7. Require one local rejection during attention and another after checkout; assert no Confirm uplink/checkout occurs in each bounded interval. Require the last live status after the last device event to be offline; every earlier offline must be followed by a matching live online boot/connection/mode/epoch before any later mutation.
  8. Add exact named mutation tests for additive replacement, wrong boot, wrong epoch, wrong session, wrong revision, retained-as-live, invalid monotonic timing, each of the four latency metrics independently over ceiling, catalog/total mismatch, missing attention rejection, leaked Confirm uplink, duplicate checkout, missing Dashboard READY/SUCCESS and missing terminal LWT.
  9. Make `verify-bulk-e2e --group assertion` require every exact test name and fixture field before it runs the test; a reduced suite cannot print success.
- **Success criteria:** the good fixtures pass; every single-invariant mutation fails with its named reason; legacy fixture assertions remain green.
- **Verify:** `node scripts/verify-bulk-e2e.mjs --group assertion && npm run test:e2e-assert` exits 0, prints exactly `BULK_E2E_ASSERTION_CONTRACT_OK`, and TAP reports `# fail 0` for legacy and bulk suites.

### Task 6.2 - Build the visible scenario and same-run Dashboard observer

- **Goal:** ensure the live proof begins with Wokwi controls and reaches the authenticated UI without test injection.
- **Target files and symbols:** `bulk-checkout-e2e.test.yaml`; `observe-dashboard.mjs`; `verify-bulk-e2e.mjs --group scenario-observer`.
- **Steps:**
  1. Make the first YAML gate wait for generic `MODE_SYNC`, then let the runner/assertion compare its exact boot/connection/mode/epoch with canonical acknowledgement plus the retained mode projection before accepting any later selector record.
  2. Encode the exact toggle/Place Basket sequence above. Wait for correlation-bearing device displays rather than sleeps wherever an observable transition exists.
  3. In `NEEDS_ATTENTION`, press Confirm and require `CONFIRM_REJECTED|reason=no-ready-session|`; keep a bounded interval before recovery so the assertion can prove no Confirm MQTT uplink or checkout.
  4. After the accepted checkout, press Confirm again and require the same local rejection plus a bounded no-uplink/no-order interval.
  5. Start `observe-dashboard.mjs` before Wokwi. It uses Playwright `httpCredentials` from environment without URLs/argv/log output, disables traces/video/header dumps, opens real `/dashboard/checkout` and `/dashboard/operations`, installs read-only DOM mutation observers before announcing `DASHBOARD_OBSERVER_READY`, and remains read-only so transient READY/SUCCESS states cannot be missed between polling intervals.
  6. Through the exact Phase 5 test IDs, record reconnect abort/sync recovery, final customer READY item count/total, operations session/revision, customer SUCCESS order ID and one READY screenshot. The accepted READY-5 transition must occur after this observer has recorded `NEEDS_ATTENTION`; an earlier five-item READY session cannot satisfy the final receipt. Use a unique target with `deviceScaleFactor:1`, `fullPage:false`, require Dashboard PNG 1440x1000, bind it to the run receipt/hash, and emit only redacted JSON without credentials, broker data or raw EPCs.
  7. Fail the observer on auth error, disconnect, stale revision, UI timeout, clipping or missing READY/SUCCESS. It may not seed MQTT, click controls or write Node-RED state.
  8. Pin and lock a real YAML parser in the package manifests. Parse the scenario AST, reject aliases/anchors, duplicate or unknown keys, reordered controls, direct inventory injection and unresolved screenshot placeholders, and require every ordered Wokwi step, reconnect-abort recovery, both rejection windows and the observer contract. Regex/required-word inspection cannot pass.
- **Success criteria:** the scenario proves attention recovery and inactive-confirm rejection, while the observer proves the same session and checkout reached both real Dashboard pages.
- **Verify:** `node scripts/verify-bulk-e2e.mjs --group scenario-observer` exits 0 and prints exactly `BULK_SCENARIO_OBSERVER_OK`; its negative verifier fixtures cover reordered/missing steps, direct injection and a mutating observer.

### Task 6.3 - Make the runner transactional and race-safe

- **Goal:** supervise every external process, handle canonical compare-and-set races and publish either a complete two-run evidence tag or no final tag.
- **Target files and symbols:** `scripts/e2e.sh` option parsing, budget, coherent-projection CAS helpers, child registry, LWT gate, cleanup/finalize and promotion; `scripts/test-firmware.sh::--scenario-file`; `redact-bulk-evidence.mjs`; `verify-bulk-e2e.mjs --group runner`.
- **Steps:**
  1. Keep `--mode bulk|legacy`; use `bulk` as final-product default. Validate `--tag` against `^[a-z0-9][a-z0-9-]{0,47}$`, reject separators/dot segments, resolve the evidence/temp/lock roots without following a caller-supplied symlink, and prove every derived path remains beneath its root before checking that the final tag is absent.
  2. Set `umask 077`, allocate a random attempt ID, and create the attempt with `mktemp -d` directly beneath the resolved `evidence/tmp` root. Require the attempt/private/publish directories to be mode 0700 and generated private files 0600. Raw MQTT/serial and value-free helper diagnostics stay under `private/`; browser auth uses `httpCredentials` with traces/header dumps disabled. Only exact-schema redacted artifacts and `summary.json` enter `publish/`.
  3. Before any broker mutation, budget reservation or helper launch, `e2e.sh` atomically acquires `evidence/.<tag>.lock` and then becomes the sole owner of `evidence/tmp/locks/device-<safe-device-id>.lock`. Write 0600 owner metadata `{tag,attemptId,deviceId,pid,leaseToken}` and a separate 0600 inherited-token file inside the owned attempt directory; pass only that file path to nested `test-firmware.sh`/`test-bulk-firmware.sh` and accounting helpers. Children validate device, nonce, owner PID/liveness and lock metadata, never acquire/release the device lock, and fail on forged/stale/outside-attempt inheritance. Hold both long-lived locks through cleanup, verification, promotion and final ledger completion. Accounting acquires only the short-lived ledger mutex; the mandatory order is tag -> device -> ledger, and tag/device acquisition while ledger is held is forbidden. An owner-aware trap may remove only locks whose metadata and live process identity match; same-tag, different-tag/same-device, Phase-3/4 cross-entry contention, traversal, symlink and foreign-lock starts fail before mutation or spending.
  4. Implement one internal-action CAS helper with at most three attempts. Reconstruct a snapshot only when retained mode, session and cart projections have identical device ID, revision and mode epoch, with mutually consistent nullable session/state fields. Each attempt creates a new command ID and submits an action-specific exact body captured from that snapshot: mode uses `{action,mode,commandId,expectedRevision,expectedEpoch}`, while clear uses `{action,commandId,expectedRevision,expectedEpoch,sessionId}`. The protected adapter must preserve supplied CAS and never upgrade stale input. Wait for another coherent snapshot: the exact target at revision+1 (and expected epoch change) is success; a different coherent revision/epoch observed first is a mechanically observable conflict eligible for a fresh-snapshot retry; unchanged revision/epoch through the deadline is `command-timeout` and fails without retry. A delayed exact success inside the interval succeeds, submission failure fails immediately, and silence is never a conflict. `BULK/IDLE` is a no-op only when same-revision cart/session are empty/IDLE and acknowledgement is intentionally handled separately.
  5. With both long-lived locks held, call the authenticated internal-adapter health endpoint and require exact enabled/ready success before any mutation; disabled, unauthorized or unhealthy fails immediately. Require the configured device's retained status to be offline and observe a bounded window with no live online status; fail `device-busy` otherwise. Silently verify the pinned Wokwi CLI and token without printing values; fail before budget reservation if unavailable. Establish canonical `BULK/IDLE`, start fresh capture and read-only Dashboard observer, require both ready signals, reserve one invocation as `STARTED` through `wokwi-accounting.mjs` using the device lease token, then start the simulator. Use the Node MQTT helper so passwords never appear in process arguments/URLs. The YAML/assertion require live mode acknowledgement before controls.
  6. Track every capture/observer/helper PID. Premature exit or nonzero status is a run failure. Do not stop capture until an explicit terminal-LWT flag has been observed; timeout is failure, not a warning.
  7. A mid-run offline must commit the canonical abort, disable Dashboard checkout and clear device readiness. Before any later mutation, require the same boot with the new current connection plus matching mode/epoch to re-acknowledge live and require a new Place Basket session; merely coming online cannot revive the prior cart. Report both connection IDs, the recovered reconnect count and aborted session in the summary.
  8. Derive required final-run budget as `runs * 3` minutes. Reuse the split-lock accounting helper from Phases 3-4: at `STARTED`, under only the short ledger mutex, atomically verify the device lease, check and reserve/decrement minutes, record the unique invocation and persist by same-directory temp write + sync + rename. Release that mutex before Wokwi. Finalization briefly reacquires it to set PASS/FAIL without another charge; a stale STARTED remains charged. Phase 4's atomic connected receipt is the final legacy proof, so Phase 6 consumes no extra legacy run; append the final PASS-set row only after the whole tag is promoted.
  9. Generate each run's scenario inside `private/` from one checked source placeholder `__LCD_SCREENSHOT_PATH__`, replacing it once with that run's validated path under `publish/`. Extend `test-firmware.sh` with a `--scenario-file` path that must resolve beneath the current attempt; reject unresolved placeholders, traversal, symlinks and second replacement. Assert `--clear-cart` uses only the authenticated/default-off internal adapter from Phase 4 and cannot fall back to broker `/request` or password-bearing mosquitto argv.
  10. After a run passes raw assertions, execute `redact-bulk-evidence.mjs`: allowlist MQTT topics/fields per topic, keep only approved serial markers/fields, omit infrastructure lines such as `WIFI_OK|ip=...`, and copy only the Dashboard PNG at exactly 1440x1000 and LCD PNG at exactly 213x44 after signature/receipt/hash checks. Reject unknown topics, fields, serial lines or files rather than regex-replacing secrets. Run structural secret/value scanning on private output even after failure; sanitize or destroy any credential-bearing diagnostic before retaining the attempt. The final verifier rejects helper/private/generated/extra files.
  11. On normal completion and in the owner-aware `EXIT` trap, read one coherent snapshot and use the same CAS helper: set BULK only if needed, then clear only if non-IDLE, waiting for exact retained projections. Offline device presence is valid. Record cleanup failure separately; it makes a successful run fail but never replaces the primary error code/message.
  12. After Phase 1-6 runtime and test code is frozen but before the first live run, canonicalize the versioned exact allowlist in `scripts/system-fingerprint-inputs.json`. It includes firmware source/config/diagram/PlatformIO inputs; catalogs/registry/products; named production domain/orchestration exports via `Function.prototype.toString()`; canonicalized device-facing Flow nodes and wires; dashboard templates/view-model functions; exact live scenario, assertion, observer, verifier, redactor and runner sources; and only the JSON-pointer-selected runtime/YAML/Playwright dependency entries in `package.json` and `package-lock.json`. Missing inputs, broadened pointers, unknown paths or unreviewed allowlist changes fail. Explicitly exclude mutable `docs/decisions/connectivity-spike.md` ledger content, evidence/temp, reports/narrative docs, generated Office files, plans/journals and Phase-7-only package scripts/dependency subtrees so later accounting and documentation cannot circularly stale a live run.
  13. After both assertions, UI receipts, LWTs and explicit cleanup pass, create schema-1 `publish/summary.json`. Its `artifactHashes` has exactly the ten non-summary run artifacts. Its two ordered run records must have distinct `runId`, `bootId`, connection IDs, final `sessionId` and `orderId`, independently validated MQTT/serial/Dashboard receipts, and strictly increasing canonical completed revisions, plus observed quantity sequence/final quantity, catalog-derived SKU quantities/prices/subtotals, grand total, epoch correlations, all four latency metrics, reconnect/abort recovery, terminal LWT and Dashboard result. Top-level fields include attempt ID, coherent cleanup snapshot and the fingerprint produced from that frozen allowlist; re-computation stales evidence after any allowlisted Phase 1-6 runtime/UI/test change, while later ledger/Phase 7 narrative work does not. `summary.json` never self-hashes.
  14. Recheck lock ownership, final-directory absence, exact publish allowlist, summary and system fingerprint, then atomically rename only `publish/` to `evidence/<tag>`. Never promote `private/`: retain the sanitized attempt on failure, but after successful promotion delete only the resolved owned private directory and then its empty attempt parent.
  15. While the tag and device locks are still held, append the final PASS-set ledger row under the short ledger mutex. Then remove the owned device/tag locks, disarm the trap and print `E2E_OK|tag=<tag>|runs=<n>` last. If a crash/final-ledger failure occurs after rename, never delete the valid tag. `--finalize-existing <tag>` re-runs the full verifier, rejects incomplete/tampered tags, and appends at most one missing matching ledger row without Wokwi; it may remove only stale owned locks whose metadata matches the valid summary and dead PID, otherwise fails closed.
  16. Preserve run-scoped names (`run1-*`, `run2-*`); no second run may overwrite the first screenshot or receipt.
- **Success criteria:** races converge or fail clearly, missing LWT/helper/cleanup fails, a failed run leaves no final tag, and a completed tag contains the entire immutable set.
- **Verify:** `bash -n scripts/e2e.sh && node scripts/verify-bulk-e2e.mjs --group runner` exits 0 and prints exactly `BULK_E2E_RUNNER_OK`; fixtures cover invalid/traversal/symlink tags, same-tag concurrency, Phase-3/4/6 different-entry same-device contention, standalone versus inherited child lease ownership, forged/stale/mismatched/outside-attempt inherited tokens and child-release denial, foreign tag/device/ledger locks, legal lock order and reverse-order/deadlock rejection, atomic concurrent budget reservation, crash-left STARTED charge, no-double-charge finalization, mixed-revision projections, adapter health disabled/unhealthy, action-schema mismatch, stale CAS preservation, false IDLE no-op, observed CAS conflict, lost-request/unchanged timeout, delayed success, busy device, missing CLI/token, missing LWT, early helper exit, reconnect without abort/new connection/new basket, cleanup failure, run-2 failure, screenshot escape/overwrite/staleness/dimensions, private secret retention, unknown MQTT topic/field, serial infrastructure omission, extra artifact, copied run with changed ID, non-distinct boot/connection/session/order, non-increasing revision, missing/expanded/circular fingerprint input, stale system fingerprint, post-rename stale-owned/live-foreign lock, final-ledger failure and idempotent/tamper-rejecting `--finalize-existing`.

### Task 6.4 - Run the complete ladder and publish two live proofs

- **Goal:** obtain the final live tag only after every cheaper contract and regression gate is green.
- **Target files and symbols:** all Phase 1-6 implementation/test files, `evidence/bulk-connected-regression.json`, and final `evidence/bulk-final/` artifacts.
- **Steps:**
  1. Run `git diff --check`; parse `flows.json`, legacy products, bulk catalog, registry and `diagram.json`; run every Phase 1-5 structural verifier.
  2. Run unit, middleware, Dashboard, offline E2E and browser suites serially as required; install the pinned Chromium once, launch only one middleware and verify its retained instance identity.
  3. Run `verify-bulk-e2e --group legacy-receipt`: require schema 1, the exact connected bulk/legacy/no-response/command test names, coherent restored `BULK/IDLE`, no infrastructure values, and a recomputed matching `deviceContractFingerprint`. A stale fingerprint returns to Phase 4 Task 4.6; it cannot be waived or silently treated as final legacy proof.
  4. Load `.env` only through repository scripts; run PlatformIO check/build without printing environment values.
  5. Run `verify-bulk-e2e --group preflight`, which must aggregate assertion, scenario-observer, runner, legacy-receipt, authenticated internal-adapter health, exact fingerprint-input parsing and every named negative self-test. Freeze and compute the Phase 1-6 fingerprint, require `WOKWI_MINUTES_LEFT >= runs*3`, then execute `./scripts/e2e.sh --mode bulk --tag bulk-final --runs 2` once.
  6. Do not rerun a failed live attempt merely to obtain a pass. Preserve each failed run only under its unique temporary attempt ID and failure ledger, invoke the Failure Protocol, and keep `bulk-final` as the sole permitted successful promoted tag. Any alternate promoted tag requires an explicit plan/manifest amendment and another red-team review.
  7. Before atomic promotion, the runner invokes `verify-bulk-e2e --group final` on `publish/`; require the exact file allowlist with no private/helper files, both independently complete run sets, exact Dashboard/LCD PNG dimensions and bound hashes, distinct boot/connection/session/order identities, increasing completed revisions, cross-layer correlations, latency ceilings, reconnect-abort/new-basket recovery, terminal LWTs, observer receipts, exactly ten matching `artifactHashes`, a freshly recomputed exact-allowlist system fingerprint and coherent canonical BULK/IDLE cleanup. Re-derive every per-run summary field from redacted artifacts and production catalog/registry; mutation fixtures cover copied evidence, wrong/missing/duplicate identities, quantities/prices/subtotals/total, every correlation/latency, reconnect/LWT/Dashboard result, fingerprint and cleanup field.
- **Success criteria:** every offline/connected/browser/build gate is green; two complete runs meet all latency/correlation requirements; exactly one immutable `bulk-final` directory is published.
- **Verify:** `git diff --check && node scripts/verify-bulk-docs.mjs --phase contract && node scripts/verify-inventory-domain.mjs --group all && node scripts/verify-basket-circuit.mjs && node scripts/verify-bulk-flow.mjs --group all && npm run setup:dashboard-browser && node scripts/verify-dashboard-experience.mjs --group browser && node scripts/verify-bulk-e2e.mjs --group preflight && npm run test:unit && npm run test:e2e-assert && npm run test:middleware && npm run test:dashboard && bash -lc '. scripts/load-env.sh && .venv/bin/pio check -d firmware -e esp32dev && .venv/bin/pio run -d firmware -e esp32dev' && ./scripts/e2e.sh --mode bulk --tag bulk-final --runs 2` exits 0, every TAP suite reports `# fail 0`, PlatformIO prints `SUCCESS`, and the last line is exactly `E2E_OK|tag=bulk-final|runs=2`.

## Todo

- [ ] Named offline mutation tests reject every false-correlation and latency case.
- [ ] Scenario proves new-session replacement, add/remove, unknown recovery and two inactive-confirm rejections.
- [ ] Same-run browser observer correlates customer/operations state with MQTT in both runs.
- [ ] CAS preflight, child supervision, terminal LWT and cleanup are mandatory.
- [ ] Two-run evidence is published as one immutable tag directory or not at all.

## Acceptance Traceability

| Acceptance | Primary proof |
|---|---|
| One visible basket action crosses four layers | Wokwi controls + MQTT/serial + same-run Dashboard observer |
| Five EPCs and duplicate SKU aggregate correctly | Production catalog-derived assertion + final customer view |
| Repeated observation/add/remove uses set semantics | New-session E2E quantities; exact replay in Phase 2/4 |
| Unknown state blocks checkout | Attention press is locally rejected and produces no uplink/order |
| One checkout under repeated physical press | One accepted Confirm, post-checkout local reject, one order |
| Downlink reaches device | Correlated display serial + LCD screenshot |
| Safe completion | Terminal LWT plus canonical BULK/IDLE cleanup receipt |

## Dependency Map

- Executes only after Phases 1-5 are green.
- Reuses the exact firmware markers, canonical state, protected Dashboard and Phase 4 legacy receipt.
- Produces immutable evidence consumed by Phase 7 documentation and release gates.

## Risk Assessment

- **Wrong-session green run:** require boot/connection/epoch/session/revision/order agreement across serial, MQTT and Dashboard.
- **Mixed-clock latency:** compare host with host and same-boot device with device; negative values fail.
- **Run-2 failure poisons tag:** keep the entire attempt temporary and atomically rename only after all gates pass.
- **Cloud flake hidden by rerun:** preserve the first attempt and invoke Failure Protocol before any new tag.
- **Helper dies silently:** supervise PIDs and require terminal state from every capture/observer.

## Security Considerations

- Helpers load environment values without printing, serializing or screenshotting them.
- Dashboard receipt excludes raw EPCs, auth headers, broker details and infrastructure diagnostics.
- Final MQTT capture contains topic/payload/receive metadata only; connection stderr stays in the failed/temp attempt.
- Evidence promotion occurs only after value-based and generic redaction assertions pass.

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

Tests/harness/evidence omitted under user override; live verification user-owned. Overall execution uses `redesign/uniqlo-dayo`. The user requested compile-only implementation with no tests, test scripts or shell scripts. Original acceptance checkboxes remain unchecked until their full evidence is available; no Wokwi/live pass is claimed. See [implementation ledger](./plan.md#execution-override-and-implementation-ledger--2026-10-11).
