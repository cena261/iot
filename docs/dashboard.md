# Dashboard N18

- `/dashboard/checkout`: trang khách với 4 bước đặt giỏ → kiểm tra → thanh toán → hoàn tất. Hiển thị 4 dòng sản phẩm/5 chiếc chuẩn, tổng tiền 1.995.000 đ, chọn QR hoặc thẻ mô phỏng, xử lý và hóa đơn. Thiết kế trắng/đen/đỏ, minh họa sản phẩm và khay bằng SVG.
- `/dashboard/operations`: mode BULK/LEGACY, hard reset có xác nhận, ping/beep, revision/epoch/session/boot/connection, EPC lạ, tình trạng broker/catalog/device, lịch sử và doanh thu theo ngày Việt Nam.

Cả HTTP và socket dùng Basic Auth hiện có, cùng một identity; không phân quyền RBAC. Không hiện EPC, boot/connection hoặc thông tin hạ tầng ở customer view. Không v-html; tên hàng và cảnh báo render bằng interpolation. Layout một cột trên mobile, button tối thiểu 48 px, focus-visible và live status.

SYSTEM_LOADING chờ catalog/bootstrap. DEVICE_OFFLINE yêu cầu kết nối. MODE_SYNCING chờ acknowledgement. IDLE hướng dẫn Place Basket. STABILIZING yêu cầu giữ khay. READY_TO_PAY hiển thị kiểm tra giỏ. NEEDS_ATTENTION yêu cầu kiểm tra EPC lạ/đặt lại khay. ABORTED yêu cầu nhận diện lại. SCANNING là LEGACY.

Payment có các pha METHOD → PREPARED → PENDING → SUCCESS hoặc FAILED/EXPIRED. Chọn phương thức chưa tạo đơn; nút quét/chạm mô phỏng bắt đầu xử lý. Server chờ 3 giây, hoặc 30 giây khi mô phỏng timeout (không vượt hạn giỏ 120 giây). QR chứa `N18-DEMO:<attemptId>`, không phải địa chỉ chuyển tiền. Không nhập thông tin thẻ/tài khoản. Thất bại không tạo đơn; thử lại cấp attempt mới. Operations chọn kết quả cho lần xử lý tiếp theo, sau đó tự trở về mặc định thành công.

SUCCESS giữ hóa đơn 15 giây hoặc đến khi bấm Hoàn tất, kể cả máy đọc mất kết nối. Giỏ mới bị chặn trong thời gian giữ hóa đơn. Pending bị hủy nếu giỏ, epoch, identity hoặc kết nối thay đổi; tải lại trang chỉ đọc trạng thái server và không bắt đầu lại giao dịch. Nút Confirm mở chọn phương thức, hoặc bắt đầu attempt đã chuẩn bị; không trực tiếp tạo đơn.

Thiết bị kiểm tra tập EPC mỗi 1 giây trong phiên BULK. Nếu khách thêm/lấy bớt hàng, màn hình trở lại kiểm tra giỏ với tổng mới; phương thức/attempt cũ bị hủy. Nếu giỏ không đổi, giữ nguyên màn QR/thẻ/pending và token. Lấy hết hàng hiển thị màn đặt giỏ; thêm lại trong cùng phiên được nhận diện tự động. Thẻ lạ chặn thanh toán cho tới khi được lấy ra. Giỏ vẫn hết hạn sau 120 giây kể từ kiểm kê ban đầu. Mất check quá 2,5 giây làm phiên ABORTED ở lượt kiểm tra tiếp theo và cần Place Basket lại; heartbeat online không thay cho kiểm tra giỏ.

Preview có **Lấy bớt 1 món**, **Khôi phục 5 món**, **Lấy hết hàng** để thử thay đổi trước/trong thanh toán mà không tạo phiên kiểm kê mới. Cần triển khai firmware và flows có `inventory_check` cùng nhau.

Token server single-use TTL 120 s, cap 20/device; mọi mutation gắn current revision/epoch/session/identity. Token cũ bị chặn và UI nhận snapshot mới. Mode/reset làm rỗng giỏ và yêu cầu firmware đồng bộ; không hồi phục payable cart sau reconnect.

`npm run preview:checkout` chạy bản demo cục bộ. `npm run test:checkout` kiểm tra domain/runtime và Chromium thật với Node-RED + MQTT, gồm QR/thẻ, tải lại lúc pending, thất bại/thử lại và không tràn ngang tại 1366×768, 1024×768, 390×844. Template nguồn nằm trong `middleware/node-red/data/lib/`; chạy `npm run dashboard:sync` sau khi sửa để cập nhật `flows.json` dùng khi triển khai.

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
