# Sơ đồ nối dây – Smart Checkout

Mạch mô phỏng trên Wokwi, định nghĩa trong `firmware/diagram.json`. Ảnh mạch: `evidence/wiring.png`.

![Mạch Wokwi](../evidence/wiring.png)

## Bảng chân

| Linh kiện | ID Wokwi | Chân linh kiện | Chân ESP32 | Ghi chú |
|---|---|---|---|---|
| MFRC522 (RFID) | `rfid1` | 3.3V | `3V3` | Chỉ dùng 3,3 V, không cắm 5 V |
| | | GND | `GND.2` | |
| | | RST | `RX2` (GPIO16) | |
| | | SDA (SS) | `D5` | SPI chip select |
| | | SCK | `D18` | SPI clock |
| | | MISO | `D19` | |
| | | MOSI | `D23` | |
| LCD1602 I2C | `lcd1` | SDA | `D21` | Địa chỉ I2C `0x27` |
| | | SCL | `D22` | |
| | | VCC | `VIN` (5 V) | LCD1602 chạy 5 V; chân I2C của ESP32 chịu được mức này trong mô phỏng |
| | | GND | `GND.1` | |
| Nút Confirm | `confirmButton` | chân 1 | `D32` | Active-low, dùng pull-up nội, debounce 50 ms. Nhấn rồi thả = thanh toán; giữ 1,5 s = xóa giỏ |
| | | chân 2 | đường GND chung (xem dòng cuối bảng) | |
| Nút IR (thay cảm biến vật cản) | `irSensor` | chân 1 | `D33` | Active-low, pull-up nội |
| | | chân 2 | `GND.1` | |
| LED xanh | `ledGreen` | anode | `D25` | Nối tiếp điện trở 220 Ω (`resGreen`) |
| LED đỏ | `ledRed` | anode | `D26` | Nối tiếp điện trở 220 Ω (`resRed`) |
| Buzzer | `buzzer1` | chân 1 | `D27` | Kênh LEDC 0, phát bằng PWM |
| | | chân 2 | đường GND chung (xem dòng cuối bảng) | |
| Đường GND chung | — | `confirmButton:2` → `resGreen:2` → `resRed:2` → `buzzer1:2` | `GND.1` | Nối tiếp thành một net; LED nối qua điện trở nên `ledGreen:C`→`resGreen:1`, `ledRed:C`→`resRed:1` |

Thẻ RFID là sáu thẻ preset có sẵn của part MFRC522 trên Wokwi (chọn bằng control `card` trong scenario); thẻ nào là sản phẩm, thẻ quản lý, voucher hay thẻ lạ được ghi trong [`node-red-flow.md`](node-red-flow.md) mục Product DB.

Chân UART0 (`TX0`/`RX0`) nối tới Serial Monitor của Wokwi, 115200 baud. Log serial là minh chứng cho mọi scenario (ví dụ `evidence/final-run1-serial.log`).

## Nguồn

- Trong mô phỏng, ESP32 được cấp nguồn qua USB; `3V3` nuôi MFRC522, `VIN` (5 V) nuôi LCD.
- Hai LED đều có điện trở hạn dòng 220 Ω. Buzzer dùng PWM nên không cần điện trở riêng.
- Nếu dựng phần cứng thật (điểm cộng, không bắt buộc): cấp nguồn 5 V ≥ 1 A cho ESP32 và LCD, nối chung GND, và giữ MFRC522 ở 3,3 V.

## Thay cảm biến IR bằng nút nhấn

Hướng dẫn đề tài dùng cảm biến IR để biết "có hàng trong vùng quét". Wokwi không có part IR obstacle; part PIR có sẵn thì **không kích hoạt được từ scenario tự động** (nhóm đã thử cả hai tên control `motion` và `trigger`).

Vì vậy mạch dùng một nút nhấn dán nhãn "IR" trên GPIO33: nhấn giữ = có vật trong vùng quét, thả = hết vật. Firmware xử lý y như một cảm biến active-low và publish `sensor {type:"ir", value:0|1}`, nên phần middleware, rule IR timeout (R4) và bài test TC07 không phụ thuộc vào việc đó là nút hay cảm biến thật. Khi dựng phần cứng thật, chỉ cần thay nút bằng module IR có ngõ ra active-low vào đúng GPIO33.

## Kiểm tra mạch

```bash
./scripts/wokwi.sh lint --warnings-as-errors firmware
```

Lint báo đúng hai thông báo mức info `unsupported-part` cho `board-esp32-devkit-v1` và `board-mfrc522` (hai part này Wokwi chưa tài liệu hóa), không phải cảnh báo lỗi.
