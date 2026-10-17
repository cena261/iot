# Wokwi wiring · basket adapter

Sơ đồ chuẩn: [firmware/diagram.json](../firmware/diagram.json). `tag1..tag6` là nút active-low, INPUT_PULLUP, một chân GPIO và một chân GND. Nhấn/thả toggles selected bit; LCD báo TAG n ON/OFF và SELECTED n. Place Basket / IR chụp tập selected, không đọc lại giữa hai cycle.

| Control | GPIO | EPC / ý nghĩa |
|---|---:|---|
| tag1 | 2 | E2000017221101441890A001 / AIRism |
| tag2 | 4 | E2000017221101441890A002 / AIRism khác chiếc |
| tag3 | 13 | E2000017221101441890A003 / Linen |
| tag4 | 14 | E2000017221101441890A004 / Chino |
| tag5 | 35 + trở kéo lên 10 kΩ lên 3V3 (`pullTag5`) | E2000017221101441890A005 / Cotton socks |
| tag6 | 17 (TX2) | E2000017221101441890A006 / deliberately unknown |
| Place Basket / IR | 33 | active-low trigger |
| Confirm | 32 | active-low, confirm khi ready |
| MFRC522 SS / RST | 5 / 16 (RX2) | LEGACY reader |
| SPI SCK / MISO / MOSI | 18 / 19 / 23 | MFRC522 |
| LCD SDA / SCL | 21 / 22 | LCD1602 I²C 0x27 |
| LED green / red | 25 / 26 | qua resistor 220 Ω |
| Buzzer | 27 | PWM |

Mạch này chỉ dành cho Wokwi. GPIO strapping-capable 2/4 không phải khuyến nghị PCB thật. tag5 từng nối GPIO15: trong Wokwi, GPIO15 (strapping, JTAG MTDO) bị giữ ở mức thấp sau `setup()` kể cả khi có trở kéo lên, nên nút không bao giờ được nhận; nay dùng GPIO35 (chỉ nhận vào, không có pull-up nội) với trở kéo lên ngoài. Wokwi mô phỏng output UHF inventory; MFRC522 không đọc nhiều thẻ đồng thời. Chưa thực hiện Wokwi live validation trong phiên compile-only.
