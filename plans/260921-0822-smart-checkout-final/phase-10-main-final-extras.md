---
phase: 10
title: "Main final extras"
status: complete
priority: P2
effort: "2h"
dependencies: [9]
branch: main
---

# Phase 10: Main final extras

<!-- Updated: Red-team 2026-09-21 - Telegram env keys and setup section added here only, token-bearing msg properties deleted, docker-log token check, compose allowlist, persistent orders replace in-memory recentOrders, tagged e2e -->

## Goal

`main` becomes the finished product: fast-forwarded to `week-10`, then extended (outside the weekly workbook scope, as the user allowed) with a Telegram receipt after each checkout and a persistent order history with today's revenue on the dashboard. Weekly branches stay untouched.

## Design

- Telegram receipt: Node-RED `checkout` event → function `formatReceipt(order)` (in `checkout-core.cjs`) → function builds `msg.url = 'https://api.telegram.org/bot' + env.get('TELEGRAM_BOT_TOKEN') + '/sendMessage'`, `msg.payload = {chat_id: env.get('TELEGRAM_CHAT_ID'), text, parse_mode: 'HTML'}` → `http request` (POST, JSON). If either env var is empty, skip and log `RECEIPT_SKIPPED`. Immediately after the `http request` node, a change node deletes `msg.url`, `msg.responseUrl`, `msg.redirectList`, `msg.headers`; only then log `RECEIPT_SENT` (response `ok:true`) or `RECEIPT_FAILED` + dashboard toast. No debug node set to "complete msg object" on the Extras tab.
- Receipt text (Vietnamese): shop name "Smart Checkout N18", order id, time, one line per item (`Coca Cola x2 — 20.000 đ`), total, thank-you line.
- Order history: `global.orders` (last 100, localfilesystem) appended on each checkout; dashboard group "Doanh thu": today's order count and revenue (`ui-text`); the W6 "Hóa đơn mô phỏng" table now reads from `global.orders` instead of the in-memory `global.recentOrders`.
- No firmware change.

## File inventory

| Action | Path |
|---|---|
| Modify | `middleware/node-red/data/lib/checkout-core.cjs` (`formatReceipt`, `appendOrder`, `revenueToday`) |
| Modify | `tests/unit/checkout-core.test.mjs` |
| Modify | `middleware/node-red/data/flows.json` (tab "Extras") |
| Modify | `middleware/docker-compose.yml` (allowlist adds `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) |
| Modify | `.env.example` (`TELEGRAM_BOT_TOKEN=`, `TELEGRAM_CHAT_ID=`) |
| Modify | `docs/setup-guide.md` (section "Telegram (chỉ nhánh main)": BotFather `/newbot`, `/start`, `getUpdates` for chat id) |
| Modify | `README.md` (main = finished product; extras list) |
| Create | `docs/extras-telegram.md` (setup + screenshot) |
| Create | `evidence/main-telegram-receipt.png` (user phone screenshot) |

## Tasks

### Task 10.0 — Fast-forward main
- **Steps:** `git switch main && git pull --ff-only && git merge --ff-only week-10 && git push origin main`; then `git switch -c final/extras`.
- **Verify:** `git rev-parse main` equals `git rev-parse week-10` before creating `final/extras`; `git branch --show-current` prints `final/extras`.

### Task 10.1 — USER ACTION GATE: Telegram bot
- **Steps:** add the keys to `.env.example` and the setup-guide Telegram section; ask the user to follow it and fill `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` in `.env`, then reply "done".
- **Verify:** `grep -Eq '^TELEGRAM_BOT_TOKEN=.{20,}' .env && grep -Eq '^TELEGRAM_CHAT_ID=-?[0-9]+' .env && echo TG_ENV_OK` prints `TG_ENV_OK`.

### Task 10.2 — Helpers (test-first)
- **Steps:** unit tests: `formatReceipt` for the guide order contains `ORD-`, `Coca Cola x1`, `Oreo x1`, `Milk x1`, `30.000 đ` and escapes `<`/`&` in names; `appendOrder` keeps at most 100 newest; `revenueToday(orders, now)` sums only same-day orders in `Asia/Ho_Chi_Minh`. Then implement.
- **Verify:** `npm run test:unit` prints `# fail 0`.

### Task 10.3 — Flows
- **Steps:** add tab "Extras" per Design; restart middleware.
- **Verify:** black-box: publish `test01` guide scenario + `request checkout`; within 10 s `middleware/node-red/data/logs/events.jsonl` contains a line with `"event":"RECEIPT_SENT"` and the same `orderId` (`grep -c RECEIPT_SENT` ≥ 1); `grep -c 'api.telegram.org' middleware/node-red/data/logs/events.jsonl` prints `0`; `(. scripts/load-env.sh && ./scripts/middleware.sh logs | grep -c -F "$TELEGRAM_BOT_TOKEN")` prints `0` (never echo the token). Add this as `tests/middleware/telegram-receipt.test.mjs`, skipped automatically when Telegram env vars are empty.

### Task 10.4 — USER CHECK: receipt on phone
- **Steps:** ask the user to confirm the receipt arrived and save a phone screenshot to `evidence/main-telegram-receipt.png`.
- **Verify:** `test -s evidence/main-telegram-receipt.png` exits 0.

### Task 10.5 — Regression, docs, merge
- **Steps:** `npm run test:unit && npm run test:middleware && npm run test:dashboard && npm run test:e2e-assert`; `./scripts/e2e.sh --tag main --runs 1`; `docs/extras-telegram.md`; README update; `git add -A` → `./scripts/secret-scan.sh` → commits `feat(middleware): send Telegram receipt after checkout`, `feat(dashboard): add persistent order history and daily revenue`, `docs: document main-only extras`; `git switch main && git merge --no-ff final/extras -m "feat: add final extras on top of week 10" && git push origin main final/extras`.
- **Verify:** tests print `# fail 0`; `./scripts/e2e.sh --tag main --runs 1` prints `E2E_OK|tag=main|runs=1`; `git log origin/main --oneline -1` shows the merge commit; `git diff week-10 main --stat -- firmware/` prints nothing (firmware unchanged).

## Test scenario matrix

| Priority | Scenario | Test |
|---|---|---|
| High | receipt sent with correct items and total | unit + black-box + phone screenshot |
| High | missing Telegram config does not break checkout | black-box with vars unset (`RECEIPT_SKIPPED`) |
| Medium | revenue today correct across midnight | unit |

## Dependency map

- Needs phase 9 (`week-10` final). Last phase.

## Risks

- Telegram API unreachable from school Wi-Fi → receipt fails gracefully (`RECEIPT_FAILED`), checkout still succeeds.

## Security

- Bot token only in `.env`; never logged; the HTTP request node's URL is built at runtime.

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
