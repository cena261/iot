Hãy thiết kế bộ slide báo cáo cuối kỳ môn IoT bằng bộ khung thiết kế (design system) sẵn có của tôi. Màu sắc, font, kiểu chữ và bố cục chi tiết do bạn quyết định theo design system đó. Dưới đây là **nội dung** và **cách tổ chức nội dung** cho từng slide. Hãy giữ đúng các số liệu, tên linh kiện và tên kỹ thuật, không tự thêm số liệu.

## Bối cảnh

- **Đề tài 51 – Smart Checkout:** quầy tự thanh toán bỏ cả giỏ hàng vào, hệ thống tự quét, giống quầy tự thanh toán RFID của Uniqlo.
- **Nhóm N18:** Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú, Diệp Thái Khang. **GVHD:** ThS. Võ Hoàng Hải.
- **Thời lượng:** 5 phút, không demo trực tiếp. Người trình bày nói theo hình chụp trên slide.
- **Yêu cầu của giảng viên:** trình bày đủ 3 phần của slide mẫu "Smart Hydroponic Farming – System Design":
  - Part 1: Device (ESP32), gồm firmware và thiết kế phần cứng;
  - Part 2: MQTT services trên server;
  - Part 3: Web server app.
  Ngoài ra phải liệt kê đầy đủ thiết bị: thông số, chuẩn, loại, nhà cung cấp, giá thị trường, kể cả nguồn, công tắc và số lượng, loại ốc vít.
- **Ngôn ngữ:** tiếng Việt. Thuật ngữ kỹ thuật giữ tiếng Anh (MQTT, topic, EPC, UHF, firmware…).

## Nguyên tắc nội dung

- 7 slide chính, khoảng 40 giây mỗi slide. Mỗi slide một ý chính, hình là trọng tâm, chữ ngắn.
- Ba slide Part (3–6) có cùng một nhãn nhận diện "Part 1 / Part 2 / Part 3", để người nghe thấy rõ nhóm đi đúng theo cấu trúc giảng viên yêu cầu.
- Phụ lục (A1–A3) không trình bày, chỉ mở khi giảng viên hỏi. Thiết kế phụ lục dạng bảng dày, dễ tra.
- Mỗi slide có ghi chú người nói (speaker notes), dùng đúng phần **Lời nói** bên dưới.
- Chỗ nào ghi **[ẢNH: …]** là ảnh tôi sẽ đính kèm. Hãy chừa khung ảnh đúng tỉ lệ và đặt chú thích ngắn dưới ảnh.

---

## Slide 1 – Tiêu đề

- **Tiêu đề:** Smart Checkout – Bỏ cả giỏ, tự quét như Uniqlo
- **Phụ đề:** Đề tài 51 · Nhóm N18 · Môn IoT
- **Thông tin:** 3 thành viên, GVHD ThS. Võ Hoàng Hải
- **Một dòng nhấn:** ESP32 · MQTT (HiveMQ Cloud) · Node-RED · Neon PostgreSQL + TimescaleDB
- **Lời nói (~20 s):** "Đề tài của nhóm là quầy tự thanh toán kiểu Uniqlo: khách đặt cả giỏ hàng vào, hệ thống tự đọc tất cả thẻ RFID cùng lúc, tính tiền và xác nhận thanh toán. Nhóm trình bày theo đúng 3 phần của slide mẫu."

## Slide 2 – Kiến trúc tổng thể

- **Tiêu đề:** Kiến trúc hệ thống theo mô hình 3 phần
- **Bố cục:** sơ đồ chiếm phần lớn slide; 3 nhãn Part 1 / Part 2 / Part 3 khoanh vùng đúng 3 khối của sơ đồ.
- **[ẢNH tham chiếu: `architecture-n18.png`]** Ảnh này rất chi tiết, có cả tên file code, nên chữ quá nhỏ để chiếu. Hãy **vẽ lại một sơ đồ rút gọn** theo đúng bố cục slide mẫu, từ trái sang phải:
  - **Khối Device (ESP32):**
    - trên: "Sensors: giỏ hàng thẻ UHF, cảm biến đặt giỏ, nút Confirm";
    - giữa: ESP32;
    - dưới: "Actuators: LCD, LED, còi".
  - **Khối MQTT Broker (HiveMQ Cloud, TLS):** 4 ô topic: authentication · collect · control · keep_alive.
  - **Khối Server (Node-RED):** 4 ô dịch vụ cùng tên, nằm ngang hàng với 4 ô topic.
  - **Khối Web + Database:** Dashboard (khách / nhân viên), Web phân tích, Database Neon PostgreSQL + TimescaleDB.
  - **Mũi tên giữa thiết bị và broker:**
    - (1a) gửi auth + chữ ký, (1d) nhận PASS/FAIL;
    - (2a) gửi danh sách thẻ + KEY;
    - (3b) nhận lệnh hiển thị;
    - (4a) gửi status mỗi 20 s.
  - **Mũi tên giữa broker và server:** (1b/1c), (2b), (3a), (4b), theo đúng slide mẫu.
  - Khoanh 3 vùng và gắn nhãn Part 1, Part 2, Part 3.
- **Ba ý ngắn bên cạnh hoặc dưới sơ đồ:**
  - Part 1 – Thiết bị: ESP32, giỏ hàng (thẻ UHF), cảm biến đặt giỏ, nút xác nhận, LCD/LED/còi
  - Part 2 – Dịch vụ MQTT: Node-RED xử lý xác thực, thu thập, điều khiển, keep_alive
  - Part 3 – Web: dashboard thanh toán realtime và web phân tích dữ liệu trên Neon
- **Lời nói (~30 s):** "Thiết bị ESP32 giao tiếp với server qua broker HiveMQ Cloud bằng MQTT có TLS. Node-RED chạy 4 dịch vụ MQTT giống slide mẫu. Dữ liệu lưu vào Neon PostgreSQL có TimescaleDB. Hai giao diện web: một cho khách thanh toán, một để phân tích."

## Slide 3 – Part 1 · Firmware ESP32

- **Tiêu đề:** Part 1 · Thiết bị – Firmware
- **Bố cục:** trái là ảnh mạch mô phỏng; phải là 2 khối "Collect task" và "Control task".
- **[ẢNH: mạch Wokwi – ESP32, DIP switch giỏ hàng, nút Place Basket, nút Confirm, LCD, LED, còi, MFRC522]**
- **Khối Collect task (thu thập):**
  - DIP switch 6 nấc = 6 món hàng có thẻ UHF; gạt ON = món nằm trong giỏ
  - Nút Place Basket (thay cảm biến hồng ngoại) chụp tập thẻ trong giỏ
  - Quét 2 vòng cách 300 ms, gửi danh sách EPC lên topic `inventory`
  - Nút Confirm gửi lệnh xác nhận thanh toán
- **Khối Control task (điều khiển):**
  - Nhận lệnh hiển thị từ server: LCD 16×2, LED xanh/đỏ, còi
  - Ví dụ LCD: `TOTAL 1995000 / PRESS CONFIRM` → `CHECKOUT OK`
- **[ẢNH nhỏ: 2 ảnh LCD cạnh nhau – "PRESS CONFIRM" và "CHECKOUT OK"]**
- **Dòng ghi chú nhỏ cuối slide:** Năng lượng: quầy cắm điện lưới và cần phản hồi tức thì, nên không dùng light sleep; Wi-Fi giữ chế độ modem-sleep mặc định của ESP32.
- **Lời nói (~40 s):** "Trên mô phỏng Wokwi, mỗi nấc DIP switch là một món có dán thẻ UHF. Gạt lên là món đang trong giỏ. Khách bấm Place Basket, ESP32 quét hai vòng để không sót thẻ rồi gửi danh sách mã EPC lên server. Server trả về tổng tiền, LCD nhắc bấm Confirm. Bấm Confirm thì quầy báo thanh toán thành công."

## Slide 4 – Part 1 · Thiết kế phần cứng thật

- **Tiêu đề:** Part 1 · Thiết bị – Phần cứng thật và BOM
- **Bố cục:** trái là bản vẽ hộp; phải là bảng tóm tắt BOM theo nhóm; dưới cùng là một hàng 3 con số lớn.
- **[ẢNH: bản vẽ vỏ hộp `enclosure.png` – khoang đặt giỏ lót nhôm, anten UHF ở đáy, hộp điều khiển, điểm bắt vít đánh số]**
- **Bảng tóm tắt BOM (6 dòng):**

| Nhóm | Linh kiện chính | Thành tiền |
|---|---|---:|
| Đọc thẻ UHF | Module R200 (EPC Gen2 / ISO 18000-6C, 26 dBm), anten 5 dBi phân cực tròn, cáp SMA, 10 tem UHF | 3.339.080 đ |
| Điều khiển | ESP32-WROOM-32 (NodeMCU-32, Wi-Fi 2,4 GHz) | 165.000 đ |
| Cảm biến | Hồng ngoại E18-D80NK (3–80 cm) phát hiện giỏ | 42.000 đ |
| Hiển thị & báo hiệu | LCD1602 I2C, mạch chuyển mức BSS138, LED, còi, nút Confirm Φ16 | 96.500 đ |
| Nguồn | Adapter 5 V 2 A, jack DC 5,5×2,1, công tắc KCD1, cầu chì T2A, tụ lọc | 76.000 đ |
| Cơ khí | Thùng PP 570×380×210 mm, hộp điều khiển, băng keo nhôm chắn sóng, vít, đai ốc, trụ đồng | 267.500 đ |

- **Ba con số lớn:**
  - **35** dòng vật tư
  - **3.986.080 đ** tổng chi phí
  - **22** con vít (M4×15: 4 · M3×15: 6 · M3×10: 12)
- **Dòng ghi chú nhỏ:** Băng tần UHF theo Thông tư 08/2021/TT-BTTTT: 918,4–923 MHz, ≤ 500 mW ERP. Nguồn: dòng đỉnh 1,13 A, adapter 2 A (dư 1,77 lần). Danh mục đầy đủ ở Phụ lục.
- **Lời nói (~45 s):** "Trên quầy thật, DIP switch được thay bằng đầu đọc UHF R200 và anten đặt dưới đáy khoang giỏ, thành khoang lót nhôm để chỉ đọc thẻ bên trong giỏ, giống Uniqlo. Tổng cộng 35 dòng vật tư, khoảng 4 triệu đồng, trong đó phần đọc thẻ chiếm phần lớn. Băng tần chọn đúng quy định Việt Nam. Danh sách đầy đủ thông số, nhà cung cấp, giá và 22 con vít nằm ở phụ lục."

## Slide 5 – Part 2 · Dịch vụ MQTT trên server

- **Tiêu đề:** Part 2 · MQTT services trên Node-RED
- **Bố cục:** bảng 4 hàng đi theo đúng thứ tự slide mẫu. Bên cạnh hoặc dưới bảng là ảnh luồng Node-RED nhỏ.

| Dịch vụ (slide mẫu) | Topic | Hệ thống làm gì |
|---|---|---|
| (1) Authentication | `auth` → `auth_result` | Thiết bị gửi chữ ký HMAC-SHA256; server kiểm tra rồi trả PASS/FAIL. Mọi gói sau đó đều được ký bằng khóa phiên, khóa không bao giờ gửi qua mạng (đây là "KEY" của slide mẫu) |
| (2) Collect | `inventory`, `sensor` | Nhận danh sách EPC 2 vòng, tra ra sản phẩm, gộp số lượng, tính tổng; nhận lệnh Confirm và tạo đơn |
| (3) Control | `display`, `mode`, `command` | Gửi nội dung LCD/LED/còi, chế độ BULK/LEGACY, lệnh ping/beep |
| (4) keep_alive | `status` + Last Will | Thiết bị báo sống mỗi 20 s; mất 45 s hoặc nhận Last Will thì báo offline và hủy giỏ đang dở |

- **[ẢNH: ảnh chụp flow Node-RED]**
- **Dòng nhấn:** Broker HiveMQ Cloud, TLS cổng 8883 · Thẻ lạ → từ chối cả giỏ · Mỗi lần xác nhận dùng một mã một lần, không trừ tiền hai lần
- **Lời nói (~45 s):** "Bốn dịch vụ ánh xạ đúng slide mẫu. Riêng phần xác thực, vì broker miễn phí không phân quyền theo topic, nhóm thêm chữ ký HMAC cho từng gói tin, nên ai có tài khoản broker cũng không giả được thiết bị. Keep_alive dùng bản tin status mỗi 20 giây cộng Last Will của MQTT."

## Slide 6 – Part 3 · Web server app

- **Tiêu đề:** Part 3 · Web app – hiển thị, điều khiển và phân tích
- **Bố cục:** 2 ảnh màn hình lớn cạnh nhau, mỗi ảnh có 2–3 gạch đầu dòng dưới.
- **[ẢNH 1: dashboard Node-RED trang khách hàng (giỏ hàng + tổng tiền + nút Xác nhận thanh toán) hoặc trang nhân viên]**
  - Data representation realtime: giỏ, tổng tiền, trạng thái thiết bị
  - Control GUI: đổi chế độ, ping, bíp, làm lại giỏ
- **[ẢNH 2: web phân tích – trang Tổng quan (doanh thu theo giờ, số đơn, số món mỗi giỏ)]**
  - Data management: Neon PostgreSQL 18 + TimescaleDB (hypertable cho lượt đọc thẻ, heartbeat, sự kiện)
  - Data analysis: doanh thu theo giờ, sản phẩm bán chạy, tỷ lệ thẻ lạ, sức khỏe thiết bị (RSSI)
- **Lời nói (~40 s):** "Phần web có hai giao diện. Dashboard Node-RED phục vụ quầy realtime và là giao diện điều khiển thiết bị. Web phân tích đọc dữ liệu đã lưu trên Neon có TimescaleDB, cho biết doanh thu theo giờ, món bán chạy và tình trạng thiết bị."

## Slide 7 – Kết quả và tổng kết

- **Tiêu đề:** Kết quả
- **Bố cục:** trên là dải 4 ảnh nhỏ theo thứ tự một lần thanh toán; dưới là 3–4 con số kết quả.
- **[ẢNH: dải 4 bước]**
  1. Gạt DIP: 5 món vào giỏ
  2. LCD `TOTAL 1995000 / PRESS CONFIRM`
  3. LCD `CHECKOUT OK`
  4. Đơn hiện trên web phân tích
- **Con số:**
  - Giỏ 5 món, 4 dòng sản phẩm, **1.995.000 đ** (2 áo AIRism gộp số lượng 2)
  - **137** test tự động pass (90 unit, 28 integration, 19 system)
  - Đủ **4/4** dịch vụ MQTT và **3/3** phần theo slide mẫu
- **Câu kết:** Thiết kế sẵn sàng chuyển từ mô phỏng sang phần cứng thật với BOM ~4 triệu đồng.
- **Lời nói (~40 s):** "Một lần thanh toán đi đủ vòng: gạt món vào giỏ, quét, xác nhận, và đơn hàng xuất hiện ngay trên web phân tích. Hệ thống có 137 test tự động. Cảm ơn thầy và các bạn đã lắng nghe."

---

## Phụ lục (không trình bày, mở khi được hỏi)

### A1–A2 – BOM đầy đủ (35 dòng, chia 2 slide)

- Bảng nhỏ, dày, dễ tra. **Cột:** Mã · Linh kiện · Model · Thông số chính · Chuẩn/Giao tiếp · Nhà cung cấp · SL · Đơn giá.
- **A1:** nhóm Điều khiển, Đọc thẻ, Cảm biến, Hiển thị (16 dòng).
- **A2:** nhóm Nguồn, Cơ khí (19 dòng).

| Mã | Linh kiện | Model | Thông số chính | Chuẩn/Giao tiếp | Nhà cung cấp | SL | Đơn giá |
|---|---|---|---|---|---|---:|---:|
| C1 | Bo vi điều khiển ESP32 | NodeMCU-32 38 chân Type-C (ESP32-WROOM-32, CP2102) | Dual-core 240 MHz, 4 MB flash, Wi-Fi 2,4 GHz | Wi-Fi 802.11 b/g/n; UART/I2C | IC Đây Rồi | 1 | 165.000 |
| R1 | Module đầu đọc UHF | R200 (MagicRF M100, 26 dBm) | 840–960 MHz, 19,5–26 dBm | EPCglobal Gen 2 / ISO 18000-6C, UART | Shenzhen Fonkan (Alibaba) | 1 | 1.486.560 |
| R2 | Anten UHF phân cực tròn | UHF 5 dBi RHCP IP67 | 5 dBi, VSWR ≤ 1,3, 145×145×20 mm | SMA female 50 Ω | rfidcard.com | 1 | 1.799.520 |
| R3 | Cáp nối anten | IPEX (U.FL) – SMA đực 20 cm | RF1.13, suy hao ~0,5 dB | U.FL ↔ SMA 50 Ω | Hshop | 1 | 18.000 |
| R4 | Tem nhãn UHF giấy | Inlay Impinj Monza / NXP UCODE | 860–960 MHz, EPC 96 bit | EPC Gen 2 / ISO 18000-6C | Trackify | 10 | 3.500 |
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
| P7 | Tụ lọc nguồn R200 | 1000 µF 10 V (gói 5) | Điện phân nhôm | THT | IC Đây Rồi | 1 | 3.500 |
| P8 | Tụ gốm lọc nhiễu | 100 nF 50 V (gói 10) | — | THT | IC Đây Rồi | 1 | 1.000 |
| M1 | Khoang đặt giỏ | Thùng Chữ Nhật 30 Duy Tân | PP, 570×380×210 mm | — | Nhựa Duy Tân | 1 | 150.000 |
| M2 | Hộp điều khiển | Hộp nhựa 158×90×65 mm | Nhựa trắng | — | IC Đây Rồi | 1 | 42.000 |
| M3 | Băng keo nhôm chắn sóng | 5 cm × 25 m | Lá nhôm + keo acrylic | — | Saha | 1 | 40.000 |
| M4 | Trụ đồng | M3 đực–cái 12 mm | Đồng thau | M3×0,5 | IC Đây Rồi | 8 | 1.200 |
| M5 | Vít M3×10 | Inox | Đầu tròn rãnh chữ thập | ISO 7045 | IC Đây Rồi | 12 | 150 |
| M6 | Vít M3×15 | Inox | Đầu tròn rãnh chữ thập | ISO 7045 | IC Đây Rồi | 6 | 150 |
| M7 | Vít bắt anten M4×15 | Lục giác chìm | M4×0,7 | ISO 4762 | IC Đây Rồi | 4 | 1.000 |
| M8 | Đai ốc M3 | Tán M3 | M3×0,5 | ISO 4032 | IC Đây Rồi | 18 | 200 |
| M9 | Đai ốc M4 | Tán M4 | M4×0,7 | ISO 4032 | IC Đây Rồi | 4 | 400 |
| M10 | Long đền M3 | Φ trong 3,2 mm | — | ISO 7089 | IC Đây Rồi | 10 | 200 |
| M11 | Hộp đầu đọc R200 | Hộp nhựa 100×60×25 mm | Nhựa | — | IC Đây Rồi | 1 | 12.000 |
| | **Tổng cộng** | | | | | | **3.986.080 đ** |

### A3 – Ốc vít và đấu nối

**Bảng vít (khớp với các điểm đánh số trên bản vẽ hộp):**

| Loại ốc | Đầu ốc | SL | Dùng để |
|---|---|---:|---|
| M4×15 | Trụ lục giác chìm (ISO 4762) | 4 | Bắt anten xuyên đáy thùng |
| M3×15 | Tròn, rãnh chữ thập (ISO 7045) | 6 | Bắt hộp R200 xuống đáy thùng (2), hộp điều khiển vào thành thùng (4) |
| M3×10 | Tròn, rãnh chữ thập (ISO 7045) | 12 | Bắt LCD (4), ESP32 (4), R200 (4) vào trụ đồng |

- Tổng 22 vít, 18 đai ốc M3, 4 đai ốc M4, 10 long đền M3, 8 trụ đồng M3×12.

**Đấu nối ESP32 (giống nhau trên Wokwi và quầy thật):**
- LCD SDA/SCL: GPIO23/22, qua mạch chuyển mức
- LED xanh/đỏ: GPIO16/4
- Còi: GPIO2, qua transistor S8050
- Nút Confirm: GPIO17
- Cảm biến giỏ: GPIO13
- R200 (UART2): GPIO32/33. Trong Wokwi, vị trí này là DIP switch giả lập kết quả đọc.
