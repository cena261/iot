---
phase: 4
title: "Node-RED session orchestration"
status: pending
priority: P1
effort: "8h"
dependencies: [2, 3]
branch: redesign/uniqlo-wokwi-bulk-checkout
---

# Phase 4: Node-RED session orchestration

## Goal

Wire inventory, mode, session expiry and idempotent checkout through Node-RED so one canonical per-device state drives MQTT projections, orders, receipts and device feedback.

## Context Links

- [Plan overview](./plan.md)
- [Inventory domain](./phase-02-inventory-domain-and-middleware.md)
- [Device adapter](./phase-03-wokwi-basket-and-device-adapter.md)
- [Current Node-RED flow](../../middleware/node-red/data/flows.json)
- [Current black-box tests](../../tests/middleware/middleware-mqtt.test.mjs)

## Key Insights

- The existing function nodes are synchronous, so a single persisted `deviceStates` map can be replaced atomically per message without adding a database.
- MQTT QoS 1 can redeliver. Checkout needs a persisted logical idempotency key, and downstream order/Telegram processing must deduplicate by order ID.
- Retained `cart`, `session` and `mode` are projections only. Node-RED context is canonical and republishes projections at startup.
- Idempotency is guaranteed for retries within the running process and after Node-RED context has flushed. `localfilesystem` flushes asynchronously, so an abrupt host crash in the flush/side-effect window may duplicate or lose checkout/Telegram effects; the plan makes no cross-system exactly-once claim.

## Requirements

- Validate every input before use and reject retained mutation events except the exact configured-device `online:false` LWT for the currently acknowledged `(bootId,connectionId)`. Retained online status may update read-only presence after strict parsing but never acknowledges a connection or mutates canonical checkout state; that one validated offline LWT may idempotently commit only the disconnect-abort transition.
- Bind inventory, RFID and confirm events to the current acknowledged `bootId`, `connectionId` and `modeEpoch`; bind bulk confirm to the active `sessionId`.
- Persist state revision, expiry and bounded processed checkout results; never restore an expired `READY_TO_PAY`.
- Preserve current dashboard authentication, broker credentials, offline rules, order history, revenue and Telegram redaction.
- Allocate state only for the explicit configured device-ID allowlist; production defaults to exactly `DEVICE_ID`.
- Keep Dashboard mutations and checkout effects internal to Node-RED. Broker `/request` is disabled by default, and broker `/checkout` is publish-only observation data.

## Files to Create / Modify

| Action | Absolute path | Purpose |
|---|---|---|
| Modify | `/Users/cena/Documents/IoT_final/middleware/node-red/data/flows.json` | Add catalog loading, inventory/mode routes, canonical state, projections, expiry and idempotency |
| Modify | `/Users/cena/Documents/IoT_final/middleware/node-red/data/settings.js` | Expose the orchestration module before any Phase 4 Function node consumes it |
| Modify | `/Users/cena/Documents/IoT_final/middleware/docker-compose.yml` | Add bounded bulk session timeout configuration without exposing secrets |
| Modify | `/Users/cena/Documents/IoT_final/.env.example` | Document the non-secret configured-device allowlist/default |
| Modify | `/Users/cena/Documents/IoT_final/middleware/node-red/data/lib/checkout-core.cjs` | Add expiry/bootstrap/order-dedup helpers discovered during flow wiring |
| Create | `/Users/cena/Documents/IoT_final/middleware/node-red/data/lib/bulk-orchestration.cjs` | Pure catalog gate, transition commit/projection and side-effect-claim helpers |
| Modify | `/Users/cena/Documents/IoT_final/tests/middleware/middleware-mqtt.test.mjs` | Adapt legacy tests to explicit mode and epoch |
| Modify | `/Users/cena/Documents/IoT_final/tests/middleware/telegram-receipt.test.mjs` | Prove duplicate checkout does not duplicate history/Telegram attempt |
| Create | `/Users/cena/Documents/IoT_final/tests/middleware/bulk-inventory.test.mjs` | Black-box MQTT contract for bulk sessions |
| Create | `/Users/cena/Documents/IoT_final/scripts/verify-bulk-flow.mjs` | Validate exact flow nodes/topics/raw mode/wires and mandatory named tests |
| Create | `/Users/cena/Documents/IoT_final/firmware/tests/bulk-roundtrip.test.yaml` | Connected inventory-ready-confirm-device-feedback scenario |
| Modify | `/Users/cena/Documents/IoT_final/scripts/test-bulk-firmware.sh` | Add canonical Node-RED-connected bulk and legacy cases |
| Modify | `/Users/cena/Documents/IoT_final/scripts/test-connected.sh` | Remove password-bearing mosquitto argv and broker mutation requests |
| Modify | `/Users/cena/Documents/IoT_final/scripts/test-firmware.sh` | Replace legacy `--clear-cart` broker request with the protected internal adapter |
| Modify | `/Users/cena/Documents/IoT_final/scripts/middleware.sh` | Replace password-bearing mosquitto process arguments with the Node MQTT helper |
| Modify | `/Users/cena/Documents/IoT_final/scripts/mqtt-smoke.sh` | Run smoke publish/subscribe through the credential-safe Node MQTT helper |
| Modify | `/Users/cena/Documents/IoT_final/scripts/e2e.sh` | Remove legacy password argv and broker request mutation before the Phase 6 runner expansion |
| Create | `/Users/cena/Documents/IoT_final/tests/helpers/internal-action-client.mjs` | Call the authenticated, test-enabled internal action adapter without credential argv/logging |
| Modify | `/Users/cena/Documents/IoT_final/README.md` | Replace active legacy test commands with the credential-safe/internal-adapter workflow |
| Modify | `/Users/cena/Documents/IoT_final/docs/mqtt-topics.md` | Replace password-bearing CLI examples and document the internal mutation boundary |
| Modify | `/Users/cena/Documents/IoT_final/docs/node-red-flow.md` | Remove the broker request route from the active flow narrative |
| Modify | `/Users/cena/Documents/IoT_final/tests/unit/checkout-core.test.mjs` | Remove request-topic mutation expectations after the Phase 2 domain migration |
| Modify | `/Users/cena/Documents/IoT_final/tests/e2e/remote-clear-after-checkout.mjs` | Clear through the authenticated internal adapter |
| Modify | `/Users/cena/Documents/IoT_final/tests/e2e/fixtures/sample-run.jsonl` | Replace the obsolete broker-request fixture with the internal-action result boundary |
| Create | `/Users/cena/Documents/IoT_final/scripts/run-connected-regression.sh` | Run bulk, legacy, no-response and restoration as one atomic attempt |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-connected-regression.json` | Redacted machine-readable receipt for the Phase 4 live bulk/legacy regression |

## Architecture

```mermaid
flowchart LR
    I[inventory/rfid/status] --> V[validate + reject retained]
    A[internal Dashboard action] --> V
    V --> G[mode + epoch gate]
    G --> S[canonical deviceStates revision]
    S --> C[retained cart]
    S --> P[retained session]
    S --> M[retained mode]
    S --> D[display/alert]
    S --> K[winning post-commit result]
    K --> X[checkout observation event]
    K --> H[persistent history/revenue]
    K --> T[Telegram dedup claim\ncrash window disclosed]
```

Canonical state fields include `schema`, `revision`, `mode`, `modeEpoch`, `acknowledgedBootId`, `acknowledgedConnectionId`, `acknowledgedModeEpoch`, `cart`, `session`, `lastAcceptedEvent`, bounded `processedCheckoutResults`, timestamps and deadlines. Every normal mutation increments `revision` once; no-op/reject keeps it unchanged, and only the pre-readiness `bootstrap_rebase` may jump to a validated floor plus one.

Projection schemas are fixed separately:

- Retained `mode`: exactly `{deviceId,mode,modeEpoch,revision}`; it never carries `sessionId`.
- Retained `cart`: `{deviceId,modeEpoch,revision,sessionId|null,state,items,totalQty,total,updatedAt,expiresAt}`.
- Retained `session`: `{deviceId,modeEpoch,revision,sessionId|null,state,tagCount,attentionReason,unknownEpcs,updatedAt,expiresAt}`; raw EPC diagnostics never enter the customer view model.
- Device `status` keeps its Phase 2 uplink schema and is not a canonical projection generated by the commit node.

## Tasks & Steps

### Task 4.1 - Load the three trusted data sources atomically

- **Goal:** expose ready lookups only when the unchanged UID catalog, bulk SKU catalog and EPC registry are all valid.
- **Target files and symbols:** `settings.js::functionGlobalContext`; `flows.json` nodes `inj_products`, `file_products`, `fn_products`; add `file_catalog`, `file_tag_registry` and `fn_catalogs`.
- **Steps:**
  1. Expose `bulk-orchestration.cjs` as `bulkOrchestration` in `settings.js::functionGlobalContext` before deploying any Phase 4 flow, retain `functionExternalModules:false`, restart the single Node-RED instance, and require every orchestration Function node to obtain only `global.get('bulkOrchestration')`; ad hoc `require` or missing exposure keeps readiness false.
  2. Load `/data/products.json`, `/data/catalog.json` and `/data/tag-registry.json` at startup and join all three before publishing a ready signal.
  3. Validate UID-keyed legacy records independently; validate that every registry SKU exists in the bulk catalog, prices are positive integers and all EPCs match the domain pattern.
  4. Build `global.legacyProducts`, `global.catalog`, and `global.tagRegistry` once; do not transform or overwrite `products.json`, and do not copy price data into the registry.
  5. Put validation in `bulk-orchestration.cjs::validateCatalogBundle()`. Missing/bad legacy catalog, bulk catalog or registry keeps readiness false, logs only a reason/code, and returns `SYSTEM LOADING` for pre-ready cart input.
  6. Publish `smartcheckout/sys/middleware/status` with `ready:true` only after module exposure, catalogs and canonical state bootstrap complete.
  7. Add mandatory tests `missing orchestration module blocks startup`, `ad hoc require is prohibited`, `missing catalog blocks startup`, `bad registry target blocks startup`, `bad catalog price blocks startup`, and `pre-ready inventory returns SYSTEM_LOADING without mutation`.
- **Success criteria:** a missing/bypassed module or any missing/bad file keeps all cart ingestion disabled; current files load the expected legacy, four-SKU and five-EPC counts through the one exposed module.
- **Verify:** `node scripts/verify-bulk-flow.mjs --group catalogs` checks `settings.js`, the three file nodes, join/readiness wiring and all six mandatory tests, runs them without live Telegram credentials, exits 0 and prints exactly `BULK_FLOW_CATALOGS_OK`.

### Task 4.2 - Route inventory and enforce mode/session correlation

- **Goal:** ensure delayed or replayed input cannot mutate a newer basket or mode.
- **Target files and symbols:** `flows.json` nodes `fn_validate`, `fn_scan`, `fn_checkout`, `fn_clear`; add MQTT-in `smartcheckout/+/inventory`, function `apply inventory`, and function `set mode`.
- **Steps:**
  1. Configure `in_inventory`, `in_rfid`, `in_sensor` and `in_status` MQTT-in nodes with `datatype:"buffer"` and sole wire to `fn_validate`; apply the same 1536-byte pre-parse bound to status because it can reset canonical state. Remove/disable broker `in_request`; Dashboard actions arrive only through a separate internal Function-node route after token validation.
  2. Make `fn_validate` exactly five broker outputs in this order: inventory, legacy scan, physical Confirm, status/presence, audit/reject. In `BULK`, no separate IR MQTT event exists; in `LEGACY`, validated IR is routed only to the legacy automation helper. The structural verifier checks every output count/destination and rejects any broker route to clear, mode, checkout or reset mutations.
  3. Reject retained `inventory`, `rfid` and `sensor` before domain validation. Strictly parse status first. Retained online status may update presence only; the sole mutation exception is an exact `online:false` LWT for an allowlisted device whose boot and connection equal the currently acknowledged pair. That LWT may idempotently commit only disconnect-abort and never acknowledges a device; stale/unknown/offline replays are no-ops.
  4. Reject a device ID not present in the bounded configured allowlist before reading or allocating `deviceStates`, projections, presence, rate buckets or Dashboard tokens. Pass validated live online status and `msg.retain` to `acknowledgeDeviceStatus()`. A same `(bootId,connectionId)` ping refreshes presence without cart mutation; offline, new boot or new connection aborts any basket and invalidates acknowledgement. Inventory/RFID/Confirm require the fresh boot/connection/epoch acknowledgement.
  5. Require bulk Confirm to match the current boot, connection, epoch and active session. For internal Dashboard checkout, ignore all browser-supplied identity and attach the current canonical acknowledged boot ID, acknowledged connection ID, device ID, epoch and session plus the consumed token's expected revision server-side; reject if acknowledgement is null or changed since token issue.
  6. Call `applyInventoryCycle()` once per inventory event and replace the whole device state synchronously. Never loop over EPCs with `applyScan()`.
  7. Gate legacy scan through `applyLegacyScanToState()` and `global.legacyProducts`; reject bulk scans as `INACTIVE_SOURCE`.
  8. On internal `set_mode`, compare `expectedRevision` and `expectedEpoch` before the target mode; any same-mode command with current CAS, including its exact duplicate, is the same no-op. Only a different mode mutates/publishes; replaying that changed-mode command then conflicts on stale CAS.
  9. For browser-origin restart/hard-reset/checkout, require a consumed server token plus server-attached command ID, expected revision/epoch, issued boot/connection identity and current nullable session; a delayed command is `REVISION_CONFLICT` or `CONNECTION_CONFLICT` and cannot touch a newer basket. Customer restart preserves replay/results; hard reset advances the epoch, invalidates acknowledgement and preserves checkout/order dedup.
  10. Add `POST /_e2e/devices/:deviceId/actions` under the existing `httpNodeAuth`, disabled by default unless non-secret `E2E_INTERNAL_ACTIONS=true`; validate the decoded path parameter against the configured device allowlist before allocation. Accept action-specific exact bodies only: `set_mode` is `{action,mode,commandId,expectedRevision,expectedEpoch}` and `clear` is `{action,commandId,expectedRevision,expectedEpoch,sessionId}`; fields from the other action are unknown and rejected. After Basic Auth, feature flag, configured-device and schema validation, the HTTP-in node attaches an unforgeable server-only `trustedE2EAdapter:true` envelope and enters the same domain/CAS route through an explicit alternative authorization branch; it does not require or synthesize a Dashboard token, and no client field can set that marker. The adapter preserves caller-supplied CAS unchanged and never reads current state to upgrade, replace or attach a fresher CAS. Add authenticated read-only `GET /_e2e/health` returning only bounded `{enabled,ready}`; `internal-action-client.mjs --health` must fail before any mutation when the adapter is disabled or unhealthy. Unauthenticated, disabled, malformed/unknown device, missing/extra-field, stale and unknown-action calls fail without mutation. The helper reads Basic Auth from environment, never argv/URL/logs.
  11. Route every changed domain result as `{kind,deviceId,baseRevision,baseModeEpoch,next,effects}` through one `fn_commit_device_transition`. Normal commits reload current state, require matching base identity/revision/epoch and `next.revision===baseRevision+1`. The sole `kind:"bootstrap_rebase"` path is allowed exactly once before readiness: require current state still equals the loaded persisted base, validate observed retained numeric floors, require an empty/non-payable/ack-null next state, and require next revision/epoch exactly `max(base,floor)+1`; reject it once ready or repeated. Only a winning commit stores results and emits projections/effects.
  12. Remove every read/write of `global.carts`; no handler may directly replace `deviceState.cart`.
  13. Include boot, connection, mode epoch and session in correlation-sensitive logs; redact customer-facing unknown-tag output.
  14. Add mandatory tests for oversize/malformed/unknown-field status, retained online status, exact current-connection offline LWT abort plus stale/duplicate LWT no-op, unknown-device no-allocation/no-projection/no-token, disabled/unauthenticated/unhealthy test adapter, action-specific adapter fields, forged trusted-adapter marker refusal, adapter clear without Dashboard token, adapter preservation of supplied stale CAS, dashboard checkout boot/connection attachment and reconnect-stale token rejection, same-connection ping preserves READY, same-boot new-connection abort, new-boot clearing a retained-ready projection, stale revision, old connection/epoch/session, inactive source, same-mode duplicate no-op, changed-mode replay conflict, bootstrap-rebase one-shot/floor rules, and delayed interleavings `checkout-vs-expiry`, `restart-vs-inventory`, and `status-reset-vs-cycle` where exactly one transition commits.
- **Success criteria:** messages from an old epoch/session are observable as rejects but cannot change state, total, revision or order count.
- **Verify:** `node scripts/verify-bulk-flow.mjs --group routing` checks exact raw MQTT inputs, five broker routes, protected/default-off test adapter, internal action route, commit-time reload/CAS, post-commit-only effects, absence of broker mutation wires, `global.carts` and direct nested-cart writes, and all mandatory named/interleaving tests; it runs them, exits 0 and prints exactly `BULK_FLOW_ROUTING_OK`.

### Task 4.3 - Publish authoritative projections and expire unsafe state

- **Goal:** keep clients consistent across reconnect/restart without reviving a stale payable cart.
- **Target files and symbols:** `flows.json`: new projection function, one-second expiry inject/function, startup bootstrap; `checkout-core.cjs::normalizeDeviceState`, `expireDeviceState`.
- **Steps:**
  1. Add `BASKET_SESSION_TTL_S` with default 120/lower bound 30 and default-off `E2E_INTERNAL_ACTIONS=false` in `.env.example` plus the Compose allowlist; neither setting is a credential.
  2. Stamp `updatedAt` and `expiresAt` on active bulk sessions. Cycle 1 has a short stabilization deadline; `READY_TO_PAY` has the configured customer deadline.
  3. On startup, normalize persisted schema-1 state and inspect strictly validated retained mode/session/cart only for numeric revision/epoch floors, never cart content. Before setting readiness, submit the one permitted `bootstrap_rebase` transition from the exact loaded persisted base: next state is non-payable `IDLE`, acknowledgement null, bounded completed results/history preserved, and revision/epoch exactly `max(persisted,retainedFloor)+1`. Inconsistent/non-safe/unincrementable floors or a second/late rebase keep `SYSTEM_LOADING` and fail closed.
  4. Republish canonical retained `mode`, `session` and `cart` only from the winning bootstrap-rebase output. Normal runtime/graceful commits remain `baseRevision+1`; the explicit one-shot floor rule handles abrupt rollback without trusting stale retained READY content or weakening normal CAS.
  5. Run a one-second expiry sweep. Expired `STABILIZING` sessions become non-payable `ABORTED` and emit exactly one non-retained attention display plus alert; expired ready carts clear to `ABORTED`, emit `SESSION_EXPIRED`, and disable checkout.
  6. Treat retained broker projections as display data only; never feed them into state mutation nodes.
  7. Extend device status acknowledgements with boot/connection/mode/epoch. Mark mode as synchronized only when the current live boot, connection, mode and epoch agree with canonical acknowledgement and the retained mode projection.
  8. After bootstrap, publish the existing non-retained `ping` command only to configured devices so an already-connected ESP32 emits a fresh live status; do not trust a retained status replay as acknowledgement, and require a new Place Basket after it synchronizes.
  9. Add mandatory tests `expired READY_TO_PAY is cleared before startup republish`, `active ready is aborted on bootstrap`, `unknown state schema resets safely`, `retained projection content never mutates canonical state`, `bootstrap rebase uses max floor plus one`, `bootstrap rebase rejects wrong next value`, `bootstrap rebase is impossible after readiness`, `invalid retained floor stays SYSTEM_LOADING`, `startup ping requires live acknowledgement`, and `stabilization expiry commits non-payable ABORTED and emits one non-retained attention display and alert`.
- **Success criteria:** restarting Node-RED cannot preserve or revive a payable cart; fresh canonical state republishes above validated floors and requires live re-acknowledgement plus a new basket.
- **Verify:** `node scripts/verify-bulk-flow.mjs --group persistence` checks all ten exact test names, performs graceful and simulated abrupt-rollback restarts and runs them, exits 0 and prints exactly `BULK_FLOW_PERSISTENCE_OK`.

### Task 4.4 - Make checkout and receipt processing idempotent

- **Goal:** one logical basket checkout yields one order/history row/Telegram attempt under duplicate MQTT delivery or repeated confirmation.
- **Target files and symbols:** `flows.json::fn_checkout`, `fn_extras`, `fn_extras_result`; `checkout-core.cjs::appendOrder`, add `checkoutKey`, `appendOrderUnique`; both middleware test files.
- **Steps:**
  1. Build the bulk idempotency key from `(deviceId,modeEpoch,sessionId)`, physical legacy key from `(deviceId,bootId,modeEpoch,seq)`, and dashboard legacy key from `(deviceId,modeEpoch,commandId)`.
  2. Build the allocated `orderId`, completed result and side-effect intent into the proposed `next` state; do not claim a key or emit anything before the central commit-time CAS succeeds. `global.set()` schedules but does not synchronously fsync the localfilesystem store.
  3. If the key already exists in current canonical state, read its stored order ID/total/completed revision; do not invoke the state commit, allocate an ID, emit retained projections or emit checkout again. It may repeat only the correlated safe `CHECKOUT_OK` device display carrying that original result.
  4. From the winning commit's private internal output, call `appendOrderUnique()` keyed by `orderId`, update revenue, publish one non-retained MQTT `/checkout` observation, and attempt Telegram. MQTT `/checkout` never feeds these effects back; the structural verifier rejects every MQTT-in wire into history, revenue or Telegram nodes.
  5. Claim `telegramAttemptedOrderIds` only from that winning post-commit output and before the HTTP request so normal replay cannot duplicate the attempt; retain only IDs still present in the bounded 100-order history. Document that an abrupt crash before context flush or during HTTP can lose or duplicate a receipt.
  6. Keep the existing token redaction and URL/header stripping nodes.
  7. Add non-skipped credential-free tests `legacy physical key includes bootId`, `legacy dashboard key uses commandId`, `repeated commandId returns original orderId and emits one order`, `duplicate checkout emits one history row`, `telegram attempt claim is idempotent without credentials`, `losing commit emits no checkout side effect`, and `forged broker checkout changes no history revenue or Telegram state`.
- **Success criteria:** two confirms and QoS observation replay produce one order ID, one history row and at most one Telegram HTTP attempt; a broker-forged checkout produces none.
- **Verify:** `node scripts/verify-bulk-flow.mjs --group idempotency` requires and runs every named checkout/history/Telegram test with the Telegram network path stubbed/disabled, exits 0 and prints exactly `BULK_FLOW_IDEMPOTENCY_OK`.

### Task 4.5 - Preserve operational rules and full regression

- **Goal:** retain offline, clear, abandonment, logging, revenue and authentication behavior around the new state model.
- **Target files and symbols:** `flows.json::fn_device_status`, `fn_tag_arm`, `fn_tag_cancel`, `fn_tag_timeout`, `fn_abandon`, logging links; existing middleware/dashboard tests.
- **Steps:**
  1. Remove the separate BULK IR route/timer. Accepted inventory cycle 1 starts the stabilization deadline directly; the Place Basket release never reaches middleware. Keep the recent-tag/IR timeout rules only in `LEGACY`.
  2. Keep the legacy recent-tag rule only in `LEGACY`.
  3. Route abandonment and clear through the Phase 2 state wrappers; never directly assign `deviceState.cart` or clear order history, mode or processed keys.
  4. Preserve LWT retained-event handling and the single-active-middleware guard. A configured-device LWT commits disconnect abort once, invalidates acknowledgement and cannot leave a payable cart visible.
  5. Keep alerts/display/checkout non-retained; assert only cart/session/mode/status projections are retained.
  6. Migrate every active credential-bearing CLI path in `scripts/test-connected.sh`, `scripts/test-firmware.sh`, `scripts/middleware.sh`, `scripts/mqtt-smoke.sh` and `scripts/e2e.sh` to the existing Node MQTT helper so credentials remain environment-only and never enter argv, URLs or logs. Replace all active broker `/request` mutation use in README, `docs/mqtt-topics.md`, `docs/node-red-flow.md`, the named unit/middleware/E2E tests and `sample-run.jsonl` with the authenticated internal adapter or observation-only fixture. There is no silent fallback.
  7. Make the structural verifier scan the exact active `README.md`, `docs/**`, `scripts/**`, `tests/**` and `middleware/node-red/data/flows.json` surfaces while explicitly excluding the two user-owned untracked demo notes and `plans/**`. Fail on password-bearing mosquitto argv construction, broker `/request` publication, unauthenticated internal-adapter calls or credentials in URLs/logs. Run the full structural verifier, unit, middleware and dashboard authentication suites with one Node-RED instance.
- **Success criteria:** all suites pass, no duplicate middleware is started, and retained/non-retained boundaries match the contract.
- **Verify:** `node scripts/verify-bulk-flow.mjs --group all && npm run test:unit && npm run test:middleware && npm run test:dashboard` exits 0; the verifier prints exactly `BULK_FLOW_ALL_OK`, its script-policy fixtures reject `-P/--pw`, `/request` and URL credentials, and each TAP suite reports `# fail 0`.

### Task 4.6 - Close the deferred connected-device regression

- **Goal:** prove the Phase 3 firmware contract against the real Phase 4 mode/session/display orchestration, including the legacy fallback.
- **Target files and symbols:** create `firmware/tests/bulk-roundtrip.test.yaml`; extend `scripts/test-bulk-firmware.sh` cases `connected-bulk` and `connected-legacy`; reuse `firmware/tests/w05-middleware.test.yaml` and `w07-no-response.test.yaml`.
- **Steps:**
  1. Require exactly one healthy local middleware instance and use the normal configured `DEVICE_ID`; do not use the isolated test-device shortcut for connected state. Acquire the shared per-device execution lease before any broker mutation and hold it through restoration, evidence write and final accounting.
  2. Call the authenticated internal-adapter health endpoint and require `{enabled:true,ready:true}` before any mutation. Read one coherent retained projection snapshot and pass its exact revision/epoch with mode `BULK` in the action-specific mode body. Wait for live firmware boot/connection/mode/epoch acknowledgement, then take a new coherent snapshot and pass its exact revision/epoch/session in the action-specific clear body. The adapter never adds a session to mode or upgrades stale input.
  3. In `bulk-roundtrip.test.yaml`, toggle five known selectors, Place Basket, wait for correlated `BASKET_READY`, press Confirm and wait for correlated `CHECKOUT_OK`; assert serial/MQTT with the Phase 3 parser.
  4. Send canonical compare-and-set `LEGACY` with only the current revision/epoch mode schema, wait for acknowledgement, and adapt any W05 clear payload to the separate current revision/epoch/session schema without weakening the scenario's RFID/display assertions.
  5. Run W05 legacy round-trip. Then stop local middleware and run W07 no-response with retained LEGACY mode; restore middleware and BULK mode in an `EXIT` trap even on failure.
  6. Run the current command/display validation fixture used by `scripts/test-connected.sh`; leave the manual W06 dashboard click path for Phase 5 UI verification.
  7. Implement `run-connected-regression.sh` as the only evidence-producing entry point. It creates one unique private attempt directory and is the sole owner that acquires the shared device execution lease before health/preflight or broker mutation. It passes a 0600 inherited-lease token file within that directory to each `test-bulk-firmware.sh` child and to the accounting helper; children validate but never acquire/release the lease. The parent holds it through connected bulk, connected legacy, no-response, command/display validation, restoration, evidence write and final ledger completion. It cannot combine outputs from separate invocations; individual standalone cases acquire their own lease. Cross-entry-point contention or invalid inheritance fails before mutation or budget charge.
  8. Only after every case and restoration pass in that attempt, atomically write schema-1 `evidence/bulk-connected-regression.json` with attempt/invocation IDs, exact case names, UTC timestamp, `BULK/IDLE` restored canonical revision/epoch/session, pass results and no host/credential values. Load MQTT credentials through the Node helper/environment, never process arguments.
  9. Add a deterministic `deviceContractFingerprint`: SHA-256 over the exact firmware/diagram/catalog inputs, canonicalized device-facing Flow nodes/fields, and `Function.prototype.toString()` for the named device-domain/orchestration exports. Exclude Dashboard-only nodes and helpers so Phase 5 additions do not stale the receipt, but include any function or wire that can validate, mutate, project or publish device-facing state. Record the fingerprint inputs in the receipt. Add `verify-bulk-flow.mjs --group connected-receipt` to require schema 1, exact attempt/case/invocation results, coherent restored `BULK/IDLE`, allowed fields and a freshly recomputed fingerprint. Phase 6 recomputes it again and requires this regression to be rerun if any input changes.
- **Success criteria:** real Node-RED produces bulk ready/checkout downlinks, legacy scan behavior remains green, no-response still occurs without middleware, and mode is restored safely.
- **Verify:** `./scripts/run-connected-regression.sh && node scripts/verify-bulk-flow.mjs --group connected-receipt` exits 0, the orchestrator prints `CONNECTED_REGRESSION_OK`, and the verifier prints exactly `CONNECTED_REGRESSION_RECEIPT_OK` for the strict single-attempt receipt/fingerprint check.

## Todo

- [ ] Legacy catalog, bulk catalog and registry load as one readiness gate.
- [ ] All mutation input is epoch/session correlated and inactive sources are rejected.
- [ ] State revision, expiry and startup normalization prevent stale checkout.
- [ ] Checkout/history/Telegram attempt are idempotent within documented crash limits.
- [ ] Existing automation, authentication and extras tests pass.
- [ ] Connected bulk round-trip and legacy/no-response firmware regressions pass.

## Test Scenario Matrix

| Priority | Scenario | Expected black-box evidence |
|---|---|---|
| Critical | Two matching cycles, five EPCs | One ready cart and session projection |
| Critical | Old epoch/session after mode switch | Reject log; no changed retained cart |
| Critical | Confirm twice/QoS replay | One checkout/order/history/Telegram attempt |
| Critical | Restart after expired ready state | Empty/non-payable republished state |
| High | Unknown or unstable set | `NEEDS_ATTENTION`, no payable cart |
| High | Partial cycle timeout | `ABORTED`/alert and device feedback |
| High | Retained input injection | Rejected before mutation |
| Medium | Legacy scan/abandon/offline | Existing rules remain green |

## Dependency Map

- Consumes Phase 2 pure functions and Phase 3 wire contract.
- Produces the stable MQTT projections and state model used by Phase 5.
- Provides live black-box behavior and idempotency evidence for Phase 6.

## Risk Assessment

- **Cross-epoch checkout:** require mode epoch on every input and session ID on every bulk confirmation.
- **Stale retained ready state:** Node-RED context is canonical; normalize expiry before republishing.
- **Crash during external receipt:** guarantee replay idempotency only in process/after flush and disclose both possible loss and duplication across abrupt crash.
- **Flow JSON wiring error:** add structural tests for node IDs, topic subscriptions, output counts and wire destinations before live MQTT tests.
- **Foreign middleware consumes tests:** retain the existing instance check and run tests serially.

## Security Considerations

- Continue Basic Auth and same-origin socket protection unchanged.
- Bound every payload before storing it in persistent context.
- Never log broker host, credentials, Telegram URL/token, dashboard password or raw environment.
- Publish raw unknown EPC only on the authenticated operations projection, never the customer projection.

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

Node-RED orchestration delivered; connected verification deferred. Overall execution uses `redesign/uniqlo-dayo`. The user requested compile-only implementation with no tests, test scripts or shell scripts. Original acceptance checkboxes remain unchecked until their full evidence is available; no Wokwi/live pass is claimed. See [implementation ledger](./plan.md#execution-override-and-implementation-ledger--2026-10-11).
