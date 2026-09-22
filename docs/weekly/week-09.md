# Báo cáo tuần 9 – Kiểm thử hệ thống và hoàn thiện tài liệu

Nhánh: `week-09`. Nhóm N18, đề tài 51.

## Mục tiêu theo workbook

2 giờ viết và chạy test case; 2 giờ sửa lỗi / tăng độ bền; 2 giờ hoàn thiện tài liệu, sơ đồ, source và bản nháp video. Deliverable: **báo cáo test, kiến trúc cuối cùng, sơ đồ nối dây, MQTT topics, source có chú thích, middleware flow, video demo nháp**. Tuần này không thêm scope lớn.

| Deliverable | File | Trạng thái |
|---|---|---|
| Báo cáo test (TC01–TC11 + bộ test tự động) | [`docs/test-report.md`](../test-report.md) | Xong |
| Kiến trúc cuối cùng | [`docs/architecture.md`](../architecture.md) | Xong |
| Sơ đồ nối dây | [`docs/wiring.md`](../wiring.md) | Xong |
| MQTT topics (bản chốt) | [`docs/mqtt-topics.md`](../mqtt-topics.md) | Xong |
| Middleware flow + ảnh 4 tab | [`docs/node-red-flow.md`](../node-red-flow.md) | Xong |
| Source có chú thích module chính | `firmware/src/`, `middleware/node-red/data/lib/checkout-core.cjs` | Xong |
| Kịch bản video demo | [`docs/demo-script.md`](../demo-script.md) | Xong |
| Bản nháp báo cáo kỹ thuật | [`docs/report/bao-cao-ky-thuat.md`](../report/bao-cao-ky-thuat.md) | Xong |
| Video demo nháp | nhóm tự quay theo `docs/demo-script.md` | **Chưa quay** – việc của nhóm, không chặn tuần 10 |

## Kết quả kiểm thử chạy lại đầu tuần

Toàn bộ chạy lại trên chính commit của tuần 9, số liệu chép từ output thật:

| Bộ test | Lệnh | Kết quả |
|---|---|---|
| Unit logic giỏ hàng/rule (26 case) | `npm run test:unit` | `# fail 0` |
| Black-box middleware qua HiveMQ (15 case) | `npm run test:middleware` | `# fail 0` |
| Đăng nhập dashboard (7 case) | `npm run test:dashboard` | `# fail 0` |
| Script kiểm tra log E2E (9 case) | `npm run test:e2e-assert` | `# fail 0` |
| E2E hai chiều trên Wokwi | `./scripts/e2e.sh --tag w09 --runs 1` | `E2E_OK\|tag=w09\|runs=1` |

Lần chạy E2E tuần 9: `LATENCY_A` p50 281 ms / max 423 ms, `LATENCY_B` p50 235 ms / max 239 ms, `RECONNECTS n=0` (ngưỡng 4000 ms). Minh chứng: `evidence/w09-run1-mqtt.jsonl`, `evidence/w09-run1-serial.log`, `evidence/w09-lcd-checkout.png`.

**11/11 test case TC01–TC11 đạt.** Chi tiết từng case và loại kiểm chứng: `docs/test-report.md`.

## Thay đổi trong tuần

- Thêm tài liệu: `docs/architecture.md` (sơ đồ 4 tầng, sequence uplink/downlink, máy trạng thái, sơ đồ triển khai, bảng quyết định thiết kế), `docs/wiring.md` (bảng chân từ `firmware/diagram.json`, ghi chú nguồn, lý do thay cảm biến IR bằng nút), `docs/test-report.md`, `docs/demo-script.md`, `docs/report/bao-cao-ky-thuat.md`.
- Chú thích module chính trong `firmware/src/config.h`, `mqtt_link.h`, `mqtt_link.cpp`, `main.cpp` và `checkout-core.cjs`: chỉ thêm comment, **không đổi một dòng logic nào** (diff so với `week-08`: 32 dòng thêm, 1 dòng xóa — dòng bị xóa là một comment `R4` đặt nhầm chỗ từ tuần trước, phát hiện khi review; build `SUCCESS`, unit test `# fail 0`).
- `docs/mqtt-topics.md`: chốt bản cuối — ghi rõ `request` chỉ nhận hai action `clear`/`checkout`, cập nhật `fw` thành `w07`, trỏ tới minh chứng chạy thật.
- `docs/node-red-flow.md`: thêm ảnh 4 tab của editor.
- Không có thay đổi hành vi firmware hay middleware trong tuần này.

## Vấn đề gặp phải

- Wokwi CLI chỉ chụp được từng linh kiện riêng lẻ (`take-screenshot` nhận `part-id`), không chụp được toàn mạch, nên ảnh mạch trong `docs/wiring.md` do nhóm chụp tay từ Wokwi trong VS Code.
- Node-RED editor cần đăng nhập nên ảnh 4 tab flow cũng chụp tay; không đưa credential vào script chụp màn hình.
- Số phút CI Wokwi còn lại sau tuần 9: `WOKWI_MINUTES_LEFT=17` (xem `docs/decisions/connectivity-spike.md`). Tuần 10 cần tối thiểu 3 phút cho một lần chạy E2E; nếu thiếu, nhóm đổi sang tài khoản Wokwi khác như đã thống nhất.

## Mục tiêu tuần 10

Nhánh `week-10` chỉ hoàn thiện phần được chấm: hồi quy lần cuối, checklist deliverable, chuẩn bị Q&A, báo cáo `.docx` và slide `.pptx`, quay video demo — **không thêm tính năng**. Các phần mở rộng (lịch sử đơn hàng, thống kê doanh thu, thông báo Telegram) chỉ được gộp vào nhánh `main` sau đó.
