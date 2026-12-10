# Kịch bản thuyết trình – Smart Checkout (đề tài 51, nhóm N18)

Slide: Canva **IoT_Final**, 15 trang. Thời lượng gợi ý: khoảng 10 phút cho slide 1–11; slide 12–15 là phụ lục, chỉ mở khi thầy hỏi.

Cách đọc file này: **[Chỉ]** là chỗ cần trỏ chuột/tay vào trên slide, **Nói:** là lời gợi ý (không cần đọc thuộc, nói theo ý). Cột "Người nói" là phân công gợi ý, nhóm tự đổi.

| Phần | Slide | Người nói (gợi ý) | Thời gian |
|---|---|---|---|
| Mở đầu, luồng sử dụng, kiến trúc | 1–3 | Đặng Anh Tuấn | ~3 phút |
| Part 1: thiết bị và phần cứng | 4–7 | Nguyễn Hưng Khánh Tú | ~3 phút |
| Part 2–3: MQTT, Node-RED, Dashboard, kết quả | 8–11 | Diệp Thái Khang | ~4 phút |

---

## Slide 1 – Trang bìa

**[Chỉ]** tên đề tài, tên nhóm.

**Nói:** "Em chào thầy. Nhóm N18 xin trình bày đề tài 51 – Smart Checkout, quầy thanh toán tự động dùng RFID. Nhóm gồm Đặng Anh Tuấn, Nguyễn Hưng Khánh Tú và Diệp Thái Khang, giảng viên hướng dẫn là thầy Võ Hoàng Hải. Bài trình bày đi theo kiến trúc IoT 4 tầng và 3 phần của mẫu System Design: thiết bị, MQTT services, ứng dụng."

## Slide 2 – Một lượt thanh toán tại quầy

**[Chỉ]** lần lượt 5 cột từ trái sang phải, mỗi cột chỉ vào ảnh LCD bên dưới.

**Nói:**
- "Đây là một lượt thanh toán nhìn từ phía khách hàng, gồm 5 bước."
- Cột 1: "Mỗi món hàng có một thẻ RFID. Khách đặt món lên đầu đọc, LCD hiện tên món và tổng tiền, ví dụ Coca Cola, 10.000 đồng."
- Cột 2: "Quét món tiếp theo thì giỏ cộng dồn. Cùng một thẻ quét lại trong vòng 2 giây thì hệ thống bỏ qua để chống quét trùng."
- Cột 3: "Nếu có voucher, khách quét thẻ voucher, hệ thống giảm 10%. LCD hiện số tiền giảm và tổng mới, 27.000 đồng."
- Cột 4: "Khách bấm nút Confirm, LCD báo CHECKOUT OK."
- Cột 5: "Đơn hàng được lưu vào database, hóa đơn gửi qua Telegram, giỏ tự reset cho khách sau."

**[Chỉ]** dòng "Ngoại lệ" dưới cùng.

**Nói:** "Ngoài luồng chính, hệ thống còn xử lý các ngoại lệ: thẻ lạ, quét trùng, giỏ rỗng, cảm biến thấy hàng mà không đọc được thẻ, bớt món và hủy giỏ. Các ngoại lệ này là các rule tự động, em sẽ nói ở phần Node-RED."

## Slide 3 – Kiến trúc IoT 4 tầng

**[Chỉ]** từng cột từ trái sang phải, rồi hai mũi tên uplink (xanh) và downlink (cam) phía dưới.

**Nói:**
- Tầng 1 (Sensing): "Tầng cảm nhận gồm đầu vào là đầu đọc RFID MFRC522, cảm biến hồng ngoại và nút Confirm; đầu ra là LCD 16×2, LED xanh đỏ và còi."
- Tầng 2 (Network): "ESP32 kết nối Wi‑Fi và gửi dữ liệu bằng MQTT qua TLS cổng 8883 lên broker HiveMQ Cloud."
- Tầng 3 (Middleware): "Node-RED là bộ não: giữ Product DB, giỏ hàng, 9 rule và log. Dữ liệu lâu dài lưu ở Neon PostgreSQL."
- Tầng 4 (Application): "Người dùng xem và điều khiển qua Node-RED Dashboard 2.0, và nhận hóa đơn qua Telegram."
- Mũi tên: "Chiều uplink, thiết bị gửi rfid, sensor, status lên Node-RED; Node-RED đẩy cart, alert, checkout lên Dashboard. Chiều downlink, Dashboard gửi lệnh Thanh toán, Xóa giỏ, −1, Ping, Thử còi; Node-RED gửi display và command xuống thiết bị."

**[Chỉ]** câu cuối slide.

**Nói:** "Điểm thiết kế chính: ESP32 chỉ gửi UID và hiển thị kết quả, còn giá, giỏ hàng và mọi rule nằm ở Node-RED. Nhờ vậy đổi giá hay thêm rule không cần nạp lại firmware."

## Slide 4 – Part 1 · Thiết bị ESP32 – Firmware

**[Chỉ]** ảnh mạch Wokwi bên trái: đầu đọc RFID, nút IR (vàng), nút Confirm (xanh), LCD, LED, còi.

**Nói:** "Đây là mạch mô phỏng trên Wokwi, gồm ESP32, đầu đọc MFRC522, nút IR, nút Confirm, LCD I2C, hai LED và còi. Đấu nối giống với mạch thật ở phụ lục A2."

**[Chỉ]** khối "Thu thập (uplink)".

**Nói:** "Firmware làm ba việc thu thập: đọc UID thẻ rồi gửi lên topic rfid; khi nút IR được bấm, tức là cảm biến thấy có vật, thì gửi lên topic sensor; bấm Confirm là thanh toán, giữ Confirm 1,5 giây là xóa giỏ."

**[Chỉ]** khối "Điều khiển (downlink)" rồi ảnh LCD nhỏ.

**Nói:** "Chiều điều khiển: thiết bị nhận display gồm 2 dòng LCD, màu LED và kiểu còi; nhận command ping và beep. Nếu server không trả lời sau 6 giây, thiết bị tự báo NO RESPONSE để khách biết. Ảnh bên cạnh là LCD sau khi thanh toán: CHECKOUT OK, tổng 27.000."

## Slide 5 – Phần cứng thật (1/3): điều khiển, đọc thẻ, cảm biến

**[Chỉ]** lần lượt 4 thẻ linh kiện.

**Nói:** "Ngoài mô phỏng, nhóm khảo sát linh kiện thật trên Shopee để tính chi phí khi làm quầy thật. Nhóm điều khiển và đọc thẻ gồm: ESP32 DevKit CH340 khoảng 125 nghìn; module RFID RC522 32 nghìn; tem dán RFID 13,56 MHz để dán lên từng món, khoảng 10 nghìn một cái; và cảm biến hồng ngoại E18‑D80NK để phát hiện hàng, khoảng 14 nghìn."

**[Chỉ]** dòng ghi chú ngày lấy giá.

**Nói:** "Giá là giá niêm yết ngày 27/11/2026."

## Slide 6 – Phần cứng thật (2/3): hiển thị và báo hiệu

**[Chỉ]** hàng trên rồi hàng dưới.

**Nói:** "Nhóm hiển thị và báo hiệu: LCD 1602 kèm I2C, mạch chuyển mức logic vì ESP32 chạy 3,3 V còn LCD 5 V, LED 5 mm, điện trở 220 Ω và 10 kΩ. Hàng dưới là còi thụ động, transistor S8050 để lái còi, diode 1N4148 chống ngược và nút nhấn kim loại làm nút Confirm."

## Slide 7 – Phần cứng thật (3/3): nguồn và cơ khí

**[Chỉ]** hai ảnh adapter và jack DC, rồi bảng bên phải.

**Nói:** "Phần nguồn dùng adapter 5 V 2 A và jack DC bắt vỏ. Bảng bên phải là các phụ kiện nhỏ: công tắc nguồn, cầu chì, dây điện, tụ lọc nhiễu, hộp điều khiển, trụ đồng, vít và đai ốc."

**[Chỉ]** con số 643.771 đ.

**Nói:** "Tổng chi phí phần cứng cho một quầy khoảng 644 nghìn đồng. Bảng chi tiết từng linh kiện có ở phụ lục A1."

## Slide 8 – Part 2 · MQTT services

**[Chỉ]** từng dòng của bảng, theo thứ tự (1) đến (4).

**Nói:**
- (1) Authentication: "Broker HiveMQ Cloud bắt buộc TLS cổng 8883. Mỗi vai trò có tài khoản riêng: thiết bị, Node-RED và tài khoản test. Dashboard cũng phải đăng nhập."
- (2) Collect: "Thiết bị gửi UID, sự kiện IR, Confirm và giữ Confirm. Node-RED kiểm tra định dạng từng bản tin trước khi xử lý, bản tin sai bị loại và ghi log."
- (3) Control: "Chiều điều khiển có ba topic: display cho LCD, LED, còi; command cho ping và thử còi; request cho thanh toán, xóa giỏ, bớt một món từ Dashboard."
- (4) keep_alive: "Keepalive 15 giây. Khi thiết bị rớt mạng, broker tự phát Last Will online:false, Dashboard chuyển sang Offline và hiện cảnh báo DEVICE_OFFLINE."

**[Chỉ]** khung ghi chú dưới bảng.

**Nói:** "Topic theo dạng smartcheckout/deviceId/leaf. Chỉ cart và status là retained để Dashboard mở lên là thấy ngay trạng thái. Lệnh xuống thiết bị dùng QoS 1 để không bị mất."

## Slide 9 – Tầng 3 · Node-RED – Rule tự động

**[Chỉ]** ảnh flow bên trái.

**Nói:** "Đây là flow Checkout logic trên Node-RED: nạp Product DB, xử lý quét, thanh toán, xóa giỏ, bớt món và hẹn giờ cho cảm biến."

**[Chỉ]** nhóm "Rule có sẵn theo hướng dẫn đề tài", từng dòng R1 đến R6.

**Nói:**
- "R1: thẻ lạ thì không thêm vào giỏ, đèn đỏ, cảnh báo UNKNOWN_UID."
- "R2: cùng một thẻ trong 2 giây thì bỏ qua."
- "R3: bấm Confirm khi giỏ rỗng thì từ chối."
- "R4: cảm biến IR thấy hàng mà không đọc được thẻ thì báo TAG NOT FOUND."
- "R5: thiết bị offline thì cảnh báo. R6: giỏ bỏ dở quá 5 phút thì tự xóa."

**[Chỉ]** nhóm "Rule bổ sung".

**Nói:** "Nhóm bổ sung ba rule: R7 thẻ quản lý để nhân viên xóa giỏ tại quầy; R8 voucher, mỗi giỏ chỉ một voucher và giỏ rỗng thì từ chối; R9 bớt một món từ Dashboard."

**[Chỉ]** dòng cuối.

**Nói:** "Toàn bộ logic nghiệp vụ viết thành hàm thuần trong checkout-core.cjs nên kiểm thử được tách khỏi Node-RED, hiện có 61 unit test."

## Slide 10 – Part 3 · Dashboard, dữ liệu và hóa đơn

**[Chỉ]** ảnh Dashboard bên trái: bảng giỏ hàng, nút −1, khối Điều khiển.

**Nói:** "Đây là Dashboard khi đang có giỏ: 3 món, voucher GIAM10, tổng 27.000. Mỗi dòng có nút −1 để bớt món."

**[Chỉ]** 4 mục bên phải, theo thứ tự.

**Nói:**
- Data representation: "Dashboard hiển thị giỏ hàng, tạm tính, voucher, tổng tiền, trạng thái thiết bị, 10 cảnh báo gần nhất và lịch sử sự kiện."
- Control GUI: "Các nút điều khiển: Thanh toán, Xóa giỏ, −1, Ping thiết bị, Thử còi."
- Data management: "Dữ liệu lưu ở Neon PostgreSQL, schema checkout với 4 bảng: products, orders, order_items, events. Đổi giá trên database là xong, không cần nạp lại firmware."
- Data analysis: "Dashboard thống kê số đơn và doanh thu trong ngày, 10 đơn gần nhất, đọc từ Neon."

**[Chỉ]** ảnh hóa đơn Telegram.

**Nói:** "Sau mỗi lần thanh toán, hóa đơn được gửi qua Telegram."

## Slide 11 – Kết quả

**[Chỉ]** 4 con số trên cùng.

**Nói:** "Về kiểm thử: 61 unit test cho logic; 22 test MQTT chạy qua broker thật; 2 trên 2 lần chạy end-to-end liên tiếp trên Wokwi đều đạt, không rớt kết nối; độ trễ từ lúc quét thẻ đến lúc LCD hiện kết quả khoảng 0,48 giây, đo bằng đồng hồ của thiết bị. Ngoài ra còn 7 test đăng nhập Dashboard và 2 test database."

**[Chỉ]** ảnh bên trái, rồi danh sách kịch bản bên phải.

**Nói:** "Kịch bản end-to-end chạy tự động gồm: quét Coca, Oreo, Milk được 30.000, quét trùng Oreo bị bỏ qua; quét thẻ lạ bị từ chối, voucher giảm còn 27.000, Confirm thì có một đơn trong database; sau đó thử bớt món từ Dashboard, thẻ quản lý, giỏ rỗng, giữ Confirm và IR không có thẻ."

**[Chỉ]** câu kết màu xanh.

**Nói:** "Tóm lại, hệ thống đủ 4 tầng, có cả uplink và downlink, 9 rule tự động và chạy lặp lại ổn định. Sau đây nhóm xin demo trực tiếp."

→ Chuyển sang file [`kich-ban-demo.md`](kich-ban-demo.md).

---

## Phụ lục – chỉ mở khi được hỏi

| Câu hỏi thường gặp | Mở slide | Ý trả lời |
|---|---|---|
| "Linh kiện cụ thể, thông số, mua ở đâu?" | 12, 13 – A1 BOM | Đủ mã, model, thông số, chuẩn giao tiếp, nơi mua, số lượng, đơn giá; tổng 643.771 đ. |
| "Lắp ráp, nguồn, đấu chân thế nào?" | 14 – A2 | Vít M3×10 bắt LCD, ESP32, MFRC522 lên trụ đồng; nguồn adapter → jack DC → công tắc → cầu chì → ESP32 VIN; bảng chân GPIO. |
| "Payload MQTT trông thế nào?" | 15 – A3 | Đọc một dòng mẫu, ví dụ rfid gửi `uid`, `seq`, `ms`; display trả `type`, `line1`, `line2`, `led`, `beep`. |
| "Sao IR lại là nút bấm?" | 4 | Wokwi không kích được cảm biến PIR/IR từ scenario, nên dùng nút để mô phỏng tín hiệu "có vật"; mạch thật dùng E18‑D80NK (slide 5). |
| "Neon rớt mạng thì sao?" | 10 | Đơn và log ghi vào hàng đợi trên đĩa trước, Neon kết nối lại thì tự đẩy lên, thanh toán không bị chặn. |
| "Sao chống trùng tính bằng giờ thiết bị?" | 9 | Bản tin qua broker có thể đến trễ không đều; dùng mốc `ms` của ESP32 thì 2 giây được tính đúng lúc quét thật. |
