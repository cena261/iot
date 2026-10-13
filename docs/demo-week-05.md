# Hướng dẫn demo tuần 5

## Yêu cầu tuần 5 (theo Excel)

- **Mục tiêu:** Tầng 3 – Middleware / Automation Engine.
- **Deliverable:** flow middleware (export) · ít nhất 01 automation rule · log/lịch sử sự kiện · lệnh trả xuống thiết bị.
- **Điều kiện:** middleware phải **xử lý**, không chỉ chuyển tiếp dữ liệu.

Demo phải chứng minh đủ 4 điều trên.

## Chuẩn bị trước giờ báo cáo

1. **Nhánh và Node-RED:** đang ở nhánh `week-05`, firmware đã build (`w05`). Khởi động Node-RED của tuần 5:
   ```bash
   ./scripts/middleware.sh up
   ```
2. **Mở Node-RED editor** tại <http://127.0.0.1:1880>, đăng nhập bằng tài khoản admin trong `.env`. Để sẵn tab **Checkout logic**.
3. **Mở VS Code** tại thư mục `firmware/`, chạy `Wokwi: Start Simulator`, mở Serial Monitor. Chưa bấm chạy.
4. **Mở 2 terminal** ở thư mục gốc dự án:
   - **Terminal A – nhật ký sự kiện** (chỉ hiện sự kiện của quầy demo):
     ```bash
     tail -n 0 -f middleware/node-red/data/logs/events.jsonl | jq -c --unbuffered 'select(.deviceId=="checkout01") | del(.ts,.deviceId)'
     ```
   - **Terminal B – xóa giỏ trước khi demo:**
     ```bash
     . scripts/load-env.sh
     pub() { mosquitto_pub -h "$HIVEMQ_HOST" -p 8883 --cafile certs/isrgrootx1.pem -u "$HIVEMQ_TESTER_USER" -P "$HIVEMQ_TESTER_PASS" -q 1 -t "smartcheckout/checkout01/$1" -m "$2"; }
     pub request '{"action":"clear"}'
     clear
     ```
5. **Xếp màn hình:** Wokwi bên trái, Terminal A bên phải; Node-RED editor ở một tab riêng để chuyển qua khi cần.
6. **Thẻ RFID trong Wokwi:** bấm vào đầu đọc RFID để chọn thẻ. Thứ tự thẻ: **thẻ 1 = Coca Cola**, **thẻ 2 = Oreo**, **thẻ 3 = Milk**, **thẻ 6 = Key Fob** (thẻ lạ, không có trong Product DB). Thử chọn thẻ một lần trước buổi demo.
7. **An toàn:** không mở `.env`, không mở trang HiveMQ Console trên màn hình chiếu.

## Kịch bản demo (~3 phút)

| # | Bạn làm | Người xem thấy | Câu nói |
|---|---|---|---|
| 1 | Chuyển sang Node-RED editor, lướt qua 3 tab **Ingest**, **Checkout logic**, **Logging** | Flow xử lý của nhóm | "Đây là flow middleware trên Node-RED, gồm 3 phần: nhận và kiểm tra dữ liệu, xử lý nghiệp vụ, và ghi log. Toàn bộ flow được export ra file `flows.json`." |
| 2 | Quay lại Wokwi, bấm ▶ chạy mô phỏng | Serial: `MQTT_OK`; LCD `SMART CHECKOUT / SCAN ITEM` | "Thiết bị kết nối broker xong. Từ tuần này ESP32 không còn giữ giá hay giỏ hàng, nó chỉ gửi mã thẻ." |
| 3 | Quét **Coca Cola** | LCD `Coca Cola / TOTAL 10,000`, LED xanh, bíp. Terminal A: `ITEM_ADDED … "total":10000` | "Thiết bị chỉ gửi mã thẻ. Node-RED tra Product DB, biết đây là Coca Cola giá 10 nghìn, cộng vào giỏ, rồi gửi lệnh hiển thị ngược xuống LCD." |
| 4 | Quét **Oreo** | LCD `TOTAL 22,000` | "Giỏ hàng được Node-RED giữ và cộng dồn." |
| 5 | Quét **Oreo** lần nữa thật nhanh, trong vòng 2 giây | LCD `DUPLICATE`, tổng vẫn 22.000 | "Rule thứ hai — chống quét trùng: cùng một thẻ quét lại trong 2 giây thì bị bỏ qua, khách không bị tính tiền hai lần." |
| 6 | Quét **Milk** | LCD `TOTAL 30,000` | "Đủ kịch bản chuẩn: 30 nghìn đồng." |
| 7 | Quét **Key Fob** | LCD `UNKNOWN ITEM`, LED đỏ, tổng vẫn 30.000. Terminal A: `UNKNOWN_UID` | "Rule thứ nhất — thẻ lạ: mã này không có trong cơ sở dữ liệu nên bị từ chối, tổng tiền giữ nguyên." |
| 8 | Bấm **Confirm** | LCD `CHECKOUT OK / TOTAL 30,000`. Terminal A: `CHECKOUT_SUCCESS "orderId":"ORD-…"` | "Rule thứ ba — kiểm tra thanh toán: giỏ có hàng nên Node-RED tạo đơn hàng có mã riêng, rồi reset giỏ về 0." |
| 9 | Bấm **Confirm** lần nữa | LCD `EMPTY CART`, LED đỏ. Terminal A: `EMPTY_CART` | "Giỏ đang rỗng nên thanh toán bị từ chối." |
| 10 | Chỉ vào Terminal A | Toàn bộ chuỗi sự kiện vừa rồi | "Mọi sự kiện đều được Node-RED ghi vào nhật ký `events.jsonl`, mỗi dòng một sự kiện, dùng để truy vết khi cần." |

Lưu ý bước 5: nếu bấm chậm hơn 2 giây, Oreo sẽ được tính thêm (`TOTAL 34,000`). Khi đó chỉ cần nói "quá 2 giây nên được tính là lần quét mới", rồi tiếp tục; tổng ở các bước sau sẽ tăng thêm 12.000.

## Lời thuyết trình (khoảng 1 phút, nói trước khi demo)

> "Tuần 5 nhóm làm **Tầng 3 – Middleware**, dùng Node-RED chạy trong Docker.
>
> Thay đổi lớn nhất của tuần này: toàn bộ logic nghiệp vụ được chuyển từ ESP32 lên Node-RED. ESP32 trở thành 'thin edge' — chỉ gửi mã thẻ và hiển thị những gì Node-RED trả về. Nhờ vậy, đổi giá sản phẩm chỉ cần sửa file dữ liệu, không phải nạp lại firmware.
>
> Node-RED làm 4 việc: tra cơ sở dữ liệu sản phẩm, giữ giỏ hàng cho từng quầy, chạy các rule tự động, và ghi nhật ký sự kiện. Tuần này nhóm có 3 rule: từ chối thẻ lạ, chống quét trùng trong 2 giây, và kiểm tra điều kiện thanh toán. Sau mỗi lần xử lý, Node-RED gửi lệnh hiển thị ngược xuống thiết bị.
>
> Như vậy middleware thực sự xử lý dữ liệu, chứ không chỉ chuyển tiếp."

Khi kết thúc demo, nói thêm: *"Bốn deliverable của tuần gồm flow export, 3 automation rule, nhật ký sự kiện và lệnh trả xuống thiết bị. Tất cả nằm trong nhánh `week-05`; phần logic còn có 16 unit test và 10 test hộp đen qua broker thật."*

## Nếu demo trực tiếp gặp sự cố

- **Wokwi hoặc mạng hỏng:** mở `evidence/w05-events-sample.jsonl` — nhật ký sự kiện của lần chạy thật trước đó.
- **LCD không đổi khi quét thẻ:** kiểm tra Node-RED còn chạy (`./scripts/middleware.sh status`) và log Node-RED có dòng `Connected to broker`.
- **Wokwi báo lỗi `1006`:** chạy lại một lần.

## Sau buổi báo cáo

```bash
./scripts/middleware.sh down
git switch main
./scripts/middleware.sh up    # chỉ khi cần dùng lại Node-RED của bản hoàn chỉnh
```
