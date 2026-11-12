# MQTT topic map — Smart Checkout N18

Tài liệu này là contract MQTT cho thiết bị `checkout01` (demo) và `test01`
(kiểm thử). `sys` là `deviceId` dành riêng cho trạng thái hệ thống. Mọi payload
ứng dụng là JSON UTF-8. Mọi topic dưới đây đều đã được hiện thực và có test.

## QoS và retained

Firmware dùng `knolleary/PubSubClient@2.8`. Thư viện bảo đảm LWT QoS 1 và cho
phép subscribe với requested QoS 1, nhưng API publish từ thiết bị chỉ hỗ trợ
QoS 0. Vì vậy contract thực thi được phân theo chiều như sau:

- ESP32 publish `rfid`, `sensor` và trạng thái `online` ở QoS 0.
- `command` và `display` phải được publisher gửi QoS 1; ESP32 subscribe với
  requested QoS 1. QoS giao thực tế vẫn phụ thuộc mức broker grant trong SUBACK.
- LWT `online:false` dùng QoS 1, retained. Trạng thái `online:true` dùng QoS 0,
  retained và ghi đè LWT sau mỗi lần kết nối/reconnect.

Đây là giới hạn công khai của PubSubClient, không được ghi nhận sai thành
"mọi publish đều QoS 1". Nếu outbound QoS 1 trở thành yêu cầu bắt buộc, phải
đổi thư viện thay vì tự sửa packet MQTT.

## Topic và payload

Topic thiết bị có dạng `smartcheckout/{deviceId}/{leaf}`.

| Topic leaf | Hướng | Publisher → Subscriber | QoS | Retained | Payload mẫu |
|---|---|---|---:|---|---|
| `rfid` | uplink | ESP32 → Node-RED | 0 | không | `{"deviceId":"checkout01","uid":"A1B2C3D4","seq":12,"ms":84211,"ts":1790000000}` |
| `sensor` | uplink | ESP32 → Node-RED | 0 | không | IR: `{"deviceId":"checkout01","type":"ir","value":1,"seq":13,"ms":85020,"ts":1790000001}`; Confirm: `{"deviceId":"checkout01","type":"button","value":"confirm","seq":14,"ms":90011,"ts":1790000006}`; giữ Confirm 1,5 s: `"value":"clear"` |
| `status` | uplink | ESP32 → Node-RED | online: 0; LWT: 1 | có | `{"deviceId":"checkout01","online":true,"fw":"<FW_VERSION>","ip":"10.10.0.2","rssi":-45,"uptimeS":12}`; LWT `{"deviceId":"checkout01","online":false}`. `fw` lấy từ `AppConfig::FW_VERSION` trong `firmware/src/config.h` |
| `display` | downlink | Node-RED → ESP32 | publish/request 1 | không | `{"type":"PRODUCT_ADDED","line1":"Coca Cola","line2":"TOTAL 22,000","led":"green","beep":"ok","holdMs":10000,"name":"Coca Cola","price":10000,"total":22000}` |
| `command` | downlink | Node-RED/Dashboard → ESP32 | publish/request 1 | không | `{"cmd":"ping"}` / `{"cmd":"beep"}` / `{"cmd":"reconnect"}` |
| `request` | app → middleware | Dashboard/test → Node-RED | 1 | không | `{"action":"checkout"}` / `{"action":"clear"}` / `{"action":"remove","sku":"SP001"}`. Chỉ ba action này; `remove` bắt buộc có `sku` hợp lệ. Mọi giá trị khác bị `validateEvent` từ chối |
| `cart` | middleware → app | Node-RED → Dashboard/log | 1 | có | `{"deviceId":"checkout01","items":[{"sku":"SP001","name":"Coca Cola","qty":1,"price":10000,"subtotal":10000}],"totalQty":1,"subtotal":10000,"discount":1000,"voucher":{"code":"GIAM10","name":"Giam 10%"},"total":9000,"state":"SCANNING","updatedAt":"2026-11-12T05:00:00.000Z"}`; không có voucher thì `"voucher":null`, `"discount":0` |
| `checkout` | middleware → app | Node-RED → Dashboard/log | 1 | không | `{"deviceId":"checkout01","orderId":"ORD-20261112-0001","items":[…],"itemCount":3,"totalQty":3,"subtotal":30000,"discount":3000,"voucherCode":"GIAM10","total":27000,"status":"SUCCESS","ts":"2026-11-12T05:01:00.000Z"}`; không có voucher thì `"voucherCode":null`, `"discount":0` |
| `alert` | middleware → app | Node-RED → Dashboard/log | 1 | không | `{"deviceId":"checkout01","code":"UNKNOWN_UID","severity":"warning","uid":"C0FFEE99","message":"Unknown product","ts":"2026-11-12T05:01:00.000Z"}` |

Topic hệ thống `smartcheckout/sys/middleware/status` có bốn level nên không
match `smartcheckout/+/status`. Topic này retained. Khi kết nối broker, Node-RED
publish `{"online":true,"instance":"<NODE_RED_INSTANCE>","host":"<hostname>"}`
(đây là nơi duy nhất publish `online:true`; node broker không dùng birth message
để bản thiếu `instance` không ghi đè). Close và will là `{"online":false}`.

## Quy tắc field

- `display.type` thuộc `READY`, `PRODUCT_ADDED`, `UNKNOWN_ITEM`, `DUPLICATE`,
  `EMPTY_CART`, `CHECKOUT_OK`, `CART_CLEARED`, `TAG_TIMEOUT`, `INFO`,
  `ITEM_REMOVED`, `VOUCHER_APPLIED`, `VOUCHER_REJECTED`. Danh sách chấp nhận nằm
  trong `firmware/src/mqtt_link.cpp`; unit test
  "every display type the middleware sends is accepted by the firmware" bảo đảm
  mọi type mà `checkout-core.cjs` gửi đều có trong danh sách đó.
- Thẻ quản lý dùng type `CART_CLEARED` với `line1` `MANAGER CLEAR`; xóa giỏ bằng
  nút, giữ Confirm hoặc giỏ bỏ dở dùng `line1` `CART CLEARED`.
- `led` thuộc `green`, `red`, `off`; `beep` thuộc `ok`, `error`, `none`.
- `line1`/`line2` chỉ nhận printable ASCII (byte `0x20`–`0x7E`), ngoại trừ
  ký tự `|`; field thiếu vẫn mặc định là chuỗi rỗng. Giá trị không hợp lệ sinh
  `RX_INVALID|topic=display|`. LCD1602 không có glyph tiếng Việt và firmware cắt
  ở 16 ký tự (ví dụ `REMOVED Coca Col`). `holdMs` từ 0 đến 10000; hết thời gian
  thiết bị hiện READY. Với `holdMs: 0`, thiết bị lập tức hiện READY, tắt cả hai
  LED và dừng buzzer. Display mới luôn thay display hiện tại; thiết bị vẫn nhận
  scan trong thời gian hold.
- `name`, `price`, `total` là field tương thích hướng dẫn, tùy chọn trong
  `PRODUCT_ADDED` và `CHECKOUT_OK`; `VOUCHER_APPLIED` kèm `code`, `discount`,
  `total`; `ITEM_REMOVED` kèm `total`. Firmware chỉ render `line1`/`line2`.
- `cart.total` và `checkout.total` là số tiền **sau** giảm giá; `subtotal` là
  tổng trước giảm; `discount` không bao giờ lớn hơn `subtotal`.
- `ms` là `millis()` ngay lúc input xảy ra, `seq` tăng theo từng input publish.
  Rule chống quét trùng (R2) so `ms` của thiết bị nên độ trễ mạng không làm sai
  kết quả; thiết bị khởi động lại thì Node-RED xóa mốc cũ (`scanClockRestarted`).
- Alert code: `UNKNOWN_UID`, `DUPLICATE_SCAN`, `EMPTY_CART`, `TAG_TIMEOUT`,
  `DEVICE_OFFLINE`, `CART_ABANDONED`, `MANAGER_CLEAR`, `VOUCHER_REJECTED`,
  `NOT_IN_CART`. `DEVICE_ONLINE` và `DEVICE_REBOOTED` chỉ ghi log, không gửi
  `alert`.

Ngoài thời điểm thử kết nối TLS, `loop()` không block; cuối mỗi vòng thiết bị
nhường 10 ms, vì vòng lặp bận làm mô phỏng Wokwi chạy chậm hơn thời gian thực
nhiều lần và broker ngắt thiết bị do lỡ keepalive. Một lần thử kết nối có thể
block tối đa khoảng 20 s (TCP 5 s + bắt tay TLS 10 s + chờ CONNACK 5 s, đặt
trong `firmware/src/config.h`); quét thẻ hoặc nhấn nút đúng lúc đó có thể bị bỏ
lỡ. Retry dùng backoff 1 s → 2 s → 5 s (giữ ở 5 s). Mất Wi-Fi thì thiết bị gọi
`WiFi.reconnect()` mỗi 5 s. Trước khi có giờ hợp lệ (TLS cần đồng hồ đúng),
thiết bị hỏi SNTP ba server và hỏi lại mỗi 10 s (in `NTP_WAIT|`). Lệnh
`reconnect` đến trong 3 s đầu sau khi kết nối bị bỏ qua
(`RX_INVALID|topic=command|`), để một tin retained không thể khiến thiết bị kết
nối lại liên tục.

## Khác biệt so với hướng dẫn

`display` có `line1/line2/led/beep/holdMs` đã sẵn sàng để render ngoài
`name/price/total`, giúp thiết bị mỏng. `checkout.items` là mảng item và
`itemCount` là count trong hướng dẫn. `sensor` chứa cả nút Confirm. Contract bổ
sung `request`, `ms`, `seq`, các trường giảm giá và topic trạng thái `sys`.
Ngoài ra QoS được ghi theo khả năng thực tế của PubSubClient như mục trên.

Tin dùng cho từng tình huống test: [`test-cases.md`](test-cases.md). Minh chứng
contract chạy thật (một dòng JSON mỗi tin, kèm topic và cờ retained):
`evidence/final-run1-mqtt.jsonl`.

## Serial contract

Firmware in token sau khi hành động; mỗi token kết thúc bằng `|` để
`reconnects=1|` không match nhầm `reconnects=10|`:

```text
READY
WIFI_OK|ip=<ip>|
NTP_WAIT|
NTP_OK|
MQTT_OK|reconnects=<n>|
MQTT_DOWN|rc=<state>|
TX|rfid|uid=<UID>|seq=<n>|ms=<ms>|
TX|sensor|type=<ir|button>|value=<v>|seq=<n>|ms=<ms>|
TX|status|online=1|
RX|command|cmd=<cmd>|
RX|display|type=<TYPE>|line1=<text>|line2=<text>|ms=<ms>|
RX_INVALID|topic=<leaf>|
NO_RESPONSE|after=<rfid|button>|
SCAN_REJECTED|reason=offline|
CONFIRM_REJECTED|reason=offline|
CLEAR_REJECTED|reason=offline|
```

Thiết bị là thin edge: kết quả nghiệp vụ đến từ Node-RED qua
`RX|display|...|`. Khi không có kết nối MQTT, quét thẻ, nhấn hoặc giữ Confirm in
`SCAN_REJECTED` / `CONFIRM_REJECTED` / `CLEAR_REJECTED`, màn hình
`OFFLINE / PLEASE WAIT` và không có gì được xếp hàng chờ gửi.

## Trình tự uplink và downlink

```mermaid
sequenceDiagram
    participant RFID
    participant ESP32
    participant HiveMQ
    participant NodeRED as Node-RED
    participant App as Dashboard
    RFID->>ESP32: UID A1B2C3D4
    ESP32->>HiveMQ: smartcheckout/checkout01/rfid (QoS 0)
    HiveMQ->>NodeRED: rfid JSON
    NodeRED->>HiveMQ: display PRODUCT_ADDED, cart retained
    HiveMQ->>ESP32: display (subscription requested QoS 1)
    HiveMQ->>App: cart
    App->>NodeRED: nút -1, cùng node với request remove
    NodeRED->>HiveMQ: display ITEM_REMOVED, cart retained
    HiveMQ->>ESP32: display
```

## Credential và quyền truy cập

HiveMQ Serverless miễn phí không enforce ACL theo topic; filter dưới đây là quy
ước vận hành. Mỗi role vẫn có credential riêng để rotate độc lập.

| Biến user | Tài khoản dự kiến | Topic quy ước |
|---|---|---|
| `HIVEMQ_DEVICE_USER` | `n18-checkout01` | `smartcheckout/checkout01/#` |
| `HIVEMQ_NODERED_USER` | `n18-nodered` | `smartcheckout/#` |
| `HIVEMQ_TESTER_USER` | `n18-tester` | `smartcheckout/#` |

## Cách test bằng mosquitto

Nạp biến bằng parser an toàn; không `source .env` trực tiếp:

```bash
. scripts/load-env.sh
mosquitto_sub -h "$HIVEMQ_HOST" -p 8883 --cafile certs/isrgrootx1.pem \
  -u "$HIVEMQ_TESTER_USER" -P "$HIVEMQ_TESTER_PASS" -q 1 \
  -F '%q %r %t %p' -t 'smartcheckout/checkout01/#'
mosquitto_pub -h "$HIVEMQ_HOST" -p 8883 --cafile certs/isrgrootx1.pem \
  -u "$HIVEMQ_TESTER_USER" -P "$HIVEMQ_TESTER_PASS" -q 1 \
  -t smartcheckout/checkout01/request -m '{"action":"remove","sku":"SP001"}'
```

Kiểm tra kết nối thiết bị kèm capture MQTT và downlink: `./scripts/test-connected.sh`.
Log capture dùng format `qos retained topic payload`, nhờ đó
`0 0 smartcheckout/checkout01/rfid ...` chứng minh uplink live QoS 0, không phải
retained cũ.
