---
title: Scout — baseline code and course requirements for Smart Checkout final
date: 2026-09-21
---

# Scout: baseline and requirements

## Authoritative requirements (workbook `Danh_sach_58_de_tai_IoT_Ke_hoach_10_tuan_60h.xlsx`)

- Group N18, topic 51 "Quầy thanh toán RFID – Smart Checkout", 3 students, difficulty 4.
- Topic row: Sensing RFID RC522 + IR; outputs LCD/OLED, buzzer, LED; ESP32 + Wi-Fi + MQTT; Middleware + Product DB / Node-RED; Application Web/Dashboard/Blynk/HA/Telegram; logic RFID → SKU → Cart → Total → Confirm → Checkout Event; demo: scan several SKUs → correct cart → correct total → confirm → checkout event.
- Pass: working simulation + all 4 layers + ≥1 uplink and ≥1 downlink. Retail topics must simulate the physical event; pure web/POS is not accepted.
- Rubric: Simulation & Embedded 20, 4-layer 25, Automation 20 (manual-only caps at 50%), Application/remote 15, Demo stability 10, Report & deliverables 10, hardware bonus +5.
- Weekly plan: W4 MQTT topic map + payloads + pub/sub logs + reconnect (M2); W5 middleware flow export, ≥1 rule, event history, command down (must process, not forward); W6 dashboard + remote command/alert + basic status (M3); W7 ≥2 rules + 1 abnormal scenario + test evidence; W8 E2E both directions (M4); W9 test report + final docs + video draft, no new scope; W10 regression, live demo, slides, report, individual Q&A.
- Deliverables checklist (12 items): ESP32 source, 4-layer diagram, wiring, Node-RED flow JSON, MQTT topics, application evidence, simulation link/video, demo video (normal + fault), technical report, slides/poster, optional hardware + evidence.

## Existing code (`/Users/cena/Documents/IoT`, W3, verified green on 2026-09-20)

- `platformio.ini`: espressif32@7.0.1, MFRC522@1.4.12, LiquidCrystal_I2C@1.1.4.
- `diagram.json`: ESP32 DevKit v1, MFRC522 (SS 5, RST 16/RX2, SCK 18, MISO 19, MOSI 23), LCD1602 I2C 0x27 (SDA 21, SCL 22), LED green 25, red 26, buzzer 27 (LEDC ch0), Confirm button 32 (pull-up).
- `src/main.cpp` (~330 lines): local catalog (5 SKUs), cart (5 rows), duplicate filter 2000 ms (8 stamps), debounce 50 ms, checkout view 1500 ms, serial contract (`READY`, `ITEM_ADDED|…`, `DUPLICATE_IGNORED|…`, `UNKNOWN_UID|…`, `CHECKOUT_CONFIRMED|…`, `CART_RESET|…`, `EMPTY_CART|…`). Wokwi quirk: NFC preset truncated to `04112233`, canonicalized in firmware.
- `tests/checkout.test.yaml`: Wokwi scenario AC01–AC07 using `set-control` on `rfid1` (`card`, `tagPresent`) and `confirmButton` (`pressed`), `wait-serial`, `expect-pin`, `take-screenshot`.
- `scripts/wokwi.sh`: pins CLI 0.27.1 at `/Users/cena/bin/wokwi-cli` (symlink to `~/.wokwi/bin/wokwi-cli`), reads token from Keychain service `WOKWI_CLI_TOKEN`.
- `scripts/verify.sh` (197 lines) + `scripts/security-scan.sh` (156 lines): lock-protected evidence publisher and secret scanner; heavier than the final repo needs.

## Target repo (`/Users/cena/Documents/IoT_final`)

- Git initialised, one commit `init commit` on `main`, remote `origin` = `https://github.com/cena261/iot.git`; tracked files: xlsx, guide md, `.DS_Store` (should be untracked via `.gitignore`).
- No `.gitignore`, no code yet.

## Machine

- macOS, Homebrew 7.0.4, Docker 29.7.2 daemon running, Node v24.21.0, `gh` logged in as `cena261`.
- Not installed: mosquitto clients, Node-RED (will run in Docker).
