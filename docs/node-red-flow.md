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
    ST[mqtt in +/status] --> D[device online/offline]
  end
  subgraph Checkout logic
    P[inject once → products.json → global.products]
    V -- scan --> SC[apply scan]
    V -- checkout-request --> CO[apply checkout]
    V -- clear-request --> CL[clear cart]
    SC --> OUT[mqtt out: display / cart / checkout / alert]
    CO --> OUT
    CL --> OUT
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
```

## Từng nhóm node

| Tab | Node | Việc làm |
|---|---|---|
| Ingest | `mqtt in` `smartcheckout/+/rfid`, `+/sensor`, `+/request` (QoS 1) | Nhận sự kiện từ thiết bị và từ dashboard/test |
| Ingest | `validate + route` | Parse JSON, gọi `validateEvent` (topic đúng dạng, không phải `sys`, UID 8–14 ký tự hex viết hoa, `deviceId` trong payload khớp topic, `type`/`action` hợp lệ). Tin **retained** bị bỏ qua để không xử lý lại khi kết nối lại. Phân luồng: quét thẻ → `scan`; nút Confirm hoặc `request checkout` → `checkout-request`; `request clear` → `clear-request`; IR và tin bị từ chối → chỉ ghi log |
| Ingest | `mqtt in` `smartcheckout/+/status` → `device online/offline` | Ghi nhận thiết bị online/offline (kể cả LWT) vào `global.deviceOnline` (bộ nhớ) và ghi log khi thay đổi |
| Checkout logic | `load Product DB` → `products.json` → `json` → `global.products` | Nạp Product DB một lần khi khởi động |
| Checkout logic | `apply scan` | Rule 1 (UID lạ) và Rule 2 (quét trùng), cập nhật giỏ, gửi `display`, `cart` (retained) và `alert` |
| Checkout logic | `apply checkout` | Rule 3 (kiểm tra checkout): giỏ rỗng → từ chối + cảnh báo; có hàng → cấp mã đơn, gửi `checkout`, reset giỏ |
| Checkout logic | `clear cart` | Xóa giỏ theo yêu cầu (nút Clear Cart của dashboard ở tuần 6, hoặc script test) |
| Checkout logic | `mqtt out` | Một node gửi mọi tin xuống; topic, QoS, retain lấy từ từng `msg`. Chỉ `cart` là retained |
| Checkout logic | `broker status` → `announce instance` | Khi kết nối broker thành công, gửi retained `{"online":true,"instance":…,"host":…}` lên `smartcheckout/sys/middleware/status` |
| Logging | `log line` → `events.jsonl` | Mỗi sự kiện một dòng JSON `{ts, deviceId, event, …}` trong `/data/logs/events.jsonl`, đồng thời giữ 50 dòng gần nhất mỗi thiết bị trong `global.history` |

## Các rule tự động

| Rule | Điều kiện | Kết quả | Hiển thị trên LCD |
|---|---|---|---|
| Unknown RFID | UID không có trong Product DB | Không thêm vào giỏ, tổng không đổi; `alert` `UNKNOWN_UID` (warning) | `UNKNOWN ITEM` / tổng hiện tại, LED đỏ, beep lỗi, 3 s |
| Chống quét trùng | Cùng UID trên cùng thiết bị, cách lần được chấp nhận trước **< 2000 ms theo đồng hồ thiết bị** (`payload.ms`) | Bỏ qua; `alert` `DUPLICATE_SCAN` (info). Lượt bị chặn **không** làm mới mốc thời gian | `DUPLICATE` / tổng hiện tại, LED đỏ, 3 s |
| Checkout validation | Nút Confirm hoặc `request checkout` | Giỏ rỗng → `alert` `EMPTY_CART`; có hàng → mã đơn `ORD-YYYYMMDD-NNNN`, tin `checkout`, reset giỏ và mốc chống trùng | `EMPTY CART` hoặc `CHECKOUT OK` / `TOTAL …`, 3 s |
| Thêm sản phẩm | UID hợp lệ, không trùng | Tăng số lượng, tính lại tổng | Tên sản phẩm / `TOTAL 22,000` giữ 10 s để tổng tiền nằm trên màn hình giữa các lần quét; LED xanh chỉ sáng tối đa 1 s (từ tuần 6) |

Dùng đồng hồ thiết bị (`millis()` lúc quét) thay vì giờ nhận của Node-RED giúp kết quả không đổi khi mạng chậm: hai lần quét cách nhau 300 ms trên thiết bị vẫn là quét trùng, dù đến Node-RED cách nhau 2 s. Nếu thiếu `ms`, Node-RED mới dùng giờ nhận của mình.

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
- Nếu MQTT vẫn kết nối nhưng Node-RED đang tắt, thiết bị không nhận được phản hồi cho lần quét (màn hình `OFFLINE` chỉ xuất hiện khi mất kết nối MQTT). Trạng thái Node-RED có trên retained `smartcheckout/sys/middleware/status`.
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
- Rule IR timeout (TC07) được thêm ở tuần 7; tuần 5 chỉ ghi log sự kiện IR.
