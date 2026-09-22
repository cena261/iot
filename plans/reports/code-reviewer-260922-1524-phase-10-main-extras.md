# Code Review — Phase 10 (phần mở rộng trên nhánh `main`)

Ngày: 2026-09-22. Phạm vi: `git diff week-10..main` (commit `eee8e94`, `89c5bd2`, `a3967a2`, `f4a1509`, merge `7d933bf`). Kết luận của reviewer: **DONE_WITH_CONCERNS**.

Reviewer không được phép tự ghi file báo cáo, nên session chính lưu lại nội dung dưới đây.

## Tóm tắt

Lớp hàm thuần sạch và có test thật. Thiết kế bảo vệ token **đạt** khi đọc theo hướng tấn công: không có đường nào token tới log, file sự kiện, widget hay context — đã đối chiếu với mã nguồn Node-RED 4.1.15 đúng phiên bản image (`21-httprequest.js`). Lỗi nằm ở phía **thất bại**: node `http request` được cấu hình sao cho đúng tình huống mà phase spec coi là rủi ro lớn nhất (không gọi được Telegram) bị nuốt im lặng. Hai lỗi phát hiện trước đó trong phase (sai hình dạng message log, test chạy song song) đã đóng đúng.

## Phát hiện

### High

- **H1 — lỗi mạng bị bỏ im lặng.** `http_telegram` đặt `senderr: true`, nên message lỗi chỉ đi tới node `catch`; flow không có node `catch` nào. DNS hỏng, timeout, TLS lỗi, mạng trường chặn → không `RECEIPT_FAILED`, không toast. Mâu thuẫn với phase spec và `docs/extras-telegram.md`. Lỗi HTTP 4xx thì vẫn chạy đúng. Đoạn lọc token trong `fn_extras_result` vì vậy là code chết.
- **H2 — request treo 120 s.** Không đặt timeout, dùng mặc định 120 000 ms.
- **H3 — ghi dữ liệu broker chưa kiểm vào bộ nhớ bền vững.** Tab Extras subscribe `smartcheckout/+/checkout` và nhận mọi object có `orderId`, bỏ qua các bất biến mà `fn_validate` đã áp ở tầng ingest. Có quyền publish (gói HiveMQ miễn phí không giới hạn được theo topic) là ghi rác vĩnh viễn vào `global.orders`, làm `revenueToday` thành `NaN`, làm `formatReceipt` văng lỗi sau khi đã ghi, hoặc gửi tin tùy ý vào chat Telegram.

### Medium

- **M1** — `item.qty` là trường chèn vào tin HTML duy nhất không escape; cùng với H3 là đường chèn thẻ `<a href>`.
- **M2** — đơn của thiết bị test `test01` đi vào lịch sử, ô doanh thu và bảng đơn, trong khi mọi widget khác lọc theo `DEVICE_ID`.
- **M3** — không có gì đọc `global.orders` lúc khởi động, nên sau restart widget trống cho tới đơn kế tiếp, dù tài liệu nói chúng đọc từ lịch sử bền vững.
- **M4** — không có test nào cho đường `RECEIPT_FAILED`, lý do H1 lọt tới merge.
- **M5** — quy tắc lọc token phụ thuộc định dạng token; token gõ sai trong `.env` sẽ lọt qua.

### Low

- **L1** — `evidence/w09-wiring.png` bị ghi lại metadata (36 byte, ảnh không đổi) trong commit docs, không thuộc phạm vi phase.
- **L2** — ô doanh thu không tự đổi ngày lúc 00:00.
- **L3** — lý do `RECEIPT_FAILED` kém rõ khi body không phải JSON.
- **L4** — gộp hai commit `feat` thành một, lệch plan nhưng hợp lý.
- **L5** — kiểm token trong log container chỉ làm tay.
- **L6** — độ trễ max 1065 ms của lần chạy `main` rơi vào lần quét thứ hai, trước mọi tin `checkout`, nên không do tab Extras.

### Đề xuất để treo trước đó

Reviewer đổi ý: **nên** thêm cảnh báo vào `fn_log` khi thiếu `msg.event`, ở dạng cảnh báo rồi vẫn ghi dòng log, vì lỗi đó đã xảy ra thật một lần trong phase và chỉ được phát hiện nhờ người đọc file.

## Xử lý (nhóm chọn "sửa hết")

| Phát hiện | Cách sửa | Kiểm chứng |
|---|---|---|
| H1 | `senderr: false`, lỗi đi tiếp xuống `xóa URL và header` → `kết quả gửi hóa đơn` | Trỏ `api.telegram.org` về `127.0.0.1` trong container rồi thanh toán: `RECEIPT_FAILED` lý do `ECONNREFUSED` sau 0,25 s, đơn vẫn được tạo |
| H2 | `requestTimeout: 5000` trên message gửi tới node HTTP | Như trên |
| H3 | `fn_extras` bỏ tin retained, kiểm `items`, `total`, `totalQty`, `ts`, `deviceId` | `npm run test:middleware` vẫn 16 đạt — đơn thật không bị chặn nhầm |
| M1 | `escapeHtml(item.qty)` | Unit test mới: số lượng chứa thẻ `<a href>` bị escape |
| M2 | Ô doanh thu và bảng đơn lọc theo `DEVICE_ID`; hóa đơn vẫn gửi cho mọi thiết bị | Trên đĩa có 27 đơn (26 của `test01`); widget tính ra 1 đơn / 30.000 đ |
| M3 | `inject` một lần sau 2 s → `nạp lại doanh thu` → 3 widget | Node-RED khởi động không lỗi; dữ liệu nguồn kiểm như dòng M2 |
| M4 | `redactSecrets` chuyển vào `checkout-core.cjs` và có unit test; đường thất bại kiểm chứng bằng lỗi mạng thật như H1 | Không thêm test black-box đổi token: đổi biến môi trường cần khởi động lại container giữa chừng bộ test |
| M5 | Thêm quy tắc xóa đoạn `/bot…/` trong URL, không phụ thuộc định dạng token | Unit test với token thiếu dấu `:` |
| L1 | Khôi phục đúng blob của `week-10` | `git diff week-10 -- evidence/w09-wiring.png` rỗng |
| `fn_log` | `node.warn` khi thiếu `msg.event`, vẫn ghi dòng log | Node-RED khởi động không cảnh báo nào |
| Tài liệu | `docs/extras-telegram.md` sửa hai câu sai, thêm cảnh báo không được thêm node `catch` vào tab Extras | Link check |

Sau khi sửa: token có trong `events.jsonl` 0 lần, trong log container 0 lần; `api.telegram.org` trong `events.jsonl` 0 lần.

Không xử lý: L2 (đã ghi rõ trong tài liệu), L3, L5, L6 (chỉ mang tính thông tin).

## Câu hỏi còn mở

- Có nên xóa `global.orders` giữa các buổi demo? Hiện lịch sử tích lũy qua nhiều ngày, chỉ bị cắt ở 100 đơn; doanh thu hôm nay không bị ảnh hưởng, nhưng bảng "10 đơn gần nhất" có thể hiện đơn của những ngày trước.
