# Feature Comparison: Learn Arduino interactive 3D lessons

## Source

- **URL:** https://learn-arduino-red.vercel.app/ (deployed site, no public repo link; credit x.com/DilumSanjaya)
- **Inspected:** 2026-10-23, entry `assets/index-BodLthS6.js` and `assets/main-DjJVc0Xg.js`
- **License:** none published, so the code and art cannot be copied. Only the idea and interaction pattern can be reused.

## Local project

- **Smart Checkout N18:** ESP32 + MFRC522/R200 + DIP basket + LCD/LED/buzzer → HiveMQ → Node-RED → Neon.
- **Existing web:** `web/` (Next.js analytics app).

## What the source is

- **Stack:** Vite build, no UI framework (vanilla JS), three.js r186 on one WebGL canvas. No GLTF loader appears in the main chunk, so the models are likely built in code.
- **Routing and state:** hash routing (`#blink`), 11 lazy-loaded locale chunks, progress (`0/16`) stored in `localStorage`. There is no backend.
- **Layout:** a 3D scene with labeled hotspots (USB, pins, MCU) and camera controls (pan, rotate, zoom). A right panel has tabs Overview / Pinout / Example / Specifications. Below it is "Try it yourself", a code view with Run and a Serial monitor. A lesson carousel runs along the bottom.
- **"Simulator":** a scripted interpreter. The main chunk contains `digitalWrite`, `pinMode` and `analogRead` handlers, and no `avr8js`. It steps through the sketch, highlights the current line, drives the 3D LED, and prints to the Serial log. It is not a real AVR emulator.

## Head-to-head

| Aspect | Source | Smart Checkout equivalent | Recommendation |
| --- | --- | --- | --- |
| 3D scene | Arduino Uno + breadboard | ESP32, RFID/R200 reader, DIP basket, LCD, LEDs, buzzer, enclosure | Build with three.js. Simple box/extrude models in code are enough. |
| Lessons | 16 Arduino basics | ~6 steps: auth, place basket, PRESS CONFIRM, checkout, keep_alive, offline/LWT | Map each step to one "lesson" card. |
| Try it yourself | Scripted sketch runner | Scripted replay of real MQTT messages (topics, JSON, LCD lines) | Replay recorded `events.jsonl` sequences. No live broker needed. |
| Serial monitor | Fake serial log | Real firmware log lines (`AUTH_PASS`, `BASKET_READY`, `CONFIRM_REJECTED`) | Reuse the actual CRLF log strings from firmware. |
| Hotspots / Pinout tab | Board pins | Pin map from `firmware/src/config.h` and `docs/wiring.md` | Generate from config so it never drifts. |
| i18n | 11 languages | Vietnamese + English | Two locale JSON files. |
| Hosting | Vercel static | Static page; can live in `web/` as a route or as a separate Vite app | Prefer a route in `web/` if it must sit with analytics, else a standalone static app. |

## Effort and risk

- **Feasible:** yes. Nothing needs a server, and all behavior can be scripted from data the repo already has.
- **Rough size:** 3D models + scene ~40%, step player + panels ~35%, polish/i18n ~25%.
- **Main risk:** time spent on 3D art quality. Mitigate with a flat illustrated style like the source and low-poly shapes.
- **Secondary risk:** a "live" mode wired to HiveMQ would leak credentials into a browser bundle. Keep it replay-only, or proxy through Node-RED.

## Recommendation

Build an original "Smart Checkout explorer" with the same pattern (3D device + step cards + scripted runner + log), not a copy of the source's look or code. Decide scope before planning:

1. Purpose: a presentation/demo aid, or a graded deliverable?
2. Location: a route inside `web/`, or a separate static site?
3. Replay-only, or also a live view from the real device?
