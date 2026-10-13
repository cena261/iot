---
phase: 5
title: "Customer checkout and operations dashboard"
status: pending
priority: P1
effort: "7h"
dependencies: [4]
branch: redesign/uniqlo-wokwi-bulk-checkout
---

# Phase 5: Customer checkout and operations dashboard

## Goal

Replace the single technical dashboard with a calm customer checkout page and a separate operations page, both driven by one atomic server-side bundle from canonical state and protected by the existing Basic Auth.

## Context Links

- [Plan overview](./plan.md)
- [Session orchestration](./phase-04-nodered-session-orchestration.md)
- [Current dashboard guide](../../docs/dashboard.md)
- [Current authenticated Dashboard 2.0 flow](../../middleware/node-red/data/flows.json)
- [Current authentication tests](../../tests/dashboard/dashboard-http.test.mjs)

## Key Insights

- The customer needs one dominant state and action, not broker/device diagnostics.
- Operations still need raw EPC, mode epoch, revision, expiry, health, logs and recovery controls.
- FlowFuse Dashboard 2.0 and one local `ui-template` can deliver the experience without React, a new server or a public unauthenticated kiosk.
- “Uniqlo-like” describes basket workflow only. The visual system remains an original N18 design and must not copy the UNIQLO logo or trademark.

## Requirements

- Keep `/dashboard` behind the current page and socket authentication.
- Make checkout impossible in the UI unless the safe view model says `canCheckout:true`.
- Never let a stale browser action authorize the current basket; every action uses an opaque server-issued snapshot token.
- Give every error state a recovery instruction; never communicate state by color alone.
- Support 360 px mobile and 1280+ px desktop, keyboard navigation, visible focus and minimum 44 px touch targets.
- Treat the two protected pages as workflow separation under one Basic Auth identity, not role authorization.

## Files to Create / Modify

| Action | Absolute path | Purpose |
|---|---|---|
| Modify | `/Users/cena/Documents/IoT_final/middleware/node-red/data/flows.json` | Split customer/operations pages, route safe view models and wire controls |
| Modify | `/Users/cena/Documents/IoT_final/middleware/node-red/data/settings.js` | Reuse and verify the Phase 4 `functionGlobalContext` exposure without enabling arbitrary modules |
| Modify | `/Users/cena/Documents/IoT_final/middleware/node-red/data/lib/checkout-core.cjs` | Add pure customer/operator view models and strict shape validation |
| Modify | `/Users/cena/Documents/IoT_final/middleware/node-red/data/lib/bulk-orchestration.cjs` | Build one atomic dashboard bundle and manage bounded action tokens/success hold |
| Create | `/Users/cena/Documents/IoT_final/tests/dashboard/dashboard-flow.test.mjs` | Structural, state-model and accessibility contract tests |
| Modify | `/Users/cena/Documents/IoT_final/tests/dashboard/dashboard-http.test.mjs` | Check both page paths retain page/socket protection |
| Create | `/Users/cena/Documents/IoT_final/tests/dashboard/dashboard-browser.test.mjs` | Authenticated real-browser layout, focus, action-state and screenshot tests |
| Create | `/Users/cena/Documents/IoT_final/scripts/verify-dashboard-experience.mjs` | Enforce exact flow wiring, mandatory test names, XSS rules and PNG dimensions |
| Modify | `/Users/cena/Documents/IoT_final/package.json` | Add serial dashboard test script and browser-test dependency |
| Modify | `/Users/cena/Documents/IoT_final/package-lock.json` | Lock the selected browser-test dependency |
| Modify | `/Users/cena/Documents/IoT_final/middleware/docker-compose.yml` | Allowlist the bounded success-hold setting into Node-RED |
| Modify | `/Users/cena/Documents/IoT_final/.env.example` | Document the non-secret success-hold default |
| Modify | `/Users/cena/Documents/IoT_final/docs/dashboard.md` | Document information architecture, tokens, states and operation |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-dashboard-customer-desktop.png` | Reviewed desktop customer state |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-dashboard-customer-mobile.png` | Reviewed mobile customer state |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-dashboard-operations.png` | Reviewed staff diagnostics state |
| Create | `/Users/cena/Documents/IoT_final/evidence/bulk-dashboard-visuals.json` | Schema-1 same-run browser receipt binding route, state, viewport and SHA-256 for all three screenshots |

## Experience Architecture

```text
/dashboard/checkout                    /dashboard/operations
┌─────────────────────────────┐        ┌─────────────────────────────┐
│ N18 SMART CHECKOUT  Online  │        │ Device / MQTT / mode sync   │
│ 1  Đặt khay  2  Đọc  3 Trả │        │ Session / revision / expiry │
│                             │        │ Unknown EPC / warnings      │
│ [5 sản phẩm đã sẵn sàng]    │        │ Commands + mode selector    │
│ Áo UT trắng       x2 598k   │        │ Orders / revenue / logs     │
│ Quần jeans        x1 799k   │        └─────────────────────────────┘
│ ...                         │
│ TỔNG             1.895.000đ │
│ [XÁC NHẬN THANH TOÁN]       │
│ [Làm lại]                   │
└─────────────────────────────┘
```

Visual tokens:

- Background `#F5F3EE`, surface `#FFFFFF`, ink `#171717`, muted `#66645F`.
- Primary N18 red `#C5282F`, success `#16794B`, warning `#A45D00`, danger `#B42318`.
- System font stack, 8 px spacing rhythm, square 2-4 px radii, no gradients or decorative shadows.
- Main total at least 32 px desktop/26 px mobile; body at least 16 px.

## Tasks & Steps

### Task 5.1 - Build one safe customer view model

- **Goal:** make UI behavior one coherent server-side projection of a single canonical revision rather than mixed retained messages or scattered template conditions.
- **Target files and symbols:** `checkout-core.cjs::customerViewModel`, `operatorViewModel`; `bulk-orchestration.cjs::dashboardViewBundle`, `issueDashboardActionTokens`, `consumeDashboardActionToken`; `settings.js::functionGlobalContext`; both dashboard tests.
- **Steps:**
  1. Build `dashboardViewBundle(deviceId,deviceState,presence,now)` directly after canonical bootstrap/commit and presence changes. Derive customer and operator models together from one `deviceState.revision`; never join cart/session/mode MQTT projections inside the dashboard path.
  2. Apply explicit presentation precedence `SYSTEM_LOADING > DEVICE_OFFLINE > MODE_SYNCING > CHECKOUT/SUCCESS hold > active domain state`. Map every result to Vietnamese `title`, `instruction`, `tone`, progress step, `canCheckout`, `canRestart`, and safe item/total fields. Include canonical legacy `SCANNING`; do not silently collapse or drop it.
  3. Never include raw EPCs, broker names, mode epoch or internal error detail in `customerViewModel`; include diagnostics only in the authenticated operator model.
  4. Return `canCheckout:true` only when presence is freshly `online:true`, boot/connection/mode acknowledgement was observed after the most recent bootstrap/reconnect, state is non-expired and synchronized, and one exact bundle revision has items: `READY_TO_PAY` in `BULK`, or non-empty `SCANNING` in `LEGACY`. Offline/sync/loading bundles hide stale items from the payable region and preserve them, if needed, only as non-actionable operator diagnostics.
  5. Issue independent tokens with Node `crypto.randomBytes(16)` encoded as exactly 32 lowercase hexadecimal characters. They are single-use, expire after two minutes, and are capped at 20 per configured device; each maps to allowed action, device, revision, epoch, acknowledged boot ID, acknowledged connection ID, nullable session and target mode. Send customer tokens only to the customer bundle and operations tokens only to operations. A Node-RED restart invalidates all outstanding in-memory tokens.
  6. Browser returns an exact two-key object `{action,token}` within a fixed byte limit; reject arrays, objects, unknown fields, wrong encoding/length and oversized values before lookup. `consumeDashboardActionToken()` atomically removes the token before dispatch, verifies TTL/action/current revision/epoch/acknowledged boot/acknowledged connection/session, deletes expired entries, strips token fields from downstream messages/logs, and returns one generic `VIEW_STALE` failure without mutation or leakage. It sends an internal Node-RED action only; it never publishes broker `/request`.
  7. Add exact tests for stale checkout, restart and mode tokens after a newer revision; expired/wrong-action/replayed/oversized/non-string/unknown-field tokens; error-log redaction; one-revision bundle; loading/offline/reconnect/mode-sync precedence; bulk checkout disabled until fresh online boot/connection/mode acknowledgement; stale items not payable; and synchronized, non-empty `LEGACY/SCANNING` checkout retained while empty/expired/unsynchronized legacy state remains disabled.
  8. Reuse the Phase 4 exposure of `bulk-orchestration.cjs` as `bulkOrchestration` in `settings.js::functionGlobalContext`; keep `functionExternalModules:false`. Dashboard Function nodes must call `global.get('bulkOrchestration')`, and the structural test must fail if the existing helper is missing, loaded by an ad hoc `require`, duplicated or bypassed.
- **Success criteria:** every state has deterministic recovery, mixed revisions cannot form a bundle, and no stale/unsafe token can mutate state.
- **Verify:** `node scripts/verify-dashboard-experience.mjs --group view-model` requires/runs all exact state, atomic-bundle and action-token tests, exits 0 and prints exactly `DASHBOARD_VIEW_MODEL_OK`.

### Task 5.2 - Create the customer checkout page

- **Goal:** deliver the complete basket-to-confirm journey on one responsive page.
- **Target files and symbols:** `flows.json`: rename existing `ui_page` to customer page `/checkout`; add group `grp_customer_checkout`, template `tpl_customer_checkout`, and server-side action router.
- **Steps:**
  1. Use one full-width `ui-template` fed only by `customerViewModel`.
  2. Render a text+icon connection indicator, three-step progress, `aria-live` state heading, item rows, quantity, unit price, subtotal, total and receipt/order ID.
  3. Freeze observer-safe semantic selectors: `data-testid="customer-state"` exposes only the state name as text, `customer-total-qty` and `customer-total` expose formatted visible values, `customer-order-id` exposes the visible receipt ID, `customer-notice` owns recovery copy, and `customer-checkout`/`customer-restart` identify the two actions. Test IDs must not carry hidden boot, epoch, revision, session or EPC values.
  4. Render one primary `Xác nhận thanh toán` button disabled when `canCheckout` is false.
  5. Render one secondary `Làm lại` action that calls the defined customer-restart transition: clear only the current cart/session while preserving replay clock/results, then instruct the customer to press `Place Basket`. Administrative hard reset exists only on operations and advances the epoch while preserving order dedup.
  6. Send `{action,token}` from the browser; never send or trust device, revision, epoch, session or `canCheckout` from client code.
  7. Read `CHECKOUT_SUCCESS_HOLD_MS` from the Node-RED environment, default it to 5000 and clamp it to 2000-10000. Add `CHECKOUT_SUCCESS_HOLD_MS=5000` to `.env.example` and pass only that non-secret value through the Compose environment allowlist. `CHECKOUT` is a server-side pending bundle after token consumption. Derive `SUCCESS` only when the newest processed result has `completedRevision===state.revision`, cart/session are idle and hold has not elapsed.
  8. Key the success refresh timer by `{orderId,completedRevision}`. A newer active session/revision cancels the hold; a stale timer may only rebuild the current bundle and can never write `SUCCESS` over newer state.
  9. Validate view-model item/string/number shapes. Render dynamic values only with escaped Vue text binding (`v-text` or interpolation); prohibit `v-html`, `innerHTML` and `insertAdjacentHTML`.
  10. Use scoped CSS based on the fixed tokens and responsive grid; add visible `:focus-visible`, reduced-motion handling and 44 px controls.
- **Success criteria:** stale clicks cannot affect a new basket, malicious catalog/alert markup renders as text, and success hold cannot cover a newer session.
- **Verify:** `node scripts/verify-dashboard-experience.mjs --group customer` requires/runs exact stale-token, success-timer, semantic action and malicious-markup tests; scans templates for prohibited DOM APIs; exits 0 and prints exactly `DASHBOARD_CUSTOMER_OK`.

### Task 5.3 - Move diagnostics and controls to operations

- **Goal:** retain full observability without overwhelming the customer.
- **Target files and symbols:** `flows.json`: add `ui-page` `/operations`; move groups `grp_device`, `grp_alert`, `grp_history`, `grp_revenue`, order table and remote controls; add session/mode group.
- **Steps:**
  1. Keep device status, firmware, last seen, middleware, alert history, event history, orders and revenue on the operations page.
  2. Add mode, mode epoch, device acknowledgement, session ID, tag count, revision, expiry and unknown EPC rows.
  3. Freeze operations selectors `data-testid="operations-state"`, `operations-session-id`, `operations-revision`, `operations-mode`, and `operations-mode-epoch`; each contains the corresponding visible atomic-bundle field as text. The structural verifier requires exactly one of each and no duplicate hidden source.
  4. Add explicit `BULK / LEGACY` actions with confirmation copy explaining that mode change clears the basket. Each uses its own snapshot token; the server consumes it, generates a command ID and attaches the token's expected revision/epoch to the internal action route.
  5. Keep ping and beep controls; put administrative hard reset beside diagnostics, not on the customer page. Hard reset advances epoch, clears session/replay acknowledgement, preserves completed-order dedup and requires fresh mode synchronization. Ping and beep receive operations-only snapshot tokens and pass through the same server action router; no `ui-button` may publish a command directly.
  6. Show stale/partial/unknown reasons with text, icon and recovery guidance.
  7. Ensure customer and operations nodes consume the same atomic `dashboardViewBundle`; they never subscribe to separate cart/session/mode streams to assemble UI state.
  8. When token consumption returns `VIEW_STALE`, rebuild the current bundle and show the escaped, `aria-live` Vietnamese recovery message `Giỏ hàng đã thay đổi. Vui lòng kiểm tra lại trước khi tiếp tục.` without mutating canonical state.
- **Success criteria:** all existing operational capability remains available, mode/reset actions are deliberate and token-bound, and raw identity appears only here.
- **Verify:** `node scripts/verify-dashboard-experience.mjs --group operations` checks both page/group/template/action wires, canonical bundle source and mandatory operations tests, exits 0 and prints exactly `DASHBOARD_OPERATIONS_OK`.

### Task 5.4 - Verify authentication, responsive layout and visual states

- **Goal:** produce objective evidence that both pages are protected and usable at target sizes.
- **Target files and symbols:** all three dashboard test files, `scripts/verify-dashboard-experience.mjs`, `docs/dashboard.md`, package manifests and three PNG evidence files.
- **Steps:**
  1. Extend HTTP tests to request `/dashboard/checkout` and `/dashboard/operations` with no, wrong and correct credentials.
  2. Retain the socket.io same-origin and Basic Auth tests unchanged.
  3. Pin `playwright` to the exact dev-dependency version `1.64.0` (no range) and lock it. Add `npm run setup:dashboard-browser` as `playwright install chromium`, execute it once before browser verification, then require the locally installed headless Chromium; fail with `PLAYWRIGHT_CHROMIUM_MISSING: run npm run setup:dashboard-browser` instead of silently skipping. Run all dashboard tests with `--test-concurrency=1` and Basic Auth.
  4. Seed `READY_TO_PAY`, `NEEDS_ATTENTION` and non-empty `LEGACY/SCANNING` through the tested MQTT/domain helper, never by setting browser state. Test the stale-action Vietnamese recovery copy as rendered text and require every frozen customer/operations `data-testid` plus its field semantics.
  5. At 1440x1000, 390x844 and 360x800, assert the real authenticated route and expected state text, enabled/disabled action, logical Tab order, visible focus, every actionable target >=44x44, `scrollWidth<=clientWidth`, and no clipped/overlapping total/actions. Mechanically test accessible name/role/value, table headers/row semantics, `aria-live` behavior, WCAG AA contrast for text/controls, and 200% zoom/reflow. Include escaped malicious markup and a long Vietnamese item/recovery message at mobile width. The 360x800 run is assertion-only.
  6. Use a unique temporary screenshot target per test, remove any prior target, set `deviceScaleFactor:1` and `fullPage:false`, and capture customer `READY_TO_PAY` at exactly 1440x1000 and 390x844 plus operations `NEEDS_ATTENTION` at exactly 1440x1000 only after DOM/layout/accessibility assertions pass. Atomically promote the three screenshots together with schema-1 `evidence/bulk-dashboard-visuals.json`, containing one test-run ID and, for each exact path, protected route, expected state, viewport, capture result and SHA-256; a stale PNG or mixed-run receipt cannot survive a failed capture.
  7. Make the verifier parse PNG IHDR bytes, dimensions and the exact receipt schema/hashes; arbitrary non-empty, stale, mixed-run or `sips`-generated PNGs do not pass.
  8. Extend HTTP/socket tests for no/wrong/correct credentials on both routes and preserve same-origin socket rejection.
  9. Document each page, `SCANNING` legacy behavior, state copy, customer restart, administrative reset, action-token expiry and recovery path in `docs/dashboard.md`.
  10. Use test teardown to consume a canonical hard-reset token and restore the configured demo device to `BULK`, synchronized and `IDLE`; never write Node-RED context or retained UI projections directly.
- **Success criteria:** both pages reject unauthenticated access, real-browser interaction/layout assertions pass, and all three actual-state screenshots have exact dimensions.
- **Verify:** `npm run setup:dashboard-browser && node scripts/verify-dashboard-experience.mjs --group browser && npm run test:dashboard` exits 0, prints exactly `DASHBOARD_BROWSER_OK`, and TAP reports `# fail 0`.

## Todo

- [ ] Customer/operator view models cover every state safely.
- [ ] Customer page implements the basket, total, confirm, retry and success journey.
- [ ] Operations page retains diagnostics, history, controls and mode management.
- [ ] Both routes retain page/socket authentication.
- [ ] Desktop/mobile/attention screenshots and keyboard review are complete.

## State Copy Matrix

| Presentation state | Customer heading / recovery | Primary action |
|---|---|---|
| `SYSTEM_LOADING` | Hệ thống đang khởi động; vui lòng chờ | Disabled; hide stale payable items |
| `DEVICE_OFFLINE` | Máy đọc đang mất kết nối; chờ thiết bị trực tuyến rồi đặt lại khay | Disabled; hide stale payable items |
| `MODE_SYNCING` | Máy đọc đang đồng bộ; chưa thể thanh toán | Disabled; require fresh live acknowledgement |
| `IDLE` | Đặt toàn bộ sản phẩm vào khay | Disabled |
| `STABILIZING` | Đang nhận diện và kiểm tra giỏ hàng | Disabled |
| `READY_TO_PAY` | Giỏ hàng đã sẵn sàng | Confirm enabled |
| `SCANNING` (`LEGACY`) | Giỏ hàng quét tuần tự đã sẵn sàng | Confirm enabled only when synchronized and non-empty |
| `NEEDS_ATTENTION` | Cần kiểm tra lại sản phẩm | Disabled; show retry |
| `CHECKOUT` | Đang hoàn tất | Disabled |
| `SUCCESS` | Thanh toán mô phỏng thành công | Disabled |
| `ABORTED` | Phiên đọc đã hết hạn | Disabled; show restart |

The first three rows are derived availability states with highest precedence. `CHECKOUT` and `SUCCESS` are derived server-side holds below those availability failures but above the persisted domain enum; every other row maps the persisted domain enum.

## Dependency Map

- Consumes the canonical state/presence boundary and central commit hook from Phase 4 through one atomic bundle.
- Reuses Basic Auth and Dashboard 2.0; adds no external UI framework.
- Produces screenshots and UI behavior consumed by Phase 6 deliverables.

## Risk Assessment

- **Cosmetic-only redesign:** enforce the tested view model and disabled checkout contract before styling.
- **Client-side trust/stale click:** opaque single-use snapshot tokens must match canonical revision/epoch/session before the server constructs any action.
- **Diagnostics leak:** customer template never receives raw EPC or infrastructure fields.
- **Responsive regressions:** capture fixed desktop/mobile sizes and assert image dimensions.
- **Brand imitation:** borrow the interaction model only; use original N18 visual identity.

## Security Considerations

- Preserve `httpNodeAuth` and socket `ioMiddleware`; test both paths.
- Never place credentials, broker host or Telegram data in template source or browser messages.
- Treat template actions as untrusted input and allowlist only checkout, customer restart, administrative hard reset, ping, beep and the two fixed mode targets; route all seven through server-side token validation.
- Prohibit raw-HTML DOM APIs and test malicious item/alert text.
- Keep raw EPC diagnostics within the authenticated operations page.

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

Dashboard templates delivered; browser and visual review deferred. Overall execution uses `redesign/uniqlo-dayo`. The user requested compile-only implementation with no tests, test scripts or shell scripts. Original acceptance checkboxes remain unchecked until their full evidence is available; no Wokwi/live pass is claimed. See [implementation ledger](./plan.md#execution-override-and-implementation-ledger--2026-10-11).
