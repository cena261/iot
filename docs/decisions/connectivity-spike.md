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

Hạn mức áp dụng cho mỗi tài khoản. Tài khoản thứ nhất đã dùng 34/50 phút; tài khoản thứ hai dùng hết còn 17 phút trước Phase 9. Nhóm chuyển sang tài khoản thứ ba (50 phút) và đổi tài khoản khi cần.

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
- `scripts/e2e.sh` cần ít nhất 3 phút cho mỗi lần chạy (dòng `WOKWI_MINUTES_LEFT=`) và giới hạn mỗi lần ở 60 giây mô phỏng. Khi không đủ phút, đổi sang tài khoản Wokwi khác (nhóm đã đồng ý) rồi đặt lại số phút; nếu không có tài khoản khác thì dùng simulator trong VS Code, test Node dạng black-box và bằng chứng xanh gần nhất.

Số phút CI còn lại của tài khoản đang dùng (ước tính; `scripts/e2e.sh` đọc dòng này, từ chối chạy khi không đủ 3 phút cho mỗi lần chạy, và tự trừ sau mỗi lần chạy). Khi đổi sang tài khoản Wokwi khác, cập nhật token trong Keychain và đặt lại số này.

WOKWI_MINUTES_LEFT=44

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
| 2026-09-22 | hiện tại | `tests/w08-e2e.test.yaml` (`scripts/e2e.sh`, tag `tmp-20260922-122123`, lần 1) | khoảng 15 s | không đạt: lỗi transport `1006`, chạy lại 1 lần |
| 2026-09-22 | hiện tại | `tests/w08-e2e.test.yaml` (`scripts/e2e.sh`, tag `tmp-20260922-122242`, lần 1) | khoảng 86 s | đạt |
| 2026-09-22 | hiện tại | `tests/w08-e2e.test.yaml` (`scripts/e2e.sh`, tag `w08`, lần 1) | khoảng 77 s | đạt |
| 2026-09-22 | hiện tại | `tests/w08-e2e.test.yaml` (`scripts/e2e.sh`, tag `w08`, lần 2) | khoảng 95 s | đạt |
| 2026-09-22 | hiện tại | `tests/w06-remote.test.yaml` (Phase 7, người dùng bấm Thanh toán, Thử còi, Xóa giỏ trên dashboard) | khoảng 110 s | đạt |
| 2026-09-22 | hiện tại | `tests/w08-e2e.test.yaml` (`scripts/e2e.sh`, tag `tmp-20260922-125658`, lần 1) | khoảng 100 s | đạt |
| 2026-09-22 | hiện tại | (nhóm đối chiếu dashboard Wokwi) | — | dòng cũ ghi 12 phút là ước tính thấp; số thật còn **19** phút, đặt lại trước khi chạy tag `w09` |
| 2026-09-22 | hiện tại | `tests/w08-e2e.test.yaml` (`scripts/e2e.sh`, tag `w09`, lần 1) | khoảng 101 s | đạt (19 − 2 = 17 phút còn lại) |
| 2026-09-22 | 3 | (đổi tài khoản trước Phase 9) | — | tài khoản 2 còn 17 phút, không đủ cho Phase 9 + Phase 10; nhóm chuyển sang tài khoản thứ ba, token mới lưu trong Keychain, đặt lại 50 phút |
| 2026-09-22 | hiện tại | `tests/w08-e2e.test.yaml` (`scripts/e2e.sh`, tag `w10`, lần 1) | khoảng 101 s | đạt |
| 2026-09-22 | hiện tại | `tests/w08-e2e.test.yaml` (`scripts/e2e.sh`, tag `w10`, lần 2) | khoảng 99 s | đạt |
| 2026-09-22 | hiện tại | `tests/w08-e2e.test.yaml` (`scripts/e2e.sh`, tag `main`, lần 1) | khoảng 85 s | đạt |

Số phút còn lại hiện tại: xem dòng `WOKWI_MINUTES_LEFT=` ở trên (runner tự cập nhật; các lần chạy thủ công được trừ bằng tay).
