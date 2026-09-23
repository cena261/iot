# Phạm vi dự án – Đề tài 51: Quầy thanh toán RFID (Smart Checkout)

Nhóm N18 – deliverable Tuần 1 (phân tích bài toán và kiến trúc).

> Tuần 1–2 đã được báo cáo từ thư mục làm việc cũ `/IoT` (nguyên mẫu W2–W3). Theo quyết định của nhóm, toàn bộ deliverable W1–W3 được gom lại và lưu trong nhánh `week-03` của repo này.

## 1. Problem statement

Ở quầy thanh toán nhỏ (cửa hàng tiện lợi, căn tin), nhân viên phải quét mã vạch từng món, nhập tay và tự tính tiền, dễ nhầm lẫn khi quầy đông. Đề tài xây dựng mô hình **Smart Checkout** dùng RFID:

```text
RFID → nhận diện SKU → thêm vào giỏ hàng → tính tổng tiền → xác nhận → phát sinh checkout event
```

Hệ thống phải chứng minh đủ bốn tầng IoT (Sensing → Network → Middleware → Application), có luồng hai chiều uplink/downlink, có automation (không chỉ bật/tắt thủ công) và có tình huống cảnh báo/lỗi. Mô phỏng bằng Wokwi là **bắt buộc**; phần cứng thật chỉ là điểm cộng.

## 2. Use cases

| ID | Tác nhân | Use case | Kết quả mong đợi |
|---|---|---|---|
| UC1 | Khách hàng | Quét hàng: đưa sản phẩm gắn thẻ RFID qua đầu đọc | Sản phẩm được thêm vào giỏ, tổng tiền cập nhật, LCD/LED/buzzer phản hồi thành công |
| UC2 | Khách hàng | Xác nhận thanh toán bằng nút Confirm (hoặc Checkout trên dashboard) | Giỏ có hàng → checkout event, LCD "CHECKOUT OK", reset giỏ; giỏ rỗng → từ chối và cảnh báo |
| UC3 | Nhân viên | Xem dashboard: danh sách hàng, số lượng, thành tiền, tổng, cảnh báo | Dashboard phản ánh đúng trạng thái giỏ theo thời gian thực |
| UC4 | Hệ thống / nhân viên | Xử lý lỗi: thẻ không có trong Product DB, quét trùng, IR thấy vật nhưng không đọc được thẻ | Không thay đổi tổng tiền; LED đỏ + buzzer; cảnh báo trên LCD và dashboard |

## 3. Input, output và automation

- **Sensing/Input:** đầu đọc RFID MFRC522 (UID sản phẩm), cảm biến vật cản (IR), nút Confirm.
- **Actuator/Output:** LCD1602 I2C, LED xanh, LED đỏ, buzzer.
- **Automation:** lọc quét trùng < 2.000 ms, xử lý UID không hợp lệ, kiểm tra điều kiện checkout (giỏ rỗng), state machine hiển thị, IR timeout (tuần 7).

## 4. BOM dự kiến

| Linh kiện | Số lượng | Vai trò | Ghi chú |
|---|---:|---|---|
| ESP32 DevKit v1 | 1 | Vi điều khiển, Wi-Fi | Wokwi `board-esp32-devkit-v1` |
| MFRC522 (RC522) | 1 | Đọc UID RFID | SPI |
| LCD1602 I2C | 1 | Hiển thị sản phẩm/tổng tiền | địa chỉ `0x27` |
| LED xanh + LED đỏ | 2 | Phản hồi thành công/lỗi | kèm 2 điện trở 220 Ω |
| Buzzer | 1 | Phản hồi âm thanh | PWM (LEDC) |
| Nút nhấn Confirm | 1 | Xác nhận thanh toán | pull-up nội |
| Cảm biến IR (vật cản) | 1 | Phát hiện sản phẩm trong vùng quét | Wokwi không có part IR obstacle, và PIR không kích hoạt được từ scenario (tuần 4, xem `docs/decisions/connectivity-spike.md`), nên **mô phỏng bằng nút nhấn "IR"** trên GPIO33 |

## 5. Kiến trúc bốn tầng V1

```mermaid
flowchart LR
  subgraph L1[Tầng 1 – Sensing/Physical]
    RFID[MFRC522]
    IR[IR / PIR]
    BTN[Nút Confirm]
    OUT[LCD + LED + buzzer]
  end
  subgraph L2[Tầng 2 – Network/Connectivity]
    ESP[ESP32<br/>Wi-Fi + MQTT client]
  end
  subgraph L3[Tầng 3 – Middleware]
    MQTT[(MQTT broker<br/>HiveMQ Cloud, TLS 8883)]
    NR[Node-RED<br/>Product DB, cart, rules, log]
  end
  subgraph L4[Tầng 4 – Application]
    DB[Node-RED Dashboard<br/>cart, total, Checkout, Clear, alert]
  end
  RFID --> ESP
  IR --> ESP
  BTN --> ESP
  ESP --> OUT
  ESP -- uplink: rfid, sensor, status --> MQTT --> NR --> DB
  DB -- Checkout / Clear --> NR -- downlink: display, command --> MQTT --> ESP
```

Xếp tầng theo chuẩn trong file Excel của môn: ESP32 thuộc tầng Network, MQTT broker thuộc tầng Middleware.

Nguyên tắc phân tầng: ESP32 chỉ đọc input, publish sự kiện, nhận lệnh và điều khiển output; tra cứu sản phẩm, giỏ hàng và rule nằm ở Node-RED (từ tuần 5). Ở tuần 2–3, giỏ hàng tạm chạy cục bộ trên ESP32 để có nguyên mẫu mô phỏng.

## 6. Phân công nhóm

Vai trò chính theo mục 13 của hướng dẫn đề tài và bảng phân công nhóm 3 SV trong workbook. **Đề xuất, nhóm xác nhận.**

| Thành viên | Vai trò chính | Phụ trách | Cross-review |
|---|---|---|---|
| Đặng Anh Tuấn | SV1 – Sensing/Embedded | ESP32, RFID, IR, LCD, LED, buzzer, firmware, Wokwi, wiring | MQTT topic/payload |
| Nguyễn Hưng Khánh Tú | SV2 – Network/Middleware | MQTT broker, topic/payload, Node-RED flow, Product DB, cart, rule, logging | Firmware, dashboard |
| Diệp Thái Khang | SV3 – Application/Automation | Dashboard, checkout, cảnh báo, remote command, integration test, tài liệu | Node-RED rule |

Từ tuần 7–10 cả ba cùng làm integration, test chéo, tài liệu và demo. Mỗi thành viên phải giải thích được toàn bộ kiến trúc, không chỉ phần mình phụ trách.

## 7. Ngoài phạm vi

Thanh toán thật, QR, đăng nhập nhân viên (ngoài xác thực Node-RED), quản lý tồn kho, mobile app, React/REST backend, nhận diện ảnh AI. Phần cứng thật chỉ làm như bonus sau tuần 8.
