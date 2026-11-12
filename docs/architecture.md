# Kiến trúc hệ thống – Smart Checkout (đề tài 51)

Tài liệu kiến trúc của sản phẩm cuối kỳ. Mọi khẳng định ở đây đều trỏ tới file nguồn hoặc tài liệu chi tiết trong repo.

## 1. Bốn tầng IoT

```mermaid
flowchart LR
  subgraph L1["Tầng 1 – Sensing / Physical"]
    RFID["MFRC522<br/>đọc UID thẻ"]
    IR["Nút IR<br/>mô phỏng cảm biến vật cản"]
    BTN["Nút Confirm<br/>nhấn: thanh toán, giữ 1,5 s: xóa giỏ"]
    LCD["LCD1602 I2C"]
    LED["LED xanh / đỏ"]
    BUZ["Buzzer"]
  end
  subgraph L2["Tầng 2 – Network / Connectivity"]
    ESP["ESP32 DevKit v1<br/>Wi-Fi + MQTT client TLS 8883"]
  end
  subgraph L3["Tầng 3 – Middleware"]
    MQ[("MQTT Broker<br/>HiveMQ Cloud Serverless")]
    NR["Node-RED 4.1<br/>Product DB, giỏ hàng,<br/>rule R1–R9, log sự kiện"]
    DB[("Neon PostgreSQL<br/>schema checkout")]
  end
  subgraph L4["Tầng 4 – Application"]
    DASH["Dashboard 2.0<br/>giỏ, tổng tiền, cảnh báo,<br/>hóa đơn, doanh thu, điều khiển"]
    TG["Telegram<br/>hóa đơn"]
  end
  RFID --> ESP
  IR --> ESP
  BTN --> ESP
  ESP --> LCD
  ESP --> LED
  ESP --> BUZ
  ESP -- "rfid / sensor / status (uplink)" --> MQ --> NR
  NR -- "cart / checkout / alert" --> MQ --> DASH
  DASH -- "Thanh toán / Xóa giỏ / -1 (downlink)" --> NR
  DASH -- "Ping / Thử còi" --> MQ
  NR -- "display / command" --> MQ --> ESP
  NR <-->|"Product DB, đơn hàng, log"| DB
  NR -- "hóa đơn" --> TG
```

| Tầng | Thành phần | Nguồn trong repo |
|---|---|---|
| 1 – Sensing / Physical | Input: MFRC522, nút IR, nút Confirm · Output: LCD1602, LED xanh/đỏ, buzzer (mô phỏng Wokwi) | `firmware/diagram.json`, [`wiring.md`](wiring.md) |
| 2 – Network / Connectivity | ESP32 DevKit v1 làm node điều khiển: Wi-Fi, SNTP, MQTT client qua TLS 8883, tự kết nối lại, Last Will | `firmware/src/`, [`mqtt-topics.md`](mqtt-topics.md) |
| 3 – Middleware | MQTT broker HiveMQ Cloud (TLS 8883, credential theo vai trò) + Node-RED trong Docker (Product DB, giỏ hàng, rule, log) + Neon PostgreSQL (Product DB, đơn hàng, log) | `middleware/`, `db/`, [`node-red-flow.md`](node-red-flow.md) |
| 4 – Application | Node-RED Dashboard 2.0, bắt buộc đăng nhập; hóa đơn gửi qua Telegram | [`dashboard.md`](dashboard.md) |

Cách xếp tầng theo sheet "Chuẩn kiến trúc 4 tầng" và dòng đề tài 51 trong file Excel của môn học: Tầng 2 là "ESP32 + Wi-Fi + MQTT", Tầng 3 là "MQTT Broker + Middleware/Automation engine". Hướng dẫn đề tài 51 xếp ESP32 ở Tầng 1; nhóm theo Excel vì đó là chuẩn dùng chung khi nghiệm thu.

## 2. Luồng uplink (quét hàng)

```mermaid
sequenceDiagram
  participant K as Khách
  participant D as ESP32 (Wokwi)
  participant B as HiveMQ Cloud
  participant N as Node-RED
  participant A as Dashboard
  K->>D: Đưa thẻ RFID qua đầu đọc
  D->>D: Chuẩn hóa UID, in TX|rfid|…|ms=…
  D->>B: publish smartcheckout/checkout01/rfid
  B->>N: rfid {uid, seq, ms, ts}
  N->>N: validateEvent rồi applyScan (R1, R2, R7, R8)
  N->>B: display (LCD), cart (retained), alert nếu có
  B->>D: display {line1, line2, led, beep, holdMs}
  D->>K: LCD "Coca Cola / TOTAL 10,000", LED xanh, beep
  B->>A: cart / alert → bảng giỏ, tổng tiền, cảnh báo
```

## 3. Luồng downlink (điều khiển từ ứng dụng)

```mermaid
sequenceDiagram
  participant NV as Nhân viên
  participant A as Dashboard
  participant N as Node-RED
  participant B as HiveMQ Cloud
  participant D as ESP32
  NV->>A: Bấm "-1" trên dòng Coca Cola
  A->>N: link remove-request (cùng node với request remove)
  N->>N: removeItem (R9), ghi log ITEM_REMOVED
  N->>B: display ITEM_REMOVED + cart mới (retained)
  B->>D: display
  D->>NV: LCD "REMOVED Coca Col / TOTAL 0"
  B->>A: cart → bảng giỏ cập nhật
```

Nút **Thanh toán**, **Xóa giỏ** và **-1** đi vào đúng các node logic mà thiết bị và topic `request` dùng, nên quy tắc nghiệp vụ chỉ nằm một chỗ. Nút **Ping thiết bị** và **Thử còi** gửi thẳng topic `command`. Kịch bản E2E kiểm chiều này bằng một `request remove` qua MQTT (`tests/e2e/remote-remove-after-checkout.mjs`), vào cùng node với nút "-1".

## 4. Máy trạng thái

```mermaid
stateDiagram-v2
  [*] --> IDLE
  IDLE --> SCANNING: quét sản phẩm hợp lệ đầu tiên
  SCANNING --> SCANNING: quét thêm hàng, áp voucher, bớt một món còn hàng
  SCANNING --> SUCCESS: Confirm hoặc Thanh toán
  SUCCESS --> IDLE: sau 3 s, giỏ đã reset
  IDLE --> ERROR: thẻ lạ, quét trùng, IR hết giờ, giỏ rỗng, voucher bị từ chối
  SCANNING --> ERROR: thẻ lạ, quét trùng, IR hết giờ, voucher thứ hai
  ERROR --> IDLE: sau 3 s nếu giỏ trống
  ERROR --> SCANNING: sau 3 s nếu giỏ còn hàng
  SCANNING --> IDLE: thẻ quản lý, giữ Confirm, Xóa giỏ, bớt món cuối, giỏ bỏ dở
```

Giỏ trong Node-RED chỉ lưu `IDLE`/`SCANNING`; `SUCCESS` và `ERROR` là trạng thái hiển thị trên thiết bị (LCD giữ theo `holdMs`). Điều kiện chi tiết của từng rule: [`node-red-flow.md`](node-red-flow.md).

## 5. Sơ đồ triển khai

```mermaid
flowchart LR
  subgraph CLOUD[Cloud]
    WOK["Wokwi Cloud<br/>chạy firmware, gateway công cộng"]
    HIVE[("HiveMQ Cloud Serverless")]
    NEON[("Neon PostgreSQL")]
    TAPI["Telegram Bot API"]
  end
  subgraph LAPTOP["Máy demo của nhóm"]
    DOCKER["Docker: Node-RED 4.1.15<br/>127.0.0.1:1880"]
    BROWSER["Trình duyệt: Dashboard"]
    CLI["Wokwi CLI, script test"]
  end
  WOK -- "MQTT TLS 8883 (Wokwi-GUEST)" --> HIVE
  DOCKER -- "MQTT TLS 8883" --> HIVE
  DOCKER -- "PostgreSQL TLS" --> NEON
  DOCKER -- "HTTPS" --> TAPI
  BROWSER -- "HTTP + socket.io, Basic auth" --> DOCKER
  CLI -- "chạy scenario, thu log" --> WOK
  CLI -- "mosquitto_pub/sub, test Node" --> HIVE
```

- Firmware được biên dịch trên máy rồi tải lên Wokwi Cloud mỗi lần chạy, nên **credential của thiết bị nằm trên cloud Wokwi** và phải đổi sau khi chấm ([`setup-guide.md`](setup-guide.md) mục 3).
- Cổng 1880 chỉ mở trên `127.0.0.1`; chỉ **một máy** chạy Node-RED trên cluster, `scripts/middleware.sh` từ chối khởi động nếu phát hiện instance khác.
- Neon và Telegram là tùy chọn: để trống `NEON_DATABASE_URL` hoặc hai biến `TELEGRAM_*` thì Node-RED chạy bằng `products.json`, context cục bộ và bỏ qua bước gửi hóa đơn.

## 6. Quyết định thiết kế

| Quyết định | Lý do | Nguồn |
|---|---|---|
| Toàn bộ logic nghiệp vụ ở middleware, thiết bị là "thin edge" | Đúng phân tầng của hướng dẫn; đổi giá, thêm sản phẩm hay voucher chỉ sửa Product DB, không nạp lại firmware; dashboard và thiết bị luôn thấy cùng một giỏ | [`node-red-flow.md`](node-red-flow.md) |
| Logic thuần tách thành `checkout-core.cjs` | Kiểm thử tự động được mà không cần Node-RED hay Wokwi | `middleware/node-red/data/lib/checkout-core.cjs`, `tests/unit/checkout-core.test.mjs` |
| Chống quét trùng đo bằng đồng hồ thiết bị (`ms`) | Độ trễ mạng không làm sai kết quả | [`node-red-flow.md`](node-red-flow.md) mục Các rule tự động |
| IR timeout đo bằng đồng hồ Node-RED, chờ 10 s | Timeout phải tự bắn khi không có tin nào tới; cộng 5 s dự phòng vì từng đo được tin quét tới muộn 5,2 s trong Wokwi | [`node-red-flow.md`](node-red-flow.md) |
| Thẻ quản lý, voucher và "-1" dùng chung đường đi với quét thẻ và `request` | Không thêm topic hay firmware mới: thẻ quản lý và voucher chỉ là một `kind` trong Product DB, "-1" là một `action` của `request` | `checkout-core.cjs` (`applyScan`, `removeItem`) |
| Neon PostgreSQL cho Product DB, đơn hàng và log, có dự phòng bằng file | Đơn hàng và doanh thu cần nằm ngoài máy demo và tra cứu được bằng SQL. Mục 16 của hướng dẫn khuyên chưa dùng database cloud phức tạp, nên nhóm giữ Neon ở mức tối thiểu: bốn bảng, ghi qua outbox bền vững, đọc lỗi thì dùng `products.json` và context cục bộ. Neon tắt hay ngủ thì luồng quét và thanh toán không đổi | `db/schema.sql`, `middleware/node-red/data/lib/neon-store.cjs` |
| MQTT bắt buộc TLS, credential theo vai trò | Gói HiveMQ miễn phí không phân quyền theo topic; tách credential để đổi độc lập và biết ai publish | [`setup-guide.md`](setup-guide.md) mục 3 |
| Trong các tin Node-RED gửi xuống chỉ `cart` là retained | Mở dashboard là thấy giỏ hiện tại; `display`/`alert` retained sẽ bị phát lại sai lúc. Ngoài ra thiết bị giữ `status` retained (kèm LWT) và Node-RED giữ `sys/middleware/status` retained | [`mqtt-topics.md`](mqtt-topics.md) |
| Hai lớp bảo vệ trên thiết bị (E1, E2) | Khách phải biết ngay khi hệ thống không phản hồi, kể cả khi middleware chết | `expectResponse()` và `rejectOffline()` trong `firmware/src/main.cpp` |
| Firmware nhường 10 ms mỗi vòng `loop()` | Vòng lặp bận làm Wokwi chạy chậm hơn thời gian thực khoảng 10 lần, và broker ngắt thiết bị vì keepalive đo theo thời gian thật | `loop()` trong `firmware/src/main.cpp` |
| SNTP hỏi ba server, hỏi lại mỗi 10 s khi chưa có giờ | TLS cần đồng hồ đúng; mất gói SNTP đầu tiên từng giữ thiết bị offline nhiều phút | `serviceWifiAndTime()` trong `firmware/src/mqtt_link.cpp` |
| Cảm biến IR mô phỏng bằng nút nhấn | Wokwi không kích hoạt được PIR từ scenario | [`wiring.md`](wiring.md) |

## 7. Tài liệu liên quan

- Sơ đồ nối dây: [`wiring.md`](wiring.md)
- Hợp đồng MQTT: [`mqtt-topics.md`](mqtt-topics.md)
- Flow, rule, Neon và Telegram: [`node-red-flow.md`](node-red-flow.md)
- Dashboard: [`dashboard.md`](dashboard.md)
- Bảng test case: [`test-cases.md`](test-cases.md) · Kết quả test: [`test-report.md`](test-report.md)
