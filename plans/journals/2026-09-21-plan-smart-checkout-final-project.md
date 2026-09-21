---
title: Plan Smart Checkout final project
date: 2026-09-21
summary: Planned the full four-layer Smart Checkout as weekly branches week-03..week-10 plus main extras; red-team fixed 15 issues before execution.
---

# Plan Smart Checkout final project

## What happened
Created `plans/260921-0822-smart-checkout-final` (10 phases). Branch chain `week-03 → … → week-10`, then `main` fast-forward and `final/extras` (Telegram receipt, persistent orders, revenue). Every phase is handover-ready: per-task Verify with mechanical pass conditions and a Failure Protocol that escalates to kongming.

## Research outcomes
- Wokwi public gateway (free) is enough for a TLS MQTT connection to HiveMQ Cloud Serverless on 8883 with ISRG Root X1. The private gateway is paid and is not used.
- Node-RED `4.1.15-22` in Docker plus `@flowfuse/node-red-dashboard@1.31.0`. Blynk, Adafruit IO and Home Assistant are skipped because they would duplicate Node-RED's role. Mosquitto is used only for its client tools.

## Red-team (4 reviewers + kongming)
Found 15 consolidated issues, all applied. The 4 critical ones:
- `*.log` in `.gitignore` hid the evidence logs.
- An ignored `flows_cred.json` broke broker login on a fresh clone.
- The duplicate-scan window was measured on the Node-RED clock. It now uses device `ms`.
- The middleware status topic collided with `smartcheckout/+/status`. It moved to `smartcheckout/sys/…`.

Also fixed:
- Secret scan now runs before commit and is installed as a pre-commit hook.
- Only one Node-RED instance may run; the startup script checks this.
- Tests no longer accept stale retained messages as fresh results.
- `checkout-core.cjs` naming, so the logic module loads correctly.
- HiveMQ credentials are scoped to their own topics.
- Dashboard socket.io requires the same login as the page.
- The Wokwi CI minute budget is tracked.

## Decisions (user)
- HiveMQ Cloud as the broker.
- One branch per workbook week.
- W1–W2 deliverables folded into `week-03`.
- Only one machine runs Node-RED.
- The executor pushes each branch together with `plans/`.

## Next steps
Run `/ak:cook plans/260921-0822-smart-checkout-final/plan.md --advice`. Phase 2 needs the user to create a HiveMQ account and credentials and to report the Wokwi CI quota.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
