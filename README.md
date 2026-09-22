# Smart Checkout – Đề tài 51 (Nhóm N18)

Mô hình quầy thanh toán RFID theo kiến trúc IoT bốn tầng:

```text
RFID / IR / nút Confirm → ESP32 (Wokwi) → MQTT (HiveMQ Cloud, TLS 8883)
  → Node-RED (Product DB, giỏ hàng, rule, log) → Dashboard 2.0
  → MQTT → ESP32 → LCD / LED / buzzer
```

Thành viên: Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú, Diệp Thái Khang.

## Mô hình nhánh

Mỗi tuần trong kế hoạch 10 tuần của workbook có một nhánh chứa đúng deliverable của tuần đó, để trình bày báo cáo tiến độ theo từng nhánh:

| Nhánh | Nội dung |
|---|---|
| `week-03` | Nền tảng repo, firmware mô phỏng cục bộ W2–W3, tài liệu W1–W3 |
| `week-04` | ESP32 → HiveMQ TLS MQTT, topic map, uplink/downlink và reconnect (M2) |
| `week-05` | Node-RED middleware (Product DB, giỏ hàng, rule, log), firmware thin edge |
| `week-06` | Dashboard 2.0 (giỏ hàng, cảnh báo, hóa đơn mô phỏng, điều khiển từ xa), đủ 4 tầng (M3) |
| `week-07` | Rule tự động và tình huống bất thường: tag timeout, thiết bị offline, giỏ bỏ dở, thiết bị báo không phản hồi; bảng TC01–TC11 |
| `week-08` | End-to-end hai chiều (M4): `scripts/e2e.sh` chạy kịch bản chuẩn 30.000 đ + lỗi + xóa giỏ từ xa, đo độ trễ |
| `week-09` | Kiểm thử hệ thống và tài liệu cuối kỳ: báo cáo test, kiến trúc, wiring, MQTT topics chốt, source có chú thích, kịch bản video |
| `week-10` | Tạo từ nhánh tuần trước và bổ sung deliverable của tuần |
| `main` | Sản phẩm hoàn chỉnh: nhận toàn bộ `week-10`, rồi thêm hóa đơn Telegram và lịch sử đơn hàng bền vững kèm doanh thu trong ngày (xem [`docs/extras-telegram.md`](docs/extras-telegram.md)) |

## Cấu trúc thư mục

```text
firmware/          PlatformIO + Wokwi: platformio.ini, wokwi.toml, diagram.json, src/, tests/
middleware/        Node-RED 4.1 (Docker): flows, settings, Product DB, lib/checkout-core.cjs
tests/             unit test logic giỏ hàng và black-box test MQTT (node:test)
scripts/           wokwi.sh, test-firmware.sh, test-connected.sh, middleware.sh, load-env.sh, secret-scan.sh, install-hooks.sh
docs/              phạm vi, kiến trúc, wiring, MQTT, flow, dashboard, test case,
                   báo cáo test, kịch bản demo, báo cáo tuần và docs/report/
evidence/          ảnh, log minh chứng (luôn được commit)
plans/             kế hoạch triển khai và báo cáo nghiên cứu
.env.example       mẫu biến môi trường (không bao giờ commit .env)
```

## Bắt đầu nhanh

Yêu cầu: macOS, Python 3.9+, Node.js 22+, Docker Desktop, Wokwi CLI `0.27.1` tại `/Users/cena/bin/wokwi-cli` (hoặc đặt `WOKWI_CLI_BIN`), token Wokwi trong Keychain service `WOKWI_CLI_TOKEN` hoặc biến môi trường cùng tên.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install platformio==6.2.0
npm install
./scripts/install-hooks.sh
./scripts/middleware.sh up && ./scripts/e2e.sh --runs 1
```

`scripts/e2e.sh` chạy toàn bộ luồng hai chiều trên Wokwi, kiểm tra log MQTT + serial và in `E2E_OK|tag=…|runs=…` cùng độ trễ `LATENCY_A`/`LATENCY_B`. Mỗi lần chạy tốn khoảng 1,5–2 phút CI Wokwi (runner trừ số phút làm tròn lên) (xem `WOKWI_MINUTES_LEFT` trong `docs/decisions/connectivity-spike.md`).

Kiểm thử không tốn phút Wokwi: `npm run test:e2e-assert` (script kiểm tra log E2E), `npm run test:unit` (logic thuần), `npm run test:middleware` (black-box qua HiveMQ) và `npm run test:dashboard` (đăng nhập dashboard); hai lệnh sau cần Node-RED đang chạy.

Dashboard: <http://127.0.0.1:1880/dashboard> (tài khoản `DASHBOARD_USER` / `DASHBOARD_PASS` trong `.env`).

Từ tuần 4, firmware kết nối HiveMQ nên **mọi lần build đều cần `.env`** đã điền theo `docs/setup-guide.md` (thiếu credential thì build báo lỗi `static_assert`).

`test-firmware.sh` build firmware, lint mạch Wokwi, chạy scenario và in `TEST_FIRMWARE_OK|scenario=<scenario>` khi đạt. Cú pháp đầy đủ:

```text
scripts/test-firmware.sh [--timeout MS] [--fail-text TEXT] [--serial-log FILE] [--clear-cart] <scenario>
```

Tuần 4 cần `.env` theo `docs/setup-guide.md`; chạy scenario kết nối kèm capture
MQTT và downlink bằng:

```bash
./scripts/test-connected.sh
```

## Bảo mật

- `.env` chỉ nằm trên máy, được `scripts/load-env.sh` phân tích từng dòng (không `source`), không bao giờ in giá trị.
- `scripts/secret-scan.sh` chạy trong pre-commit hook: chặn file `.env`, giá trị bí mật trong `.env` và token Wokwi trong Keychain (kể cả bên trong `.docx`/`.pptx`), cùng mọi chuỗi có dạng token Wokwi `wok_…` trong file được track.

## Tài liệu

- [Phạm vi dự án (W1)](docs/project-scope.md)
- [Báo cáo tuần 2–3](docs/weekly/week-03.md)
- [MQTT topic map](docs/mqtt-topics.md)
- [Báo cáo tuần 4](docs/weekly/week-04.md)
- [Node-RED flow và các rule](docs/node-red-flow.md)
- [Báo cáo tuần 5](docs/weekly/week-05.md)
- [Dashboard](docs/dashboard.md)
- [Báo cáo tuần 6](docs/weekly/week-06.md)
- [Bảng test case TC01–TC11](docs/test-cases.md)
- [Báo cáo tuần 7](docs/weekly/week-07.md)
- [Kết quả end-to-end](docs/e2e-results.md)
- [Báo cáo tuần 8](docs/weekly/week-08.md)
- [Kiến trúc hệ thống](docs/architecture.md)
- [Sơ đồ nối dây](docs/wiring.md)
- [Báo cáo kiểm thử](docs/test-report.md)
- [Kịch bản video demo](docs/demo-script.md)
- [Báo cáo kỹ thuật (bản nháp)](docs/report/bao-cao-ky-thuat.md)
- [Báo cáo tuần 9](docs/weekly/week-09.md)
- [Phần mở rộng trên nhánh main](docs/extras-telegram.md)
- [Hướng dẫn cài đặt](docs/setup-guide.md)
- [Đánh giá công cụ](docs/tools-evaluation.md)
- [Hướng dẫn đề tài 51](Huong_dan_de_tai_51_Smart_Checkout.md)
- [Kế hoạch triển khai](plans/260921-0822-smart-checkout-final/plan.md)
