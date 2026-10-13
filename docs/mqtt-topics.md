# MQTT contract · bulk-v1

Prefix `smartcheckout/{deviceId}`; chỉ DEVICE_ID cấu hình được cấp state. TLS 8883, credential từ môi trường. Không ghi giá trị broker/credential vào tài liệu/log.

| Leaf | Chiều | Retained | Nội dung |
|---|---|---|---|
| inventory | ESP → Node-RED | Không | Hai cycle EPC identity |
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

Broker `/request` không còn route. Dashboard gửi qua internal token boundary; `/checkout` tuyệt đối không được subscribe để tạo order hoặc Telegram.

```json
{"schema":1,"deviceId":"checkout01","bootId":"89ABCDEF","connectionId":"13579BDF","modeEpoch":4,"sessionId":"INV-89ABCDEF-0000002A","cycle":1,"seq":42,"ms":84211,"ts":1791620115,"complete":false,"source":"wokwi-basket","epcs":["E2000017221101441890A001","E2000017221101441890A002"]}
```

Cycle 2 giữ nguyên boot/connection/epoch/session/tập EPC, seq=43, complete=true, sau >=300 ms và trước deadline 5 s phía middleware. Không có BULK IR uplink xen giữa. Mỗi boot seq tăng trong inventory/rfid/sensor. Exact normalized replay no-op; cùng seq khác nội dung conflict; seq thấp stale. Tối đa 16 EPC unique uppercase 24 hex; input tối đa 1536 UTF-8 bytes, MQTT buffer firmware 1024. Session `INV-<8hex boot>-<8hex cycle1 seq>`; uint32 seq/ms; epoch và timestamp safe nonnegative integers. Unknown fields bị từ chối.

RFID: deviceId/bootId/connectionId/modeEpoch/seq/ms/ts/uid, UID uppercase 8–14 hex. Sensor thêm type/value; BULK Confirm có sessionId. Online status: deviceId,bootId,connectionId,mode,modeEpoch,online=true,fw,ip,rssi,uptimeS. LWT chỉ deviceId,bootId,connectionId,online=false. Status retained online không unlock; LWT đúng live generation aborts.

Display: type,line1,line2,led,beep,holdMs,bootId,connectionId,modeEpoch,sessionId,revision; success thêm orderId. ASCII text <=16; hold <=10000 ms. BASKET_READY và CHECKOUT_OK phải khớp phiên trước khi render; success không thuộc phiên bị bỏ qua.

Internal actions dùng commandId 8–64 ký tự alphanumeric/underscore/hyphen. set_mode: action/mode/commandId/expectedRevision/expectedEpoch; restart/hard_reset: action/commandId/expectedRevision/expectedEpoch/sessionId; checkout thêm bootId/connectionId. ping/beep chỉ action/commandId. Không nhận correlation từ browser.

Retained chỉ là projection, không authoritative cart. Xem [quyết định](decisions/uniqlo-wokwi-bulk-checkout.md) cho lifecycle, expiry, crash boundary và schema semantics. Runner cũ chưa được cập nhật/kiểm thử trong đợt compile-only này.
