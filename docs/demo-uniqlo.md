# Kịch bản demo · Thanh toán kiểu Uniqlo (bỏ cả giỏ, tự quét)

## Thay đổi nghiệp vụ so với bản tuần 7

| | Bản cũ (tuần 4–7) | Bản mới (nhánh `redesign/uniqlo-dayo`) |
|---|---|---|
| Cách khách thao tác | Quét **từng món** qua đầu đọc RFID | **Đặt cả giỏ** vào khay, hệ thống tự đọc tất cả thẻ cùng lúc |
| Công nghệ mô phỏng | MFRC522 (13,56 MHz, đọc từng thẻ) | Kết quả kiểm kê **UHF/RAIN RFID**, giống quầy tự thanh toán Uniqlo |
| Khi có món lạ | Báo lỗi món đó, các món khác vẫn vào giỏ | **Từ chối cả giỏ**, khóa nút thanh toán cho tới khi xử lý xong |
| Dashboard | Một trang | Hai trang: **khách hàng** `/dashboard/checkout` và **nhân viên** `/dashboard/operations` |

**Câu phải nói khi giới thiệu (giới hạn mô phỏng):**
> "Đây là mô phỏng kết quả kiểm kê UHF trên Wokwi, không phải MFRC522 đọc nhiều thẻ đồng thời. Thanh toán và hóa đơn là mô phỏng; chưa tích hợp cổng thanh toán."

## Bảng thẻ trong Wokwi

Giỏ hàng là **DIP switch 8 nấc** bên trái ESP32. Mỗi nấc 1–6 là một món có dán thẻ UHF. Gạt nấc sang **ON** là **món nằm trong giỏ**, gạt về OFF là **lấy món ra**; nhìn công tắc là biết giỏ đang có gì. Nấc 7–8 bỏ trống.

| Nấc / nút | Món | Giá |
|---|---|---:|
| Nấc 1 | Áo thun AIRism (chiếc 1) | 249.000 đ |
| Nấc 2 | Áo thun AIRism (chiếc 2) | 249.000 đ |
| Nấc 3 | Áo sơ mi Linen | 599.000 đ |
| Nấc 4 | Quần Chino | 799.000 đ |
| Nấc 5 | Tất Cotton | 99.000 đ |
| Nấc 6 | Thẻ **không có trong hệ thống** | — |
| **Place Basket / IR** | Cảm biến IR báo "khách đã đặt giỏ" → bắt đầu đọc | |
| **Confirm** | Nút xác nhận thanh toán trên quầy | |

Tổng của 5 món đầu: 2 × 249.000 + 599.000 + 799.000 + 99.000 = **1.995.000 đ** (4 dòng, 5 chiếc).

**Phần cứng thật:** DIP switch thay cho đầu đọc UHF R200 và anten đặt dưới khoang giỏ. Danh mục linh kiện, giá, băng tần hợp lệ tại Việt Nam và bản vẽ vỏ: [hardware/bom.md](hardware/bom.md).

## Chuẩn bị trước giờ báo cáo

1. **Nhánh và build:**
   ```bash
   git switch redesign/uniqlo-dayo
   (. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev)
   ./scripts/middleware.sh down && ./scripts/middleware.sh up
   ```
2. **Mở 2 tab dashboard** (đăng nhập bằng tài khoản dashboard):
   - Tab khách: <http://127.0.0.1:1880/dashboard/checkout>
   - Tab nhân viên: <http://127.0.0.1:1880/dashboard/operations>
3. **Mở VS Code** tại thư mục `firmware/`, chạy `Wokwi: Start Simulator`, mở Serial Monitor.
4. **Xếp màn hình:** Wokwi bên trái, tab khách bên phải. Tab nhân viên để sẵn, chuyển sang ở bước 6.
5. **An toàn:** không mở `.env`, không mở HiveMQ Console trên màn hình chiếu.
6. **Tập trước ít nhất 1 lần trọn kịch bản** trên chính máy sẽ chiếu (xem mục "Rủi ro" bên dưới).

## Kịch bản demo (~5 phút)

| # | Bạn làm | Người xem thấy | Câu nói |
|---|---|---|---|
| 1 | Bấm ▶ chạy mô phỏng, chờ khoảng 10 giây | Serial in `TX|auth|` rồi `AUTH_OK|` (thiết bị đã xác thực bằng chữ ký). LCD `SMART CHECKOUT / PLACE BASKET`. Tab khách hết trạng thái mất kết nối | "Quầy đã kết nối với server và sẵn sàng. Khách không cần quét từng món nữa, chỉ cần đặt giỏ vào." |
| 2 | Gạt lần lượt **nấc 1 → 5** sang ON | Mỗi lần gạt LCD hiện `TAG n ON / SELECTED n`, tới `SELECTED 5` | "Đây là bước khách bỏ 5 món vào giỏ: 2 áo AIRism, 1 sơ mi Linen, 1 quần Chino, 1 đôi tất." |
| 3 | Bấm **Place Basket / IR** một lần | LCD `READING BASKET / PLEASE WAIT`, khoảng 1–2 giây sau là `TOTAL 1995000 / CHECK SCREEN` (giữ nguyên tới khi thanh toán; chưa có đèn xanh vì **chưa trả tiền**). Tab khách: **4 dòng, 5 chiếc, 1.995.000 đ**, nút **Xác nhận thanh toán** bật | "Cảm biến IR thấy giỏ, đầu đọc quét **hai vòng** cách nhau 300 ms để chắc chắn không sót thẻ. Node-RED tra từng mã thẻ ra sản phẩm và giá. Hai chiếc AIRism có 2 mã thẻ khác nhau nên được gộp thành 1 dòng số lượng 2. Mỗi chiếc áo có mã riêng, nên cùng một chiếc không bị tính hai lần." |
| 4 | Ch?n **Ti?p t?c thanh to?n** ho?c nh?n Confirm; ch?n QR/th?, r?i b?m qu?t/ch?m m? ph?ng | LCD h??ng d?n SELECT PAYMENT ? PROCESSING. Kho?ng 3 gi?y sau: CHECKOUT OK, LED xanh/c?i v? h?a ??n c? m? ??n. Ch?n Ho?n t?t ho?c ch? 15 gi?y | "Ch?n ph??ng th?c ch?a t?o ??n. Server ch? t?o h?a ??n sau khi x? l? m? ph?ng th?nh c?ng; b?m ??p kh?ng t?o th?m ??n." |
| 4b | Mở web app <http://127.0.0.1:3018> (đã đăng nhập sẵn), trang **Tổng quan** và **Đơn hàng** | Đơn vừa thanh toán xuất hiện với tổng 1.995.000 đ; doanh thu hôm nay tăng | "Mỗi đơn, mỗi lần đọc thẻ và tín hiệu sống của thiết bị đều được lưu vào Neon PostgreSQL + TimescaleDB. Đây là phần phân tích dữ liệu: doanh thu theo giờ, sản phẩm bán chạy, thời gian thanh toán." |
| 5a | Giữ nguyên nấc 1–5, gạt thêm **nấc 6** sang ON, rồi bấm **Place Basket / IR** | LCD `CHECK BASKET / REMOVE / RESCAN`, LED đỏ, còi báo lỗi. Tab khách: nút thanh toán **bị khóa** | "Tình huống bất thường: trong giỏ có một món không có trong hệ thống, có thể là hàng chưa dán đúng thẻ hoặc hàng nơi khác. Hệ thống **từ chối cả giỏ**, không cho thanh toán một phần, để tránh khách mang ra một món chưa tính tiền." |
| 5b | Gạt **nấc 6** về OFF để lấy món lạ ra, bấm **Làm lại** trên tab khách, rồi bấm **Place Basket / IR** | Lại về `TOTAL 1995000 / CHECK SCREEN`, nút thanh toán bật | "Nhân viên lấy món lạ ra, khách đặt lại giỏ, hệ thống đọc lại từ đầu và cho thanh toán bình thường." |
| 6 | Chuyển sang **tab nhân viên** | Trạng thái kết nối, trạng thái phiên (epoch/revision/session), mục **Cảnh báo & EPC chưa xác định** có mã thẻ của nấc 6, lịch sử đơn và doanh thu | "Đây là màn hình cho nhân viên. Mã thẻ lạ vừa rồi được ghi lại ở đây để kiểm tra. Bên dưới là lịch sử đơn và doanh thu." |
| 7 | Bấm **Ping máy đọc** | Serial Monitor hiện `RX\|command\|cmd=ping\|`, giỏ đang chờ trên quầy không mất | "Nhân viên kiểm tra máy đọc còn hoạt động không, mà không làm mất giỏ của khách." |
| 8 | Bấm ⏹ **dừng mô phỏng**, chờ khoảng 20 giây | Tab nhân viên: thiết bị **offline**, cảnh báo `DEVICE_OFFLINE`, giỏ chuyển `ABORTED` | "Nếu quầy mất kết nối, broker tự báo offline nhờ Last Will. Giỏ đang dở bị **hủy** chứ không giữ lại, vì server không thể chắc chắn trong khay còn đúng những món đó." |
| 9 | Bấm ▶ chạy lại | Thiết bị online lại, giỏ rỗng, LCD `PLACE BASKET` | "Kết nối lại thì khách phải đặt lại giỏ, hệ thống quét lại từ đầu. Đây là lựa chọn an toàn: thà quét lại còn hơn tính sai tiền." |

**Lưu ý khi thao tác:**
- Bước 3 → 4: khi LCD hiện `CHECK SCREEN`, phải bấm Confirm trong **2 phút**, nếu không phiên hết hạn (`SESSION EXPIRED`) và phải đặt lại giỏ.
- Sau bước 5b, giỏ để nguyên ở trạng thái sẵn sàng **không thanh toán**, để bước 8 cho thấy giỏ dở bị hủy. Làm bước 5b → 8 trong vòng 2 phút.
- Gạt từng nấc một, chờ LCD đổi rồi mới gạt nấc tiếp theo. Bấm vào DIP switch rồi nhấn phím `1`–`8` trên bàn phím cũng gạt được nấc tương ứng.
- Nếu bấm Confirm khi chưa có giỏ sẵn sàng, LCD hiện `PLACE BASKET / FIRST` và Serial hiện `CONFIRM_REJECTED|reason=no-ready-session|`. Đây là hành vi đúng: phải bấm Place Basket trước.
- **Không bấm "Chuyển LEGACY" hay "Hard reset" trong lúc demo** trừ khi muốn trình bày riêng. Đổi chế độ sẽ làm rỗng giỏ.

## Lời thuyết trình (khoảng 1 phút, nói trước khi demo)

> "Ở các tuần trước, khách phải đưa **từng món** qua đầu đọc RFID. Nhóm thấy cách này chậm và dễ sót món, nên đã đổi nghiệp vụ sang cách thanh toán giống **Uniqlo**: khách chỉ cần **đặt cả giỏ** vào khay, hệ thống tự đọc tất cả các thẻ cùng lúc.
>
> Ngoài đời, Uniqlo dùng **RFID UHF**, đọc được hàng chục thẻ một lúc. Wokwi không có linh kiện UHF, nên nhóm mô phỏng **kết quả kiểm kê** bằng 6 nút: mỗi nút là một món có dán thẻ, bấm là cho món vào khay. Cảm biến IR báo khách đã đặt giỏ. Đầu đọc MFRC522 cũ vẫn giữ lại ở chế độ LEGACY để so sánh.
>
> Bốn tầng hệ thống giữ nguyên: thiết bị ESP32 gửi danh sách mã thẻ qua MQTT lên broker HiveMQ, Node-RED tra mã ra sản phẩm và tính tiền, dashboard có hai màn hình riêng cho khách và cho nhân viên.
>
> Ba quy tắc quan trọng: thứ nhất, có món lạ thì **từ chối cả giỏ**. Thứ hai, mỗi lần xác nhận dùng **mã một lần**, nên không bị trừ tiền hai lần. Thứ ba, mất kết nối thì **hủy giỏ** và quét lại, để không bao giờ tính sai tiền."

Khi kết thúc demo, nói thêm: *"Phần này có 127 test tự động chạy qua broker MQTT thật: 81 unit test, 26 test tích hợp, 9 test end-to-end và 11 test hệ thống."*

## Rủi ro và cách xử lý

**Phải tập trước trên VS Code Wokwi.** Ngày 17/10/2026 nhóm chạy thử tự động bằng Wokwi CLI nhưng **chưa đi trọn luồng**:
- Đã chạy đúng: kết nối, đồng bộ chế độ BULK, chọn 4 món đầu, ping, offline/online, chặn Confirm khi chưa có giỏ.
- Chưa chạy được: Place Basket → `BASKET READY` → thanh toán.
- Nguyên nhân: Wokwi CLI chạy trên cloud **chậm hơn thời gian thật khoảng 6 lần** (11 giây mô phỏng mất hơn 1 phút). Vì vậy kết nối MQTT bị broker cắt (`MQTT_DOWN|rc=-3`). Trong lúc ESP32 kết nối lại, các lần bấm tag5 và Place Basket bị bỏ qua, và theo thiết kế giỏ bị hủy.
- Lần chạy thử trên CLI tốn khoảng **3 phút** Wokwi CI. Hạn mức `WOKWI_MINUTES_LEFT` chưa trừ phần này.

VS Code Wokwi chạy theo thời gian thật nên **có thể** không gặp lỗi này, nhưng chưa được kiểm chứng. Nếu lúc tập vẫn lỗi, báo lại để nhóm sửa trước buổi báo cáo.

**Nếu demo trực tiếp gặp sự cố:**
- **Serial hiện `MQTT_DOWN` giữa chừng:** chờ `MQTT_OK`, sau đó bấm lại Place Basket. Câu nói: *"Đây đúng là quy tắc ở bước 8: mất kết nối thì hủy giỏ và quét lại."*
- **Tab khách không cập nhật:** tải lại trang (F5).
- **Wokwi báo lỗi `1006`:** chạy lại một lần.
- **Không chạy được Wokwi:** trình bày bằng 127 test tự động, theo báo cáo `plans/261010-0752-uniqlo-wokwi-bulk-checkout/reports/qa-261011-system-tests.md`.

## Sau buổi báo cáo

```bash
./scripts/middleware.sh down
git switch main   # nếu cần quay về bản cũ
```
