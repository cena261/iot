# Hướng dẫn chạy dự án cho thành viên mới clone repo

File này dành cho thành viên nhóm N18 vừa clone repo và muốn chạy Smart Checkout trên máy mình. Làm lần lượt từ trên xuống; mỗi bước có dòng **Kiểm tra** để biết đã xong chưa. Chi tiết sâu hơn (tạo tài khoản cloud, Telegram…) xem [setup-guide.md](setup-guide.md).

Lệnh trong file viết cho macOS. Trên Windows, chạy trong WSL2 (Ubuntu) và cài Docker Desktop có bật WSL integration.

## 0. Hệ thống gồm những gì

```text
Wokwi (ESP32 mô phỏng) ──MQTT TLS 8883──> HiveMQ Cloud <──> Node-RED (Docker, máy demo) ──> Neon PostgreSQL
                                                                   │
                                          Dashboard :1880   Web phân tích :3018
```

- **HiveMQ Cloud** và **Neon** là tài khoản dùng chung của nhóm; bạn **không** cần tạo mới.
- **Node-RED** chạy trong Docker trên máy của bạn.
- **Firmware** được build trên máy rồi chạy trong Wokwi (extension VS Code).

## 1. Cài công cụ

| Công cụ | Ghi chú |
|---|---|
| Git | `brew install git` |
| Node.js 22 trở lên | `node -v`; máy nhóm trưởng dùng v24 |
| Python 3.9 trở lên | `python3 --version`, dùng để cài PlatformIO |
| Docker Desktop | Mở sẵn trước khi chạy Node-RED |
| Mosquitto clients | `brew install mosquitto` (script khởi động Node-RED cần `mosquitto_sub`) |
| VS Code | Cài extension **PlatformIO IDE** và **Wokwi Simulator** |

**Kiểm tra:** `node -v`, `python3 --version`, `docker info`, `mosquitto_sub --help` đều chạy được.

## 2. Clone repo và đúng nhánh

```bash
git clone https://github.com/cena261/iot.git && cd iot
git checkout redesign/uniqlo-dayo
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install platformio==6.2.0
./scripts/install-hooks.sh
```

Nhánh đang chạy là `redesign/uniqlo-dayo`. Nhánh `main` và `week-*` chỉ để giữ lịch sử.

**Kiểm tra:** `.venv/bin/pio --version` in `6.2.0`, `install-hooks.sh` in `HOOKS_INSTALLED`.

## 3. Lấy file `.env`

Repo **không** chứa mật khẩu. Nhắn riêng nhóm trưởng để nhận file `.env` (qua tin nhắn riêng hoặc ổ chia sẻ riêng, không gửi vào nhóm chat chung, không commit). Đặt file vào thư mục gốc của repo.

Sau đó sửa **một dòng** cho đúng máy của bạn:

```text
NODE_RED_INSTANCE=<tên-máy-của-bạn>     # ví dụ tu-macbook
```

Lưu ý khi làm việc với `.env`:

- Không chạy `source .env`. URL Neon có ký tự `&`, nên mọi script đọc file qua `scripts/load-env.sh`.
- Mở bằng VS Code, không dùng TextEdit; các giá trị `*_HASH` phải nằm trong dấu nháy đơn.
- Không dán nội dung `.env`, mật khẩu hay token vào chat, issue, báo cáo, ảnh chụp màn hình.

**Kiểm tra:** `./scripts/secret-scan.sh` in `SECRET_SCAN_OK` và `./scripts/mqtt-smoke.sh` in `MQTT_SMOKE_OK`.

## 4. Chạy Node-RED

> **Chỉ một máy được chạy Node-RED tại một thời điểm.** Cả nhóm dùng chung một cluster HiveMQ. Hai Node-RED cùng chạy sẽ xử lý trùng đơn. Script tự từ chối khởi động nếu máy khác đang online.

```bash
./scripts/middleware.sh up       # lần đầu sẽ build image, mất vài phút
./scripts/middleware.sh status   # container n18-node-red đang chạy
./scripts/middleware.sh logs     # xem log
./scripts/middleware.sh down     # tắt khi xong việc
```

Nếu thấy `MIDDLEWARE_REFUSED|online_instance=<tên>|` thì máy `<tên>` đang chạy Node-RED. Nhắn người đó chạy `./scripts/middleware.sh down` rồi thử lại.

Sau khi chạy, mở các trang sau:

- Editor Node-RED: <http://127.0.0.1:1880> (tài khoản `NODE_RED_ADMIN_*` trong `.env`).
- Trang khách hàng: <http://127.0.0.1:1880/dashboard/checkout>.
- Trang vận hành: <http://127.0.0.1:1880/dashboard/operations> (tài khoản `DASHBOARD_USER` / `DASHBOARD_PASS`).

**Kiểm tra:** log có dòng `Connected to broker`, dashboard đăng nhập được.

## 5. Build firmware và chạy Wokwi

```bash
bash -lc '. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev'
```

Lệnh này nạp host, tài khoản MQTT và `DEVICE_AUTH_SECRET` từ `.env` vào firmware. Mỗi lần đổi `.env`, bạn phải build lại.

1. Trong VS Code, mở thư mục `firmware/`. File `wokwi.toml` trỏ tới `.pio/build/esp32dev/firmware.bin`.
2. Mở `diagram.json`, nhấn **Start Simulation**. Lần đầu extension sẽ hỏi license Wokwi; đăng nhập tài khoản Wokwi miễn phí của bạn.
3. Chờ Serial in `AUTH_OK` và LCD hiện `PLACE BASKET`.

**Kiểm tra:** Serial monitor có `AUTH_OK`, trang vận hành báo thiết bị **Online**.

## 6. Thử một đơn hàng

1. Gạt DIP switch nấc 1–5 sang ON (bỏ 5 món vào giỏ).
2. Nhấn **Place Basket / IR**. LCD hiện `TOTAL 1995000 / PRESS CONFIRM`.
3. Nhấn **Confirm**. LCD báo thanh toán thành công, đèn xanh, còi kêu.
4. Gạt các nấc về OFF (lấy hàng ra).

Nấc 6 là thẻ lạ cố ý: bật nấc này thì cả giỏ bị từ chối. Kịch bản demo đầy đủ: [demo-uniqlo.md](demo-uniqlo.md).

## 7. Web phân tích (tuỳ chọn)

```bash
npm --prefix web install
scripts/web.sh build
scripts/web.sh start   # http://127.0.0.1:3018, đăng nhập bằng tài khoản Dashboard
scripts/web.sh stop
```

Cổng 3018 là cố định. Nếu thấy `WEB_PORT_BUSY` thì chạy `scripts/web.sh stop` trước, không đổi cổng.

## 8. Chạy test (tuỳ chọn)

```bash
npx playwright install chromium
npm run test:unit
npm test        # bộ đầy đủ, cần Docker; build firmware ít nhất một lần trước đó
```

Test hệ thống tạo broker và dữ liệu tạm riêng, không đụng vào HiveMQ, Neon hay Telegram thật.

## 9. Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `ENV_INVALID|key=<KEY>` | Giá trị của khoá đó có ký tự không cho phép (`"`, `` ` ``, `\`, dấu cách). Hỏi lại nhóm trưởng file `.env` gốc. |
| `NODE_RED_INSTANCE missing in .env` | Chưa điền tên máy ở bước 3. |
| `MIDDLEWARE_REFUSED|reason=cannot-check-broker|` | Chưa cài `mosquitto`, hoặc mạng chặn cổng 8883: chuyển sang hotspot điện thoại. |
| Wokwi kẹt `NTP_WAIT` hoặc `DNS Failed` | Mạng của extension Wokwi trong VS Code lỗi: chạy *Developer: Reload Window*, hoặc khởi động lại VS Code, xem Output → Wokwi, tắt VPN/firewall rồi thử lại. |
| `MQTT_FAIL|rc=5` | Sai tài khoản MQTT: lấy lại `.env` và build lại firmware. |
| Serial in `AUTH_FAIL` | `DEVICE_AUTH_SECRET` của firmware khác của Node-RED: build lại firmware và restart Node-RED (`down` rồi `up`). |
| LCD báo `PLACE BASKET / FIRST` khi bấm Confirm | Chưa nhấn Place Basket, hoặc phiên giỏ đã hết hạn (120 s). Nhấn Place Basket lại. |
| Đơn không hiện trên web | Kiểm tra đã bấm Confirm chưa; trang `/orders` chỉ có đơn đã thanh toán. |

## 10. Khi làm xong

1. `./scripts/middleware.sh down`, để máy khác có thể chạy Node-RED.
2. `scripts/web.sh stop` nếu đã bật web.
3. Không commit `.env`, thư mục `.pio/` hay log; hook `pre-commit` sẽ chặn nếu phát hiện bí mật.
