# Hướng dẫn demo tuần 6

## Yêu cầu tuần 6 (theo Excel)

- **Mục tiêu:** Tầng 4 – Application / Platform.
- **Nội dung:** dashboard/ứng dụng · điều khiển từ xa và cảnh báo · kiểm tra phân quyền và trạng thái thiết bị.
- **Deliverable:** ứng dụng/dashboard hoạt động.
- **Mốc nghiệm thu:** **M3 – Full 4-Layer IoT**: đủ Sensing → Network → Middleware → Application.
- Dòng đề tài 51 yêu cầu thêm: hiển thị giỏ hàng và tổng tiền, gửi hóa đơn mô phỏng.

Demo phải chứng minh: dashboard chạy, có cảnh báo, điều khiển được thiết bị từ dashboard, có đăng nhập, và đủ 4 tầng thông suốt.

## Chuẩn bị trước giờ báo cáo

1. **Nhánh và Node-RED:** đang ở nhánh `week-06`, firmware đã build (`w06`). Khởi động Node-RED của tuần 6:
   ```bash
   ./scripts/middleware.sh up
   ```
2. **Mở dashboard** tại <http://127.0.0.1:1880/dashboard>, đăng nhập bằng tài khoản dashboard trong `.env` (`DASHBOARD_USER`, khác tài khoản admin của Node-RED editor).
3. **Bấm "Xóa giỏ"** trên dashboard để bắt đầu từ giỏ rỗng.
4. **Mở VS Code** tại thư mục `firmware/`, chạy `Wokwi: Start Simulator`, mở Serial Monitor. Chưa bấm chạy.
5. **Xếp màn hình:** Wokwi bên trái, dashboard bên phải. Tuần này không cần terminal.
6. **Thẻ RFID trong Wokwi:** bấm vào đầu đọc RFID để chọn thẻ — **thẻ 1 = Coca Cola**, **thẻ 2 = Oreo**, **thẻ 3 = Milk**, **thẻ 6 = Key Fob** (thẻ lạ).
7. **An toàn:** không mở `.env`, không mở trang HiveMQ Console trên màn hình chiếu.

## Kịch bản demo (~3 phút 30)

| # | Bạn làm | Người xem thấy | Câu nói |
|---|---|---|---|
| 1 | Chỉ vào dashboard trước khi chạy mô phỏng | Khu vực "Thiết bị" báo **Offline** | "Đây là dashboard cho nhân viên. Hiện thiết bị chưa chạy nên đang báo offline." |
| 2 | Bấm ▶ chạy mô phỏng | Dashboard chuyển **Online**, hiện firmware `w06` | "Thiết bị vừa kết nối, dashboard cập nhật trạng thái ngay." |
| 3 | Quét **Coca Cola** | LCD `Coca Cola / TOTAL 10,000`. Dashboard: bảng giỏ có 1 dòng, tổng **10.000 đ** | "Thiết bị gửi mã thẻ, Node-RED xử lý, rồi kết quả hiện đồng thời trên LCD của khách và dashboard của nhân viên." |
| 4 | Quét **Oreo**, rồi **Milk** | Bảng giỏ 3 dòng, tổng **30.000 đ** | "Dashboard hiện từng dòng sản phẩm, số lượng, đơn giá và thành tiền." |
| 5 | Quét **Key Fob** | LCD `UNKNOWN ITEM`, LED đỏ. Dashboard: thông báo nổi lên + dòng mới trong bảng cảnh báo `UNKNOWN_UID` | "Đây là **cảnh báo**: thẻ lạ bị từ chối, nhân viên thấy ngay trên dashboard." |
| 6 | Bấm **Confirm** trên mạch | LCD `CHECKOUT OK / TOTAL 30,000`. Dashboard: **hóa đơn mô phỏng** hiện đủ 3 món, giỏ về 0, đơn mới trong bảng "10 đơn gần nhất" | "Khách xác nhận thanh toán, Node-RED tạo đơn hàng và dashboard hiện hóa đơn." |
| 7 | Quét **Coca Cola**, rồi bấm **"Xóa giỏ"** trên dashboard | LCD `CART CLEARED`, giỏ trên dashboard về 0 | "Đây là **điều khiển từ xa**: nhân viên bấm trên dashboard, lệnh đi qua Node-RED và broker xuống thiết bị." |
| 8 | Bấm **"Thử còi"** | Còi kêu, LED xanh nháy. Serial: `RX|command|cmd=beep|` | "Lệnh thử còi đi thẳng xuống thiết bị." |
| 9 | Bấm **"Ping thiết bị"** | Ô "Lần cuối thấy" trên dashboard cập nhật giờ mới | "Ping để kiểm tra thiết bị còn sống." |
| 10 | Mở cửa sổ ẩn danh, vào lại địa chỉ dashboard | Trình duyệt hỏi tên đăng nhập và mật khẩu | "Dashboard bắt buộc đăng nhập, người ngoài không xem hay điều khiển được." |
| 11 | *(Tùy chọn)* Bấm ⏹ dừng mô phỏng, chờ khoảng 20 giây | Dashboard chuyển **Offline** | "Thiết bị tắt đột ngột, broker tự báo offline thay nó, dashboard cập nhật ngay." |

Lưu ý bước 6: nút "Thanh toán" trên dashboard cho kết quả y hệt nút Confirm trên mạch. Nếu còn thời gian, quét thêm một món rồi bấm "Thanh toán" trên dashboard để cho thấy điều này.

## Lời thuyết trình (khoảng 1 phút, nói trước khi demo)

> "Tuần 6 nhóm làm **Tầng 4 – Application**, dùng Node-RED Dashboard. Đây là mốc **M3**: hệ thống đã đủ 4 tầng, từ cảm biến cho tới ứng dụng.
>
> Dashboard dành cho nhân viên quầy, có 3 nhóm chức năng.
> Thứ nhất là **theo dõi**: trạng thái thiết bị, giỏ hàng, tổng tiền, hóa đơn và lịch sử sự kiện.
> Thứ hai là **cảnh báo**: khi có thẻ lạ, quét trùng hay thanh toán giỏ rỗng, dashboard hiện thông báo ngay.
> Thứ ba là **điều khiển từ xa** với 4 nút: Thanh toán, Xóa giỏ, Ping thiết bị và Thử còi.
>
> Một điểm thiết kế: nút Thanh toán và Xóa giỏ trên dashboard đi vào đúng đoạn xử lý mà nút Confirm trên thiết bị dùng, nên quy tắc nghiệp vụ chỉ nằm một chỗ.
>
> Về phân quyền: dashboard bắt buộc đăng nhập, dùng tài khoản riêng tách khỏi tài khoản quản trị Node-RED."

Khi kết thúc demo, nói thêm: *"Như vậy hệ thống đã đủ 4 tầng và dữ liệu đi được cả hai chiều: từ thiết bị lên dashboard, và từ dashboard xuống thiết bị. Phần đăng nhập có 7 test tự động kiểm tra, kể cả việc chặn kết nối từ website lạ."*

## Nếu demo trực tiếp gặp sự cố

- **Wokwi hoặc mạng hỏng:** mở ảnh `evidence/w06-dashboard-full.png` (dashboard đủ các khu vực) và `evidence/w06-serial.log` (thiết bị nhận lệnh từ dashboard).
- **Dashboard trắng hoặc không cập nhật:** tải lại trang và đăng nhập lại.
- **Wokwi báo lỗi `1006`:** chạy lại một lần.

## Sau buổi báo cáo

```bash
./scripts/middleware.sh down
git switch main
./scripts/middleware.sh up    # chỉ khi cần dùng lại Node-RED của bản hoàn chỉnh
```
