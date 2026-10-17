# Brainstorm: hoàn thiện Smart Checkout theo kiến trúc mẫu của giảng viên

Ngày 17/10/2026, nhánh `redesign/uniqlo-dayo`.

## Quyết định đã chốt với người dùng

- Thời gian không phải ràng buộc.
- Không mua mạch thật. Chỉ thiết kế (BOM, bản vẽ) và chạy giả lập Wokwi.
- Nhóm tự tạo tài khoản Neon và tự điền connection string vào `.env`.
- Auth: người dùng giao cho đề xuất. Chọn **auth tầng ứng dụng tường minh** (mục Auth bên dưới).

## Contract

**Outcome:** hệ thống đối chiếu được từng khối với slide mẫu "Smart Hydroponic Farming":
- Part 1: thiết bị và BOM.
- Part 2: các dịch vụ auth, collect, control, keep_alive trên Node-RED.
- Part 3: web app có data representation, DB query, data analysis.
- Database: Neon PostgreSQL bật TimescaleDB.

**Constraints:**
- Giữ nguyên giao thức bulk-v1 và 127 test hiện có. Chỉ mở rộng giao thức khi có test đi kèm.
- Không lưu secret trong repo hay log.
- Thanh toán không phụ thuộc vào việc ghi Neon thành công.
- Giữ HiveMQ Cloud TLS, Wokwi, và Node-RED 4.1.15 trong Docker.

**Non-goals:**
- Cổng thanh toán thật.
- Phần cứng thật.
- Viết lại màn hình thanh toán realtime.
- Nén dữ liệu hoặc continuous aggregate của TimescaleDB (Neon không hỗ trợ).

**Acceptance:**
1. BOM ghi rõ thông số, chuẩn, loại, nhà cung cấp, link và giá cho mọi dòng, kể cả nguồn, công tắc, ốc. Có bản vẽ bố trí hộp để đếm ốc.
2. Thiết bị không qua auth thì không gửi được inventory hợp lệ. Test chứng minh cả hai trường PASS và FAIL.
3. Neon có dữ liệu thật từ một lần demo Wokwi: đơn hàng, lượt đọc thẻ, heartbeat.
4. Web app phân tích có tối thiểu 3 biểu đồ đọc từ Neon.
5. Sơ đồ kiến trúc mới đối chiếu được 1–1 với slide mẫu.

## Database: Neon kết hợp TimescaleDB

Hai link của giảng viên gộp lại thành một DB:
- Neon là PostgreSQL serverless.
- TimescaleDB đứng hạng 4 trong DB-Engines time-series (tháng 10/2026) và là extension có sẵn trên Neon.
- Phiên bản: PG17 có 2.17.1, PG18 có 2.24.0. Chỉ có tính năng Apache-2, không có nén.
- Project `iot` (`snowy-darkness-65468464`) ở `aws-ap-southeast-1` (Singapore), PostgreSQL 18.6, TimescaleDB 2.24.0. Đã kiểm chứng ngày 17/10/2026: tạo được hypertable và chạy được `time_bucket()`.
- Connection string loại pooled nằm trong `.env` với tên `NEON_DATABASE_URL`. Đọc giá trị qua `scripts/load-env.sh`, không source thẳng file `.env`.
- Gói Free tự tắt compute sau 5 phút không dùng.

**Bảng quan hệ:** `products`, `rfid_tags`, `devices`, `orders`, `order_items`.

**Hypertable:** `tag_reads`, `device_heartbeat`, `events`.

**Phân tích:** dùng view kết hợp `time_bucket()`.

**Ghi DB:**
- Node-RED ghi sau khi chốt đơn, qua `node-red-contrib-postgresql`.
- Có hàng đợi ra (outbox) và tự thử lại khi lỗi.
- Không để lỗi DB chặn việc hiện CHECKOUT_OK.

**Lựa chọn tốt hơn so với dùng hai DB (InfluxDB và MySQL):** một DB Postgres duy nhất. Nhóm chỉ vận hành một hệ thống, JOIN được đơn hàng với lượt đọc thẻ, và khớp đúng link Neon giảng viên gửi.

## Auth tầng ứng dụng

**Lý do cần làm:** HiveMQ Free không có ACL theo từng topic, và mọi client dùng chung kiểu credential broker. Ai có credential broker là giả được thiết bị. Auth tầng ứng dụng thêm hai thứ:
- mỗi thiết bị có secret riêng;
- vô hiệu hóa được một thiết bị ngay trong DB.

**Luồng hoạt động** (bước 1a–1d trong slide):
1. **1a.** Sau khi kết nối MQTT, thiết bị publish `smartcheckout/{id}/auth/request`. Nội dung gồm `deviceId`, `bootId`, `connectionId`, `ts`, và `mac = HMAC-SHA256(deviceSecret, các trường trên)`. Secret không bao giờ được gửi đi.
2. **1b.** Dịch vụ auth trên Node-RED kiểm tra:
   - thiết bị có trong bảng `devices` và đang `enabled`;
   - `ts` nằm trong cửa sổ ±60 giây;
   - HMAC đúng.
   Danh sách thiết bị được cache trong Node-RED, nên không phụ thuộc thời gian Neon khởi động lại.
3. **1c–1d.** Node-RED publish `auth/result`: `PASS` kèm `sessionKey` và hạn dùng, hoặc `FAIL` kèm lý do. Thiết bị chỉ sang bước MODE_SYNC khi nhận PASS.
4. **2a.** Các message `inventory`, `sensor`, `rfid` mang thêm `key`. Node-RED từ chối message thiếu key hoặc key hết hạn.

**Chi phí và rủi ro:**
- Phải sửa firmware và mở rộng giao thức, kèm test mới cho PASS, FAIL, replay, hết hạn.
- Trong Wokwi, `deviceSecret` lấy từ cấu hình secrets lúc build. Bảng `devices` chỉ lưu hash của secret.

**Phương án thay thế** (rẻ hơn, ít giống slide hơn): chỉ trình bày đối chiếu credential broker và bước MODE_SYNC là phần auth, không sửa code.

## Keep_alive

- Thêm heartbeat định kỳ 30 giây trên topic `smartcheckout/{id}/heartbeat`, gồm RSSI, heap, uptime.
- Dữ liệu ghi vào hypertable `device_heartbeat`.
- Topic `status` retained và LWT giữ nguyên.

## Dashboard (phương án C)

- Màn hình thanh toán realtime giữ ở Node-RED Dashboard (đã test).
- Thêm web app Next.js cho quản trị và phân tích:
  - Tái dùng bộ component Arc, shell và chart của `/Users/cena/Documents/IWCM_SPADE_KLCN/frontend` (Next 16, React 19, Tailwind 4, Radix).
  - Đọc thẳng từ Neon.
  - Lệnh điều khiển (control GUI) đi qua endpoint nội bộ của Node-RED có token, không publish MQTT thẳng từ trình duyệt.

**Trade-offs:**

| Phương án | Giả định chính | Hỏng đầu tiên khi |
|---|---|---|
| A: chỉ Node-RED Dashboard | Giao diện Dashboard 2.0 đủ dùng | Giảng viên yêu cầu giao diện giống tài liệu tham khảo |
| B: Next.js toàn bộ | Viết lại được phần realtime mà không làm hỏng luồng đã test | Lỗi đồng bộ trạng thái thanh toán |
| C: Node-RED cho live, Next.js cho phân tích | Ranh giới live/lịch sử ổn định | Cần control GUI realtime phức tạp trong Next.js |

## BOM (thiết kế, không mua)

Phần cứng tham chiếu quầy Uniqlo: anten UHF đặt ở miệng hộp chắn sóng.

| Nhóm | Thành phần |
|---|---|
| Đọc thẻ | Module UHF R200 (EPC Gen2/ISO 18000-6C, UART, khoảng 60 thẻ/giây, 25–55 USD) và anten |
| Thẻ | Nhãn UHF giấy, chip Impinj Monza/NXP UCODE (1.200–3.500 đ/thẻ) |
| Điều khiển, cảm biến, hiển thị | ESP32-DevKitC, IR khuếch tán (E18-D80NK), LCD1602 I2C, LED, buzzer, nút Confirm |
| Nguồn | Adapter 5V 3A, jack DC 5.5×2.1, công tắc rocker, cầu chì |
| Cơ khí | Hộp MDF/mica lót nhôm, trụ đồng M3, ốc M3 |

SparkFun M6E Nano đã ngừng bán. Băng tần UHF tại Việt Nam cần xác minh theo thông tư hiện hành trước khi chốt module.

## Thứ tự đề xuất

1. BOM và bản vẽ.
2. Neon: schema và ghi dữ liệu từ Node-RED.
3. Heartbeat.
4. Auth.
5. Web app phân tích.
6. Sơ đồ kiến trúc và tài liệu.

## Câu hỏi còn mở

- Băng tần UHF hợp lệ tại Việt Nam (cần tra thông tư Bộ TT&TT).
- Web app chạy local hay deploy (ví dụ Vercel). Mặc định là local.
