# Kịch bản quay video demo (5 phút)

Dùng cho video demo nộp kèm (deliverable #8: "demo kịch bản bình thường + ít nhất một tình huống cảnh báo/lỗi"). Quay bằng QuickTime (Cmd+Shift+5 → Record Entire Screen), mic bật để thuyết minh.

## Chuẩn bị trước khi bấm ghi

```bash
./scripts/middleware.sh up                 # Node-RED
# mở http://127.0.0.1:1880/dashboard và đăng nhập trước
```

- Mở sẵn 3 cửa sổ: **Wokwi** (VS Code hoặc web), **Dashboard**, **Terminal**.
- Xóa giỏ trước khi quay: bấm "Xóa giỏ" trên dashboard.
- Tắt thông báo hệ thống; **không để lộ** file `.env`, cửa sổ HiveMQ có mật khẩu, hay lịch sử terminal có credential.
- Thứ tự người nói: mỗi thành viên thuyết minh đúng tầng mình phụ trách (`docs/project-scope.md` mục 6).

## Phân cảnh

| # | Thời lượng | Nội dung | Người nói | Màn hình |
|---|---:|---|---|---|
| 1 | 0:00–0:40 | Giới thiệu đề tài và kiến trúc 4 tầng: RFID → MQTT → Node-RED → Dashboard. Chỉ vào sơ đồ `docs/architecture.md` | Cả nhóm mở đầu, SV1 dẫn | Sơ đồ kiến trúc |
| 2 | 0:40–1:10 | Tầng 1: mạch Wokwi, các linh kiện và chân nối; chạy mô phỏng, chờ `MQTT_OK` | SV1 – Sensing/Embedded | Wokwi |
| 3 | 1:10–2:10 | **Kịch bản chuẩn:** quét Coca Cola → Oreo → Milk. Chỉ LCD đổi theo từng lần quét và dashboard cập nhật **30.000 đ** | SV1 quét, SV3 chỉ dashboard | Chia đôi Wokwi + Dashboard |
| 4 | 2:10–2:35 | **Lỗi 1 – thẻ lạ:** quét Key Fob → LCD `UNKNOWN ITEM`, LED đỏ, cảnh báo `UNKNOWN_UID` trên dashboard, tổng tiền **không đổi** | SV2 – Middleware | Chia đôi |
| 5 | 2:35–2:55 | **Lỗi 2 – quét trùng:** quét lại Oreo ngay → `DUPLICATE`, tổng không đổi; quét lại sau 2 giây → được tính | SV2 | Chia đôi |
| 6 | 2:55–3:20 | **Lỗi 3 – IR hết giờ:** bấm giữ nút IR rồi thả, không quét thẻ → sau ~10 giây LCD `TAG NOT FOUND`, cảnh báo `TAG_TIMEOUT` | SV2 | Chia đôi |
| 7 | 3:20–3:45 | **Thanh toán:** bấm Confirm → LCD `CHECKOUT OK / TOTAL 30,000`, hóa đơn mô phỏng hiện trên dashboard, giỏ về 0. Bấm Confirm lần nữa khi giỏ rỗng → `EMPTY CART` | SV1 + SV3 | Chia đôi |
| 8 | 3:45–4:10 | **Điều khiển từ xa:** trên dashboard bấm "Thử còi" (thiết bị kêu, LED xanh) rồi "Xóa giỏ" (LCD `CART CLEARED`) — chứng minh chiều Application → Device | SV3 – Application | Chia đôi |
| 9 | 4:10–4:35 | **Middleware chết:** chạy `./scripts/middleware.sh down`, quét một thẻ → sau 6 giây LCD `NO RESPONSE / CHECK SERVER`. Bật lại bằng `./scripts/middleware.sh up` | SV2 | Terminal + Wokwi |
| 10 | 4:35–5:00 | Tổng kết: 6 rule tự động ở middleware, 2 lớp bảo vệ ở thiết bị, kết quả test 11/11 case; mời xem `docs/test-report.md` | Cả nhóm | Báo cáo test |

## Câu thuyết minh gợi ý

- Cảnh 3: "Mỗi lần quét, ESP32 chỉ gửi UID lên MQTT. Node-RED tra Product DB, cộng vào giỏ rồi trả về dòng chữ cho LCD — thiết bị không giữ giá sản phẩm."
- Cảnh 4: "Thẻ này không có trong Product DB nên middleware từ chối, tổng tiền giữ nguyên và dashboard hiện cảnh báo."
- Cảnh 6: "Cảm biến IR báo có hàng nhưng không đọc được thẻ. Rule tự động của tuần 7 sẽ cảnh báo sau 5 giây; ở đây chờ 10 giây vì cộng thêm dự phòng độ trễ mạng."
- Cảnh 8: "Nút Xóa giỏ trên dashboard đi vào **đúng** node logic mà lệnh MQTT dùng, nên không có logic trùng lặp ở hai nơi."
- Cảnh 9: "Middleware tắt. Thiết bị tự phát hiện sau 6 giây và báo cho khách, thay vì đứng im."

## Nếu muốn chạy tự động thay vì quét tay

Toàn bộ kịch bản 3–7 đã có sẵn trong scenario E2E: `./scripts/e2e.sh --tag demo --runs 1`. Có thể quay màn hình lúc chạy lệnh này rồi chèn thêm phần thuyết minh, nhưng bản quay tay ở Wokwi dễ theo dõi hơn cho người xem.

## Checklist sau khi quay

- [ ] Video thấy rõ cả LCD (Wokwi) và dashboard.
- [ ] Có ít nhất 3 tình huống lỗi (thẻ lạ, quét trùng, IR hết giờ hoặc middleware chết).
- [ ] Không lộ mật khẩu, token, hay nội dung `.env`.
- [ ] Đặt link video (Drive/YouTube không công khai) vào `docs/weekly/week-09.md` và `docs/deliverables-checklist.md` (tạo ở tuần 10).
