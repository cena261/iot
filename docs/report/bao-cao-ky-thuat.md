# Báo cáo kỹ thuật · Smart Checkout bulk trên Wokwi

Nhóm N18 — Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú, Diệp Thái Khang. Đề tài 51. Bản nháp kỹ thuật cho nhánh `redesign/uniqlo-dayo`, cập nhật 2026-10-11. Chưa phải báo cáo kết quả kiểm thử cuối kỳ.

## 1. Mục tiêu

Mô phỏng quầy thanh toán theo giỏ: khách đặt ít nhất năm garment vào khay, một Place Basket tạo inventory, giao diện cho kiểm tra số lượng/tổng và xác nhận một lần. LCD/LED/buzzer phản hồi; hóa đơn mô phỏng, history/revenue và Telegram tùy cấu hình.

## 2. Phạm vi và tính trung thực

Sáu selector đại diện EPC đã nằm trong vùng đọc UHF/RAIN. Wokwi chỉ emulates output inventory, không RF/anti-collision. MFRC522 vẫn là một-tag reader trong LEGACY, không được mô tả là đọc đồng thời nhiều garment. Không phần cứng thật, payment gateway hay quản lý tồn kho thương mại.

## 3. Kiến trúc bốn tầng

Perception: sáu nút selected, Place Basket/IR, Confirm và MFRC522 legacy. Network: ESP32 Wi-Fi, NTP, TLS MQTT HiveMQ. Processing: Node-RED, catalog/tag registry, pure state transition và CAS commit. Application: Dashboard 2.0 Customer/Operations, order history/revenue, Telegram. Downlink MQTT display quay lại LCD/LED/buzzer. Chi tiết tại [architecture](../architecture.md).

## 4. Dữ liệu và thuật toán

EPC uppercase 24 hex nhận diện mỗi chiếc. Registry ánh xạ năm EPC vào bốn SKU; hai EPC AIRism khác nhau cho qty=2. SKU/name/price do catalog middleware sở hữu; products.json UID legacy được giữ riêng.

ESP32 chụp selected set một lần, cycle 1 complete=false rồi cycle 2 complete=true sau >=300 ms. Middleware cần cùng device/boot/connection/epoch/session/signature, seq liên tiếp và deadline 5 s. Giỏ mới thay nguyên tử; unknown/unstable không tạo partial payable cart. Stable empty trở về IDLE. Ready timeout 120 s.

Bộ chuẩn kỳ vọng (không phải kết quả đo): AIRism 249.000 đ ×2, Linen 599.000 đ ×1, Chino 799.000 đ ×1, Cotton socks 99.000 đ ×1; tổng **1.995.000 đ**, năm chiếc/bốn dòng.

## 5. Trạng thái và độ tin cậy

Canonical `deviceStates` persisted, retained mode/session/cart chỉ projection. Domain IDLE/STABILIZING/READY_TO_PAY/NEEDS_ATTENTION/SCANNING/ABORTED. UI ưu tiên loading/offline/sync/success.

bootId một boot, connectionId mỗi handshake, modeEpoch middleware, sessionId cycle1, seq uint32 và revision CAS ràng buộc mutation. Same replay no-op; conflict/stale bị chặn. Checkout result cap100, history dedup orderId, tác động chỉ sau winning commit. Reconnect/offline/startup abort và cần live acknowledgement mới + Place Basket mới. Startup rebase lên trên retained floors, không tin payable projection.

LEGACY giữ duplicate window2s, tag timeout5s, abandoned cart timeout cấu hình. Mọi nguồn ingest đều đi qua state boundary; BULK và LEGACY không sửa giỏ đồng thời.

## 6. Giao diện và bảo mật

Customer chỉ thấy sản phẩm/tổng/hướng dẫn/hóa đơn; Operations có EPC diagnostics, generations, mode/reset/ping/beep/history/revenue. Responsive layout, focus-visible, 48px buttons, Vue escaped interpolation. Cả HTTP và socket giữ Basic Auth; hai trang không phải RBAC.

Dashboard server phát random32hex token, single-use TTL120s/cap20 per configured device. Token bind revision/epoch/session/boot/connection/target mode. Browser chỉ action/token <=256bytes. Broker request mutation bị bỏ; checkout topic observation-only. Device allowlist chặn cấp state tùy ý; uplink broker chung vẫn chưa cryptographically authenticated.

## 7. Hóa đơn và crash boundary

Winning order lưu history/revenue theo ngày Việt Nam và claim receipt attempt trước HTTP Telegram. Khi thiếu cấu hình, log RECEIPT_SKIPPED, không ảnh hưởng order. URL token được strip trước logger, receipt HTML escaped. Asynchronous localfilesystem flushing có cửa sổ mất/trùng external receipt khi abrupt crash, không exactly-once xuyên hệ thống.

## 8. Trạng thái xác minh

Theo yêu cầu người dùng, phiên này chỉ code, compile firmware và kiểm tra cú pháp Node/JSON/Function nodes. Không tạo/chạy tests hoặc scripts mới; chưa chạy Wokwi CLI, chưa có B01–B15/TC01–TC11 result mới, chưa đo latency, chưa xác nhận responsive/auth runtime hoặc Telegram delivery. Mục tiêu <=4000ms mỗi chiều còn chờ phép đo thực tế.

Evidence lịch sử của week/main không dùng chứng nhận bulk. Office/PDF/visual review, video publication và actual student hours đều PENDING_USER_ACTION. [Bàn giao](../deliverables-checklist.md).

## 9. Demo và giới hạn

[Kịch bản năm phút](../demo-script.md): chọn năm tag → Place Basket → giỏ → confirm → feedback → tag6 lỗi → recovery → Operations/LEGACY. Các GPIO strapping-capable chỉ dùng Wokwi, không phải PCB recommendation. Chọn bit giữ trạng thái sau order, người demo phải bỏ chọn để mô phỏng lấy hàng.

Phát triển tiếp sau user validation: hoàn thiện live evidence/correlation, số đo latency, report/slide xuất bản đã duyệt, và nghiên cứu reader UHF thật/signature nếu chuyển khỏi môi trường mô phỏng.
