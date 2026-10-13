# Phạm vi Smart Checkout bulk

Kết quả mong muốn: chọn ít nhất năm garment EPC trong Wokwi, Place Basket một lần, nhận giỏ đủ số lượng/tổng tiền, xác nhận một lần và nhận hóa đơn mô phỏng cùng LCD/LED/buzzer. Giữ bốn tầng IoT, uplink/downlink, automation và authentication.

Sáu selector mô phỏng garment đã nằm trong vùng kiểm kê UHF/RAIN. Đây không phải mô phỏng RF/anti-collision; MFRC522 chỉ dùng cho LEGACY một thẻ mỗi lần. Không cần phần cứng thật, cổng thanh toán, React, dịch vụ backend mới, đa cửa hàng hay RBAC.

Node-RED sở hữu catalog/giá; EPC riêng cho mỗi garment; hai EPC AIRism cùng SKU. BULK đối chiếu tập EPC và thay giỏ nguyên tử, không cộng dồn từng sự kiện. LEGACY vẫn dùng UID-keyed products.json riêng.

Nhánh thực hiện `redesign/uniqlo-dayo`. Theo chỉ dẫn ngày 2026-10-11, lần này chỉ triển khai và compile, bỏ phần tạo/chạy test và script. Kết quả live, evidence, số đo và xác nhận con người còn chờ người dùng. Xem [hợp đồng](decisions/uniqlo-wokwi-bulk-checkout.md) và [bàn giao](deliverables-checklist.md).
