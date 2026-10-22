# Simulated Self-Checkout Experience Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Deliver the approved QR/card simulation journey and run an interactive local preview.
**Architecture:** Keep Node-RED as the kiosk and authority. Add pure payment transitions to canonical device state; only a successful simulated settlement calls the existing order commit. Run a local, isolated Node-RED/MQTT preview with a signed simulated device when Docker/Wokwi are unavailable.
**Tech Stack:** Node.js 24, CommonJS domain modules, Node-RED 4.1.15, Dashboard 2.0 1.31.0, Vue templates, Playwright, ESP32 C++.
**Spec:** docs/superpowers/specs/2026-10-22-uniqlo-payment-experience-design.md

## Global Constraints

- QR and card are simulations; do not collect card/bank details or contact payment providers.
- Preserve the five garments/four SKUs/1,995,000 VND fixture.
- Default simulator outcome after 3 seconds; pending timeout 30 seconds capped by basket expiry.
- Receipt hold 15 seconds in the UI; LCD holdMs stays at most 10000.
- Prices and successful settlement are server-owned. Customer actions contain only action/token.
- Device Confirm must never create an order directly.
- Preserve single-use tokens, session identity, CAS and order deduplication.
- Do not send real Telegram receipts or use production broker/DB for preview/tests.
- User approved the design and explicitly requested implementation and a running preview; execute inline without another approval round.

## Review Focus

- Old checkout tokens and physical Confirm must not bypass payment.
- New inventory, identity changes and reconnect must invalidate pending settlement.
- Two browsers/repeated ticks must not create duplicate orders.
- A receipt must remain visible after device loss until finish/15 seconds.
- Reloading the kiosk while pending must show server state and not restart payment.

### Task 1: Payment state and domain tests

**Files:** create middleware/node-red/data/lib/payment-core.cjs, tests/unit/payment-core.test.mjs.
**Interfaces:** transitionPayment(state, action, nowIso, options) returns an inventory-style transition; paymentView(state, nowIso) returns customer-safe payment projection; advancePayment(state, nowIso) returns a settlement-ready transition or no-op; invalidatePayment(state) removes pending state. options carries attemptId and outcome; trusted runtime supplies both.

- [ ] Write tests for prepare/start/3-second success, failure, timeout, cancellation, expired basket, changed snapshot, duplicate settlement and safe projection.
- [ ] Run node --test tests/unit/payment-core.test.mjs and observe missing exports fail.
- [ ] Implement pure immutable transitions with bounded state and server-owned amount.
- [ ] Run the domain tests; expected zero failures. Commit the domain deliverable.

### Task 2: Runtime authority and integration tests

**Files:** modify bulk-orchestration.cjs, inventory-core.cjs, flows.json; create tests/integration/payment-orchestration.test.mjs; update affected integration/middleware fixtures.
**Interfaces:** extend customer projection with payment and stage; issue explicit customer actions payment_open, payment_qr, payment_card, payment_start, payment_cancel, payment_retry, payment_finish. Issue operations-only sim_success, sim_failure, sim_timeout. Preserve restart, ping, beep and mode/reset controls.

- [ ] Write failing integration tests for UI/Confirm not creating an order, successful settlement exactly once, failed retry, stale tokens, inventory/reconnect/restart cancellation and retained receipt.
- [ ] Observe those tests fail on the existing runtime.
- [ ] Add payment dispatch/tick settlement, snapshot checks and event logs. Remove direct checkout token/action and Confirm order creation.
- [ ] Update node action allowlists and split projections explicitly by audience; methods/outcomes are token-bound.
- [ ] Adjust existing tests that intentionally used the old customer checkout path to exercise simulated payment.
- [ ] Run node --test tests/integration/*.test.mjs; expected zero failures. Commit runtime integration.

### Task 3: Kiosk UI and browser checks

**Files:** modify dashboard-templates.cjs; create a focused customer template module if needed; update tests/dashboard/dashboard-browser.test.mjs.
**Interfaces:** consume runtime customer.stage/payment/receipt and customer token allowlist. Render QR from server-provided demo text; QR is not a transfer URL.

- [ ] Write browser assertions for step progression, disabled duplicate input, failure/retry and persistent receipt before implementing UI.
- [ ] Implement welcome, recognition, review, method, prepared/pending, error and success screens; white/black/red visual language, SVG garments, keyboard navigation.
- [ ] Add operations demo outcome controls and retain existing diagnostics.
- [ ] Verify desktop 1366x768, tablet 1024x768 and mobile 390x844 without overflow; collect screenshots.
- [ ] Commit the kiosk experience after its browser verification is green.

### Task 4: Firmware feedback

**Files:** modify firmware/src/main.cpp and relevant firmware tests/docs.
**Interfaces:** reuse INFO for payment instructions and CHECKOUT_OK only after settled order; preserve protocol/auth fields.

- [ ] Check current firmware display handling against awaiting-payment behavior.
- [ ] Add a meaningful verification for stored waiting screen and success-only green feedback where host tooling permits.
- [ ] Keep a ready session through method/pending instructions; clear it only on abort/expiry/final checkout.
- [ ] Attempt a PlatformIO compile using local temporary simulation build values; never use real credentials. Report environmental limits accurately.
- [ ] Commit firmware feedback and run relevant checks.

### Task 5: Local preview and end-to-end validation

**Files:** create scripts/preview-checkout.mjs and preview support module(s), extend package.json/package-lock.json, add tests/dashboard/preview-checkout.test.mjs, update affected docs.
**Interfaces:** npm run preview:checkout starts actual Node-RED with actual local MQTT and signed simulated device, all bound to 127.0.0.1, isolated temporary context, no production .env or external service. Preview controls place the sample/unknown basket and trigger Confirm/offline; simulator result controls use the production operations boundary.

- [ ] Verify required runtimes and install portable Node plus project dependencies.
- [ ] Implement isolated preview and test its real HTTP/UI/MQTT journey with Playwright.
- [ ] Run project tests; report named failures for unavailable Docker/C++/historical fixtures without claiming those pass. Run all available domain/integration/browser checks.
- [ ] Update dashboard/demo/protocol docs and save evidence screenshots.
- [ ] Commit validated preview/docs, perform a fresh whole-branch review, address important findings with regression tests.
- [ ] Start the preview, open its customer page in the user's browser and verify HTTP and browser interaction before reporting the URL.
