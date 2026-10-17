# Dashboard N18

- `/dashboard/checkout`: trang khách, hướng dẫn đặt khay, 4 dòng sản phẩm/5 chiếc chuẩn, tổng tiền, nút xác nhận chỉ bật khi payable, Làm lại, hóa đơn mô phỏng và hỗ trợ nhân viên.
- `/dashboard/operations`: mode BULK/LEGACY, hard reset có xác nhận, ping/beep, revision/epoch/session/boot/connection, EPC lạ, tình trạng broker/catalog/device, lịch sử và doanh thu theo ngày Việt Nam.

Cả HTTP và socket dùng Basic Auth hiện có, cùng một identity; không phân quyền RBAC. Không hiện EPC, boot/connection hoặc thông tin hạ tầng ở customer view. Không v-html; tên hàng và cảnh báo render bằng interpolation. Layout một cột trên mobile, button tối thiểu 48 px, focus-visible và live status.

SYSTEM_LOADING chờ catalog/bootstrap. DEVICE_OFFLINE yêu cầu kết nối. MODE_SYNCING chờ acknowledgement. IDLE hướng dẫn Place Basket. STABILIZING yêu cầu giữ khay. READY_TO_PAY cho confirm. NEEDS_ATTENTION yêu cầu bỏ EPC lạ/đặt lại khay. ABORTED yêu cầu restart. SCANNING là LEGACY. SUCCESS giữ hóa đơn 5 s mặc định (CHECKOUT_SUCCESS_HOLD_MS, clamp 2–10 s), rồi quay lại giỏ mới. CHECKOUT chỉ là trạng thái trình bày pending.

Token server single-use TTL 120 s, cap 20/device; mọi mutation gắn current revision/epoch/session/identity. Token cũ bị chặn và UI nhận snapshot mới. Mode/reset làm rỗng giỏ và yêu cầu firmware đồng bộ; không hồi phục payable cart sau reconnect.

Chưa chạy browser/live validation, chưa tạo ảnh evidence. Responsive/accessibility là thiết kế đã code, còn chờ người dùng xác nhận thực tế.

## Web app phân tích (cổng 3018)

Phân công: **Node-RED Dashboard** lo thanh toán thời gian thực và vận hành quầy; **web app** (`web/`, Next.js) lo phân tích dữ liệu từ Neon. Web app chạy tại <http://127.0.0.1:3018>, đăng nhập bằng cùng tài khoản dashboard.

| Route | Nội dung |
|---|---|
| `/` Tổng quan | Doanh thu hôm nay, số đơn hôm nay, số món trung bình mỗi giỏ, thời gian thanh toán trung bình; biểu đồ doanh thu theo giờ |
| `/products` Sản phẩm | Số lượng bán theo SKU (cột) và tỷ trọng doanh thu (donut) |
| `/orders` Đơn hàng | 50 đơn gần nhất: mã đơn, thời gian (giờ Việt Nam), số món, tổng tiền, dòng hàng |
| `/devices` Thiết bị | RSSI theo thời gian, thời gian chạy, lần cuối thấy; bảng sự kiện AUTH_PASS / AUTH_FAIL kèm lý do |
| `/alerts` Cảnh báo | Số lần đọc EPC lạ theo giờ và bảng các khung giờ gần nhất |

Thanh bên có liên kết "Điều khiển quầy (Node-RED)" tới `/dashboard/operations`. Khi Neon đang khởi động hoặc không kết nối được, trang hiện "Không kết nối được cơ sở dữ liệu" thay vì báo lỗi; khi chưa có dữ liệu thì hiện "Chưa có dữ liệu".
