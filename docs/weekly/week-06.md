# Báo cáo tuần 6 – Application / Platform (M3)

Nhánh: `week-06`. Nhóm N18, đề tài 51.

## Mục tiêu theo workbook

3 giờ dashboard/application; 2 giờ remote command/alert; 1 giờ kiểm tra phân quyền/trạng thái cơ bản. Deliverable: ứng dụng/dashboard hoạt động. **M3 – Full 4-Layer IoT**: đủ Sensing → Network → Middleware → Application. Dòng đề tài 51 còn yêu cầu "hiển thị cart/total; gửi checkout event/receipt mô phỏng".

| Yêu cầu | Minh chứng | Kết quả |
|---|---|---|
| Dashboard hoạt động | `evidence/w06-dashboard-full.png` (đủ 6 khu vực), `evidence/w06-dashboard.png` (lần test Wokwi), `docs/dashboard.md` | Trang "Quầy thanh toán": thiết bị, giỏ hàng, tổng tiền, điều khiển, cảnh báo, hóa đơn mô phỏng, lịch sử |
| Remote command | `evidence/w06-serial.log` | Nút "Thử còi" → thiết bị in `RX|command|cmd=beep|`; nút "Xóa giỏ" → `RX|display|type=CART_CLEARED|` |
| Alert | toast + bảng 10 cảnh báo gần nhất | Cảnh báo `UNKNOWN_UID`, `DUPLICATE_SCAN`, `EMPTY_CART` từ middleware |
| Phân quyền | `npm run test:dashboard` | Trang và socket bắt buộc đăng nhập (sai mật khẩu/tên bị từ chối, website khác bị chặn); tài khoản dashboard tách khỏi admin editor |
| Trạng thái cơ bản | khu vực "Thiết bị" | Online/Offline (kể cả LWT), firmware, lần cuối thấy, Node-RED instance |
| Cart/total, receipt mô phỏng | khu vực "Giỏ hàng", "Hóa đơn mô phỏng" | Bảng giỏ, `30.000 đ`, hóa đơn từng dòng + 10 đơn gần nhất |

## Đủ bốn tầng (M3)

```mermaid
flowchart LR
  subgraph L1[Tầng 1 – Sensing / Physical]
    DEV[Mô phỏng Wokwi<br/>RFID, IR, Confirm<br/>LCD, LED, còi]
  end
  subgraph L2[Tầng 2 – Network / Connectivity]
    ESP[ESP32<br/>Wi-Fi + MQTT client TLS 8883]
  end
  subgraph L3[Tầng 3 – Middleware]
    MQ[(MQTT Broker<br/>HiveMQ Cloud)]
    NR[Node-RED<br/>Product DB, giỏ, rule, log]
  end
  subgraph L4[Tầng 4 – Application]
    UI[Dashboard 2.0<br/>đăng nhập bắt buộc]
  end
  DEV -- input --> ESP
  ESP -- output --> DEV
  ESP -- rfid / sensor / status --> MQ --> NR
  NR -- cart / alert / checkout --> MQ --> UI
  UI -- Thanh toán / Xóa giỏ --> NR
  UI -- Ping / Thử còi: command --> MQ
  NR -- display --> MQ --> ESP
```

Xếp tầng theo chuẩn trong file Excel của môn: ESP32 thuộc tầng Network, MQTT broker thuộc tầng Middleware.

Chuỗi đã chạy thật trong lần test (log `events.jsonl`, giờ Việt Nam): 21:24:40 `ITEM_ADDED` Coca Cola 10.000 (thiết bị → Node-RED) → 21:24:49 `REMOTE_COMMAND cmd=beep source=dashboard` (dashboard → thiết bị) → 21:24:52 `CART_CLEARED` (dashboard → Node-RED → thiết bị).

## Kết quả kiểm thử

| Loại | Lệnh | Kết quả |
|---|---|---|
| Unit test (20 case, thêm bảng giỏ, dòng đơn, hóa đơn, giờ VN) | `npm run test:unit` | `# fail 0` |
| Black-box middleware qua HiveMQ (10 case) | `npm run test:middleware` | `# fail 0` |
| Đăng nhập dashboard (7 case: không đăng nhập, sai mật khẩu, sai tên, website khác, đăng nhập đúng) | `npm run test:dashboard` | `# fail 0` |
| Wokwi: quét thẻ, rồi bấm nút trên dashboard | `./scripts/test-firmware.sh --clear-cart --timeout 240000 --serial-log evidence/w06-serial.log tests/w06-remote.test.yaml` | `TEST_FIRMWARE_OK` (người vận hành bấm "Thử còi" rồi "Xóa giỏ") |

## Thay đổi chính

- Dashboard 2.0 cài sẵn trong image Node-RED (`middleware/node-red/Dockerfile`), tab "Dashboard" trong `flows.json`.
- `settings.js`: `httpNodeAuth` cho trang, `dashboard.ioMiddleware` cho socket.io, dừng khởi động nếu thiếu tài khoản dashboard.
- `checkout-core.cjs`: `dashboardRows`, `orderRow`, `receiptLines`, `vnTime` (viết test trước).
- **LED phản hồi** chỉ sáng tối đa 1 s như tuần 3 (theo yêu cầu của nhóm); chữ trên LCD vẫn giữ 10 s để thấy tổng tiền. Firmware `w06`.

## Vấn đề gặp phải

- Dashboard 2.0 không cho chặn bước bắt tay đầu tiên của socket.io (engine.io); chỉ chặn được ở bước kết nối namespace. Điều kiện test trong plan được sửa cho đúng ranh giới thật (đã ghi lý do trong plan).
- Code review phát hiện `ioMiddleware` tự viết đã thay mất lớp chặn mặc định của Dashboard 2.0 (websocket trực tiếp và request từ website khác), nên một trang web lạ mở trong cùng trình duyệt có thể kết nối socket bằng mật khẩu đã lưu. Đã khôi phục hai lớp chặn đó trước bước kiểm tra mật khẩu và thêm test.
- Ảnh `w06-dashboard-full.png` dùng dữ liệu tạo bằng lệnh MQTT giả lập thiết bị (qua middleware thật) để thấy đủ giỏ hàng, cảnh báo và hóa đơn; lần test Wokwi chỉ quét một món.
- Máy chưa có công cụ điều khiển trình duyệt; bước bấm nút dashboard do người vận hành thực hiện khi scenario đang chạy.

## Mục tiêu tuần 7

Business rules và tình huống bất thường: tối thiểu 2 rule tự động + 1 cảnh báo, gồm TC07 (IR phát hiện hàng nhưng không đọc được thẻ trong 5 s → `TAG_TIMEOUT`), kèm minh chứng test.
