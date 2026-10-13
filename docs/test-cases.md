> **Redesign QA, 2026-10-11:** bộ test mới đã được tạo và chạy theo yêu cầu tiếp theo của người dùng. Xem [báo cáo QA](../plans/261010-0752-uniqlo-wokwi-bulk-checkout/reports/qa-261011-system-tests.md). Nội dung tuần/main bên dưới vẫn là lịch sử; không chứng nhận Wokwi bulk hoặc latency hiện tại.

# Bảng test case – Smart Checkout

TC01–TC07 theo bảng test tuần 3 của hướng dẫn đề tài (mục 12); TC08–TC11 bổ sung cho các rule và tình huống bất thường của tuần 5–7. Cột "Kiểm chứng" ghi rõ test tự động hay thủ công kèm minh chứng.

- Unit test: `npm run test:unit` (`tests/unit/checkout-core.test.mjs`)
- Black-box qua HiveMQ + Node-RED, thiết bị test `test01`: `npm run test:middleware` (`tests/middleware/middleware-mqtt.test.mjs`)
- Wokwi (ESP32 thật trong mô phỏng ↔ HiveMQ ↔ Node-RED): `./scripts/test-firmware.sh … firmware/tests/<scenario>`

| Mã | Tình huống | Input | Xử lý mong đợi | Output mong đợi | Kiểm chứng |
|---|---|---|---|---|---|
| TC01 | Quét sản phẩm hợp lệ | Thẻ Coca Cola (`A1B2C3D4`) | Node-RED tra Product DB, thêm vào giỏ (R1 không kích hoạt) | LCD `Coca Cola / TOTAL 10,000`, LED xanh, beep ngắn; giỏ 10.000 đ | Tự động: unit "known UID…", black-box "known UID…", Wokwi `w05-middleware.test.yaml` |
| TC02 | Quét thêm sản phẩm, cập nhật tổng | Coca Cola + Oreo (+ Milk) | Cộng số lượng và tổng tiền | `TOTAL 22,000`; kịch bản hướng dẫn Coca + Oreo + Milk = 30.000 đ | Tự động: unit "guide scenario…", black-box "guide scenario…", Wokwi `w05-middleware.test.yaml` |
| TC03 | UID không có trong Product DB | Thẻ lạ `C0FFEE99` | R1: không thêm, tổng giữ nguyên, cảnh báo `UNKNOWN_UID` | LCD `UNKNOWN ITEM`, LED đỏ, beep lỗi; toast trên dashboard | Tự động: unit, black-box "unknown UID…", Wokwi `w05-middleware.test.yaml` |
| TC04 | Quét trùng | Cùng UID sau 300 ms và sau 2300 ms (đồng hồ thiết bị) | R2: < 2000 ms bỏ qua + `DUPLICATE_SCAN`; ≥ 2000 ms tính thêm | Lần 2: LCD `DUPLICATE`, tổng không đổi; lần 3: SL 2 | Tự động: unit (3 case), black-box (2 case + reset khi thiết bị reboot) |
| TC05 | Thanh toán khi giỏ rỗng | Nút Confirm, giỏ trống | R3: từ chối, cảnh báo `EMPTY_CART` | LCD `EMPTY CART / SCAN ITEM FIRST`, LED đỏ | Tự động: unit, black-box "Confirm on an empty cart…", Wokwi `w05-middleware.test.yaml` |
| TC06 | Thanh toán thành công | Nút Confirm (hoặc nút Thanh toán trên dashboard) khi giỏ có hàng | R3: tạo mã đơn `ORD-YYYYMMDD-NNNN`, gửi `checkout`, reset giỏ | LCD `CHECKOUT OK / TOTAL …`; hóa đơn mô phỏng trên dashboard; giỏ về 0 | Tự động: unit, black-box "Confirm on a non-empty cart…", Wokwi `w05-middleware.test.yaml` |
| TC07 | IR thấy hàng nhưng không đọc được thẻ | Nút IR (mô phỏng cảm biến IR), không quét thẻ; và trường hợp quét thẻ ngay sau IR | R4: sau 5 s (Node-RED chờ 10 s để trừ độ trễ mạng) không có thẻ → `TAG_TIMEOUT`; quét thẻ kịp, thẻ đã đọc ngay trước IR, thanh toán hoặc xóa giỏ thì hủy | LCD `TAG NOT FOUND / SCAN AGAIN`, cảnh báo `TAG_TIMEOUT`; quét kịp thì không cảnh báo | Tự động: unit `tagReadRecently`, black-box (4 case), Wokwi `w07-tag-timeout.test.yaml` và `w07-tag-cancel.test.yaml` (`--fail-text` TAG_TIMEOUT) |
| TC08 | Thiết bị mất kết nối | Thiết bị rớt mạng, broker gửi LWT `online:false` (live) | R5: cảnh báo `DEVICE_OFFLINE`; LWT retained khi Node-RED khởi động lại thì chỉ ghi nhận, không cảnh báo | Dashboard "Thiết bị: Offline", toast `DEVICE_OFFLINE` | Tự động: unit (bảng 9 trường hợp), black-box "a live offline status…"; kiểm tra tay khi khởi động lại Node-RED: không có cảnh báo cũ |
| TC09 | Middleware không phản hồi | Node-RED tắt, MQTT vẫn chạy, quét thẻ | E1 (trên ESP32): 6 s không có `display` → tự cảnh báo | LCD `NO RESPONSE / CHECK SERVER`, LED đỏ, serial `NO_RESPONSE\|after=rfid\|` | Tự động: Wokwi `w07-no-response.test.yaml` (log `evidence/w07-no-response.log`) |
| TC10 | Giỏ bị bỏ dở | Quét hàng rồi không thao tác gì (thử với `CART_IDLE_TIMEOUT_S=20`) | R6: bộ lập lịch 10 s một lần, giỏ `SCANNING` quá thời gian chờ thì xóa | Cảnh báo `CART_ABANDONED`, LCD `CART CLEARED`, giỏ về 0 | Thủ công có minh chứng: `evidence/w07-cart-abandoned.png` (+ unit `findAbandoned`) |
| TC11 | Điều khiển từ dashboard | Bấm "Thử còi", "Xóa giỏ" trên dashboard khi ESP32 đang chạy | Lệnh `command` / `request` qua MQTT tới thiết bị | ESP32 in `RX\|command\|cmd=beep\|`, `RX\|display\|type=CART_CLEARED\|` | Thủ công có minh chứng: Wokwi `w06-remote.test.yaml` với người bấm nút, `evidence/w06-serial.log`, `evidence/w06-dashboard.png` |

## Ghi chú

- Hai quy tắc dùng hai "đồng hồ" khác nhau: chống quét trùng (R2) so `ms` của thiết bị, vì hai lần quét gần nhau có thể tới Node-RED cách xa nhau do mạng; timeout thẻ (R4) đo bằng giờ của Node-RED vì phải tự "bắn" khi không có tin nào tới, nên cộng thêm 5 s dự phòng độ trễ (trong Wokwi đo được tin quét thẻ tới muộn 5,2 s).
- Wokwi Cloud đôi khi chạy chậm hơn thời gian thực; khi thiết bị đứng yên lâu, broker có thể ngắt kết nối vì keepalive tính theo thời gian mô phỏng. Scenario không yêu cầu thao tác sau khoảng chờ dài (log `w07-tag-cancel.log` có một lần `MQTT_DOWN` nhưng kết quả vẫn hợp lệ); trên phần cứng thật không có hiện tượng này.
