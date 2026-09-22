# Node-RED flow – Middleware tầng 3

Từ tuần 5, Node-RED là "bộ não" của hệ thống: tra cứu sản phẩm, giữ giỏ hàng, chạy các rule tự động, tạo đơn và ghi log. ESP32 chỉ đọc input, gửi sự kiện và hiển thị những gì Node-RED gửi xuống (thin edge).

- Flow: `middleware/node-red/data/flows.json` (credential: `flows_cred.json`, chỉ chứa placeholder `${HIVEMQ_NODERED_USER}` / `${HIVEMQ_NODERED_PASS}`).
- Logic thuần: `middleware/node-red/data/lib/checkout-core.cjs`, được unit test trong `tests/unit/checkout-core.test.mjs`.
- Product DB: `middleware/node-red/data/products.json`.
- Chạy: `./scripts/middleware.sh up`, editor tại <http://127.0.0.1:1880> (bắt buộc đăng nhập).

## Luồng tổng quát

```mermaid
flowchart LR
  subgraph Ingest
    R[mqtt in +/rfid] --> V[validate + route]
    S[mqtt in +/sensor] --> V
    Q[mqtt in +/request] --> V
    ST[mqtt in +/status] --> D[device online/offline R5]
    D -- DEVICE_OFFLINE --> AL[mqtt out: alert]
  end
  subgraph Checkout logic
    P[inject once → products.json → global.products]
    V -- scan --> SC[apply scan]
    V -- checkout-request --> CO[apply checkout]
    V -- clear-request --> CL[clear cart]
    SC --> OUT[mqtt out: display / cart / checkout / alert]
    CO --> OUT
    CL --> OUT
    V -- ir-detected --> ARM[per-device timer]
    ARM --> TR[trigger 10 s R4]
    SC --> CAN[cancel tag timer]
    CO --> CAN
    CL --> CAN
    CAN -. reset .-> TR
    TR --> TT[tag timeout] --> OUT
    INJ[inject every 10 s] --> AB[abandoned carts R6] --> OUT
    AB --> CAN
    BS[status of mqtt out] --> SYS[announce instance → sys status]
  end
  subgraph Logging
    LOG[log line] --> F[/data/logs/events.jsonl/]
    LOG --> H[(global.history, 50 dòng/thiết bị)]
  end
  V -. rejected / IR .-> LOG
  D -.-> LOG
  SC -.-> LOG
  CO -.-> LOG
  CL -.-> LOG
  TT -.-> LOG
  AB -.-> LOG
```

Tab thứ tư "Dashboard" (tuần 6) được mô tả trong `docs/dashboard.md`.

## Ảnh flow trong editor

Bốn tab thật trong Node-RED editor (<http://127.0.0.1:1880>), chụp ở tuần 9:

| Tab | Ảnh | Nội dung chính |
|---|---|---|
| Ingest | ![Tab Ingest](../evidence/w09-flow-ingest.png) | 4 node `mqtt in`, `validate + route`, nhánh trạng thái thiết bị (R5) |
| Checkout logic | ![Tab Checkout logic](../evidence/w09-flow-logic.png) | Product DB, `apply scan`, `apply checkout`, `clear cart`, timer R4, bộ lập lịch R6, `mqtt out` |
| Logging | ![Tab Logging](../evidence/w09-flow-logging.png) | `log line` → `events.jsonl` và `global.history` |
| Dashboard | ![Tab Dashboard](../evidence/w09-flow-dashboard.png) | Các node dashboard và 4 nút điều khiển (xem `docs/dashboard.md`) |

Ảnh chỉ để đối chiếu; nguồn sự thật vẫn là `middleware/node-red/data/flows.json`.

## Từng nhóm node

| Tab | Node | Việc làm |
|---|---|---|
| Ingest | `mqtt in` `smartcheckout/+/rfid`, `+/sensor`, `+/request` (QoS 1) | Nhận sự kiện từ thiết bị và từ dashboard/test |
| Ingest | `validate + route` | Parse JSON, gọi `validateEvent` (topic đúng dạng, không phải `sys`, UID 8–14 ký tự hex viết hoa, `deviceId` trong payload khớp topic, `type`/`action` hợp lệ). Tin **retained** bị bỏ qua để không xử lý lại khi kết nối lại. Phân luồng: quét thẻ → `scan`; nút Confirm hoặc `request checkout` → `checkout-request`; `request clear` → `clear-request`; IR = 1 → `ir-detected` (bật timer R4); mọi sự kiện IR và tin bị từ chối được ghi log |
| Ingest | `mqtt in` `smartcheckout/+/status` → `device online/offline (R5)` → `mqtt out` alert | Ghi nhận online/offline (kể cả LWT) vào `global.deviceOnline` (bộ nhớ); theo bảng R5 gửi `alert` `DEVICE_OFFLINE` và ghi log; uptime giảm thì xóa mốc chống trùng |
| Checkout logic | `load Product DB` → `products.json` → `json` → `global.products` | Nạp Product DB một lần khi khởi động |
| Checkout logic | `apply scan` | Rule 1 (UID lạ) và Rule 2 (quét trùng), cập nhật giỏ, gửi `display`, `cart` (retained) và `alert` |
| Checkout logic | `apply checkout` | Rule 3 (kiểm tra checkout): giỏ rỗng → từ chối + cảnh báo; có hàng → cấp mã đơn, gửi `checkout`, reset giỏ |
| Checkout logic | `clear cart` | Xóa giỏ theo yêu cầu (nút Clear Cart của dashboard ở tuần 6, hoặc script test) |
| Checkout logic | `per-device timer` → `trigger` 10 s → `tag timeout (R4)` | IR = 1 bật timer riêng cho từng thiết bị (bỏ qua nếu thiết bị vừa đọc thẻ trong 5 s trước đó); hết giờ thì gửi `display` `TAG_TIMEOUT` + `alert` |
| Checkout logic | `cancel tag timer` | Quét thẻ hợp lệ, thanh toán, xóa giỏ hoặc giỏ bị bỏ dở đều hủy timer R4 của thiết bị đó |
| Checkout logic | `every 10 s` → `abandoned carts (R6)` | Bộ lập lịch: giỏ `SCANNING` không hoạt động quá `CART_IDLE_TIMEOUT_S` (tối thiểu 10 s) thì xóa, gửi `CART_ABANDONED` |
| Checkout logic | `mqtt out` | Một node gửi mọi tin xuống; topic, QoS, retain lấy từ từng `msg`. Chỉ `cart` là retained |
| Checkout logic | `broker status` → `announce instance` | Khi kết nối broker thành công, gửi retained `{"online":true,"instance":…,"host":…}` lên `smartcheckout/sys/middleware/status` |
| Logging | `log line` → `events.jsonl` | Mỗi sự kiện một dòng JSON `{ts, deviceId, event, …}` trong `/data/logs/events.jsonl`, đồng thời giữ 50 dòng gần nhất mỗi thiết bị trong `global.history` |

## Các rule tự động

| Rule | Điều kiện | Kết quả | Hiển thị trên LCD |
|---|---|---|---|
| R1 – Unknown RFID | UID không có trong Product DB | Không thêm vào giỏ, tổng không đổi; `alert` `UNKNOWN_UID` (warning) | `UNKNOWN ITEM` / tổng hiện tại, LED đỏ, beep lỗi, 3 s |
| R2 – Chống quét trùng | Cùng UID trên cùng thiết bị, cách lần được chấp nhận trước **< 2000 ms theo đồng hồ thiết bị** (`payload.ms`) | Bỏ qua; `alert` `DUPLICATE_SCAN` (info). Lượt bị chặn **không** làm mới mốc thời gian | `DUPLICATE` / tổng hiện tại, LED đỏ, 3 s |
| R3 – Checkout validation | Nút Confirm hoặc `request checkout` | Giỏ rỗng → `alert` `EMPTY_CART`; có hàng → mã đơn `ORD-YYYYMMDD-NNNN`, tin `checkout`, reset giỏ và mốc chống trùng | `EMPTY CART` hoặc `CHECKOUT OK` / `TOTAL …`, 3 s |
| R4 – Tag timeout (tuần 7) | IR báo có hàng (`sensor ir=1`) mà không có thẻ hợp lệ nào của cùng thiết bị trong **5 s**; timer của Node-RED chờ **10 s** (5 s rule + 5 s dự phòng độ trễ mạng) | `alert` `TAG_TIMEOUT` (warning); quét thẻ kịp thì hủy timer | `TAG NOT FOUND` / `SCAN AGAIN`, LED đỏ, 3 s |
| R5 – Thiết bị offline (tuần 7) | Tin `status` **live** `online:false` (LWT) | `alert` `DEVICE_OFFLINE`; tin retained (khi Node-RED khởi động lại) chỉ cập nhật trạng thái; online lại sau offline chỉ ghi log `DEVICE_ONLINE` | Dashboard: Thiết bị Offline |
| R6 – Giỏ bỏ dở (tuần 7) | Bộ lập lịch 10 s/lần: giỏ `SCANNING` không có hoạt động trong `CART_IDLE_TIMEOUT_S` (mặc định 300 s) | Xóa giỏ, `alert` `CART_ABANDONED` (info) | `CART CLEARED`, 1,5 s |
| Thêm sản phẩm (luồng thường, không phải rule) | UID hợp lệ, không trùng | Tăng số lượng, tính lại tổng | Tên sản phẩm / `TOTAL 22,000` giữ 10 s để tổng tiền nằm trên màn hình giữa các lần quét; LED xanh chỉ sáng tối đa 1 s (từ tuần 6) |

Dùng đồng hồ thiết bị (`millis()` lúc quét) thay vì giờ nhận của Node-RED giúp kết quả không đổi khi mạng chậm: hai lần quét cách nhau 300 ms trên thiết bị vẫn là quét trùng, dù đến Node-RED cách nhau 2 s. Nếu thiếu `ms`, Node-RED mới dùng giờ nhận của mình.

R4 thì khác: timeout phải tự "bắn" khi **không** có tin nào tới, nên nó đo bằng giờ của Node-RED (node `trigger`, mỗi thiết bị một timer theo `msg.topic`, tin thẻ hợp lệ gửi `reset`). Trong Wokwi đo được tin quét thẻ tới Node-RED muộn 5,2 s dù thiết bị đọc thẻ chỉ 1 s sau IR, nên timer chờ 10 s thay vì 5 s để không báo sai.

Bảng R5 (`deviceStatusEvent(trước, status, retained)`):

| Trạng thái trước | Tin mới | Retained? | Kết quả |
|---|---|---|---|
| bất kỳ | bất kỳ | có | chỉ ghi nhận, không cảnh báo |
| online hoặc chưa biết | `online:false` | không | `DEVICE_OFFLINE` (cảnh báo) |
| offline | `online:false` | không | không có gì |
| offline | `online:true` | không | `DEVICE_ONLINE` (chỉ log) |
| online hoặc chưa biết | `online:true` | không | không có gì (lần đầu online không phải "phục hồi") |

Ngoài ra, thiết bị phía ESP32 có hai lớp bảo vệ: **E1** – gửi `rfid`/Confirm mà 6 s không có `display` thì LCD `NO RESPONSE / CHECK SERVER` (middleware tắt); **E2** – mất MQTT thì quét thẻ bị từ chối ngay (`OFFLINE / PLEASE WAIT`).

## Máy trạng thái (đối chiếu mục 8 của hướng dẫn)

```mermaid
stateDiagram-v2
  [*] --> IDLE
  IDLE --> SCANNING: quét hàng hợp lệ đầu tiên
  SCANNING --> SCANNING: quét thêm hàng
  SCANNING --> SUCCESS: Confirm / Thanh toán
  SUCCESS --> IDLE: sau 3 s (giỏ đã reset)
  IDLE --> ERROR: thẻ lạ, quét trùng, tag timeout, giỏ rỗng
  SCANNING --> ERROR: thẻ lạ, quét trùng, tag timeout
  ERROR --> IDLE: sau 3 s (nếu giỏ trống)
  ERROR --> SCANNING: sau 3 s (nếu giỏ còn hàng)
  SCANNING --> IDLE: giỏ bỏ dở (R6) hoặc Xóa giỏ
```

Giỏ trong Node-RED chỉ lưu `IDLE`/`SCANNING`; `SUCCESS` và `ERROR` là trạng thái **hiển thị** trên thiết bị (LCD giữ theo `holdMs` rồi quay về màn hình chờ).

## Trạng thái (state)

| Biến | Store | Nội dung |
|---|---|---|
| `global.carts[deviceId]` | `localfilesystem` (ghi xuống đĩa mỗi 1 s, giữ qua khởi động lại) | `{ items: {sku: {sku, name, price, qty}}, state: 'IDLE'|'SCANNING', lastScan: {uid: deviceMs}, updatedAt }` |
| `global.orderSeq` | `localfilesystem` | `{date: 'YYYYMMDD', n}` – số thứ tự đơn trong ngày (giờ Việt Nam) |
| `global.products` | `localfilesystem` | Product DB nạp từ `products.json` |
| `global.history[deviceId]` | `memory` | 50 sự kiện gần nhất |
| `global.deviceOnline[deviceId]` | `memory` | thiết bị đang online hay không |
| `global.deviceUptime[deviceId]` | `memory` | `uptimeS` gần nhất; uptime giảm (thiết bị khởi động lại) thì mốc chống quét trùng của thiết bị đó được xóa, vì `millis()` đã chạy lại từ 0 |

## Vì sao logic nằm ở middleware

- Đúng phân tầng của hướng dẫn: ESP32 chỉ cần biết UID, không cần giá; đổi giá hay thêm sản phẩm chỉ sửa `products.json`, không phải nạp lại firmware.
- Một nơi giữ giỏ hàng nên dashboard (tuần 6) và thiết bị luôn thấy cùng một tổng tiền.
- Logic viết thành hàm thuần trong `checkout-core.cjs` nên kiểm thử tự động được mà không cần Node-RED hay Wokwi.
- Khi mất kết nối, thiết bị không tự ghi nhận hàng: màn hình báo `OFFLINE / PLEASE WAIT`, LED đỏ, và khách quét lại khi có mạng (`SCAN_REJECTED|reason=offline|`).

## Giới hạn đã biết

- Trạng thái được ghi xuống đĩa mỗi 1 giây: nếu container bị tắt đột ngột ngay trong giây đó sau một lần checkout, lần checkout kế tiếp có thể cấp lại cùng số đơn.
- Quét thẻ khi Product DB chưa nạp xong: thiết bị nhận `SYSTEM LOADING / PLEASE RESCAN` và log ghi `SCAN_REJECTED`. Nếu `products.json` bị lỗi cú pháp, Node-RED giữ danh mục đã nạp lần trước.
- Nếu MQTT vẫn kết nối nhưng Node-RED đang tắt, thiết bị tự báo `NO RESPONSE / CHECK SERVER` sau 6 s (E1, từ tuần 7); màn hình `OFFLINE` chỉ xuất hiện khi mất kết nối MQTT. Nếu MQTT rớt trong lúc đang chờ phản hồi, màn hình `NO RESPONSE` có thể hiện sau màn hình `OFFLINE`.
- R4 đo bằng giờ Node-RED nên cảnh báo `TAG_TIMEOUT` hiện sau khoảng 10 s; nếu độ trễ mạng vượt quá 5 s dự phòng thì vẫn có thể báo sai.
- Nếu thiết bị rớt mạng đúng lúc Node-RED cũng mất kết nối broker, LWT chỉ được nhận lại dưới dạng retained nên không có cảnh báo `DEVICE_OFFLINE` (dashboard vẫn hiện Offline).
- Thời gian trong log và tin MQTT là UTC (`...Z`); mã đơn dùng ngày theo giờ Việt Nam.

## Bảo mật và vận hành

- Cổng editor chỉ mở trên `127.0.0.1`, bắt buộc đăng nhập (`settings.js` dừng khởi động nếu thiếu `NODE_RED_ADMIN_USER` / `NODE_RED_ADMIN_HASH`).
- Container chỉ nhận các biến liệt kê trong `middleware/docker-compose.yml`; mật khẩu thiết bị và tester không vào container.
- Chỉ một Node-RED được chạy trên cluster: `scripts/middleware.sh up` từ chối khởi động nếu retained sys status đang báo một instance khác online, hoặc nếu không kiểm tra được broker (`MIDDLEWARE_REFUSED|reason=cannot-check-broker|`).

## Khác biệt so với hướng dẫn

- Rule chống quét trùng đo theo đồng hồ thiết bị (`ms`) thay vì giờ nhận ở middleware, để độ trễ mạng không làm sai kết quả.
- Tin `display` gửi sẵn `line1`/`line2`/`led`/`beep`/`holdMs` cho LCD, ngoài các trường `name`/`price`/`total` của hướng dẫn.
- Tin `checkout` có mảng `items` và `itemCount` (số dòng sản phẩm), `totalQty` (tổng số món), mã đơn dạng `ORD-YYYYMMDD-NNNN` thay cho `ORD001`.
- Thêm topic `request` (xóa giỏ / checkout từ dashboard) và topic hệ thống `smartcheckout/sys/middleware/status`.
- Rule IR timeout (TC07) được thêm ở tuần 7: hướng dẫn nêu 5 s; Node-RED chờ 10 s vì phải trừ độ trễ mạng (xem trên).
- Máy trạng thái của hướng dẫn có `SUCCESS`/`ERROR` là trạng thái riêng; ở đây chúng là trạng thái hiển thị trên thiết bị, còn giỏ chỉ có `IDLE`/`SCANNING`. Thời gian giữ màn hình lỗi là 3 s (hướng dẫn gợi ý 2 s) để khách kịp đọc.
- Cảm biến IR được mô phỏng bằng nút nhấn (Wokwi không kích hoạt được PIR từ scenario).
