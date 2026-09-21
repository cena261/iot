# Báo cáo tuần 5 – Middleware / Automation Engine

Nhánh: `week-05`. Nhóm N18, đề tài 51.

## Mục tiêu theo workbook

3 giờ xây flow và rule bằng Node-RED, 2 giờ threshold/state, 1 giờ logging. Deliverable: flow export, ít nhất một automation rule, log/lịch sử sự kiện, lệnh gửi ngược xuống thiết bị. Điều kiện: middleware phải **xử lý**, không chỉ chuyển tiếp dữ liệu.

| Yêu cầu | Minh chứng | Kết quả |
|---|---|---|
| Middleware flow / export | `middleware/node-red/data/flows.json`, giải thích trong `docs/node-red-flow.md` | 3 tab: Ingest, Checkout logic, Logging |
| Ít nhất 01 automation rule | `middleware/node-red/data/lib/checkout-core.cjs` | 3 rule: UID lạ, chống quét trùng 2000 ms theo đồng hồ thiết bị, kiểm tra checkout (giỏ rỗng) |
| Threshold / state | `global.carts`, `global.orderSeq` (lưu qua khởi động lại), mốc `lastScan` | Giỏ theo từng thiết bị, trạng thái `IDLE`/`SCANNING`, mã đơn `ORD-YYYYMMDD-NNNN` |
| Log / event history | `/data/logs/events.jsonl` (mẫu: `evidence/w05-events-sample.jsonl`) + `global.history` 50 dòng/thiết bị | Có `ITEM_ADDED`, `UNKNOWN_UID`, `CHECKOUT_SUCCESS`, `EMPTY_CART`, `DEVICE_ONLINE/OFFLINE`, sự kiện IR |
| Command trả xuống thiết bị | Topic `display` từ Node-RED, thiết bị in `RX|display|…|` | Scenario `firmware/tests/w05-middleware.test.yaml` đạt |
| Xử lý, không chỉ forward | ESP32 không còn catalog, giỏ hay rule; mọi quyết định do Node-RED | Firmware `w05` là thin edge |

## Kiến trúc tuần 5

```mermaid
flowchart LR
  ESP[ESP32 Wokwi<br/>thin edge] -- rfid / sensor / status --> MQ[(HiveMQ Cloud<br/>TLS 8883)]
  MQ --> NR[Node-RED<br/>validate → rules → cart → log]
  NR -- display --> MQ --> ESP
  NR -- cart retained / checkout / alert --> MQ
```

## Kết quả kiểm thử

| Loại | Lệnh | Kết quả |
|---|---|---|
| Unit test logic thuần (16 case) | `npm run test:unit` | `# fail 0` |
| Black-box qua HiveMQ, thiết bị test `test01` (10 case) | `npm run test:middleware` | `# fail 0` |
| Wokwi: thiết bị ↔ Node-RED | `./scripts/test-firmware.sh --clear-cart tests/w05-middleware.test.yaml` | `TEST_FIRMWARE_OK` |
| Hồi quy kết nối tuần 4 (uplink/downlink/reconnect) | `./scripts/test-connected.sh` | `TEST_CONNECTED_OK` |

Các case black-box: thêm sản phẩm, quét trùng sau 300 ms (theo `ms` của thiết bị), quét lại sau 2300 ms được tính (qty 2), UID lạ, kịch bản hướng dẫn Coca Cola + Oreo + Milk = 30.000đ, checkout có mã đơn rồi giỏ về 0, checkout giỏ rỗng bị từ chối, thiết bị khởi động lại thì mốc chống trùng được xóa, UID sai định dạng bị bỏ qua, không tin `display`/`alert` nào bị retained, retained sys status đúng tên instance.

Scenario Wokwi W5: Coca Cola → `TOTAL 10,000`, Oreo → `TOTAL 22,000`, Key Fob → `UNKNOWN_ITEM`, Confirm → `CHECKOUT_OK`, Confirm lần nữa → `EMPTY_CART`.

## Thay đổi chính

- **Node-RED 4.1 trong Docker** (`middleware/`), chỉ mở cổng `127.0.0.1:1880`, bắt buộc đăng nhập, container chỉ nhận biến trong allowlist. `scripts/middleware.sh up|down|logs|status`; từ chối khởi động nếu một Node-RED khác đang online trên cluster.
- **Firmware thin edge** (`FW_VERSION "w05"`): bỏ catalog, giỏ, chống trùng và checkout cục bộ. Khi mất kết nối, quét thẻ hoặc nhấn Confirm hiển thị `OFFLINE / PLEASE WAIT`, LED đỏ, in `SCAN_REJECTED|reason=offline|` / `CONFIRM_REJECTED|reason=offline|`; không xếp hàng chờ gửi.
- **Màn hình LCD**: `PRODUCT_ADDED` giữ 10 s để tổng tiền nằm trên màn hình giữa các lần quét; thông báo lỗi 3 s; `CHECKOUT_OK` 3 s.
- `scripts/test-firmware.sh --clear-cart`: xóa giỏ của thiết bị qua Node-RED trước khi chạy scenario.
- Scenario W3 cục bộ (`checkout.test.yaml`) được bỏ khỏi nhánh này vì logic đã chuyển lên middleware (vẫn còn trên `week-03`).

## Vấn đề gặp phải

- Node-RED chỉ thay biến môi trường khi **toàn bộ** giá trị là `${VAR}`; client id `n18-nodered-${NODE_RED_INSTANCE}` không được thay. Đã ghép sẵn trong `docker-compose.yml` (`NODE_RED_CLIENT_ID`).
- Birth message có sẵn của node broker publish trùng topic hệ thống với node "announce instance" và có thể ghi đè bản có `instance`; đã tắt birth message để chỉ một nơi publish.
- Code review phát hiện: file phiên đăng nhập `.sessions.json` của Node-RED chưa bị ignore (đã thêm vào `.gitignore`); trạng thái chỉ ghi xuống đĩa mỗi 30 s (giảm còn 1 s); thiết bị reboot làm `millis()` chạy lại nên quét lần đầu có thể bị coi là trùng (reset theo `uptimeS`); quét khi chưa nạp Product DB không có phản hồi (giờ hiện `SYSTEM LOADING`); script chặn instance thứ hai bỏ qua lỗi kết nối (giờ từ chối khởi động).
- `node --test tests/unit/` không chạy được trên Node 24 (coi thư mục là module); script npm dùng glob `tests/unit/**/*.test.mjs`.

## Cách chạy lại

```bash
./scripts/middleware.sh up
npm run test:unit
npm run test:middleware
./scripts/test-firmware.sh --clear-cart tests/w05-middleware.test.yaml
```

## Mục tiêu tuần 6

M3 – Full 4-Layer: Node-RED Dashboard 2.0 hiển thị giỏ hàng, số lượng, thành tiền, tổng, cảnh báo; nút Checkout và Clear Cart gửi lệnh qua topic `request`; kiểm tra phân quyền và trạng thái thiết bị.
