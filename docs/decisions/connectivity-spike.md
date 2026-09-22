# Quyết định: Connectivity spike (tuần 4)

Ngày chạy: 2026-09-21. Code spike là code thử nằm ngoài repo (thư mục nháp), không commit. Tài liệu này chỉ ghi lại kết quả và các quyết định rút ra.

## Kết quả

| Hạng mục | Kết quả |
|---|---|
| Wokwi CLI | `0.27.1` |
| Laptop → HiveMQ Cloud (TLS 8883, `mosquitto_pub/sub`, `--cafile certs/isrgrootx1.pem`) | `MQTT_SMOKE_OK` |
| ESP32 Wokwi → `Wokwi-GUEST` → HiveMQ Cloud (TLS, ISRG Root X1, credential thiết bị) | `WIFI_OK` → `NTP_OK` → `MQTT_OK` |
| Thời gian từ khởi động đến `MQTT_OK` | khoảng 10,6 s thời gian mô phỏng (`T|10581`) |
| Downlink: tin retained trên `smartcheckout/checkout01/spike/down` | nhận được `RX|ping-down` |
| `configTime` trước khi mở TLS | Có dùng (`pool.ntp.org`, UTC+7). Không thử bỏ bước này vì tốn phút CI; giữ trong firmware theo hướng dẫn TLS của ESP32 |
| Cảm biến PIR `wokwi-pir-motion-sensor` qua `set-control` | Cả control `motion` và `trigger` đều không làm chân OUT lên mức 1 (chỉ thấy `PIR|0`, scenario hết thời gian ở bước PIR) |

## Quyết định

PIR_CONTROL=none

Wokwi CLI 0.27.1 không cho kích hoạt PIR từ scenario, nên cảm biến IR được mô phỏng bằng **nút nhấn `wokwi-pushbutton` id `irSensor`, nhãn "IR", nối GPIO33, active-low, điều khiển bằng control `pressed`**. Nhấn giữ nút tương đương "có vật trong vùng quét". Cách này vẫn chạy tự động được trong scenario và dùng cho TC07 (IR timeout) ở tuần 7.

HIVEMQ_INACTIVITY_POLICY=unknown

Nhóm không tìm thấy chính sách xóa hoặc tạm dừng cluster khi không hoạt động. Biện pháp: dùng cluster ít nhất mỗi tuần (mỗi lần chạy test là một lần dùng). Nếu cluster bị xóa, tạo lại theo `docs/setup-guide.md` mục 3 rồi cập nhật `.env`.

HIVEMQ_TOPIC_ACL=none

Gói Serverless miễn phí không phân quyền theo topic. Nhóm chấp nhận giới hạn này (lựa chọn A). Ba credential riêng chỉ giúp đổi mật khẩu độc lập và biết được ai đã publish; chúng không giới hạn quyền truy cập. Chi tiết ở `docs/setup-guide.md` mục 3.

WOKWI_CI_MINUTES_MONTH=50

Hạn mức áp dụng cho mỗi tài khoản. Tài khoản thứ nhất đã dùng 34/50 phút. Nhóm đã chuyển sang token của tài khoản thứ hai (còn 50 phút) và đổi tài khoản khi cần.

## Ngân sách chạy Wokwi CLI

| Phase | Số lần chạy dự kiến |
|---|---:|
| P3 – W4 connected device | 2 |
| P4 – W5 middleware | 1 |
| P5 – W6 dashboard | 1 |
| P6 – W7 rules | 3 |
| P7 – W8 end-to-end | 4 |
| P8 – W9 test/docs | 1 |
| P9 – W10 final | 2 |
| P10 – main extras | 1 |
| **Tổng** | **15 lần × khoảng 2,5 phút ≈ 37 phút** |

Quy tắc:

- Mỗi lần chạy CLI đều ghi vào bảng nhật ký bên dưới (ngày, scenario, số phút, tài khoản).
- Khi tài khoản đang dùng còn **dưới 10 phút**, dừng chạy CLI. Thay bằng simulator trong VS Code để demo thủ công, test Node dạng black-box và bằng chứng xanh gần nhất, hoặc chuyển sang tài khoản khác.

## Nhật ký chạy Wokwi CLI

| Ngày | Tài khoản | Scenario | Thời gian mô phỏng | Kết quả |
|---|---|---|---:|---|
| 2026-09-20 | 1 | W3 `tests/checkout.test.yaml` (dự án `/IoT` cũ, nhiều lần) | — | đạt; tài khoản 1 dùng tổng cộng 34 phút |
| 2026-09-21 | 1 | W3 `tests/checkout.test.yaml` (Phase 1) | khoảng 1 phút | đạt |
| 2026-09-21 | 2 | spike `spike-motion.test.yaml` | 90 s (hết thời gian) | TLS + downlink đạt; PIR không kích hoạt được |
| 2026-09-21 | 2 | spike `spike-trigger.test.yaml` | 40 s (hết thời gian) | TLS + downlink đạt; PIR không kích hoạt được |
| 2026-09-21 | 2 | Phase 3: nhiều lần chạy `w04-connected` / `checkout` trong lúc phát triển | không ghi lại | agent trước không ghi nhật ký; phiên đó dừng giữa chừng |
| 2026-09-21 | 2 | `./scripts/test-connected.sh` (Phase 3, sau khi sửa theo review) | khoảng 76 s | đạt `TEST_CONNECTED_OK` |
| 2026-09-21 | 2 | W3 `tests/checkout.test.yaml` (hồi quy Phase 3) | khoảng 7 s | lỗi transport `1006`, chạy lại 1 lần |
| 2026-09-21 | 2 | W3 `tests/checkout.test.yaml` (hồi quy Phase 3, lần 2) | khoảng 78 s | đạt |
| 2026-09-21 | 2 | (người dùng xem dashboard) | — | còn 37/50 phút trước Phase 4 |
| 2026-09-21 | 2 | `--clear-cart tests/w05-middleware.test.yaml` (Phase 4) | khoảng 59 s | đạt |
| 2026-09-21 | 2 | `./scripts/test-connected.sh` (hồi quy Phase 4) | khoảng 68 s | đạt |
| 2026-09-21 | 2 | `--clear-cart tests/w05-middleware.test.yaml` (sau khi sửa theo review) | khoảng 43 s | đạt |
| 2026-09-21 | 2 | `tests/w06-remote.test.yaml` (Phase 5, người vận hành bấm nút dashboard) | khoảng 60 s | đạt |
| 2026-09-21 | 2 | `tests/w07-no-response.test.yaml` (Phase 6, Node-RED tắt) | khoảng 44 s | đạt |
| 2026-09-21 | 2 | `tests/w07-tag-timeout.test.yaml` (Phase 6) | khoảng 61 s | đạt |
| 2026-09-21 | 2 | `tests/w07-tag-cancel.test.yaml` (Phase 6) | khoảng 52 s | không đạt: `TAG_TIMEOUT` vì mô phỏng chậm hơn thời gian thực (1 s thiết bị ≈ 5 s thật) |
| 2026-09-21 | 2 | `tests/w07-tag-cancel.test.yaml` (Phase 6, sau khi nới R4 lên 10 s) | 120 s mô phỏng, 289 s thật | không đạt: không còn `TAG_TIMEOUT`, nhưng MQTT bị broker ngắt lặp lại khi mô phỏng chạy chậm (keepalive) |
| 2026-09-21 | 2 | `tests/w07-tag-cancel.test.yaml` (Phase 6, bỏ bước checkout ở cuối) | khoảng 12 s | lỗi transport `1006`, chạy lại 1 lần |
| 2026-09-21 | 2 | `tests/w07-tag-cancel.test.yaml` (Phase 6, lần chạy lại) | khoảng 80 s | đạt, không có `TAG_TIMEOUT` |

Phase 6 dùng 6 lần chạy (kế hoạch là 3) vì hai lỗi thời gian thật được phát hiện nhờ test: R4 đo bằng đồng hồ Node-RED, và mô phỏng chạy chậm làm broker ngắt kết nối khi thiết bị đứng yên. Tài khoản 2 còn khoảng 23 phút (ước tính từ số 37 người dùng đọc trên dashboard).
