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

### Xem thử luồng thanh toán trên máy

Cần Node.js 24+. Chạy `npm ci`, `npx playwright install chromium` (nếu chạy kiểm thử), rồi `npm run preview:checkout`.
Mở <http://127.0.0.1:1880/dashboard/checkout>, bấm **Đặt giỏ 5 món**, kiểm tra tổng **1.995.000 đ**, chọn **Tiếp tục thanh toán** → **QR** hoặc **Thẻ** → nút quét/chạm mô phỏng. Sau khoảng 3 giây sẽ có hóa đơn; chọn **Hoàn tất** hoặc chờ 15 giây để đón lượt tiếp theo.

Trang <http://127.0.0.1:1880/dashboard/operations> có nhóm **Thanh toán mô phỏng** để chọn kết quả thành công/thất bại/hết thời gian cho lần tiếp theo. Thanh demo phía trên cho phép thử thẻ lạ, Confirm và mất kết nối.

Trong lúc chờ hoặc xử lý thanh toán, thiết bị gửi danh sách EPC đang có trong giỏ **mỗi 1 giây**. Thử **Lấy bớt 1 món** trong preview: sau lần kiểm tra kế tiếp, giỏ từ 5 còn 4 món và tổng từ 1.995.000 đ còn 1.746.000 đ; lần thanh toán đang chuẩn bị/chờ bị hủy, khách kiểm tra lại rồi chọn phương thức mới. **Khôi phục 5 món** và **Lấy hết hàng** mô phỏng thay đổi giỏ mà không cần Place Basket lại. Giỏ không đổi vẫn tiếp tục thanh toán bình thường. Kiểm tra định kỳ không kéo dài hạn giỏ 120 giây.

Preview chạy Node-RED và broker MQTT cục bộ với thiết bị giả lập có chữ ký, chỉ nghe tại `127.0.0.1`. Không cần Docker, `.env` hay đăng nhập; dữ liệu tạm mất khi dừng, không gửi Telegram, không ghi Neon, không thu tiền. Có thể đổi cổng bằng biến `PREVIEW_PORT`. Nhấn Ctrl+C để dừng. `npm run test:checkout` chạy bộ kiểm thử thanh toán và trình duyệt của preview.

### Chạy cùng ESP32 / Wokwi

Dùng `.env` cục bộ theo [hướng dẫn cài đặt](docs/setup-guide.md). Không đưa credential vào Git. Compile firmware bằng helper có sẵn:

```bash
bash -lc '. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev'
```

Khởi động một Node-RED instance bằng `./scripts/middleware.sh up`. Mở [trang khách hàng](http://127.0.0.1:1880/dashboard/checkout) hoặc [trang vận hành](http://127.0.0.1:1880/dashboard/operations), đăng nhập Basic Auth bằng tài khoản Dashboard đã cấu hình. Wokwi dùng [firmware/diagram.json](firmware/diagram.json) và [firmware/wokwi.toml](firmware/wokwi.toml).

Đã xác nhận ESP32 trong Wokwi VS Code xác thực qua HiveMQ TLS (`AUTH_OK`), đồng bộ BULK và gửi heartbeat Online tới Node-RED. Kiểm tra này chưa thay thế nghiệm thu mạch UHF thật hoặc đo độ trễ toàn bộ luồng thanh toán qua cloud. Bộ kiểm thử gồm unit, integration, preview Node-RED/MQTT và Chromium; hướng dẫn chạy, kết quả và các giới hạn có trong [tài liệu bàn giao và demo nghiệm thu](docs/huong-dan-demo-va-ban-giao.md). Runner E2E legacy không dùng để điều khiển bulk; bộ assert lịch sử hiện thiếu fixture `sample-serial.log`.

Chạy test bằng `npm ci`, `npx playwright install chromium`, `docker build -t n18-node-red:local middleware/node-red`, rồi `npm test`. Cần Docker đang chạy, trình biên dịch C++ và ArduinoJson trong PlatformIO libdeps sau lần compile firmware. `npm run test:coverage` kiểm tra coverage với ngưỡng 80%. Test system tạo broker, tài khoản Dashboard và context tạm, không đọc `.env` hay gửi Telegram thật.

## Thao tác

1. Chờ máy đọc đồng bộ chế độ BULK.
2. Gạt nấc 1 đến 5 của DIP switch (giỏ hàng) sang ON để bỏ năm chiếc vào giỏ; LCD báo nấc vừa đổi và số món trong giỏ. Nấc 1 và 2 cùng SKU AIRism.
3. Nhấn **Place Basket / IR**. ESP32 lấy tập thẻ cho cycle 1 rồi đọc lại cho cycle 2 sau ít nhất 300 ms. Hai tập phải khớp; sau đó kiểm tra giỏ mỗi 1 giây tới khi thanh toán xong/hủy/hết hạn. Giỏ có 5 chiếc / 4 dòng / **1.995.000 đ**.
4. Chọn **Tiếp tục thanh toán** trên Dashboard hoặc nhấn Confirm để mở chọn phương thức. Chọn QR/thẻ, rồi bấm quét/chạm mô phỏng (hoặc Confirm khi phương thức đã sẵn sàng). Chỉ sau khi xử lý thành công mới tạo đơn, làm rỗng phiên và gửi CHECKOUT_OK/LCD/LED/buzzer; Telegram tùy cấu hình. Hóa đơn giữ 15 giây hoặc đến khi chọn Hoàn tất.
5. Gạt thêm nấc 6 để minh họa EPC lạ: toàn bộ giỏ không được thanh toán. Bỏ thẻ lạ, chọn Làm lại, Place Basket lần nữa.

Các nút chọn giữ trạng thái đến khi nhấn lại hoặc reset ESP32; sau một đơn, lấy hàng được mô phỏng bằng cách bỏ chọn các thẻ. Mất mạng/reconnect yêu cầu đặt lại khay. Đổi BULK/LEGACY hoặc hard reset trên Operations làm tăng epoch và yêu cầu xác nhận chế độ mới.

Cập nhật firmware và Node-RED cùng phiên bản có `inventory_check`. Nếu quá 2,5 giây không nhận được kiểm tra giỏ hợp lệ, lần kiểm tra timer/điều khiển tiếp theo hủy phiên và yêu cầu Place Basket lại, dù heartbeat thiết bị vẫn còn. Firmware cũ chỉ gửi hai cycle ban đầu sẽ không đủ điều kiện thanh toán trên phiên bản này. Đây vẫn là mô phỏng UHF bằng DIP switch; cần kiểm tra riêng khi tích hợp đầu đọc/mạch thật.

## Tài liệu

- [Hướng dẫn chạy cho thành viên mới clone repo](docs/teammate-quickstart.md)
- [Bàn giao thay đổi, cách chạy và 14 kịch bản demo cho giảng viên](docs/huong-dan-demo-va-ban-giao.md)
- [Quyết định và hợp đồng chuẩn](docs/decisions/uniqlo-wokwi-bulk-checkout.md)
- [Kiến trúc](docs/architecture.md) · [MQTT](docs/mqtt-topics.md) · [Node-RED](docs/node-red-flow.md)
- [Nối dây](docs/wiring.md) · [Dashboard](docs/dashboard.md) · [Telegram](docs/extras-telegram.md)
- [Demo](docs/demo-script.md) · [Báo cáo kỹ thuật](docs/report/bao-cao-ky-thuat.md)
- [Plan](plans/261010-0752-uniqlo-wokwi-bulk-checkout/plan.md) · [Các việc bàn giao còn chờ](docs/deliverables-checklist.md)

Persisted `deviceStates` là nguồn chuẩn; mode/session/cart retained là projection. Single-use token chống thao tác Dashboard cũ, CAS chặn commit trên revision cũ, sequence chống replay. Thiết bị xác thực và ký HMAC theo [hợp đồng MQTT](docs/mqtt-topics.md); hai trang dùng chung Basic Auth, không phải RBAC. Flush context bất đồng bộ vẫn có cửa sổ mất/trùng tác động Telegram khi máy chủ crash đột ngột.
