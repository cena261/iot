---
title: Week 8 end-to-end runner and review fixes
date: 2026-09-22
summary: "Built scripts/e2e.sh with MQTT capture, remote clear and log assertions; two consecutive E2E runs and dashboard-driven downlink passed; pushed week-08."
---

# Week 8 end-to-end runner and review fixes

## What happened
- Built the E2E runner (`scripts/e2e.sh`): preflight (own Node-RED instance, MQTT smoke, Wokwi budget, idle-timeout), MQTT capture, event-triggered remote clear, one Wokwi scenario, wait for the real LWT, log assertions, budget log.
- Scenario order changed with user approval: the IR tag-timeout step is last, so no checkout depends on the link after that open-ended wait (week-7 lesson: slow Wokwi Cloud + keepalive counted in simulated time lets HiveMQ drop an idle device). Still one Wokwi sim per E2E run.
- `./scripts/e2e.sh --tag w08 --runs 2` passed; latency A max 1251 ms, B max 366 ms; no reconnects. A calibration run hit a Wokwi 1006 once (retried).
- Dashboard-driven downlink (Thanh toán, Thử còi, Xóa giỏ) verified on a live device with the user clicking; screenshot saved.
- Code review found: latency A can legitimately be ≤ 0 (device and Node-RED publish independently; a real 0 ms sample existed) → clamp A at 0; reconnect count blind to drops in the final wait → read the device's serial counter; helpers without readiness gates; named tags could overwrite tracked evidence; and a pre-existing middleware bug — reboot detection missed boots that report the same uptime, so duplicate timestamps survived (`scanClockRestarted` now also resets when a device comes back online after offline).

## Decision
- Scenario timeout 60 s of simulated time (user choice) instead of 180 s; the "stop below 10 minutes" rule dropped in favour of switching Wokwi accounts.

## Next steps
- Phase 8 (week-09): test report and final documentation; new evidence tags only (the runner refuses to overwrite existing tags).
- Wokwi: WOKWI_MINUTES_LEFT=12 on the current account.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
