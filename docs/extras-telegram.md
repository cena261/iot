# Hóa đơn, lịch sử và doanh thu

Winning canonical checkout commit mới được tạo tác động: lưu order trong `global.orders` (100 đơn, newest first), phát `/checkout` observation, và claim `receiptAttempts` trước gửi Telegram. Không có MQTT-in checkout; payload broker giả không đi thẳng vào history/revenue/Telegram.

Khi TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID trống, checkout vẫn thành công, log RECEIPT_SKIPPED. Khi có cấu hình, Function nội bộ tạo HTML escaped receipt, HTTP timeout 5 s. URL có token bị xóa trước logger; lỗi dùng redactSecrets. Không retry tự động receipt có thể gây trùng.

Operations hiển thị 10 đơn gần nhất và doanh thu hôm nay theo Asia/Ho_Chi_Minh. Customer chỉ hiển thị hóa đơn mô phỏng gần nhất trong success hold 5 s. Cart reset không xóa lịch sử.

Dedup dựa trên orderId và canonical processed result key của phiên. Asynchronous Node-RED localfilesystem flush vẫn có cửa sổ mất/trùng external receipt khi abrupt host crash. Không hứa exactly-once giữa persistence, MQTT và Telegram.

Chưa gửi Telegram hoặc chạy tests trong lần triển khai compile-only này. [Setup](setup-guide.md) · [Contract](decisions/uniqlo-wokwi-bulk-checkout.md).
