Thiết kế bộ slide báo cáo cuối kỳ môn IoT bằng design system và bộ component slide sẵn có của tôi. Màu, font và bố cục chi tiết bạn tự quyết theo design system đó. Phần dưới là **nội dung** và **cách sắp xếp nội dung** cho từng slide. Giữ đúng mọi số liệu, tên linh kiện, tên topic và tên kỹ thuật; không tự thêm số liệu, không tự bịa tính năng.

## Bối cảnh

- **Đề tài 51 – Smart Checkout:** quầy thanh toán RFID. Nhân viên quét từng món hàng có gắn thẻ RFID, hệ thống tự tra giá, cộng giỏ hàng, khách bấm Confirm để thanh toán.
- **Nhóm N18:** Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú, Diệp Thái Khang. **GVHD:** ThS. Võ Hoàng Hải.
- **Ngôn ngữ:** tiếng Việt. Thuật ngữ kỹ thuật giữ tiếng Anh (MQTT, topic, firmware, broker, dashboard, UID, SKU…).
- **Khung trình bày bắt buộc của giảng viên:**
  1. **Kiến trúc IoT 4 tầng** của môn học: Sensing/Physical → Network/Connectivity → Middleware → Application, có cả luồng uplink và downlink.
  2. **Slide mẫu "System Design" gồm 3 phần:**
     - Part 1 · Device (ESP32): firmware và phần cứng.
     - Part 2 · MQTT services trên server: authentication, collect, control, keep_alive.
     - Part 3 · Web app: data representation, control GUI, data management, data analysis.
  3. **Danh sách thiết bị đầy đủ:** thông số, chuẩn, loại, nhà cung cấp, giá, kể cả nguồn, công tắc, số lượng và loại ốc vít.

  Bộ slide nối hai khung lại: 4 tầng là trục chính, nhãn Part 1/2/3 gắn lên đúng tầng tương ứng.
- **Lưu ý về nội dung:** bản trước bị giảng viên chê vì dùng DIP switch để "thêm hàng vào giỏ", không giống nghiệp vụ thật. Bản này quay về đúng nghiệp vụ quầy thu ngân: quét từng món. **Không** nhắc tới Uniqlo, UHF, DIP switch, đọc cả giỏ, thanh toán QR hay web phân tích.

## Nguyên tắc trình bày (tránh "AI slop")

- 9 slide chính, khoảng 35–40 giây mỗi slide. Ba slide phụ lục chỉ mở khi được hỏi.
- **Mỗi slide một ý.** Ảnh chụp thật hoặc sơ đồ là trọng tâm, chữ ngắn. Không quá 5 gạch đầu dòng mỗi khối, mỗi dòng không quá khoảng 12 từ.
- **Tránh:**
  - Câu khẩu hiệu chung chung ("giải pháp thông minh", "tối ưu trải nghiệm", "cách mạng hóa").
  - Icon trang trí không mang thông tin; emoji.
  - Nền gradient; thẻ (card) lồng nhau; khối "Key takeaways"; con số không có trong tài liệu này.
- Dùng đúng tên thật trên màn hình: chữ LCD đặt trong khung font đơn cách, ví dụ `CHECKOUT OK / TOTAL 27,000`.
- Mỗi slide có **speaker notes**, lấy đúng phần **Lời nói** bên dưới.
- Chỗ ghi **[ẢNH: tên-file.png]** là ảnh tôi đính kèm. Giữ nguyên tỉ lệ ảnh, không cắt mất chữ, thêm một dòng chú thích ngắn dưới ảnh.
- Nhãn "Part 1 / Part 2 / Part 3" và nhãn "Tầng 1–4" dùng cùng một kiểu nhận diện xuyên suốt, để người nghe thấy nhóm đi đúng khung của giảng viên.

---

## Slide 1 – Tiêu đề

- **Tiêu đề:** Smart Checkout – Quầy thanh toán RFID
- **Phụ đề:** Đề tài 51 · Nhóm N18 · Môn IoT
- **Thông tin:** 3 thành viên, GVHD ThS. Võ Hoàng Hải
- **Một dòng công nghệ:** ESP32 · MQTT (HiveMQ Cloud, TLS) · Node-RED · Neon PostgreSQL · Dashboard 2.0
- **Lời nói (~15 s):** "Nhóm N18 trình bày đề tài 51, quầy thanh toán RFID. Nhóm đi theo kiến trúc 4 tầng của môn học và 3 phần của slide mẫu System Design."

## Slide 2 – Bài toán và luồng nghiệp vụ

- **Tiêu đề:** Một lượt thanh toán tại quầy
- **Bố cục:** một dải 5 bước nằm ngang. Mỗi bước gồm tên ngắn, một dòng mô tả và chữ hiện trên LCD.
  1. **Quét món** – mỗi món có thẻ RFID; LCD `Coca Cola / TOTAL 10,000`
  2. **Cộng giỏ** – cùng món quét lại sau 2 s thì số lượng +1; LCD `Oreo / TOTAL 22,000`
  3. **Voucher (nếu có)** – quét thẻ voucher, giảm 10%; LCD `VOUCHER -3,000 / TOTAL 27,000`
  4. **Confirm** – khách bấm nút xác nhận; LCD `CHECKOUT OK / TOTAL 27,000`
  5. **Hóa đơn** – đơn lưu vào database, hóa đơn gửi Telegram, giỏ tự reset
- **Dòng dưới cùng (nhỏ):** Ngoài lệ: thẻ lạ, quét trùng, giỏ rỗng, có hàng mà không đọc được thẻ, bớt món, hủy giỏ.
- **Lời nói (~35 s):** "Nghiệp vụ giống quầy thu ngân thật: nhân viên quét từng món, mỗi món một thẻ RFID. Quét lại cùng món sau 2 giây thì số lượng tăng. Khách có voucher thì quét thẻ voucher. Bấm Confirm là thanh toán, đơn được lưu và hóa đơn gửi qua Telegram."

## Slide 3 – Kiến trúc 4 tầng

- **Tiêu đề:** Kiến trúc IoT 4 tầng
- **Bố cục:** sơ đồ chiếm phần lớn slide, **vẽ mới** từ trái sang phải thành 4 cột tầng. Mỗi cột có nhãn tầng và nhãn Part:
  - **Tầng 1 – Sensing/Physical · Part 1:**
    - Input: đầu đọc RFID MFRC522, cảm biến IR (mô phỏng bằng nút), nút Confirm.
    - Output: LCD 16×2, LED xanh/đỏ, còi.
  - **Tầng 2 – Network · Part 1/2:** ESP32 (Wi-Fi) ⇄ MQTT qua TLS cổng 8883 ⇄ broker HiveMQ Cloud.
  - **Tầng 3 – Middleware · Part 2:** Node-RED (Product DB, giỏ hàng, rule R1–R9, log) và Neon PostgreSQL (sản phẩm, đơn hàng, sự kiện).
  - **Tầng 4 – Application · Part 3:** Node-RED Dashboard 2.0 (giỏ hàng, cảnh báo, hóa đơn, điều khiển từ xa) và hóa đơn Telegram.
- **Hai mũi tên dài xuyên 4 tầng, khác màu:**
  - **Uplink:** quét thẻ / bấm nút → `rfid`, `sensor`, `status` → Node-RED → `cart`, `alert`, `checkout` → Dashboard.
  - **Downlink:** Dashboard (Thanh toán, Xóa giỏ, −1, Ping, Thử còi) → Node-RED → `display`, `command` → LCD/LED/còi.
- **Một dòng ghi chú:** ESP32 chỉ gửi UID và hiển thị kết quả; giá, giỏ hàng và mọi rule nằm ở Node-RED.
- **Lời nói (~40 s):** "Tầng 1 là đầu đọc RFID, nút và màn hình. ESP32 nối Wi-Fi và nói chuyện với broker HiveMQ bằng MQTT có TLS. Tầng 3 là Node-RED: tra sản phẩm, tính giỏ, chạy các rule tự động và lưu vào Neon. Tầng 4 là Dashboard. Luồng lên mang dữ liệu quét, luồng xuống mang lệnh hiển thị và lệnh điều khiển từ Dashboard."

## Slide 4 – Part 1 · Thiết bị: firmware và mô phỏng

- **Tiêu đề:** Part 1 · Thiết bị ESP32 – Firmware
- **Bố cục:** trái là ảnh mạch Wokwi (lớn); phải là 2 khối "Thu thập" và "Điều khiển"; góc dưới phải là ảnh LCD nhỏ.
- **[ẢNH: wokwi-circuit.png]** – Mạch mô phỏng Wokwi: ESP32, MFRC522, nút IR, nút Confirm, LCD 16×2 I2C, LED, còi.
- **Khối Thu thập (uplink):**
  - Đọc UID thẻ RFID, gửi lên topic `rfid`
  - Nút IR (thay cảm biến vật cản) → topic `sensor`
  - Bấm Confirm = thanh toán; giữ 1,5 s = xóa giỏ
- **Khối Điều khiển (downlink):**
  - Nhận `display`: 2 dòng LCD, LED xanh/đỏ, kiểu còi
  - Nhận `command`: ping, beep
  - Tự báo `NO RESPONSE` nếu server không trả lời sau 6 s
- **[ẢNH nhỏ: lcd-checkout-ok.png]** – LCD sau khi thanh toán: `CHECKOUT OK / TOTAL 27,000`
- **Lời nói (~35 s):** "Firmware chỉ làm hai việc. Thu thập: đọc UID thẻ, đọc nút IR và nút Confirm rồi gửi lên. Điều khiển: hiển thị đúng nội dung server gửi xuống trên LCD, đèn và còi. Thiết bị không lưu giá, nên đổi giá chỉ cần sửa database."

## Slide 5 – Part 1 · Phần cứng thật và BOM

- **Tiêu đề:** Part 1 · Phần cứng thật – BOM tóm tắt
- **Bố cục:** trái là bảng BOM theo nhóm; phải là bảng đấu nối chân ESP32; dưới cùng là hàng 3 con số.
- **Bảng BOM theo nhóm:**

| Nhóm | Linh kiện chính | Thành tiền |
|---|---|---:|
| Điều khiển | ESP32-WROOM-32 (NodeMCU-32, Wi-Fi 2,4 GHz) | 165.000 đ |
| Đọc thẻ | Module MFRC522 13,56 MHz (ISO/IEC 14443A, SPI) + tem/thẻ MIFARE Classic 1K | [CẦN ĐIỀN] |
| Cảm biến | Hồng ngoại E18-D80NK (3–80 cm) phát hiện hàng ở vùng quét | 42.000 đ |
| Hiển thị & báo hiệu | LCD1602 I2C, chuyển mức BSS138, LED, còi, transistor, nút Confirm Φ16 | 96.500 đ |
| Nguồn | Adapter 5 V 2 A, jack DC, công tắc KCD1, cầu chì T2A, dây, tụ lọc | 72.500 đ |
| Cơ khí | Hộp điều khiển 158×90×65 mm, trụ đồng, vít, đai ốc, long đền | 63.600 đ |

- **Bảng đấu nối (giống nhau trên Wokwi và mạch thật):**
  - MFRC522 (SPI): SS GPIO5, RST GPIO16, SCK 18, MISO 19, MOSI 23
  - LCD I2C: SDA 21, SCL 22
  - LED xanh/đỏ: GPIO25/26; còi: GPIO27
  - Nút Confirm: GPIO32; cảm biến IR: GPIO33
- **Ba con số:**
  - **[CẦN ĐIỀN] đ** tổng chi phí (439.600 đ chưa gồm đầu đọc và thẻ)
  - **16** con vít (M3×10: 12 · M3×15: 4)
  - **Adapter 5 V 2 A**
- **Lời nói (~35 s):** "Mạch thật dùng đúng các linh kiện trong mô phỏng: ESP32, đầu đọc MFRC522 13,56 MHz, cảm biến hồng ngoại, LCD, LED, còi và nút. Chân nối giống hệt Wokwi. Danh sách đầy đủ thông số, nhà cung cấp, giá và ốc vít nằm ở phụ lục."

## Slide 6 – Tầng 2 · Part 2: các dịch vụ MQTT

- **Tiêu đề:** Part 2 · MQTT services
- **Bố cục:** bảng 4 hàng theo đúng thứ tự slide mẫu, chiếm toàn slide.

| Dịch vụ (slide mẫu) | Topic | Hệ thống làm gì |
|---|---|---|
| (1) Authentication | — | Broker HiveMQ Cloud bắt buộc TLS cổng 8883. Mỗi vai trò (thiết bị, Node-RED, tester) một tài khoản riêng. Dashboard bắt đăng nhập |
| (2) Collect | `rfid`, `sensor` | Thiết bị gửi UID thẻ, sự kiện IR, Confirm và giữ Confirm. Node-RED kiểm tra định dạng từng bản tin trước khi xử lý |
| (3) Control | `display`, `command`, `request` | Node-RED gửi nội dung LCD/LED/còi; Dashboard gửi ping, thử còi, thanh toán, xóa giỏ, bớt một món |
| (4) keep_alive | `status` (retained) + Last Will | MQTT keepalive 15 s. Rớt mạng thì broker phát Last Will `online:false`, Dashboard báo thiết bị Offline và cảnh báo `DEVICE_OFFLINE` |

- **Dòng nhấn dưới bảng:** Topic dạng `smartcheckout/{deviceId}/{leaf}` · Chỉ `cart` và `status` là retained · Lệnh xuống thiết bị dùng QoS 1
- **Lời nói (~35 s):** "Bốn dịch vụ ánh xạ đúng slide mẫu. Xác thực ở mức broker: TLS và tài khoản riêng theo vai trò. Collect là dữ liệu quét đi lên. Control là lệnh hiển thị và lệnh từ Dashboard đi xuống. Keep_alive dựa trên keepalive và Last Will của MQTT, nên thiết bị mất điện là Dashboard biết ngay."

## Slide 7 – Tầng 3 · Middleware: rule tự động trên Node-RED

- **Tiêu đề:** Tầng 3 · Node-RED – Rule tự động
- **Bố cục:** trái là ảnh flow; phải là danh sách rule chia 2 nhóm.
- **[ẢNH: nodered-checkout-logic.png]** – Flow "Checkout logic": nạp Product DB, áp dụng quét, thanh toán, xóa giỏ, bớt món, hẹn giờ thẻ.
- **Rule có sẵn theo hướng dẫn đề tài:**
  - R1 Thẻ lạ → không thêm, đèn đỏ, cảnh báo `UNKNOWN_UID`
  - R2 Cùng thẻ trong 2 s → bỏ qua (`DUPLICATE`)
  - R3 Confirm khi giỏ rỗng → từ chối (`EMPTY CART`)
  - R4 IR thấy hàng mà không đọc được thẻ → `TAG NOT FOUND`
  - R5 Thiết bị offline → cảnh báo; R6 giỏ bỏ dở 5 phút → tự xóa
- **Rule bổ sung:**
  - R7 Thẻ quản lý → xóa giỏ tại quầy (`MANAGER CLEAR`)
  - R8 Voucher: mỗi giỏ một voucher, giỏ rỗng thì từ chối
  - R9 Bớt một món từ Dashboard (nút −1)
- **Dòng ghi chú:** Logic nghiệp vụ viết thành hàm thuần (`checkout-core.cjs`), có 61 unit test.
- **Lời nói (~40 s):** "Node-RED không chỉ chuyển tiếp dữ liệu. Sáu rule đầu theo đúng hướng dẫn đề tài: thẻ lạ, chống quét trùng, kiểm tra giỏ rỗng, hết giờ đọc thẻ, thiết bị offline và giỏ bỏ dở. Nhóm thêm thẻ quản lý, voucher và bớt món. Toàn bộ logic được tách ra để test tự động."

## Slide 8 – Tầng 4 · Part 3: Web app và dữ liệu

- **Tiêu đề:** Part 3 · Dashboard, dữ liệu và hóa đơn
- **Bố cục:** ảnh Dashboard lớn bên trái; bên phải là 4 khối ngắn đặt đúng 4 tên của slide mẫu; ảnh hóa đơn Telegram nhỏ ở góc.
- **[ẢNH: dashboard-cart.png]** – Dashboard khi đang có giỏ: 3 món, voucher GIAM10, tổng 27.000 đ, nút −1 từng dòng.
- **Data representation:** giỏ hàng, tạm tính, voucher, tổng tiền, trạng thái thiết bị, 10 cảnh báo gần nhất, lịch sử sự kiện
- **Control GUI:** Thanh toán, Xóa giỏ, −1 từng món, Ping thiết bị, Thử còi
- **Data management:** Neon PostgreSQL, schema `checkout` gồm 4 bảng: `products`, `orders`, `order_items`, `events`. Đổi giá trên database, không cần nạp lại firmware
- **Data analysis:** số đơn và doanh thu trong ngày, 10 đơn gần nhất, đọc từ Neon
- **[ẢNH nhỏ: telegram-receipt.png]** – Hóa đơn gửi qua Telegram sau mỗi lần thanh toán
- **Lời nói (~40 s):** "Dashboard là giao diện cho nhân viên: thấy giỏ hàng, cảnh báo, và điều khiển thiết bị từ xa. Dữ liệu sản phẩm, đơn hàng và sự kiện nằm trên Neon PostgreSQL, nên đổi giá chỉ cần sửa database. Mỗi đơn còn gửi hóa đơn qua Telegram."

## Slide 9 – Kết quả kiểm thử

- **Tiêu đề:** Kết quả
- **Bố cục:** trên là 3–4 con số lớn; dưới là ảnh Dashboard sau thanh toán; bên cạnh là bảng test ngắn.
- **Con số:**
  - **61** unit test · **22** test MQTT qua broker thật · **7** test đăng nhập Dashboard · **2** test database
  - **2/2** lần chạy end-to-end liên tiếp trên Wokwi đạt, **0** lần rớt kết nối
  - Độ trễ quét → LCD: trung vị khoảng **0,48 s** (đo trên đồng hồ thiết bị)
- **[ẢNH: dashboard-checkout.png]** – Sau khi bấm Confirm: hóa đơn mô phỏng, đơn mới và doanh thu trong ngày.
- **Bảng kịch bản end-to-end (1 lần chạy tự động):**
  - Coca + Oreo + Milk = 30.000 đ, quét trùng Oreo bị bỏ qua
  - Thẻ lạ bị từ chối, voucher → 27.000 đ, Confirm → 1 đơn trong database
  - Bớt món từ Dashboard, thẻ quản lý, giỏ rỗng, giữ Confirm, IR không có thẻ
- **Câu kết:** Đủ 4 tầng, có uplink và downlink, 9 rule tự động, chạy lặp lại ổn định.
- **Lời nói (~35 s):** "Toàn bộ kịch bản, từ quét hàng tới thanh toán và các tình huống lỗi, chạy tự động trên Wokwi qua broker và database thật, đạt hai lần liên tiếp. Nhóm xin cảm ơn thầy và các bạn."

---

## Phụ lục (không trình bày, chỉ mở khi được hỏi)

Thiết kế dạng bảng dày, chữ nhỏ, dễ tra. Không cần ảnh.

### A1 – BOM đầy đủ

**Cột:** Mã · Linh kiện · Model · Thông số chính · Chuẩn/Giao tiếp · Nhà cung cấp · SL · Đơn giá (đ)

| Mã | Linh kiện | Model | Thông số chính | Chuẩn/Giao tiếp | Nhà cung cấp | SL | Đơn giá |
|---|---|---|---|---|---|---:|---:|
| C1 | Bo vi điều khiển ESP32 | NodeMCU-32 38 chân Type-C (ESP32-WROOM-32, CP2102) | Dual-core 240 MHz, 4 MB flash, Wi-Fi 2,4 GHz | Wi-Fi 802.11 b/g/n; SPI/I2C | IC Đây Rồi | 1 | 165.000 |
| R1 | Module đầu đọc RFID | MFRC522 (RC522) | 13,56 MHz, 3,3 V, ~13–26 mA, đọc ≤ 5 cm | ISO/IEC 14443A, SPI | [CẦN ĐIỀN] | 1 | [CẦN ĐIỀN] |
| R2 | Tem/thẻ RFID cho sản phẩm | MIFARE Classic 1K (S50) | 13,56 MHz, 1 KB, UID 4 byte | ISO/IEC 14443A | [CẦN ĐIỀN] | [CẦN ĐIỀN] | [CẦN ĐIỀN] |
| S1 | Cảm biến hồng ngoại | E18-D80NK | 5 VDC, 3–80 cm, ~2 ms | NPN cực thu hở | IC Đây Rồi | 1 | 42.000 |
| U1 | LCD | LCD1602 I2C (PCF8574, 0x27) | 16×2, 5 V, đèn nền LED | I2C 100 kHz | IC Đây Rồi | 1 | 49.000 |
| U2 | Chuyển mức logic | BSS138 4 kênh | LV 1,8–3,3 V, HV 5 V | Hai chiều I2C | IC Đây Rồi | 1 | 9.000 |
| U3 | LED xanh 5 mm | gói 10 | Vf ~2,0 V, 20 mA | THT | IC Đây Rồi | 1 | 3.000 |
| U4 | LED đỏ 5 mm | gói 10 | Vf ~2,0 V, 20 mA | THT | IC Đây Rồi | 1 | 3.000 |
| U5 | Điện trở 220 Ω | 1/4 W 1% (gói 100) | 220 Ω | THT | IC Đây Rồi | 1 | 7.000 |
| U6 | Còi thụ động | Buzzer 12085 42R | 42 Ω, 3–12 V | PWM qua transistor | IC Đây Rồi | 1 | 3.000 |
| U7 | Transistor lái còi | S8050D TO-92 (gói 10) | NPN 1,5 A, 25 V | THT | IC Đây Rồi | 1 | 3.000 |
| U8 | Diode chống ngược | 1N4148 (gói 10) | 100 V, 450 mA | THT | IC Đây Rồi | 1 | 1.500 |
| U9 | Điện trở kéo lên 10 kΩ | 1/2 W 5% (gói 20) | 10 kΩ | THT | IC Đây Rồi | 1 | 5.000 |
| U10 | Nút Confirm | Nút kim loại Φ16 nhấn nhả | 1 tiếp điểm thường mở | Lỗ panel Φ16 | IC Đây Rồi | 1 | 13.000 |
| P1 | Adapter nguồn | 5 V 2 A | 100–240 VAC → 5 VDC 2 A | Jack 5,5×2,1 | IC Đây Rồi | 1 | 48.000 |
| P2 | Jack DC bắt panel | DC-022B | 30 V 3 A | 5,5×2,1 mm | IC Đây Rồi | 1 | 2.000 |
| P3 | Công tắc nguồn | KCD1-101 | 250 VAC 6 A, 2 chân | Lỗ 21×15 mm | IC Đây Rồi | 1 | 5.500 |
| P4 | Đế cầu chì | 5×20 mm | — | Hàn nối tiếp +5 V | IC Đây Rồi | 1 | 2.000 |
| P5 | Cầu chì | T2AL250V | Chậm 2 A, 250 V | IEC 5×20 mm | IC Đây Rồi | 1 | 2.000 |
| P6 | Dây điện | Dây đơn mềm 0,5 mm² | Lõi đồng | — | IC Đây Rồi | 3 m | 4.000 |
| P7 | Tụ gốm lọc nhiễu | 100 nF 50 V (gói 10) | — | THT | IC Đây Rồi | 1 | 1.000 |
| M1 | Hộp điều khiển | Hộp nhựa 158×90×65 mm | Nhựa trắng | — | IC Đây Rồi | 1 | 42.000 |
| M2 | Trụ đồng | M3 đực–cái 12 mm | Đồng thau | M3×0,5 | IC Đây Rồi | 12 | 1.200 |
| M3 | Vít M3×10 | Inox | Đầu tròn rãnh chữ thập | ISO 7045 | IC Đây Rồi | 12 | 150 |
| M4 | Vít M3×15 | Inox | Đầu tròn rãnh chữ thập | ISO 7045 | IC Đây Rồi | 4 | 150 |
| M5 | Đai ốc M3 | Tán M3 | M3×0,5 | ISO 4032 | IC Đây Rồi | 16 | 200 |
| M6 | Long đền M3 | Φ trong 3,2 mm | — | ISO 7089 | IC Đây Rồi | 8 | 200 |
| | **Tổng cộng** | | | | | | **439.600 đ + R1 + R2** |

### A2 – Ốc vít, nguồn và đấu nối

**Bảng vít:**

| Loại | Đầu vít | SL | Dùng để |
|---|---|---:|---|
| M3×10 | Tròn, rãnh chữ thập (ISO 7045) | 12 | Bắt LCD (4), ESP32 (4), MFRC522 (4) lên trụ đồng trong hộp |
| M3×15 | Tròn, rãnh chữ thập (ISO 7045) | 4 | Bắt hộp điều khiển xuống mặt quầy |

- Tổng 16 vít, 16 đai ốc M3, 8 long đền M3, 12 trụ đồng M3×12.
- **Nguồn:** adapter 5 V 2 A → jack DC → công tắc KCD1 → cầu chì T2A → ESP32 (VIN), LCD, cảm biến IR. MFRC522 lấy 3,3 V từ ESP32.
- **Đấu nối:** giống bảng ở Slide 5.

### A3 – MQTT topic và payload mẫu

| Topic | Chiều | Payload mẫu |
|---|---|---|
| `smartcheckout/checkout01/rfid` | ESP32 → Node-RED | `{"uid":"A1B2C3D4","seq":12,"ms":84211}` |
| `…/sensor` | ESP32 → Node-RED | `{"type":"button","value":"confirm"}` · `{"type":"ir","value":1}` |
| `…/status` | ESP32 → Node-RED (retained, Last Will) | `{"online":true,"fw":"final","rssi":-45}` / `{"online":false}` |
| `…/display` | Node-RED → ESP32 | `{"type":"PRODUCT_ADDED","line1":"Coca Cola","line2":"TOTAL 10,000","led":"green","beep":"ok"}` |
| `…/command` | Dashboard → ESP32 | `{"cmd":"ping"}` · `{"cmd":"beep"}` |
| `…/request` | Dashboard → Node-RED | `{"action":"checkout"}` · `{"action":"clear"}` · `{"action":"remove","sku":"SP001"}` |
| `…/cart` | Node-RED → Dashboard (retained) | `{"items":[…],"subtotal":30000,"discount":3000,"total":27000}` |
| `…/checkout` | Node-RED → Dashboard | `{"orderId":"ORD-20261112-0001","total":27000,"voucherCode":"GIAM10"}` |
| `…/alert` | Node-RED → Dashboard | `{"code":"UNKNOWN_UID","uid":"C0FFEE99"}` |

## Danh sách ảnh đính kèm

| File | Dùng ở |
|---|---|
| `wokwi-circuit.png` | Slide 4 |
| `lcd-checkout-ok.png` | Slide 4 |
| `nodered-checkout-logic.png` | Slide 7 |
| `dashboard-cart.png` | Slide 8 |
| `telegram-receipt.png` | Slide 8 |
| `dashboard-checkout.png` | Slide 9 |

Ảnh dự phòng, chỉ dùng nếu cần thêm: `nodered-ingest.png`, `nodered-dashboard.png`, `nodered-logging.png`, `nodered-extras.png`.
