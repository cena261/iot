---
phase: 2
title: "Inventory domain and middleware core"
status: pending
priority: P1
effort: "7h"
dependencies: [1]
branch: redesign/uniqlo-wokwi-bulk-checkout
---

# Phase 2: Inventory domain and middleware core

## Goal

Implement and unit-test an immutable domain model in which two matching inventory cycles replace a basket atomically, while the legacy one-tag path remains available only in `LEGACY` mode.

## Context Links

- [Plan overview](./plan.md)
- [Phase 1 contract](./phase-01-start.md)
- [Current pure checkout core](../../middleware/node-red/data/lib/checkout-core.cjs)
- [Current unit suite](../../tests/unit/checkout-core.test.mjs)

## Key Insights

- The current `applyScan()` is additive and must remain intact for legacy regression; bulk inventory gets a separate set-based function.
- Product metadata and price stay server-side. The existing UID-keyed `products.json` remains untouched for `LEGACY`; a new SKU-keyed `catalog.json` and EPC-only `tag-registry.json` form the bulk catalog.
- One per-device state object avoids split-brain updates across separate cart, mode, sequence and session maps.
- A first cycle never makes a cart payable. Only a matching complete second cycle may enter `READY_TO_PAY`.

## Requirements

- Preserve existing receipt, order-history, revenue, Telegram escaping and formatting helpers.
- Default a new or migrated device to `BULK`; require an explicit mode change before legacy scans mutate state.
- Reject malformed, duplicate, unknown, stale, out-of-order and inactive-mode input without trusting a device-supplied product field.
- Keep all domain functions synchronous, deterministic and non-mutating so they can be tested without MQTT or Node-RED.

## Files to Create / Modify

| Action | Absolute path | Purpose |
|---|---|---|
| Modify | `/Users/cena/Documents/IoT_final/middleware/node-red/data/lib/checkout-core.cjs` | Add device state, inventory validation/reconcile, mode arbitration and checkout gates |
| Create | `/Users/cena/Documents/IoT_final/middleware/node-red/data/catalog.json` | Trusted SKU-keyed garment names and integer VND prices for bulk checkout |
| Create | `/Users/cena/Documents/IoT_final/middleware/node-red/data/tag-registry.json` | Map five known 24-hex EPCs to SKUs; leave selector 6 intentionally unknown |
| Modify | `/Users/cena/Documents/IoT_final/tests/unit/checkout-core.test.mjs` | Cover the new domain contract and retain legacy/extras regressions |
| Create | `/Users/cena/Documents/IoT_final/tests/unit/inventory-core.test.mjs` | Dedicated tests whose execution cannot be mistaken for old-suite coverage |
| Create | `/Users/cena/Documents/IoT_final/scripts/verify-inventory-domain.mjs` | Check required named subtests/exports and run each domain test group mechanically |

## Architecture

The persisted per-device value has this shape:

```json
{
  "schema": 1,
  "revision": 0,
  "mode": "BULK",
  "modeEpoch": 0,
  "acknowledgedBootId": null,
  "acknowledgedConnectionId": null,
  "acknowledgedModeEpoch": null,
  "cart": {
    "items": {},
    "epcs": [],
    "state": "IDLE",
    "attentionReason": null,
    "updatedAt": null,
    "expiresAt": null
  },
  "session": null,
  "lastAcceptedEvent": null,
  "processedCheckoutResults": []
}
```

The new public functions are:

- `emptyDeviceState(mode)` — returns the complete schema above.
- `parseEventPayload(topic, raw)` — rejects payloads over 1536 UTF-8 bytes before JSON parsing, then applies the strict per-leaf schema.
- `acknowledgeDeviceStatus(state, status, envelope, nowIso)` — accepts only `online:true` with `envelope.retained:false`, records boot/connection plus acknowledged mode epoch, keeps a same-connection ping non-mutating, and aborts safely on a new connection or boot.
- `setIngestionMode(state, command, nowIso)` — compares expected revision/epoch before target mode; a different mode increments `modeEpoch` and clears cart/session/replay/ack state, while any same-mode command with current CAS, including an exact duplicate, is one byte-equivalent no-op. Replaying a previously mode-changing command conflicts on its stale CAS.
- `classifyDeviceEvent(state, event, fingerprint)` — applies the single `(bootId,seq,fingerprint)` replay/conflict/stale clock used by inventory, legacy RFID and physical Confirm.
- `applyInventoryCycle(state, event, tagRegistry, catalog, nowIso)` — canonicalizes the EPC set, enforces sequence/session/cycle rules, stabilizes two matching cycles, and returns one new state plus display/alert metadata.
- `applyLegacyScanToState(state, event, legacyProducts, nowIso)`, `restartCustomerSession(state, command, nowIso)`, `hardResetDeviceState(state, command, nowIso)`, `abortDisconnectedSession(state, nowIso)`, and `expireDeviceState(state, nowIso, limits)` — keep scan, clear/restart/reset/disconnect/abandonment mutations inside the same immutable state boundary.
- `applyDeviceCheckout(state, confirmation, orderId, nowIso)` — requires the expected boot/connection/epoch/session, accepts `READY_TO_PAY` in `BULK` or a non-empty `SCANNING` cart in `LEGACY`, and records the bounded checkout result so a repeated confirm cannot create another order.
- `deviceCartView(deviceId, state, nowIso)` and `deviceSessionView(deviceId, state, nowIso)` — expose safe projections without internal replay fields.

`applyScan()` remains exported only for compatibility and its direct legacy unit tests. Production orchestration calls `applyLegacyScanToState()` exclusively. Every normal state mutation increments `revision` exactly once; the one-shot pre-readiness `bootstrap_rebase` defined in Phase 4 is the only floor-jump exception. Validation failure, replay, stale/conflict input, CAS failure and idempotent no-op return a byte-equivalent state with an unchanged revision.

Only one `lastAcceptedEvent` for the current acknowledged boot is retained. `processedCheckoutResults` is an ordered, deduplicated list of `{key,orderId,total,completedAt,completedRevision}` capped at the newest 100 results; eviction cannot reactivate an old session.

## Tasks & Steps

### Task 2.1 - Add an isolated bulk catalog and tag registry

- **Goal:** represent individual garments by EPC without creating a phase where the live UID-keyed legacy flow is broken.
- **Target files and symbols:** create `middleware/node-red/data/catalog.json` and `middleware/node-red/data/tag-registry.json`; read but do not modify `middleware/node-red/data/products.json`.
- **Steps:**
  1. Keep `products.json` byte-for-byte UID-keyed so every pre-Phase-4 `applyScan()` consumer remains valid.
  2. Key new `catalog.json` by SKU and store only a non-empty `name` and finite positive integer `price`; use garment names and realistic VND prices.
  3. Add five known 24-character uppercase hexadecimal EPCs to `tag-registry.json`; map two distinct EPCs to the same SKU.
  4. Reserve the sixth firmware selector for a fixed EPC absent from the registry so the unknown-tag path is reproducible.
  5. Make `inventory-core.test.mjs` import the production catalog, registry and legacy products so fixture drift cannot hide a bad file.
- **Success criteria:** there are exactly four valid SKUs and five known EPCs, exactly one SKU owns two tags, every registry target exists, and the original UID catalog remains unchanged from recorded base `ef982418714f6a26a503ad494da1368b410f4826`.
- **Verify:** `node -e "const c=require('./middleware/node-red/data/catalog.json');const r=require('./middleware/node-red/data/tag-registry.json');const e=Object.keys(r),s=Object.values(r),u=[...new Set(s)];if(Object.keys(c).length!==4||e.length!==5||u.length!==4||e.some(x=>!/^[0-9A-F]{24}$/.test(x))||s.some(x=>!c[x])||Object.values(c).some(x=>!x||typeof x.name!=='string'||!x.name.trim()||!Number.isInteger(x.price)||x.price<=0)||u.filter(x=>s.filter(y=>y===x).length===2).length!==1)process.exit(1);console.log('BULK_CATALOG_OK')"` prints exactly `BULK_CATALOG_OK`; `git diff --quiet ef982418714f6a26a503ad494da1368b410f4826 -- middleware/node-red/data/products.json` exits 0.

### Task 2.2 - Add schema validation and per-device state

- **Goal:** reject unsafe input before it can mutate a basket.
- **Target files and symbols:** `checkout-core.cjs`: constants `MAX_EVENT_BYTES`, `EPC_PATTERN`, `SESSION_ID_PATTERN`, `COMMAND_ID_PATTERN`, `INGESTION_MODES`, `INVENTORY_STATES`; functions `parseEventPayload`, `validateEvent`, `emptyDeviceState`, `acknowledgeDeviceStatus`, `setIngestionMode`; `scripts/verify-inventory-domain.mjs`.
- **Steps:**
  1. Make `parseEventPayload()` reject raw MQTT content above 1536 UTF-8 bytes before `JSON.parse`; reject malformed JSON and arrays without ever logging the raw value.
  2. Extend `validateEvent()` with strict allowlists per input leaf. Every device uplink requires a topic-matching `deviceId` present in an explicit bounded `allowedDeviceIds` set supplied from configuration; default production configuration contains exactly `DEVICE_ID`. Inventory requires schema `1`, an eight-hex `bootId`, exact `sessionId` pattern `^INV-[0-9A-F]{8}-[0-9A-F]{8}$`, cycle `1|2`, source `wokwi-basket`, booleans consistent with the cycle, and 0-16 unique EPCs matching `^[0-9A-F]{24}$`.
  3. Bound `seq` and `ms` to unsigned 32-bit integers; bound `modeEpoch` and Unix timestamps to non-negative JavaScript safe integers. Reject unknown keys instead of silently persisting them.
  4. Require `bootId`, eight-hex `connectionId` and `modeEpoch` on inventory, RFID and physical sensor/Confirm input; require session on bulk Confirm. Validate online status with bounded `fw/ip/rssi/uptimeS`, boot, connection, mode and epoch fields; allow the exact offline LWT with device/boot/connection identity and `online:false`, but never use it for acknowledgement.
  5. Define action-specific internal schemas without a union-shaped superset: mode is exactly `{action:"set_mode",mode,commandId,expectedRevision,expectedEpoch}`; test cleanup is `{action:"clear",commandId,expectedRevision,expectedEpoch,sessionId}`; customer restart is `{action:"restart",commandId,expectedRevision,expectedEpoch,sessionId}`; administrative reset is `{action:"hard_reset",commandId,expectedRevision,expectedEpoch,sessionId}`; checkout is `{action:"checkout",commandId,expectedRevision,expectedEpoch,sessionId,bootId,connectionId}`; and non-mutating device commands are `{action:"ping|beep",commandId}` after token authorization. Session is the current bounded ID or `null`; dashboard checkout boot/connection fields are attached only by the trusted server route, never accepted from browser input. Browser-token authorization identity remains a separate server envelope, not extra action-body fields. Reject fields belonging to another action and validate command IDs with `^[A-Za-z0-9_-]{8,64}$`.
  6. Reject duplicate EPCs as `duplicate-epc`, over-limit lists as `too-many-epcs`, unknown configured device IDs as `unknown-device`, device/topic mismatch as `device-mismatch`, and any device-supplied SKU/name/price or other unknown key as `unknown-field`. On cycle 1, additionally require the session's embedded boot and sequence to equal the event boot and `seq`; cycle 2 must preserve that exact session.
  7. Add `emptyDeviceState()` with `schema:1`, default `BULK`, boot/mode acknowledgement, composite last-accepted data, attention reason, explicit deadlines and no shared object references.
  8. Add `acknowledgeDeviceStatus(state,status,{retained},nowIso)`: ignore retained/offline status for acknowledgement; a new live boot or connection clears cart/session/last event and changes revision once, a same-connection ping is a byte-equivalent acknowledgement refresh, and only matching live boot/connection/mode/epoch unlocks input.
  9. Add `setIngestionMode()` with strict precedence: compare revision and epoch first; any same-mode command with current CAS, including an exact duplicate, is a byte-equivalent no-op. A replay of a command that changed mode carries stale CAS and conflicts; a different mode advances epoch exactly once and clears active/ack state.
  10. Implement verifier group `validation` so it requires exact named tests for oversize raw bytes, malformed JSON, strict fields, bounds, unknown-device refusal before allocation, session/boot/sequence mismatch, connection mismatch, retained status refusal, same-connection ping during READY no-op, new-connection same-boot abort, new-boot reset, unsynchronized input, CAS precedence and deep independent state before running the file.
- **Success criteria:** all invalid examples return `{ok:false, reason}` and leave their input object untouched; valid legacy events still pass validation.
- **Verify:** `node scripts/verify-inventory-domain.mjs --group validation` exits 0 only after at least 10 required named validation/state/mode subtests pass and prints exactly `INVENTORY_DOMAIN_VALIDATION_OK`.

### Task 2.3 - Implement stable inventory reconciliation

- **Goal:** turn a stable set of EPCs into one payable cart without double counting.
- **Target files and symbols:** `checkout-core.cjs::classifyDeviceEvent`, `applyInventoryCycle`, `deviceCartView`, `deviceSessionView`, and existing helpers `cartTotals`, `display`.
- **Steps:**
  1. Sort a copied EPC array to create a stable signature; never mutate `event.epcs`.
  2. Require the event epoch, boot ID and connection ID to equal the current live acknowledgement. In non-`BULK` mode, return `INACTIVE_SOURCE` without changing cart or session.
  3. Implement the shared event-clock helper: the same `(bootId, seq)` and normalized fingerprint is `REPLAY`; same sequence with different content is `CONFLICT`; lower sequence is `STALE`. Call it from inventory here and from legacy scan/physical Confirm in Task 2.4.
  4. On cycle 1, clear payability and store `{sessionId,bootId,connectionId,modeEpoch,signature,cycle1Seq,startedAt,stabilizeBy}` with a five-second deadline; set `STABILIZING` and return a non-success display.
  5. On cycle 2, require the same boot, connection, epoch, session and signature before expiry. A mismatch becomes `NEEDS_ATTENTION` with `UNSTABLE_INVENTORY` and an empty/non-payable cart.
  6. Resolve every EPC through `tagRegistry` and every SKU through `catalog`. Any missing identity becomes `NEEDS_ATTENTION` with `attentionReason:"UNKNOWN_EPC"`; expose raw EPCs only in the operator/session projection.
  7. Aggregate known EPCs by SKU, preserve the exact EPC set, compute server-side subtotals, and replace the prior cart in one returned state. A non-empty stable set enters `READY_TO_PAY`; an empty stable set enters `IDLE`, emits one bounded `EMPTY_BASKET` recovery display, keeps checkout disabled and creates no order/alert storm.
  8. Increment revision once for cycle-1, stable-cart and attention-state mutations; retain only the current boot's last accepted tuple. Replay/stale/conflict and inactive-source no-ops must deep-equal the input including revision.
  9. Implement verifier group `reconcile` so it requires exact named subtests for replay, conflict, stale, reboot, old connection, late cycle 2, unstable, unknown, add, remove, duplicate-SKU aggregation, deep immutability, and `stable empty inventory returns IDLE with one EMPTY_BASKET display and no order or alert storm` before running them.
- **Success criteria:** replay never increments quantity, removal decreases quantity, addition increases quantity, two EPCs on one SKU yield `qty:2`, a stable zero-EPC session has the exact empty behavior, and no partial/unknown/stale result is payable.
- **Verify:** `node scripts/verify-inventory-domain.mjs --group reconcile` exits 0 only after at least 11 required named reconciliation subtests pass and prints exactly `INVENTORY_DOMAIN_RECONCILE_OK`.

### Task 2.4 - Gate checkout and preserve legacy behavior

- **Goal:** create at most one order per stable bulk session while retaining the old scan path in `LEGACY` mode.
- **Target files and symbols:** `checkout-core.cjs::applyDeviceCheckout`, `applyLegacyScanToState`, `restartCustomerSession`, `hardResetDeviceState`, `abortDisconnectedSession`, `expireDeviceState`; existing `applyScan`, `applyCheckout`; both unit files.
- **Steps:**
  1. In `BULK`, require confirmation `bootId`, `connectionId`, `modeEpoch` and `sessionId` to match the current acknowledged, non-expired state; for a dashboard request also require the server-attached acknowledged boot/connection pair plus expected revision. Reject every state except non-empty `READY_TO_PAY`.
  2. For physical Confirm, run `(bootId,seq,fingerprint)` through the same event-clock rules and require its sequence to be newer than the accepted stable cycle 2. A delayed same-session press emitted before readiness is stale/no-order; acceptance updates `lastAcceptedEvent` exactly once.
  3. On success, call the existing order construction logic and store `{key,orderId,total,completedAt,completedRevision}` using the canonical per-device key: bulk `(modeEpoch,sessionId)`, physical legacy `(bootId,modeEpoch,seq)`, or dashboard legacy `(modeEpoch,commandId)`. Set `completedRevision` to the one resulting mutation revision and reset active cart/session without losing mode or epoch.
  4. Resolve another confirm for the same key to the original result without a new order; its optional repeated device display uses the stored order ID/total.
  5. Route `LEGACY` scans through `applyLegacyScanToState()`, the shared event clock and unchanged UID-keyed `products.json`; preserve duplicate-window and empty-checkout semantics without exposing a second cart store.
  6. Define customer restart as clearing only cart/session while preserving mode, epoch, acknowledgement, replay clock and completed results. Define administrative hard reset as an epoch-advancing mutation that clears cart/session/replay acknowledgement, preserves completed-result/order dedup, and requires fresh live mode acknowledgement. A disconnect abort preserves replay/results but clears cart/session and acknowledgement. Route abandonment through `expireDeviceState()`; callers always replace complete state, never a nested cart.
  7. Cap completed checkout results at 100. Add tests showing duplicate returns the original order ID/total, eviction preserves the newest result, and an evicted old key cannot replay because no active matching session exists.
  8. Add exact named tests `delayed same-session pre-ready confirm is stale and produces no order`, `checkout after ready expiry is rejected and state is non-payable`, `bulk result key uses mode epoch and session`, `physical legacy result key includes boot epoch and seq`, `dashboard legacy result key uses epoch and commandId`, `customer restart preserves replay clock and processed results`, `hard reset advances epoch and preserves order dedup`, `same-connection ping preserves ready session`, and `new connection aborts same-boot ready session`, plus shared-clock ordering, rebooted sequence, cycle-2 deadline, same-mode duplicate no-op, changed-mode stale replay conflict, delayed clear, old-session/old-connection confirm, replay after checkout, unknown-tag policy and deep immutability.
  9. Update view/formatting helpers so old order history, receipts, revenue and Telegram tests stay green.
- **Success criteria:** all original non-product-name behavior remains covered; one stable session yields exactly one order; inactive-source input cannot alter totals.
- **Verify:** `node scripts/verify-inventory-domain.mjs --group all` checks every required export including `classifyDeviceEvent` and at least 30 exact named domain subtests including `delayed same-session pre-ready confirm is stale and produces no order` and `checkout after ready expiry is rejected and state is non-payable`, runs the dedicated file plus `npm run test:unit`, and prints exactly `INVENTORY_DOMAIN_ALL_OK`; `git add --intent-to-add middleware/node-red/data/catalog.json middleware/node-red/data/tag-registry.json tests/unit/inventory-core.test.mjs scripts/verify-inventory-domain.mjs && git diff --check HEAD -- middleware/node-red/data/lib/checkout-core.cjs middleware/node-red/data/catalog.json middleware/node-red/data/tag-registry.json tests/unit/checkout-core.test.mjs tests/unit/inventory-core.test.mjs scripts/verify-inventory-domain.mjs` exits 0.

## Todo

- [ ] Isolated garment catalog and five-EPC registry pass integrity checks without modifying the legacy catalog.
- [ ] Inventory payload validation is bounded and reason-specific.
- [ ] Two-cycle reconcile is immutable, set-based and idempotent.
- [ ] Bulk checkout is duplicate-safe for normal replay/running-or-flushed state and legacy scan tests remain green.

## Test Scenario Matrix

| Priority | Scenario | Expected domain result |
|---|---|---|
| Critical | Five EPCs, two on one SKU | `READY_TO_PAY`, total quantity 5, one line has quantity 2 |
| Critical | Exact replay of complete cycle | `REPLAY`, byte-equivalent state |
| Critical | Add/remove tag in a new session | Atomic replacement, no additive residue |
| Critical | Repeated confirm | One order, second result has no order |
| Critical | Rebooted seq / late cycle 2 / delayed old confirm | Rejected; current state remains byte-equivalent |
| Critical | Same-mode duplicate vs replayed changed-mode command | Current-CAS no-op vs stale `REVISION_CONFLICT`/`EPOCH_CONFLICT` |
| Critical | Retained/old status vs live new boot acknowledgement | No unlock from retained data; live boot safely resets and acknowledges |
| Critical | Delayed clear/checkout revision | `REVISION_CONFLICT`; newer basket unchanged |
| Critical | Pre-ready Confirm arrives after cycle 2 | `STALE`; no order and no changed cart |
| Critical | Confirm after ready-cart expiry | `SESSION_EXPIRED`; no order |
| High | Unknown, duplicate, invalid or 17th EPC | Rejected or `NEEDS_ATTENTION`, checkout blocked |
| High | Cycle 2 differs from cycle 1 | `UNSTABLE_INVENTORY`, checkout blocked |
| High | `/rfid` in bulk or `/inventory` in legacy | `INACTIVE_SOURCE`, no state mutation |
| Medium | Existing legacy scan/receipt/revenue behavior | Regression green |

## Dependency Map

- Consumes the contract from Phase 1.
- Exports the pure functions and JSON data loaded by Phase 4.
- Phase 3 may implement the device payload only after these validation limits are fixed.

## Risk Assessment

- **Accidental additive semantics:** protect with remove/replay tests that compare complete states, not only totals.
- **Catalog cutover breaks legacy:** never rewrite `products.json`; load the bulk catalog separately and keep all old behavior tests.
- **Persistent state schema drift:** add `schema: 1`; Phase 4 must reset unknown versions instead of guessing a migration.
- **Raw unknown EPC leaks into customer UI:** keep it only in `deviceSessionView`; Phase 5 maps customer errors to generic text.

## Security Considerations

- Enforce maximum tags, string lengths, exact EPC format and source allowlist.
- Reject device-supplied SKU/name/price keys even when otherwise valid JSON.
- Reject prototype device IDs through the existing reserved-ID rule.
- Keep all totals derived from the trusted SKU catalog.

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

Domain/catalog/registry runtime delivered; behavioral verification deferred. Overall execution uses `redesign/uniqlo-dayo`. The user requested compile-only implementation with no tests, test scripts or shell scripts. Original acceptance checkboxes remain unchecked until their full evidence is available; no Wokwi/live pass is claimed. See [implementation ledger](./plan.md#execution-override-and-implementation-ledger--2026-10-11).
