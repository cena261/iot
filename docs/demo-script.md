# Demo năm phút · bulk checkout

Trước demo: chạy `npm run preview:checkout` để thử hoàn toàn trên máy, hoặc một Node-RED instance cùng firmware Wokwi đã compile và `.env` cục bộ. Preview đã được kiểm tra bằng Chromium với MQTT có chữ ký; phần Wokwi/thiết bị thật cần chạy riêng.

1. **0:00–0:45:** giới thiệu bốn tầng và simulation boundary: selector mô phỏng output UHF/RAIN; MFRC522 chỉ LEGACY, không anti-collision.
2. **0:45–1:45:** gạt DIP nấc 1–5 sang ON, đọc LCD selected count, Place Basket một lần. Chỉ ra hai AIRism gộp qty=2, bốn dòng/năm chiếc/tổng kỳ vọng 1.995.000 đ.
3. **1:45–2:30:** chọn Tiếp tục thanh toán (hoặc Confirm), chọn QR/thẻ, bấm quét/chạm mô phỏng. Chờ khoảng 3 giây, chỉ ra receipt/order ID, LCD/LED/buzzer khi thành công. Chọn Hoàn tất hoặc chờ 15 giây. Preview không gửi Telegram hay ghi Neon; không công bố latency phần cứng nếu chưa đo.

   Trước khi chốt đơn, có thể minh họa lấy bớt một món (tắt selector trên Wokwi hoặc bấm **Lấy bớt 1 món** trong preview). Thiết bị đọc lại mỗi giây; giỏ cập nhật 5→4 món, tổng 1.995.000→1.746.000 đ, hủy payment cũ và yêu cầu kiểm tra/chọn phương thức lại. Giỏ không đổi vẫn thanh toán bình thường; đừng mô tả heartbeat 20 giây là tín hiệu kiểm kê.
4. **2:30–3:30:** gạt thêm nấc 6, Place Basket; giải thích whole-basket rejection và disabled confirm. Gạt nấc 6 về OFF, Làm lại, đặt lại khay.
5. **3:30–4:30:** Operations: epoch/revision/session, history/revenue, ping giữ phiên; đổi LEGACY làm rỗng giỏ và cần đồng bộ mới, trình bày MFRC522 tuần tự nếu muốn.
6. **4:30–5:00:** thử Thất bại/Hết thời gian ở Operations, hoặc ngắt máy đọc lúc đang thanh toán: không có đơn mới. Reconnect yêu cầu đặt lại khay. Nhắc QR/thẻ đều là mô phỏng; uplink có ký HMAC và vẫn còn cửa sổ crash khi gửi receipt bên ngoài.

Sau đơn thành công, nút selected vẫn giữ bit như các món còn trong khay; bỏ chọn để mô phỏng lấy hàng. Video/upload/visual review/student hours đều thuộc người dùng và thành viên, không tự ghi hoàn thành.
