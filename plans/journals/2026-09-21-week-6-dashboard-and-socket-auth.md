---
title: Week 6 dashboard and socket auth
date: 2026-09-21
summary: "Built the Dashboard 2.0 page with login-protected page and socket, remote actions verified on Wokwi with a human click, pushed week-06."
---

# Week 6 dashboard and socket auth

## What happened
- Added Dashboard 2.0 (1.31.0) to the Node-RED image and a generated "Dashboard" tab: device status, cart table and total, controls (Thanh toán, Xóa giỏ, Ping, Thử còi), alerts with toast, simulated receipt, event history.
- Dashboard 2.0 builds its socket.io server with fixed options (no `allowRequest`), so the engine.io open packet is always returned before any auth hook. The plan's test "(c) never an open packet" could not pass by design; with kongming's counsel the test was moved to the socket.io CONNECT step, where rejection is the real boundary.
- Code review reproduced a live hole: a custom `ioMiddleware` replaces the library's default guard, so a foreign Origin with a browser-cached login connected (`40{"sid"`). Restored the default checks (reject direct websocket, reject cross-origin) before the bcrypt check; added wrong-user, wrong-password and foreign-Origin tests (dashboard auth 7/7).
- Remote-action Wokwi scenario passed with the user clicking the buttons (option B, no browser automation installed).
- LED feedback now flashes at most 1 s while the LCD text holds (user request).

## Decision
- Page protection: `httpNodeAuth` only (Dashboard mounts on `RED.httpNode`); socket: `dashboard.ioMiddleware` with a single-slot verified-password cache.
- A second screenshot uses MQTT-injected `checkout01` events through the real middleware, labelled as simulated in the docs.

## Next steps
- Phase 6 (week-07): business rules and abnormal scenarios, including TC07 IR tag timeout; apply kongming's phase-6 adjustments first.
- Wokwi account 2: about 33 of 50 minutes left.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
