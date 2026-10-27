# MQTT contract · bulk-v1

Prefix `smartcheckout/{deviceId}`; chỉ DEVICE_ID cấu hình được cấp state. TLS 8883, credential từ môi trường. Không ghi giá trị broker/credential vào tài liệu/log.

| Leaf | Chiều | Retained | Nội dung |
|---|---|---|---|
| inventory | ESP → Node-RED | Không | Hai cycle EPC identity |
| inventory_check | ESP → Node-RED | Không | Tập EPC hiện tại mỗi 1000 ms trong phiên trước khi thanh toán xong |
| rfid | ESP → Node-RED | Không | UID, chỉ LEGACY |
| sensor | ESP → Node-RED | Không | Confirm hoặc IR LEGACY |
| status | ESP → Node-RED | Có | Online live acknowledgement / identity-bound LWT |
| mode | Node-RED → ESP | Có | schema, deviceId, mode, modeEpoch, revision |
| session | Node-RED → observer | Có | trạng thái/correlation/operator EPC |
| cart | Node-RED → observer | Có | dòng hàng/tổng/revision/canCheckout |
| display | Node-RED → ESP | Không | text ASCII, LED/beep, hold, correlation |
| command | Node-RED → ESP | Không | ping / beep / reconnect |
| checkout | Node-RED → observer | Không | winning committed order, không mutation input |
| alert | Node-RED → observer | Không | lỗi đã kiểm tra, bounded code/severity |
| auth | ESP → Node-RED | Không | yêu cầu xác thực: schema, deviceId, bootId, connectionId, ts, nonce, mac (HMAC bằng secret) |
| auth_result | Node-RED → ESP | Không | PASS kèm serverNonce/expiresInS hoặc FAIL kèm reason; luôn có mac (HMAC bằng secret) |

Broker `/request` không còn route. Dashboard gửi qua internal token boundary; `/checkout` tuyệt đối không được subscribe để tạo order hoặc Telegram.

```json
{"schema":1,"deviceId":"checkout01","bootId":"89ABCDEF","connectionId":"13579BDF","modeEpoch":4,"sessionId":"INV-89ABCDEF-0000002A","cycle":1,"seq":42,"ms":84211,"ts":1791620115,"complete":false,"source":"wokwi-basket","epcs":["E2000017221101441890A001","E2000017221101441890A002"]}
```

Cycle 2 giữ nguyên boot/connection/epoch/session/tập EPC, seq=43, complete=true, sau >=300 ms và trước deadline 5 s phía middleware. Không có BULK IR uplink xen giữa. Mỗi boot seq tăng trong inventory/rfid/sensor. Exact normalized replay no-op; cùng seq khác nội dung conflict; seq thấp stale. Tối đa 16 EPC unique uppercase 24 hex; input tối đa 1536 UTF-8 bytes, MQTT buffer firmware 1024. Session `INV-<8hex boot>-<8hex cycle1 seq>`; uint32 seq/ms; epoch và timestamp safe nonnegative integers. Unknown fields bị từ chối.

`inventory_check` có đúng các trường `schema:1,deviceId,bootId,connectionId,modeEpoch,sessionId,seq,ms,ts,epcs,mac`; không có cycle/complete/source. `seq` là bộ đếm **riêng cho stream kiểm tra**, tăng đơn điệu, độc lập inventory/rfid/sensor. Giữ sessionId của lần Place Basket đang hoạt động. Firmware đọc lại selector ở mỗi cycle ban đầu và mỗi lần kiểm tra; không gửi lại bản chụp đầu tiên. Cycle ban đầu không ổn định yêu cầu Place Basket lại; phiên có thẻ lạ hoặc rỗng vẫn có thể hồi phục qua các check sau.

Node-RED xác thực HMAC và identity/session, chặn retained, replay, seq cũ/xung đột và dữ liệu sai schema/EPC. Check không đổi chỉ cập nhật metadata giám sát trong bộ nhớ: không tăng revision, đổi token, reset payment hay kéo dài hạn giỏ. Tập thẻ đổi thì thay toàn bộ giỏ/tính lại giá từ catalog, hủy payment và yêu cầu xác nhận lại; thẻ lạ khóa toàn giỏ, giỏ rỗng không được trả tiền. Metadata giám sát bị xóa khi phiên kết thúc, reset, đổi mode, offline hoặc restart runtime; không khôi phục giỏ cũ sau reconnect.

Nếu quá **2500 ms** không có check hợp lệ mới, timer/điều khiển tiếp theo hủy phiên với `INVENTORY_STALE`, kể cả status vẫn online. Check replay không làm mới mốc này. Thành công mô phỏng chỉ được chốt sau một check nhận từ thời điểm resolve danh nghĩa (3 giây) trở đi; do nhịp check/tick nên có thể chờ thêm tới lượt kế tiếp. Đây là quan sát định kỳ; thay đổi giữa hai lần đọc được phát hiện ở lần đọc tiếp theo, không phải ngay tức thì. Các check ổn định không được ghi lặp vào DB tag_reads; thay đổi giỏ và hủy payment có event tương ứng.

RFID: deviceId/bootId/connectionId/modeEpoch/seq/ms/ts/uid, UID uppercase 8–14 hex. Sensor thêm type/value; BULK Confirm có sessionId. Online status: deviceId,bootId,connectionId,mode,modeEpoch,online=true,fw,ip,rssi,uptimeS. LWT chỉ deviceId,bootId,connectionId,online=false. Status retained online không unlock; LWT đúng live generation aborts.

Display: type,line1,line2,led,beep,holdMs,bootId,connectionId,modeEpoch,sessionId,revision; success thêm orderId. ASCII text <=16; hold <=10000 ms. BASKET_READY và CHECKOUT_OK phải khớp phiên trước khi render; success không thuộc phiên bị bỏ qua.

Thanh toán mô phỏng dùng INFO: SELECT PAYMENT / ON SCREEN, READY TO PAY / CHECK SCREEN, PROCESSING / PLEASE WAIT, PAYMENT FAILED / TRY AGAIN hoặc PAYMENT TIMEOUT / TRY AGAIN. Firmware giữ session và dòng hướng dẫn INFO mới nhất sau khi hết display hold. Confirm chỉ mở phương thức hoặc bắt đầu attempt sẵn sàng; CHECKOUT_OK và order chỉ phát sau khi server xử lý thành công. Thông tin order thêm `payment: {mode:"simulation",method:"qr"|"card",attemptId,status:"succeeded",completedAt}`. Hóa đơn UI giữ 15 giây độc lập hold LCD.

Sau CHECKOUT_OK, firmware bỏ quyền Confirm nhưng giữ hướng dẫn PAYMENT OK / TAKE YOUR ITEMS tới 15 giây; Place Basket/RFID/Confirm không gửi thêm uplink trong thời gian này. Hoàn tất trên UI hoặc hết hạn receipt phát INFO THANK YOU / PLACE BASKET có sessionId của đơn vừa hoàn thành; firmware chỉ nhận release đúng epoch và phiên đã hoàn thành, rồi cho đặt giỏ mới. Nếu release thất lạc, timer cục bộ vẫn giải phóng sau 15 giây.

Customer gửi đúng `{action,token}` với action `payment_open`, `payment_qr`, `payment_card`, `payment_start`, `payment_cancel`, `payment_retry`, `payment_finish`. Server gắn giá/giỏ/identity từ state; không nhận số tiền hay kết quả do browser gửi. Operations có `sim_success`, `sim_failure`, `sim_timeout` để chọn kết quả một lần cho attempt bắt đầu tiếp theo. Action `checkout` cũ không được cấp token hay chấp nhận tại Dashboard.

Internal actions dùng commandId 8–64 ký tự alphanumeric/underscore/hyphen. set_mode: action/mode/commandId/expectedRevision/expectedEpoch; restart/hard_reset: action/commandId/expectedRevision/expectedEpoch/sessionId; checkout thêm bootId/connectionId. ping/beep chỉ action/commandId. Không nhận correlation từ browser.

Retained chỉ là projection, không authoritative cart. Xem [quyết định](decisions/uniqlo-wokwi-bulk-checkout.md) cho lifecycle, expiry, crash boundary và schema semantics. Runner cũ chưa được cập nhật/kiểm thử trong đợt compile-only này.

## Xác thực thiết bị và chữ ký `mac`

Chi tiết và lý do: [quyết định xác thực thiết bị](decisions/device-auth.md).

- Thiết bị chỉ gửi `auth` cho tới khi nhận `auth_result` PASS hợp lệ, rồi mới gửi `status` và các uplink khác.
- Mọi `inventory`, `inventory_check`, `rfid`, `sensor` và `status` online kết thúc bằng trường `"mac":"<64 hex thường>"`, là **trường cuối cùng** của chuỗi JSON. MAC là HMAC-SHA256 bằng khóa phiên, tính trên chính chuỗi đó với `"mac":""`. LWT (`online:false`) không ký.
- Node-RED kiểm tra trên chuỗi gốc nhận được; không serialize lại JSON.
- Lý do từ chối:
  - `bad-mac-format`: có `mac` nhưng không phải 64 hex thường;
  - `unauthenticated`: chưa có phiên còn hạn cho bootId/connectionId này; Node-RED trả `auth_result` FAIL `reauth-required` (`nonce:""`, tối đa 1 lần mỗi 5 s cho mỗi boot/kết nối);
  - `bad-mac`: chữ ký sai hoặc `mac` không nằm cuối chuỗi;
  - `stale-status`: `status` có `uptimeS` không tăng trên cùng boot/connection.
- Lý do FAIL của `auth`: `bad-request`, `unknown-device`, `device-disabled`, `stale-ts`, `replayed-nonce`, `bad-mac`.
