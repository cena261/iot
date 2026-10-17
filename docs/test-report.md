> **Redesign QA, 2026-10-11:** bộ test mới đã được tạo và chạy theo yêu cầu tiếp theo của người dùng. Xem [báo cáo QA](../plans/261010-0752-uniqlo-wokwi-bulk-checkout/reports/qa-261011-system-tests.md). Nội dung tuần/main bên dưới vẫn là lịch sử; không chứng nhận Wokwi bulk hoặc latency hiện tại.

# Báo cáo kiểm thử – Smart Checkout (đề tài 51)

Ngày chạy: **2026-09-22**, trên nhánh `week-09`. Mọi con số dưới đây lấy trực tiếp từ output của các lệnh test trong cùng lần chạy, không ước lượng.

## 0. Đợt Neon, xác thực thiết bị và web app (2026-10-17, nhánh `redesign/uniqlo-dayo`)

Chạy trên máy đã rảnh (lần chạy khi máy đang chạy mô phỏng Wokwi bị quá tải làm system test hết thời gian chờ).

| Bộ test | Lệnh | Số case | Kết quả |
|---|---|---:|---|
| Unit (logic giỏ, inventory, xác thực HMAC, firmware C++ so với Node) | `npm run test:unit` | 89 | `# fail 0` |
| Integration (runtime canonical, chữ ký, chống stale-status, giới hạn FAIL) | `npm run test:integration` | 28 | `# fail 0` |
| Database (migrate/seed/verify trên TimescaleDB tạm, idempotent) | `npm run test:db` | 1 | `# fail 0` |
| Script kiểm tra log E2E | `npm run test:e2e-assert` | 9 | `# fail 0` |
| System (Node-RED + Mosquitto + TimescaleDB tạm: dashboard, MQTT, ghi Neon, mất database, 6 ca xác thực) | `npm run test:system` | 19 | `# fail 0` |
| Web app (build, chuyển hướng đăng nhập, Playwright đọc dữ liệu đã seed) | `npm run test:web` | 1 | `# fail 0` |

`npm test` gồm unit, integration, db, e2e-assert và system; `test:web` chạy riêng vì phải build web app và cần cổng 3018 trống.

Bằng chứng live (VS Code Wokwi + HiveMQ Cloud + Neon): `evidence/w09-baseline-*` (trước xác thực), `evidence/w09-auth-serial.log`, `evidence/w09-signed-checkout-serial.log` (`AUTH_OK`, 5 món, đơn 1.995.000 đ), `evidence/w09-neon-rows.txt` (dòng tương ứng trong Neon) và `evidence/w09-analytics.png` (web app).

## 1. Tổng hợp bộ test tự động

| Bộ test | Lệnh | Số case | Kết quả |
|---|---|---:|---|
| Unit – logic giỏ hàng, rule, định dạng (`checkout-core.cjs`) | `npm run test:unit` | 26 | `# fail 0` |
| Black-box middleware qua HiveMQ (thiết bị test `test01`) | `npm run test:middleware` | 15 | `# fail 0` |
| Đăng nhập dashboard (trang + socket) | `npm run test:dashboard` | 7 | `# fail 0` |
| Script kiểm tra log E2E (trên dữ liệu mẫu) | `npm run test:e2e-assert` | 9 | `# fail 0` |
| **Tổng** | | **57** | **0 lỗi** |

Kiểm thử trên mô phỏng Wokwi (tốn phút CI, chạy riêng):

| Scenario | Lệnh | Kết quả |
|---|---|---|
| E2E hai chiều, tuần 9 | `./scripts/e2e.sh --tag w09 --runs 1` | `E2E_OK\|tag=w09\|runs=1` |
| E2E hai chiều, tuần 8 (2 lần liên tiếp) | `./scripts/e2e.sh --tag w08 --runs 2` | `E2E_OK\|tag=w08\|runs=2` |
| Thiết bị ↔ Node-RED (tuần 5) | `firmware/tests/w05-middleware.test.yaml` | `TEST_FIRMWARE_OK` |
| Điều khiển từ dashboard (tuần 6, 8) | `firmware/tests/w06-remote.test.yaml` | `TEST_FIRMWARE_OK` |
| IR hết giờ / không báo sai (tuần 7) | `firmware/tests/w07-tag-timeout.test.yaml`, `firmware/tests/w07-tag-cancel.test.yaml` | `TEST_FIRMWARE_OK` |
| Middleware tắt (tuần 7) | `firmware/tests/w07-no-response.test.yaml` | `TEST_FIRMWARE_OK` |

Độ trễ và số lần mất kết nối của từng lần chạy E2E (kể cả lần chạy tuần 9): xem `docs/e2e-results.md`. Số không được chép lại ở đây để tránh lệch. Ngưỡng cho phép là 4000 ms.

## 2. Kết quả TC01–TC11

Mô tả đầy đủ từng case (input, xử lý, output mong đợi): `docs/test-cases.md`.

| Mã | Tình huống | Kết quả | Kiểu kiểm chứng | Minh chứng |
|---|---|---|---|---|
| TC01 | Quét sản phẩm hợp lệ | Đạt | Tự động | unit + black-box + `evidence/w09-run1-mqtt.jsonl` (`display PRODUCT_ADDED`, `TOTAL 10,000`) |
| TC02 | Quét thêm sản phẩm, tổng 30.000 đ | Đạt | Tự động | unit + black-box + `evidence/w09-run1-serial.log`, `evidence/w09-lcd-checkout.png` |
| TC03 | Thẻ lạ `C0FFEE99` | Đạt | Tự động | unit + black-box + `evidence/w09-run1-mqtt.jsonl` (`alert UNKNOWN_UID`) |
| TC04 | Quét trùng < 2 s và quét lại ≥ 2 s | Đạt | Tự động | unit (3 case) + black-box (2 case) + `evidence/w09-run1-mqtt.jsonl` (`alert DUPLICATE_SCAN`) |
| TC05 | Thanh toán khi giỏ rỗng | Đạt | Tự động | unit + black-box + `evidence/w09-run1-mqtt.jsonl` (`alert EMPTY_CART`) |
| TC06 | Thanh toán thành công, sinh mã đơn | Đạt | Tự động | unit + black-box + `evidence/w09-run1-mqtt.jsonl` (`checkout` 30.000 đ, 3 SKU) |
| TC07 | IR thấy hàng nhưng không đọc được thẻ (và trường hợp quét kịp) | Đạt | Tự động | black-box (4 case) + `evidence/w07-tag-timeout.log`, `evidence/w07-tag-cancel.log`, `evidence/w09-run1-mqtt.jsonl` (`alert TAG_TIMEOUT`) |
| TC08 | Thiết bị mất kết nối (LWT thật) | Đạt | Tự động | unit (bảng 9 trường hợp) + black-box + `evidence/w09-run1-mqtt.jsonl` (`status online:false` cuối lần chạy) |
| TC09 | Middleware không phản hồi | Đạt | Tự động | `evidence/w07-no-response.log` (`NO_RESPONSE\|after=rfid\|`) |
| TC10 | Giỏ bị bỏ dở, tự xóa | Đạt | Thủ công có minh chứng | `evidence/w07-cart-abandoned.png` + unit `findAbandoned` |
| TC11 | Điều khiển từ dashboard (Thanh toán, Thử còi, Xóa giỏ) | Đạt | Thủ công có minh chứng | `evidence/w08-dashboard.png`, `evidence/w08-dashboard-serial.log` |

**11/11 case đạt.** TC10 và TC11 cần người thao tác trên dashboard nên được đánh dấu "thủ công có minh chứng"; phần logic bên dưới của chúng vẫn có test tự động.

## 3. Lỗi đã phát hiện và sửa trong quá trình kiểm thử

| Lỗi | Phát hiện bởi | Cách sửa | Test chặn tái diễn |
|---|---|---|---|
| Lệnh hiển thị từ xa xóa mất màn hình của thiết bị (kể cả màn hình thanh toán) | Code review tuần 4 | Màn hình local luôn hủy bộ hẹn giờ của lệnh từ xa | Scenario tuần 5–9 |
| Một lần thử kết nối có thể làm thiết bị đứng ~165 s | Code review tuần 4 | Đặt timeout TCP 5 s, TLS 10 s, chờ broker 5 s | Scenario tuần 4–9 |
| Lệnh `reconnect` retained gây kết nối lại vô hạn | Code review tuần 4 | Bỏ qua lệnh đến trong 3 s đầu sau khi kết nối | Firmware + scenario |
| Socket dashboard nhận kết nối từ website khác nếu trình duyệt đã lưu mật khẩu | Code review tuần 6 | Khôi phục hai lớp chặn mặc định của Dashboard 2.0 trước khi kiểm tra mật khẩu | `npm run test:dashboard` case Origin lạ |
| Rule IR timeout báo sai khi mạng/mô phỏng chậm | Chạy thật trên Wokwi tuần 7 | Timer Node-RED chờ 10 s (5 s rule + 5 s dự phòng) | Black-box R4 + scenario `w07-tag-cancel` |
| IR báo sai khi thẻ được đọc **trước** tín hiệu IR, hoặc khi đã thanh toán/xóa giỏ | Code review tuần 7 | Bỏ qua IR nếu vừa đọc thẻ trong 5 s; thanh toán/xóa giỏ/giỏ bỏ dở đều hủy timer | Black-box 4 case R4 |
| Node-RED không nhận ra thiết bị vừa khởi động lại khi hai lần boot báo cùng `uptimeS` | Review minh chứng E2E tuần 8 | `scanClockRestarted`: reset mốc chống trùng cả khi thiết bị online lại sau offline | Unit `scanClockRestarted` |
| Script kiểm tra log E2E có thể đánh fail một lần chạy đúng (độ trễ A âm vài ms) | Code review tuần 8 | Chặn dưới ở 0 cho độ trễ A, giữ kiểm tra chặt cho độ trễ B | `npm run test:e2e-assert` |

## 4. Giới hạn đã biết

- **Mô phỏng, không phải phần cứng thật.** Kết quả không chứng minh độ tin cậy RF ngoài đời; UID không phải cơ chế xác thực an toàn và `CHECKOUT_CONFIRMED` không phải ủy quyền thanh toán.
- **Wokwi Cloud chạy nhanh chậm khác nhau** (đo được từ 1× đến 5× thời gian thực). Vì keepalive MQTT tính theo thời gian mô phỏng, thiết bị đứng yên lâu có thể bị broker ngắt; các scenario được thiết kế để không phụ thuộc vào khoảng chờ dài. Trên phần cứng thật không có hiện tượng này.
- **`LATENCY_B` đo bằng đồng hồ mô phỏng** nên có thể nhỏ hơn thời gian thật; `LATENCY_A` đo bằng đồng hồ thật của laptop.
- **Cảnh báo `TAG_TIMEOUT` hiện sau khoảng 10 s** thay vì 5 s như hướng dẫn, do cộng thêm dự phòng độ trễ.
- **HiveMQ gói miễn phí không phân quyền theo topic**: mọi credential đều truy cập được mọi topic của cluster (`docs/setup-guide.md` mục 3).
- **Trạng thái ghi xuống đĩa mỗi 1 giây**: nếu container bị tắt đột ngột ngay sau một lần thanh toán, lần thanh toán kế tiếp có thể cấp lại cùng số đơn.
- Các giới hạn khác của middleware và thiết bị: `docs/node-red-flow.md` mục "Giới hạn đã biết".

## 5. Cách chạy lại toàn bộ

```bash
./scripts/middleware.sh up
npm run test:unit && npm run test:middleware && npm run test:dashboard && npm run test:e2e-assert
./scripts/e2e.sh --tag <tag-mới> --runs 1
```

Mỗi lần chạy E2E tốn khoảng 2 phút CI Wokwi; runner từ chối chạy khi `WOKWI_MINUTES_LEFT` trong `docs/decisions/connectivity-spike.md` không đủ, và không ghi đè minh chứng của tag đã có.
