# Danh mục vật tư phần cứng (BOM) · Quầy tự thanh toán UHF RFID

Thiết kế này cho biết quầy Smart Checkout sẽ được lắp bằng linh kiện thật như thế nào. Đồ án vẫn chạy trên Wokwi; **chưa mua linh kiện nào**. Giá lấy từ trang bán hàng ngày **17/10/2026**. Giá USD quy đổi theo tỷ giá bán ra của Vietcombank cùng ngày: **1 USD = 26.080 đ**.

- Dữ liệu gốc: [`bom.csv`](bom.csv), mỗi dòng một vật tư. Bảng ở cuối trang được sinh từ file này.
- Bản vẽ vỏ và điểm bắt vít: [`enclosure.svg`](enclosure.svg).
- Nguyên lý: giống quầy Uniqlo, anten UHF đặt ở đáy một khoang có thành bọc kim loại, nên đầu đọc chỉ thấy thẻ nằm trong giỏ.

## Ánh xạ từ mô phỏng Wokwi sang phần cứng thật

| Trong Wokwi | Trên quầy thật | Mã BOM |
|---|---|---|
| DIP switch `basket`, nấc 1–6 (món trong giỏ) | Kết quả kiểm kê của đầu đọc UHF R200 qua UART2 | R1, R2, R3, R4 |
| Nút Place Basket / IR (GPIO13) | Cảm biến hồng ngoại E18-D80NK nhìn ngang qua khoang giỏ | S1 |
| Nút Confirm (GPIO17) | Nút nhấn kim loại Φ16 mm trên mặt hộp | U10 |
| LCD1602 I²C 0x27 | LCD1602 + PCF8574 0x27, qua mạch chuyển mức | U1, U2 |
| LED xanh/đỏ, điện trở 220 Ω | Như Wokwi | U3, U4, U5 |
| Buzzer (PWM GPIO2) | Còi từ 42 Ω, lái bằng transistor S8050 | U6, U7, U8 |
| MFRC522 (LEGACY) | **Không dùng** ở quầy thật | — |

**DIP switch giỏ hàng và MFRC522 chỉ tồn tại trong Wokwi.** Quầy thật không có chúng: R200 trả về danh sách EPC, firmware dựng gói `inventory` giống hệt gói mà các nút đang tạo.

## Băng tần UHF tại Việt Nam

- **Văn bản:** Thông tư 08/2021/TT-BTTTT, Phụ lục 6 (thiết bị nhận dạng vô tuyến điện được miễn giấy phép tần số). Nguồn: <https://caselaw.vn/van-ban-phap-luat/401574-thong-tu-so-08-2021-tt-btttt-ngay-14-10-2021-cua-bo-truong-bo-thong-tin-va-truyen-thong-quy-dinh-ve-danh-muc-thiet-bi-vo-tuyen-dien-duoc-mien-giay-phep-su-dung-tan-so-vo-tuyen-dien-dieu-kien-ky-thuat-va-khai-thac-kem-theo>
- **Băng tần được phép:** 918,4 ÷ 923 MHz.
- **Công suất tối đa:** ≤ 500 mW ERP. Băng thông kênh nhảy tần ở mức −20 dB tối đa 500 kHz, và thiết bị phải dùng kỹ thuật giảm nhiễu (nhảy tần, nghe trước khi phát hoặc giới hạn chu kỳ làm việc).
- **Hiệu lực:** từ 28/11/2021, thay thế Thông tư 46/2016/TT-BTTTT và 18/2018/TT-BTTTT (<https://hoatieu.vn/phap-luat/thong-tu-08-2021-tt-btttt-211516>). Thông tư 01/2025/TT-BKHCN (ban hành 31/03/2025, hiệu lực 15/05/2025) sửa đổi Phụ lục 2, 10 và 16 của Thông tư 08/2021, **không thay đổi Phụ lục 6** (<https://hethongphapluat.com/thong-tu-01-2025-tt-bkhcn-573e457e1a9cf4e7914df3fb97840619.html>). Thông tư 08/2021 với Phụ lục 6 vẫn còn hiệu lực. Băng 866–868 MHz của châu Âu **không** có trong Phụ lục 6, nên không chọn bản EU.
- **Cấu hình chọn cho R200:** đặt vùng tần số China 900 MHz (920,125–924,875 MHz, kênh cách nhau 250 kHz), rồi chỉ dùng **11 kênh 920,125–922,625 MHz**. Kênh 922,875 MHz bị loại vì băng thông −20 dB tới 500 kHz sẽ lấn qua 923 MHz; với kênh cao nhất 922,625 MHz, mép trên là 922,875 MHz.
  - Nếu firmware R200 hỗ trợ nạp danh sách kênh nhảy tần, nạp đúng 11 kênh trên.
  - Nếu không, tắt tự nhảy tần và để ESP32 đổi kênh xoay vòng bằng lệnh đặt kênh trước mỗi vòng đọc. Cách này vẫn là nhảy tần nên đáp ứng yêu cầu giảm nhiễu của Phụ lục 6.
  - Anten R2 là bản 902–928 MHz nên phủ dải này.
- **Giới hạn công suất phát:** 500 mW ERP = 27 dBm ERP = 29,15 dBm EIRP. Với anten 5 dBi và cáp R3 suy hao khoảng 0,5 dB, công suất ra của R200 tối đa là 29,15 − 5 + 0,5 = 24,65 dBm. Đặt **24 dBm** (= 19,5 + 3 × 1,5 dB, mức chỉnh hợp lệ gần nhất dưới 24,65 dBm), cho ERP = 24 + 5 − 0,5 − 2,15 = 26,35 dBm ≈ 431 mW. Vì khoang đã bọc nhôm, thực tế có thể hạ xuống 19,5–21 dBm.

## Ngân sách công suất

Toàn bộ quầy chạy từ một adapter 5 V. Dòng đỉnh lấy theo trường hợp xấu nhất: Wi-Fi đang phát, R200 phát hết công suất, còi kêu.

| Linh kiện | Điện áp | Dòng điển hình | Dòng đỉnh | Nguồn số liệu |
|---|---|---:|---:|---|
| ESP32 (C1), gồm Wi-Fi TX | 5 V → LDO 3,3 V | 100 mA | 500 mA | Espressif khuyến nghị nguồn ≥ 500 mA: <https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32/schematic-checklist.html>; datasheet <https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf> |
| R200 (R1) ở 26 dBm | 5 V | < 10 mA (chờ) | 360 mA | Thiết kế tham chiếu 26 dBm của MagicRF M100: <http://www.magicrf.com/design_en.htm> |
| LCD1602 + đèn nền (U1) | 5 V | 25 mA | 40 mA | Nguồn 5 V theo <https://www.handsontec.com/dataspecs/module/I2C_1602_LCD.pdf>; tài liệu không ghi dòng đèn nền, lấy 40 mA làm cận trên |
| Cảm biến E18-D80NK (S1) | 5 V | 25 mA | 100 mA | <https://icdayroi.com/cam-bien-vat-can-hong-ngoai-e18-d80nk>; nhà bán không ghi dòng tiêu thụ, lấy 100 mA làm cận trên an toàn |
| Còi 42 Ω (U6) qua S8050 | 5 V | 0 mA | 119 mA | 5 V / 42 Ω, theo <https://icdayroi.com/buzzer-12085-42r> |
| 2 LED 5 mm + 220 Ω (U3, U4) | 3,3 V | 0 mA | 12 mA | (3,3 − 2,0) V / 220 Ω ≈ 6 mA mỗi LED |
| Mạch chuyển mức BSS138 (U2) | 3,3 V / 5 V | 2 mA | 2 mA | Trở kéo 10 kΩ: <https://icdayroi.com/module-chuyen-muc-tin-hieu-4-kenh-giao-tiep-iic-uart-spi-ttl> |
| **Tổng** | | **162 mA** | **1.133 mA** | |

- Adapter chọn: **5 V 2 A** (P1), vì trong nước không tìm thấy bản 5 V 3 A có jack 5,5×2,1 mm.
- **margin = adapter_A / peak_A = 2,0 / 1,133 = 1,77 ≥ 1,5** — đạt yêu cầu.
- Cầu chì chậm T2A (P5) cao hơn dòng đỉnh 1,13 A nên không đứt khi R200 và Wi-Fi cùng phát. Khi chập mạch, adapter 2 A tự ngắt quá dòng trước; cầu chì là lớp dự phòng chống cháy dây bên trong hộp.
- Tụ 1000 µF (P7) và 100 nF (P8) hàn sát chân nguồn R200 để xung phát của R200 không kéo sụt 5 V và làm ESP32 bị brownout.

## Đấu nối phần cứng thật

GPIO của ESP32 chạy mức **3,3 V và không chịu được 5 V**. Mọi đường tín hiệu 5 V đều được xử lý ở cột "Mức logic".

| Chân linh kiện | GPIO ESP32 | Nguồn cấp | Mức logic | Ghi chú |
|---|---|---|---|---|
| R200 VCC / GND | — | 5 V / GND | — | 3,3 V thấp hơn mức tối thiểu 3,6 V của thiết kế M100, nên cấp 5 V. Hàn tụ P7 + P8 sát chân nguồn. R200 nằm trong hộp M11 cạnh anten; 4 dây 5 V/GND/TX/RX đi xuyên thành trước thùng lên hộp M2 |
| R200 TXD | GPIO33 (RX của UART2) | — | 3,3 V TTL | UART2 gán qua GPIO matrix, 115200 bps, 8N1. R200 giao tiếp mức 3,3 V nên **không cần level shifter** |
| R200 RXD | GPIO32 (TX của UART2) | — | 3,3 V TTL | Như trên |
| LCD SDA (PCF8574) | GPIO23 qua U2 | 5 V | 5 V ↔ 3,3 V qua level shifter BSS138 | Bo PCF8574 có pull-up lên 5 V; nối thẳng sẽ đưa 5 V vào GPIO23 |
| LCD SCL (PCF8574) | GPIO22 qua U2 | 5 V | 5 V ↔ 3,3 V qua level shifter BSS138 | U2: chân LV nối 3,3 V của ESP32, chân HV nối 5 V |
| E18-D80NK nâu / xanh | — | 5 V / GND | — | Thân cảm biến siết qua lỗ Φ18 ở thành trái thùng |
| E18-D80NK đen (OUT) | GPIO13 | — | 3,3 V | Ngõ ra NPN cực thu hở: pull-up 10 kΩ (U9) lên **3,3 V** hoặc dùng pull-up nội của ESP32, **không bao giờ** pull-up lên 5 V. Một số bản có sẵn trở kéo lên 5 V bên trong: đo điện áp chân OUT khi hở mạch trước khi nối GPIO13. Mức thấp = có giỏ |
| Nút Confirm (U10) | GPIO17 | — | 3,3 V | Một chân vào GPIO17, một chân xuống GND, dùng `INPUT_PULLUP` như Wokwi |
| LED xanh (U3) | GPIO16 | — | 3,3 V | Nối tiếp 220 Ω (U5) xuống GND |
| LED đỏ (U4) | GPIO4 | — | 3,3 V | Nối tiếp 220 Ω (U5) xuống GND |
| Còi 42 Ω (U6) | GPIO2 → 220 Ω → gốc S8050 (U7) | 5 V | 3,3 V vào gốc transistor | Còi nối giữa 5 V và cực C; diode 1N4148 (U8) mắc ngược song song với còi |
| Jack DC (P2) → cầu chì (P4, P5) → công tắc (P3) | — | 5 V | — | Sau công tắc chia ra VIN của ESP32, R200, LCD, E18 và còi. **Không cắm USB vào ESP32 khi đang cấp VIN 5 V** (dòng ngược vào cổng USB máy tính) |

Quầy thật và Wokwi dùng **cùng số chân** cho LCD, LED, còi, nút Confirm và cảm biến IR. Chỉ khác ở phần đọc thẻ: trong Wokwi, GPIO32/33/25/26/27/14 nối DIP switch giả lập kết quả kiểm kê, và GPIO21/19/18/5 nối MFRC522 (LEGACY). Trên quầy thật không có hai linh kiện này; R200 dùng GPIO32/33 làm UART2, các chân còn lại để trống. GPIO2 là chân strapping: transistor S8050 kéo gốc xuống GND qua điện trở nên lúc khởi động chân này vẫn ở mức thấp, không ảnh hưởng chế độ nạp.

## Bảng ốc vít

Số lượng khớp với số điểm `data-screw` trong [`enclosure.svg`](enclosure.svg). Đai ốc, long đền và trụ đồng không phải là vít nên ghi riêng ở cuối mục.

| Loại ốc | Đầu ốc | Số lượng | Dùng để |
|---|---|---|---|
| M4x15 | Trụ lục giác chìm (ISO 4762) | 4 | Bắt anten R2 xuyên đáy thùng M1 (điểm 1–4), siết 4 đai ốc M4 |
| M3x15 | Tròn, rãnh chữ thập (ISO 7045) | 6 | 2 bắt hộp R200 (M11) xuống đáy thùng (điểm 5–6); 4 bắt hộp điều khiển M2 vào thành trước thùng (điểm 11–14) |
| M3x10 | Tròn, rãnh chữ thập (ISO 7045) | 12 | 4 bắt LCD vào mặt trước hộp (điểm 7–10); 4 bắt ESP32 và 4 bắt R200 vào trụ đồng (điểm 15–22) |

- **Tổng số vít: 22.**
- Đai ốc M3: 18 (4 cho LCD, 8 cho chân đực trụ đồng, 6 cho vít M3×15). Đai ốc M4: 4. Long đền M3: 10. Trụ đồng M3×12: 8.
- Không dùng vít: công tắc KCD1 (gài ngàm), jack DC và nút Φ16 (đai ốc panel đi kèm), cảm biến E18 (siết qua lỗ Φ18 thành thùng bằng 2 đai ốc M18 đi kèm), mạch U2 (băng keo 2 mặt).

## Bảng vật tư

### Điều khiển (`control`)

| Mã | Linh kiện | Model | Thông số chính | Chuẩn / giao tiếp | Nhà cung cấp | SL | Đơn giá (đ) | Thành tiền (đ) | Ghi chú |
|---|---|---|---|---|---|---:|---:|---:|---|
| C1 | Bo vi điều khiển ESP32 | NodeMCU-32 38 chân Type-C (ESP32-WROOM-32, CP2102) | Dual-core 240 MHz, 4 MB flash, Wi-Fi 2.4 GHz 802.11 b/g/n, BLE; cấp 5 V qua VIN/USB, logic 3,3 V | Wi-Fi 802.11 b/g/n; UART/I2C; chân tương thích ESP32-DevKitC 38 chân | [IC Đây Rồi](https://icdayroi.com/kit-rf-thu-phat-wifi-ble-esp32-nodemcu-38-chan-type-c) | 1 | 165.000 | 165.000 | Bản DevKitC-32E chính hãng Espressif không có hàng trong nước; dùng bo 38 chân tương thích chân |

### Đọc thẻ UHF RFID (`rfid`)

| Mã | Linh kiện | Model | Thông số chính | Chuẩn / giao tiếp | Nhà cung cấp | SL | Đơn giá (đ) | Thành tiền (đ) | Ghi chú |
|---|---|---|---|---|---|---:|---:|---:|---|
| R1 | Module đầu đọc UHF RFID | R200 (MagicRF M100, 26 dBm) | 840–960 MHz, công suất 19,5–26 dBm chỉnh bước 1,5 dB; 3,6–5,5 V; đỉnh 360 mA @26 dBm; >50 thẻ/s | EPCglobal Class 1 Gen 2 / ISO 18000-6C; UART TTL 3,3 V 115200 bps | [Shenzhen Fonkan Technology (Alibaba)](https://www.alibaba.com/product-detail/UHF-RFID-Module-Built-in-R200_1601357116873.html) | 1 | 1.486.560 | 1.486.560 | USD 57.00 @ 26080 (Vietcombank bán ra 17/10/2026). Khoảng giá USD 33–57 của Shenzhen Fonkan đọc qua https://www.accio.com/plp/r200-rfid-module vì Alibaba chặn truy cập tự động; lấy mức cao cho 1 chiếc. Không bán trong nước |
| R2 | Anten UHF phân cực tròn | UHF 5 dBi RFID Antenna (RHCP, IP67) | 902–928 MHz (bản US), 5 dBi, RHCP, VSWR ≤1,3, 145×145×20 mm, chịu 20 W | SMA female, 50 Ω | [RFID Card (rfidcard.com)](https://www.rfidcard.com/product/uhf-5-dbi-rfid-antenna-iso-18000-6c/) | 1 | 1.799.520 | 1.799.520 | USD 69.00 @ 26080; chọn bản 902–928 MHz để phủ băng 918,4–923 MHz của Việt Nam |
| R3 | Cáp nối anten | Cáp IPEX (U.FL) to SMA đực 20 cm | Cáp đồng trục RF1.13, 20 cm, suy hao ~0,5 dB ở 920 MHz | IPEX/U.FL ↔ SMA male, 50 Ω | [Hshop](https://hshop.vn/cap-ipex-sma-duc) | 1 | 18.000 | 18.000 | Nối cổng IPEX của R200 (trong hộp M11 cạnh anten) với cổng SMA cái của anten; quãng đường dưới 15 cm |
| R4 | Tem nhãn UHF giấy | Inlay giấy UHF (chip Impinj Monza / NXP UCODE) | 860–960 MHz, thụ động, EPC 96 bit | EPCglobal Gen 2 / ISO 18000-6C | [Trackify](https://trackify.vn/the-rfid/tem-nhan-rfid/) | 10 | 3.500 | 35.000 | Giá niêm yết 1.500–3.500 đ/tem, lấy mức cao vì mua số lượng nhỏ |

### Cảm biến (`sensor`)

| Mã | Linh kiện | Model | Thông số chính | Chuẩn / giao tiếp | Nhà cung cấp | SL | Đơn giá (đ) | Thành tiền (đ) | Ghi chú |
|---|---|---|---|---|---|---:|---:|---:|---|
| S1 | Cảm biến hồng ngoại phát hiện giỏ | E18-D80NK | 5 VDC, khoảng cách chỉnh 3–80 cm, đáp ứng ~2 ms | Ngõ ra NPN cực thu hở (3 dây) | [IC Đây Rồi](https://icdayroi.com/cam-bien-vat-can-hong-ngoai-e18-d80nk) | 1 | 42.000 | 42.000 | Khoan lỗ Φ18 ở thành trái thùng M1, siết 2 đai ốc M18 đi kèm. Kéo lên 3,3 V; đo điện áp chân OUT khi hở mạch trước khi nối GPIO13 vì một số bản có trở kéo lên 5 V bên trong |

### Giao diện tại quầy (`ui`)

| Mã | Linh kiện | Model | Thông số chính | Chuẩn / giao tiếp | Nhà cung cấp | SL | Đơn giá (đ) | Thành tiền (đ) | Ghi chú |
|---|---|---|---|---|---|---:|---:|---:|---|
| U1 | Màn hình LCD | LCD1602 xanh dương tích hợp I2C (PCF8574, 0x27) | 16×2 ký tự, 5 V, đèn nền LED | I2C 100 kHz, địa chỉ 0x27 | [IC Đây Rồi](https://icdayroi.com/lcd-1602-tich-hop-san-module-chuyen-doi-i2c) | 1 | 49.000 | 49.000 | Bo PCF8574 kéo SDA/SCL lên 5 V nên cần mạch chuyển mức U2 |
| U2 | Mạch chuyển mức logic | Module chuyển mức 4 kênh BSS138 | 2 MOSFET BSS138 + trở kéo 10 kΩ mỗi phía; LV 1,8–3,3 V, HV 5 V | Hai chiều cho I2C/UART/SPI | [IC Đây Rồi](https://icdayroi.com/module-chuyen-muc-tin-hieu-4-kenh-giao-tiep-iic-uart-spi-ttl) | 1 | 9.000 | 9.000 | Dùng cho SDA/SCL giữa ESP32 3,3 V và LCD 5 V |
| U3 | LED xanh lá 5 mm | LED màu xanh lá 5 mm (gói 10 con) | Vf ~2,0 V, 20 mA tối đa | THT 5 mm | [IC Đây Rồi](https://icdayroi.com/led-mau-xanh-la-5mm) | 1 | 3.000 | 3.000 | Giá theo gói 10 con, dùng 1 con |
| U4 | LED đỏ 5 mm | LED màu đỏ 5 mm (gói 10 con) | Vf ~2,0 V, 20 mA tối đa | THT 5 mm | [IC Đây Rồi](https://icdayroi.com/led-mau-do-5mm) | 1 | 3.000 | 3.000 | Giá theo gói 10 con, dùng 1 con |
| U5 | Điện trở 220 Ω | Điện trở 220R 1/4W 1% (gói 100 con) | 220 Ω, 0,25 W, sai số 1% | THT | [IC Đây Rồi](https://icdayroi.com/dien-tro-220-ohm-1-4w-1-goi-50-con) | 1 | 7.000 | 7.000 | Dùng 3 con: 2 hạn dòng LED, 1 nối gốc transistor còi |
| U6 | Còi báo thụ động | Buzzer 12085 42R | Còi từ 42 Ω, 3–12 V, 12×8,5 mm | Điều khiển PWM qua transistor | [IC Đây Rồi](https://icdayroi.com/buzzer-12085-42r) | 1 | 3.000 | 3.000 | Firmware phát PWM trên GPIO2 như bản Wokwi |
| U7 | Transistor lái còi | S8050D NPN TO-92 (gói 10 con) | NPN 1,5 A, 25 V | THT TO-92 | [IC Đây Rồi](https://icdayroi.com/s8050d) | 1 | 3.000 | 3.000 | Còi 42 Ω ở 5 V kéo ~119 mA, quá dòng GPIO nên cần transistor |
| U8 | Diode chống ngược còi | 1N4148 DO-35 (gói 10 con) | 100 V, 450 mA | THT DO-35 | [IC Đây Rồi](https://icdayroi.com/1n4148-dip) | 1 | 1.500 | 1.500 | Mắc song song ngược với cuộn còi |
| U9 | Điện trở kéo lên 10 kΩ | Điện trở 10K 1/2W 5% (gói 20 con) | 10 kΩ, 0,5 W | THT | [IC Đây Rồi](https://icdayroi.com/dien-tro-10k-1-2w-5-goi-10-con) | 1 | 5.000 | 5.000 | Kéo ngõ ra E18-D80NK lên 3,3 V |
| U10 | Nút xác nhận (Confirm) | Nút nhấn kim loại 16 mm nhấn nhả | Φ16 mm, vỏ kim loại, 1 tiếp điểm thường mở | Lắp lỗ panel Φ16, siết đai ốc đi kèm | [IC Đây Rồi](https://icdayroi.com/nut-nhan-kim-loai-16mm) | 1 | 13.000 | 13.000 | Không có bản nhấn nhả có đèn trong kho; trạng thái đã báo bằng LED U3/U4 |

### Nguồn (`power`)

| Mã | Linh kiện | Model | Thông số chính | Chuẩn / giao tiếp | Nhà cung cấp | SL | Đơn giá (đ) | Thành tiền (đ) | Ghi chú |
|---|---|---|---|---|---|---:|---:|---:|---|
| P1 | Adapter nguồn | Adapter 5V2A | Vào 100–240 VAC 50/60 Hz, ra 5 VDC tối đa 2 A | Jack DC 5,5×2,1 mm, dương ở tâm | [IC Đây Rồi](https://icdayroi.com/adapter-5v2a) | 1 | 48.000 | 48.000 | Không tìm thấy bản 5 V 3 A jack 5,5×2,1 trong nước; 2 A vẫn đạt hệ số dự trữ 1,77 (mục Ngân sách công suất). Không cắm USB vào ESP32 khi đang cấp VIN 5 V |
| P2 | Jack nguồn DC bắt panel | DC-022B 5,5×2,1 mm | Chịu 30 V 3 A | Jack cái 5,5×2,1 mm, siết đai ốc panel | [IC Đây Rồi](https://icdayroi.com/jack-nguon-dc-022b-5-5-2-1mm) | 1 | 2.000 | 2.000 | Lắp mặt bên phải hộp điều khiển |
| P3 | Công tắc nguồn | KCD1-101 có dây sẵn | Công tắc bập bênh 2 chân, 250 VAC 6 A | Gài panel lỗ 21×15 mm | [IC Đây Rồi](https://icdayroi.com/cong-tac-co-day-san-kcd1-101) | 1 | 5.500 | 5.500 | Gài bằng ngàm nhựa, không dùng vít |
| P4 | Đế cầu chì | Đế cầu chì 5×20 mm | Ống chì 5×20 mm | Hàn nối tiếp dây +5 V, bọc co nhiệt | [IC Đây Rồi](https://icdayroi.com/de-cau-chi-5x20mm) | 1 | 2.000 | 2.000 | Đặt ngay sau jack DC |
| P5 | Cầu chì | T2AL250V (T2A 250 V) | Chậm, 2 A, 250 V, 5×20 mm | IEC 5×20 mm | [IC Đây Rồi](https://icdayroi.com/cau-chi-t2al250v-t2a-250v) | 1 | 2.000 | 2.000 | Lớp bảo vệ dự phòng chống cháy dây khi chập trong hộp; adapter 2 A tự ngắt quá dòng trước khi cầu chì đứt. Dòng đỉnh ~1,13 A < 2 A |
| P6 | Dây điện | Dây điện đơn mềm 0,5 mm | Lõi đồng mềm 0,5 mm², bán theo mét | — | [IC Đây Rồi](https://icdayroi.com/day-dien-don-mem-0-5mm) | 3 | 4.000 | 12.000 | 3 m cho nguồn và tín hiệu trong hộp |
| P7 | Tụ lọc nguồn R200 | Tụ hoá 1000UF10V (gói 5 cái) | 1000 µF, 10 V, điện phân nhôm | THT | [IC Đây Rồi](https://icdayroi.com/tu-hoa-1000uf10v) | 1 | 3.500 | 3.500 | Hàn sát chân VCC–GND của R200 để chống sụt áp làm ESP32 brownout khi R200 phát |
| P8 | Tụ gốm lọc nhiễu | Tụ gốm 100nF50V (gói 10 con) | 100 nF, 50 V | THT | [IC Đây Rồi](https://icdayroi.com/tu-gom-100nf50v-goi-10-con) | 1 | 1.000 | 1.000 | Mắc song song tụ P7 tại chân nguồn R200 |

### Cơ khí và vỏ (`mechanical`)

| Mã | Linh kiện | Model | Thông số chính | Chuẩn / giao tiếp | Nhà cung cấp | SL | Đơn giá (đ) | Thành tiền (đ) | Ghi chú |
|---|---|---|---|---|---|---:|---:|---:|---|
| M1 | Khoang đặt giỏ | Thùng Chữ Nhật 30 Duy Tân | Nhựa PP, ngoài 570×380×210 mm | — | [Nhựa Duy Tân (store.duytan.com)](https://store.duytan.com/products/thung-chu-nhat-30-duy-tan) | 1 | 150.000 | 150.000 | Lòng thùng là khoang giỏ, miệng thùng là cửa đặt giỏ |
| M2 | Hộp điều khiển | Hộp nhựa 158×90×65 mm | Nhựa trắng 158×90×65 mm | — | [IC Đây Rồi](https://icdayroi.com/hop-nhua-158x90x65mm) | 1 | 42.000 | 42.000 | Gắn ngoài thành trước thùng M1 |
| M3 | Băng keo nhôm che chắn sóng | Băng dính bạc bảo ôn 5 cm × 25 m | Lá nhôm + keo acrylic, 5 cm × 25 m | — | [Tổng Kho Keo Dán Saha](https://tongkhokeodan.com/bang-dinh-bac-bang-keo-bac-bao-on-5cm-x-25m/) | 1 | 40.000 | 40.000 | Dán kín 4 thành + đáy trong thùng (~0,54 m², ~11 m băng) |
| M4 | Trụ đồng M3 | Trụ đồng M3 đực–cái 12 mm | Đồng thau, ren M3, dài 12 mm | Ren hệ mét M3×0,5 | [IC Đây Rồi](https://icdayroi.com/tru-dong-duc-cai-12mm) | 8 | 1.200 | 9.600 | 4 trụ cho ESP32 trong hộp M2, 4 trụ cho R200 trong hộp M11 |
| M5 | Vít M3×10 | Ốc M3 dài 10 mm, inox (gói 20 cái) | M3×0,5, dài 10 mm, thép không gỉ | ISO 7045 (đầu tròn, rãnh chữ thập) | [IC Đây Rồi](https://icdayroi.com/oc-m3-dai-10mm-goi-20-cai) | 12 | 150 | 1.800 | Gói 20 cái 3.000 đ → 150 đ/cái; mua 1 gói |
| M6 | Vít M3×15 | Ốc M3 dài 15 mm, inox (gói 20 cái) | M3×0,5, dài 15 mm, thép không gỉ | ISO 7045 (đầu tròn, rãnh chữ thập) | [IC Đây Rồi](https://icdayroi.com/oc-m3-dai-15mm-goi-20-cai) | 6 | 150 | 900 | Gói 20 cái 3.000 đ → 150 đ/cái; mua 1 gói. 4 bắt hộp M2 vào thành trước thùng, 2 bắt hộp M11 xuống đáy thùng |
| M7 | Vít bắt anten M4×15 | Ốc lục giác M4 15 mm | M4×0,7, dài 15 mm, đầu trụ lục giác chìm | ISO 4762 | [IC Đây Rồi](https://icdayroi.com/oc-luc-giac-m4-15mm) | 4 | 1.000 | 4.000 | Giá lẻ 1.000 đ/cái. Dài 15 mm đủ cho tai anten + đáy thùng + đai ốc |
| M8 | Đai ốc M3 | Tán M3 (gói 10 con) | M3×0,5 | ISO 4032 | [IC Đây Rồi](https://icdayroi.com/tan-m3-goi-10-con) | 18 | 200 | 3.600 | Gói 10 con 2.000 đ → 200 đ/con; mua 2 gói. 4 cho LCD, 8 cho chân trụ đồng, 6 cho vít M3×15 |
| M9 | Đai ốc M4 | Tán M4 (gói 10 con) | M4×0,7 | ISO 4032 | [IC Đây Rồi](https://icdayroi.com/tan-m4-goi-10-con) | 4 | 400 | 1.600 | Gói 10 con 4.000 đ → 400 đ/con; mua 1 gói |
| M10 | Long đền M3 | Long đền M3 (gói 10 con) | Φ trong 3,2 mm | ISO 7089 | [IC Đây Rồi](https://icdayroi.com/long-den-m3-goi-10-con) | 10 | 200 | 2.000 | Gói 10 con 2.000 đ → 200 đ/con; mua 1 gói. 8 cho 4 vít M3×15 của hộp M2 (hai mặt thành), 2 dưới đáy thùng cho hộp M11 |
| M11 | Hộp đầu đọc R200 | Hộp nhựa 100×60×25 mm | Nhựa, 100×60×25 mm | — | [IC Đây Rồi](https://icdayroi.com/hop-nhua-100x60x25mm) | 1 | 12.000 | 12.000 | Đặt trên đáy khoang, giữa anten và thành trước, để cáp R3 20 cm đủ dài. Dây 5 V/GND/TX/RX đi xuyên thành trước lên hộp M2 |

### Tổng chi phí

| Hạng mục | Thành tiền (đ) |
|---|---:|
| **Tổng cộng** | **3.986.080** |

Tổng trên là giá linh kiện. Vít, đai ốc và tem bán theo gói, nên số tiền phải trả khi mua thực tế cao hơn vài nghìn đồng (ghi chú từng dòng).

## Giới hạn và rủi ro

- R200 (R1) và anten (R2) không bán trong nước; giá lấy từ trang niêm yết quốc tế và có thể đổi. Phí vận chuyển, thuế nhập khẩu chưa tính.
- Kích thước bắt vít của bo ESP32 và bo R200 lấy theo kích thước bo phổ biến; cần đo lại khi nhận hàng.
- R200 đặt trong hộp riêng (M11) ngay cạnh anten vì trong nước không có cáp RF dài hơn 20 cm; nếu mua được cáp IPEX→SMA 50 cm (suy hao ~1 dB) thì có thể dời R200 vào hộp điều khiển.
- Cấu hình vùng tần số và công suất của R200 phải được đặt bằng lệnh cấu hình trước khi đưa vào sử dụng, để tuân thủ Phụ lục 6.
