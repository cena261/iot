# Dashboard – Tầng 4 (Application)

Node-RED Dashboard 2.0 (`@flowfuse/node-red-dashboard@1.31.0`, cài trong `middleware/node-red/Dockerfile`) là giao diện cho nhân viên quầy: xem trạng thái thiết bị, giỏ hàng, tổng tiền, cảnh báo, hóa đơn mô phỏng, doanh thu, lịch sử sự kiện và gửi lệnh điều khiển từ xa xuống ESP32. Các node nằm ở tab "Dashboard" và "Extras" của `middleware/node-red/data/flows.json`.

## Đăng nhập

- Địa chỉ: <http://127.0.0.1:1880/dashboard> (trang chính: `/dashboard/checkout`). Chỉ mở trên máy chạy Node-RED.
- Tài khoản: `DASHBOARD_USER` / `DASHBOARD_PASS` trong `.env`, **khác** tài khoản admin của editor Node-RED. Cách tạo: [`setup-guide.md`](setup-guide.md) mục 8.
- Trình duyệt hỏi tên và mật khẩu (HTTP Basic). Muốn đăng xuất thì đóng hết cửa sổ trình duyệt.

## Các khu vực trên trang "Quầy thanh toán"

| Khu vực | Nội dung | Nguồn dữ liệu |
|---|---|---|
| Thiết bị | Trạng thái Online/Offline, firmware, lần cuối thấy thiết bị, Node-RED nào đang chạy | `smartcheckout/<DEVICE_ID>/status` (kể cả LWT), sự kiện `rfid`/`sensor`, `smartcheckout/sys/middleware/status` |
| Giỏ hàng | Bảng Sản phẩm / SL / Đơn giá / Thành tiền, mỗi dòng có nút **-1**; dòng Tạm tính, dòng Voucher (khi có giảm giá); **Tổng tiền** là số tiền sau giảm; trạng thái giỏ (Đang quét / Chờ khách) | `smartcheckout/<DEVICE_ID>/cart` (retained, nên mở trang là thấy ngay giỏ hiện tại) |
| Điều khiển | Nút **Thanh toán**, **Xóa giỏ**, **Ping thiết bị**, **Thử còi** | Xem bảng dưới |
| Cảnh báo | Thông báo bật lên (toast) cho mỗi cảnh báo và bảng 10 cảnh báo gần nhất (`UNKNOWN_UID`, `DUPLICATE_SCAN`, `EMPTY_CART`, `MANAGER_CLEAR`, `VOUCHER_REJECTED`, …); toast cũng báo khi gửi hóa đơn Telegram lỗi | `smartcheckout/<DEVICE_ID>/alert`, kết quả gửi hóa đơn |
| Hóa đơn mô phỏng | Hóa đơn của đơn gần nhất (mã đơn, thời gian, từng dòng hàng, Tạm tính và Voucher khi có giảm giá, tổng) và bảng 10 đơn gần nhất | `smartcheckout/<DEVICE_ID>/checkout`; bảng đơn đọc từ Neon `checkout.orders`, dự phòng `global.orders` |
| Doanh thu hôm nay | Số đơn và doanh thu trong ngày theo giờ Việt Nam | Neon `checkout.orders`, dự phòng `global.orders` |
| Lịch sử | 20 sự kiện gần nhất của thiết bị | `global.history` (log của middleware) |

Trang chỉ hiển thị thiết bị demo (`DEVICE_ID`, mặc định `checkout01`); dữ liệu của thiết bị test `test01` bị lọc bỏ. Doanh thu và bảng đơn được đọc lại từ Neon lúc Node-RED khởi động và sau mỗi lần thanh toán; trong lúc chờ (hoặc khi Neon tắt), chúng lấy từ lịch sử cục bộ. Cảnh báo gần nhất và hóa đơn gần nhất chỉ giữ trong bộ nhớ. Chi tiết lưu trữ: [`node-red-flow.md`](node-red-flow.md) mục Neon PostgreSQL và mục Hóa đơn Telegram và lịch sử đơn hàng.

## Nút điều khiển

| Nút | Đi đâu | Kết quả trên thiết bị |
|---|---|---|
| Thanh toán | Cùng link `checkout-request` với nút Confirm / `request checkout` | Giỏ có hàng: `CHECKOUT OK`, hóa đơn mới trên dashboard. Giỏ rỗng: `EMPTY CART` + cảnh báo |
| Xóa giỏ | Cùng link `clear-request` với `request clear` và giữ Confirm | LCD `CART CLEARED`, bảng giỏ về rỗng |
| -1 (trên từng dòng giỏ) | Cùng link `remove-request` với `request {action:"remove", sku}` (R9) | LCD `REMOVED <tên>` / `TOTAL …`; bớt món cuối thì giỏ về rỗng và voucher bị bỏ |
| Ping thiết bị | `smartcheckout/<DEVICE_ID>/command` `{"cmd":"ping"}` | Thiết bị gửi lại `status` (cập nhật "Lần cuối thấy") |
| Thử còi | `smartcheckout/<DEVICE_ID>/command` `{"cmd":"beep"}` | LED xanh + còi ngắn |

Nút Thanh toán, Xóa giỏ và -1 đi qua **đúng các node logic** mà thiết bị và topic `request` dùng, nên quy tắc nghiệp vụ chỉ nằm một chỗ. Mọi lệnh từ dashboard được ghi log với `source=dashboard` (`REMOTE_COMMAND`, `CART_CLEARED`, `CHECKOUT_SUCCESS`, `ITEM_REMOVED`).

## Bảo vệ trang và socket

- **Trang và file tĩnh** (`/dashboard/...`) nằm dưới `httpNodeAuth` của Node-RED (tài khoản dashboard, mật khẩu so bằng bcrypt).
- **Socket.io** của Dashboard 2.0 gắn thẳng vào HTTP server nên `httpNodeAuth` không che được. `settings.js` thêm `dashboard.ioMiddleware`: giữ hai lớp chặn mặc định của thư viện (không nhận websocket trực tiếp, không nhận request từ website khác, kể cả khi trình duyệt đã lưu mật khẩu), rồi kiểm tra header `Authorization: Basic` với cùng tài khoản; sai thì bị từ chối và không nhận được dữ liệu nào.
- Gói mở đầu `0{"sid":…}` của engine.io vẫn trả về khi chưa đăng nhập vì Dashboard 2.0 không cho cấu hình bước này; gói đó chỉ chứa mã phiên, không có dữ liệu. Test tự động kiểm tra đúng ranh giới thật: kết nối namespace bị từ chối.
- Node-RED không khởi động nếu thiếu `DASHBOARD_USER` / `DASHBOARD_HASH`. Cổng 1880 chỉ mở trên `127.0.0.1`.

Kiểm thử tự động: `npm run test:dashboard` (`tests/dashboard/dashboard-http.test.mjs`): trang và socket khi không đăng nhập, sai mật khẩu hoặc sai tên, đăng nhập đúng, và socket từ website khác dù đúng mật khẩu.
