# Smart Checkout N18 — bàn giao, chạy thử và demo nghiệm thu

Tài liệu dành cho thành viên nhóm, giảng viên và người muốn chạy lại phần thanh toán cùng kiểm tra giỏ hàng. Nhánh chứa thay đổi: `feat/uniqlo-payment-experience`; PR vào `redesign/uniqlo-dayo`: [#1](https://github.com/cena261/iot/pull/1). Sau khi PR được merge, có thể dùng nhánh đích thay cho nhánh feature.

## 1. Những gì đã bổ sung

| Phần | Hành vi hiện tại |
| --- | --- |
| Giao diện khách hàng | Luồng đặt giỏ → xem sản phẩm/tổng tiền → chọn QR hoặc thẻ → xử lý → hóa đơn; có bố cục cho desktop, tablet và điện thoại. |
| Thanh toán mô phỏng | Chọn phương thức hoặc bấm Confirm chưa tạo đơn ngay. Đơn chỉ được tạo khi lượt xử lý mô phỏng thành công và giỏ vẫn hợp lệ. Có kết quả thành công, thất bại, hết thời gian và thử lại. |
| Hóa đơn | Hiển thị mã đơn sau thành công; chọn **Hoàn tất** hoặc chờ khoảng 15 giây để trở lại màn hình đặt giỏ. |
| Kiểm tra giỏ mỗi giây | ESP32 đọc lại các selector và gửi `inventory_check` có chữ ký HMAC mỗi **1000 ms** khi phiên tiền thanh toán đang hoạt động. |
| Khách lấy bớt/thêm hàng | Nếu tập EPC thay đổi, Node-RED tính lại giỏ và hủy lượt thanh toán đã chuẩn bị/đang chờ, yêu cầu khách kiểm tra tổng mới. Giỏ không đổi giữ nguyên lượt thanh toán và revision. |
| Chặn chốt giỏ cũ | Quá **2500 ms** không nhận kiểm tra giỏ hợp lệ thì lượt kiểm tra timer/điều khiển tiếp theo hủy phiên. Một heartbeat Online không thay thế được kiểm tra giỏ. |
| Ràng buộc phiên | Kiểm tra EPC gắn với device, boot, connection, mode epoch, session và sequence riêng; các gói sai chữ ký, replay hoặc sai phiên không làm mới giỏ. Hạn giỏ **120 giây** không được kéo dài bởi việc gửi kiểm tra định kỳ. |
| Trước khi tạo đơn | Phải có một quan sát giỏ hợp lệ nhận từ thời điểm xử lý danh nghĩa hoàn tất trở đi. Thời gian xử lý thành công mô phỏng khoảng 3 giây, có thể lâu hơn khi phải chờ quan sát mới. |
| Nút Confirm và LCD | Confirm mở bước chọn phương thức, hoặc bắt đầu lượt mô phỏng khi phương thức đã sẵn sàng. LCD/LED/còi phản ánh tiến trình và kết quả từ middleware. |
| Preview cục bộ | Chạy Node-RED, broker MQTT và thiết bị giả lập có chữ ký trên máy; có nút đặt giỏ, lấy bớt, khôi phục, lấy hết, thẻ lạ và ngắt/kết nối máy đọc. |
| Web phân tích | Khôi phục module Arc `motion-tokens.ts` bị thiếu do quy tắc ignore `*token*`, bổ sung ngoại lệ đúng file và giấy phép MIT của thư viện; web build lại được. |
| Bản vá web | Cập nhật `next` và `eslint-config-next` từ 16.4.0 lên 16.4.3 trong cùng dòng 16.4 sau khi phát hiện các advisory ảnh hưởng 16.4.0; cập nhật lockfile và kiểm tra lại web. |
| Độ ổn định Wokwi | Giới hạn CPU mô phỏng ESP32 ở **4 MHz** và thêm `delay(10)` giữa các lượt quét. Tránh vòng lặp bận làm mô phỏng chậm, lệch giờ hoặc trễ keepalive. Chu kỳ kiểm tra giỏ vẫn là 1000 ms, heartbeat vẫn khoảng 20 giây. |

**Phạm vi mô phỏng:** QR/thẻ là thao tác thanh toán giả lập, chưa tích hợp ngân hàng/cổng thanh toán. DIP switch mô phỏng kết quả kiểm kê EPC của UHF; MFRC522 không trở thành đầu đọc UHF nhiều thẻ. Máy đã kiểm chứng dùng ESP32 mô phỏng trong Wokwi, chưa nghiệm thu trên mạch/đầu đọc UHF vật lý.

## 2. Chọn cách trình diễn

| Cách chạy | Cần gì? | Chứng minh được gì? |
| --- | --- | --- |
| **A. Preview cục bộ** | Git, Node.js >= 22, trình duyệt; không cần `.env`, Docker hoặc license Wokwi. | Trải nghiệm thanh toán, giỏ thay đổi mỗi giây và các nhánh lỗi; dữ liệu chỉ nằm trong phiên demo cục bộ. |
| **B. Wokwi + dịch vụ thật** | Thêm Docker, Python/PlatformIO, Wokwi đã kích hoạt, file `.env` riêng của nhóm và mạng ra Internet. | ESP32 → MQTT TLS/HiveMQ → Node-RED → Dashboard/Neon; xác thực thiết bị và heartbeat thật qua broker cloud. Thanh toán vẫn mô phỏng. |

Nên dùng A để tập và trình bày đầy đủ các nhánh thanh toán. Dùng B để chứng minh kết nối thiết bị và dịch vụ. Những nút trên thanh **DEMO TRÊN MÁY** chỉ có ở preview; bản B thao tác bằng DIP switch/nút trên Wokwi.

## 3. Chuẩn bị mã nguồn và công cụ

### Windows

1. Cài WSL2 với Ubuntu, khởi động lại Windows sau khi bật Virtual Machine Platform.
2. Mở Docker Desktop, dùng Linux containers. Vào **Settings → Resources → WSL Integration**, bật Ubuntu và **Apply & Restart**.
3. Cài VS Code, extension **Wokwi Simulator**, **PlatformIO IDE** và **WSL**.
4. Các lệnh Bash dưới đây chạy trong Ubuntu. Nên clone vào thư mục Linux, ví dụ `~/iot-demo`, để tránh dùng lẫn `node_modules`, `.venv` và toolchain của Windows/Linux. Mở bằng `code .`, hoặc mở `firmware/` qua VS Code với WSL.

Ubuntu cần Git, Node.js >= 22 (máy đã kiểm chứng dùng Node 24), Python >= 3.9 và các công cụ sau:

```bash
sudo apt update
sudo apt install -y git python3-venv python3-pip build-essential mosquitto-clients lsof ca-certificates unzip
node --version
python3 --version
docker info
mosquitto_sub --help
```

Cài Node.js >= 22 riêng nếu phiên bản có sẵn của Ubuntu thấp hơn yêu cầu. macOS/Linux dùng các công cụ tương đương, chạy cùng các script Bash của repo.

### Clone đúng nhánh

```bash
git clone --branch feat/uniqlo-payment-experience https://github.com/cena261/iot.git iot-demo
cd iot-demo
git config core.autocrlf input
npm ci
```

Repo riêng tư cần được cấp quyền GitHub. Nếu dùng GitHub CLI: `gh auth login`, sau đó `gh auth setup-git`. Không đưa token vào URL clone hoặc tài liệu.

Trên Windows, file `.sh` cần xuống dòng **LF**. Nếu dùng một checkout cũ có CRLF, đổi riêng các script sang LF trong VS Code trước khi chạy Bash. Nếu đã có `.venv`/`node_modules` tạo bằng Windows, dùng checkout Linux riêng thay vì ghi đè các thư mục đó.

## 4. Cách A — demo nhanh, không dùng cấu hình cloud

Chạy từ thư mục gốc repo. Cổng 1881 giúp preview có thể mở cùng middleware thật ở cổng 1880:

```bash
PREVIEW_PORT=1881 npm run preview:checkout
```

PowerShell thuần Windows cũng chạy được preview:

```powershell
$env:PREVIEW_PORT = '1881'
npm.cmd run preview:checkout
```

- Khách hàng: <http://127.0.0.1:1881/dashboard/checkout>.
- Nhân viên: <http://127.0.0.1:1881/dashboard/operations>.
- Chờ dòng `CHECKOUT_PREVIEW_READY`; preview không yêu cầu đăng nhập.
- Không nạp `.env` cho preview. Preview dùng broker, context và dữ liệu tạm riêng, không ghi Neon hay gửi Telegram. Dừng bằng **Ctrl+C**; dữ liệu demo mất khi dừng.
- Nếu không đặt `PREVIEW_PORT`, cổng mặc định là 1880. Chọn một cổng trống trước khi chạy.

## 5. Cách B — Wokwi kết nối HiveMQ/Neon

### 5.1. Nhận và kiểm tra `.env`

Nhận `.env` qua kênh riêng từ leader và đặt tại **gốc repo**. `.env.example` chỉ mô tả các khóa, không chứa thông tin để kết nối dịch vụ chung.

- Điền `NODE_RED_INSTANCE` khác tên máy của các thành viên khác, ví dụ `demo-laptop-01`.
- Giữ `DEVICE_ID` đúng với thiết bị được nhóm cho phép. Firmware và Node-RED phải dùng cùng `DEVICE_AUTH_SECRET`.
- Giữ các giá trị `*_HASH` trong dấu nháy đơn. Các script đọc qua `scripts/load-env.sh`; không chạy `source .env`.
- Các tài khoản: `NODE_RED_ADMIN_*` cho editor; `DASHBOARD_USER`/`DASHBOARD_PASS` cho Dashboard và web phân tích.
- Demo hoàn tất một đơn trên bản B có thể ghi đơn vào Neon. Để demo không gửi hóa đơn Telegram, để trống `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID` trong cấu hình demo trước khi khởi động middleware.
- Không đưa `.env`, license Wokwi, firmware chứa cấu hình bí mật hoặc ảnh màn hình các khóa lên GitHub/màn hình chiếu.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install platformio==6.2.0
bash scripts/install-hooks.sh
bash scripts/secret-scan.sh
bash scripts/mqtt-smoke.sh
```

Kết quả cần có: `HOOKS_INSTALLED`, `SECRET_SCAN_OK`, `MQTT_SMOKE_OK`.

### 5.2. Chạy middleware

```bash
bash scripts/middleware.sh up
bash scripts/middleware.sh status
bash scripts/middleware.sh logs
```

**Chỉ một Node-RED phục vụ cluster chung tại một thời điểm.** Nếu thấy `MIDDLEWARE_REFUSED|online_instance=...|`, máy đó đang phục vụ broker; chờ hoặc trao đổi để họ dừng middleware. Luôn khởi động qua script để giữ bước kiểm tra này.

Kết quả cần có: container `n18-node-red` chạy, log `Connected to broker` và `DB_WRITER_READY` khi Neon được cấu hình hợp lệ.

| Trang | Địa chỉ | Tài khoản |
| --- | --- | --- |
| Editor | <http://127.0.0.1:1880> | `NODE_RED_ADMIN_USER`/`NODE_RED_ADMIN_PASS` |
| Khách hàng | <http://127.0.0.1:1880/dashboard/checkout> | Tài khoản Dashboard |
| Vận hành | <http://127.0.0.1:1880/dashboard/operations> | Tài khoản Dashboard |

Hai trang Dashboard dùng chung Basic Auth, chưa có phân quyền RBAC tách vai trò khách/nhân viên.

### 5.3. Build ESP32 và chạy Wokwi

```bash
bash -lc '. scripts/load-env.sh && .venv/bin/pio run -d firmware -e esp32dev'
```

Phải thấy `[SUCCESS]` và có `firmware/.pio/build/esp32dev/firmware.bin`. Build lại khi đổi thông tin kết nối hoặc secret trong `.env`. Nếu đang dùng một venv Linux có tên khác, thay `.venv/bin/pio` bằng đường dẫn thực tế; không dùng venv Windows từ Bash Linux.

1. Mở **thư mục `firmware/`** trong VS Code, cho phép workspace chạy extension của dự án. Nếu dùng cửa sổ Remote WSL, cài/bật Wokwi và PlatformIO trong WSL khi VS Code yêu cầu.
2. Lần đầu: F1 → **Wokwi: Request a New License**, đăng nhập trên web, **GET YOUR LICENSE → Open Visual Studio Code → Open**.
3. Phải có **License activated** trong VS Code. Nếu web đã báo kích hoạt nhưng VS Code chưa nhận: sao chép key trên trang Wokwi, F1 → **Wokwi: Manually Enter License Key**, dán trực tiếp vào ô đó. Không dán key vào chat/commit.
4. Mở `diagram.json`, F1 → **Wokwi: Start Simulator**.
5. Chờ Serial: `WIFI_OK` → `NTP_OK` → `MQTT_OK` → **`AUTH_OK`** → `MODE_SYNC` và `TX|status|online=1|`.
6. Trang vận hành nhận chế độ **BULK**, đã đồng bộ, trạng thái chờ **IDLE**. LCD chờ đặt giỏ; heartbeat tiếp tục khoảng **20 giây**.

Thời gian khởi động phụ thuộc mạng, SNTP và tốc độ mô phỏng. Quan sát Serial thay vì giả định luôn xong sau một số giây cố định.

### 5.4. Web phân tích

Ở terminal khác, trong cùng repo và môi trường Node/Linux đã chuẩn bị:

```bash
npm --prefix web ci
bash scripts/web.sh build
bash scripts/web.sh start
```

Mở <http://127.0.0.1:3018>, đăng nhập bằng tài khoản Dashboard. Cần `NEON_DATABASE_URL`, `DASHBOARD_USER`, `DASHBOARD_HASH`, `WEB_SESSION_SECRET` hợp lệ. Có các trang Tổng quan, Thiết bị, Đơn hàng, Sản phẩm và Cảnh báo.

Cổng 3018 được cố định bởi script. Khi báo `WEB_PORT_BUSY`, kiểm tra tiến trình đang dùng cổng; nếu là web của dự án thì dừng bằng `bash scripts/web.sh stop` trước khi chạy lại.

## 6. Kịch bản trình diễn cho giảng viên

### Chuẩn bị màn hình và dữ liệu

Mở trang khách và trang vận hành. Với cách B, xếp Wokwi cạnh trang khách; với cách A, dùng thanh điều khiển preview. Bắt đầu bằng giỏ mới, kết quả mô phỏng **Thành công** và không có lượt thanh toán đang chờ.

| DIP Wokwi | Sản phẩm mô phỏng | Giá |
| --- | --- | ---: |
| 1 | AIRism, chiếc thứ nhất | 249.000 đ |
| 2 | AIRism, chiếc thứ hai, EPC khác chiếc thứ nhất | 249.000 đ |
| 3 | Sơ mi Linen | 599.000 đ |
| 4 | Quần Chino | 799.000 đ |
| 5 | Tất Cotton | 99.000 đ |
| 6 | EPC không có trong danh mục | Không xác định |
| 7–8 | Không dùng | — |

Các số tiền dưới đây áp dụng với danh mục mẫu đi kèm repo. Nếu nhóm đã đổi danh mục/giá trên cloud, kiểm tra lại trước buổi trình diễn.

### Thứ tự demo đề xuất, khoảng 8–10 phút

| Mã | Thao tác | Kết quả cần quan sát |
| --- | --- | --- |
| D01 — Khởi động | Cách B: chạy Wokwi và chờ xác thực. Cách A: chờ preview sẵn sàng. | B có `AUTH_OK`, đồng bộ BULK và heartbeat Online; khách ở màn hình đặt giỏ. |
| D02 — Nhận đủ hàng | B: bật DIP 1–5, để DIP 6 OFF, nhấn **Place Basket / IR**. A: **Đặt giỏ 5 món**. | Hai cycle ban đầu khớp nhau; **5 chiếc, 4 dòng, 1.995.000 đ**. AIRism có số lượng 2, không nhân đôi cùng một EPC. |
| D03 — Kiểm tra liên tục | Giữ nguyên giỏ vài giây ở màn hình xem hàng. | Giỏ giữ đúng số lượng/tổng tiền. B có `TX|inventory_check|` theo chu kỳ khoảng 1 giây mô phỏng; chưa xuất hiện mã đơn mới. |
| D04 — Lấy bớt trước khi trả tiền | Chọn **Tiếp tục thanh toán → QR**, chờ nút bắt đầu. B: tắt DIP 1. A: **Lấy bớt 1 món**. Không nhấn Place Basket lại. | Tổng cập nhật thành **4 chiếc, 1.746.000 đ**; lượt chuẩn bị QR cũ bị hủy, khách phải kiểm tra và chọn lại phương thức. |
| D05 — QR thành công | Với giỏ hiện tại, tiếp tục → QR → bấm nút quét mô phỏng. | Hiện đang xử lý, sau khoảng 3 giây và khi có kiểm tra giỏ mới hợp lệ thì có hóa đơn **1.746.000 đ**. B có phản hồi LCD/LED/còi. Chọn **Hoàn tất** hoặc chờ khoảng 15 giây để về đầu. |
| D06 — Giỏ đổi trong lúc xử lý | Tạo giỏ 5 món mới; tiếp tục → QR/thẻ → bắt đầu. Ngay khi hiện **Đang xử lý thanh toán**, tắt DIP 1 / bấm **Lấy bớt 1 món**. | Lượt đang chờ bị hủy, tổng mới **1.746.000 đ**. Sau khi chờ qua thời gian xử lý cũ, không có hóa đơn cho giỏ 5 món cũ. Cần chọn lại và trả theo tổng mới. |
| D07 — Thẻ lạ rồi phục hồi | Tạo giỏ có DIP 1–5 và 6 ON / chọn **Giỏ có thẻ lạ**. Sau đó bỏ DIP 6 / **Khôi phục 5 món**. | Có thẻ lạ thì chặn thanh toán cả giỏ. Khi có quan sát hợp lệ mới và phiên chưa hết hạn, tự phục hồi về giỏ hợp lệ. Nếu phiên đã hết hạn, chọn Làm lại và Place Basket lại. |
| D08 — Lấy hết hàng | Trong phiên xem giỏ/chuẩn bị thanh toán, tắt DIP 1–6 / **Lấy hết hàng**. | Không tiếp tục được lượt thanh toán cũ; trở về trạng thái giỏ trống. Trước khi hết hạn phiên, đưa hàng trở lại để minh họa khôi phục qua lần kiểm tra tiếp theo. |
| D09 — Thất bại và thử lại | Tạo giỏ mới. Trên Operations chọn **Thất bại**, rồi ở trang khách chọn thẻ và bắt đầu mô phỏng. | Hiện thất bại và cho thử lại; lượt thất bại không tạo đơn. Chọn thử lại, chọn phương thức và bắt đầu lần mới; kết quả mặc định đã trở lại Thành công. |
| D10 — Hết thời gian thanh toán | Trên Operations chọn **Hết thời gian**, tạo lượt thanh toán mô phỏng. | Không có hóa đơn thành công; chờ tới hạn của lượt mô phỏng để thấy thông báo hết thời gian và cách thử lại. |
| D11 — Mất kết nối | Trong phiên tiền thanh toán, A: **Ngắt máy đọc**; B: dừng Wokwi. | Không chốt giỏ đang dở. Thiếu kiểm tra hợp lệ quá 2,5 giây thì lần timer/điều khiển tiếp theo hủy phiên; thông báo Offline theo cơ chế kết nối có thể đến muộn hơn qua LWT/heartbeat. Kết nối lại phải đặt giỏ mới. |
| D12 — Hết hạn giỏ | Tạo giỏ hợp lệ rồi không thanh toán trong 120 giây. | Phiên hết hạn dù các kiểm tra giỏ vẫn đến; không tạo đơn. Đặt lại giỏ để làm phiên mới. |
| D13 — Tải lại và chống bấm lặp | Khi đang xử lý, tải lại trang; thử bấm lặp hoặc mở hai tab trên cùng lượt thanh toán. | Theo dõi lại trạng thái hiện tại, không tạo hai đơn cho cùng lượt. Tạo một phiên mới sau khi hoàn tất để thử tiếp. |
| D14 — Phân tích dữ liệu, chỉ cách B | Sau một đơn demo thành công, mở web phân tích → Đơn hàng/Tổng quan và tải lại. | Đơn có mã/tổng tương ứng xuất hiện khi ghi DB hoàn tất. Preview A không tạo dữ liệu ở Neon. |

D04 và D06 là hai tình huống trọng tâm cho yêu cầu **khách lấy bớt vật phẩm trong quá trình tiền thanh toán**. Với D06, thao tác ngay khi vào trạng thái đang xử lý để giỏ đổi trước khi đơn được chốt; thao tác sau khi đã có hóa đơn thuộc một phiên khác.

Sau mỗi ca thành công: hoàn tất hóa đơn, đưa selector về OFF rồi tạo giỏ mới. Với ca lỗi: dùng Làm lại/đặt giỏ mới nếu phiên đã bị hủy hoặc hết hạn. Tránh bấm Hard reset/đổi LEGACY giữa một ca đang trình bày.

### Lời giới thiệu ngắn

> Khách đặt cả giỏ vào khay; ESP32 mô phỏng danh sách EPC và gửi qua MQTT TLS tới HiveMQ. Broker chuyển thông điệp tới Node-RED để xác thực, tra sản phẩm và điều khiển giao diện. Trong thời gian chờ thanh toán, thiết bị kiểm tra lại giỏ mỗi giây. Nếu khách lấy bớt hàng, server hủy lượt cũ và yêu cầu xác nhận tổng mới. Đơn chỉ hình thành khi kết quả thanh toán mô phỏng thành công và có quan sát giỏ còn hợp lệ. Neon lưu dữ liệu để web phân tích hiển thị.

## 7. Chạy kiểm thử tự động

### Bộ nhanh để nghiệm thu trải nghiệm

Từ gốc repo, sau `npm ci`:

```bash
npx playwright install chromium
npm run test:checkout
```

Trên Linux thiếu thư viện hệ thống, dùng `npx playwright install --with-deps chromium`. Bộ này kiểm tra đồng bộ template, payment core, orchestration và Chromium thật qua preview Node-RED/MQTT cục bộ, bao gồm giỏ thay đổi trước/trong thanh toán, khôi phục, retry, reload và responsive. Không cần `.env` cloud.

### Unit, integration và regression firmware

Cần trình biên dịch `c++` trên PATH; các test codec cần libdeps của PlatformIO sau bước chuẩn bị/build firmware:

```bash
npm run test:unit
npm run test:integration
node --test tests/unit/firmware-live-basket.test.mjs tests/unit/firmware-mqtt-publish.test.mjs tests/integration/live-basket.test.mjs
```

Test dùng CommonCrypto chỉ chạy trên macOS; một skip ở Windows/Linux cho test đó là dự kiến. Test publisher trích và chạy các hàm publish thực tế từ firmware để kiểm tra gói `inventory_check` đi qua ký MAC và bị từ chối khi chưa xác thực/ký lỗi.

### DB và hệ thống Docker riêng

Chạy trong Bash/Linux/macOS; trên Windows dùng WSL đã bật Docker Integration:

```bash
docker build -t n18-node-red:local middleware/node-red
npm run test:db
npm run test:system
npm run test:web
```

Các bộ Docker tạo broker, TimescaleDB, tài khoản và dữ liệu tạm riêng, không dùng HiveMQ/Neon/Telegram của nhóm. Lần đầu có thể phải tải image và Chromium. `test:web` cần cổng 3018 trống; dừng web demo trước khi chạy, rồi chạy lại sau đó.

Lệnh `npm test` chạy tuần tự unit → integration → DB → E2E assert → system; **không bao gồm** `test:web` hay build firmware. Không suy ra mọi tầng đã đạt chỉ từ một lệnh test con.

### Kết quả đã kiểm chứng và phần còn giới hạn

Kết quả tại máy thiết lập ngày 30/10/2026, trước khi bàn giao PR:

- Firmware ESP32 build thành công bằng cấu hình riêng của nhóm; Serial có `AUTH_OK`, MQTT trả PASS, Dashboard ở `IDLE`/`BULK`.
- Đợt theo dõi cuối có **8 bản tin Online trong khoảng 121 giây**, heartbeat khoảng 20–20,6 giây, không reconnect trong đợt ghi Serial đó. Đây là kiểm tra ngắn, không phải thử tải/độ bền nhiều giờ.
- Kiểm tra đăng nhập và tải hai Dashboard, cùng năm trang web phân tích qua Neon đã đạt.
- 11 regression giỏ hàng/firmware đã đạt sau điều chỉnh nhịp vòng lặp. Khi chuẩn bị PR: **59/59** checkout đạt; unit **101 đạt, 1 skip CommonCrypto**; integration **47/47** đạt; DB **1/1** đạt trong WSL. Web Next.js **16.4.3** build production, typecheck và kiểm tra đăng nhập/năm trang đều đạt sau bản vá.
- `npm test` chạy trực tiếp bằng Node Windows dừng tại DB với `spawnSync scripts/db.sh EFTYPE`; bộ DB cần chạy trong Bash/WSL.
- Bộ E2E lịch sử đang thiếu fixture `tests/e2e/fixtures/sample-serial.log`. Cần khôi phục đúng fixture từ bộ capture gốc trước khi dùng kết quả bộ đó; đây không phải bằng chứng kiểm thử bulk hiện tại.
- Các ca D01–D14 là hướng dẫn nghiệm thu. Các nhánh thanh toán đã có kiểm thử cục bộ; đợt kết nối cloud vừa thực hiện chỉ xác nhận auth/heartbeat/UI/DB, chưa chạy toàn bộ các ca thanh toán tương tác qua Wokwi và chưa thử mạch UHF thật.

## 8. Xử lý lỗi khi demo

| Hiện tượng | Cách xử lý |
| --- | --- |
| `set: ... invalid option` hoặc `bash\r` | Đổi `.sh` từ CRLF sang LF; dùng checkout Git trong WSL. |
| Ubuntu không tìm thấy Docker | Mở Docker Desktop, bật Linux engine và WSL Integration cho đúng distro. Kiểm tra lại `docker info` ngay trong Ubuntu. |
| `MIDDLEWARE_REFUSED` | Nếu máy khác online, chờ người đó dừng dịch vụ. Nếu `cannot-check-broker`, kiểm tra mosquitto, TLS và mạng ra cổng 8883. |
| Web báo license activated nhưng VS Code còn thiếu key | Hoàn tất bước Open Visual Studio Code; dùng nhập key thủ công trong VS Code nếu callback không tới. |
| `firmware binary ... not found` | Build lại với `load-env.sh`; kiểm tra `.bin` và `.elf` đúng đường dẫn trong `firmware/wokwi.toml`. |
| `NTP_WAIT`, DNS hoặc `MQTT_DOWN` lặp | Kiểm tra Internet/gateway Wokwi. Quan sát tốc độ mô phỏng; dùng đúng cấu hình CPU và nhịp nghỉ đã commit, giảm tác vụ nặng trên máy. |
| `AUTH_FAIL reason=stale-ts` | Đồng hồ thiết bị lệch quá cửa sổ xác thực 60 giây. Kiểm tra SNTP và tốc độ mô phỏng, khởi động lại mô phỏng sau khi xử lý nguyên nhân. |
| `AUTH_FAIL reason=bad-mac` | Kiểm tra secret của firmware và Node-RED cùng cấu hình; build lại và khởi động lại các thành phần bằng bản tương thích. |
| Giỏ bị hủy dù heartbeat còn Online | Kiểm tra firmware có gửi `inventory_check` có chữ ký hay không; quá 2,5 giây thiếu kiểm tra hợp lệ là điều kiện hủy phiên. |
| Bấm Confirm chưa ra hóa đơn | Confirm không chốt đơn trực tiếp: cần giỏ hợp lệ, chọn phương thức và bắt đầu mô phỏng. Xem trạng thái trên trang khách. |
| Đơn chưa xuất hiện trên analytics | Preview không ghi Neon. Với bản B, kiểm tra giao dịch đã thành công, cấu hình Neon và log writer/retry; tải lại trang sau khi writer ghi xong. |

## 9. Kết thúc buổi demo

1. Dừng Wokwi trong VS Code.
2. Với bản B, giải phóng middleware chung:

   ```bash
   bash scripts/middleware.sh down
   ```

3. Dừng web phân tích bằng `bash scripts/web.sh stop`. Preview A dừng bằng Ctrl+C.
4. Trước khi commit: chạy `bash scripts/secret-scan.sh`; không đưa `.env`, license, `.pio`, log riêng hoặc cấu hình cá nhân lên GitHub.

Tài liệu liên quan: [quickstart của nhóm](teammate-quickstart.md), [hợp đồng MQTT](mqtt-topics.md), [thiết kế kiểm tra giỏ](superpowers/specs/2026-10-27-live-basket-design.md), [bằng chứng preview](../evidence/2026-10-27-live-basket/README.md), [hướng dẫn Wokwi chính thức](https://docs.wokwi.com/vscode/getting-started).
