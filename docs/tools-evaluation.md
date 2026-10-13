# Đánh giá công cụ cho bulk redesign

| Công cụ | Vai trò và giới hạn |
|---|---|
| Wokwi | ESP32/circuit/interaction mô phỏng; selectors emulates UHF inventory output, không RF/anti-collision |
| MFRC522 | LEGACY một UID mỗi lần, không reader UHF bulk |
| PlatformIO | Build firmware C++/Arduino, dependency versions có sẵn trong platformio.ini |
| ArduinoJson/PubSubClient | Bounded JSON, MQTT buffer1024, TLS transport/identity correlation |
| HiveMQ Cloud | MQTT TLS uplink/downlink; broker chung chưa ký device uplink |
| Node-RED4.1 | Canonical deviceStates, CAS, automation, catalog/reconcile/receipt |
| Dashboard2.0 | Customer/Operations Vue templates, chung Basic Auth HTTP/socket, không RBAC |
| Docker | Node-RED runtime image pinned, credentials/env local |
| Telegram | External receipt tùy chọn; async persistence crash window không exactly-once |

Lựa chọn tái sử dụng stack hiện có để tránh backend/frontend mới. Catalog bulk tách UID legacy. Khóa versions theo repository, không nâng dependency trong đợt này.

Phiên ngày 2026-10-11 chỉ compile/cú pháp; Wokwi live, responsive/auth validation và latency còn chờ người dùng. Không tạo/chạy test scripts. Xem [contract](decisions/uniqlo-wokwi-bulk-checkout.md).
