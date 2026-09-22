# Phần mở rộng trên nhánh `main`

Hai tính năng dưới đây **chỉ có trên nhánh `main`**, nằm ngoài phạm vi 10 tuần của workbook. Các nhánh `week-03` … `week-10` không có chúng, và bài nộp theo tuần không phụ thuộc vào chúng.

| Tính năng | Mô tả |
|---|---|
| Hóa đơn Telegram | Sau mỗi lần thanh toán, Node-RED gửi hóa đơn vào một chat Telegram |
| Lịch sử đơn hàng bền vững + doanh thu | 100 đơn gần nhất lưu xuống đĩa; dashboard hiện số đơn và doanh thu trong ngày |

![Hóa đơn nhận trên điện thoại](../evidence/main-telegram-receipt.png)

## Cách hoạt động

Toàn bộ nằm trong tab **Extras** của `middleware/node-red/data/flows.json`:

```text
mqtt in smartcheckout/+/checkout
  → receipt + order history        (kiểm dữ liệu vào, rồi 5 ngõ ra)
      ├─ 1 → http request POST (timeout 5 s) → xóa URL và header → kết quả gửi hóa đơn → log + toast
      ├─ 2 → log (RECEIPT_SKIPPED khi chưa cấu hình Telegram)
      ├─ 3 → ui-text "Số đơn"
      ├─ 4 → ui-text "Doanh thu"
      └─ 5 → bảng "10 đơn gần nhất" trên dashboard

inject (2 s sau khi khởi động) → nạp lại doanh thu → 3 widget trên
```

**Kiểm dữ liệu vào.** Tab này subscribe thẳng từ broker, không đi qua node `validate + route` của tầng ingest, nên tự kiểm lại: bỏ tin retained, và chỉ nhận đơn có `items` là mảng không rỗng, `total`/`totalQty` là số, `ts` là thời điểm hợp lệ, `deviceId` đúng định dạng. Điều này quan trọng vì gói HiveMQ miễn phí không phân quyền theo topic: không kiểm thì bất kỳ ai publish được lên broker cũng có thể ghi rác vĩnh viễn vào lịch sử đơn hoặc gửi tin tùy ý vào chat Telegram.

**Chỉ thiết bị demo lên dashboard.** Giống mọi widget khác, ô doanh thu và bảng đơn chỉ hiện đơn của `DEVICE_ID` (mặc định `checkout01`). Hóa đơn Telegram thì vẫn gửi cho mọi thiết bị, để test tự động kiểm được đường gửi — nên chạy `npm run test:middleware` sẽ đẩy vài hóa đơn 10.000 đ của `test01` vào chat.

Hàm thuần dùng cho phần này nằm trong `middleware/node-red/data/lib/checkout-core.cjs` và có unit test riêng:

- `formatReceipt(order)` dựng nội dung tin nhắn, **escape** `<`, `>`, `&` trong mọi trường chèn vào (mã đơn, tên sản phẩm, số lượng) vì tin gửi ở chế độ `parse_mode: HTML` — Telegram cho phép thẻ `<a href>`, nên một trường không escape là đường chèn link.
- `redactSecrets(text)` xóa token khỏi mọi chuỗi lỗi trước khi ghi log, kể cả token gõ sai định dạng.
- `appendOrder(orders, order)` thêm đơn mới vào đầu danh sách và cắt còn tối đa 100 đơn, để context không phình vô hạn.
- `revenueToday(orders, nowIso)` cộng các đơn **cùng ngày theo giờ Việt Nam**, không phải theo UTC: đơn lúc 00:30 giờ Việt Nam vẫn thuộc hôm nay dù UTC còn ở ngày hôm trước.

## Lịch sử đơn hàng lưu ở đâu

`global.orders` dùng context store mặc định (`localfilesystem`, ghi xuống đĩa mỗi 1 giây), nên khởi động lại container vẫn còn. Bảng "10 đơn gần nhất" và ô doanh thu đọc từ đây, thay cho `global.recentOrders` trong bộ nhớ ở tuần 6. Hai giây sau khi Node-RED khởi động, node `nạp lại doanh thu` đọc lại lịch sử và vẽ lại ba widget, nên sau `middleware.sh down && up` dashboard không trống.

Ô doanh thu chỉ tính lại khi có đơn mới hoặc khi khởi động, nên qua 00:00 nó vẫn hiện số của hôm qua cho tới đơn đầu tiên trong ngày.

## Bảo mật token

Token bot là bí mật, và flow được thiết kế để nó không bao giờ rời khỏi `.env`:

1. Token chỉ được đọc trong node `receipt + order history` và ghép vào `msg.url` ngay lúc chạy.
2. Node `xóa URL và header` chạy **ngay sau** lời gọi HTTP, xóa `msg.url`, `msg.responseUrl`, `msg.redirectList`, `msg.headers`. Chỉ sau bước này mới tới node ghi log.
3. Node `kết quả gửi hóa đơn` gọi `redactSecrets` cho mọi lý do lỗi: xóa đoạn `/bot…/` trong URL (bắt được cả token gõ sai), mọi chuỗi dạng `bot<số>:<chuỗi>`, và `api.telegram.org`, vì lỗi tầng vận chuyển có thể trích dẫn nguyên URL yêu cầu.
4. Tab Extras không có node `debug` hay `catch` nào. **Đừng thêm.** Khi gọi HTTP lỗi, Node-RED chuyển cho node `catch` chính message *trước khi* bị xóa URL, nên một node `catch` ở đây sẽ nhận được token.

Kiểm chứng bằng lệnh (đều phải ra `0`):

```bash
grep -c 'api.telegram.org' middleware/node-red/data/logs/events.jsonl
. scripts/load-env.sh && ./scripts/middleware.sh logs | grep -c -F "$TELEGRAM_BOT_TOKEN"
```

Nếu lỡ để lộ token: gửi `/revoke` cho @BotFather, lấy token mới, cập nhật `.env` rồi nạp lại middleware.

## Khi chưa cấu hình Telegram

Để trống `TELEGRAM_BOT_TOKEN` hoặc `TELEGRAM_CHAT_ID` là hợp lệ. Flow bỏ qua bước gửi, ghi log `RECEIPT_SKIPPED` kèm `reason: telegram_not_configured`, và **việc thanh toán vẫn chạy bình thường**. Đây là hành vi có test tự động (`tests/middleware/telegram-receipt.test.mjs`), vì một tính năng phụ không được phép làm hỏng chức năng chính.

Nếu Telegram không gọi được (mạng trường chặn, API lỗi), flow ghi `RECEIPT_FAILED` kèm lý do đã lọc và hiện toast trên dashboard; đơn hàng vẫn được tạo và vẫn vào lịch sử. Request bị cắt sau 5 giây thay vì chờ mặc định 120 giây.

Đã kiểm chứng bằng lỗi mạng thật: trỏ `api.telegram.org` về `127.0.0.1` bên trong container rồi thanh toán một đơn → log ghi `RECEIPT_FAILED` với lý do `ECONNREFUSED` sau 0,25 giây, đơn vẫn được tạo, và token không xuất hiện trong `events.jsonl` lẫn log container.

## Cách cài đặt

Xem `docs/setup-guide.md` mục 10: tạo bot bằng @BotFather, lấy chat id qua `getUpdates`, điền hai biến vào `.env`, nạp lại middleware.

## Kiểm thử

```bash
npm run test:unit         # formatReceipt, redactSecrets, appendOrder, revenueToday
npm run test:middleware   # gồm tests/middleware/telegram-receipt.test.mjs
```

Test black-box tự bỏ qua nhánh không phù hợp với môi trường hiện tại: khi có cấu hình Telegram thì kiểm `RECEIPT_SENT` và kiểm token không lọt vào log; khi chưa cấu hình thì kiểm `RECEIPT_SKIPPED` và kiểm thanh toán vẫn thành công.

Lưu ý: `npm run test:middleware` chạy các file test **tuần tự** (`--test-concurrency=1`). Hai file test black-box cùng điều khiển thiết bị `test01` trên một broker và một Node-RED, nên nếu để runner chạy song song thì chúng giẫm lên trạng thái giỏ hàng của nhau.
