# Smart Checkout – Đề tài 51 (Nhóm N18)

Mô hình quầy thanh toán RFID theo kiến trúc IoT bốn tầng:

```text
RFID / IR / nút Confirm → ESP32 (Wokwi) → MQTT (HiveMQ Cloud, TLS 8883)
  → Node-RED (Product DB, giỏ hàng, rule R1–R9, log; Neon PostgreSQL) → Dashboard 2.0, hóa đơn Telegram
  → MQTT → ESP32 → LCD / LED / buzzer
```

Khách quét thẻ sản phẩm, có thể quét thẻ voucher để được giảm giá, rồi nhấn Confirm để thanh toán. Nhân viên xóa giỏ bằng thẻ quản lý, bằng cách giữ Confirm 1,5 s hoặc từ dashboard, và bớt từng món bằng nút "-1" trên dashboard.

Thành viên: Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú, Diệp Thái Khang.

Sản phẩm hoàn chỉnh nằm trên nhánh `main`; các nhánh `week-*` trên remote chỉ lưu lại tiến độ theo tuần trong học kỳ.

## Cấu trúc thư mục

| Thư mục | Nội dung |
|---|---|
| `firmware/` | PlatformIO + Wokwi: mạch `diagram.json`, mã nguồn `src/`, scenario `tests/` |
| `middleware/` | Node-RED 4.1 trong Docker: flow, settings, Product DB dự phòng `products.json`, logic thuần `lib/` |
| `db/` | Schema Neon PostgreSQL và script `npm run db:setup` |
| `tests/` | Unit, DB, black-box MQTT, dashboard và kiểm tra log E2E (`node:test`) |
| `scripts/` | Chạy middleware, Wokwi, E2E, nạp `.env` an toàn, quét bí mật |
| `docs/` | Tài liệu kỹ thuật (danh sách bên dưới) |
| `evidence/` | Ảnh và log minh chứng (luôn được commit; `evidence/tmp/` thì không) |

## Bắt đầu nhanh

Yêu cầu: macOS, Python 3.9+, Node.js 22+, Docker Desktop, Wokwi CLI `0.27.1` tại `/Users/cena/bin/wokwi-cli` (hoặc đặt `WOKWI_CLI_BIN`), token Wokwi trong Keychain service `WOKWI_CLI_TOKEN` hoặc biến môi trường cùng tên. Cài đặt từng bước: [`docs/setup-guide.md`](docs/setup-guide.md).

```bash
python3 -m venv .venv
.venv/bin/python -m pip install platformio==6.2.0
npm install
./scripts/install-hooks.sh
npm run db:setup            # chỉ khi dùng Neon (NEON_DATABASE_URL trong .env)
./scripts/middleware.sh up && ./scripts/e2e.sh --runs 1
```

Firmware kết nối HiveMQ nên **mọi lần build đều cần `.env`** đã điền theo hướng dẫn cài đặt (thiếu credential thì build báo lỗi `static_assert`).

`scripts/e2e.sh` chạy toàn bộ luồng hai chiều trên Wokwi (`firmware/tests/e2e.test.yaml`), kiểm tra log MQTT + serial và in `E2E_OK|tag=…|runs=…` cùng độ trễ `LATENCY_A`/`LATENCY_B`. Mỗi lần chạy mất khoảng 80 giây, trong khi Wokwi CI chỉ có khoảng 50 phút mỗi tháng.

Kiểm thử không tốn phút Wokwi: `npm test` chạy unit, kiểm tra log E2E, DB (cần `NEON_DATABASE_URL`), black-box middleware và đăng nhập dashboard (hai bộ sau cần Node-RED đang chạy). Từng bộ và cách chạy riêng: [`docs/test-report.md`](docs/test-report.md).

Dashboard: <http://127.0.0.1:1880/dashboard> (tài khoản `DASHBOARD_USER` / `DASHBOARD_PASS` trong `.env`).

`scripts/test-firmware.sh` build firmware, lint mạch Wokwi, chạy một scenario và in `TEST_FIRMWARE_OK|scenario=<scenario>` khi đạt:

```text
scripts/test-firmware.sh [--timeout MS] [--fail-text TEXT] [--serial-log FILE] [--clear-cart] <scenario>
```

## Bảo mật

- `.env` chỉ nằm trên máy, được `scripts/load-env.sh` phân tích từng dòng (không `source`), không bao giờ in giá trị.
- `scripts/secret-scan.sh` chạy trong pre-commit hook: chặn file `.env`, giá trị của các khóa bí mật trong `.env` (danh sách khóa ở hàm `is_scanned_key`) và token Wokwi trong Keychain (kể cả bên trong `.docx`/`.pptx`), cùng mọi chuỗi có dạng token Wokwi `wok_…` trong file được track. Danh sách này có cả `NEON_DATABASE_URL`, vì connection string chứa mật khẩu database.

## Tài liệu

- [Kiến trúc hệ thống](docs/architecture.md)
- [Sơ đồ nối dây](docs/wiring.md)
- [MQTT topic map](docs/mqtt-topics.md)
- [Node-RED flow, rule R1–R9, Neon và hóa đơn Telegram](docs/node-red-flow.md)
- [Dashboard](docs/dashboard.md)
- [Bảng test case](docs/test-cases.md)
- [Báo cáo kiểm thử](docs/test-report.md)
- [Hướng dẫn cài đặt](docs/setup-guide.md)
- [Báo cáo kỹ thuật](docs/report/bao-cao-ky-thuat.md)
- [Hướng dẫn đề tài 51](Huong_dan_de_tai_51_Smart_Checkout.md)
