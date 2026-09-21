---
phase: 5
title: "W6 application dashboard"
status: completed
priority: P1
effort: "3h"
dependencies: [4]
branch: week-06
---

# Phase 5: W6 application dashboard (milestone M3)

<!-- Updated: Red-team 2026-09-21 - plaintext test passwords, mandatory httpNodeAuth + socket.io ioMiddleware auth, background sim + browser loop, inventory for package.json and scenario, global history, simulated receipt panel -->
<!-- Updated: 2026-09-21 - socket auth is tested at the socket.io CONNECT step: Dashboard 2.0 builds its socket.io Server with fixed options (no allowRequest), so the engine.io open packet is always returned before any auth hook runs; it carries only a session id and no dashboard data flows without a namespace connect. Page protection is httpNodeAuth alone (it already covers /dashboard under httpNodeRoot). LED feedback capped at 1 s while text holds (user decision). ioMiddleware keeps Dashboard 2.0's default guard (reject direct websocket, reject cross-origin) before the login check; tests add wrong user/password and foreign-Origin cases. -->

## Goal

A Node-RED Dashboard 2.0 page at `http://127.0.0.1:1880/dashboard` shows device status, the live cart, total, alerts, event history, and a simulated receipt panel for recent checkouts, and offers remote actions (Checkout, Clear cart, Ping device, Test beep) that reach the ESP32 through MQTT. Both the page and its socket.io channel require login. Full four layers now work together.

## Workbook W6 row

3h dashboard/application; 2h remote command/alert; 1h basic permission/status checks. Deliverable: working dashboard. M3: Sensing → Network → Middleware → Application complete. Topic-51 row also asks for "Hiển thị cart/total; gửi checkout event/receipt mô phỏng".

## Design

- Package `@flowfuse/node-red-dashboard@1.31.0` installed in the image: `RUN cd /usr/src/node-red && npm install --no-fund --no-audit @flowfuse/node-red-dashboard@1.31.0`.
- Page "Quầy thanh toán" (shows only `DEVICE_ID`, default `checkout01`; `test01` traffic is filtered out):
  - "Thiết bị": online/offline + last seen + firmware (live `status`), middleware instance (sys status).
  - "Giỏ hàng": `ui-table` Sản phẩm / SL / Đơn giá / Thành tiền (from `cart`), large Tổng tiền (`30.000 đ`), trạng thái.
  - "Điều khiển": `ui-button` Thanh toán (→ link "checkout-request"), Xóa giỏ (→ "clear-request"), Ping thiết bị / Thử còi (→ `command`).
  - "Cảnh báo": `ui-notification` toast per `alert`; `ui-table` last 10 alerts.
  - "Hóa đơn mô phỏng": last order detail (mã đơn, giờ, từng dòng hàng, tổng) + `ui-table` last 10 checkout events (memory store `global.recentOrders[deviceId]`) — this is the topic row's simulated receipt; persistent history and revenue are main-only (phase 10).
  - "Lịch sử": `ui-table` last 20 events from `global.history[DEVICE_ID]`.
- Dashboard buttons feed the same link-in nodes as MQTT `request`, so business logic stays in one place.
- Auth (mandatory, `settings.js` throws if missing): `httpNodeAuth: { user: DASHBOARD_USER, pass: DASHBOARD_HASH }` for the page, and `dashboard: { ioMiddleware }` — a socket.io middleware that checks the `Authorization: Basic` header of the handshake with bcrypt against the same hash and rejects otherwise (Dashboard 2.0 attaches socket.io to `RED.server`, which `httpNodeAuth` does not cover — `ui_base.js:250-262` supports `ioMiddleware`).
- Compose allowlist adds `DASHBOARD_USER`, `DASHBOARD_HASH`.

## File inventory

| Action | Path |
|---|---|
| Modify | `middleware/node-red/Dockerfile` |
| Modify | `middleware/node-red/data/settings.js` (httpNodeAuth, ioMiddleware, mandatory checks) |
| Modify | `middleware/docker-compose.yml` (allowlist) |
| Modify | `middleware/node-red/data/flows.json` (tab "Dashboard", recentOrders) |
| Modify | `middleware/node-red/data/lib/checkout-core.cjs` (`dashboardRows(cart)`, `orderRow(order)`, `receiptLines(order)`) |
| Modify | `tests/unit/checkout-core.test.mjs` |
| Create | `tests/dashboard/dashboard-http.test.mjs` |
| Modify | `package.json` (script `"test:dashboard": "node --env-file=.env --test --test-reporter=tap \"tests/dashboard/**/*.test.mjs\""`, same glob + TAP form as phase 4) |
| Modify | `.env.example` (`DASHBOARD_USER=`, `DASHBOARD_HASH=`, `DASHBOARD_PASS=`) |
| Modify | `docs/setup-guide.md` (section "Dashboard") |
| Create | `firmware/tests/w06-remote.test.yaml` |
| Create | `docs/dashboard.md` |
| Create | `evidence/w06-dashboard.png`, `evidence/w06-serial.log` |
| Create | `docs/weekly/week-06.md` |
| Modify | `README.md` |

## Tasks

### Task 5.0 — Pre-phase scout
- **Steps:** `git switch week-05 && git switch -c week-06`; `./scripts/middleware.sh up`; confirm link names in `flows.json`.
- **Verify:** `grep -c '"name": *"checkout-request"' middleware/node-red/data/flows.json` prints ≥ 1; `npm run test:unit && npm run test:middleware` print `# fail 0`.

### Task 5.1 — Setup-guide section and USER ACTION GATE: dashboard login
- **Steps:** add keys to `.env.example`, setup-guide section (same hash command as Node-RED admin); ask the user to set `DASHBOARD_USER`, `DASHBOARD_PASS` (charset `A-Za-z0-9_-`), `DASHBOARD_HASH` (single-quoted) and reply "done".
- **Verify:** `grep -Eq '^DASHBOARD_USER=[A-Za-z0-9_-]{3,}$' .env && grep -Eq '^DASHBOARD_PASS=[A-Za-z0-9_-]{8,}$' .env && grep -Eq '^DASHBOARD_HASH=.\$2[aby]\$' .env && echo DASH_ENV_OK` prints `DASH_ENV_OK`.

### Task 5.2 — Install Dashboard 2.0 and protect it
- **Steps:** Dockerfile, settings (httpNodeAuth + ioMiddleware + throw on missing), compose allowlist; `./scripts/middleware.sh up`.
- **Verify:** `docker compose --env-file .env -f middleware/docker-compose.yml exec -T node-red sh -c 'cd /usr/src/node-red && npm ls @flowfuse/node-red-dashboard'` prints `@flowfuse/node-red-dashboard@1.31.0`; `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:1880/dashboard` prints `401`.

### Task 5.3 — Helpers (test-first)
- **Steps:** unit tests: `dashboardRows` for 2 × Coca → `[{"Sản phẩm":"Coca Cola","SL":2,"Đơn giá":"10.000 đ","Thành tiền":"20.000 đ"}]`; `orderRow` → `{Mã:"ORD-…", Giờ:"HH:mm:ss", SL:3, Tổng:"30.000 đ"}`; `receiptLines` for the guide order → lines include `Coca Cola x1 10.000 đ` and `TỔNG 30.000 đ`; then implement.
- **Verify:** `npm run test:unit` prints `# fail 0`.

### Task 5.4 — Dashboard tab + auth tests
- **Steps:** build the page per Design. `tests/dashboard/dashboard-http.test.mjs` (Basic auth from `DASHBOARD_USER`/`DASHBOARD_PASS`): (a) GET `/dashboard` without auth → 401; (b) with auth → 200 and body contains `id="app"`; (c) without auth: open a polling session (`GET /dashboard/socket.io/?EIO=4&transport=polling` → `0{"sid"…}`), POST the namespace connect `40`, then poll → the reply contains `44{"message":"Unauthorized"}` and never a connect ack `40{"sid"`; (d) the same sequence with auth → the poll contains `40{"sid"`. Add the `test:dashboard` script.
- **Verify:** `npm run test:dashboard` exits 0 and prints `# fail 0`. If (c) returns a connect ack `40{"sid"` (socket not protected), STOP → Failure Protocol.

### Task 5.5 — Remote action round trip (UI → device)
- **Steps:**
  1. Scenario `w06-remote.test.yaml`: `MQTT_OK|reconnects=0|`; card 0 → `RX|display|type=PRODUCT_ADDED|`; `wait-serial: 'RX|command|cmd=beep|'`; `wait-serial: 'RX|display|type=CART_CLEARED|'`.
  2. Start the sim in the background with the harness background-run facility: `./scripts/test-firmware.sh --clear-cart --timeout 240000 --serial-log evidence/w06-serial.log tests/w06-remote.test.yaml`.
  3. Wait until `evidence/w06-serial.log` contains `RX|display|type=PRODUCT_ADDED|` (poll every 2 s, max 90 s).
  4. If `command -v agent-browser` succeeds: use the `ak:agent-browser` skill to open the dashboard with Basic auth read from env at run time (never echoed), click "Thử còi", then "Xóa giỏ", and save `evidence/w06-dashboard.png`. Otherwise, before step 2, ask the user to open and log in to the dashboard; at step 4 print `CLICK NOW: Thử còi, then Xóa giỏ` and poll the serial log.
  5. Wait for the background run to finish.
- **Verify:** the background run printed `TEST_FIRMWARE_OK|scenario=tests/w06-remote.test.yaml`; `test -s evidence/w06-dashboard.png && echo SHOT_OK` prints `SHOT_OK`.

### Task 5.6 — Docs, commit, push
- **Steps:** `docs/dashboard.md` (đăng nhập, các khu vực, nút điều khiển, cách bảo vệ trang + socket); `docs/weekly/week-06.md` (M3: 4 tầng + ảnh + log remote command); README row; `git add -A` → `./scripts/secret-scan.sh` → commits `feat(dashboard): add checkout dashboard with remote actions and simulated receipt`, `test: add dashboard auth tests and remote scenario`, `docs: add dashboard guide and week 6 report` → push `week-06`.
- **Verify:** `git ls-files evidence/w06-dashboard.png evidence/w06-serial.log | wc -l | tr -d ' '` prints `2`; `git ls-remote --heads origin week-06` prints one line.

## Test scenario matrix

| Priority | Scenario | Test |
|---|---|---|
| Critical | page and socket require auth | dashboard-http (a–d) |
| Critical | remote beep + clear reach device | w06-remote + browser |
| High | cart/total/receipt reflect scans | screenshot |
| Medium | alert toast on unknown UID | manual in demo |

## Dependency map

- Needs phase 4. Blocks phases 6 and 7.

## Risks

- Dashboard 2.0 flow JSON is verbose; build in the editor, commit the saved file.
- Wokwi runs this phase: 1.

## Security

- Localhost-only; page and socket authenticated; passwords only in `.env`.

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
