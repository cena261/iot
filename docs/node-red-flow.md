# Node-RED flow – Middleware tầng 3

Node-RED là "bộ não" của hệ thống: tra cứu thẻ, giữ giỏ hàng, chạy các rule tự động, tạo đơn, ghi log, lưu đơn hàng và gửi hóa đơn. ESP32 chỉ đọc input, gửi sự kiện và hiển thị những gì Node-RED gửi xuống (thin edge).

- Flow: `middleware/node-red/data/flows.json` (credential: `flows_cred.json`, chỉ chứa placeholder `${HIVEMQ_NODERED_USER}` / `${HIVEMQ_NODERED_PASS}`).
- Logic thuần: `middleware/node-red/data/lib/checkout-core.cjs`, unit test trong `tests/unit/checkout-core.test.mjs`.
- Truy cập Neon PostgreSQL: `middleware/node-red/data/lib/neon-store.cjs`, unit test trong `tests/unit/neon-store.test.mjs`, test với Neon thật trong `tests/db/neon-store.test.mjs`.
- Product DB: bảng `checkout.products` trên Neon (`db/schema.sql`), dự phòng bằng `middleware/node-red/data/products.json`.
- Cấu hình: `middleware/node-red/data/settings.js` nạp hai thư viện trên vào `global` (`checkoutCore`, `neon`); `middleware/docker-compose.yml` liệt kê các biến môi trường được vào container.
- Chạy: `./scripts/middleware.sh up`, editor tại <http://127.0.0.1:1880> (bắt buộc đăng nhập).

## Luồng tổng quát

```mermaid
flowchart LR
  subgraph Ingest
    R["mqtt in +/rfid"] --> V["validate + route"]
    S["mqtt in +/sensor"] --> V
    Q["mqtt in +/request"] --> V
    ST["mqtt in +/status"] --> D["device online/offline R5"]
    D -- DEVICE_OFFLINE --> AL["mqtt out: alert"]
  end
  subgraph Logic["Checkout logic"]
    P["inject once: products.json, rồi Neon"] --> PDB[("global.products")]
    V -- scan --> SC["apply scan R1 R2 R7 R8"]
    V -- checkout-request --> CO["apply checkout R3"]
    V -- clear-request --> CL["clear cart"]
    V -- remove-request --> RM["remove one item R9"]
    SC --> OUT["mqtt out: display, cart, checkout, alert"]
    CO --> OUT
    CL --> OUT
    RM --> OUT
    V -- ir-detected --> ARM["per-device timer"]
    ARM --> TR["trigger 10 s R4"]
    SC --> CAN["cancel tag timer"]
    CO --> CAN
    CL --> CAN
    CAN -. reset .-> TR
    TR --> TT["tag timeout"] --> OUT
    INJ["inject every 10 s"] --> AB["abandoned carts R6"] --> OUT
    AB --> CAN
  end
  subgraph Logging
    LOG["log line"] --> F[/"/data/logs/events.jsonl"/]
    LOG --> H[("global.history")]
    LOG --> NE[("Neon checkout.events")]
  end
  subgraph Extras
    CK["mqtt in +/checkout"] --> RC["receipt + order history"]
    RC --> TG["Telegram sendMessage"]
    RC --> NO[("Neon checkout.orders")]
    RC --> REV["Số đơn, Doanh thu, 10 đơn gần nhất"]
  end
  V -.-> LOG
  D -.-> LOG
  SC -.-> LOG
  CO -.-> LOG
  CL -.-> LOG
  RM -.-> LOG
  TT -.-> LOG
  AB -.-> LOG
```

Tab "Dashboard" được mô tả trong [`dashboard.md`](dashboard.md).

## Từng nhóm node

| Tab | Node | Việc làm |
|---|---|---|
| Ingest | `mqtt in` `smartcheckout/+/rfid`, `+/sensor`, `+/request` (QoS 1) | Nhận sự kiện từ thiết bị và từ dashboard/test |
| Ingest | `validate + route` | Parse JSON, gọi `validateEvent` (topic đúng dạng, không phải `sys`, UID 8–14 ký tự hex viết hoa, `deviceId` trong payload khớp topic, `type`/`action` hợp lệ, `sku` hợp lệ với `action: "remove"`). Tin **retained** bị bỏ qua để không xử lý lại khi kết nối lại. Phân luồng: quét thẻ → `scan`; Confirm hoặc `request checkout` → `checkout-request`; Confirm giữ 1,5 s (`sensor button clear`) hoặc `request clear` → `clear-request`; `request remove` → `remove-request`; IR = 1 → `ir-detected`. Mọi sự kiện IR và tin bị từ chối được ghi log `REJECTED` kèm lý do |
| Ingest | `mqtt in` `smartcheckout/+/status` → `device online/offline (R5)` | Ghi nhận online/offline (kể cả LWT) vào `global.deviceOnline`; gửi `alert` `DEVICE_OFFLINE` theo bảng R5; thiết bị khởi động lại thì xóa mốc chống quét trùng |
| Checkout logic | `load Product DB` → `products.json` → `json` → `global.products` | Dùng ngay `products.json`, sau đó thay bằng `checkout.products` của Neon khi Neon trả lời (xem mục Product DB) |
| Checkout logic | `apply scan` | R1, R2, R7, R8 và thêm sản phẩm; gửi `display`, `cart` (retained) và `alert` |
| Checkout logic | `apply checkout` | R3: giỏ rỗng → từ chối + cảnh báo; có hàng → cấp mã đơn, gửi `checkout`, reset giỏ |
| Checkout logic | `clear cart` | Xóa giỏ theo yêu cầu (nút Xóa giỏ, giữ Confirm, `request clear`) |
| Checkout logic | `remove one item (R9)` | Bớt một đơn vị của một SKU (nút "-1" hoặc `request remove`) |
| Checkout logic | `per-device timer` → `trigger` 10 s → `tag timeout (R4)` | IR = 1 bật timer riêng cho từng thiết bị (bỏ qua nếu thiết bị vừa đọc thẻ trong 5 s trước đó); hết giờ thì gửi `display` `TAG_TIMEOUT` + `alert` |
| Checkout logic | `cancel tag timer` | Mọi tin quét thẻ đã qua kiểm tra, thanh toán, xóa giỏ hoặc giỏ bị bỏ dở đều hủy timer R4 của thiết bị đó |
| Checkout logic | `every 10 s` → `abandoned carts (R6)` | Giỏ `SCANNING` không hoạt động quá `CART_IDLE_TIMEOUT_S` (tối thiểu 10 s) thì bị xóa, gửi `CART_ABANDONED` |
| Checkout logic | `mqtt out` | Một node gửi mọi tin xuống; topic, QoS, retain lấy từ từng `msg`. Chỉ `cart` là retained |
| Checkout logic | `broker status` → `announce instance` | Khi kết nối broker thành công, gửi retained `{"online":true,"instance":…,"host":…}` lên `smartcheckout/sys/middleware/status` |
| Logging | `log line` → `events.jsonl` | Mỗi sự kiện một dòng JSON `{ts, deviceId, event, …}` trong `/data/logs/events.jsonl`; giữ 50 dòng gần nhất mỗi thiết bị trong `global.history`; sự kiện của thiết bị demo và của `system` được gửi thêm vào Neon |
| Extras | `receipt + order history` → `Telegram sendMessage` → `xóa URL và header` → `kết quả gửi hóa đơn` | Lưu đơn, cập nhật doanh thu, gửi hóa đơn Telegram (xem mục Hóa đơn Telegram và lịch sử đơn hàng) |
| Extras | `khi khởi động` → `nạp lại doanh thu` | 2 s sau khi khởi động, vẽ lại Số đơn, Doanh thu và bảng 10 đơn gần nhất |

## Các rule tự động

| Rule | Điều kiện | Kết quả | Hiển thị trên LCD |
|---|---|---|---|
| R1 – Thẻ lạ | UID không có trong Product DB | Không thêm, tổng không đổi; `alert` `UNKNOWN_UID` (warning) | `UNKNOWN ITEM` / tổng hiện tại, LED đỏ, beep lỗi, 3 s |
| R2 – Chống quét trùng | Cùng UID trên cùng thiết bị, cách lần được chấp nhận trước **< 2000 ms theo đồng hồ thiết bị** (`payload.ms`) | Bỏ qua; `alert` `DUPLICATE_SCAN` (info). Lượt bị chặn **không** làm mới mốc. Áp dụng cho mọi loại thẻ, kể cả thẻ quản lý và voucher | `DUPLICATE` / tổng hiện tại, LED đỏ, 3 s |
| R3 – Kiểm tra thanh toán | Nhấn Confirm, nút Thanh toán hoặc `request checkout` | Giỏ rỗng → `alert` `EMPTY_CART`; có hàng → mã đơn `ORD-YYYYMMDD-NNNN`, tin `checkout`, reset giỏ và mốc chống trùng | `EMPTY CART` / `SCAN ITEM FIRST` hoặc `CHECKOUT OK` / `TOTAL …`, 3 s |
| R4 – IR hết giờ | IR báo có hàng (`sensor ir=1`) mà không có thẻ nào của cùng thiết bị trong **5 s**; timer Node-RED chờ **10 s** (5 s rule + 5 s dự phòng độ trễ) | `alert` `TAG_TIMEOUT` (warning); quét thẻ kịp thì hủy timer | `TAG NOT FOUND` / `SCAN AGAIN`, LED đỏ, 3 s |
| R5 – Thiết bị offline | Tin `status` **live** `online:false` (LWT) | `alert` `DEVICE_OFFLINE`; tin retained (khi Node-RED khởi động lại) chỉ cập nhật trạng thái; online lại sau offline chỉ ghi log `DEVICE_ONLINE` | Dashboard: Thiết bị Offline |
| R6 – Giỏ bỏ dở | Bộ lập lịch 10 s/lần: giỏ `SCANNING` không có hoạt động trong `CART_IDLE_TIMEOUT_S` (mặc định 300 s) | Xóa giỏ, `alert` `CART_ABANDONED` (info) | `CART CLEARED`, 1,5 s |
| R7 – Thẻ quản lý | UID có `kind: "manager"` | Xóa giỏ (kể cả voucher), giữ mốc chống quét trùng để thẻ đặt lâu trên đầu đọc không xóa món đầu tiên của khách sau; `alert` `MANAGER_CLEAR` (info) | `MANAGER CLEAR` / `SCAN ITEM`, 1,5 s |
| R8 – Voucher | UID có `kind: "voucher"` | Giỏ rỗng → từ chối, `alert` `VOUCHER_REJECTED` (lý do `EMPTY_CART`); giỏ đã có voucher → từ chối (lý do `ONE_PER_CART`); còn lại → gắn voucher vào giỏ. Giảm theo phần trăm hoặc số tiền cố định, không bao giờ vượt quá tạm tính. Giỏ về rỗng thì voucher bị bỏ | `VOUCHER -3,000` / `TOTAL 27,000`, LED xanh, 10 s; bị từ chối: `VOUCHER REJECTED` / `SCAN ITEM FIRST` hoặc `ONE PER CART`, LED đỏ, 3 s |
| R9 – Bớt một món | Nút "-1" trên dashboard hoặc `request {action:"remove", sku}` | Giảm số lượng của SKU đi 1, tính lại tổng; SKU không có trong giỏ → `alert` `NOT_IN_CART` (info), giỏ không đổi; `sku` sai định dạng → bị `validate + route` từ chối (`bad-sku`) | `REMOVED <tên>` / `TOTAL …`, 3 s |
| Thêm sản phẩm (luồng thường) | UID là sản phẩm, không trùng | Tăng số lượng, tính lại tổng | Tên sản phẩm / `TOTAL 22,000`, giữ 10 s để tổng tiền nằm trên màn hình giữa các lần quét; LED chỉ sáng tối đa 1 s |

Giữ nút Confirm 1,5 s không phải rule riêng: thiết bị gửi `sensor {type:"button", value:"clear"}` và Node-RED xử lý như yêu cầu xóa giỏ (`CART CLEARED`, log `CART_CLEARED` với `source=sensor`). Nhờ vậy nhân viên xóa được giỏ ngay tại quầy dù không có thẻ quản lý.

Dùng đồng hồ thiết bị (`millis()` lúc quét) cho R2 giúp kết quả không đổi khi mạng chậm: hai lần quét cách nhau 300 ms trên thiết bị vẫn là quét trùng, dù đến Node-RED cách nhau 2 s. Nếu thiếu `ms`, Node-RED mới dùng giờ nhận của mình.

R4 thì khác: timeout phải tự "bắn" khi **không** có tin nào tới, nên nó đo bằng giờ của Node-RED (node `trigger`, mỗi thiết bị một timer theo `msg.topic`, tin quét thẻ gửi `reset`). Trong Wokwi từng đo được tin quét thẻ tới Node-RED muộn 5,2 s dù thiết bị đọc thẻ chỉ 1 s sau IR, nên timer chờ 10 s thay vì 5 s để không báo sai.

Bảng R5 (`deviceStatusEvent(trước, status, retained)`):

| Trạng thái trước | Tin mới | Retained? | Kết quả |
|---|---|---|---|
| bất kỳ | bất kỳ | có | chỉ ghi nhận, không cảnh báo |
| online hoặc chưa biết | `online:false` | không | `DEVICE_OFFLINE` (cảnh báo) |
| offline | `online:false` | không | không có gì |
| offline | `online:true` | không | `DEVICE_ONLINE` (chỉ log) |
| online hoặc chưa biết | `online:true` | không | không có gì (lần đầu online không phải "phục hồi") |

Ngoài ra, ESP32 có hai lớp bảo vệ: **E1** – gửi `rfid` hoặc nút Confirm mà 6 s không có `display` thì LCD `NO RESPONSE / CHECK SERVER` (middleware tắt); **E2** – mất MQTT thì quét thẻ và nhấn Confirm bị từ chối ngay (`OFFLINE / PLEASE WAIT`).

## Máy trạng thái (đối chiếu mục 8 của hướng dẫn)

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

Giỏ trong Node-RED chỉ lưu `IDLE`/`SCANNING`; `SUCCESS` và `ERROR` là trạng thái **hiển thị** trên thiết bị (LCD giữ theo `holdMs` rồi quay về màn hình chờ).

## Product DB

Mỗi thẻ RFID là một dòng, khóa theo UID, thuộc một trong ba loại (`kind`): `product` (SKU, tên, giá), `manager` (thẻ quản lý) hoặc `voucher` (mã, giảm theo phần trăm **hoặc** số tiền cố định). Dữ liệu mẫu nằm trong `middleware/node-red/data/products.json`; cùng nội dung được nạp vào bảng `checkout.products` bằng `npm run db:setup`.

| Thẻ preset trên Wokwi | UID | Ý nghĩa |
|---|---|---|
| Blue | `A1B2C3D4` | Coca Cola, `SP001`, 10.000 đ |
| Green | `11223344` | Oreo, `SP002`, 12.000 đ |
| Yellow | `55667788` | Milk, `SP003`, 8.000 đ |
| Red | `AABBCCDD` | Thẻ quản lý (R7) |
| NFC | `04112233445566` | Voucher `GIAM10`, giảm 10% (R8) |
| Key Fob | `C0FFEE99` | Không có trong Product DB, dùng làm thẻ lạ (R1) |
| (không có trên Wokwi) | `5000A5A5` | Voucher `GIAM5K`, giảm 5.000 đ; chỉ có trong Product DB và được kiểm bằng test tự động |

Đầu đọc MFRC522 của Wokwi chỉ có sáu thẻ preset ở trên, nên danh mục được chọn để mỗi thẻ đóng một vai trò trong kịch bản demo. Wokwi đọc thẻ NFC ra `04112233`; firmware chuẩn hóa thành UID đầy đủ `04112233445566` (`canonicalizeWokwiUid` trong `firmware/src/main.cpp`).

**Thứ tự nạp.** Lúc khởi động, node `global.products` dùng ngay `products.json` (trạng thái node: `N cards (file)`), rồi hỏi Neon. Khi Neon trả về danh mục không rỗng, `global.products` được thay bằng các thẻ `active` trong `checkout.products` (trạng thái node: `N cards (neon)`). Mỗi lần nạp ghi log `PRODUCTS_LOADED` kèm `source: "file"` hoặc `"neon"`. Neon đang ngủ, không truy cập được hoặc `NEON_DATABASE_URL` để trống thì danh mục từ file được giữ nguyên, nên quét thẻ không bao giờ phải chờ cơ sở dữ liệu.

Danh mục chỉ được nạp lúc khởi động: sửa giá hay tắt một thẻ trên Neon có hiệu lực sau `./scripts/middleware.sh down && ./scripts/middleware.sh up`. `npm run db:setup` chỉ thêm thẻ còn thiếu, không ghi đè dòng đã sửa trên Neon.

## Neon PostgreSQL

Neon lưu bốn bảng trong schema `checkout` (`db/schema.sql`): `products`, `orders`, `order_items`, `events`. `NEON_DATABASE_URL` để trống thì store bị tắt (log container `NEON_DISABLED`) và hệ thống chạy hoàn toàn bằng `products.json` cùng context của Node-RED.

**Ghi qua outbox bền vững.** Đơn hàng và log sự kiện không được ghi thẳng vào Neon. Mỗi bản ghi trước hết được nối vào `/data/outbox/neon-outbox.jsonl` (trên máy: `middleware/node-red/data/outbox/`, đã gitignore), rồi một timer đẩy theo lô lên Neon và thử lại với thời gian chờ tăng dần khi lỗi. Nhờ vậy thanh toán vẫn chạy khi Neon đang ngủ hoặc mất mạng, và bản ghi chưa gửi vẫn còn sau khi khởi động lại container. Mỗi bản ghi mang một id riêng làm khóa chính (`order_uid`, `event_id`), nên gửi lại không tạo đơn trùng. Bản ghi có dữ liệu sai mà Neon từ chối vĩnh viễn được chuyển sang `neon-outbox.jsonl.dead`. Log container chỉ ghi mã lỗi (`NEON_READY`, `NEON_RETRY|reason=…`, `NEON_DEADLETTER|…`), không bao giờ ghi URL hay nội dung bản ghi.

**Chỉ thiết bị demo lên Neon.** Đơn hàng và sự kiện của thiết bị `DEVICE_ID` (mặc định `checkout01`), cùng sự kiện `system`, được ghi vào Neon. Thiết bị kiểm thử như `test01` chỉ ghi vào `events.jsonl`, để chạy test không làm bẩn doanh thu.

**Đọc cho dashboard.** Số đơn, doanh thu hôm nay (theo giờ Việt Nam) và bảng 10 đơn gần nhất được đọc từ Neon lúc khởi động và sau mỗi lần thanh toán của thiết bị demo; trong lúc chờ Neon, dashboard hiện số liệu từ lịch sử cục bộ (mục dưới).

## Hóa đơn Telegram và lịch sử đơn hàng

Tab **Extras** subscribe thẳng `smartcheckout/+/checkout`, mỗi đơn đi qua node `receipt + order history`:

```text
mqtt in smartcheckout/+/checkout
  → receipt + order history        (kiểm dữ liệu vào, rồi 5 ngõ ra)
      ├─ 1 → http request POST (timeout 5 s) → xóa URL và header → kết quả gửi hóa đơn → log + toast
      ├─ 2 → log (RECEIPT_SKIPPED khi chưa cấu hình Telegram)
      ├─ 3 → ui-text "Số đơn"
      ├─ 4 → ui-text "Doanh thu"
      └─ 5 → bảng "10 đơn gần nhất" trên dashboard
```

![Hóa đơn Telegram nhận trên điện thoại](../evidence/telegram-receipt.png)

**Kiểm dữ liệu vào.** Tab này không đi qua `validate + route`, nên tự kiểm lại: bỏ tin retained, chỉ nhận đơn có `items` là mảng không rỗng, `total`/`totalQty` là số, `ts` là thời điểm hợp lệ và `deviceId` đúng định dạng. Gói HiveMQ miễn phí không phân quyền theo topic; không kiểm thì ai publish được lên broker cũng có thể ghi rác vào lịch sử đơn hoặc gửi tin tùy ý vào chat Telegram.

**Lịch sử cục bộ.** `global.orders` (context `localfilesystem`, ghi xuống đĩa mỗi 1 giây) giữ tối đa 100 đơn mới nhất, nên khởi động lại container vẫn còn. Đây là nguồn hiển thị ngay lập tức và là dự phòng khi Neon không trả lời. Doanh thu tính theo **ngày giờ Việt Nam**, không theo UTC. Ô doanh thu chỉ tính lại khi có đơn mới hoặc khi khởi động, nên qua 00:00 nó vẫn hiện số của hôm qua tới đơn đầu tiên trong ngày.

**Nội dung hóa đơn.** `formatReceipt` trong `checkout-core.cjs` dựng tin nhắn: từng dòng hàng, dòng `Tạm tính` và `Voucher <mã>: -…` khi đơn có giảm giá, rồi `TỔNG`. Mọi trường chèn vào được escape `<`, `>`, `&` vì tin gửi ở chế độ `parse_mode: HTML`. Hóa đơn mô phỏng trên dashboard (`receiptLines`) có cùng hai dòng giảm giá.

**Bảo mật token.** Token bot chỉ nằm trong `.env`:

1. Token chỉ được đọc trong node `receipt + order history` và ghép vào `msg.url` lúc chạy.
2. Node `xóa URL và header` chạy **ngay sau** lời gọi HTTP, xóa `msg.url`, `msg.responseUrl`, `msg.redirectList`, `msg.headers`. Chỉ sau bước này mới tới node ghi log.
3. Node `kết quả gửi hóa đơn` gọi `redactSecrets` cho mọi lý do lỗi, vì lỗi tầng vận chuyển có thể trích nguyên URL yêu cầu.
4. Tab Extras không có node `debug` hay `catch`. **Đừng thêm.** Khi gọi HTTP lỗi, Node-RED chuyển cho node `catch` chính message *trước khi* bị xóa URL, nên một node `catch` ở đây sẽ nhận được token.

Kiểm chứng bằng lệnh (đều phải ra `0`):

```bash
grep -c 'api.telegram.org' middleware/node-red/data/logs/events.jsonl
. scripts/load-env.sh && ./scripts/middleware.sh logs | grep -c -F "$TELEGRAM_BOT_TOKEN"
```

Nếu lỡ để lộ token: gửi `/revoke` cho @BotFather, lấy token mới, cập nhật `.env` rồi nạp lại middleware.

**Khi chưa cấu hình hoặc Telegram lỗi.** Để trống `TELEGRAM_BOT_TOKEN` hoặc `TELEGRAM_CHAT_ID` là hợp lệ: flow ghi log `RECEIPT_SKIPPED` (`reason: telegram_not_configured`) và thanh toán vẫn chạy bình thường. Nếu gọi Telegram lỗi, flow ghi `RECEIPT_FAILED` kèm lý do đã lọc và hiện toast trên dashboard; đơn vẫn được tạo và vẫn vào lịch sử. Request bị cắt sau 5 giây. Hóa đơn được gửi cho mọi thiết bị để test tự động kiểm được đường gửi, nên `npm run test:middleware` sẽ đẩy vài hóa đơn của `test01` vào chat. Cách cài đặt: [`setup-guide.md`](setup-guide.md) mục 10.

## Trạng thái (state)

| Biến | Store | Nội dung |
|---|---|---|
| `global.carts[deviceId]` | `localfilesystem` (ghi xuống đĩa mỗi 1 s, giữ qua khởi động lại) | Dòng hàng theo SKU, voucher đang gắn (nếu có), `state` `IDLE`/`SCANNING`, mốc quét theo UID, `updatedAt` |
| `global.orderSeq` | `localfilesystem` | `{date: 'YYYYMMDD', n}` – số thứ tự đơn trong ngày (giờ Việt Nam) |
| `global.products` | `localfilesystem` | Product DB đang dùng (từ file hoặc Neon) |
| `global.orders` | `localfilesystem` | Tối đa 100 đơn mới nhất của mọi thiết bị |
| `global.history[deviceId]` | `memory` | 50 sự kiện gần nhất |
| `global.deviceOnline[deviceId]` | `memory` | Thiết bị đang online hay không |
| `global.deviceUptime[deviceId]` | `memory` | `uptimeS` gần nhất; uptime giảm (thiết bị khởi động lại) thì mốc chống quét trùng của thiết bị đó bị xóa, vì `millis()` đã chạy lại từ 0 |
| `global.recentAlerts[deviceId]` | `memory` | 10 cảnh báo gần nhất cho dashboard |

## Vì sao logic nằm ở middleware

- Đúng phân tầng của hướng dẫn: ESP32 chỉ cần biết UID, không cần giá; đổi giá, thêm sản phẩm hay voucher chỉ sửa Product DB, không nạp lại firmware.
- Một nơi giữ giỏ hàng nên dashboard và thiết bị luôn thấy cùng một tổng tiền. Nút trên dashboard đi vào đúng các node logic mà thiết bị dùng.
- Logic viết thành hàm thuần trong `checkout-core.cjs` nên kiểm thử tự động được mà không cần Node-RED hay Wokwi.
- Khi mất kết nối, thiết bị không tự ghi nhận hàng: màn hình báo `OFFLINE / PLEASE WAIT`, LED đỏ, và khách quét lại khi có mạng.

## Giới hạn đã biết

- Trạng thái được ghi xuống đĩa mỗi 1 giây: nếu container bị tắt đột ngột ngay trong giây đó sau một lần thanh toán, lần thanh toán kế tiếp có thể cấp lại cùng số đơn.
- Quét thẻ khi Product DB chưa nạp xong: thiết bị nhận `SYSTEM LOADING / PLEASE RESCAN` và log ghi `SCAN_REJECTED`. Nếu `products.json` bị lỗi cú pháp, Node-RED giữ danh mục đã nạp lần trước.
- Giá sửa trên Neon chỉ có hiệu lực sau khi khởi động lại Node-RED.
- Outbox giữ tối đa 10.000 bản ghi chưa gửi; vượt quá thì log sự kiện cũ nhất bị bỏ trước, đơn hàng chỉ bị bỏ khi không còn log nào (log `NEON_DROPPED`).
- Nếu MQTT vẫn kết nối nhưng Node-RED đang tắt, thiết bị tự báo `NO RESPONSE / CHECK SERVER` sau 6 s (E1); màn hình `OFFLINE` chỉ xuất hiện khi mất kết nối MQTT.
- R4 đo bằng giờ Node-RED nên cảnh báo `TAG_TIMEOUT` hiện sau khoảng 10 s; nếu độ trễ mạng vượt quá 5 s dự phòng thì vẫn có thể báo sai.
- Nếu thiết bị rớt mạng đúng lúc Node-RED cũng mất kết nối broker, LWT chỉ được nhận lại dưới dạng retained nên không có cảnh báo `DEVICE_OFFLINE` (dashboard vẫn hiện Offline).
- Thời gian trong log và tin MQTT là UTC (`...Z`); mã đơn và doanh thu dùng ngày theo giờ Việt Nam.

## Bảo mật và vận hành

- Cổng editor chỉ mở trên `127.0.0.1`, bắt buộc đăng nhập (`settings.js` dừng khởi động nếu thiếu `NODE_RED_ADMIN_USER` / `NODE_RED_ADMIN_HASH`).
- Container chỉ nhận các biến liệt kê trong `middleware/docker-compose.yml`; mật khẩu thiết bị và tester không vào container.
- Chỉ một Node-RED được chạy trên cluster: `scripts/middleware.sh up` từ chối khởi động nếu retained sys status đang báo một instance khác online, hoặc nếu không kiểm tra được broker (`MIDDLEWARE_REFUSED|reason=cannot-check-broker|`).

## Khác biệt so với hướng dẫn

- Rule chống quét trùng đo theo đồng hồ thiết bị (`ms`) thay vì giờ nhận ở middleware, để độ trễ mạng không làm sai kết quả.
- Tin `display` gửi sẵn `line1`/`line2`/`led`/`beep`/`holdMs` cho LCD, ngoài các trường `name`/`price`/`total` của hướng dẫn.
- Tin `checkout` có mảng `items`, `itemCount` (số dòng sản phẩm), `totalQty` (tổng số món), `subtotal`/`discount`/`voucherCode`, mã đơn dạng `ORD-YYYYMMDD-NNNN` thay cho `ORD001`.
- Danh mục mẫu khác bảng mục 4 của hướng dẫn: UID phải trùng với sáu thẻ preset của Wokwi, nên Red là thẻ quản lý, NFC là voucher, Key Fob là thẻ lạ.
- Bổ sung R5–R9, topic `request` (thanh toán, xóa giỏ, bớt một món từ ứng dụng) và topic hệ thống `smartcheckout/sys/middleware/status`.
- R4: hướng dẫn nêu 5 s; Node-RED chờ 10 s vì phải trừ độ trễ mạng (xem trên).
- Máy trạng thái của hướng dẫn có `SUCCESS`/`ERROR` là trạng thái riêng; ở đây chúng là trạng thái hiển thị trên thiết bị, còn giỏ chỉ có `IDLE`/`SCANNING`. Màn hình lỗi giữ 3 s (hướng dẫn gợi ý 2 s) để khách kịp đọc.
- Mục 16 của hướng dẫn khuyên chưa dùng "database cloud phức tạp". Nhóm vẫn dùng Neon có chủ đích, nhưng giữ ở mức tối thiểu: bốn bảng, không ORM, và mọi đường đọc/ghi đều có dự phòng bằng file, nên Neon tắt thì luồng cốt lõi không đổi.
- Cảm biến IR được mô phỏng bằng nút nhấn (Wokwi không kích hoạt được PIR từ scenario; xem [`wiring.md`](wiring.md)).
