# Báo cáo tuần 8 – End-to-End Integration (M4)

Nhánh: `week-08`. Nhóm N18, đề tài 51.

## Mục tiêu theo workbook

3 giờ ghép toàn hệ thống; 2 giờ kiểm thử luồng hai chiều; 1 giờ xử lý lỗi tích hợp. Deliverable: **Demo E2E Sensor/Input → Network → Middleware → Application và Application → Middleware → Device → Actuator**. **M4 – End-to-End System**: uplink + downlink hoạt động ổn định. Tuần này không thêm tính năng mới.

| Yêu cầu | Minh chứng | Kết quả |
|---|---|---|
| Uplink E2E | `evidence/w08-run1-mqtt.jsonl`, `evidence/w08-run2-mqtt.jsonl` | Quét thẻ, nút, IR trên ESP32 → HiveMQ → Node-RED → giỏ/hóa đơn/cảnh báo trên dashboard |
| Downlink E2E | `evidence/w08-run*-serial.log`, `evidence/w08-dashboard-serial.log`, `evidence/w08-dashboard.png` | Yêu cầu xóa giỏ tự động và 3 nút dashboard (Thanh toán, Thử còi, Xóa giỏ) tới được LCD/LED/còi |
| Ổn định, lặp lại được | `./scripts/e2e.sh --tag w08 --runs 2` | 2 lần liên tiếp PASS, không reconnect |
| Kịch bản chuẩn 30.000 đ | `evidence/w08-lcd-checkout.png` | LCD `CHECKOUT OK / TOTAL 30,000` |
| Độ trễ | `docs/e2e-results.md` | LATENCY_A max 1251 ms, LATENCY_B max 366 ms (ngưỡng 4000 ms) |

## Kịch bản mỗi lần chạy

1. ESP32 kết nối (`MQTT_OK|reconnects=0|`).
2. Coca Cola → `TOTAL 10,000`; Oreo → `TOTAL 22,000`; Oreo lần nữa sau 300 ms → `DUPLICATE` (đồng hồ thiết bị); Milk → `TOTAL 30,000`.
3. Thẻ lạ (Key Fob) → `UNKNOWN_ITEM`.
4. Nút Confirm → `CHECKOUT_OK / TOTAL 30,000` (chụp LCD).
5. Khách tiếp theo quét Coca Cola → ứng dụng gửi yêu cầu xóa giỏ → `CART_CLEARED` trên LCD.
6. Nút Confirm khi giỏ rỗng → `EMPTY_CART`.
7. IR báo có hàng nhưng không quét thẻ → `TAG_TIMEOUT` (bước cuối).
8. Sau khi mô phỏng tắt, broker gửi LWT → `DEVICE_OFFLINE` trên dashboard.

Script `tests/e2e/assert-e2e-log.mjs` đọc log MQTT và log serial rồi kiểm tra từng điểm trên (xem `docs/e2e-results.md`).

## Kết quả kiểm thử

| Loại | Lệnh | Kết quả |
|---|---|---|
| Script kiểm tra log E2E trên dữ liệu mẫu (9 case: 5 trường hợp phải báo lỗi, mất kết nối giữa chừng, mất kết nối ở bước cuối, phản hồi tới laptop sớm hơn tin quét vài ms) | `npm run test:e2e-assert` | `# fail 0` |
| Unit / black-box middleware / đăng nhập dashboard | `npm run test:unit`, `npm run test:middleware`, `npm run test:dashboard` | `# fail 0` |
| E2E hai lần liên tiếp | `./scripts/e2e.sh --tag w08 --runs 2` | `E2E_OK\|tag=w08\|runs=2` |
| Nút dashboard khi thiết bị đang chạy | `tests/w06-remote.test.yaml` + người vận hành bấm nút | `TEST_FIRMWARE_OK`; thiết bị nhận `CHECKOUT_OK`, lệnh còi, `CART_CLEARED` |

## Thay đổi chính

- `scripts/e2e.sh`: kiểm tra trước (Node-RED đúng instance, MQTT, ngân sách Wokwi), ghi log MQTT, chạy kịch bản, chờ LWT, kiểm tra log, ghi nhật ký Wokwi; dọn tiến trình phụ khi kết thúc.
- `tests/e2e/`: ghi log MQTT, helper xóa giỏ từ xa, script kiểm tra log và test của nó.
- `firmware/tests/w08-e2e.test.yaml`: kịch bản E2E.
- Dòng `WOKWI_MINUTES_LEFT=` trong `docs/decisions/connectivity-spike.md` để runner đọc và cập nhật số phút còn lại.
- Không có thay đổi tính năng hay firmware.
- Sửa lỗi phát hiện khi review minh chứng E2E: Node-RED không nhận ra ESP32 vừa khởi động lại khi hai lần boot báo cùng `uptimeS`, nên mốc chống quét trùng cũ còn giữ (log `scanTimestampsReset:false`). Giờ mốc bị xóa cả khi thiết bị online lại sau offline (`scanClockRestarted`, có unit test).

## Vấn đề gặp phải

- Plan ban đầu đặt bước IR hết giờ ở giữa, ngay trước thanh toán. Vì tuần 7 đã thấy broker có thể ngắt thiết bị đứng yên lâu khi Wokwi chạy chậm, bước này được chuyển xuống cuối kịch bản (nhóm đã duyệt), nên không bước nào phụ thuộc vào kết nối sau khoảng chờ đó, mà mỗi lần chạy vẫn chỉ tốn 1 lần Wokwi.
- Một lần chạy bị Wokwi đóng kết nối (`1006`) trước khi mô phỏng chạy; chạy lại 1 lần theo quy định.
- LATENCY_B đo bằng đồng hồ của ESP32 trong mô phỏng nên có thể nhỏ hơn thời gian thật khi Wokwi chạy chậm; LATENCY_A đo bằng đồng hồ thật của laptop. Tin quét của thiết bị và tin trả lời của Node-RED đến từ hai nguồn nên có thể tới laptop gần như cùng lúc (đo được 0 ms); script không coi đó là lỗi.
- Code review phát hiện và đã sửa: bộ đếm reconnect giờ đọc từ log serial của thiết bị (thấy cả lần mất kết nối ở bước cuối); helper phải báo sẵn sàng trước khi chạy Wokwi; runner không ghi đè minh chứng của tag đã có; kiểm tra `CART_IDLE_TIMEOUT_S` trước khi chạy. Theo quyết định của nhóm, mỗi lần chạy giới hạn ở 60 giây mô phỏng (thay vì 180) để một lần chạy bị treo không tốn quá nhiều phút Wokwi.

## Mục tiêu tuần 9

Kiểm thử hệ thống và hoàn thiện tài liệu: báo cáo test, kiến trúc cuối cùng, wiring, MQTT topics, source, middleware flow và video demo nháp; không thêm scope lớn.
