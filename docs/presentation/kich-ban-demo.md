# Kịch bản demo – Smart Checkout (nhóm N18)

Thời lượng: khoảng 7 phút. Demo chạy trên máy thật: Wokwi trong VS Code (thiết bị) + Node-RED trong Docker (middleware) + Dashboard trên trình duyệt + Telegram trên điện thoại.

Cách đọc file này: **Làm:** là thao tác, **[Chỉ]** là chỗ cần trỏ cho thầy nhìn, **Nói:** là lời gợi ý, **Thấy:** là kết quả phải hiện ra (không thấy thì xem mục "Khi có sự cố" cuối file).

## 0. Chuẩn bị trước giờ demo (làm trước 10–15 phút, không làm trước mặt thầy)

1. Mở Docker Desktop, chạy middleware:

   ```bash
   ./scripts/middleware.sh up
   ```

   Thấy dòng báo Node-RED đang chạy. Nếu báo `MIDDLEWARE_REFUSED` nghĩa là máy khác trong nhóm đang chạy Node-RED cùng broker; tắt bên đó trước.
2. Mở trình duyệt vào <http://127.0.0.1:1880/dashboard/checkout>, đăng nhập bằng `DASHBOARD_USER` / `DASHBOARD_PASS` trong `.env`. Bấm **Xóa giỏ** một lần cho sạch.
3. Mở VS Code thư mục `firmware/`, build bằng PlatformIO (biểu tượng ✓ dưới thanh trạng thái), rồi `F1` → **Wokwi: Start Simulator**. Đợi Serial Monitor in `MQTT_OK|…` và LCD hiện `SMART CHECKOUT` / `SCAN ITEM`.
4. Mở Telegram trên điện thoại, vào chat nhận hóa đơn của bot.
5. Xếp màn hình: Wokwi bên trái, Dashboard bên phải. Phóng to vừa đủ để thầy đọc được LCD.
6. Nhớ bảng thẻ (Wokwi có sẵn 6 thẻ khi bấm vào đầu đọc RFID):

   | Thẻ trong Wokwi | Ý nghĩa |
   |---|---|
   | Blue (A1B2C3D4) | Coca Cola – 10.000 đ |
   | Green (11223344) | Oreo – 12.000 đ |
   | Yellow (55667788) | Milk – 8.000 đ |
   | NFC (04112233445566) | Voucher GIAM10 – giảm 10% |
   | Red (AABBCCDD) | Thẻ quản lý – xóa giỏ |
   | Key Fob (C0FFEE99) | Thẻ lạ, không có trong Product DB |

## 1. Giới thiệu màn hình (≈30 giây)

**[Chỉ]** mạch Wokwi, rồi Dashboard.

**Nói:** "Bên trái là thiết bị ESP32 mô phỏng trên Wokwi, nó kết nối thật tới HiveMQ Cloud qua Internet. Bên phải là Dashboard của Node-RED chạy trên máy em."

**[Chỉ]** ô "Trạng thái" trên Dashboard.

**Thấy:** Trạng thái **Online**, Firmware `final`, "Lần cuối thấy" vừa cập nhật.

**Nói:** "Thiết bị đang Online. Trạng thái này lấy từ topic status, là bản tin retained nên mở Dashboard lên là thấy ngay."

## 2. Luồng chính: quét 3 món (≈1 phút)

**Làm:** bấm vào đầu đọc RFID trên mạch Wokwi → chọn thẻ **Blue**.

**Thấy:** LCD `Coca Cola` / `TOTAL 10,000`, LED xanh, còi kêu ngắn. Dashboard thêm dòng Coca Cola, tổng 10.000 đ.

**Nói:** "Em quét thẻ Coca. ESP32 chỉ gửi UID lên, Node-RED tra giá trong Product DB, cộng giỏ và gửi lại nội dung LCD. Cùng lúc Dashboard cập nhật giỏ hàng."

**Làm:** chọn thẻ **Green**, rồi thẻ **Yellow**.

**Thấy:** LCD lần lượt `Oreo` / `TOTAL 22,000` rồi `Milk` / `TOTAL 30,000`. Dashboard có 3 dòng, tổng 30.000 đ.

## 3. Quét trùng – R2 (≈20 giây)

**Làm:** chọn lại thẻ **Yellow** thật nhanh, trong vòng 2 giây sau lần quét trước.

**Thấy:** LCD `DUPLICATE` / `TOTAL 30,000`, LED đỏ, còi báo lỗi. Tổng **không đổi**.

**Nói:** "Rule R2: cùng một thẻ trong 2 giây bị xem là quét trùng và bỏ qua. Thời gian 2 giây tính bằng đồng hồ của thiết bị nên không bị sai do mạng trễ."

> Nếu quét chậm hơn 2 giây thì Milk được cộng thêm 1, đó là đúng thiết kế (khách mua 2 hộp). Khi đó nói: "Quá 2 giây thì tính là món thứ hai", rồi bấm **−1** ở dòng Milk trên Dashboard để quay lại 30.000 (vừa demo luôn R9).

## 4. Thẻ lạ – R1 (≈20 giây)

**Làm:** chọn thẻ **Key Fob**.

**Thấy:** LCD `UNKNOWN ITEM`, LED đỏ. Dashboard mục **Cảnh báo** có dòng `UNKNOWN_UID` kèm UID `C0FFEE99`. Giỏ không đổi.

**Nói:** "Rule R1: thẻ không có trong Product DB thì không thêm vào giỏ, đèn đỏ và có cảnh báo trên Dashboard."

## 5. Voucher – R8 (≈30 giây)

**Làm:** chọn thẻ **NFC**.

**Thấy:** LCD `VOUCHER -3,000` / `TOTAL 27,000`, LED xanh. Dashboard hiện tạm tính 30.000, voucher GIAM10, tổng 27.000 đ.

**Nói:** "Rule R8: quét thẻ voucher thì giảm 10%, còn 27.000."

**Làm:** chọn thẻ **NFC** lần nữa (sau hơn 2 giây).

**Thấy:** LCD `VOUCHER REJECTED` / `ONE PER CART`, LED đỏ.

**Nói:** "Mỗi giỏ chỉ được một voucher. Nếu giỏ rỗng mà quét voucher thì cũng bị từ chối."

## 6. Bớt một món từ Dashboard – R9 (≈20 giây)

**Làm:** trên Dashboard bấm **−1** ở dòng Milk.

**Thấy:** Dòng Milk biến mất, LCD trên Wokwi hiện `REMOVED Milk` / tổng mới. Tổng sau giảm còn 19.800 đ (22.000 − 10%).

**Nói:** "Đây là chiều downlink: thao tác trên Dashboard đi qua Node-RED, xuống thiết bị qua topic display, LCD cập nhật ngay."

## 7. Thanh toán (≈1 phút)

**Làm:** bấm nút **Confirm** (nút xanh dương) trên mạch Wokwi, bấm rồi thả ngay.

**Thấy:**
- LCD `CHECKOUT OK` / `TOTAL 19,800`, LED xanh.
- Dashboard: giỏ về rỗng, mục **10 đơn gần nhất** có đơn mới mã `ORD-…`, số đơn và doanh thu trong ngày tăng.
- Điện thoại: Telegram nhận hóa đơn có từng món, voucher và tổng tiền.

**[Chỉ]** lần lượt LCD → Dashboard → điện thoại (đưa điện thoại cho thầy xem).

**Nói:** "Bấm Confirm thì Node-RED tạo mã đơn, lưu đơn vào Neon PostgreSQL, gửi hóa đơn qua Telegram và reset giỏ. Danh sách 10 đơn gần nhất và doanh thu trong ngày đọc lại từ Neon."

## 8. Các ngoại lệ còn lại (≈1,5 phút)

**Giỏ rỗng – R3**

**Làm:** bấm **Confirm** lần nữa khi giỏ đang rỗng.

**Thấy:** LCD `EMPTY CART` / `SCAN ITEM FIRST`, LED đỏ, cảnh báo `EMPTY_CART` trên Dashboard.

**Nói:** "Rule R3: giỏ rỗng thì không cho thanh toán."

**Có hàng mà không đọc được thẻ – R4**

**Làm:** bấm nút **IR** (nút vàng) một lần, **không** quét thẻ, chờ khoảng 10 giây.

**Thấy:** LCD `TAG NOT FOUND` / `SCAN AGAIN`, LED đỏ, cảnh báo `TAG_TIMEOUT`.

**Nói:** "Nút IR mô phỏng cảm biến hồng ngoại thấy có hàng trên quầy. Nếu sau đó không có thẻ nào được đọc thì hệ thống báo, tránh trường hợp khách để hàng mà thẻ bị che hoặc bị gỡ. Node-RED chờ 10 giây để bù độ trễ mạng."

**Thẻ quản lý – R7 và giữ Confirm**

**Làm:** quét **Blue** và **Green** để có giỏ, rồi chọn thẻ **Red**.

**Thấy:** LCD `MANAGER CLEAR` / `SCAN ITEM`, giỏ trên Dashboard về rỗng.

**Nói:** "Rule R7: nhân viên quét thẻ quản lý để hủy giỏ của khách."

**Làm:** quét **Blue** lần nữa, rồi **giữ** nút Confirm khoảng 2 giây rồi thả.

**Thấy:** LCD `CART CLEARED` / `SCAN ITEM`, giỏ rỗng, **không** có đơn mới.

**Nói:** "Giữ Confirm 1,5 giây là xóa giỏ, khác với bấm nhanh là thanh toán."

## 9. Điều khiển từ xa (≈20 giây)

**Làm:** trên Dashboard bấm **Thử còi**, rồi **Ping thiết bị**.

**Thấy:** Thử còi: LED xanh nháy và còi kêu ngắn trên Wokwi. Ping: "Lần cuối thấy" trên Dashboard cập nhật giờ mới.

**Nói:** "Hai nút này gửi lệnh qua topic command, chứng minh Dashboard điều khiển được thiết bị."

## 10. Thiết bị rớt mạng – R5 (≈40 giây, làm cuối cùng)

**Làm:** bấm dừng simulator Wokwi (nút Stop trong VS Code), chờ khoảng 25 giây.

**Thấy:** Dashboard chuyển trạng thái **Offline**, mục Cảnh báo có `DEVICE_OFFLINE`.

**Nói:** "Em tắt thiết bị để giả lập mất mạng. Keepalive là 15 giây; quá hạn thì broker tự phát Last Will online:false thay cho thiết bị, Node-RED nhận được và báo Offline. Đây là rule R5."

**Nói kết:** "Phần demo của nhóm đến đây là hết. Nhóm xin cảm ơn thầy và sẵn sàng trả lời câu hỏi."

> Rule R6 (giỏ bỏ dở 5 phút tự xóa) không demo trực tiếp vì phải chờ 5 phút. Nếu thầy hỏi: "Có scheduler 10 giây quét một lần, giỏ không hoạt động quá 300 giây thì xóa và báo CART_ABANDONED; trong test E2E đã kiểm tra rule này."

## Khi có sự cố

| Hiện tượng | Xử lý nhanh |
|---|---|
| Serial lặp `NTP_WAIT`, chưa thấy `MQTT_OK` | Chờ thêm 10–20 giây; quá 1 phút thì Stop rồi Start lại simulator. |
| LCD hiện `NO RESPONSE` / `CHECK SERVER` | Node-RED không trả lời trong 6 giây. Kiểm tra Docker còn chạy, rồi chạy lại `./scripts/middleware.sh up`. |
| Dashboard đứng hình hoặc không cập nhật | Tải lại trang (F5), giỏ là bản tin retained nên hiện lại ngay. |
| Telegram không nhận hóa đơn | Vẫn tiếp tục demo; chỉ cho thầy đơn mới trong "10 đơn gần nhất" trên Dashboard. Hóa đơn có thể đến trễ vài giây. |
| Wokwi báo lỗi kết nối `1006` | Stop rồi Start lại simulator đúng 1 lần. |
| Wokwi không chạy được (hết phút, mất mạng) | Mở ảnh minh chứng trong `docs/presentation/assets/` (LCD, Dashboard, Telegram) và slide 11, giải thích bằng kết quả E2E đã chạy. |

Sau demo, tắt middleware:

```bash
./scripts/middleware.sh down
```
