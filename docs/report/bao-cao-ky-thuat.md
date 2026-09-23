# Báo cáo kỹ thuật – Quầy thanh toán RFID (Smart Checkout)

**Đề tài 51 · Nhóm N18** · Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú, Diệp Thái Khang
Bản nháp tuần 9, cập nhật 2026-09-22. Repo: `https://github.com/cena261/iot` (nhánh `week-03` … `week-10`, `main`).

## 1. Mục tiêu

Xây dựng mô hình quầy thanh toán tự phục vụ dùng RFID, chứng minh đủ luồng IoT bốn tầng:

```text
RFID → nhận diện SKU → giỏ hàng → tổng tiền → xác nhận → checkout event
```

Yêu cầu bắt buộc theo workbook: có mô phỏng chạy được, đủ bốn tầng Sensing → Network → Middleware → Application, có luồng hai chiều uplink/downlink, có automation thật (không chỉ bật/tắt thủ công) và ít nhất một tình huống cảnh báo/lỗi.

## 2. Yêu cầu và phạm vi

**Trong phạm vi:** đọc thẻ RFID, tra cứu sản phẩm, giỏ hàng và tổng tiền, xác nhận thanh toán, phát sinh checkout event, hiển thị LCD/LED/còi, dashboard cho nhân viên, các rule tự động và tình huống lỗi, toàn bộ chạy trên mô phỏng Wokwi.

**Ngoài phạm vi:** thanh toán thật, QR, đăng nhập nhân viên ngoài xác thực của Node-RED, quản lý tồn kho, mobile app, backend REST riêng, nhận diện ảnh. Phần cứng thật là điểm cộng, không bắt buộc (`docs/project-scope.md`).

## 3. Thiết kế hệ thống

### 3.1 Kiến trúc bốn tầng

| Tầng | Công nghệ | Vai trò |
|---|---|---|
| 1 – Sensing/Physical | Input: MFRC522, nút IR, nút Confirm · Output: LCD1602 I2C, 2 LED, buzzer (mô phỏng Wokwi) | Cảm nhận input, hiển thị phản hồi |
| 2 – Network/Connectivity | ESP32 DevKit v1, Wi-Fi `Wokwi-GUEST`, MQTT client qua TLS 8883 | Node điều khiển: đọc input, gửi sự kiện, nhận lệnh, điều khiển output |
| 3 – Middleware | MQTT broker HiveMQ Cloud Serverless + Node-RED 4.1.15 trong Docker, logic thuần `checkout-core.cjs` | Trung chuyển tin nhắn; Product DB, giỏ hàng, 6 rule tự động, tạo đơn, ghi log |
| 4 – Application | Node-RED Dashboard 2.0 (bắt buộc đăng nhập) | Hiển thị giỏ, tổng tiền, cảnh báo, hóa đơn; điều khiển từ xa |

Cách xếp tầng theo sheet "Chuẩn kiến trúc 4 tầng" và dòng đề tài 51 trong file Excel của môn học: Tầng 2 là "ESP32 + Wi-Fi + MQTT", Tầng 3 là "MQTT Broker + Middleware/Automation engine". Hướng dẫn đề tài 51 xếp ESP32 ở Tầng 1; nhóm theo Excel vì đó là chuẩn dùng chung khi nghiệm thu.

Sơ đồ chi tiết, sequence uplink/downlink và sơ đồ triển khai: `docs/architecture.md`. Sơ đồ nối dây: `docs/wiring.md`.

### 3.2 Phân tầng logic

ESP32 là "thin edge": chỉ đọc input, publish sự kiện, nhận lệnh và vẽ màn hình. Toàn bộ tra cứu sản phẩm, giỏ hàng, rule và tạo đơn nằm ở Node-RED. Nhờ vậy, đổi giá hay thêm sản phẩm chỉ cần sửa `middleware/node-red/data/products.json` mà không nạp lại firmware, và dashboard với thiết bị luôn nhìn thấy cùng một giỏ hàng.

### 3.3 Giao thức MQTT

Topic dạng `smartcheckout/{deviceId}/{leaf}`: `rfid`, `sensor`, `status` (uplink); `display`, `command` (downlink); `cart`, `checkout`, `alert`, `request` (ứng dụng). Topic hệ thống `smartcheckout/sys/middleware/status` báo Node-RED nào đang chạy. Retained gồm `cart`, `status` của thiết bị và `sys/middleware/status`. Hợp đồng đầy đủ kèm payload mẫu: `docs/mqtt-topics.md`.

## 4. Thuật toán và automation

### 4.1 Sáu rule ở middleware

| Rule | Điều kiện | Hành động |
|---|---|---|
| R1 – Thẻ lạ | UID không có trong Product DB | Không thêm, giữ nguyên tổng, cảnh báo `UNKNOWN_UID` |
| R2 – Chống quét trùng | Cùng UID trong < 2000 ms **theo đồng hồ thiết bị** | Bỏ qua, cảnh báo `DUPLICATE_SCAN`; lượt bị chặn không làm mới mốc |
| R3 – Kiểm tra thanh toán | Nhấn Confirm hoặc nút Thanh toán | Giỏ rỗng → từ chối + cảnh báo; có hàng → mã đơn `ORD-YYYYMMDD-NNNN`, reset giỏ |
| R4 – IR hết giờ | IR báo có hàng mà 5 s không có thẻ hợp lệ (timer Node-RED chờ 10 s) | Cảnh báo `TAG_TIMEOUT`; quét thẻ kịp, thanh toán hoặc xóa giỏ thì hủy |
| R5 – Thiết bị offline | Broker gửi LWT `online:false` (tin live) | Cảnh báo `DEVICE_OFFLINE`; tin retained lúc Node-RED khởi động lại chỉ ghi nhận |
| R6 – Giỏ bỏ dở | Giỏ đang quét, không thao tác quá `CART_IDLE_TIMEOUT_S` (mặc định 300 s) | Xóa giỏ, cảnh báo `CART_ABANDONED` |

Hai lớp bảo vệ chạy ngay trên thiết bị: **E1** – gửi thẻ/Confirm mà 6 s không có phản hồi thì báo `NO RESPONSE / CHECK SERVER`; **E2** – mất MQTT thì từ chối quét ngay (`OFFLINE / PLEASE WAIT`). Chi tiết: `docs/node-red-flow.md`.

### 4.2 Hai loại đồng hồ

Điểm kỹ thuật đáng chú ý nhất của đề tài: **cùng một hệ thống dùng hai mốc thời gian khác nhau, có chủ đích.**

- Rule chống quét trùng (R2) so `ms` do **thiết bị** ghi lúc quét. Nếu dùng giờ nhận của Node-RED, hai lần quét cách nhau 300 ms có thể tới middleware cách nhau 2 giây và không còn bị coi là trùng.
- Rule IR hết giờ (R4) buộc phải đo bằng **giờ của Node-RED**, vì nó phải tự kích hoạt khi *không* có tin nào tới. Thực nghiệm trong Wokwi cho thấy tin quét thẻ có thể tới muộn 5,2 giây, nên timer chờ 10 giây (5 giây theo rule + 5 giây dự phòng) để không báo sai.

### 4.3 Máy trạng thái

Giỏ ở middleware chỉ có `IDLE` và `SCANNING`; `SUCCESS`/`ERROR` là trạng thái hiển thị trên thiết bị, giữ theo `holdMs` rồi quay về màn hình chờ. Sơ đồ: `docs/architecture.md` mục 4.

## 5. Kết quả đo

| Hạng mục | Kết quả |
|---|---|
| Test tự động | 57 case: unit 26, black-box middleware 15, đăng nhập dashboard 7, kiểm tra log E2E 9 — không lỗi |
| Test case theo hướng dẫn | TC01–TC11 đạt 11/11 (`docs/test-report.md`) |
| E2E hai chiều | `--tag w08 --runs 2` và `--tag w09 --runs 1` đều đạt, không lần nào mất kết nối |
| Độ trễ broker + middleware (`LATENCY_A`) | p50 256–281 ms, max 1251 ms (ngưỡng 4000 ms) |
| Độ trễ vòng khứ hồi thiết bị (`LATENCY_B`) | p50 ~235 ms, max 366 ms |
| Phản hồi hiển thị | Mỗi lần quét đều nhận đúng một phản hồi; không mất tin trong các lần chạy đạt |

Số liệu đầy đủ theo từng lần chạy: `docs/e2e-results.md`.

## 6. Vấn đề gặp phải và cách xử lý

1. **Wokwi không kích hoạt được cảm biến PIR từ scenario.** Dùng nút nhấn "IR" active-low thay thế, giữ nguyên hợp đồng `sensor` nên middleware và test không đổi (`docs/decisions/connectivity-spike.md`).
2. **Rule IR timeout báo sai** vì mô phỏng chậm hơn thời gian thực. Nới timer Node-RED lên 10 giây thay vì chuyển timer xuống thiết bị (nhóm quyết định).
3. **Broker ngắt thiết bị đứng yên lâu**: keepalive MQTT tính theo thời gian mô phỏng, còn broker chờ theo thời gian thật. Tăng keepalive không giải quyết được (cả hai vế cùng tăng), nên các kịch bản test được thiết kế không có khoảng chờ dài.
4. **Bảo mật dashboard:** Dashboard 2.0 gắn socket.io ngoài lớp xác thực HTTP; bản tự viết ban đầu vô tình bỏ mất lớp chặn mặc định, khiến một trang web lạ mở trong cùng trình duyệt có thể kết nối bằng mật khẩu đã lưu. Đã khôi phục và thêm test.
5. **HiveMQ gói miễn phí không phân quyền theo topic.** Nhóm chấp nhận, bù lại bằng cluster riêng, tách credential theo vai trò, đổi mật khẩu thiết bị sau khi chấm và để Node-RED kiểm tra mọi payload.
6. **Quản lý phút CI Wokwi.** Mỗi lần chạy E2E tốn khoảng 2 phút; nhóm ghi nhật ký từng lần chạy và runner tự từ chối khi không đủ phút (`docs/decisions/connectivity-spike.md`).

## 7. Hướng cải tiến

- Chuyển timer IR xuống ESP32 để đúng 5 giây và không phụ thuộc độ trễ mạng.
- Lưu lịch sử đơn hàng bền vững và thống kê doanh thu — phần mở rộng ngoài phạm vi workbook, chỉ nằm trên nhánh `main`.
- Gửi hóa đơn qua Telegram sau khi thanh toán — cũng chỉ trên nhánh `main`.
- Dựng phần cứng thật để lấy điểm cộng, giữ nguyên phần middleware và dashboard.
- Bổ sung phân quyền theo topic nếu nâng gói HiveMQ, và xoay vòng mật khẩu định kỳ.

## 8. Phụ lục

| Nội dung | File |
|---|---|
| Phạm vi, use case, BOM, phân công | `docs/project-scope.md` |
| Kiến trúc, sequence, triển khai | `docs/architecture.md` |
| Sơ đồ nối dây | `docs/wiring.md` |
| Hợp đồng MQTT (topic, payload) | `docs/mqtt-topics.md` |
| Flow Node-RED và rule | `docs/node-red-flow.md` |
| Dashboard | `docs/dashboard.md` |
| Bảng test case TC01–TC11 | `docs/test-cases.md` |
| Báo cáo kiểm thử | `docs/test-report.md` |
| Kết quả E2E và độ trễ | `docs/e2e-results.md` |
| Kịch bản quay video | `docs/demo-script.md` |
| Hướng dẫn cài đặt | `docs/setup-guide.md` |
| Đánh giá công cụ | `docs/tools-evaluation.md` |
| Báo cáo từng tuần | `docs/weekly/` |
| Source firmware | `firmware/src/` |
| Source middleware | `middleware/node-red/data/` |
| Minh chứng | `evidence/` |
