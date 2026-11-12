# Báo cáo kỹ thuật – Quầy thanh toán RFID (Smart Checkout)

**Đề tài 51 · Nhóm N18** · Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú, Diệp Thái Khang
Repo: `https://github.com/cena261/iot`, sản phẩm cuối kỳ trên nhánh `main`.

## 1. Mục tiêu

Xây dựng mô hình quầy thanh toán tự phục vụ dùng RFID, chứng minh đủ luồng IoT bốn tầng:

```text
RFID → nhận diện SKU → giỏ hàng → tổng tiền → xác nhận → checkout event
```

Yêu cầu bắt buộc theo hướng dẫn của môn học: có mô phỏng chạy được, đủ bốn tầng Sensing → Network → Middleware → Application, có luồng hai chiều uplink/downlink, có automation thật (không chỉ bật/tắt thủ công) và ít nhất một tình huống cảnh báo/lỗi.

## 2. Yêu cầu và phạm vi

**Trong phạm vi:** đọc thẻ RFID, tra cứu sản phẩm, giỏ hàng và tổng tiền, voucher giảm giá, xóa giỏ bằng thẻ quản lý hoặc giữ nút Confirm, bớt từng món từ dashboard, xác nhận thanh toán, phát sinh checkout event, hiển thị LCD/LED/còi, dashboard cho nhân viên, các rule tự động và tình huống lỗi, lưu đơn hàng và doanh thu trên Neon PostgreSQL, gửi hóa đơn qua Telegram. Phần thiết bị chạy trên mô phỏng Wokwi.

**Ngoài phạm vi:** thanh toán thật, QR, đăng nhập nhân viên ngoài xác thực của Node-RED, quản lý tồn kho, mobile app, backend REST riêng, nhận diện ảnh. Phần cứng thật là điểm cộng, không bắt buộc.

## 3. Thiết kế hệ thống

### 3.1 Kiến trúc bốn tầng

| Tầng | Công nghệ | Vai trò |
|---|---|---|
| 1 – Sensing/Physical | Input: MFRC522, nút IR, nút Confirm · Output: LCD1602 I2C, 2 LED, buzzer (mô phỏng Wokwi) | Cảm nhận input, hiển thị phản hồi |
| 2 – Network/Connectivity | ESP32 DevKit v1, Wi-Fi `Wokwi-GUEST`, SNTP, MQTT client qua TLS 8883 | Node điều khiển: đọc input, gửi sự kiện, nhận lệnh, điều khiển output |
| 3 – Middleware | MQTT broker HiveMQ Cloud Serverless + Node-RED 4.1.15 trong Docker, logic thuần `checkout-core.cjs`, Neon PostgreSQL | Trung chuyển tin nhắn; Product DB, giỏ hàng, chín rule tự động, tạo đơn, ghi log, lưu đơn |
| 4 – Application | Node-RED Dashboard 2.0 (bắt buộc đăng nhập), hóa đơn Telegram | Hiển thị giỏ, tổng tiền, cảnh báo, hóa đơn, doanh thu; điều khiển từ xa |

Cách xếp tầng theo sheet "Chuẩn kiến trúc 4 tầng" và dòng đề tài 51 trong file Excel của môn học: Tầng 2 là "ESP32 + Wi-Fi + MQTT", Tầng 3 là "MQTT Broker + Middleware/Automation engine". Hướng dẫn đề tài 51 xếp ESP32 ở Tầng 1; nhóm theo Excel vì đó là chuẩn dùng chung khi nghiệm thu.

Sơ đồ chi tiết, sequence uplink/downlink và sơ đồ triển khai: [`architecture.md`](../architecture.md). Sơ đồ nối dây: [`wiring.md`](../wiring.md).

### 3.2 Phân tầng logic

ESP32 là "thin edge": chỉ đọc input, publish sự kiện, nhận lệnh và vẽ màn hình. Toàn bộ tra cứu thẻ, giỏ hàng, rule, voucher và tạo đơn nằm ở Node-RED. Nhờ vậy, đổi giá, thêm sản phẩm hay voucher chỉ cần sửa Product DB mà không nạp lại firmware, và dashboard với thiết bị luôn nhìn thấy cùng một giỏ hàng. Thẻ quản lý và voucher chỉ là một loại (`kind`) trong Product DB, và "-1" chỉ là một `action` của topic `request`, nên các tính năng này không cần topic hay firmware riêng.

### 3.3 Giao thức MQTT

Topic dạng `smartcheckout/{deviceId}/{leaf}`: `rfid`, `sensor`, `status` (uplink); `display`, `command` (downlink); `cart`, `checkout`, `alert`, `request` (ứng dụng). Topic hệ thống `smartcheckout/sys/middleware/status` báo Node-RED nào đang chạy. Retained gồm `cart`, `status` của thiết bị và `sys/middleware/status`. Hợp đồng đầy đủ kèm payload mẫu: [`mqtt-topics.md`](../mqtt-topics.md).

### 3.4 Lưu trữ

Product DB, đơn hàng và log sự kiện của thiết bị demo nằm trên Neon PostgreSQL, schema `checkout` với bốn bảng `products`, `orders`, `order_items`, `events` (`db/schema.sql`). Mục 16 của hướng dẫn khuyên chưa dùng "database cloud phức tạp"; nhóm vẫn dùng Neon có chủ đích để đơn hàng và doanh thu nằm ngoài máy demo và tra cứu được bằng SQL, nhưng giữ ở mức tối thiểu và luôn có dự phòng:

- Node-RED dùng ngay `products.json` lúc khởi động, rồi thay bằng danh mục trên Neon khi Neon trả lời.
- Đơn và log được ghi vào một outbox trên đĩa trước, rồi mới đẩy lên Neon, nên thanh toán vẫn chạy khi Neon đang ngủ hay mất mạng và gửi lại không tạo đơn trùng.
- Để trống `NEON_DATABASE_URL` thì hệ thống chạy hoàn toàn bằng file và context của Node-RED.

Chi tiết: [`node-red-flow.md`](../node-red-flow.md) mục Product DB và mục Neon PostgreSQL.

## 4. Thuật toán và automation

### 4.1 Chín rule ở middleware

| Rule | Điều kiện | Hành động |
|---|---|---|
| R1 – Thẻ lạ | UID không có trong Product DB | Không thêm, giữ nguyên tổng, cảnh báo `UNKNOWN_UID` |
| R2 – Chống quét trùng | Cùng UID trong < 2000 ms **theo đồng hồ thiết bị** | Bỏ qua, cảnh báo `DUPLICATE_SCAN`; lượt bị chặn không làm mới mốc |
| R3 – Kiểm tra thanh toán | Nhấn Confirm hoặc nút Thanh toán | Giỏ rỗng → từ chối + cảnh báo; có hàng → mã đơn `ORD-YYYYMMDD-NNNN`, reset giỏ |
| R4 – IR hết giờ | IR báo có hàng mà 5 s không có thẻ (timer Node-RED chờ 10 s) | Cảnh báo `TAG_TIMEOUT`; quét thẻ kịp, thanh toán hoặc xóa giỏ thì hủy |
| R5 – Thiết bị offline | Broker gửi LWT `online:false` (tin live) | Cảnh báo `DEVICE_OFFLINE`; tin retained lúc Node-RED khởi động lại chỉ ghi nhận |
| R6 – Giỏ bỏ dở | Giỏ đang quét, không thao tác quá `CART_IDLE_TIMEOUT_S` (mặc định 300 s) | Xóa giỏ, cảnh báo `CART_ABANDONED` |
| R7 – Thẻ quản lý | Quét thẻ quản lý | Xóa giỏ, cảnh báo `MANAGER_CLEAR`, LCD `MANAGER CLEAR` |
| R8 – Voucher | Quét thẻ voucher | Giỏ có hàng và chưa có voucher → giảm theo phần trăm hoặc số tiền, không vượt tạm tính; ngược lại từ chối, cảnh báo `VOUCHER_REJECTED` |
| R9 – Bớt một món | Nút "-1" trên dashboard hoặc `request remove` | Giảm 1 đơn vị của SKU, tính lại tổng, LCD `REMOVED …`; giỏ về rỗng thì voucher bị bỏ |

Giữ nút Confirm 1,5 s gửi yêu cầu xóa giỏ thay vì thanh toán. Hai lớp bảo vệ chạy ngay trên thiết bị: **E1** – gửi thẻ/Confirm mà 6 s không có phản hồi thì báo `NO RESPONSE / CHECK SERVER`; **E2** – mất MQTT thì từ chối quét ngay (`OFFLINE / PLEASE WAIT`). Chi tiết từng rule và màn hình LCD: [`node-red-flow.md`](../node-red-flow.md).

### 4.2 Hai loại đồng hồ

Điểm kỹ thuật đáng chú ý nhất của đề tài: **cùng một hệ thống dùng hai mốc thời gian khác nhau, có chủ đích.**

- Rule chống quét trùng (R2) so `ms` do **thiết bị** ghi lúc quét. Nếu dùng giờ nhận của Node-RED, hai lần quét cách nhau 300 ms có thể tới middleware cách nhau 2 giây và không còn bị coi là trùng.
- Rule IR hết giờ (R4) buộc phải đo bằng **giờ của Node-RED**, vì nó phải tự kích hoạt khi *không* có tin nào tới. Thực nghiệm trong Wokwi cho thấy tin quét thẻ có thể tới muộn 5,2 giây, nên timer chờ 10 giây (5 giây theo rule + 5 giây dự phòng) để không báo sai.

### 4.3 Máy trạng thái

Giỏ ở middleware chỉ có `IDLE` và `SCANNING`; `SUCCESS`/`ERROR` là trạng thái hiển thị trên thiết bị, giữ theo `holdMs` rồi quay về màn hình chờ. Sơ đồ: [`architecture.md`](../architecture.md) mục 4.

## 5. Kiểm thử và kết quả

Bảng test case (TC01–TC11 theo hướng dẫn và tình huống bất thường, TC12–TC19 cho voucher, thẻ quản lý, bớt món, giữ Confirm và Neon), kèm bộ test phủ từng case: [`test-cases.md`](../test-cases.md).

Kịch bản E2E trên Wokwi chạy hai chiều thiết bị ↔ ứng dụng: kịch bản chuẩn Coca Cola + Oreo + Milk = 30.000 đ kèm một lần quét trùng và một thẻ lạ, voucher 10% → thanh toán 27.000 đ, rồi ứng dụng bớt một món, thẻ quản lý xóa giỏ, thanh toán giỏ rỗng bị từ chối, giữ Confirm xóa giỏ và IR hết giờ. Script kiểm tra log đo độ trễ broker + middleware (`LATENCY_A`) và vòng khứ hồi thiết bị (`LATENCY_B`), ngưỡng 4000 ms.

Kết quả lần chạy cuối của mọi bộ test, độ trễ và minh chứng: [`test-report.md`](../test-report.md).

## 6. Vấn đề gặp phải và cách xử lý

1. **Wokwi không kích hoạt được cảm biến PIR từ scenario.** Dùng nút nhấn "IR" active-low thay thế, giữ nguyên hợp đồng `sensor` nên middleware và test không đổi.
2. **Rule IR timeout báo sai** vì mô phỏng chậm hơn thời gian thực. Nới timer Node-RED lên 10 giây thay vì chuyển timer xuống thiết bị.
3. **Broker ngắt thiết bị giữa kịch bản.** Keepalive MQTT tính theo thời gian mô phỏng, còn broker chờ theo thời gian thật. Vòng `loop()` bận làm Wokwi chạy chậm hơn thời gian thực khoảng 10 lần; cho firmware nhường 10 ms mỗi vòng thì lần chạy E2E không còn bị broker ngắt giữa chừng. Các kịch bản test cũng được thiết kế không có khoảng chờ dài.
4. **Thiết bị không có giờ nên không kết nối được TLS** khi gói SNTP đầu tiên bị mất. Firmware hỏi ba server SNTP và hỏi lại mỗi 10 giây cho tới khi có giờ hợp lệ.
5. **Wokwi chỉ có sáu thẻ RFID preset.** Danh mục được chọn để mỗi thẻ đóng một vai trò (ba sản phẩm, thẻ quản lý, voucher, thẻ lạ); voucher giảm số tiền cố định chỉ có trong Product DB và được kiểm bằng test tự động.
6. **Bảo mật dashboard:** Dashboard 2.0 gắn socket.io ngoài lớp xác thực HTTP; bản tự viết ban đầu vô tình bỏ mất lớp chặn mặc định, khiến một trang web lạ mở trong cùng trình duyệt có thể kết nối bằng mật khẩu đã lưu. Đã khôi phục và thêm test.
7. **HiveMQ gói miễn phí không phân quyền theo topic.** Nhóm chấp nhận, bù lại bằng cluster riêng, tách credential theo vai trò, đổi mật khẩu thiết bị sau khi chấm và để Node-RED kiểm tra mọi payload.
8. **Hạn mức phút CI Wokwi** (khoảng 50 phút mỗi tháng, mỗi lần E2E khoảng 80 giây). Phần lớn logic được kiểm bằng unit và black-box test không tốn phút Wokwi; E2E chỉ chạy khi cần minh chứng.

## 7. Hướng cải tiến

- Chuyển timer IR xuống ESP32 để đúng 5 giây và không phụ thuộc độ trễ mạng.
- Nạp lại danh mục từ Neon theo lịch hoặc theo yêu cầu, thay vì chỉ lúc khởi động.
- Dựng phần cứng thật để lấy điểm cộng, giữ nguyên phần middleware và dashboard.
- Bổ sung phân quyền theo topic nếu nâng gói HiveMQ, và xoay vòng mật khẩu định kỳ.

## 8. Phụ lục

| Nội dung | File |
|---|---|
| Kiến trúc, sequence, triển khai | [`docs/architecture.md`](../architecture.md) |
| Sơ đồ nối dây | [`docs/wiring.md`](../wiring.md) |
| Hợp đồng MQTT (topic, payload) | [`docs/mqtt-topics.md`](../mqtt-topics.md) |
| Flow Node-RED, rule, Neon, Telegram | [`docs/node-red-flow.md`](../node-red-flow.md) |
| Dashboard | [`docs/dashboard.md`](../dashboard.md) |
| Bảng test case | [`docs/test-cases.md`](../test-cases.md) |
| Báo cáo kiểm thử | [`docs/test-report.md`](../test-report.md) |
| Hướng dẫn cài đặt | [`docs/setup-guide.md`](../setup-guide.md) |
| Hướng dẫn đề tài | [`Huong_dan_de_tai_51_Smart_Checkout.md`](../../Huong_dan_de_tai_51_Smart_Checkout.md) |
| Source firmware | `firmware/src/` |
| Source middleware | `middleware/node-red/data/` |
| Schema cơ sở dữ liệu | `db/schema.sql` |
| Minh chứng | `evidence/` |
