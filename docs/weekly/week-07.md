# Báo cáo tuần 7 – Business rules & abnormal scenarios

Nhánh: `week-07`. Nhóm N18, đề tài 51.

## Mục tiêu theo workbook

3 giờ bổ sung automation; 2 giờ tình huống bất thường/lỗi; 1 giờ test timeout, threshold, scheduler, state machine. Deliverable: **tối thiểu 02 automation rule + 01 tình huống cảnh báo/bất thường, kèm minh chứng test**. Không chấp nhận hệ thống chỉ bật/tắt thủ công.

| Yêu cầu | Minh chứng | Kết quả |
|---|---|---|
| ≥ 2 automation rule | `docs/node-red-flow.md`, `checkout-core.cjs`, `flows.json` | 6 rule ở middleware (R1–R6) + 2 lớp bảo vệ trên thiết bị (E1, E2) |
| ≥ 1 tình huống bất thường | `docs/test-cases.md` TC03, TC04, TC05, TC07–TC10 | Thẻ lạ, quét trùng, giỏ rỗng, IR không đọc được thẻ, thiết bị offline, middleware không phản hồi, giỏ bỏ dở |
| Timeout / threshold / scheduler / state machine | R2 (2000 ms), R4 (rule 5 s, timer Node-RED 10 s), R6 (bộ lập lịch 10 s, ngưỡng 300 s), E1 (6000 ms), máy trạng thái | Có test tự động hoặc minh chứng cho từng mục |
| Test evidence | `evidence/w07-*.log`, `evidence/w07-cart-abandoned.png` | Xem bảng kết quả |

## Rule mới trong tuần

| Rule | Điều kiện → hành động |
|---|---|
| R4 – Tag timeout (TC07) | IR báo có hàng mà 5 s không có thẻ hợp lệ (Node-RED chờ 10 s để trừ độ trễ) → LCD `TAG NOT FOUND / SCAN AGAIN`, cảnh báo `TAG_TIMEOUT`. Quét thẻ kịp, thẻ đã đọc ngay trước IR, thanh toán hoặc xóa giỏ thì không báo |
| R5 – Thiết bị offline (TC08) | LWT live `online:false` → cảnh báo `DEVICE_OFFLINE`; bỏ qua tin retained khi Node-RED khởi động lại |
| R6 – Giỏ bỏ dở (TC10) | Giỏ đang quét, không hoạt động quá `CART_IDLE_TIMEOUT_S` (300 s) → xóa giỏ, cảnh báo `CART_ABANDONED` |
| E1 – Không phản hồi (TC09) | ESP32 gửi thẻ/Confirm mà 6 s không có phản hồi → LCD `NO RESPONSE / CHECK SERVER`, LED đỏ |

## Kết quả kiểm thử

| Loại | Lệnh | Kết quả |
|---|---|---|
| Unit test (25 case, thêm `findAbandoned`, bảng R5, `tagTimeoutDisplay`, `tagReadRecently`, `isValidDeviceId`) | `npm run test:unit` | `# fail 0` |
| Black-box qua HiveMQ (15 case, thêm R4 bắn, R4 bị hủy, thẻ trước IR, thanh toán sau IR, R5 offline) | `npm run test:middleware` | `# fail 0`, 2 lần liên tiếp |
| Đăng nhập dashboard (7 case) | `npm run test:dashboard` | `# fail 0` |
| Wokwi E1 – Node-RED tắt | `./scripts/test-firmware.sh --serial-log evidence/w07-no-response.log tests/w07-no-response.test.yaml` | `TEST_FIRMWARE_OK`, serial `NO_RESPONSE\|after=rfid\|` |
| Wokwi R4 – IR không quét thẻ | `./scripts/test-firmware.sh --clear-cart --serial-log evidence/w07-tag-timeout.log tests/w07-tag-timeout.test.yaml` | `TEST_FIRMWARE_OK`, `RX\|display\|type=TAG_TIMEOUT\|` |
| Wokwi R4 – IR rồi quét thẻ sau 1 s | `./scripts/test-firmware.sh --clear-cart --fail-text 'RX\|display\|type=TAG_TIMEOUT\|' --serial-log evidence/w07-tag-cancel.log tests/w07-tag-cancel.test.yaml` | `TEST_FIRMWARE_OK`, không có `TAG_TIMEOUT` |
| R6 – giỏ bỏ dở (thời gian chờ 20 s để demo) | dashboard | `evidence/w07-cart-abandoned.png`: `CART_ABANDONED` lúc 09:20:06 sau khi quét 2 món lúc 09:19:33–09:19:37 |
| R5 – khởi động lại Node-RED | kiểm tra tay | Không có cảnh báo `DEVICE_OFFLINE` cũ từ LWT retained |

Bảng đầy đủ TC01–TC11: `docs/test-cases.md`.

## Vấn đề gặp phải

- **R4 báo sai trong Wokwi.** Thiết bị đọc thẻ 1 s sau IR (đồng hồ thiết bị), nhưng tin tới Node-RED muộn 5,2 s (Wokwi Cloud chạy chậm hơn thời gian thực, cộng độ trễ mạng), nên timer 5 s (đồng hồ Node-RED) bắn trước. Nhóm chọn cho timer chờ 10 s (5 s rule + 5 s dự phòng) thay vì chuyển timer xuống ESP32. Hệ quả khi demo: cảnh báo `TAG_TIMEOUT` hiện sau khoảng 10 s.
- **Broker ngắt kết nối khi mô phỏng chạy chậm.** Keepalive MQTT (15 s) tính theo thời gian mô phỏng, còn broker chờ 22,5 s theo thời gian thật; khi Wokwi chạy chậm hơn khoảng 1,5 lần và thiết bị đứng yên lâu, broker ngắt kết nối. Tăng keepalive không giải quyết được (cả hai vế cùng tăng theo) mà còn làm cảnh báo offline chậm hơn, nên giữ 15 s; scenario R4 không còn bấm Confirm sau 12 s chờ (checkout đã được kiểm chứng ở tuần 5). Trong lần chạy đạt, log vẫn có một lần `MQTT_DOWN` trong 12 s chờ, nhưng kết quả vẫn hợp lệ: `PRODUCT_ADDED` đã tới trước (tức timer R4 đã bị hủy) và không có `TAG_TIMEOUT` nào. Trên phần cứng thật không có hiện tượng này.
- Phase dùng 6 lần chạy Wokwi thay vì 3 như kế hoạch, vì hai lỗi trên được phát hiện nhờ chạy thật; nhật ký ở `docs/decisions/connectivity-spike.md`.
- Minh chứng R6 dùng sự kiện quét gửi bằng lệnh MQTT giả lập `checkout01` qua middleware thật (không cần mở simulator trong VS Code).
- Code review phát hiện hai trường hợp R4 báo sai trên phần cứng thật: thẻ được đọc trước khi IR báo, và thanh toán/xóa giỏ khi timer đang chạy. Đã sửa (bỏ qua IR nếu thẻ vừa được đọc trong 5 s trước đó; thanh toán, xóa giỏ, giỏ bỏ dở đều hủy timer) và thêm 2 test.

## Thay đổi chính

- `checkout-core.cjs`: `tagTimeoutDisplay`, `findAbandoned`, `deviceStatusEvent` (viết test trước).
- `flows.json`: node `trigger` cho R4 (mỗi thiết bị một timer), R5 dùng `deviceStatusEvent` và gửi cảnh báo, bộ lập lịch R6.
- `docker-compose.yml`: `CART_IDLE_TIMEOUT_S` (mặc định 300).
- Firmware `w07`: E1 – chờ phản hồi 6 s sau mỗi lần gửi thẻ/Confirm.
- `docs/test-cases.md`, `docs/node-red-flow.md` (R4–R6, bảng R5, máy trạng thái).

## Mục tiêu tuần 8

M4 – End-to-End: chạy toàn bộ luồng hai chiều (quét → MQTT → Node-RED → giỏ → dashboard → checkout → MQTT → ESP32 → LCD/LED/còi) lặp lại nhiều lần, đo độ trễ và sửa lỗi tích hợp; không thêm tính năng mới.
