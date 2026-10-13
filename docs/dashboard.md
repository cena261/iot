# Dashboard N18

- `/dashboard/checkout`: trang khách, hướng dẫn đặt khay, 4 dòng sản phẩm/5 chiếc chuẩn, tổng tiền, nút xác nhận chỉ bật khi payable, Làm lại, hóa đơn mô phỏng và hỗ trợ nhân viên.
- `/dashboard/operations`: mode BULK/LEGACY, hard reset có xác nhận, ping/beep, revision/epoch/session/boot/connection, EPC lạ, tình trạng broker/catalog/device, lịch sử và doanh thu theo ngày Việt Nam.

Cả HTTP và socket dùng Basic Auth hiện có, cùng một identity; không phân quyền RBAC. Không hiện EPC, boot/connection hoặc thông tin hạ tầng ở customer view. Không v-html; tên hàng và cảnh báo render bằng interpolation. Layout một cột trên mobile, button tối thiểu 48 px, focus-visible và live status.

SYSTEM_LOADING chờ catalog/bootstrap. DEVICE_OFFLINE yêu cầu kết nối. MODE_SYNCING chờ acknowledgement. IDLE hướng dẫn Place Basket. STABILIZING yêu cầu giữ khay. READY_TO_PAY cho confirm. NEEDS_ATTENTION yêu cầu bỏ EPC lạ/đặt lại khay. ABORTED yêu cầu restart. SCANNING là LEGACY. SUCCESS giữ hóa đơn 5 s mặc định (CHECKOUT_SUCCESS_HOLD_MS, clamp 2–10 s), rồi quay lại giỏ mới. CHECKOUT chỉ là trạng thái trình bày pending.

Token server single-use TTL 120 s, cap 20/device; mọi mutation gắn current revision/epoch/session/identity. Token cũ bị chặn và UI nhận snapshot mới. Mode/reset làm rỗng giỏ và yêu cầu firmware đồng bộ; không hồi phục payable cart sau reconnect.

Chưa chạy browser/live validation, chưa tạo ảnh evidence. Responsive/accessibility là thiết kế đã code, còn chờ người dùng xác nhận thực tế.
