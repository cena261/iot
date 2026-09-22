# Code Review — Phase 8 (week-09 docs + comments)

Ngày: 2026-09-22. Nhánh `week-09`, commit `a090597..HEAD` (`77a67d0`, `5cecd83`, `b896bc3`, `4f8cc1c`).
Kết luận của reviewer: **DONE_WITH_CONCERNS**.

## Phạm vi

24 file, +665/−5. Tài liệu mới 145/51/79/49/118/53 dòng (đều ≤ 800). Code chạm vào:
`firmware/src/{config.h,main.cpp,mqtt_link.cpp,mqtt_link.h}` và
`middleware/node-red/data/lib/checkout-core.cjs` — 32 insertions, 0 deletions.

## Đánh giá chung

Tài liệu bám chặt vào bằng chứng: gần như mọi con số và mọi khẳng định hành vi đều tái dựng được
từ repo và từ file minh chứng; số đo độ trễ khớp đến từng chữ số. Hai lỗi cần xử lý trước khi chốt:
một dòng ngân sách CI bị tăng mà không ghi lý do, và một con trỏ độ trễ dẫn tới tài liệu không chứa
số mà nó hứa. Phần còn lại là sửa chính xác hóa và đường dẫn.

## Critical

Không có.

## High

### H1 — Ngân sách Wokwi tăng 5 phút không ghi lý do
`docs/decisions/connectivity-spike.md:56`, được nhắc lại như sự thật ở `docs/weekly/week-09.md:49`.

`WOKWI_MINUTES_LEFT` đổi `12 → 17` trong commit tài liệu `77a67d0`. `scripts/e2e.sh` chỉ biết **trừ**:

```
minutes = math.ceil(int(seconds) / 60)
re.sub(r'^WOKWI_MINUTES_LEFT=(\d+)$', ... max(0, int(m.group(1)) - minutes) ...)
```

Một lần chạy ~101 s (dòng `w09` ở `connectivity-spike.md:87`) lẽ ra để lại **10**. Journal cùng nhánh
ghi `WOKWI_MINUTES_LEFT=12 on the current account`, và dòng nhật ký mới vẫn ghi tài khoản `hiện tại`,
nên không có bằng chứng đổi tài khoản (tài khoản mới sẽ là ~50 chứ không phải 17). Dòng này là cổng
chặn cứng ở `scripts/e2e.sh:117-119` (`need = runs * 3`): khai khống ngân sách khiến một lần chạy
tuần 10 được cho phép rồi chết giữa chừng, mất luôn tag.

**Fix:** hoặc (a) thêm dòng nhật ký ghi việc đổi tài khoản và đặt số theo dashboard Wokwi,
hoặc (b) khôi phục giá trị runner tính ra `WOKWI_MINUTES_LEFT=10` và sửa `week-09.md:49`.

### H2 — Con trỏ độ trễ dẫn tới tài liệu không có số
`docs/test-report.md:26`, `docs/report/bao-cao-ky-thuat.md:76`.

`test-report.md:26` viết "xem `docs/e2e-results.md` (không chép lại số ở đây để tránh lệch)" rồi chép
luôn số w09 trong cùng câu. Trong khi đó `docs/e2e-results.md` không được phase này đụng tới: vẫn
tiêu đề "Kết quả end-to-end (tuần 8)", bảng chỉ có dòng `w08`. `bao-cao-ky-thuat.md:76` trích
"p50 256–281 ms" và trỏ vào cùng file — số `281` không tồn tại ở đó. Phase spec yêu cầu rõ
"links to `docs/e2e-results.md` for latency (numbers are not duplicated)".

Dữ liệu thì đúng, reviewer tái dựng chính xác:

```
$ node tests/e2e/assert-e2e-log.mjs evidence/w09-run1-mqtt.jsonl evidence/w09-run1-serial.log
LATENCY_A|n=6|p50=281|max=423
LATENCY_B|n=6|p50=235|max=239
RECONNECTS|n=0
E2E_ASSERT_OK
```

**Fix:** thêm dòng `w09 lần 1` vào `docs/e2e-results.md` (số như trên, minh chứng
`evidence/w09-run1-mqtt.jsonl`, `evidence/w09-run1-serial.log`, Wokwi ~101 s), đổi tiêu đề khỏi
"tuần 8"; rồi rút `test-report.md:26` còn đúng phần con trỏ.

## Medium

- **M1 — Năm đường dẫn scenario không tồn tại** (`docs/test-report.md:21-24`). Các dòng ghi
  `tests/w05-middleware.test.yaml`, `tests/w06-remote.test.yaml`, `tests/w07-tag-timeout.test.yaml`,
  `tests/w07-tag-cancel.test.yaml`, `tests/w07-no-response.test.yaml`; vị trí thật là `firmware/tests/…`
  (`tests/` chỉ chứa test Node). Link checker của Task 8.4 không bắt được vì đây là text trong backtick,
  không phải markdown link. `docs/test-cases.md:7` đã dùng đúng dạng `firmware/tests/<scenario>`.
  **Fix:** thêm tiền tố `firmware/` cho cả năm.
- **M2 — "Chỉ `cart` là retained" sai ở mức hệ thống** (`docs/architecture.md:135`). Mâu thuẫn với
  `docs/mqtt-topics.md` (`status` retained = có) và với minh chứng: ba dòng đầu của
  `evidence/w09-run1-mqtt.jsonl` đều `retain:true` cho `sys/middleware/status`, `checkout01/status`
  và `checkout01/cart`.
- **M3 — Danh sách retained trong báo cáo kỹ thuật thiếu topic sys** (`docs/report/bao-cao-ky-thuat.md:41`).
  `smartcheckout/sys/middleware/status` (node `out_sys`, tên "sys status (retained)") cũng retained.
- **M4 — Thiếu nhãn R1/R2/R3 ngay tại bảng định nghĩa rule** (`docs/node-red-flow.md:88-96`).
  `architecture.md`, `bao-cao-ky-thuat.md`, `test-cases.md` và comment mới trong `checkout-core.cjs`
  đều nói "R1–R6", nhưng bảng gốc chỉ đánh nhãn R4/R5/R6 và có **7** dòng (dòng thừa là "Thêm sản phẩm"),
  nên người đọc không map được "6 rule" vào bảng.

## Low

- **L1** — Comment đặt nhầm chỗ còn sót (`middleware/node-red/data/lib/checkout-core.cjs:165`):
  `// R4: IR saw an item but no tag was read in time.` nằm ngay trên `isValidDeviceId()`, vốn không
  liên quan R4; comment R4 đúng ở dòng 170 trên `tagReadRecently()`. Có từ trước, nhưng phase này là
  đợt rà soát chú thích.
- **L2** — Dòng quyết định E1/E2 trỏ nguồn chỉ có E1 (`docs/architecture.md:141`). E2 nằm ở
  `docs/node-red-flow.md` và `rejectOffline()` trong `firmware/src/main.cpp`.
- **L3** — Ba dây nằm trong phần văn xuôi, không có trong bảng chân (`docs/wiring.md:9-28`).
  Đủ cả 25 kết nối của `firmware/diagram.json`, nhưng `ledGreen:C→resGreen:1`, `ledRed:C→resRed:1`
  và chuỗi GND `confirmButton:2.l → resGreen:2 → resRed:2 → buzzer1:2 → esp32:GND.1` chỉ xuất hiện
  dưới dạng ghi chú.
- **L4** — `evidence/w09-lcd-checkout.png` giống hệt bản w08 từng byte (md5 `fbbdee42…`, 5181 B).
  Không phải vấn đề nguồn gốc: `scripts/e2e.sh:165-166` chuyển đúng ảnh do runner chụp và mtime (13:10)
  khớp lần chạy w09 — LCD mô phỏng render tất định với cùng nội dung. Chỉ mang tính thông tin.
- **L5** — Chú thích thư mục trong README nói thiếu về `docs/` (`README.md:33`).
- **L6** — Ghi chú alert code bỏ sót một log event (`docs/mqtt-topics.md:66`): R5 trong flows.json còn
  phát `DEVICE_REBOOTED` bên cạnh `DEVICE_ONLINE`.

## Đối chiếu tiêu chí nghiệm thu

| Tiêu chí | Kết quả |
|---|---|
| 1. Inventory tồn tại, có nội dung thật, ≤ 800 dòng | Đạt — file lớn nhất 173 dòng |
| 2. 11 dòng TC; minh chứng tồn tại và đúng nội dung | Đạt — `grep -c '^\| TC'` = 11; `DUPLICATE_SCAN`/`UNKNOWN_UID`/`EMPTY_CART`/`TAG_TIMEOUT`/`DEVICE_OFFLINE` đều có trong `w09-run1-mqtt.jsonl`; checkout `total:30000`, `itemCount:3`, 3 SKU khác nhau; `status {"online":false}` live ở cuối; `NO_RESPONSE\|after=rfid\|` trong `w07-no-response.log`; `RX\|command\|cmd=beep\|` và `RX\|display\|type=CART_CLEARED\|` trong `w08-dashboard-serial.log` |
| 3. 26 / 15 / 7 / 9 = 57 | Đạt — chạy `test:unit` (`# tests 26 # fail 0`) và `test:e2e-assert` (`# tests 9 # fail 0`); middleware (15) và dashboard (7) đếm tĩnh từ lời gọi `test(`, không chạy vì ràng buộc tài nguyên có tính phí |
| 4. Wiring so với `diagram.json` | Đạt, kèm L3 — đủ 25 kết nối |
| 5. R1–R6 + E1/E2 đúng như hiện thực | Đạt, kèm M4/L2 — R4 rule 5 s / timer 10 s khớp node `trigger`; R6 `max(10, CART_IDLE_TIMEOUT_S‖300)`; R5 khớp bảng 9 trường hợp của `deviceStatusEvent`; E1 = `RESPONSE_TIMEOUT_MS 6000`; E2 = `rejectOffline()`. Luồng dữ liệu ở §1/§3 của architecture cũng đúng: tab Dashboard thật sự có `mqtt in smartcheckout/#`, nút Thanh toán/Xóa giỏ `link out` vào đúng node `checkout-request`/`clear-request`, còn Ping/Thử còi dùng `mqtt out command` |
| 6. Hợp đồng MQTT | Đạt, kèm M2/M3/L6 — `REQUEST_ACTIONS = ['clear','checkout']`; display type có cả `READY`/`INFO`, `holdMs > 10000` bị từ chối trong `mqtt_link.cpp receive()`; `fw:"w07"` khớp `config.h` và minh chứng; cờ retained khớp capture |
| 7. Chỉ có comment | Đạt — diff `firmware/src` + `lib` không có dòng `-` nào và không có dòng `+` nào ngoài comment `//`; 32 insertions / 0 deletions; không dòng nào kết thúc bằng `\` nên không có rủi ro nối macro |
| 8. Mermaid hợp lệ | Đạt (mức cấu trúc) — 8 block, header hợp lệ, `subgraph`/`end` cân, `[]`/`()` cân, số dấu nháy chẵn. Không có renderer offline nên không render thật |
| 9. Không lộ bí mật | Đạt — `./scripts/secret-scan.sh` → `SECRET_SCAN_OK`; diff không khớp mẫu host HiveMQ, tên user theo vai trò hay literal bí mật |
| 10. Link tương đối | Đạt — 0 link hỏng trên mọi `*.md` được track. Lưu ý checker không xét đường dẫn trong backtick, nên M1 lọt lưới |

Commit theo đúng conventional commit, body tiếng Việt, không có dòng attribution AI, đúng thứ tự
Task 8.6 cộng thêm một commit journal (`4f8cc1c`) nằm ngoài inventory của phase nhưng vô hại.

## Câu hỏi reviewer để lại

1. `WOKWI_MINUTES_LEFT=17` — đổi tài khoản, sửa tay theo dashboard Wokwi, hay nhầm khi soạn thảo?
2. `docs/e2e-results.md` có nhận dòng w09 không (file này không nằm trong inventory của phase,
   nhưng hai tài liệu mới đều trỏ vào nó để lấy số độ trễ w09)?

## Xử lý (do session chính thực hiện sau review)

| Finding | Xử lý |
|---|---|
| H1 | **Không hạ về 10.** Con số 19 là do nhóm đối chiếu dashboard Wokwi và báo lại; runner trừ 2 phút cho lần chạy w09 → 17. Đã thêm dòng nhật ký ghi lại việc đối chiếu này (đáp án cho câu hỏi 1: sửa tay theo dashboard, không đổi tài khoản) |
| H2 | Đã thêm dòng `w09 lần 1` vào `docs/e2e-results.md`, đổi tiêu đề bỏ "(tuần 8)", và rút `test-report.md` còn đúng con trỏ (đáp án cho câu hỏi 2: có) |
| M1 | Đã thêm tiền tố `firmware/` cho cả năm đường dẫn |
| M2 | Đã sửa thành "Trong các tin Node-RED gửi xuống chỉ `cart` retained; thiết bị giữ `status` retained, Node-RED giữ `sys/middleware/status` retained" |
| M3 | Đã sửa thành "Retained gồm `cart`, `status` của thiết bị và `sys/middleware/status`" |
| M4 | Đã đánh nhãn `R1 – Unknown RFID`, `R2 – Chống quét trùng`, `R3 – Checkout validation`; dòng "Thêm sản phẩm" ghi rõ là luồng thường, không phải rule |
| L1 | Đã xóa dòng comment đặt nhầm; diff so với `week-08` giờ là 32 thêm / 1 xóa, `week-09.md` đã ghi lại đúng |
| L2 | Đã bổ sung nguồn cho E2 |
| L3 | Đã thêm dòng "Đường GND chung" nêu rõ chuỗi net |
| L4 | Không cần xử lý; đã ghi chú trong `docs/e2e-results.md` rằng hai ảnh LCD giống nhau vì render tất định |
| L5 | Đã mở rộng chú thích thư mục `docs/` trong README |
| L6 | Đã bổ sung `DEVICE_REBOOTED` vào ghi chú log |
