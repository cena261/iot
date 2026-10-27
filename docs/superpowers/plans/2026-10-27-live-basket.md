# Live Basket Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans inline. User explicitly requested implementation after creating the existing-work PR.

**Goal:** Publish the completed checkout PR, then make one-second pre-payment basket monitoring work in firmware, Node-RED and local preview.
**Architecture:** Add signed `inventory_check` snapshots. Keep unchanged observations outside business revision/token mutation, use canonical transitions for changes/abort, and require fresh observations for settlement.
**Tech Stack:** ESP32 Arduino C++, Node-RED/CommonJS, MQTT, Playwright.
**Spec:** docs/superpowers/specs/2026-10-27-live-basket-design.md

## Global Constraints

- Check period 1000 ms; stale abort after more than 2500 ms; original basket deadline 120 seconds, never extended by checks.
- Independent monotonic check sequence, HMAC/auth/identity/session validation; unchanged checks cannot rotate tokens or restart payment.
- Changed/empty/unknown inventory cancels payment before any order; completed receipt blocks checks and remains visible.
- Settlement only after a fresh check at/after nominal resolve time. LEGACY behavior is unchanged.
- No production broker/DB/Telegram access for testing. User authorized pushing and updating PR #1; do not merge it.

## Review Focus

- Sensor loss with healthy status must not settle a stale basket (Task 1).
- Replayed/reordered/retained checks must not refresh freshness (Task 1).
- Removing/replacing the last item or an unknown EPC must recover without renewing basket expiry (Task 1/3).
- Firmware display/error/reset paths must stop or retain the correct monitoring session (Task 2).
- Repeated stable checks must preserve start tokens and allow exactly one order (Task 1/3).

### Task 1: Server protocol and monitored payment authority

Files: inventory-core.cjs, checkout-core.cjs export boundary if needed, bulk-orchestration.cjs, flows.json, tests/helpers/bulk-fixtures.mjs; new tests/integration/live-basket.test.mjs.
Interfaces: `applyInventoryCheck(state,event,registry,catalog,nowIso)` returns immutable inventory transition or unchanged result; `abortStaleInventory(state,nowIso)` returns aborted transition. Runtime caches verified check stream metadata, starts tracking after complete inventory, and emits no projections for unchanged snapshots.

- [ ] Write integration tests for stable-token payment, 5→4 amount (1,746,000 VND), last-item removal/recovery, unknown recovery, stale/replayed/forged/retained checks, timeout and receipt blocking.
- [ ] Run `node --test tests/integration/live-basket.test.mjs`, expect failure for unsupported inventory_check.
- [ ] Implement protocol, transitions, freshness/replay tracking, routes and settlement gating. Extend harness with automatic 1000-ms checks and explicit selection/disable option.
- [ ] Run unit/integration suites with host C++ PATH; expect green. Commit server feature.

### Task 2: ESP32 monitoring

Files: new firmware/src/inventory_monitor.h; main.cpp, mqtt_link.h/.cpp, inventory_codec.h/.cpp, config.h; tests/unit/firmware-live-basket.test.mjs, firmware-inventory-codec.test.mjs.
Interfaces: monitor begin/stop/due/published and independent check sequence; `publishInventoryCheck(session,epcs,count,checkSeq,inputMs)` emits fresh signed snapshot. Timer stays active after unknown/empty checks, stops on checkout/expiry/restart/offline/mode reset.

- [ ] Write C++ host tests for 1000-ms scheduling, resampling current selectors, reset/stop, wrap/sequence overflow and serialized check schema/bounds; observe RED.
- [ ] Implement and wire monitor lifecycle. Re-sample cycle 2 as well so selector changes during initial read are detected.
- [ ] Run host tests and PlatformIO compile with dummy simulation values; expect green. Commit firmware.

### Task 3: Preview, browser journey and PR update

Files: scripts/preview/signed-device.mjs, checkout-server.mjs, tests/dashboard/preview-checkout.test.mjs, README.md, docs/mqtt-topics.md, docs/dashboard.md and relevant demo docs.
Interfaces: actual signed inventory_check every1000 ms; remove/restore/empty controls modify selected tags without creating a new full inventory, mirroring firmware.

- [ ] Write browser regression: prepare payment, remove AIRism, observe four items/1,746,000 VND with no stale start; begin new payment and remove another item during pending, verify no old order; retry final total successfully. Observe RED before adding preview actions.
- [ ] Implement actor timer/lifecycle and toolbar actions, add documentation and screenshot evidence.
- [ ] Run all available unit/integration/browser checks, parity check and firmware build. Report known Docker/baseline-fixture limits accurately.
- [ ] Commit; perform one fresh-context read-only review under executing-plans, fix important findings with RED→GREEN regressions, push and update PR #1 title/body to final scope.
- [ ] Restart the running preview if the old process is present and verify actual HTTP/UI. No merge.
