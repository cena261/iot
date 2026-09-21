# Báo cáo tuần 2–3 – Simulation và firmware

Nhánh: `week-03`. Nhóm N18, đề tài 51.

## Mục tiêu theo workbook

| Tuần | Mục tiêu kỹ thuật | Deliverable bắt buộc | Minh chứng trong repo |
|---|---|---|---|
| W2 | Simulation Tầng 1 – Sensing/Physical (M1 – Device Prototype) | Project simulation V1; circuit/wiring; input và output chạy được | `firmware/diagram.json`, `firmware/src/main.cpp`, `firmware/wokwi.toml` |
| W3 | Firmware & embedded logic | Simulation V2; source code; bảng test Input → Processing → Output; thông số threshold/calibration | `firmware/tests/checkout.test.yaml`, bảng bên dưới, `evidence/w03-lcd-checkout.png` |

## Mạch mô phỏng (wiring)

| Thành phần | ID Wokwi | Chân ESP32 |
|---|---|---|
| MFRC522 | `rfid1` | SS 5, RST 16, SCK 18, MISO 19, MOSI 23 (3.3V) |
| LCD1602 I2C `0x27` | `lcd1` | SDA 21, SCL 22 |
| LED xanh / đỏ (220 Ω) | `ledGreen` / `ledRed` | GPIO25 / GPIO26 |
| Buzzer | `buzzer1` | GPIO27 (LEDC kênh 0) |
| Nút Confirm | `confirmButton` | GPIO32, active-low, pull-up |

## Product catalog (firmware W3)

| Preset Wokwi | UID | SKU | Tên | Giá (VND) |
|---|---|---|---|---:|
| Blue | `A1B2C3D4` | SP001 | Coca Cola | 10000 |
| Green | `11223344` | SP002 | Oreo | 12000 |
| Yellow | `55667788` | SP003 | Milk | 8000 |
| Red | `AABBCCDD` | SP004 | Bread | 7000 |
| NFC | `04112233445566` | SP005 | Water | 5000 |
| Key Fob | `C0FFEE99` | — | thẻ lạ (fixture unknown) | — |

## Bảng test Input → Processing → Output

Mỗi dòng là một bước của scenario tự động `firmware/tests/checkout.test.yaml`, kiểm tra bằng `wait-serial` và `expect-pin`. Nội dung LCD chỉ được lưu bằng ảnh chụp, còn tần số buzzer được kiểm tra bằng tai khi demo thủ công; scenario không tự động kiểm tra hai thứ này.

| Case | Input | Processing | Output mong đợi | TC hướng dẫn | Kết quả |
|---|---|---|---|---|---|
| AC01 | Quét Blue | Tra catalog → SP001, thêm giỏ | `ITEM_ADDED\|uid=A1B2C3D4\|sku=SP001\|qty=1\|total=10000`; LED xanh (D25=1, D26=0) | TC01 | Đạt |
| AC02 | Quét Green | Tra catalog → SP002, thêm giỏ | `ITEM_ADDED\|…\|sku=SP002\|qty=1\|total=22000` | TC02 | Đạt |
| AC03 | Green lặp lại sau ~250 ms | Duplicate filter (< 2000 ms) | `DUPLICATE_IGNORED\|uid=11223344\|total=22000`, tổng không đổi | TC04 | Đạt |
| AC04 | Green lặp lại sau 2200 ms | Hết cửa sổ trùng → chấp nhận | `ITEM_ADDED\|…\|qty=2\|total=34000` | TC04 (biên) | Đạt |
| AC05 | Quét Key Fob | Không có trong catalog → từ chối | `UNKNOWN_UID\|uid=C0FFEE99\|total=34000`; LED đỏ (D25=0, D26=1) | TC03 | Đạt |
| AC06 | Nhấn Confirm, giỏ có hàng | Checkout validation → checkout event → giữ màn hình 1500 ms → reset | `CHECKOUT_CONFIRMED\|total=34000\|totalQty=3\|distinctItems=2`, ảnh LCD, `CART_RESET\|total=0…` | TC06 | Đạt |
| AC07 | Nhấn Confirm, giỏ rỗng | Checkout validation → từ chối | `EMPTY_CART\|total=0`; LED đỏ | TC05 | Đạt |
| Phụ lục | Yellow, Red, NFC 7 byte, Key Fob lặp | Toàn bộ catalog + duplicate cho UID lạ | total 8000 → 15000 → 20000; `UNKNOWN_UID`; `DUPLICATE_IGNORED` | — | Đạt |

Ảnh LCD chụp đúng lúc `CHECKOUT_VIEW_READY`: `evidence/w03-lcd-checkout.png`.

## Thông số threshold / calibration

| Thông số | Giá trị | Vị trí trong code | Lý do |
|---|---|---|---|
| Cửa sổ chống quét trùng | 2000 ms | `DUPLICATE_WINDOW_MS` | Theo Rule 2 của hướng dẫn: cùng UID < 2 giây bị bỏ qua |
| Debounce nút Confirm | 50 ms | `BUTTON_DEBOUNCE_MS` | Lọc rung cơ khí; kích hoạt một lần sau chu kỳ nhấn–nhả |
| Thời gian giữ màn hình checkout | 1500 ms | `CHECKOUT_VIEW_MS` | Đủ để khách đọc "CHECKOUT OK" trước khi reset giỏ |
| Phản hồi thành công / quét trùng | 700 ms | `setFeedback(..., 700)` | LED sáng đủ lâu để quan sát |
| Phản hồi lỗi (unknown, giỏ rỗng, giỏ đầy) | 900 ms | `setFeedback(false, 900)` | Lỗi hiển thị lâu hơn thành công |
| Buzzer thành công | 1600 Hz, 120 ms | `setFeedback` | Âm cao, ngắn |
| Buzzer lỗi | 450 Hz, 280 ms | `setFeedback` | Âm trầm, dài, phân biệt với thành công |
| Số dòng giỏ tối đa | 5 | `MAX_CART_ITEMS` | Đủ cho 5 SKU demo, bộ nhớ tĩnh |
| Bảng timestamp UID | 8 ô | `MAX_UID_STAMPS` | Không cấp phát động; thay ô cũ nhất |
| Định dạng UID | hex viết hoa, không dấu phân cách | `normalizeUid` | Khóa tra cứu ổn định giữa firmware và Product DB |

## State machine (firmware W3)

```mermaid
stateDiagram-v2
  [*] --> Ready
  Ready --> Ready: quét known / duplicate / unknown, Confirm + giỏ rỗng (bật LED/buzzer)
  Ready --> CheckoutView: Confirm + giỏ có hàng
  CheckoutView --> Ready: sau 1500 ms, xóa giỏ và timestamp
```

Phản hồi LED/buzzer chạy bằng timer không chặn: trong lúc LED còn sáng, firmware vẫn đọc RFID và nút Confirm. Chỉ trạng thái `CheckoutView` tạm dừng nhận input.

## Đối chiếu bảng test TC01–TC07 của hướng dẫn

- TC01–TC06: đã bao phủ bởi AC01–AC07 như bảng trên.
- TC07 (IR phát hiện nhưng RFID timeout): **hoãn sang tuần 7** (abnormal scenarios), đúng thứ tự ưu tiên trong hướng dẫn; tuần 4 sẽ chốt part mô phỏng IR (PIR).

## Cách chạy lại

```bash
./scripts/install-hooks.sh
./scripts/test-firmware.sh tests/checkout.test.yaml
```

Lệnh build firmware bằng PlatformIO, lint mạch Wokwi và chạy scenario; in `TEST_FIRMWARE_OK|scenario=tests/checkout.test.yaml` khi đạt. Lint có hai thông báo mức info `unsupported-part` đã biết (ESP32 DevKit và MFRC522), không phải warning.

## Giới hạn

- Giỏ hàng và catalog đang nằm trên ESP32 (chỉ cho nguyên mẫu W2–W3); sẽ chuyển lên Node-RED ở tuần 5.
- Wokwi CLI 0.27.1 trả preset NFC dưới dạng rút gọn `04112233`; firmware chuẩn hóa đúng fixture này thành UID 7 byte.
- RF và thẻ là mô phỏng, không chứng minh độ tin cậy RF thực tế.

## Mục tiêu tuần 4

M2 – Connected Device: ESP32 kết nối Wi-Fi và MQTT (HiveMQ Cloud, TLS), publish UID/sự kiện, subscribe lệnh downlink điều khiển LCD/LED/buzzer, xử lý reconnect; nộp MQTT topic map, payload mẫu và log publish/subscribe.
