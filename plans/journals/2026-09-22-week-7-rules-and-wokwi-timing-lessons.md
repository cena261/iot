---
title: Week 7 rules and Wokwi timing lessons
date: 2026-09-22
summary: "Added tag-timeout, offline and abandoned-cart rules plus the device no-response timeout; two timing bugs surfaced only in real Wokwi runs; pushed week-07."
---

# Week 7 rules and Wokwi timing lessons

## What happened
- Added R4 (IR seen, no tag), R5 (live LWT → DEVICE_OFFLINE, retained ignored), R6 (abandoned-cart scheduler) in Node-RED and E1 (device warns after 6 s without a display) in firmware w07. Helpers written test-first in checkout-core.cjs.
- Wokwi exposed two timing problems that MQTT black-box tests (real time) could not:
  - R4 on the Node-RED clock raised a false TAG_TIMEOUT: the device read the tag 1 s after IR, but the message reached Node-RED 5.2 s after IR (Wokwi Cloud runs slower than real time, plus network latency). User chose widening the Node-RED window to 10 s (5 s rule + 5 s margin) over moving the timer to the ESP32.
  - A long idle wait in the scenario let HiveMQ drop the device: keepalive 15 s counts simulated time while the broker allows 1.5 × 15 s of wall time. Raising keepalive cannot fix it (both sides scale) and would delay offline alerts, so the scenario ends after the wait instead of pressing Confirm; checkout is covered by w05 and black-box tests.
- Code review found two more false-timeout paths on real hardware (tag read before the IR edge; checkout/clear while the timer runs) — fixed with a device-clock check (`tagReadRecently`) and cancel wiring, plus two black-box tests.
- R6 evidence used a 20 s idle timeout and injected MQTT scans; screenshot by the user.

## Decision
- R4 window 10 s on Node-RED time (user decision); R2 stays on device time. Documented both clocks in node-red-flow.md and test-cases.md.
- Keepalive stays 15 s.

## Next steps
- Phase 7 (week-08): end-to-end runs; plan around Wokwi slowdown (latency numbers from Wokwi are not real-time) and keepalive drops on long scenarios.
- Wokwi account 2: about 23 of 50 minutes left; phase 6 used 6 runs.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
