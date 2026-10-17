# Quyết định: Xác thực thiết bị bằng chữ ký HMAC (khối authentication và KEY trên slide)

Ngày: 2026-10-17. Mã nguồn: [`device-auth.cjs`](../../middleware/node-red/data/lib/device-auth.cjs), [`device_auth.cpp`](../../firmware/src/device_auth.cpp), [`mqtt_link.cpp`](../../firmware/src/mqtt_link.cpp).

## Vấn đề

- HiveMQ Cloud bản Free không có ACL theo topic. Ai có credential broker cũng publish được dưới tên `checkout01`.
- Mọi khóa gửi qua MQTT đều bị mọi client của broker đọc được, nên không thể "cấp khóa" bằng cách gửi khóa xuống thiết bị.

## Thiết kế

- Thiết bị và Node-RED cùng giữ một secret `S` (`DEVICE_AUTH_SECRET`, 32 byte, 64 ký tự hex). Firmware nhận `S` qua build flag, Node-RED nhận qua biến môi trường. Secret không nằm trong git.
- Dự án có một thiết bị nên có một secret. Thêm thiết bị sau này thì mỗi thiết bị cần secret riêng; việc đó nằm ngoài phạm vi đợt này.
- Sau mỗi lần kết nối MQTT, hai bên **tự tính** khóa phiên `K` từ `S` và hai nonce. `K` **không bao giờ đi qua broker**.
- Mọi uplink `inventory`, `sensor`, `rfid` và `status` online đều được ký bằng `K`.
- Kết quả `auth_result` của Node-RED cũng được ký bằng `S`, nên thiết bị nhận ra PASS/FAIL giả. Hai chiều đều được xác thực.
- Thiết bị có thể bị khóa bằng cách đặt `enabled=false` trong bảng `devices` trên Neon, không cần đổi mật khẩu broker.

## Giao thức

1. **Yêu cầu xác thực.** Sau CONNECT, thiết bị subscribe `smartcheckout/{id}/auth_result` rồi publish (không retained) lên `smartcheckout/{id}/auth`:
   `{"schema":1,"deviceId","bootId","connectionId","ts","nonce","mac"}` với `mac = HMAC-SHA256(S, "auth|deviceId|bootId|connectionId|ts|nonce")`, `ts` là giây Unix từ NTP, `nonce` 16 hex.
2. **Node-RED kiểm tra theo thứ tự**, lỗi đầu tiên là `reason`:
   `bad-request` (sai schema/trường) → `unknown-device` → `device-disabled` → `stale-ts` (lệch quá 60 s) → `replayed-nonce` (nonce đã thấy trong 10 phút) → `bad-mac` (so sánh constant-time).
3. **Kết quả** (không retained) trên `auth_result`:
   - PASS: `{"schema":1,"deviceId","bootId","connectionId","nonce","result":"PASS","serverNonce","expiresInS":86400,"mac"}`.
   - FAIL: thay `serverNonce`/`expiresInS` bằng `"reason"`.
   - `mac = HMAC-SHA256(S, "result|deviceId|bootId|connectionId|nonce|result|" + (serverNonce hoặc reason))`.
   - Với `bad-request` và `reauth-required`, server có thể không biết nonce hợp lệ nên gửi `nonce:""`. Thiết bị chỉ nhận FAIL này khi `mac` khớp với `nonce=""`, và chỉ ở đúng trạng thái: `bad-request` khi đang chờ trả lời, `reauth-required` khi đã xác thực. Nhờ vậy một FAIL bị phát lại hoặc bị khiêu khích không thể khóa thiết bị đang hoạt động.
   - Server không trả lời (và không ký) request có `bootId`/`connectionId` sai dạng 8 hex in hoa, vì ký `|` trong trường sẽ làm chuỗi MAC mơ hồ.
   - Mọi câu trả lời FAIL bị giới hạn 1 lần mỗi 5 s cho mỗi bộ thiết bị/boot/kết nối.
   - Thiết bị bỏ qua mọi `auth_result` sai bootId, connectionId, nonce hoặc mac.
4. **Khóa phiên:** `K = HMAC-SHA256(S, "session|deviceId|bootId|connectionId|nonce|serverNonce")`, 32 byte, hai bên tự tính.
5. **Uplink có chữ ký:** lấy JSON `body` như trước (kết thúc bằng `}`):
   - `canonical = body bỏ "}" cuối + ,"mac":""}`;
   - `mac = hex(HMAC-SHA256(K, canonical))`;
   - `wire = body bỏ "}" cuối + ,"mac":"<mac>"}`.
   Node-RED kiểm tra trên **chuỗi gốc** nhận được (không serialize lại JSON): chuỗi phải kết thúc bằng `,"mac":"` + 64 hex + `"}`, và 74 ký tự cuối được thay bằng `,"mac":""}` để ra canonical.
6. **LWT không ký.** `status` với `online:false` được cố định lúc CONNECT, trước khi xác thực. Tác dụng duy nhất của nó là hủy phiên, tức là an toàn.
7. **Từ chối uplink:**
   - không có phiên còn hạn khớp bootId/connectionId → `unauthenticated`, Node-RED gửi `auth_result` FAIL `reauth-required` (`nonce:""`), tối đa 1 lần mỗi 5 s cho mỗi boot/kết nối;
   - sai chữ ký → `bad-mac`.
   Phiên chỉ nằm trong bộ nhớ, nên Node-RED khởi động lại thì thiết bị phải xác thực lại.
8. **Thiết bị:**
   - chỉ gửi `auth` cho tới khi nhận PASS hợp lệ; sau PASS in `AUTH_OK|` và gửi `status` như cũ;
   - FAIL hợp lệ: in `AUTH_FAIL|reason=<r>|`, LCD hiện `AUTH FAILED` / `CHECK DEVICE`, thử lại sau 10 s;
   - `reauth-required` khi đang hoạt động: in `AUTH_REAUTH|` và xác thực lại ngay, không khóa;
   - xác thực lại trước khi phiên hết hạn (`expiresInS` − 60 s), nên không có lần bấm nào gặp phiên đã hết hạn;
   - sau 5 s không có câu trả lời hợp lệ: in `AUTH_TIMEOUT|` và gửi lại với nonce mới.
9. **Registry (`devices`):** chỉ dòng `enabled=false` mới chặn thiết bị. Node-RED chỉ truy vấn Neon khi thiết bị có uplink trong 10 phút gần nhất, chu kỳ `DEVICE_REGISTRY_REFRESH_MS` (mặc định 10 phút), để compute Neon Free được ngủ khi rảnh. Mất kết nối database thì dùng bản registry gần nhất; chưa có bản nào thì chỉ dùng danh sách `DEVICE_ID`, nên thanh toán không phụ thuộc Neon.

## Chống phát lại (replay)

- Gói `inventory`/`sensor`/`rfid` phát lại y nguyên đã bị luật `bootId`/`connectionId`/`seq` sẵn có vô hiệu hóa (REPLAY, không tạo đơn thứ hai).
- `status` phát lại bị chặn bởi kiểm tra `uptimeS` tăng dần trên cùng boot/connection, nên không thể giả vờ thiết bị vẫn online.
- `auth` phát lại bị chặn bởi bộ nhớ nonce 10 phút và giới hạn lệch thời gian 60 s.

## Rủi ro còn lại (chấp nhận, không sửa trong đợt này)

- Downlink `mode`, `display`, `command` vẫn **chưa ký**. Người có credential broker có thể gửi lệnh giả xuống thiết bị.
- Người có credential broker có thể gây từ chối dịch vụ (ví dụ gửi auth liên tục), nhưng **không tạo được đơn hàng** và **không giả được kết quả xác thực**.
- Một secret dùng chung: lộ secret thì phải đổi `DEVICE_AUTH_SECRET`, build lại firmware và khởi động lại Node-RED.
- Thư viện PubSubClient chỉ publish QoS 0, nên `auth` đi QoS 0 (kế hoạch ghi QoS 1). Thiết bị tự gửi lại sau 5 s nếu mất gói.

## Kiểm thử

- `tests/unit/device-auth.test.mjs`: vector RFC 4231 test case 2, ký/kiểm, `bad-mac-position`, sai một byte, mọi lý do ở bước 2, `resultMac` cho PASS và FAIL với `nonce:""`.
- `tests/unit/firmware-device-auth.test.mjs`: biên dịch `device_auth.cpp` trên máy host và so từng byte với `device-auth.cjs`.
- `tests/middleware/device-auth.test.mjs` (system): PASS rồi thanh toán có chữ ký, sai secret, nonce phát lại, `ts` cũ 120 s, body sai, uplink sửa một byte, uplink không ký nhận `reauth-required`, thiết bị bị khóa, sự kiện AUTH_PASS/AUTH_FAIL vào database.
