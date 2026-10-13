# Chuẩn bị bảo vệ

Mỗi thành viên cần giải thích cả bốn tầng; nhóm tự xác nhận phân công.

1. Vì sao Wokwi selector là output UHF inventory, còn MFRC522 không multi-tag?
2. Vì sao hai EPC cùng SKU là hai chiếc nhưng replay cùng EPC không thêm qty?
3. Cycle 1/2, captured snapshot, deadline và empty basket khác nhau thế nào?
4. bootId, connectionId, modeEpoch, sessionId, seq và revision giải quyết lỗi nào?
5. Tại sao ping không hủy giỏ, còn reconnect phải hủy?
6. CAS commit ngăn hai confirmation tạo hai order thế nào?
7. Browser single-use token ràng buộc snapshot ra sao? Vì sao customer/operations không phải RBAC?
8. Unknown tag/partial inventory có được thanh toán phần đã biết không?
9. READY expiry và legacy abandoned/tag timeout hoạt động ở tầng nào?
10. Giá lấy từ đâu? Device có thể tự gửi price không?
11. Telegram claim khác exactly-once external delivery thế nào khi crash?
12. Compile chứng minh điều gì, và không chứng minh live MQTT/Dashboard/Wokwi điều gì?

Không có câu trả lời bằng số đo latency hay kết quả test mới cho đến khi người dùng thực hiện.
