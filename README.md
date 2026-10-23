# N18 · Smart Checkout theo giỏ hàng

Đề tài 51 · Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú, Diệp Thái Khang.

Chọn nhiều sản phẩm trong Wokwi, nhấn **Place Basket / IR** một lần, kiểm tra giỏ và xác nhận thanh toán mô phỏng. Mỗi EPC là một chiếc áo/quần/tất riêng; hai EPC cùng SKU được gom thành số lượng 2. Giá sản phẩm do Node-RED quyết định.

```text
DIP switch giỏ hàng (6 EPC) → ESP32 / Wokwi → HiveMQ MQTT TLS → Node-RED
                                                  ↓
LCD / LED / buzzer ← MQTT display ← Customer / Operations Dashboard
```

Wokwi mô phỏng đầu ra kiểm kê UHF/RAIN, không mô phỏng RF hay anti-collision. MFRC522 chỉ hoạt động trong chế độ LEGACY để quét từng thẻ. Nhánh triển khai: `redesign/uniqlo-dayo`; `main` và các nhánh `week-03`–`week-10` giữ lịch sử.

## Chạy và compile

Dùng `.env` cục bộ theo [hướng dẫn cài đặt](docs/setup-guide.md). Không đưa credential vào Git. Compile firmware bằng helper có sẵn:

```bash
bash -lc '. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev'
```

Khởi động một Node-RED instance bằng `./scripts/middleware.sh up`. Mở [trang khách hàng](http://127.0.0.1:1880/dashboard/checkout) hoặc [trang vận hành](http://127.0.0.1:1880/dashboard/operations), đăng nhập Basic Auth bằng tài khoản Dashboard đã cấu hình. Wokwi dùng [firmware/diagram.json](firmware/diagram.json) và [firmware/wokwi.toml](firmware/wokwi.toml).

Sau khi triển khai, người dùng đã yêu cầu tạo và chạy test. Bộ mới gồm unit, integration, MQTT/Node-RED và Chromium thật trong Docker riêng; xem [báo cáo QA](plans/261010-0752-uniqlo-wokwi-bulk-checkout/reports/qa-261011-system-tests.md). Chưa chạy Wokwi CLI hoặc đo độ trễ firmware qua HiveMQ. Không chạy runner E2E cũ để điều khiển bulk: `/request` trên broker đã bị loại bỏ, UID legacy cần correlation mới.

Chạy test bằng `npm ci`, `npx playwright install chromium`, `docker build -t n18-node-red:local middleware/node-red`, rồi `npm test`. Cần Docker đang chạy, trình biên dịch C++ và ArduinoJson trong PlatformIO libdeps sau lần compile firmware. `npm run test:coverage` kiểm tra coverage với ngưỡng 80%. Test system tạo broker, tài khoản Dashboard và context tạm, không đọc `.env` hay gửi Telegram thật.

## Thao tác

1. Chờ máy đọc đồng bộ chế độ BULK.
2. Gạt nấc 1 đến 5 của DIP switch (giỏ hàng) sang ON để bỏ năm chiếc vào giỏ; LCD báo nấc vừa đổi và số món trong giỏ. Nấc 1 và 2 cùng SKU AIRism.
3. Nhấn **Place Basket / IR**. ESP32 chụp tập thẻ một lần, gửi cycle 1 rồi cycle 2 sau ít nhất 300 ms. Giỏ có 5 chiếc / 4 dòng / **1.995.000 đ**.
4. Xác nhận trên Dashboard hoặc nút Confirm. Một đơn thành công làm rỗng phiên, hiển thị hóa đơn mô phỏng và gửi LCD/LED/buzzer; Telegram tùy cấu hình.
5. Gạt thêm nấc 6 để minh họa EPC lạ: toàn bộ giỏ không được thanh toán. Bỏ thẻ lạ, chọn Làm lại, Place Basket lần nữa.

Các nút chọn giữ trạng thái đến khi nhấn lại hoặc reset ESP32; sau một đơn, lấy hàng được mô phỏng bằng cách bỏ chọn các thẻ. Mất mạng/reconnect yêu cầu đặt lại khay. Đổi BULK/LEGACY hoặc hard reset trên Operations làm tăng epoch và yêu cầu xác nhận chế độ mới.

## Tài liệu

- [Hướng dẫn chạy cho thành viên mới clone repo](docs/teammate-quickstart.md)
- [Quyết định và hợp đồng chuẩn](docs/decisions/uniqlo-wokwi-bulk-checkout.md)
- [Kiến trúc](docs/architecture.md) · [MQTT](docs/mqtt-topics.md) · [Node-RED](docs/node-red-flow.md)
- [Nối dây](docs/wiring.md) · [Dashboard](docs/dashboard.md) · [Telegram](docs/extras-telegram.md)
- [Demo](docs/demo-script.md) · [Báo cáo kỹ thuật](docs/report/bao-cao-ky-thuat.md)
- [Plan](plans/261010-0752-uniqlo-wokwi-bulk-checkout/plan.md) · [Các việc bàn giao còn chờ](docs/deliverables-checklist.md)

Persisted `deviceStates` là nguồn chuẩn; mode/session/cart retained là projection. Single-use token chống thao tác Dashboard cũ, CAS chặn commit trên revision cũ, sequence chống replay. Broker chia sẻ chưa xác thực chữ ký thiết bị; hai trang dùng chung Basic Auth, không phải RBAC. Flush context bất đồng bộ vẫn có cửa sổ mất/trùng tác động Telegram khi máy chủ crash đột ngột.
