---
title: Ready basket looked like a finished payment
date: 2026-10-21
summary: A missing order traced to UX, not persistence; the ready screen now prompts for Confirm and stays until checkout.
---

# Ready basket looked like a finished payment

## What happened

After the DIP-switch redesign, a demo run produced no row in the web app's `/orders`, while `/devices` still showed today's `AUTH_PASS`.

- Neon and `events.jsonl` showed two Place Basket sessions, each reaching `READY_TO_PAY`, then `SESSION_EXPIRED` exactly 120 s later. No sensor uplink reached the server.
- A Wokwi CLI probe pressed Confirm on the new GPIO17 and got `CONFIRM_REJECTED|reason=no-ready-session|`. That proved the button wiring works.
- The user confirmed they had not pressed Confirm.

## Root cause

`BASKET_READY` used green LED, an "ok" beep and `TOTAL …`, the same signals as `CHECKOUT_OK`. It also held for only 3 s, after which the LCD returned to `PLACE BASKET` even though the basket was still waiting for payment. That invited a second Place Basket instead of Confirm. A Confirm without a ready basket was rejected only on Serial, with nothing on the LCD.

## Fix

- **Middleware:** `inventory-core.cjs` sends `TOTAL <n> / PRESS CONFIRM` with LED off and no beep. A unit test pins this.
- **Firmware:** stores the ready lines and `showReady()` keeps them on the LCD while `readySession` is set. A Confirm with no ready basket shows `PLACE BASKET / FIRST`.
- **Verification:** firmware build, unit (90), integration (28) and system (19) suites pass.
