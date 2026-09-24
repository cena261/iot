# Hướng dẫn demo tuần 4

## Chuẩn bị trước giờ báo cáo

1. **Mở VS Code** tại thư mục `firmware/`, chạy lệnh `Wokwi: Start Simulator`, rồi mở tab Serial Monitor. Chưa bấm chạy vội.
2. **Mở 2 terminal** ở thư mục gốc dự án và dán đoạn này vào **cả hai**:
   ```bash
   . scripts/load-env.sh
   sub() { mosquitto_sub -h "$HIVEMQ_HOST" -p 8883 --cafile certs/isrgrootx1.pem -u "$HIVEMQ_TESTER_USER" -P "$HIVEMQ_TESTER_PASS" -v -t 'smartcheckout/checkout01/#'; }
   pub() { mosquitto_pub -h "$HIVEMQ_HOST" -p 8883 --cafile certs/isrgrootx1.pem -u "$HIVEMQ_TESTER_USER" -P "$HIVEMQ_TESTER_PASS" -q 1 -t "smartcheckout/checkout01/$1" -m "$2"; }
   clear
   ```
   - Terminal A gõ `sub` rồi để đó, cửa sổ này sẽ hiện mọi tin đi qua broker.
   - Terminal B dùng để gửi lệnh.
3. **Xếp màn hình:** Wokwi bên trái, hai terminal xếp chồng bên phải.
4. **Kiểm tra an toàn:** không mở `.env` hay trang HiveMQ Console trên màn hình chiếu; nếu mạng trường chặn thì bật 4G điện thoại.

## Kịch bản demo (~3 phút)

| # | Bạn làm | Người xem thấy | Câu nói |
|---|---|---|---|
| 1 | Bấm ▶ chạy mô phỏng | Serial: `WIFI_OK` → `NTP_OK` → `MQTT_OK`. Terminal A: `status {"online":true,"fw":"w04",…}` | "ESP32 kết nối Wi-Fi, đồng bộ giờ, rồi kết nối broker HiveMQ qua TLS cổng 8883. Vừa kết nối xong, nó báo mình đang online." |
| 2 | Quét thẻ RFID (thẻ mặc định `A1:B2:C3:D4`) | LCD hiện sản phẩm. Terminal A: `…/rfid {"uid":"A1B2C3D4",…}` | "Đây là **uplink**: thiết bị gửi UID thẻ lên topic `rfid`." |
| 3 | Bấm giữ nút IR rồi thả, sau đó bấm Confirm | Terminal A: `sensor ir 1`, `ir 0`, `button confirm` | "Cảm biến và nút nhấn cũng gửi sự kiện lên topic `sensor`." |
| 4 | Terminal B: `pub display '{"type":"INFO","line1":"HELLO N18","line2":"DOWNLINK OK","led":"green","beep":"ok","holdMs":3000}'` | LCD hiện `HELLO N18 / DOWNLINK OK`, LED xanh sáng, còi bíp | "Đây là **downlink**: một bên ngoài gửi lệnh qua broker, thiết bị nhận và điều khiển LCD, LED, còi." |
| 5 | `pub command '{"cmd":"ping"}'` | Serial: `RX\|command\|cmd=ping\|`. Terminal A có thêm một tin `status` | "Thiết bị nhận lệnh từ mạng và trả lời lại." |
| 6 | `pub command '{"cmd":"reconnect"}'` | Serial: `MQTT_DOWN` rồi `MQTT_OK\|reconnects=1\|` | "Chủ động ngắt kết nối: thiết bị tự kết nối lại, chờ 1 → 2 → 5 giây giữa các lần thử." |
| 7 | Bấm ⏹ dừng mô phỏng, chờ khoảng 20 giây | Terminal A: `status {"online":false}` | "Thiết bị đã tắt, nhưng **broker tự báo offline thay nó** nhờ cơ chế Last Will. Hệ thống luôn biết thiết bị còn sống hay không." |

Lưu ý: bước 6 phải cách lúc `MQTT_OK` ít nhất 3 giây. Firmware cố ý bỏ qua lệnh reconnect đến quá sớm, để một lệnh cũ còn lưu trên broker không khiến thiết bị kết nối lại liên tục.

## Lời thuyết trình (khoảng 1 phút, nói trước khi demo)

> "Tuần 4 nhóm làm **Tầng 2 – Network**, mục tiêu là mốc **M2 – Connected Device**: chứng minh thiết bị gửi và nhận dữ liệu qua MQTT.
>
> Nhóm dùng ESP32 mô phỏng trên Wokwi, kết nối tới HiveMQ Cloud qua **MQTT có mã hóa TLS**. Topic đặt theo dạng `smartcheckout/{mã quầy}/{loại tin}`:
> – **Uplink** gồm `rfid` (thẻ vừa quét), `sensor` (IR, nút Confirm), `status` (online/offline).
> – **Downlink** gồm `display` (nội dung cho LCD, LED, còi) và `command` (lệnh như ping, reconnect).
>
> Thiết bị tự kết nối lại khi mất mạng, và broker tự báo offline khi thiết bị chết đột ngột.
>
> Tuần này giỏ hàng vẫn tính trên ESP32; từ tuần 5 phần này sẽ chuyển lên Node-RED."

Khi kết thúc demo, nói thêm một câu: *"Bốn deliverable của tuần gồm topic map, payload mẫu, log publish/subscribe và thiết bị nhận lệnh từ mạng. Tất cả nằm trong nhánh `week-04`, kèm log chạy thật trong thư mục `evidence/`."*

## Nếu demo trực tiếp gặp sự cố

- **Wokwi hoặc mạng hỏng:** mở `evidence/w04-mqtt-uplink.log` (tin publish) và `evidence/w04-serial.log` (thiết bị nhận lệnh). Đây là log của lần chạy thật trước đó.
- **Wokwi báo lỗi `1006`:** chạy lại một lần.

## Sau buổi báo cáo

```bash
git switch main
./scripts/middleware.sh up    # chỉ khi cần dùng lại Node-RED
```
