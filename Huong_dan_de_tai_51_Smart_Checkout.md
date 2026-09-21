# Hướng dẫn triển khai đề tài 51: Quầy thanh toán RFID – Smart Checkout

## 1. Thông tin chung

- **Nhóm thực hiện:** Nhóm 18
- **Đề tài:** Quầy thanh toán RFID – Smart Checkout
- **Mục tiêu:** Xây dựng một mô hình quầy thanh toán thông minh sử dụng RFID, có đầy đủ luồng IoT từ thiết bị vật lý/mô phỏng đến giao diện người dùng.
- **Tình trạng hiện tại:** Nhóm đang ở tuần 2 nhưng chưa bắt đầu, chậm khoảng 1–2 tuần so với kế hoạch.
- **Chiến lược:** Khóa phạm vi ở mức vừa đủ, ưu tiên hoàn thành đúng rubric và demo ổn định; không mở rộng thành hệ thống siêu thị hoàn chỉnh.

## 2. Phạm vi sản phẩm đề xuất

Bản chất của hệ thống:

```text
RFID → nhận diện SKU → thêm vào giỏ hàng → tính tổng tiền
     → xác nhận thanh toán → phát sinh sự kiện checkout
```

Luồng tổng thể:

```text
Khách đưa sản phẩm qua quầy
              │
              ▼
         RFID RC522
              │
              ▼
            ESP32
        đọc UID của thẻ
              │
              ▼
             MQTT
              │
              ▼
           Node-RED
      ┌───────┴────────┐
      ▼                ▼
 Product DB        Cart Logic
                         │
                         ▼
                  Web Dashboard
                  - Sản phẩm
                  - Số lượng
                  - Tổng tiền
                         │
                    CONFIRM
                         │
                         ▼
                  Checkout Event
                         │
                         ▼
                 ESP32 nhận phản hồi
                  ┌──────┴──────┐
                  ▼             ▼
                 LCD       LED/Buzzer
          "Thanh toán OK"     beep
```

Hệ thống phải chứng minh được:

1. Có input vật lý hoặc mô phỏng.
2. Có xử lý nghiệp vụ và automation.
3. Có output trên thiết bị.
4. Có giao tiếp hai chiều uplink/downlink.
5. Có giao diện ứng dụng.
6. Có ít nhất một tình huống cảnh báo hoặc lỗi.

## 3. Công nghệ và linh kiện

| Thành phần | Lựa chọn đề xuất |
|---|---|
| Vi điều khiển | ESP32 |
| Đầu đọc RFID | MFRC522 / RC522 |
| Input phụ | Cảm biến IR và/hoặc nút Confirm |
| Hiển thị | LCD 16x2 hoặc OLED |
| Output phụ | LED xanh, LED đỏ và buzzer |
| Kết nối | Wi-Fi |
| Giao thức | MQTT |
| MQTT broker | Mosquitto local/public hoặc HiveMQ tương đương |
| Middleware | Node-RED |
| Product DB | JSON hoặc dữ liệu nhỏ trong Node-RED |
| Application | Node-RED Dashboard |
| Mô phỏng | Wokwi |

Không cần sử dụng React, Spring Boot, MongoDB, microservice, mobile app hoặc các công nghệ ngoài lề nếu chúng không trực tiếp giúp đáp ứng rubric.

## 4. Dữ liệu sản phẩm mẫu

Chỉ cần khoảng 5 sản phẩm để demo:

| UID RFID | SKU | Tên sản phẩm | Giá |
|---|---|---|---:|
| A1B2C3D4 | SP001 | Coca Cola | 10.000đ |
| 11223344 | SP002 | Mì Hảo Hảo | 5.000đ |
| 55667788 | SP003 | Vinamilk | 8.000đ |
| AABBCCDD | SP004 | Oreo | 12.000đ |
| 1234ABCD | SP005 | Nước suối | 6.000đ |

ESP32 có thể gửi UID lên MQTT:

```json
{
  "deviceId": "checkout01",
  "rfid": "A1B2C3D4"
}
```

Node-RED nhận UID, tra cứu Product DB và lấy ra SKU, tên sản phẩm cùng giá bán, sau đó mới cập nhật giỏ hàng.

## 5. Kiến trúc IoT bốn tầng

### 5.1. Tầng 1 – Sensing/Physical

Thiết bị gồm:

- RFID RC522 để đọc UID sản phẩm.
- Cảm biến IR để nhận biết có vật thể trong vùng quét.
- Nút Confirm nếu cần xác nhận trực tiếp tại quầy.
- ESP32 để đọc input và điều khiển output.
- LCD/OLED, LED và buzzer để phản hồi cho người dùng.

ESP32 chỉ nên thực hiện các nhiệm vụ:

```text
đọc RFID
đọc IR/nút nhấn
publish sự kiện
nhận lệnh
điều khiển LCD/LED/buzzer
```

### 5.2. Tầng 2 – Network

Sử dụng Wi-Fi và MQTT để truyền dữ liệu hai chiều.

**Uplink:**

```text
ESP32 → MQTT → Node-RED
```

**Downlink:**

```text
Node-RED/Dashboard → MQTT → ESP32 → LCD/LED/Buzzer
```

### 5.3. Tầng 3 – Middleware

Node-RED là bộ não chính, chịu trách nhiệm:

- Nhận và parse UID.
- Tra cứu sản phẩm.
- Thêm hoặc tăng số lượng sản phẩm trong giỏ hàng.
- Tính tổng tiền.
- Phát hiện thẻ không hợp lệ.
- Lọc lượt quét trùng.
- Kiểm tra điều kiện checkout.
- Ghi log sự kiện.
- Gửi phản hồi xuống ESP32.

Đặt cart và business logic ở Node-RED trong kiến trúc cuối kỳ sẽ đúng phân tầng hơn. ESP32 chỉ cần biết UID, không cần lưu giá sản phẩm.

### 5.4. Tầng 4 – Application

Node-RED Dashboard hiển thị:

- Danh sách sản phẩm.
- Số lượng từng sản phẩm.
- Thành tiền từng dòng.
- Tổng tiền.
- Cảnh báo.
- Nút Checkout.
- Nút Clear Cart.

Ví dụ:

```text
┌──────────────────────────────────────┐
│          SMART CHECKOUT              │
├──────────────────────────────────────┤
│ Product          Qty       Price     │
│ Coca Cola         2        20,000    │
│ Oreo              1        12,000    │
│ Milk              1         8,000    │
├──────────────────────────────────────┤
│ TOTAL                      40,000    │
│                                      │
│     [ CHECKOUT ]    [ CLEAR CART ]   │
└──────────────────────────────────────┘
```

## 6. MQTT topic và payload

### 6.1. Bộ topic đề xuất

```text
smartcheckout/{deviceId}/rfid
smartcheckout/{deviceId}/sensor
smartcheckout/{deviceId}/status
smartcheckout/{deviceId}/command
smartcheckout/{deviceId}/display
smartcheckout/{deviceId}/cart
smartcheckout/{deviceId}/checkout
smartcheckout/{deviceId}/alert
```

### 6.2. ESP32 gửi UID lên middleware

**Topic:**

```text
smartcheckout/checkout01/rfid
```

**Payload:**

```json
{
  "uid": "A1B2C3D4",
  "timestamp": 1720000000
}
```

### 6.3. Middleware gửi thông tin hiển thị xuống ESP32

**Topic:**

```text
smartcheckout/checkout01/display
```

**Payload:**

```json
{
  "type": "PRODUCT_ADDED",
  "name": "Coca Cola",
  "price": 10000,
  "total": 22000
}
```

ESP32 nhận payload và hiển thị:

```text
Coca Cola
Total: 22k
```

### 6.4. Sự kiện checkout

**Topic:**

```text
smartcheckout/checkout01/checkout
```

**Payload:**

```json
{
  "orderId": "ORD001",
  "total": 30000,
  "items": 3,
  "status": "SUCCESS"
}
```

## 7. Automation và control logic

Automation là phần quan trọng của rubric. Không nên chỉ dừng ở việc quét thẻ rồi thêm sản phẩm.

### 7.1. Rule 1 – Unknown RFID

Nếu UID không có trong Product DB:

```text
Unknown RFID
     ↓
Không thêm vào cart
     ↓
LED đỏ
     ↓
Buzzer beep 3 lần
     ↓
LCD/Dashboard: Unknown Product
```

Tổng tiền không được thay đổi.

### 7.2. Rule 2 – Chống quét trùng

Đầu đọc có thể đọc một thẻ nhiều lần liên tục. Áp dụng nguyên tắc:

```text
Nếu cùng UID được đọc lại trong vòng dưới 2 giây → bỏ qua.
```

Ví dụ:

```text
t = 0 ms:    Coca Cola → Added
t = 300 ms:  Coca Cola → Ignored
t = 3000 ms: Coca Cola → Added
```

Kết quả cuối là Coca Cola x2, không phải nhiều sản phẩm ngoài ý muốn.

### 7.3. Rule 3 – Checkout validation

Nếu giỏ hàng rỗng:

```text
Confirm → từ chối checkout → buzzer cảnh báo → dashboard báo lỗi
```

Nếu giỏ hàng có sản phẩm:

```text
Confirm
   ↓
Tạo checkout event
   ↓
Gửi lệnh thành công xuống ESP32
   ↓
LCD hiển thị Payment OK
LED xanh và buzzer phản hồi
   ↓
Xóa/reset giỏ hàng
```

### 7.4. Rule 4 – IR timeout

Nếu cảm biến IR phát hiện có sản phẩm nhưng sau khoảng 5 giây vẫn không đọc được RFID:

```text
IR detected + RFID timeout
          ↓
Warning: Product tag not detected
```

Rule này là phần mở rộng hữu ích, nhưng nên thực hiện sau ba rule chính.

## 8. State machine đề xuất

```text
IDLE
 │
 │ phát hiện sản phẩm
 ▼
SCANNING
 │
 │ RFID hợp lệ
 ▼
ITEM_ADDED
 │
 ├─ có sản phẩm tiếp theo → SCANNING
 │
 └─ checkout → CHECKOUT
                 │
                 │ thành công
                 ▼
              SUCCESS
                 │
                 │ sau 3 giây
                 ▼
                IDLE
```

Nhánh lỗi:

```text
SCANNING
 ├─ UID không tồn tại → ERROR
 └─ hết thời gian chờ → ERROR

ERROR ── sau 2 giây ──→ IDLE
```

Khi được hỏi automation nằm ở đâu, nhóm có thể chỉ rõ:

- Duplicate filtering.
- Timeout.
- Unknown RFID handling.
- Checkout validation.
- State machine.

## 9. Kịch bản demo cuối kỳ

### 9.1. Scenario bình thường

Khách mua:

| Sản phẩm | Giá |
|---|---:|
| Coca Cola | 10.000đ |
| Oreo | 12.000đ |
| Vinamilk | 8.000đ |

Quét lần lượt từng thẻ. Dashboard cập nhật sản phẩm, số lượng và tổng tiền 30.000đ.

Sau khi bấm Checkout:

```text
Dashboard → Node-RED → MQTT → ESP32
```

ESP32 phản hồi:

```text
LED xanh
Buzzer beep
LCD:
CHECKOUT OK
30,000 VND
```

Sau đó giỏ hàng được reset.

### 9.2. Scenario lỗi – Unknown RFID

Quét UID không có trong cơ sở dữ liệu, ví dụ `FFEE0011`.

Kết quả:

- Node-RED không tìm thấy sản phẩm.
- Không thêm sản phẩm và không thay đổi tổng tiền.
- LED đỏ và buzzer cảnh báo.
- LCD hiển thị `UNKNOWN ITEM`.
- Dashboard hiển thị cảnh báo cùng UID lỗi.

### 9.3. Scenario ổn định – Duplicate scan

Quét cùng một thẻ ở các thời điểm 0 ms, 300 ms và 3000 ms. Lần thứ hai phải bị bỏ qua; lần thứ ba được chấp nhận. Scenario này chứng minh hệ thống có filter/timer thật, không chỉ hard-code để demo.

## 10. Wokwi V1 cho tuần 2

Mục tiêu trước khi sang tuần 3:

> Quét RFID → xác định sản phẩm → hiển thị trên LCD → LED/buzzer phản ứng.

Chưa cần MQTT ở bước này.

### 10.1. Sơ đồ tối thiểu

```text
┌────────────┐
│ RFID RC522 │
└──────┬─────┘
       │ SPI
       ▼
┌────────────┐
│   ESP32    │
└──┬────┬────┘
   │    │
   ▼    ▼
 LCD   LED/Buzzer
```

### 10.2. Wiring RC522 – ESP32 tham khảo

| MFRC522 | ESP32 |
|---|---|
| VCC | 3.3V |
| GND | GND |
| RST | GPIO21 |
| MISO | GPIO19 |
| MOSI | GPIO23 |
| SCK | GPIO18 |
| SDA/SS | GPIO5 |

Lưu ý kiểm tra lại xung đột chân nếu dùng LCD I2C hoặc các linh kiện khác.

### 10.3. Logic code V1

```cpp
readRFID();

if (uid == CARD_1) {
    show("Coca Cola", 10000);
    beepSuccess();
}
else if (uid == CARD_2) {
    show("Oreo", 12000);
    beepSuccess();
}
else {
    show("Unknown", 0);
    beepError();
}
```

Definition of Done tuần 2:

- Card A → LCD hiển thị Coca Cola → LED xanh/beep.
- Card B → LCD hiển thị Oreo → LED xanh/beep.
- Card lạ → LCD hiển thị Unknown → LED đỏ/buzzer cảnh báo.

## 11. Refactor firmware trong tuần 3

Chuyển từ nhiều câu lệnh `if` sang cấu trúc dữ liệu sản phẩm:

```cpp
struct Product {
    String uid;
    String sku;
    String name;
    int price;
};

Product products[] = {
    {"A1B2C3D4", "SP001", "Coca Cola", 10000},
    {"11223344", "SP002", "Oreo",      12000},
    {"55667788", "SP003", "Milk",        8000}
};
```

Luồng xử lý:

```text
RFID → findProduct(uid) → Product → Cart
```

Cart V1 có thể dùng:

```cpp
struct CartItem {
    String sku;
    int qty;
    int price;
};
```

Nếu cần tối giản, trước mắt chỉ cần cộng `total += product.price` và hiển thị sản phẩm vừa quét cùng tổng tiền. Khi tích hợp Node-RED ở các tuần sau, chuyển cart/business logic lên middleware.

## 12. Bảng test tuần 3

| Test ID | Input | Xử lý mong đợi | Output mong đợi |
|---|---|---|---|
| TC01 | RFID Coca Cola | Tìm thấy sản phẩm, thêm vào cart | Cart + Coca Cola, LCD/LED/buzzer thành công |
| TC02 | RFID Oreo | Tìm thấy sản phẩm, thêm vào cart | Cart + Oreo, cập nhật total |
| TC03 | RFID không tồn tại | Từ chối thêm | Error, LED đỏ, buzzer cảnh báo |
| TC04 | Cùng UID trong dưới 2 giây | Duplicate filter | Bỏ qua lượt quét thứ hai |
| TC05 | Confirm khi cart rỗng | Checkout validation | Từ chối và cảnh báo |
| TC06 | Confirm khi cart có hàng | Tạo checkout event | Thành công, output phản hồi, reset cart |
| TC07 | IR phát hiện nhưng RFID timeout | Timer/timeout | Cảnh báo không đọc được tag |

## 13. Phân công nhóm ba người

### Người 1 – Embedded/Simulation

Phụ trách:

- ESP32.
- RFID RC522.
- IR sensor.
- LCD/OLED.
- LED và buzzer.
- Firmware.
- Wokwi.

Deliverable: simulation, sơ đồ nối dây và source code firmware.

### Người 2 – MQTT/Node-RED

Phụ trách:

- MQTT broker, topic và payload.
- Node-RED flow.
- Product lookup.
- Cart và tính tổng.
- Automation.
- Logging.

### Người 3 – Application/Integration

Phụ trách:

- Dashboard.
- Giao diện cart.
- Checkout.
- Hiển thị cảnh báo.
- Integration test.
- Test case và tài liệu.

Cả ba thành viên đều phải hiểu toàn bộ kiến trúc và luồng dữ liệu, không chỉ phần mình phụ trách. Nên tích hợp theo từng lát cắt end-to-end thay vì mỗi người làm riêng một khối lớn rồi mới ghép vào cuối kỳ.

## 14. Kế hoạch cứu tiến độ

### Từ hiện tại đến hết tuần 2 – Device Prototype V1

- [ ] Chốt scope.
- [ ] Vẽ kiến trúc V1.
- [ ] Tạo Product DB 5 sản phẩm.
- [ ] Dựng Wokwi ESP32.
- [ ] Đọc RFID RC522 thành công.
- [ ] Hiển thị LCD thành công.
- [ ] LED/buzzer hoạt động.
- [ ] Demo được unknown RFID.

### Tuần 3 – Firmware và control logic

- [ ] Product structure.
- [ ] Cart local V1.
- [ ] Tính total.
- [ ] Duplicate protection.
- [ ] Debounce/timer.
- [ ] State machine.
- [ ] Empty cart handling.
- [ ] Bảng test Input → Processing → Output.

### Tuần 4 – Connected Device

- [ ] ESP32 kết nối Wi-Fi và MQTT broker.
- [ ] ESP32 publish UID.
- [ ] ESP32 nhận MQTT command.
- [ ] Lệnh downlink điều khiển được LED/LCD/buzzer.

Đây là milestone M2 – Connected Device.

### Tuần 5 – Node-RED middleware

Flow chính:

```text
MQTT RFID
    ↓
Parse UID
    ↓
Product Lookup
    ↓
Valid?
 ┌──┴───┐
YES     NO
 │       │
Cart    Alert
 │
Calculate Total
 │
Dashboard
```

Log nên có: timestamp, UID, SKU, loại event và tổng tiền hiện tại.

### Tuần 6 – Dashboard và tích hợp bốn tầng

- [ ] Danh sách cart.
- [ ] Quantity và thành tiền.
- [ ] Total.
- [ ] Checkout/Clear Cart.
- [ ] Alert.
- [ ] Remote command.
- [ ] Demo đủ Sensing → Network → Middleware → Application.

Đây là milestone M3.

### Tuần 7 – Abnormal scenarios

Ưu tiên hoàn thiện:

1. Unknown RFID.
2. Duplicate RFID.
3. Empty cart checkout.
4. IR detected nhưng RFID timeout nếu còn thời gian.

### Tuần 8 – Đóng scope và ổn định hệ thống

Không thêm tính năng mới. Chạy toàn bộ luồng:

```text
scan
 → MQTT
 → Node-RED
 → cart
 → dashboard
 → checkout
 → MQTT
 → ESP32
 → LCD/LED/buzzer
```

Tập trung sửa lỗi, kiểm thử lặp lại, chuẩn bị video/demo và tài liệu.

## 15. Ánh xạ vào rubric 100 điểm

| Hạng mục | Minh chứng trong thiết kế |
|---|---|
| Simulation & Embedded – 20 | RFID, IR, ESP32, LCD, LED, buzzer, Wokwi |
| Kiến trúc IoT 4 tầng – 25 | Physical → Network/MQTT → Node-RED → Dashboard |
| Automation/Control Logic – 20 | Duplicate filter, unknown RFID, checkout validation, state machine, timeout |
| Application/Integration – 15 | Cart, total, checkout, alert, remote command |
| Demo & Stability – 10 | Các scenario xác định trước và bảng test có expected result |
| Report – 10 | Sơ đồ, wiring, flow, topic, payload, source code và test case |

## 16. Những phần chưa nên làm

Không mở rộng sang các tính năng sau trong giai đoạn hiện tại:

- Nhận diện hình ảnh AI.
- Payment gateway thật.
- QR payment.
- Database cloud phức tạp.
- Đăng nhập nhân viên.
- Quản lý tồn kho đầy đủ.
- Mobile app riêng.
- React kết hợp backend REST.
- Recommendation system.

Các tính năng này làm tăng rủi ro nhưng không giải quyết milestone hiện tại. Chỉ xem xét khi toàn bộ luồng cốt lõi đã ổn định và còn dư thời gian.

## 17. Thứ tự triển khai khuyến nghị

```text
Scope
 ↓
Architecture
 ↓
Wokwi circuit
 ↓
RFID
 ↓
LCD/LED/Buzzer
 ↓
Cart logic local
 ↓
MQTT
 ↓
Node-RED
 ↓
Dashboard
 ↓
Kiểm thử end-to-end
```

## 18. Mục tiêu tối thiểu cần đạt ngay

Phiên bản ngắn gọn nhất để nhóm quay lại đúng tiến độ:

```text
ESP32 + RFID + LCD + LED + buzzer

Card A → Coca Cola 10k → LCD → beep thành công
Card B → Oreo 12k      → LCD → beep thành công
Card lạ → ERROR        → LED đỏ + buzzer
```

Sau đó, trong tuần 3 bổ sung:

```text
Cart → Total → Duplicate Filter → Timer → State Machine
```

Đây là hướng triển khai vừa đủ thực tế, dễ chứng minh kiến trúc IoT bốn tầng và bám sát các hạng mục chấm điểm, đồng thời giảm đáng kể rủi ro tích hợp vào cuối dự án.
