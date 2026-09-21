# Báo cáo tuần 4 — Thiết bị kết nối MQTT (M2)

## Mục tiêu và kết quả

Tuần 4 nối ESP32 mô phỏng với HiveMQ Cloud qua TLS 8883 nhưng vẫn giữ xử lý giỏ
hàng W3 trên thiết bị. Firmware publish RFID/cảm biến/trạng thái, nhận command
và display, rồi tự reconnect theo backoff.

| Yêu cầu workbook W4 | Artifact | Tiêu chí bằng chứng |
|---|---|---|
| Thiết kế topic/payload | `docs/mqtt-topics.md` | topic map, sample JSON, field rule, QoS thực tế |
| Publish telemetry/event | `evidence/w04-mqtt-uplink.log` | dòng `rfid`, `sensor`, `status` live |
| Subscribe command/display | `evidence/w04-serial.log` | `RX|command|...|`, `RX|display|...|` |
| Thiết bị nhận command từ mạng | `scripts/test-connected.sh` | tester publish QoS 1 qua HiveMQ |
| Tự reconnect | `evidence/w04-serial.log` | đúng một `RX|command|cmd=reconnect|` và `MQTT_OK|reconnects=1|` |
| Không hồi quy W3 | `firmware/tests/checkout.test.yaml` | toàn bộ AC01–AC07 vẫn xanh |

## Kiến trúc đã triển khai

- `mqtt_link.cpp`: Wi-Fi → NTP → TLS CA → MQTT; LWT retained; subscribe
  `command`/`display`; backoff 1/2/5 giây.
- `main.cpp`: publish UID, IR active-low và Confirm trước khi gọi logic W3;
  handler command/display không chặn scan trong thời gian giữ display.
- `w04-connected.test.yaml`: chứng minh uplink, downlink và một reconnect thật.
- `test-connected.sh`: capture broker, phát chuỗi ping/display hợp lệ, display
  không hợp lệ, zero-hold và một reconnect theo event Confirm; trap kết thúc
  toàn bộ cây process và wait các child trực tiếp do lần chạy tạo ra.

## Lưu ý QoS

`PubSubClient@2.8` chỉ publish ứng dụng từ ESP32 ở QoS 0. Contract vì vậy dùng
QoS 0 cho `rfid`/`sensor`/online status, QoS 1 cho LWT và requested QoS 1 cho
subscription; downlink từ test/Node-RED phải publish QoS 1. Chi tiết và lý do ở
`docs/mqtt-topics.md`.

## Lệnh kiểm thử

```bash
./scripts/test-connected.sh
./scripts/test-firmware.sh tests/checkout.test.yaml
./scripts/secret-scan.sh
```

Kết quả thực chạy và thời lượng Wokwi được ghi sau test vào
`docs/decisions/connectivity-spike.md`; hai log trong `evidence/` là artifact
để trình bày M2.
