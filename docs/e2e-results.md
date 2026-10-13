> **Redesign QA, 2026-10-11:** bộ test mới đã được tạo và chạy theo yêu cầu tiếp theo của người dùng. Xem [báo cáo QA](../plans/261010-0752-uniqlo-wokwi-bulk-checkout/reports/qa-261011-system-tests.md). Nội dung tuần/main bên dưới vẫn là lịch sử; không chứng nhận Wokwi bulk hoặc latency hiện tại.

# Kết quả end-to-end

Ngày chạy: 2026-09-22. Lệnh: `./scripts/e2e.sh --tag w08 --runs 2` (chạy hai lần liên tiếp, dừng ngay ở lần đầu tiên không đạt).

| Thành phần | Phiên bản |
|---|---|
| Wokwi CLI | 0.27.1 |
| Firmware | `w07` (PlatformIO 6.2.0, `espressif32@7.0.1`) |
| Node-RED | 4.1.15 (image `nodered/node-red:4.1.15-22`) |
| Dashboard | `@flowfuse/node-red-dashboard@1.31.0` |
| Broker | HiveMQ Cloud Serverless, MQTT TLS 8883 |

## Kết quả từng lần chạy

| Lần | Kết quả | Thời gian Wokwi (thật) | LATENCY_A p50 / max | LATENCY_B p50 / max | Reconnect | Minh chứng |
|---|---|---:|---|---|---:|---|
| main lần 1 (có phần mở rộng) | PASS | 85 s | 257 / 1065 ms | 268 / 270 ms | 0 | `evidence/main-run1-mqtt.jsonl`, `evidence/main-run1-serial.log` |
| w10 lần 1 | PASS | 101 s | 285 / 329 ms | 268 / 332 ms | 0 | `evidence/w10-run1-mqtt.jsonl`, `evidence/w10-run1-serial.log` |
| w10 lần 2 | PASS | 99 s | 304 / 535 ms | 236 / 303 ms | 0 | `evidence/w10-run2-mqtt.jsonl`, `evidence/w10-run2-serial.log` |
| w09 lần 1 | PASS | 101 s | 281 / 423 ms | 235 / 239 ms | 0 | `evidence/w09-run1-mqtt.jsonl`, `evidence/w09-run1-serial.log` |
| w08 lần 1 | PASS | 77 s | 276 / 278 ms | 235 / 239 ms | 0 | `evidence/w08-run1-mqtt.jsonl`, `evidence/w08-run1-serial.log` |
| w08 lần 2 | PASS | 95 s | 258 / 1251 ms | 236 / 366 ms | 0 | `evidence/w08-run2-mqtt.jsonl`, `evidence/w08-run2-serial.log` |
| Chạy thử đo chi phí (tag tạm) | PASS | 86 s | 256 / 1063 ms | 235 / 240 ms | 0 | không lưu (thư mục `evidence/tmp/`) |
| Hồi quy sau khi sửa theo code review (tag tạm) | PASS | 100 s | 316 / 352 ms | 234 / 269 ms | 0 | không lưu; log Node-RED ghi `DEVICE_ONLINE` với `scanTimestampsReset:true` |

Mỗi lần chạy, `tests/e2e/assert-e2e-log.mjs` kiểm tra:

- Đúng một tin `checkout` với tổng 30.000 đ, 3 món, 3 SKU khác nhau (kịch bản chuẩn của hướng dẫn).
- Có đủ cảnh báo `DUPLICATE_SCAN`, `UNKNOWN_UID`, `EMPTY_CART`, `TAG_TIMEOUT`.
- Có tin `status online:true` thật trong lúc chạy, và **LWT thật** `online:false` sau sự kiện cuối cùng của thiết bị (broker tự gửi khi mô phỏng tắt).
- Mỗi lần quét thẻ đều nhận được đúng một phản hồi hiển thị; độ trễ tối đa ≤ 4000 ms.

Ảnh LCD lúc thanh toán: `evidence/w08-lcd-checkout.png`, `evidence/w09-lcd-checkout.png`, `evidence/w10-lcd-checkout.png` và `evidence/main-lcd-checkout.png` (`CHECKOUT OK / TOTAL 30,000`). Hai ảnh giống nhau từng byte vì LCD mô phỏng render cùng một nội dung.

## Định nghĩa độ trễ

- **LATENCY_A** (broker + middleware, nhìn từ laptop): thời điểm laptop nhận tin `rfid` của thiết bị đến thời điểm laptop nhận tin `display` trả lời (`PRODUCT_ADDED`, `DUPLICATE`, `UNKNOWN_ITEM`). Gồm HiveMQ → Node-RED → xử lý → HiveMQ. Đo bằng đồng hồ thật của laptop. Hai tin đến từ hai nguồn khác nhau (thiết bị và Node-RED) nên broker có thể giao chúng cho laptop gần như cùng lúc; giá trị âm vài ms được tính là 0.
- **LATENCY_B** (vòng khứ hồi trên thiết bị): `ms` của `RX|display|…` trừ `ms` của `TX|rfid|…` trong log serial, tức từ lúc ESP32 gửi mã thẻ đến lúc ESP32 nhận lệnh hiển thị. Đo bằng đồng hồ của ESP32 **trong mô phỏng**; Wokwi Cloud đôi khi chạy chậm hơn thời gian thực nên con số này có thể nhỏ hơn thời gian thật tương ứng.
- Cặp quét–trả lời được ghép theo thứ tự: thiết bị và Node-RED xử lý từng lần quét theo đúng thứ tự, nên phản hồi thứ k thuộc về lần quét thứ k. `TAG_TIMEOUT`, `CART_CLEARED`, `CHECKOUT_OK`, `EMPTY_CART` không phải phản hồi của lần quét nên không được ghép.

## Hai chiều dữ liệu

**Uplink – Sensor/Input → Network → Middleware → Application:**
thẻ RFID / nút Confirm / cảm biến IR trên ESP32 (Wokwi) → MQTT `smartcheckout/checkout01/rfid|sensor` qua HiveMQ (TLS) → Node-RED (Product DB, giỏ hàng, rule R1–R6, log) → `cart`, `checkout`, `alert` → Dashboard (bảng giỏ, tổng tiền, hóa đơn mô phỏng, cảnh báo).

**Downlink – Application → Middleware → Device → Actuator:**
- Trong `scripts/e2e.sh`: sau khi thanh toán và khách tiếp theo quét Coca Cola, helper `tests/e2e/remote-clear-after-checkout.mjs` gửi `request {"action":"clear"}` → Node-RED (cùng node `clear-request` mà nút "Xóa giỏ" của dashboard dùng) → `display CART_CLEARED` → ESP32 cập nhật LCD.
- Từ dashboard thật (Task 7.4): người vận hành bấm "Thanh toán", "Thử còi", "Xóa giỏ" trong lúc ESP32 chạy trên Wokwi (`tests/w06-remote.test.yaml`). Log Node-RED ghi `CHECKOUT_SUCCESS` (`source=dashboard`), `REMOTE_COMMAND cmd=beep`, `CART_CLEARED` (`source=dashboard`); ESP32 in `RX|display|type=CHECKOUT_OK|`, `RX|command|cmd=beep|`, `RX|display|type=CART_CLEARED|` (`evidence/w08-dashboard-serial.log`, ảnh `evidence/w08-dashboard.png`). Nút "Thanh toán"/"Xóa giỏ" và topic MQTT `request` đi vào **cùng** node logic trong Node-RED, nên quy tắc nghiệp vụ chỉ nằm ở một chỗ.

## Ghi chú vận hành

- Mỗi lần chạy E2E tốn 1 lần chạy Wokwi (77–95 s thật). `scripts/e2e.sh` từ chối chạy khi `WOKWI_MINUTES_LEFT` trong `docs/decisions/connectivity-spike.md` không đủ 3 phút cho mỗi lần, và tự ghi nhật ký + trừ số phút sau mỗi lần. Mỗi lần chạy giới hạn ở 60 giây mô phỏng (kịch bản cần khoảng 20 giây); các lần chạy trong bảng trên dùng giới hạn cũ 180 giây nhưng kết thúc sau khoảng 20 giây mô phỏng.
- Một lần chạy bị Wokwi đóng kết nối (`1006`) trước khi mô phỏng bắt đầu; theo quy định được chạy lại 1 lần.
- Bước IR hết giờ nằm cuối kịch bản: khi Wokwi Cloud chạy chậm, broker có thể ngắt thiết bị đứng yên lâu (keepalive tính theo thời gian mô phỏng), nên không có thao tác nào phụ thuộc vào kết nối sau khoảng chờ đó. Cả bốn lần chạy đạt đều không có reconnect.
