# Kiến trúc hệ thống – Smart Checkout (đề tài 51)

Tài liệu kiến trúc cuối kỳ. Mọi khẳng định ở đây đều trỏ tới file nguồn hoặc minh chứng trong repo.

## 1. Bốn tầng IoT

```mermaid
flowchart LR
  subgraph L1[Tầng 1 – Sensing / Physical]
    RFID[MFRC522<br/>đọc UID thẻ]
    IR[Nút IR<br/>mô phỏng cảm biến vật cản]
    BTN[Nút Confirm]
    LCD[LCD1602 I2C]
    LED[LED xanh / đỏ]
    BUZ[Buzzer]
  end
  subgraph L2[Tầng 2 – Network / Connectivity]
    ESP[ESP32 DevKit v1<br/>firmware w07<br/>Wi-Fi + MQTT client TLS 8883]
  end
  subgraph L3[Tầng 3 – Middleware]
    MQ[(MQTT Broker<br/>HiveMQ Cloud Serverless)]
    NR[Node-RED 4.1<br/>Product DB, giỏ hàng,<br/>rule R1–R6, log sự kiện]
  end
  subgraph L4[Tầng 4 – Application]
    DASH[Dashboard 2.0<br/>giỏ, tổng tiền, cảnh báo,<br/>hóa đơn, điều khiển từ xa]
  end
  RFID --> ESP
  IR --> ESP
  BTN --> ESP
  ESP --> LCD
  ESP --> LED
  ESP --> BUZ
  ESP -- "rfid / sensor / status (uplink)" --> MQ --> NR
  NR -- "cart / checkout / alert" --> MQ --> DASH
  DASH -- "Thanh toán / Xóa giỏ / Ping / Thử còi (downlink)" --> NR
  NR -- "display / command" --> MQ --> ESP
```

| Tầng | Thành phần | Nguồn trong repo |
|---|---|---|
| 1 – Sensing / Physical | Input: MFRC522, nút IR, nút Confirm · Output: LCD1602, LED xanh/đỏ, buzzer (mô phỏng Wokwi) | `firmware/diagram.json`, `docs/wiring.md` |
| 2 – Network / Connectivity | ESP32 DevKit v1 làm node điều khiển: Wi-Fi, MQTT client qua TLS 8883, tự kết nối lại, Last Will | `firmware/src/`, `docs/mqtt-topics.md` |
| 3 – Middleware | MQTT broker HiveMQ Cloud (TLS 8883, 3 credential theo vai trò) + Node-RED trong Docker (Product DB, giỏ hàng, rule, log) | `docs/setup-guide.md` mục 3, `middleware/`, `docs/node-red-flow.md` |
| 4 – Application | Node-RED Dashboard 2.0, bắt buộc đăng nhập | `docs/dashboard.md` |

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
  N->>N: validateEvent → applyScan (R1, R2)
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
  NV->>A: Bấm "Xóa giỏ" (hoặc test gửi request clear)
  A->>N: link-in clear-request (cùng node với topic request)
  N->>N: clearCart, ghi log CART_CLEARED
  N->>B: display CART_CLEARED + cart rỗng (retained)
  B->>D: display
  D->>NV: LCD "CART CLEARED", giỏ trên dashboard về 0
```

Nút **Thanh toán** và **Xóa giỏ** đi vào đúng các node logic mà thiết bị dùng, nên quy tắc nghiệp vụ chỉ nằm một chỗ. Nút **Ping thiết bị** và **Thử còi** gửi thẳng topic `command`. Minh chứng: `evidence/w08-dashboard.png`, `evidence/w08-dashboard-serial.log`.

## 4. Máy trạng thái

```mermaid
stateDiagram-v2
  [*] --> IDLE
  IDLE --> SCANNING: quét hàng hợp lệ đầu tiên
  SCANNING --> SCANNING: quét thêm hàng
  SCANNING --> SUCCESS: Confirm / Thanh toán
  SUCCESS --> IDLE: sau 3 s (giỏ đã reset)
  IDLE --> ERROR: thẻ lạ, quét trùng, IR hết giờ, giỏ rỗng
  SCANNING --> ERROR: thẻ lạ, quét trùng, IR hết giờ
  ERROR --> IDLE: sau 3 s (giỏ trống)
  ERROR --> SCANNING: sau 3 s (giỏ còn hàng)
  SCANNING --> IDLE: giỏ bỏ dở (R6) hoặc Xóa giỏ
```

Giỏ trong Node-RED chỉ lưu `IDLE`/`SCANNING`; `SUCCESS` và `ERROR` là trạng thái hiển thị trên thiết bị (LCD giữ theo `holdMs`). Chi tiết: `docs/node-red-flow.md`.

## 5. Sơ đồ triển khai

```mermaid
flowchart LR
  subgraph CLOUD[Cloud]
    WOK[Wokwi Cloud<br/>chạy firmware, gateway công cộng]
    HIVE[(HiveMQ Cloud Serverless)]
  end
  subgraph LAPTOP[Máy demo của nhóm]
    DOCKER[Docker: Node-RED 4.1.15<br/>127.0.0.1:1880]
    BROWSER[Trình duyệt: Dashboard]
    CLI[Wokwi CLI, script test]
  end
  WOK -- "MQTT TLS 8883 (Wokwi-GUEST)" --> HIVE
  DOCKER -- "MQTT TLS 8883" --> HIVE
  BROWSER -- "HTTP + socket.io, Basic auth" --> DOCKER
  CLI -- "chạy scenario, thu log" --> WOK
  CLI -- "mosquitto_pub/sub" --> HIVE
```

- Firmware được biên dịch trên máy rồi tải lên Wokwi Cloud mỗi lần chạy, nên **credential của thiết bị nằm trên cloud Wokwi** và phải đổi sau khi chấm (`docs/setup-guide.md` mục 3).
- Cổng 1880 chỉ mở trên `127.0.0.1`; chỉ **một máy** chạy Node-RED trong cả học kỳ, `scripts/middleware.sh` từ chối khởi động nếu phát hiện instance khác (`docs/node-red-flow.md`).

## 6. Quyết định thiết kế

| Quyết định | Lý do | Nguồn |
|---|---|---|
| Toàn bộ logic nghiệp vụ ở middleware, thiết bị là "thin edge" | Đúng phân tầng của hướng dẫn; đổi giá hay thêm sản phẩm chỉ sửa `products.json`, không nạp lại firmware; dashboard và thiết bị luôn thấy cùng một giỏ | `docs/node-red-flow.md`, `docs/weekly/week-05.md` |
| Logic thuần tách thành `checkout-core.cjs` | Kiểm thử tự động được mà không cần Node-RED hay Wokwi (26 unit test) | `middleware/node-red/data/lib/checkout-core.cjs` |
| Chống quét trùng đo bằng đồng hồ thiết bị (`ms`) | Độ trễ mạng không làm sai kết quả | `docs/test-cases.md` phần ghi chú |
| IR timeout đo bằng đồng hồ Node-RED, chờ 10 s | Timeout phải tự bắn khi không có tin nào tới; cộng 5 s dự phòng vì đo được tin quét tới muộn 5,2 s trong Wokwi | `docs/weekly/week-07.md` |
| MQTT bắt buộc TLS, 3 credential theo vai trò | Gói HiveMQ miễn phí không phân quyền theo topic; tách credential để đổi độc lập và biết ai publish | `docs/setup-guide.md` mục 3 |
| Trong các tin Node-RED gửi xuống chỉ `cart` là retained | Mở dashboard là thấy giỏ hiện tại; `display`/`alert` retained sẽ bị phát lại sai lúc. Ngoài ra thiết bị giữ `status` retained (kèm LWT) và Node-RED giữ `sys/middleware/status` retained | `docs/mqtt-topics.md` |
| Hai lớp bảo vệ trên thiết bị (E1, E2) | Khách phải biết ngay khi hệ thống không phản hồi, kể cả khi middleware chết | E1: `docs/test-cases.md` TC09; E2: `docs/node-red-flow.md` và `rejectOffline()` trong `firmware/src/main.cpp` |
| Cảm biến IR mô phỏng bằng nút nhấn | Wokwi không kích hoạt được PIR từ scenario | `docs/decisions/connectivity-spike.md` |

## 7. Tài liệu liên quan

- Sơ đồ nối dây: `docs/wiring.md`
- Hợp đồng MQTT: `docs/mqtt-topics.md`
- Flow và rule: `docs/node-red-flow.md`
- Dashboard: `docs/dashboard.md`
- Bảng test case: `docs/test-cases.md` · Kết quả test: `docs/test-report.md` · Kết quả E2E: `docs/e2e-results.md`
