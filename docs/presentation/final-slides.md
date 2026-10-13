# N18 · Smart Checkout theo giỏ hàng

## 1. Vấn đề và kết quả

Thay quét tuần tự bằng một Place Basket cho nhiều garment. Khách kiểm tra tổng rồi xác nhận thanh toán mô phỏng.

## 2. Bốn tầng IoT

Selectors/IR/MFRC522 → ESP32/Wi-Fi/HiveMQ TLS → Node-RED state/catalog → Customer/Operations Dashboard. Downlink về LCD/LED/buzzer.

## 3. Ranh giới mô phỏng

Sáu selector mô phỏng đầu ra UHF/RAIN inventory. MFRC522 chỉ LEGACY một thẻ, không multi-tag RF/anti-collision. Không payment gateway.

## 4. Identity và đúng số lượng

Năm EPC chuẩn, bốn SKU, AIRism qty 2. Tổng kỳ vọng 1.995.000 đ, không phải số đo. Giá từ server. Hai cycle cùng captured set, không cộng dồn replay.

## 5. Trạng thái an toàn

bootId + connectionId + epoch + session + seq + revision; CAS commit. Unknown/partial/stale/expired không payable; reconnect yêu cầu giỏ mới.

## 6. Trải nghiệm

Customer đơn giản; Operations diagnostics/history/revenue. Basic Auth chung; single-use tokens chặn thao tác cũ. Confirm chỉ bật khi ready.

## 7. Order và receipt

Winner tạo một order/result; history dedup; Telegram attempt claim. Async persistence có abrupt-crash window.

## 8. Trạng thái bàn giao

Code và compile-only; không có test/live evidence mới. Wokwi, B01–B15, TC01–TC11, latency, video và visual review: PENDING_USER_ACTION.

## 9. Demo và phân công

Dùng docs/demo-script.md. Nhóm tự xác nhận presenter, giờ làm thật và video URL. Nội dung này chưa phải slide đã được duyệt hình thức.
