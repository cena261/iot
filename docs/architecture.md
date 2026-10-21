# Kiến trúc bulk Smart Checkout

Sơ đồ ánh xạ 1:1 lên slide tham chiếu "Smart Hydroponic Farming — System Design". Bản SVG: [`presentation/architecture-n18.svg`](presentation/architecture-n18.svg), nguồn: [`presentation/architecture-n18.mmd`](presentation/architecture-n18.mmd).

```mermaid
flowchart LR
  subgraph P1["Part 1: Device (ESP32)"]
    SENS["Sensors: 6 tag selectors = UHF R200 output, Place Basket IR, Confirm button"]
    FW["Firmware: auth state machine, HMAC signing (device_auth.cpp, mqtt_link.cpp)"]
    ACT["Actuators: LCD1602, LED green/red, buzzer"]
    SENS --> FW
    FW --> ACT
  end
  subgraph BR["MQTT Broker (HiveMQ Cloud TLS)"]
    TA["authentication: smartcheckout/{id}/auth, auth_result"]
    TC["collect: inventory, sensor, rfid (signed mac)"]
    TK["control: mode, display, command"]
    TL["keep_alive: status every 20 s + LWT"]
  end
  subgraph P2["Part 2: MQTT services (Node-RED)"]
    AUTH["Authentication service: device-auth.cjs, device-registry.cjs"]
    COL["Collect service: inventory-core.cjs, bulk-orchestration.cjs"]
    CTL["Control service: canonical runtime projections"]
    KA["keep_alive service: presence 45 s, monotonic uptimeS"]
    DBW["DB writer + durable outbox: db-writer.cjs"]
  end
  subgraph P3["Part 3: Web server app"]
    NRD["Clients / dashboard: Node-RED Dashboard checkout + operations"]
    REP["Data representation: Next.js pages (web/)"]
    ANA["Data Analysis: analysis views with time_bucket"]
    QRY["Database Query: web/src/lib/queries.ts"]
  end
  subgraph DB["Database (Neon PostgreSQL + TimescaleDB)"]
    TBL[("orders, order_items, products, rfid_tags, devices")]
    HYP[("hypertables: tag_reads, device_heartbeat, device_events")]
  end
  FW -->|"1a auth (nonce, ts, HMAC)"| TA
  TA -->|"1b request"| AUTH
  AUTH -.->|"1b devices.enabled"| TBL
  AUTH -->|"1c auth_result PASS/FAIL (MAC)"| TA
  TA -->|"1d derive session KEY"| FW
  FW -->|"2a inventory/sensor + mac(KEY)"| TC
  TC -->|"2b verify + validate"| COL
  COL -->|"2b order, tag_reads, events"| DBW
  CTL -->|"3a mode / display / command"| TK
  TK -->|"3b render, LED, beep"| FW
  FW -->|"4a status online, uptimeS"| TL
  TL -->|"4b presence"| KA
  KA -->|"4b device_heartbeat"| DBW
  AUTH -->|"AUTH_PASS / AUTH_FAIL"| DBW
  DBW --> TBL
  DBW --> HYP
  COL --> NRD
  QRY --> TBL
  QRY --> HYP
  ANA --> QRY
  REP --> ANA
```

## Ánh xạ với slide tham chiếu

| Khối trên slide | Thành phần N18 | File / topic / bảng |
|---|---|---|
| Sensors | DIP switch 6 nấc = các món trong giỏ (đầu ra UHF R200 mô phỏng), nút Place Basket / IR, nút Confirm | `firmware/diagram.json`, `firmware/src/main.cpp`; phần cứng thật: [`hardware/bom.md`](hardware/bom.md) |
| Actuators | LCD1602 I²C, LED xanh/đỏ, còi | `firmware/src/main.cpp` (`showLocalMessage`, `setFeedback`) |
| Device | ESP32 + firmware có máy trạng thái xác thực và ký HMAC | `firmware/src/mqtt_link.cpp`, `firmware/src/device_auth.cpp` |
| authentication topics | Yêu cầu và kết quả xác thực (bước 1a–1d) | `smartcheckout/{id}/auth`, `smartcheckout/{id}/auth_result` |
| collect topics | Uplink có chữ ký `mac` (bước 2a) | `smartcheckout/{id}/inventory`, `sensor`, `rfid` |
| control topic | Downlink điều khiển (bước 3a–3b) | `smartcheckout/{id}/mode`, `display`, `command` |
| keep_alive topic | Status 20 s một lần + Last Will (bước 4a) | `smartcheckout/{id}/status` |
| Authentication service | Kiểm tra request, cấp khóa phiên, registry thiết bị | `middleware/node-red/data/lib/device-auth.cjs`, `device-registry.cjs`; bảng `devices` |
| Collect service | Kiểm chữ ký, kiểm dữ liệu, gom giỏ, tạo đơn | `inventory-core.cjs`, `bulk-orchestration.cjs` |
| Control service | Projection retained và lệnh xuống thiết bị | `bulk-orchestration.cjs` (`projections`, `display`, `command`) |
| keep_alive service | Presence 45 s, kiểm `uptimeS` tăng dần (bước 4b) | `bulk-orchestration.cjs`; bảng `device_heartbeat` |
| Data representation | Web app phân tích (5 trang) | `web/src/app/(app)/*` |
| Data Analysis | View phân tích dùng `time_bucket()` | `db/migrations/002_views.sql` (`v_revenue_hourly`, `v_top_products`, `v_basket_stats`, …) |
| Database Query | Truy vấn có tham số `$n` | `web/src/lib/queries.ts`, `scripts/db.sh` |
| Clients | Node-RED Dashboard (khách hàng, nhân viên) và trình duyệt web app | `http://127.0.0.1:1880/dashboard/*`, `http://127.0.0.1:3018` |
| Database | Neon PostgreSQL 18 + TimescaleDB 2.24 | `db/migrations/001_init.sql`; hypertable `tag_reads`, `device_heartbeat`, `device_events` |


Bốn tầng: perception (selector, IR, MFRC522), network (Wi-Fi/MQTT TLS), processing (Node-RED/canonical state/catalog), application (Dashboard/hóa đơn). Wokwi chỉ mô phỏng kết quả reader UHF/RAIN, không RF.

`checkout-core.cjs` giữ helper legacy/receipt và re-export `inventory-core.cjs`. Domain thuần trả một state mới cùng `baseRevision` và `baseEpoch`. `bulk-orchestration.cjs` đọc lại `deviceStates` khi commit; chỉ winner phát retained projections và tác động ngoài. Không còn runtime `global.carts` hay MQTT request mutation.

Mỗi mutation gắn bootId, connectionId, modeEpoch, sessionId và sequence. Hai cycle cùng tập EPC trong 5 s mới READY_TO_PAY. Năm tag chuẩn gom thành 4 dòng/5 chiếc/1.995.000 đ. Giá từ catalog. Unknown/unstable chuyển NEEDS_ATTENTION với giỏ rỗng. Ready hết hạn sau 120 s. Cart SCANNING legacy bỏ dở theo CART_IDLE_TIMEOUT_S.

Startup hủy payability/ack, chờ broker và thu retained numeric floors trong 2 s rồi bootstrap_rebase lên revision/epoch cao hơn. Fresh live status xác nhận đúng mode/epoch mới mở ingest. Retained status không xác nhận; LWT đúng boot/connection có thể hủy phiên. Broker reconnect hủy ack và phát ping để yêu cầu acknowledgement mới. Firmware heartbeat 20 s; middleware hết presence sau 45 s. Ping cùng connection không đổi giỏ.

Domain enum: IDLE, STABILIZING, READY_TO_PAY, NEEDS_ATTENTION, SCANNING, ABORTED. Presentation ưu tiên SYSTEM_LOADING → DEVICE_OFFLINE → MODE_SYNCING → SUCCESS → domain. CHECKOUT là trạng thái trình bày pending, không persisted authority.

Dashboard token ngẫu nhiên, single-use, TTL 120 s, tối đa 20/device, ràng buộc revision/epoch/session/boot/connection. Browser chỉ gửi action/token (mode với set_mode); server gắn CAS. Customer projection không có EPC/correlation nội bộ. Operations chứa diagnostics/history/revenue; cả hai chung Basic Auth.

Checkout lưu 100 kết quả gần nhất và dedup orderId. Telegram attempt được claim trước dispatch. Asynchronous localfilesystem flush có thể mất hoặc lặp external receipt nếu crash đúng cửa sổ; không bảo đảm exactly-once qua nhiều hệ thống. Uplink thiết bị được ký HMAC bằng khóa phiên ([quyết định](decisions/device-auth.md)); downlink chưa ký.

Đơn hàng, lượt đọc thẻ, heartbeat và sự kiện được ghi bất đồng bộ vào Neon qua outbox bền (`db-writer.cjs`); thanh toán không bao giờ chờ database. Bằng chứng live nằm trong `evidence/w09-*`. [Hợp đồng chuẩn](decisions/uniqlo-wokwi-bulk-checkout.md).
