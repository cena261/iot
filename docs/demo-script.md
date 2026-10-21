# Demo năm phút · bulk checkout

Trước demo: một Node-RED instance, `.env` cục bộ, Dashboard Basic Auth, firmware đã compile. Chưa có bằng chứng live mới; người dùng tự chạy Wokwi và xác nhận sau bàn giao.

1. **0:00–0:45:** giới thiệu bốn tầng và simulation boundary: selector mô phỏng output UHF/RAIN; MFRC522 chỉ LEGACY, không anti-collision.
2. **0:45–1:45:** gạt DIP nấc 1–5 sang ON, đọc LCD selected count, Place Basket một lần. Chỉ ra hai AIRism gộp qty=2, bốn dòng/năm chiếc/tổng kỳ vọng 1.995.000 đ.
3. **1:45–2:30:** nhấn Confirm hoặc Dashboard xác nhận một lần, chỉ ra receipt/order ID, LCD/LED/buzzer và Telegram nếu có cấu hình. Không công bố latency nếu chưa đo.
4. **2:30–3:30:** gạt thêm nấc 6, Place Basket; giải thích whole-basket rejection và disabled confirm. Gạt nấc 6 về OFF, Làm lại, đặt lại khay.
5. **3:30–4:30:** Operations: epoch/revision/session, history/revenue, ping giữ phiên; đổi LEGACY làm rỗng giỏ và cần đồng bộ mới, trình bày MFRC522 tuần tự nếu muốn.
6. **4:30–5:00:** reconnect hủy basket cũ, phải đặt lại khay. Nhắc payment mô phỏng, broker chưa ký uplink và crash receipt window.

Sau đơn thành công, nút selected vẫn giữ bit như các món còn trong khay; bỏ chọn để mô phỏng lấy hàng. Video/upload/visual review/student hours đều thuộc người dùng và thành viên, không tự ghi hoàn thành.
