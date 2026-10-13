---
phase: 1
title: "Inventory contract and regression baseline"
status: pending
priority: P1
effort: "4h"
dependencies: []
branch: redesign/uniqlo-wokwi-bulk-checkout
---

# Phase 1: Inventory contract and regression baseline

## Goal

Freeze a precise Wokwi-only bulk-checkout contract and prove the branch was forked from `main` commit `ef982418714f6a26a503ad494da1368b410f4826` with implementation paths still untouched before code changes.

## Context Links

- [Plan overview](./plan.md)
- [Research report](../260921-0822-smart-checkout-final/reports/research-261010-1415-uniqlo-bulk-checkout.md)
- [Current MQTT contract](../../docs/mqtt-topics.md)
- [Current architecture](../../docs/architecture.md)

## Key Insights

- Current `/rfid` behavior is additive; new `/inventory` behavior is order-insensitive set reconciliation.
- `BULK` and `LEGACY` must be exclusive before either event reaches cart mutation.
- The plan uses six deterministic Wokwi tag selectors, but the bounded wire contract permits at most 16 EPCs.
- `bootId`, `connectionId`, `modeEpoch`, `sessionId` and per-boot `seq` form one end-to-end correlation boundary; none may be inferred from arrival order.
- Retained MQTT messages are projections. Persisted Node-RED device state is authoritative.

## Requirements

- Document the simulator boundary and exact schemas before implementation.
- Preserve course requirements: RFID/IR input, four layers, uplink/downlink, LCD/LED/buzzer, dashboard and automation.
- Use 24 uppercase hexadecimal characters for bulk EPCs; retain separate 8-14 hex legacy UID validation.
- Carry no credential, broker hostname, password, chat ID, token, credential-derived hash, or raw `.env` content into plan/docs/evidence; non-secret Git and evidence-integrity SHA-256 values remain required.
- Guarantee atomic error behavior: unstable, unknown, expired or old-epoch input never partially mutates a payable cart.

## Files to Create / Modify

| Action | Absolute path | Purpose |
|---|---|---|
| Create | `/Users/cena/Documents/IoT_final/docs/decisions/uniqlo-wokwi-bulk-checkout.md` | Authoritative simulation, state, identity, retention and idempotency decision |
| Modify | `/Users/cena/Documents/IoT_final/docs/project-scope.md` | Replace sequential-only journey with the basket outcome and non-goals |
| Modify | `/Users/cena/Documents/IoT_final/docs/architecture.md` | Add adapter, canonical state and customer/operations projections |
| Modify | `/Users/cena/Documents/IoT_final/docs/mqtt-topics.md` | Specify inventory, mode, session, correlation and retention |
| Modify | `/Users/cena/Documents/IoT_final/docs/test-cases.md` | Add B01-B15 acceptance traceability before implementation |
| Create | `/Users/cena/Documents/IoT_final/scripts/verify-bulk-docs.mjs` | Mechanically check required terms, IDs, links and prohibited claims |

## Architecture Contract

Inventory payload version 1:

```json
{
  "schema": 1,
  "deviceId": "checkout01",
  "bootId": "89ABCDEF",
  "connectionId": "13579BDF",
  "modeEpoch": 4,
  "sessionId": "INV-89ABCDEF-0000002A",
  "cycle": 2,
  "seq": 43,
  "ms": 84211,
  "ts": 1791620115,
  "complete": true,
  "source": "wokwi-basket",
  "epcs": [
    "E2000017221101441890A001",
    "E2000017221101441890A002"
  ]
}
```

Correlation and lifecycle rules:

- Topic is `smartcheckout/{deviceId}/inventory`; maximum list size is 16 and Wokwi exposes six selectors.
- The device generates a random eight-hex `bootId` once per boot and a new random eight-hex `connectionId` before each MQTT connection handshake. Its `seq` strictly increases across emitted inventory, RFID and Confirm uplinks for that boot. Every live status/event carries the current connection ID; a ping status reuses it, while a graceful reconnect necessarily changes it. In `BULK`, the Place Basket press becomes cycle 1 itself and its release is local-only; no separate IR MQTT event may consume an intervening sequence. Legacy IR events remain confined to `LEGACY`.
- A session ID is `INV-<bootId>-<startSeqHex>`, and both embedded fields must equal the event `bootId` and cycle-1 `seq` encoded as eight uppercase hex digits. Cycle 1 is incomplete; cycle 2 must arrive within five seconds with the same device, boot, connection, epoch, session and canonical sorted EPC signature.
- EPC order does not matter. Duplicate EPC values inside one payload are malformed, not silently counted.
- Exact same `(bootId, seq)` plus byte-equivalent normalized content is a replay/no-op. Same sequence with different content is a conflict. Lower sequence for the current acknowledged boot is stale.
- A live, non-retained online device `status` acknowledges the exact `(bootId,connectionId,mode,epoch)`. Boot or connection change clears the old basket/session and replaces the single bounded last-accepted tuple; old-connection messages are rejected. Offline/LWT also aborts and invalidates acknowledgement. A same-connection ping only refreshes presence and must not abort. A new basket is required after any new connection is freshly acknowledged.
- Mode defaults to `BULK`. The internal Node-RED command `{ "action":"set_mode", "mode":"BULK|LEGACY", "commandId":"MODE-42", "expectedRevision":7,"expectedEpoch":4 }` is compare-and-set: revision/epoch mismatch is rejected before inspecting the target mode; any same-mode command with current CAS, including an exact duplicate, is the same byte-equivalent no-op; replay of a command that previously changed mode conflicts because its CAS is stale. Only a different mode clears basket/session/acknowledgement, advances the middleware-owned epoch once and publishes retained `mode`. No broker `/request` message is authorized to mutate state.
- Firmware acknowledges retained mode by publishing status boot/connection/mode/epoch; later inventory, RFID and confirm events carry that same live identity. Mismatches are rejected.
- Bulk device Confirm carries the active `sessionId`, `bootId`, `connectionId`, `modeEpoch` and the same per-boot `seq`; it is accepted only when its sequence is newer than the stable cycle-2 event, so a press made before readiness cannot arrive late and checkout. Dashboard clear/checkout requests carry a bounded unique `commandId` plus server-attached `expectedRevision`, `expectedEpoch` and current nullable `sessionId`; browser-supplied correlation fields are ignored.
- Device payload never contains trusted SKU, name, price or subtotal.

Authority and side-effect rules:

- Persisted Node-RED `deviceStates` with schema, revision, mode epoch, timestamps and expiry is canonical.
- Retained `mode`, `session` and `cart` are read-only projections; input, display, alert and checkout are never retained.
- Persisted domain cart states are exactly `IDLE`, `STABILIZING`, `READY_TO_PAY`, `NEEDS_ATTENTION`, `SCANNING`, and `ABORTED`. `CHECKOUT`, `SUCCESS`, `DEVICE_OFFLINE`, `SYSTEM_LOADING`, and `MODE_SYNCING` are derived presentation states and never masquerade as persisted cart authority.
- Every normal transition includes `baseRevision`, device and epoch identity. The commit node reloads canonical state and writes only when those values still match and `next.revision===baseRevision+1`; processed results/order metadata are part of the winner, and projections/history/revenue/Telegram originate only afterward. The sole exception is a one-shot pre-readiness `bootstrap_rebase`: it verifies current persisted base plus validated retained numeric floors, clears payability/acknowledgement, and commits revision/epoch exactly `max(base,floor)+1`; it is rejected after readiness or if repeated.
- Dashboard actions enter through the internal token-validated Node-RED route. MQTT `/checkout` is an observation output only and no MQTT-in node may feed order/history/revenue/Telegram effects. With the course's shared free-broker credentials, unsigned device uplinks remain spoofable; the configured device-ID allowlist bounds allocation but is not cryptographic device authentication.
- `READY_TO_PAY` expires after 120 seconds by default. Startup resets unknown schemas and expired state, invalidates every persisted acknowledgement, and requires fresh live status before checkout. Because `localfilesystem` flush is asynchronous, an abrupt crash may roll canonical state behind already-published retained projections; cold-crash recovery must publish a new higher-generation non-payable state rather than trusting or decreasing stale retained revisions.
- Unknown or unstable cycle 2 returns `NEEDS_ATTENTION` with a non-payable empty cart; it never publishes a partial ready basket.
- Bulk checkout idempotency key is `(deviceId, modeEpoch, sessionId)`. Duplicate confirm/QoS delivery reuses the bounded canonical `{key,orderId,total,completedAt,completedRevision}` result and emits no second checkout; only the 100 newest completed results are retained, and an evicted key still cannot checkout because its session is no longer active.
- Order history deduplicates by order ID. Telegram uses an in-process/persisted attempt marker, but Node-RED `localfilesystem` flush is asynchronous: normal QoS replay and graceful restart do not duplicate, while an abrupt host crash inside the flush/HTTP window can lose or duplicate a receipt. This is explicitly not a cross-system exactly-once guarantee.

## Tasks & Steps

### Task 1.1 - Capture the selected clean baseline

- **Goal:** prove the branch started exactly at `main` and record the pre-redesign checks actually executed.
- **Target files and symbols:** no implementation edits; retain the non-secret command results for Task 1.2 to record in the decision document.
- **Steps:**
  1. Run this task before creating or modifying any Phase 1 implementation/documentation path. Assert the merge base is `ef982418714f6a26a503ad494da1368b410f4826`; require the complete base-to-HEAD path set to equal the exact ten committed metadata files (`plan.md`, seven phase files, the prior research report and this plan journal). Parse whole-repository NUL-delimited porcelain-v2 status and allow only the two exact untracked demo notes. Any other root, `plans/`, `evidence/`, tracked or untracked path fails; do not rely on a path-scoped diff.
  2. Record HEAD, Node, PlatformIO and Wokwi CLI versions without recording environment values.
  3. Run the credential-free unit and E2E-fixture suites.
  4. Load `.env` only through `scripts/load-env.sh` and compile firmware; do not echo the environment.
  5. Keep only command/version/result facts for Task 1.2. Call this a selected baseline, not proof that all live middleware/dashboard/Wokwi behavior is green.
- **Success criteria:** branch origin is exact, implementation paths are untouched, and unit/E2E fixtures plus firmware compile pass before the first Phase 1 edit.
- **Verify:** `base=ef982418714f6a26a503ad494da1368b410f4826; test "$(git merge-base HEAD "$base")" = "$base" && git diff --name-only -z "$base"...HEAD | node -e "const expected=['plans/260921-0822-smart-checkout-final/reports/research-261010-1415-uniqlo-bulk-checkout.md','plans/261010-0752-uniqlo-wokwi-bulk-checkout/phase-01-start.md','plans/261010-0752-uniqlo-wokwi-bulk-checkout/phase-02-inventory-domain-and-middleware.md','plans/261010-0752-uniqlo-wokwi-bulk-checkout/phase-03-wokwi-basket-and-device-adapter.md','plans/261010-0752-uniqlo-wokwi-bulk-checkout/phase-04-nodered-session-orchestration.md','plans/261010-0752-uniqlo-wokwi-bulk-checkout/phase-05-checkout-dashboard-experience.md','plans/261010-0752-uniqlo-wokwi-bulk-checkout/phase-06-e2e-evidence-and-deliverables.md','plans/261010-0752-uniqlo-wokwi-bulk-checkout/phase-07-documentation-traceability-and-release.md','plans/261010-0752-uniqlo-wokwi-bulk-checkout/plan.md','plans/journals/2026-10-11-plan-uniqlo-like-wokwi-bulk-checkout.md'].sort();let b=[];process.stdin.on('data',x=>b.push(x));process.stdin.on('end',()=>{const got=Buffer.concat(b).toString().split('\\0').filter(Boolean).sort();process.exit(JSON.stringify(got)===JSON.stringify(expected)?0:1)})" && git status --porcelain=v2 -z --untracked-files=all | node -e "const expected=['? docs/demo-week-05.md','? docs/demo-week-06.md'].sort();let b=[];process.stdin.on('data',x=>b.push(x));process.stdin.on('end',()=>{const got=Buffer.concat(b).toString().split('\\0').filter(Boolean).sort();process.exit(JSON.stringify(got)===JSON.stringify(expected)?0:1)})" && npm run test:unit && npm run test:e2e-assert && bash -lc '. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev'` exits 0; the complete committed path set is exactly the ten metadata files, whole-repository porcelain-v2 sees only the two named demo notes, both Node suites print `# fail 0`, and PlatformIO prints `SUCCESS`.

### Task 1.2 - Write the authoritative decision and contract verifier

- **Goal:** give every later phase one unambiguous interface, limitation and traceability source.
- **Target files and symbols:** create `docs/decisions/uniqlo-wokwi-bulk-checkout.md` and `scripts/verify-bulk-docs.mjs`; modify `docs/project-scope.md`, `docs/architecture.md`, and `docs/mqtt-topics.md`.
- **Steps:**
  1. Create the decision document and record the exact non-secret baseline facts from Task 1.1 in its evidence header; reference existing `main` live evidence separately.
  2. State that six selectors emulate garments already present in a UHF read zone; never claim MFRC522 multi-tag RF or anti-collision.
  3. Define separate persisted-domain and derived-presentation enums plus a complete transition/precedence table, including zero-EPC, ping versus new connection, expiry, bootstrap rebase, restart and hard-reset behavior.
  4. Materialize every correlation, mode, expiry, restart, retention, atomicity and side-effect rule in the Architecture Contract above.
  5. Define the `inventory`, retained `mode/session/cart`, correlated `sensor/rfid/display/status`, compare-and-set request, alert and checkout schemas.
  6. Add Vietnamese limitation wording suitable for report/demo narration.
  7. Implement `verify-bulk-docs.mjs --phase contract` to require every contract term and baseline field in its owning document, validate internal Markdown links and fail on prohibited MFRC522 bulk claims.
- **Success criteria:** all contract documents agree on names/authority, baseline evidence names only executed checks, and the verifier detects a missing required term or prohibited claim.
- **Verify:** `node scripts/verify-bulk-docs.mjs --phase contract` exits 0 and prints exactly `BULK_CONTRACT_OK`.

### Task 1.3 - Freeze B01-B15 and the security gate

- **Goal:** map every outcome to named mechanical evidence before behavior changes.
- **Target files and symbols:** `docs/test-cases.md` cases B01-B15; `scripts/verify-bulk-docs.mjs` acceptance mode.
- **Steps:**
  1. Define B01-B05 for five known EPCs, two EPCs on one SKU, replay, removal and addition.
  2. Define B06-B10 for unknown EPC, duplicate EPC, stale/conflicting sequence, unstable/partial timeout and invalid/over-limit payload.
  3. Define B11-B12 for `/rfid` in `BULK`, `/inventory` in `LEGACY`, mode acknowledgement and old-epoch rejection.
  4. Define B13 for one checkout/order/history/Telegram attempt under repeated confirm and QoS replay.
  5. Define B14 for device downlink and both 4000 ms latency ceilings.
  6. Define B15 for authenticated customer/operations pages, disabled unsafe checkout and responsive evidence.
  7. Preserve legacy `TC01`-`TC11` as a distinct regression matrix and map every case to an owning suite and later evidence. Include empty-cart checkout, duplicate timing, abandonment, device offline, middleware no-response and recovery; they are not replaced by B01-B15.
  8. Define zero-EPC Place Basket explicitly: two stable empty cycles produce canonical `IDLE`, empty/non-payable projections and `EMPTY_BASKET` guidance without an order or alert storm.
  9. Extend the verifier to require every B01-B15 and TC01-TC11 row, a planned test layer and an evidence placeholder.
  10. Stage only the six Phase 1 paths, compare the index to an exact allowlist, then run the value-based secret scan.
- **Success criteria:** B01-B15 and TC01-TC11 all map to a test layer, zero-EPC semantics are explicit, staged paths equal the Phase 1 allowlist, and no credential is detected.
- **Verify:** `node scripts/verify-bulk-docs.mjs --phase acceptance` exits 0 and prints exactly `BULK_ACCEPTANCE_OK`; `node -e "const{execFileSync}=require('child_process');const g=execFileSync('git',['diff','--cached','--name-only'],{encoding:'utf8'}).trim().split('\n').filter(Boolean).sort();const a=['docs/architecture.md','docs/decisions/uniqlo-wokwi-bulk-checkout.md','docs/mqtt-topics.md','docs/project-scope.md','docs/test-cases.md','scripts/verify-bulk-docs.mjs'].sort();if(JSON.stringify(g)!==JSON.stringify(a))process.exit(1);console.log('PHASE1_STAGE_OK')"` prints exactly `PHASE1_STAGE_OK`; `./scripts/secret-scan.sh` prints exactly `SECRET_SCAN_OK`.

## Todo

- [ ] Decision, contract docs and verifier agree on correlation and authority.
- [ ] Selected baseline checks pass from an exact `main` start.
- [ ] B01-B15 and preserved TC01-TC11 exist before implementation and cover bulk plus legacy acceptance.
- [ ] Exact staged allowlist and secret scan pass.

## Test Scenario Matrix

| Priority | Scenario | Planned evidence |
|---|---|---|
| Critical | Five EPCs including duplicate SKU | Unit + MQTT + Wokwi E2E |
| Critical | Replay and remove/add reconciliation | Unit + MQTT |
| Critical | Old mode epoch or wrong session | Unit + MQTT |
| Critical | Exactly one checkout/order/receipt attempt | MQTT + E2E |
| High | Unknown/partial/stale/conflicting inventory | Unit + MQTT + dashboard |
| High | Expired/restarted ready state | Unit + middleware restart |
| Medium | Legacy MFRC522 path | Updated regression tests |

## Dependency Map

- Produces the contract consumed by Phases 2-7.
- Blocks all implementation; downstream phases may not invent a different payload, identity or authority rule.

## Risk Assessment

- **Cross-connection/epoch/session mutation:** bind every device mutation event to acknowledged boot/connection/mode/session identity.
- **Contract drift:** use the verifier and treat the decision plus MQTT doc as authority.
- **Baseline overclaim:** list only the checks actually executed and distinguish historical live evidence.
- **Credential leak:** load through scripts, never print `.env`, stage explicit paths and verify the exact index.
- **Crash-side effect gap:** document process/flushed-state idempotency and the deliberate duplicate-or-loss window across abrupt host crash.

## Security Considerations

- Product identity and price remain middleware-owned.
- Payload bounds, inactive-mode rejection and expiry are public-contract requirements.
- No new credentials or broker privileges are required.
- Raw unknown EPC is diagnostic data and stays off the customer projection.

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

Contract and decision docs delivered; baseline and verification deferred. Overall execution uses `redesign/uniqlo-dayo`. The user requested compile-only implementation with no tests, test scripts or shell scripts. Original acceptance checkboxes remain unchecked until their full evidence is available; no Wokwi/live pass is claimed. See [implementation ledger](./plan.md#execution-override-and-implementation-ledger--2026-10-11).
