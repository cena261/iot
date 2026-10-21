## Vận hành bulk hiện tại

1. Giữ `.env` trên máy theo hướng dẫn credential phía dưới, không source `.env` trực tiếp.
2. Compile: `bash -lc '. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev'`.
3. Chỉ một Node-RED: `./scripts/middleware.sh up`. Dùng Basic Auth tại `/dashboard/checkout` và `/dashboard/operations`.
4. Người dùng tự mở Wokwi với `firmware/diagram.json`/`firmware/wokwi.toml`; phiên triển khai này dừng trước Wokwi CLI.
5. Chờ BULK sync, gạt DIP nấc 1–5 sang ON, Place Basket, kiểm tra tổng kỳ vọng 1.995.000đ rồi Confirm. Nấc 6 là thẻ lạ cố ý. Sau khi thanh toán, gạt các nấc về OFF để mô phỏng lấy hàng ra.
6. Operations đổi LEGACY hoặc hard reset: giỏ bị xóa, epoch tăng và cần live acknowledgement mới. Reconnect yêu cầu Place Basket mới.
7. Không chạy runner lịch sử phía dưới để thao tác bulk. Không có adapter test mới, browser-test dependency hoặc script `.sh` mới.

CHECKOUT_SUCCESS_HOLD_MS default5000, clamp2000–10000; CART_IDLE_TIMEOUT_S default300 cho LEGACY. BULK READY timeout120s. DEVICE_ID là allocation allowlist mặc định duy nhất. Không đưa token/hostname/password vào output chia sẻ.

---

> **Bulk redesign · 2026-10-11:** tài liệu dưới đây có phần mô tả sản phẩm tuần/main trước redesign. Runtime hiện tại dùng `redesign/uniqlo-dayo`, sáu selector + Place Basket, Node-RED canonical deviceStates, và hai trang `/dashboard/checkout`, `/dashboard/operations`. MFRC522 chỉ dùng LEGACY. Xem [hợp đồng bulk](decisions/uniqlo-wokwi-bulk-checkout.md) và README để vận hành hiện tại. Lần triển khai này chỉ compile/cú pháp; mọi kết quả test/latency/evidence cũ không chứng nhận bulk mới. B01–B15, TC01–TC11, Wokwi live, Office/PDF, giờ thành viên và video đều còn chờ người dùng. Không chạy runner lịch sử để mutate bulk vì broker `/request` đã bị loại bỏ.

# Hướng dẫn cài đặt – Smart Checkout

Làm lần lượt từng mục. Mỗi mục kết thúc bằng dòng **Kiểm tra thành công**: nếu chưa đạt thì chưa sang mục sau. Các tuần sau sẽ bổ sung thêm mục (Node-RED, dashboard…).

> Quy tắc bảo mật chung: không bao giờ dán mật khẩu, token hay nội dung file `.env` vào chat, issue, báo cáo hoặc ảnh chụp màn hình.

## 1. Công cụ nền

1. Cài [Homebrew](https://brew.sh), sau đó `brew install git`.
2. Python 3.9 trở lên: `python3 --version`.
3. [Docker Desktop](https://www.docker.com/products/docker-desktop/) (dùng từ tuần 5 để chạy Node-RED).
4. VS Code với hai extension **PlatformIO IDE** và **Wokwi Simulator**.
5. Clone repo, tạo môi trường Python và cài hook kiểm tra bí mật:

   ```bash
   git clone https://github.com/cena261/iot.git && cd iot
   python3 -m venv .venv
   .venv/bin/python -m pip install platformio==6.2.0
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

5. Xem hạn mức phút CI mỗi tháng trong trang dashboard/billing của Wokwi và ghi lại (nhóm dùng số này để chia ngân sách chạy test trong `docs/decisions/connectivity-spike.md`).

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
2. Điền giá trị: `HIVEMQ_HOST` (host ở mục 3, không có `https://` hay cổng), các cặp `HIVEMQ_*_USER` / `HIVEMQ_*_PASS`. Giá trị chỉ dùng `A-Z a-z 0-9 _ - . @ :`, không dấu cách, không `$`, `"`, `` ` `` hay `\`.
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

Cả học kỳ chỉ **một máy (máy demo)** chạy Node-RED kết nối vào cluster HiveMQ chung. Máy khác chỉ được chạy Node-RED khi máy demo đã tắt Node-RED; nếu hai máy cùng chạy sẽ xử lý trùng sự kiện và tranh client id. Từ tuần 5, `scripts/middleware.sh` sẽ từ chối khởi động khi phát hiện một instance khác đang online.

**Kiểm tra thành công:** cả nhóm thống nhất một máy demo duy nhất và ghi tên máy đó vào báo cáo tuần của tuần demo.

## 7. Node-RED (tuần 5)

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

## 8. Dashboard (tuần 6)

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

## 9. Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| `mosquitto_sub` hoặc ESP32 không kết nối được, mạng trường chặn cổng 8883 | Dùng hotspot điện thoại |
| Wokwi CLI báo lỗi đóng kết nối `1006` | Chạy lại đúng 1 lần; lặp lại thì báo nhóm |
| `MQTT_FAIL|rc=5` (không được phép) | Kiểm tra username/mật khẩu trong `.env` khớp credential trên HiveMQ và credential có quyền Publish and Subscribe |
| `MQTT_FAIL|rc=-2` sau `NTP_OK` | Kiểm tra host, cổng 8883 và chứng chỉ gốc; không được chuyển sang `setInsecure()` |
| Cluster HiveMQ bị xóa | Tạo lại cluster và 3 credential theo mục 3, cập nhật `.env` |
| Hết phút CI Wokwi | Dùng simulator trong VS Code để demo thủ công + test Node, và bằng chứng xanh gần nhất (xem `docs/decisions/connectivity-spike.md`) |
| `ENV_INVALID|key=<KEY>` | Giá trị của khóa đó chứa ký tự không cho phép; sửa theo mục 4 |

**Kiểm tra thành công:** sau khi xử lý, chạy lại lệnh kiểm tra của mục liên quan và thấy đúng dòng OK của mục đó.

## 10. Telegram (chỉ nhánh `main`)

Phần mở rộng ngoài phạm vi workbook: sau mỗi lần thanh toán, Node-RED gửi hóa đơn vào một chat Telegram. Các nhánh `week-*` **không** có phần này.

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

## 11. Neon, xác thực thiết bị và web app phân tích (2026-10-17)

### Neon PostgreSQL + TimescaleDB

1. Tạo project trên Neon, vùng Singapore (`aws-ap-southeast-1`), PostgreSQL 18. Extension `timescaledb` có sẵn (chỉ tính năng Apache-2: không có compression hay continuous aggregates).
2. Lấy connection string **pooled** (có `sslmode=require`) và ghi vào `.env` dưới tên `NEON_DATABASE_URL`. Không `source .env` trực tiếp vì URL có ký tự `&`; mọi script đọc qua `scripts/load-env.sh`.
3. Trước lần migrate đầu tiên trên Neon, tạo branch làm điểm khôi phục, ví dụ `npx neon@latest branches create --name pre-migrate-001 --parent production`.
4. Chạy:
   ```bash
   scripts/db.sh migrate   # áp dụng db/migrations/*.sql, mỗi file một transaction
   scripts/db.sh seed      # products, rfid_tags, devices từ catalog.json / tag-registry.json
   scripts/db.sh verify    # in DB_VERIFY_OK
   ```
   `scripts/db.sh psql -c "<sql>"` mở psql qua Docker (máy không cần cài psql).
5. Node-RED đọc `NEON_DATABASE_URL` từ `docker-compose.yml`. URL rỗng thì tắt ghi database; thanh toán vẫn chạy bình thường.

### Secret xác thực thiết bị

```bash
python3 -c "import secrets;print(secrets.token_hex(32))"
```

Ghi kết quả vào `.env` dưới tên `DEVICE_AUTH_SECRET` (64 ký tự hex thường). Firmware nhận secret lúc build, Node-RED nhận lúc chạy: sau khi đổi secret phải **build lại firmware** và **khởi động lại middleware**. Node-RED từ chối khởi động nếu thiếu secret. Chi tiết: [quyết định xác thực thiết bị](decisions/device-auth.md).

### Web app phân tích

1. Thêm `WEB_SESSION_SECRET` (64 hex, tạo như trên) vào `.env`. Web app dùng chung tài khoản với Node-RED Dashboard (`DASHBOARD_USER` / `DASHBOARD_HASH`) và đọc `NEON_DATABASE_URL`. Không tạo `web/.env*`.
2. Cài và chạy:
   ```bash
   npm --prefix web install
   scripts/web.sh build
   scripts/web.sh start    # http://127.0.0.1:3018
   scripts/web.sh stop     # in WEB_STOPPED
   ```
   Cổng 3018 cố định. Nếu `start` báo `WEB_PORT_BUSY|pid=…` thì chạy `scripts/web.sh stop` trước, không đổi cổng.
3. Kiểm thử: `npm run test:web` (build web app, chạy trên một TimescaleDB tạm; cần cổng 3018 trống). Lệnh này không nằm trong `npm test` vì thời gian build.
