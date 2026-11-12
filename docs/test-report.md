# Báo cáo kiểm thử – Smart Checkout (đề tài 51)

Báo cáo kiểm thử của sản phẩm cuối kỳ trên nhánh `main`. Mô tả từng test case (input, xử lý, output mong đợi, bộ test phủ case đó): [`test-cases.md`](test-cases.md).

## 1. Các bộ test

| Bộ test | Lệnh | Phạm vi | Cần gì |
|---|---|---|---|
| Unit | `npm run test:unit` | Logic giỏ hàng và rule R1–R9 (`checkout-core.cjs`), outbox và ánh xạ Product DB (`neon-store.cjs`), đối chiếu danh sách `display.type` giữa middleware và firmware | Không cần mạng |
| Kiểm tra log E2E | `npm run test:e2e-assert` | Script `tests/e2e/assert-e2e-log.mjs` trên dữ liệu mẫu `tests/e2e/fixtures/` | Không cần mạng |
| DB | `npm run test:db` | Schema, seed không ghi đè, ghi đơn qua outbox và đọc doanh thu trên Neon thật, trong một schema tạm bị xóa sau khi chạy | `NEON_DATABASE_URL` |
| Black-box middleware | `npm run test:middleware` | Toàn bộ rule qua HiveMQ + Node-RED với thiết bị `test01`, cùng hóa đơn Telegram (hoặc `RECEIPT_SKIPPED` khi chưa cấu hình) | Node-RED đang chạy, credential tester |
| Đăng nhập dashboard | `npm run test:dashboard` | Trang và socket.io của Dashboard 2.0 | Node-RED đang chạy, `DASHBOARD_USER`/`DASHBOARD_PASS` |
| Wokwi E2E | `./scripts/e2e.sh [--tag NAME] [--runs N]` | Kịch bản `firmware/tests/e2e.test.yaml`, hai chiều thiết bị ↔ ứng dụng, đo độ trễ | Node-RED đang chạy, Wokwi CLI + token, tốn phút CI Wokwi |

`npm test` chạy lần lượt unit, kiểm tra log E2E, DB, black-box middleware và đăng nhập dashboard; nó không chạy Wokwi.

**Kịch bản Wokwi E2E**, theo thứ tự: Coca Cola + Oreo + Oreo quét lại sau 300 ms (quét trùng) + Milk = 30.000 đ; Key Fob (thẻ lạ); voucher NFC `GIAM10` → 27.000 đ; Confirm → `CHECKOUT OK / TOTAL 27,000`. Khách kế tiếp quét Coca Cola, ứng dụng gửi `request remove` (`tests/e2e/remote-remove-after-checkout.mjs`) → `ITEM_REMOVED`; quét Oreo rồi thẻ quản lý → `MANAGER CLEAR`; Confirm trên giỏ rỗng → `EMPTY_CART`; quét Milk rồi giữ Confirm → `CART CLEARED`; cuối cùng nhấn IR mà không quét thẻ → `TAG_TIMEOUT`.

Sau mỗi lần chạy, `assert-e2e-log.mjs` kiểm trên log MQTT và log serial: đúng một tin `checkout` với `subtotal` 30000, `discount` 3000, `voucherCode` `GIAM10`, `total` 27000 và 3 SKU; đủ các cảnh báo `DUPLICATE_SCAN`, `UNKNOWN_UID`, `MANAGER_CLEAR`, `TAG_TIMEOUT`, `EMPTY_CART`; có display `VOUCHER_APPLIED`, `ITEM_REMOVED` và tin giữ Confirm; có trạng thái online live và LWT live sau sự kiện cuối của thiết bị. Nó in:

- `LATENCY_A`: từ lúc laptop nhận tin `rfid` tới lúc nhận `display` trả lời (broker + middleware, đồng hồ laptop).
- `LATENCY_B`: vòng khứ hồi trên thiết bị, từ lúc quét tới lúc nhận `display` (đồng hồ mô phỏng).
- `RECONNECTS`: số lần thiết bị mất kết nối broker trong lần chạy.

Ngưỡng độ trễ cho phép là 4000 ms cho cả hai. Một lần chạy mất khoảng 80 giây thời gian thật; tài khoản Wokwi CI chỉ có khoảng 50 phút mỗi tháng, nên chạy E2E có chủ đích. Chạy với `--tag NAME` thì log được lưu vào `evidence/<NAME>-run<k>-mqtt.jsonl`, `evidence/<NAME>-run<k>-serial.log` và `evidence/<NAME>-lcd-checkout.png`; tag đã có thì runner từ chối ghi đè.

## 2. Kết quả lần chạy cuối

| Bộ test | Kết quả |
|---|---|
| Unit | 61/61 đạt (`npm run test:unit`, 12/11/2026) |
| DB | 2/2 đạt trên Neon thật, schema tạm được xóa sau khi chạy (`npm run test:db`) |
| Black-box middleware | 22 đạt, 1 bỏ qua có chủ đích (ca "Telegram chưa cấu hình" không chạy khi máy đã cấu hình Telegram) (`npm run test:middleware`) |
| Đăng nhập dashboard | 7/7 đạt (`npm run test:dashboard`) |
| Kiểm tra log E2E | 11/11 đạt (`npm run test:e2e-assert`) |
| Wokwi E2E | 2/2 lần chạy liên tiếp đạt (`./scripts/e2e.sh --tag final --runs 2`). Lần 1: LATENCY_A p50 253 ms, max 330 ms; LATENCY_B p50 477 ms, max 543 ms; 91 s. Lần 2: LATENCY_A p50 244 ms, max 376 ms; LATENCY_B p50 483 ms, max 607 ms; 78 s. Cả hai lần 0 lần kết nối lại, mỗi lần tạo đúng một đơn 27.000 đ (tạm tính 30.000 đ, voucher GIAM10 giảm 3.000 đ) trong `checkout.orders`. |

Minh chứng của lần chạy E2E: `evidence/final-run1-mqtt.jsonl`, `evidence/final-run1-serial.log`, `evidence/final-run2-mqtt.jsonl`, `evidence/final-run2-serial.log`, `evidence/final-lcd-checkout.png`.

Hóa đơn Telegram nhận trên điện thoại: `evidence/telegram-receipt.png`.

## 3. Lỗi đã phát hiện và sửa trong quá trình kiểm thử

| Lỗi | Phát hiện bởi | Cách sửa | Test chặn tái diễn |
|---|---|---|---|
| Lệnh hiển thị từ xa xóa mất màn hình của thiết bị (kể cả màn hình thanh toán) | Code review | Màn hình local luôn hủy bộ hẹn giờ của lệnh từ xa | Các scenario Wokwi |
| Một lần thử kết nối có thể làm thiết bị đứng khoảng 165 s | Code review | Đặt timeout TCP 5 s, TLS 10 s, chờ broker 5 s | Các scenario Wokwi |
| Lệnh `reconnect` retained gây kết nối lại vô hạn | Code review | Bỏ qua lệnh đến trong 3 s đầu sau khi kết nối | Firmware + scenario |
| Socket dashboard nhận kết nối từ website khác nếu trình duyệt đã lưu mật khẩu | Code review | Khôi phục hai lớp chặn mặc định của Dashboard 2.0 trước khi kiểm tra mật khẩu | `npm run test:dashboard` |
| Rule IR timeout báo sai khi mạng/mô phỏng chậm | Chạy thật trên Wokwi | Timer Node-RED chờ 10 s (5 s rule + 5 s dự phòng) | Black-box R4 + scenario `w07-tag-cancel` |
| IR báo sai khi thẻ được đọc **trước** tín hiệu IR, hoặc khi đã thanh toán/xóa giỏ | Code review | Bỏ qua IR nếu vừa đọc thẻ trong 5 s; thanh toán/xóa giỏ/giỏ bỏ dở đều hủy timer | Black-box 4 case R4 |
| Node-RED không nhận ra thiết bị vừa khởi động lại khi hai lần boot báo cùng `uptimeS` | Review minh chứng E2E | `scanClockRestarted`: reset mốc chống trùng cả khi thiết bị online lại sau offline | Unit `scanClockRestarted` |
| Script kiểm tra log E2E có thể đánh fail một lần chạy đúng (độ trễ A âm vài ms) | Code review | Chặn dưới ở 0 cho độ trễ A, giữ kiểm tra chặt cho độ trễ B | `npm run test:e2e-assert` |
| Wokwi chạy chậm hơn thời gian thực khoảng 10 lần, broker ngắt thiết bị giữa kịch bản | Chạy thật trên Wokwi | `loop()` nhường 10 ms mỗi vòng | Wokwi E2E (`RECONNECTS`) |
| Mất gói SNTP đầu tiên giữ thiết bị không có giờ, không kết nối được TLS | Chạy thật trên Wokwi | Hỏi ba server SNTP, hỏi lại mỗi 10 s (`NTP_WAIT\|`) | Mọi scenario Wokwi chờ `MQTT_OK` |

## 4. Giới hạn đã biết

- **Mô phỏng, không phải phần cứng thật.** Kết quả không chứng minh độ tin cậy RF ngoài đời; UID không phải cơ chế xác thực an toàn, nên thẻ quản lý và voucher chỉ phù hợp cho demo.
- **Wokwi Cloud chạy nhanh chậm khác nhau.** Vì keepalive MQTT tính theo thời gian mô phỏng, thiết bị đứng yên lâu có thể bị broker ngắt; các scenario được thiết kế để không phụ thuộc vào khoảng chờ dài.
- **`LATENCY_B` đo bằng đồng hồ mô phỏng** nên có thể khác thời gian thật; `LATENCY_A` đo bằng đồng hồ thật của laptop.
- **Cảnh báo `TAG_TIMEOUT` hiện sau khoảng 10 s** thay vì 5 s như hướng dẫn, do cộng thêm dự phòng độ trễ.
- **Voucher `GIAM5K` và nút "-1" trên dashboard** không được bấm trong Wokwi E2E: `GIAM5K` không có trên đầu đọc Wokwi, còn "-1" được thay bằng `request remove` đi vào cùng node.
- **HiveMQ gói miễn phí không phân quyền theo topic**: mọi credential đều truy cập được mọi topic của cluster ([`setup-guide.md`](setup-guide.md) mục 3).
- Các giới hạn khác của middleware và thiết bị: [`node-red-flow.md`](node-red-flow.md) mục Giới hạn đã biết.

## 5. Cách chạy lại toàn bộ

```bash
./scripts/middleware.sh up
npm test
./scripts/e2e.sh --tag <tag-mới> --runs 1
```

Chạy `./scripts/e2e.sh` không có `--tag` thì log chỉ nằm trong `evidence/tmp/` (không được commit).
