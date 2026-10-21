# Wokwi wiring · basket adapter

Sơ đồ chuẩn: [firmware/diagram.json](../firmware/diagram.json). Mọi dây đều đi thẳng góc. Chân GPIO được chọn theo đúng thứ tự trên cạnh board, nên dây DIP switch và dây SPI của MFRC522 nối thẳng một đường, không cắt qua nhau.

## Giỏ hàng: DIP switch 8 nấc

DIP switch `basket` nằm bên trái ESP32. **Mỗi nấc là một món hàng có dán thẻ UHF.**

- Gạt nấc sang **ON** nghĩa là món đó đang nằm trong giỏ. Gạt về OFF là lấy món ra.
- Mỗi lần gạt, LCD hiện `TAG n ON/OFF` và `SELECTED n`.
- Nấc 7 và 8 bỏ trống.

Trạng thái giỏ được đọc theo mức: nấc ON kéo chân GPIO xuống GND (`INPUT_PULLUP`). Lúc cấp nguồn, firmware lấy luôn vị trí sẵn có của các nấc làm trạng thái giỏ.

Nút **Place Basket / IR** chụp lại tập món đang ON, rồi gửi hai vòng kiểm kê. Giữa hai vòng, firmware không đọc lại công tắc.

| Nấc | GPIO | EPC / món |
|---|---:|---|
| 1 | 32 | E2000017221101441890A001 / Áo thun AIRism (chiếc A) |
| 2 | 33 | E2000017221101441890A002 / Áo thun AIRism (chiếc B) |
| 3 | 25 | E2000017221101441890A003 / Áo sơ mi Linen |
| 4 | 26 | E2000017221101441890A004 / Quần Chino |
| 5 | 27 | E2000017221101441890A005 / Tất Cotton |
| 6 | 14 | E2000017221101441890A006 / thẻ lạ, cố ý không có trong hệ thống |

Chân chung (cột `a`) của 6 nấc nối với nhau và xuống GND.2.

## Các linh kiện còn lại

| Linh kiện | GPIO | Ghi chú |
|---|---:|---|
| Place Basket / IR | 13 | Nút nhấn active-low |
| Confirm | 17 (TX2) | Nút nhấn active-low, chỉ có tác dụng khi giỏ đã sẵn sàng thanh toán |
| LED xanh / đỏ | 16 (RX2) / 4 | Nối tiếp điện trở 220 Ω |
| Buzzer | 2 | PWM |
| LCD1602 I²C 0x27 SDA / SCL | 23 / 22 | Cấp nguồn 3V3 trong Wokwi |
| MFRC522 SS / SCK / MOSI / MISO | 21 / 19 / 18 / 5 | Chỉ dùng ở chế độ LEGACY. SPI chạy qua GPIO matrix (`SPI.begin(19, 5, 18, 21)`) |
| MFRC522 RST | — | Nối thẳng 3,3 V; thư viện reset chip bằng lệnh mềm |

## Lưu ý

- Mạch này chỉ dành cho Wokwi. Đấu nối của quầy thật nằm ở [hardware/bom.md](hardware/bom.md#đấu-nối-phần-cứng-thật).
- **GPIO15 không dùng được:** trong Wokwi, GPIO15 (strapping, JTAG MTDO) bị giữ ở mức thấp sau `setup()`, kể cả khi có trở kéo lên.
- DIP switch mô phỏng **kết quả kiểm kê** của đầu đọc UHF. MFRC522 không đọc được nhiều thẻ cùng lúc.
