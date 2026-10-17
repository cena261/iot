# Scenario Wokwi CLI (lưu trữ lịch sử)

Các file `w04`–`w08*.test.yaml` và script `scripts/e2e.sh` là **bằng chứng lịch sử** của luồng LEGACY tuần 4–8 (quét từng món bằng MFRC522). Chúng được giữ lại làm hồ sơ, **không còn được bảo trì** sau khi chuyển sang giao thức bulk-v1 và xác thực thiết bị bằng chữ ký:

- các scenario này thao tác ngay sau `MQTT_OK|`, trong khi firmware hiện tại không gửi uplink nào cho tới khi có `AUTH_OK|`;
- chúng không ký `mac`, nên Node-RED hiện tại từ chối mọi uplink của chúng (`unauthenticated`).

Nghiệm thu live hiện được làm thủ công trong VS Code Wokwi (chạy thời gian thực, không tốn phút CI) và được lưu trong `evidence/w09-*`. Không sửa các file YAML này.

Khi viết scenario mới: các nút được đọc bằng polling trong `loop()`, nên một lần bấm xảy ra lúc firmware đang chặn để kết nối TLS/MQTT sẽ bị bỏ lỡ. Chỉ bấm sau `AUTH_OK|` và giữ nút 200–300 ms.
