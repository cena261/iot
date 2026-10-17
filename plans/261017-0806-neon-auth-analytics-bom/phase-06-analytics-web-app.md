---
phase: 6
title: "Analytics web app"
status: pending
priority: P2
effort: "14h"
dependencies: [3, 4]
---

# Phase 6: Analytics web app (slide Part 3: data representation, DB query, data analysis)

## Goal

Add a Next.js web app in `web/` that reads the Neon analysis views and presents revenue, products, baskets, device health and auth events. It reuses the visual system of the KLCN frontend. The realtime checkout screen stays in Node-RED Dashboard.

## Context

- **Reference frontend:** `/Users/cena/Documents/IWCM_SPADE_KLCN/frontend`. Read-only: never modify it.
  - **Stack:** Next 16.4.0, React 19.2.8, Tailwind 4 (`@tailwindcss/postcss`), Radix, `lucide-react`, `motion`.
  - **Design system:** `src/components/arc/*`, with `foundation.css` tokens and `bar-chart`, `line-chart`, `donut-chart`, `metric-card`, `badge`, `empty-state` and other components. Arc components import only `react`, `motion/react`, `lucide-react`, `react-dom`, `next/link` and `next/image`.
  - **Theme:** `src/app/globals.css` maps Arc tokens to Tailwind names. Fonts are Inter and Geist from `next/font/google`, with the `vietnamese` subset.
  - **Shell:** `src/components/shell/*` (sidebar, topbar, page-header). It depends on `@/lib/nav`, `@/lib/theme`, `@/lib/sidebar` and auth roles. Copy and simplify it; remove role and command-menu dependencies.
  - **Request interception:** Next 16 uses `src/proxy.ts` (`export function proxy(request)`) instead of middleware.
- **Data source:** the views from Phase 3, Task 3.2:
  - `v_revenue_hourly`, `v_top_products`, `v_basket_stats`, `v_checkout_duration`, `v_device_health`, `v_unknown_epc`, `v_auth_events`;
  - plus the tables `orders` and `order_items` for the order list.
- **Env:** `NEON_DATABASE_URL`, the existing `DASHBOARD_USER` and `DASHBOARD_HASH` (the user decided on 2026-10-17 that the web app shares the Node-RED Dashboard login), and a new `WEB_SESSION_SECRET`. They are loaded from the repo `.env` by `scripts/web.sh` through `scripts/load-env.sh`. **Never** create `web/.env*`.
- **Neon cold start:** the first query can take several seconds. Show the Arc `empty-state` or a loading state instead of failing.
- **Port:** bind to `127.0.0.1:3018`. This is a fixed port; per the process rules, stop the old process instead of picking another port.
- **Language:** the UI copy is Vietnamese.

## Files to Create / Modify

- Create: `web/` (Next.js app: `package.json`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `eslint.config.mjs`, `src/app/**`, `src/components/arc/**` copied, `src/components/shell/**` simplified, `src/lib/db.ts`, `src/lib/queries.ts`, `src/lib/session-token.ts`, `src/proxy.ts`)
- Create: `scripts/web.sh`
- Create: `tests/web/web-smoke.test.mjs`
- Modify: `.gitignore` (`web/.next/`, `web/node_modules/`)
- Modify: `.env.example` (`WEB_SESSION_SECRET`)
- Modify: `package.json` (script `test:web`)

## Tasks

### Task 6.1 — Scaffold `web/` with the KLCN toolchain
- **Steps:**
  1. Create `web/package.json`. Name it `smart-checkout-web`, mark it private, and pin these **exact** versions, taken from the KLCN `package-lock.json` on 2026-10-17. Do not use caret ranges.
     - **dependencies:** `next` 16.4.0, `react` 19.2.8, `react-dom` 19.2.8, `lucide-react` 1.57.0, `motion` 14.2.0, `@radix-ui/react-checkbox` 1.4.1, `@radix-ui/react-dialog` 1.3.1, `@radix-ui/react-dropdown-menu` 2.2.1, `@radix-ui/react-select` 2.4.1, `@radix-ui/react-switch` 1.4.1, `@radix-ui/react-tabs` 1.2.1, `@radix-ui/react-tooltip` 1.4.1, `pg` 8.23.1, `bcryptjs` 3.0.3, `server-only` (`npm view server-only version`).
       All seven Radix packages are imported by `components/arc`; a missing one breaks `next build`.
     - **devDependencies:** `tailwindcss` 4.3.3, `@tailwindcss/postcss` 4.3.3, `typescript` 5.9.3, `eslint` 9.39.5, `eslint-config-next` 16.4.0, `@types/react` 19.3.0, `@types/react-dom` 19.3.0, `@types/node` 20.19.43, `@types/pg` (`npm view @types/pg version`).
     - **scripts:** `dev` = `next dev -H 127.0.0.1 -p 3018`, `start` = `next start -H 127.0.0.1 -p 3018`, `build` = `next build`, `lint` = `eslint --max-warnings=0`, `typecheck` = `next typegen && tsc --noEmit`.
  2. Copy `next.config.ts`, `tsconfig.json`, `postcss.config.mjs` and `eslint.config.mjs` from KLCN, removing project-specific entries (API rewrites, contract paths).
  3. Copy the whole `src/components/arc/` directory unchanged, together with any `@/lib/*` helper the copied files import. Find them with `grep -rhoE 'from "@/lib/[^"]+"' web/src/components/arc | sort -u`.
  4. Create `src/app/globals.css` and `src/app/layout.tsx` modelled on KLCN, with `lang="vi"`.
  5. Run `npm --prefix web install`.
  6. Add `web/.next/` and `web/node_modules/` to `.gitignore`.
- **Verify:** `npm --prefix web run build` exits 0.

### Task 6.2 — Login and session
- **Target files:** `web/src/lib/session-token.ts`, `web/src/proxy.ts`, `web/src/app/login/page.tsx`, `web/src/app/login/actions.ts`
- **Steps:**
  1. **`session-token.ts`** has **no imports at all**: no `server-only`, no `pg`, no `bcryptjs`. KLCN keeps its proxy free of server-only imports (`src/proxy.ts:3-4`); follow the same rule.
     - It uses only the global Web Crypto (`crypto.subtle`), so it runs in the proxy.
     - `createSession(secret, user)` returns the cookie value `base64url(user|expUnix)` + `.` + `base64url(HMAC-SHA256(secret, payload))`. TTL 8 h.
     - `verifySession(secret, value)` returns the user or null. It compares by verifying with `crypto.subtle.verify`, which is constant-time.
  2. **`actions.ts`:** a server action. It checks `formData.user === process.env.DASHBOARD_USER` and `bcryptjs.compare(password, process.env.DASHBOARD_HASH)`. This is the same login as the Node-RED Dashboard. It sets the cookie `n18_session` (`httpOnly`, `sameSite=strict`, `path=/`) and redirects to `/`. On failure it returns the Vietnamese error `Sai tài khoản hoặc mật khẩu`.
  3. **`proxy.ts`:** `export async function proxy(request)`, importing only `next/server` and `./lib/session-token`. Every path except `/login` and `/_next/*` requires a cookie that passes `verifySession(process.env.WEB_SESSION_SECRET, …)`. Otherwise it redirects to `/login`.
  4. **Credentials:** add only `WEB_SESSION_SECRET=<python3 secrets.token_hex(32)>` to `.env`, with a Python one-liner as in Phase 5, Task 5.1, never printing the value. `DASHBOARD_USER` and `DASHBOARD_HASH` already exist; do not change them.
  5. Add `WEB_SESSION_SECRET=` (empty) to `.env.example`, with the comment `# 64 hex; signs the analytics web app session cookie.`
- **Verify:** `npm --prefix web run typecheck` exits 0.

### Task 6.3 — Data access
- **Target files:** `web/src/lib/db.ts`, `web/src/lib/queries.ts`
- **Steps:**
  1. **`db.ts`:** add `import "server-only"`, and a singleton `pg.Pool({connectionString: process.env.NEON_DATABASE_URL, max: 3, connectionTimeoutMillis: 15000})` stored on `globalThis` so it survives dev reloads.
  2. **`queries.ts`:** export one typed async function per view:
     - `revenueHourly(hours = 48)`;
     - `topProducts(limit = 10)`;
     - `basketStats(days = 14)`;
     - `checkoutDuration(limit = 50)`;
     - `deviceHealth(hours = 6)`;
     - `unknownEpc(hours = 48)`;
     - `authEvents(limit = 50)`;
     - `recentOrders(limit = 50)`, which joins `order_items` on `order_uid`.
     Every SQL statement uses `$n` parameters. Convert numeric strings with `Number()`.
- **Verify:** `npm --prefix web run typecheck` exits 0.

### Task 6.4 — Pages
- **Target files:** `web/src/app/(app)/layout.tsx` (shell) and these pages. All are server components with `export const dynamic = "force-dynamic"`.

  | Route | Title | Content |
  |---|---|---|
  | `/` | Tổng quan | Metric cards: doanh thu hôm nay, số đơn hôm nay, số món TB/giỏ, thời gian thanh toán TB (s). Line chart: doanh thu theo giờ (`revenueHourly`) |
  | `/products` | Sản phẩm | Bar chart: số lượng bán theo SKU. Donut: tỷ trọng doanh thu |
  | `/orders` | Đơn hàng | Table: mã đơn, thời gian (Asia/Ho_Chi_Minh), số món, tổng tiền, chi tiết dòng hàng |
  | `/devices` | Thiết bị | Line chart: RSSI theo thời gian (`deviceHealth`). Cards: uptime, lần cuối thấy. Table: sự kiện AUTH_PASS / AUTH_FAIL kèm lý do |
  | `/alerts` | Cảnh báo | Bar chart: EPC lạ theo giờ (`unknownEpc`). Table: sự kiện gần nhất |

- **Steps:**
  1. Build the sidebar with these five links, plus an external link "Điều khiển quầy (Node-RED)" to `http://127.0.0.1:1880/dashboard/operations`. That link is the slide's control GUI; it is not reimplemented here.
  2. Format money as `1.995.000 đ` with `Intl.NumberFormat('vi-VN')`.
  3. When a query throws or returns no rows, render the Arc empty state with the text `Chưa có dữ liệu` (or `Không kết nối được cơ sở dữ liệu`). Never render a stack trace.
- **Verify:** `npm --prefix web run build && npm --prefix web run lint` exits 0.

### Task 6.5 — Run script
- **Target file:** `scripts/web.sh` (bash, executable)
- **Steps:**
  1. Source `scripts/load-env.sh` the same way `middleware.sh` does.
  2. Subcommands:
     - `build`: run `npm --prefix "$REPO_ROOT/web" run build`;
     - `dev` and `start`: if `lsof -ti tcp:3018` returns a PID, print `WEB_PORT_BUSY|pid=<pid>` and exit 1, without choosing another port. Otherwise `exec "$REPO_ROOT/web/node_modules/.bin/next" <dev|start> -H 127.0.0.1 -p 3018 "$REPO_ROOT/web"`. Calling `next` directly with `exec` means the PID you track is the server itself, not an `npm` wrapper;
     - `stop`: `pids=$(lsof -ti tcp:3018)`. If it is non-empty, `kill $pids`, wait up to 10 s, then `kill -9` any survivor. Print `WEB_STOPPED`. Port 3018 is fixed and owned by this project, so stopping by port owner is safe, and it also catches the `next dev` child process.
- **Verify:** `bash -n scripts/web.sh` exits 0.

### Task 6.6 — Smoke test against a seeded local DB
- **Target file:** `tests/web/web-smoke.test.mjs`
- **Steps:**
  1. Start a TimescaleDB container as in Phase 3, Task 3.5. Run `db.sh migrate` and `seed`.
  2. Insert two orders with items, tag reads for their sessions, 3 heartbeats and one `AUTH_PASS` plus one `AUTH_FAIL` event, using parameterised SQL through `pg`. This data exists only in the throwaway test DB.
  3. Run `npm --prefix web run build`.
     - Then spawn `web/node_modules/.bin/next start -H 127.0.0.1 -p 3018 web` directly, not through `npm`, with env `NEON_DATABASE_URL=<local url>`, `DASHBOARD_USER=test`, a `DASHBOARD_HASH` generated in the test with bcryptjs, and a random `WEB_SESSION_SECRET`.
     - The local URL needs a host port. Publish the test DB on `127.0.0.1::5432`, and read the port **once** with `docker port <c> 5432` (this test never restarts the container).
  4. Assert:
     - `GET /` without a cookie redirects to `/login`;
     - after logging in with Playwright (root devDependency), `/` contains `Tổng quan` and the formatted revenue of the two orders;
     - `/devices` contains `AUTH_FAIL`.
  5. Kill the server and remove the container in `finally`.
  6. Add `"test:web": "node --test --test-reporter=tap tests/web/*.test.mjs"` to the root `package.json`. Do not add it to `npm test`, because of the build time. Document it in Phase 7.
- **Verify:** `npm run test:web` exits 0 and prints `# fail 0`.

### Task 6.7 — Live run against Neon and commit
- **Steps:**
  1. Run `scripts/web.sh build`, then `scripts/web.sh start` in the background using the harness background facility. Record the PID.
  2. Ask the user to open `http://127.0.0.1:3018`, log in, and confirm that the demo orders from Phases 4–5 appear.
  3. Run `scripts/web.sh stop`.
  4. Commit:
     - `git add web/package.json web/package-lock.json web/next.config.ts web/tsconfig.json web/postcss.config.mjs web/eslint.config.mjs web/src scripts/web.sh tests/web package.json .gitignore .env.example`;
     - `bash scripts/secret-scan.sh`;
     - `git commit -m "feat(web): add Neon analytics web app with Arc design system"`.
- **Verify:**
  - `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3018/` prints `307` or `302`.
  - After `stop`, `lsof -ti tcp:3018` prints nothing.
  - The secret scan prints `SECRET_SCAN_OK`.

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
