# Đánh giá công cụ – Smart Checkout (đề tài 51)

Giảng viên gợi ý bảy công cụ. Tài liệu này giải thích ngắn gọn từng công cụ là gì, nằm ở tầng nào của kiến trúc IoT bốn tầng, nhóm có dùng hay không và vì sao.

| Công cụ | Tầng | Quyết định |
|---|---|---|
| Wokwi | 1 – Sensing/Physical + 2 – Network (mô phỏng) | Dùng |
| HiveMQ Cloud | 3 – Middleware (MQTT broker) | Dùng |
| Mosquitto | Công cụ kiểm thử | Dùng (chỉ `mosquitto_pub/sub`) |
| Node-RED | 3 – Middleware + 4 – Application | Dùng |
| Blynk | 4 – Application | Không dùng |
| Adafruit IO | 3 + 4 | Không dùng |
| Home Assistant | 3 + 4 | Không dùng |

## Wokwi

- **Là gì:** trình mô phỏng vi điều khiển chạy trên web, VS Code và dòng lệnh (Wokwi CLI). Mô phỏng ESP32, đầu đọc MFRC522, LCD, LED, buzzer, nút nhấn, cảm biến PIR và cả mạng Wi-Fi (`Wokwi-GUEST`) để ESP32 kết nối Internet thật.
- **Dùng vào tầng nào:** tầng 1 – Sensing/Physical (cảm biến, actuator) và tầng 2 – Network (ESP32, Wi-Fi).
- **Có dùng không:** Dùng.
- **Vì sao:** workbook bắt buộc có mô phỏng; Wokwi hỗ trợ đúng các linh kiện của đề tài và có scenario YAML để chạy kiểm thử tự động lặp lại được (`scripts/test-firmware.sh`). Gateway công cộng miễn phí đủ cho kết nối MQTT TLS ra HiveMQ Cloud.
- Nguồn: <https://docs.wokwi.com/guides/esp32-wifi>, <https://docs.wokwi.com/parts/board-mfrc522>, <https://docs.wokwi.com/wokwi-ci/automation-scenarios>

## HiveMQ Cloud

- **Là gì:** dịch vụ MQTT broker trên cloud. Gói Serverless miễn phí: 100 kết nối đồng thời, 10 GB/tháng, chỉ cho phép TLS (cổng 8883, WebSocket 8884), mỗi thiết bị một cặp username/password. Gói miễn phí **không** phân quyền theo topic: credential nào cũng đọc/ghi được mọi topic trong cluster.
- **Dùng vào tầng nào:** tầng 3 – Middleware (MQTT broker trung gian giữa ESP32 và Node-RED; chuẩn kiến trúc của môn xếp broker cùng automation engine ở tầng Middleware).
- **Có dùng không:** Dùng.
- **Vì sao:** ESP32 chạy trên cloud Wokwi nên cần broker truy cập được qua Internet; HiveMQ Cloud miễn phí và có TLS. Vì gói miễn phí không phân quyền theo topic, nhóm dùng cluster riêng cho đề tài, tách 3 credential theo vai trò, đổi mật khẩu thiết bị sau khi chấm và để Node-RED kiểm tra mọi payload (xem `docs/setup-guide.md` mục 3).
- Nguồn: <https://docs.hivemq.com/hivemq-cloud/quick-start-guide.html>, <https://www.hivemq.com/pricing/>

## Mosquitto

- **Là gì:** broker MQTT mã nguồn mở của Eclipse, đi kèm các lệnh `mosquitto_pub` (gửi) và `mosquitto_sub` (nhận).
- **Dùng vào tầng nào:** không nằm trong luồng demo; là công cụ kiểm thử kết nối MQTT giữa tầng 2 và tầng 3.
- **Có dùng không:** Dùng, nhưng chỉ dùng các lệnh `mosquitto_pub/sub` để smoke test, thu log publish/subscribe và làm minh chứng. Không dùng làm broker chính.
- **Vì sao:** broker chính đã là HiveMQ Cloud; chạy thêm broker Mosquitto trên laptop sẽ không truy cập được từ Wokwi (gateway công cộng không nhận kết nối vào), và thêm một broker cho cùng một việc là thừa.
- Nguồn: <https://mosquitto.org/man/mosquitto_pub-1.html>, <https://mosquitto.org/man/mosquitto_sub-1.html>

## Node-RED

- **Là gì:** công cụ lập trình luồng (flow) trực quan, chạy trên Node.js. Có node MQTT, node Function (JavaScript) và bộ giao diện Dashboard 2.0 (`@flowfuse/node-red-dashboard`).
- **Dùng vào tầng nào:** tầng 3 – Middleware (Product DB, giỏ hàng, rule chống quét trùng, UID lạ, kiểm tra checkout, ghi log) và tầng 4 – Application (Dashboard 2.0: giỏ hàng, tổng tiền, nút Checkout/Clear Cart, cảnh báo).
- **Có dùng không:** Dùng, chạy trong Docker (`nodered/node-red:4.1.15-22`, ghim phiên bản 4.1).
- **Vì sao:** hướng dẫn đề tài chọn Node-RED làm "bộ não chính"; một công cụ phủ cả middleware và dashboard nên ít điểm tích hợp; flow xuất được JSON đúng deliverable "Node-RED Flow" của workbook.
- Nguồn: <https://nodered.org/docs/getting-started/docker>, <https://dashboard.flowfuse.com/>

## Blynk

- **Là gì:** nền tảng IoT có app di động và dashboard dạng widget gắn với "datastream" của thiết bị.
- **Dùng vào tầng nào:** tầng 4 – Application.
- **Có dùng không:** Không dùng.
- **Vì sao:** gói miễn phí giới hạn 5 thiết bị / 20 datastream mỗi template. Quan trọng hơn, Blynk thiết kế cho dashboard telemetry, không phải engine có trạng thái như giỏ hàng, lọc quét trùng, checkout nhiều bước. Dùng Blynk thì phải viết lại logic ở tầng automation hạn chế hơn Node-RED và trùng vai trò Dashboard 2.0.
- Nguồn: <https://docs.blynk.io/en/blynk.console/limits>

## Adafruit IO

- **Là gì:** dịch vụ cloud lưu dữ liệu theo "feed", có MQTT/HTTP và dashboard đơn giản.
- **Dùng vào tầng nào:** tầng 3 và tầng 4.
- **Có dùng không:** Không dùng.
- **Vì sao:** gói miễn phí giới hạn khoảng 30 điểm dữ liệu/phút (nguồn thứ cấp). Nó sẽ là broker/dashboard thứ hai song song với HiveMQ Cloud và Node-RED mà không thêm giá trị kiến trúc; lợi thế "dashboard nhanh không cần middleware" không còn ý nghĩa khi đề tài bắt buộc có middleware xử lý.
- Nguồn: <https://io.adafruit.com/api/docs>

## Home Assistant

- **Là gì:** nền tảng nhà thông minh, quản lý thiết bị theo mô hình entity/automation.
- **Dùng vào tầng nào:** tầng 3 và tầng 4.
- **Có dùng không:** Không dùng.
- **Vì sao:** nặng hơn một container Node-RED và được thiết kế cho điều phối thiết bị gia đình, trong khi bài toán thực chất là state machine giỏ hàng/checkout. Dùng thêm Home Assistant bên cạnh Node-RED sẽ thành hai middleware cho một việc.
- Nguồn: <https://www.home-assistant.io/docs/automation/>, <https://www.xda-developers.com/node-red-has-replaced-my-complex-home-assistant-automations/>

## Cách trả lời giảng viên

- Rubric ghi rõ: "Không ưu tiên framework hay nền tảng. Chấm theo kiến trúc, logic, minh chứng và khả năng giải thích", và phần Application chấp nhận Node-RED Dashboard.
- Nhóm chọn **ít công cụ nhất phủ đủ bốn tầng**: Wokwi (tầng 1–2: cảm biến, actuator, ESP32, Wi-Fi) → HiveMQ Cloud + Node-RED (tầng 3) → Node-RED Dashboard 2.0 (tầng 4). Mosquitto chỉ là công cụ test.
- Blynk, Adafruit IO và Home Assistant đều đã được xem xét; không dùng vì trùng vai trò với Node-RED và không giúp thêm tiêu chí nào của rubric, chứ không phải vì không biết dùng.
