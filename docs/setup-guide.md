# Hướng dẫn cài đặt – Smart Checkout

Làm lần lượt từng mục. Mỗi mục kết thúc bằng dòng **Kiểm tra thành công**: nếu chưa đạt thì chưa sang mục sau. Mục 9 (Neon) và mục 10 (Telegram) là tùy chọn: bỏ qua thì hệ thống chạy bằng `products.json` và không gửi hóa đơn.

> Quy tắc bảo mật chung: không bao giờ dán mật khẩu, token hay nội dung file `.env` vào chat, issue, báo cáo hoặc ảnh chụp màn hình.

## 1. Công cụ nền

1. Cài [Homebrew](https://brew.sh), sau đó `brew install git`.
2. Python 3.9 trở lên: `python3 --version`.
3. Node.js 22 trở lên: `node --version` (chạy test và `npm run db:setup`).
4. [Docker Desktop](https://www.docker.com/products/docker-desktop/) để chạy Node-RED.
5. VS Code với hai extension **PlatformIO IDE** và **Wokwi Simulator**.
6. Clone repo, tạo môi trường Python, cài package Node và cài hook kiểm tra bí mật:

   ```bash
   git clone https://github.com/cena261/iot.git && cd iot
   python3 -m venv .venv
   .venv/bin/python -m pip install platformio==6.2.0
   npm install
   ./scripts/install-hooks.sh
   ```

**Kiểm tra thành công:** `./scripts/install-hooks.sh` in `HOOKS_INSTALLED` và `.venv/bin/pio --version` in `6.2.0`.

## 2. Wokwi

1. Tạo tài khoản tại <https://wokwi.com>.
2. Tạo CI token tại <https://wokwi.com/dashboard/ci>.
3. Cài Wokwi CLI đúng phiên bản `0.27.1` (`curl -L https://wokwi.com/ci/install.sh | sh`, sau đó kiểm tra `wokwi-cli --version`). Nếu CLI không nằm ở `/Users/cena/bin/wokwi-cli`, đặt `export WOKWI_CLI_BIN=/đường/dẫn/wokwi-cli`.
4. Lưu token vào Keychain (lệnh sẽ tự hỏi token, không gõ token vào dòng lệnh):

   ```bash
   security add-generic-password -a "$(id -un)" -s WOKWI_CLI_TOKEN -w
   ```

5. Xem hạn mức phút CI mỗi tháng trong trang dashboard/billing của Wokwi. Tài khoản miễn phí có khoảng 50 phút mỗi tháng; một lần `./scripts/e2e.sh` mất khoảng 80 giây, nên chạy E2E có chủ đích.

**Kiểm tra thành công:** `./scripts/wokwi.sh --short-version` in `0.27.1` và `security find-generic-password -a "$(id -un)" -s WOKWI_CLI_TOKEN >/dev/null && echo TOKEN_OK` in `TOKEN_OK` (lệnh này không in token). Chạy thử scenario thật sau khi xong mục 7.

## 3. HiveMQ Cloud

1. Vào <https://www.hivemq.com> → **Start Free** → đăng ký và xác nhận email.
2. Bấm **Create Serverless Cluster** (gói miễn phí).
3. Mở cluster → tab **Overview**: ghi lại **host** (dạng `xxxxxxxx.s1.eu.hivemq.cloud`) và cổng TLS **8883**.
4. Tab **Access Management** → **Add Credentials**, tạo đúng 3 credential, mỗi cái có quyền **Publish and Subscribe**. Gói miễn phí không có ô topic filter, nên credential nào cũng dùng được mọi topic; cột cuối chỉ ghi topic mà vai trò đó *được phép dùng theo quy ước của nhóm*:

   | Username | Dùng cho | Topic dùng theo quy ước |
   |---|---|---|
   | `n18-checkout01` | firmware ESP32 | `smartcheckout/checkout01/#` |
   | `n18-nodered` | Node-RED | `smartcheckout/#` |
   | `n18-tester` | script, test, lệnh mosquitto | `smartcheckout/#` |

5. Tạo mỗi mật khẩu bằng lệnh sau (28 ký tự, chỉ gồm `A-Z a-z 0-9 _ -`), dán vào HiveMQ và vào `.env` ngay (HiveMQ chỉ hiện một lần):

   ```bash
   openssl rand -base64 48 | tr -dc 'A-Za-z0-9_-' | head -c 28; echo
   ```

6. Thử nhanh ở tab **Web Client**: đăng nhập bằng `n18-tester`, subscribe `smartcheckout/#`, publish một tin vào `smartcheckout/test`, thấy tin quay về.
7. Đọc và ghi lại chính sách của HiveMQ về việc xóa/tạm dừng cluster khi không hoạt động (trang Overview/Billing hoặc tài liệu).
8. Giới hạn bảo mật đã chấp nhận: mật khẩu của `n18-checkout01` được biên dịch vào firmware và chạy trên cloud Wokwi, và vì không có phân quyền theo topic nên ai lấy được nó có thể gửi lệnh giả vào cluster (làm rối demo; hệ thống không có tiền thật hay dữ liệu cá nhân). Biện pháp: cluster chỉ dùng cho đề tài, 3 credential riêng để đổi độc lập, Node-RED kiểm tra payload, và **đổi (rotate) mật khẩu `n18-checkout01` sau khi chấm điểm**.

**Kiểm tra thành công:** Web Client nhận lại được tin vừa publish trên `smartcheckout/test`.

## 4. File `.env`

1. `cp .env.example .env`
2. Điền giá trị: `HIVEMQ_HOST` (host ở mục 3, không có `https://` hay cổng), các cặp `HIVEMQ_*_USER` / `HIVEMQ_*_PASS`. Giá trị chỉ dùng `A-Z a-z 0-9 _ - . @ :`, không dấu cách, không `$`, `"`, `` ` `` hay `\`. Ngoại lệ duy nhất là `NEON_DATABASE_URL` (mục 9): một URL đầy đủ, vẫn không được có dấu cách, `$`, dấu nháy hay `\`.
3. `.env` đã nằm trong `.gitignore`. Không commit, không gửi qua chat.
4. Chạy kiểm tra bí mật:

   ```bash
   ./scripts/secret-scan.sh
   ```

**Kiểm tra thành công:** `./scripts/secret-scan.sh` in `SECRET_SCAN_OK` và `git check-ignore -q .env && echo IGNORED` in `IGNORED`.

## 5. Mosquitto clients

1. `brew install mosquitto` (chỉ dùng các lệnh `mosquitto_pub` / `mosquitto_sub`, không chạy broker local).
2. Chạy smoke test: một lệnh subscribe và một lệnh publish qua HiveMQ Cloud bằng TLS với chứng chỉ gốc `certs/isrgrootx1.pem`:

   ```bash
   ./scripts/mqtt-smoke.sh
   ```

**Kiểm tra thành công:** `./scripts/mqtt-smoke.sh` in `MQTT_SMOKE_OK`.

## 6. Chỉ một máy chạy middleware

Chỉ **một máy (máy demo)** chạy Node-RED kết nối vào cluster HiveMQ chung. Máy khác chỉ được chạy Node-RED khi máy demo đã tắt Node-RED; nếu hai máy cùng chạy sẽ xử lý trùng sự kiện và tranh client id. `scripts/middleware.sh` từ chối khởi động khi phát hiện một instance khác đang online.

**Kiểm tra thành công:** cả nhóm thống nhất một máy demo duy nhất; tên ngắn của máy đó là giá trị `NODE_RED_INSTANCE` ở mục 7.

## 7. Node-RED

Node-RED chạy trong Docker, chỉ trên máy demo (xem mục 6). Editor bắt buộc đăng nhập.

1. Mở Docker Desktop.
2. Chọn mật khẩu admin: ít nhất 8 ký tự, chỉ dùng `A-Z a-z 0-9 _ -`.
3. Tạo bcrypt hash. Lệnh sẽ hỏi mật khẩu, gõ vào rồi nhấn Enter:

   ```bash
   docker run --rm -it --entrypoint npx nodered/node-red:4.1.15-22 node-red admin hash-pw
   ```

4. Điền vào `.env`. Hash bắt đầu bằng `$2y$` hoặc `$2b$` và **phải nằm trong dấu nháy đơn**:

   ```text
   NODE_RED_INSTANCE=demo-mac
   NODE_RED_ADMIN_USER=admin
   NODE_RED_ADMIN_PASS=<mật khẩu vừa chọn>
   NODE_RED_ADMIN_HASH='<hash vừa tạo>'
   ```

5. Khởi động Node-RED: `./scripts/middleware.sh up`. Mở <http://127.0.0.1:1880> và đăng nhập bằng `admin` cùng mật khẩu ở bước 2.

**Kiểm tra thành công:** `./scripts/middleware.sh status` báo container đang chạy, và `./scripts/middleware.sh logs` có dòng `Connected to broker`.

## 8. Dashboard

Dashboard ở <http://127.0.0.1:1880/dashboard> có tài khoản đăng nhập **riêng**, khác tài khoản admin của editor Node-RED.

1. Chọn tên đăng nhập (ví dụ `staff`) và mật khẩu: ít nhất 8 ký tự, chỉ dùng `A-Z a-z 0-9 _ -`:

   ```bash
   openssl rand -base64 24 | tr -dc 'A-Za-z0-9_-' | head -c 16; echo
   ```

2. Tạo bcrypt hash cho mật khẩu (lệnh hỏi mật khẩu, gõ vào rồi Enter):

   ```bash
   docker run --rm -it --entrypoint npx nodered/node-red:4.1.15-22 node-red admin hash-pw
   ```

3. Điền vào `.env` (mở bằng VS Code, không dùng TextEdit). Hash **phải nằm trong dấu nháy đơn**:

   ```text
   DASHBOARD_USER=staff
   DASHBOARD_PASS=<mật khẩu vừa chọn>
   DASHBOARD_HASH='<hash vừa tạo>'
   ```

4. Khởi động lại Node-RED: `./scripts/middleware.sh down && ./scripts/middleware.sh up`, rồi mở dashboard và đăng nhập bằng tài khoản trên.

**Kiểm tra thành công:** mở <http://127.0.0.1:1880/dashboard> thì trình duyệt hỏi mật khẩu, và `npm run test:dashboard` in `# fail 0`.

## 9. Neon PostgreSQL (tùy chọn)

Neon lưu Product DB, đơn hàng và log sự kiện của thiết bị demo trong schema `checkout` (`db/schema.sql`). Lý do và cách Node-RED dùng Neon: [`node-red-flow.md`](node-red-flow.md) mục Product DB và mục Neon PostgreSQL. Bỏ trống `NEON_DATABASE_URL` là hợp lệ: Node-RED dùng `products.json` và context cục bộ.

1. Tạo tài khoản tại <https://neon.tech>, tạo một project (gói miễn phí).
2. Mở **Connection details** của project, chép connection string PostgreSQL (dạng `postgresql://…?sslmode=require`).
3. Điền dòng `NEON_DATABASE_URL` trong `.env` (đã có sẵn trong `.env.example`), dán connection string ngay sau dấu `=`, không cần dấu nháy:

   ```text
   NEON_DATABASE_URL=<connection string của Neon>
   ```

4. Tạo bảng và nạp các thẻ từ `products.json`:

   ```bash
   npm run db:setup
   ```

   Lần đầu lệnh in `DB_SETUP_OK|seeded=<số thẻ>|`; chạy lại in `seeded=0` vì thẻ đã có không bị ghi đè. Nếu một thẻ trong Neon khác loại với `products.json` (ví dụ đổi sản phẩm thành voucher), lệnh in thêm `DB_SETUP_KIND_MISMATCH|uid=…|` để sửa tay. Lỗi chỉ in mã lỗi (`DB_SETUP_FAILED|reason=…|`), không in URL.
5. Nạp lại middleware: `./scripts/middleware.sh down && ./scripts/middleware.sh up`.

**Kiểm tra thành công:** `npm run test:db` in `# fail 0`, và `middleware/node-red/data/logs/events.jsonl` có dòng `"event":"PRODUCTS_LOADED"` với `"source":"neon"`.

**Sửa giá hoặc tắt một thẻ.** Dùng SQL Editor của Neon, ví dụ `UPDATE checkout.products SET price_vnd = 11000, updated_at = now() WHERE sku = 'SP001';` hoặc `SET active = false` để tắt một thẻ, rồi nạp lại middleware như bước 5. Xem đơn mới nhất: `SELECT order_id, total_vnd, discount_vnd, voucher_code, created_at FROM checkout.orders ORDER BY created_at DESC LIMIT 10;`.

**Bảo mật:** connection string chứa mật khẩu cơ sở dữ liệu. Không commit, không dán vào chat hay ảnh chụp. Nếu lỡ để lộ, đặt lại mật khẩu role trong trang Neon rồi cập nhật `.env`.

## 10. Telegram (tùy chọn)

Sau mỗi lần thanh toán, Node-RED gửi hóa đơn vào một chat Telegram. Cách hoạt động và bảo vệ token: [`node-red-flow.md`](node-red-flow.md) mục Hóa đơn Telegram và lịch sử đơn hàng.

Bỏ trống hai biến `TELEGRAM_*` trong `.env` là hợp lệ — Node-RED sẽ bỏ qua bước gửi, ghi log `RECEIPT_SKIPPED`, và việc thanh toán vẫn chạy bình thường.

**Bước 1 — tạo bot.** Mở Telegram, tìm **@BotFather**, gửi `/newbot`, đặt tên hiển thị và username kết thúc bằng `bot`. BotFather trả về một token dạng `<số>:<chuỗi chữ và số>`. Dán token đó vào `TELEGRAM_BOT_TOKEN` trong `.env`.

**Bước 2 — lấy chat id.** Mở chat với bot vừa tạo và bấm **Start** (hoặc gửi `/start`). Nếu muốn gửi vào nhóm thì thêm bot vào nhóm rồi nhắn một tin bất kỳ. Sau đó chạy:

```bash
. scripts/load-env.sh
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getUpdates" | python3 -m json.tool | grep -A3 '"chat"'
```

Lấy giá trị `"id"` trong khối `"chat"` và dán vào `TELEGRAM_CHAT_ID`. Chat riêng cho số dương; nhóm cho số âm (ví dụ `-1001234567890`).

**Bước 3 — nạp lại middleware.**

```bash
./scripts/middleware.sh down && ./scripts/middleware.sh up
```

**Kiểm tra thành công:** thanh toán một đơn (bấm Confirm trên Wokwi hoặc nút Thanh toán trên dashboard), hóa đơn hiện trong chat Telegram, và `middleware/node-red/data/logs/events.jsonl` có dòng `"event":"RECEIPT_SENT"` cùng `orderId` của đơn đó.

**Bảo mật:** token chỉ nằm trong `.env`, không bao giờ được commit và không bao giờ xuất hiện trong log. Node-RED dựng URL lúc chạy rồi xóa `msg.url` ngay sau khi gọi, nên log không chứa token. Nếu lỡ để lộ token, gửi `/revoke` cho BotFather rồi tạo token mới.

## 11. Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| `mosquitto_sub` hoặc ESP32 không kết nối được, mạng trường chặn cổng 8883 | Dùng hotspot điện thoại |
| Wokwi CLI báo lỗi đóng kết nối `1006` | Chạy lại đúng 1 lần; lặp lại thì báo nhóm |
| Serial lặp `NTP_WAIT\|`, không tới `NTP_OK\|` | Thiết bị chưa lấy được giờ nên chưa thử TLS; nó tự hỏi lại mỗi 10 s. Kéo dài thì kiểm tra mạng của Wokwi Cloud hoặc chạy lại |
| `MQTT_DOWN\|rc=5\|` (không được phép) | Kiểm tra username/mật khẩu trong `.env` khớp credential trên HiveMQ và credential có quyền Publish and Subscribe |
| `MQTT_DOWN\|rc=-2\|` sau `NTP_OK\|` | Kiểm tra host, cổng 8883 và chứng chỉ gốc; không được chuyển sang `setInsecure()` |
| Cluster HiveMQ bị xóa | Tạo lại cluster và 3 credential theo mục 3, cập nhật `.env` |
| Hết phút CI Wokwi | Dùng simulator trong VS Code để demo thủ công, chạy các test Node (`npm test`), và dùng minh chứng E2E gần nhất trong `evidence/` |
| `DB_SETUP_FAILED` hoặc log container có `NEON_RETRY` | Kiểm tra `NEON_DATABASE_URL` và project Neon còn hoạt động; Neon ngủ khi không dùng nên lần gọi đầu có thể chậm. Trong lúc đó Node-RED vẫn chạy bằng `products.json`, đơn và log nằm chờ trong outbox |
| Log container có `NEON_DEADLETTER` | Một bản ghi bị Neon từ chối vĩnh viễn và được chuyển sang `middleware/node-red/data/outbox/neon-outbox.jsonl.dead` để xem lại |
| `ENV_INVALID\|key=<KEY>` | Giá trị của khóa đó chứa ký tự không cho phép; sửa theo mục 4 |

**Kiểm tra thành công:** sau khi xử lý, chạy lại lệnh kiểm tra của mục liên quan và thấy đúng dòng OK của mục đó.
