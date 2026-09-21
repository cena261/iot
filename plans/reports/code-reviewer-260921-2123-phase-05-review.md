# Code review: Phase 5 (week 6 application dashboard)

Branch `week-06`, uncommitted work. Read-only review. Spec: `plans/260921-0822-smart-checkout-final/phase-05-week06-application-dashboard.md`.

## Scope
- Files: settings.js, flows.json (Dashboard tab + 4 changed phase-4 nodes), checkout-core.cjs, Dockerfile, docker-compose.yml, firmware main.cpp/config.h, tests/unit, tests/dashboard, firmware/tests/w06-remote.test.yaml, .env.example, README, docs/setup-guide.md, docs/dashboard.md, docs/weekly/week-06.md, docs/node-red-flow.md, docs/decisions/connectivity-spike.md, evidence/w06-*, plans/journals/*.
- Commands I ran: `npm run test:unit` (pass 20, fail 0), `npm run test:dashboard` (pass 4, fail 0), `node --check settings.js` (OK), `pio run -e esp32dev` (SUCCESS), `./scripts/secret-scan.sh` (SECRET_SCAN_OK, but it only covers staged files; I grepped the untracked files separately and found nothing).
- Extra probes: socket.io polling with Origin, wrong password and wrong user (script in the scratchpad). I also read the Dashboard 2.0 `ui_base.js` inside the container.

## Overall
Every functional acceptance item is in place and works. The phase-4 flow changes are small and correct. The firmware change does not regress anything. There is one real security regression: the custom `ioMiddleware` replaces Dashboard 2.0's default socket guard, and that guard is what blocked cross-origin and direct-websocket connections. There are also a wrong "last seen" value (visible in the evidence screenshot), a screenshot that does not show the cart, total or receipt it is cited for, and an untracked `.npm/` directory that `git add -A` will commit.

## Critical
None.

## High

### H1. Custom `ioMiddleware` removes Dashboard 2.0's same-origin and no-direct-websocket guard (cross-site WebSocket hijacking)
- `middleware/node-red/data/settings.js:44-49`. The library code is at `@flowfuse/node-red-dashboard/nodes/config/ui_base.js:260-278`. When `ioMiddleware` is set, the library installs it *instead of* its default middleware. The default does two things: it closes direct `transport=websocket` handshakes, and it calls `socket.disconnect(true)` when `socket.handshake.xdomain` is true (an Origin header is present). The replacement only checks the Basic header.
- Proof (live container): polling handshake with the correct Basic auth plus `Origin: http://evil.example` → namespace connect ACK `40{"sid"…}`. Wrong password, wrong user and a lowercase `basic` scheme are all correctly rejected (`44`).
- Failure scenario: the operator logs in to the dashboard, so the browser caches Basic credentials for `127.0.0.1:1880`. The operator then opens another site in the same browser. That page runs `new WebSocket('ws://127.0.0.1:1880/dashboard/socket.io/?EIO=4&transport=websocket')`. WebSockets are not covered by CORS, and browsers such as Chromium reuse cached HTTP auth for the handshake. The handshake carries the Authorization header plus a foreign Origin, and the middleware accepts it. The foreign page can then read the cart, alerts and receipts, and send `widget-action` events: press Thanh toán or Xóa giỏ, or beep the device. Binding to 127.0.0.1 does not help, because the attack runs through the operator's own browser. Whether it works in practice depends on the browser's auth-cache and local-network policy, but the library's own protection is gone either way.
- Fix: keep the default checks in the custom middleware and add a test "(e) with login but foreign Origin → `44`":
  ```js
  ioMiddleware(socket, next) {
    const { origin, host, authorization } = socket.handshake.headers;
    if (origin && origin !== `http://${host}`) return next(new Error('Forbidden origin'));
    if (dashboardLoginValid(authorization)) return next();
    return next(new Error('Unauthorized'));
  },
  ```
  Comparing Origin with Host is less strict than the default rule (`xdomain === false`), but it still works for same-origin WebSocket upgrades, which always carry Origin. Also update `docs/dashboard.md` "Bảo vệ trang và socket" to state the origin check.

## Medium

### M1. "Lần cuối thấy" is set to the arrival time of an offline/LWT or retained status, not to when the device was last seen
- `flows.json` → `fn_dash_router`, branch `leaf === 'status'`: `out[2] = { payload: now }` runs for every status message.
- The evidence shows it: in `evidence/w06-dashboard.png`, "Lần cuối thấy 21:25:15" equals the `DEVICE_OFFLINE` event (LWT, `events.jsonl` line 164). The device's last real traffic was at about 21:24:52, and the simulation had already ended.
- Same bug on Node-RED restart: the retained `{"online":false}` is replayed and "last seen" becomes the restart time, even for a device that has been offline for days.
- Fix: update last seen only when `payload.online === true && !msg.retain`, or use the device's `payload.ts` (NTP epoch seconds; the firmware sends it, `mqtt_link.cpp:165`). Keep the rfid/sensor updates as they are.

### M2. The screenshot does not prove "cart/total/receipt reflect scans", yet week-06.md cites it for that
- The test matrix lists "High: cart/total/receipt reflect scans — screenshot". `evidence/w06-dashboard.png` is scrolled down. The device status, cart table and total are cut off, the cart state reads "Chờ khách", the receipt reads "Chưa có đơn nào", and both the orders and alerts tables are "No data available".
- `docs/weekly/week-06.md` (requirements table, rows "Dashboard hoạt động", "Alert" and "Cart/total, receipt mô phỏng") claims `30.000 đ`, a line-item receipt and alerts as evidence. None of that is visible.
- Fix: take a second screenshot at the top of the page after 3 scans, a Thanh toán click and an unknown card, so the cart, total, receipt, order row, alert row and toast are all visible. This needs no Wokwi run: publish test traffic for `checkout01` with the MQTT black-box helper, or run a W5 scenario. Otherwise, soften the week-06 claims.

### M3. Untracked `middleware/node-red/data/.npm/` will be committed by Task 5.6's `git add -A`
- The directory holds `_logs/2026-09-21T14_20_32_744Z-debug-0.log` and `_update-notifier-last-checked`. Running npm in the container writes them because HOME resolves to `/data`. `.gitignore` does not cover them.
- No secret markers were found, but this is runtime noise in the repo, and future npm debug logs can contain command lines and environment-derived paths.
- Fix: add `middleware/node-red/data/.npm/` to `.gitignore` before staging.

### M4. Auth tests only cover "no credentials"
- `tests/dashboard/dashboard-http.test.mjs` does not cover a wrong password (page or socket), a wrong user, or a foreign Origin (see H1). I checked the first two manually and they are rejected. They are cheap to add and they pin the caching logic in `dashboardLoginValid` (an attacker must not be able to reuse the cached password under a different user, and a wrong password must not be cached).

## Low

- **L1** `docs/dashboard.md` ("Nút điều khiển", last paragraph) says `CART_CLEARED` is logged with `source=dashboard`. `fn_clear` logs `fields: {}` (`events.jsonl` lines 159 and 163 have no source), so dashboard clears and MQTT `request clear` look the same in history. Either add `source: msg.leaf` in `fn_clear`, as `fn_checkout` does, or fix the doc.
- **L2** `fn_dash_router` status branch: `JSON.parse('null')` makes `payload` null, so `payload.online` throws. Cart, alert and checkout payloads are used without shape checks. Node-RED catches function-node errors, so nothing crashes, but the node logs error spam. The router also bypasses `validateEvent`, so anyone holding broker credentials (for example from the device firmware) can publish a fake `checkout`/`cart` for `checkout01` and it will show on the dashboard. That is acceptable for the demo; noted for the threat model. Add `if (!payload || typeof payload !== 'object') return null;`.
- **L3** `dashboardLoginValid` compares the cached password with `===` (not constant-time), and `bcrypt.compareSync` blocks the event loop on every wrong-password connect. Node-RED's own basic auth does the same and the port is loopback-only, so this is informational.
- **L4** `settings.js` resolves `require('bcryptjs')` through the image's `NODE_PATH=/usr/src/node-red/node_modules` (verified), which relies on a transitive dependency of Node-RED. It works on 4.1.15, but a comment would help whoever bumps the image.
- **L5** Design asks for a "large Tổng tiền". `txt_total` uses the same `fontSize: 16`, `style: false` as the other labels.
- **L6** `docs/decisions/connectivity-spike.md:69-73`: the new row is separated by blank lines, so it renders as a paragraph, not a table row. The problem already existed in week-05; the new row repeats it.
- **L7** `plans/journals/2026-09-21-phase-3-recovery-and-phase-4-...md` is untracked and covers phases 3 and 4, not phase 5. It will be committed in a week-06 "docs" commit, a small scope drift. Commit it deliberately or on its own.

## Checked areas that passed
- **(b) settings.js.** Fail-closed on missing env: `settings.js:8-13` throws, and compose `:?` refuses an empty value. A malformed hash makes bcryptjs return false, so login fails. `httpNodeAuth` uses the bcrypt hash, and `/dashboard` returns 401 without auth. Header parsing splits on the first `:` (per the RFC). The username is compared exactly, before the cache check, so a different user cannot use the cached password, and only a password that bcrypt verified is cached. The password is not passed into the container; only USER and HASH are allowlisted. Browser requests: the socket.io handshake headers come from the first engine.io request (a same-origin polling GET), which carries the cached Basic header. The human test confirms this.
- **(c) router.** Filters on `parts[1] === DEVICE_ID` (test01 is dropped; `sys/middleware/status` is handled before the split check). 11 outputs map 1:1 to 11 wires and the widgets in the header comment order. The retained cart is replayed on subscribe (`rap: true`) and the widgets keep their last message, so the cart shows on page load. `recentAlerts`/`recentOrders` go to the `memory` store (defined in `settings.js` contextStorage), capped at 10, newest first. Non-JSON input returns null.
- **(d) firmware.** `REMOTE_LED_MAX_MS` only shortens the LED timer. The buzzer path is unchanged. With holdMs 0, `handleMqttDisplay` still calls `showReady()` and turns LEDs and buzzer off. `showOffline`/`setFeedback(false, 900)` are unchanged. The build succeeds. `FW_VERSION` is "w06".
- **(e) phase 4.** The only changes are three `links` arrays and `fn_log` gaining a second output `{deviceId}`, wired to `lo_dash_history`. The history is written to global before the output is sent, so the history table reads fresh data. The file output is unchanged. The dashboard buttons send `{deviceId, leaf:'dashboard', payload:{action}}`, which matches what `fn_checkout`/`fn_clear` read (`msg.deviceId`, `msg.leaf`). No overlapping-subscription double delivery was seen: the serial log has one `RX|display` per scan, and `events.jsonl` has a single `ITEM_ADDED`.
- **(f) secrets.** No HiveMQ host, bcrypt hash or password appears in the untracked files, the serial log, the docs or the scenario. The screenshot shows only `127.0.0.1:1880/dashboard/checkout` (plus the browser profile avatar and extension icons, which are harmless).
- **(g) docs.** The week-06 timeline (21:24:40 ITEM_ADDED, 21:24:49 REMOTE_COMMAND, 21:24:52 CART_CLEARED) matches `events.jsonl` lines 161-163. The setup-guide renumbering 8→9 left no stale references. README rows and links resolve. `middleware.sh up` uses `--build`, so the Dockerfile change takes effect.

## Acceptance criteria (a)
| Item | State |
|---|---|
| Dashboard 2.0 1.31.0 in image | done (Dockerfile; lead verified `npm ls`) |
| Page, DEVICE_ID filtering | done |
| Thiết bị: online/offline, last seen, fw, middleware | done; last seen wrong (M1) |
| Giỏ hàng table, total, state | done; total not "large" (L5) |
| Buttons → same link-in / command | done |
| Alerts toast + last 10 | done (not shown in evidence, M2) |
| Receipt + last 10 orders | done (not shown in evidence, M2) |
| Lịch sử last 20 | done |
| httpNodeAuth + ioMiddleware + throw on missing env | done; origin guard lost (H1) |
| Compose allowlist, .env.example, setup-guide section | done |
| Helpers test-first, unit 20/20 | done |
| test:dashboard (a–d) | done, 4/4; gaps (M4) |
| w06-remote scenario + serial log + screenshot | done; screenshot partial (M2) |
| docs/dashboard.md, week-06.md, README | done; small inaccuracies (L1, M2) |
| Task 5.6 commit/push | not started (expected); fix M3 first |

## Recommended actions
1. H1: add the origin check to `ioMiddleware` and a test (e).
2. M3: gitignore `middleware/node-red/data/.npm/` before `git add -A`.
3. M1: update last seen only on live online status or on rfid/sensor traffic.
4. M2: retake the screenshot showing cart, total, receipt and alert, or reword week-06.md.
5. M4 and L1/L2 as time allows.

## Unresolved questions
- Does the lead accept an Origin-equals-Host check, or does the lead want to copy the library's stricter default (reject any Origin on the handshake)? Both keep the current human flow working.

Status: DONE_WITH_CONCERNS
Summary: Phase 5 is functionally complete and all local checks pass (unit 20/20, dashboard 4/4, firmware build OK), with no regressions in phase-4 logic or firmware. However, the custom socket.io middleware drops Dashboard 2.0's cross-origin/direct-websocket guard, which I confirmed live.
Concerns: H1 (cross-origin socket accepted with cached Basic credentials); M1 (wrong "last seen", visible in the evidence); M2 (screenshot does not show the cart, total or receipt it is cited for); M3 (untracked .npm/ would be committed).
