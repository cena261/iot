# Dashboard – Tầng 4 (Application)

Node-RED Dashboard 2.0 (`@flowfuse/node-red-dashboard@1.31.0`) là giao diện cho nhân viên quầy: xem trạng thái thiết bị, giỏ hàng, tổng tiền, cảnh báo, hóa đơn mô phỏng, lịch sử sự kiện và gửi lệnh điều khiển từ xa xuống ESP32.

![Dashboard đầy đủ](../evidence/w06-dashboard-full.png)

*Ảnh trên:* giỏ hàng, tổng tiền, cảnh báo và hóa đơn mô phỏng. Dữ liệu được tạo bằng lệnh MQTT giả lập thiết bị `checkout01` đi qua middleware thật (quét Coca Cola, Oreo, Milk → thanh toán 30.000 đ; quét thêm Coca Cola, Oreo; quét thẻ lạ `C0FFEE99`); lúc chụp ESP32 Wokwi đã tắt nên thiết bị hiện Offline.

*Ảnh trong lần test Wokwi* (`evidence/w06-dashboard.png`): khung Lịch sử ghi `ITEM_ADDED` từ ESP32, rồi `REMOTE_COMMAND cmd=beep source=dashboard` và `CART_CLEARED` khi người vận hành bấm nút.

## Đăng nhập

- Địa chỉ: <http://127.0.0.1:1880/dashboard> (trang chính: `/dashboard/checkout`). Chỉ mở trên máy chạy Node-RED.
- Tài khoản: `DASHBOARD_USER` / `DASHBOARD_PASS` trong `.env`, **khác** tài khoản admin của editor Node-RED. Cách tạo: `docs/setup-guide.md` mục 8.
- Trình duyệt hỏi tên và mật khẩu (HTTP Basic). Muốn đăng xuất thì đóng hết cửa sổ trình duyệt.

## Các khu vực trên trang "Quầy thanh toán"

| Khu vực | Nội dung | Nguồn dữ liệu |
|---|---|---|
| Thiết bị | Trạng thái Online/Offline, firmware, lần cuối thấy thiết bị, Node-RED nào đang chạy | `smartcheckout/<DEVICE_ID>/status` (kể cả LWT), sự kiện `rfid`/`sensor`, `smartcheckout/sys/middleware/status` |
| Giỏ hàng | Bảng Sản phẩm / SL / Đơn giá / Thành tiền, Tổng tiền (`30.000 đ`), trạng thái giỏ (Đang quét / Chờ khách) | `smartcheckout/<DEVICE_ID>/cart` (retained, nên mở trang là thấy ngay giỏ hiện tại) |
| Điều khiển | Nút **Thanh toán**, **Xóa giỏ**, **Ping thiết bị**, **Thử còi** | xem bảng dưới |
| Cảnh báo | Thông báo bật lên (toast) cho mỗi cảnh báo và bảng 10 cảnh báo gần nhất (`UNKNOWN_UID`, `DUPLICATE_SCAN`, `EMPTY_CART`, …) | `smartcheckout/<DEVICE_ID>/alert` |
| Hóa đơn mô phỏng | Hóa đơn của đơn gần nhất (mã đơn, thời gian, từng dòng hàng, tổng) và bảng 10 đơn gần nhất | `smartcheckout/<DEVICE_ID>/checkout` |
| Lịch sử | 20 sự kiện gần nhất của thiết bị | `global.history` (log của middleware) |

Trang chỉ hiển thị thiết bị demo (`DEVICE_ID`, mặc định `checkout01`); dữ liệu của thiết bị test `test01` bị lọc bỏ. Hóa đơn và cảnh báo gần nhất chỉ giữ trong bộ nhớ (mất khi khởi động lại Node-RED); lịch sử đơn hàng lâu dài và doanh thu thuộc nhánh `main`.

## Nút điều khiển

| Nút | Đi đâu | Kết quả trên thiết bị |
|---|---|---|
| Thanh toán | Cùng link `checkout-request` với nút Confirm / `request checkout` | Giỏ có hàng: `CHECKOUT OK`, hóa đơn mới trên dashboard. Giỏ rỗng: `EMPTY CART` + cảnh báo |
| Xóa giỏ | Cùng link `clear-request` với `request clear` | LCD `CART CLEARED`, bảng giỏ về rỗng |
| Ping thiết bị | `smartcheckout/<DEVICE_ID>/command` `{"cmd":"ping"}` | Thiết bị gửi lại `status` (cập nhật "Lần cuối thấy") |
| Thử còi | `smartcheckout/<DEVICE_ID>/command` `{"cmd":"beep"}` | LED xanh + còi ngắn |

Nút Thanh toán và Xóa giỏ đi qua **đúng các node logic** mà thiết bị dùng, nên quy tắc nghiệp vụ chỉ nằm một chỗ. Mọi lệnh từ dashboard được ghi log (`REMOTE_COMMAND`, `CART_CLEARED`, `CHECKOUT_SUCCESS` với `source=dashboard`).

## Bảo vệ trang và socket

- **Trang và file tĩnh** (`/dashboard/...`) nằm dưới `httpNodeAuth` của Node-RED (tài khoản dashboard, mật khẩu so bằng bcrypt).
- **Socket.io** của Dashboard 2.0 gắn thẳng vào HTTP server nên `httpNodeAuth` không che được. `settings.js` thêm `dashboard.ioMiddleware`: giữ hai lớp chặn mặc định của thư viện (không nhận websocket trực tiếp, không nhận request từ website khác, kể cả khi trình duyệt đã lưu mật khẩu), rồi kiểm tra header `Authorization: Basic` với cùng tài khoản; sai thì bị từ chối và không nhận được dữ liệu nào.
- Gói mở đầu `0{"sid":…}` của engine.io vẫn trả về khi chưa đăng nhập vì Dashboard 2.0 không cho cấu hình bước này; gói đó chỉ chứa mã phiên, không có dữ liệu. Test `(c)` kiểm tra đúng ranh giới thật: kết nối namespace bị từ chối.
- Node-RED không khởi động nếu thiếu `DASHBOARD_USER` / `DASHBOARD_HASH`. Cổng 1880 chỉ mở trên `127.0.0.1`.

Kiểm thử tự động: `npm run test:dashboard` (7 case: trang không đăng nhập, sai mật khẩu hoặc sai tên → 401; đăng nhập đúng → 200; socket không đăng nhập hoặc sai tài khoản → `44{"message":"Unauthorized"}`; socket từ website khác dù đúng mật khẩu → bị từ chối; đăng nhập đúng → kết nối thành công).
