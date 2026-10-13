# Kiến trúc bulk Smart Checkout

```mermaid
flowchart LR
  Tags[6 selectors / simulated UHF output] --> ESP[ESP32 adapter]
  Legacy[MFRC522 / LEGACY] --> ESP
  ESP -->|inventory / rfid / sensor / status| MQTT[HiveMQ TLS]
  MQTT --> Validate[Bounded validation + configured device]
  Validate --> Domain[Immutable device state transition]
  Domain --> Commit[CAS revision + epoch commit]
  Commit --> UI[Customer / Operations]
  Commit --> Receipt[History / revenue / Telegram]
  Commit -->|mode / session / cart projections| MQTT
  Commit -->|display| MQTT
  MQTT --> ESP
  ESP --> LCD[LCD / LED / buzzer]
```

Bốn tầng: perception (selector, IR, MFRC522), network (Wi-Fi/MQTT TLS), processing (Node-RED/canonical state/catalog), application (Dashboard/hóa đơn). Wokwi chỉ mô phỏng kết quả reader UHF/RAIN, không RF.

`checkout-core.cjs` giữ helper legacy/receipt và re-export `inventory-core.cjs`. Domain thuần trả một state mới cùng `baseRevision` và `baseEpoch`. `bulk-orchestration.cjs` đọc lại `deviceStates` khi commit; chỉ winner phát retained projections và tác động ngoài. Không còn runtime `global.carts` hay MQTT request mutation.

Mỗi mutation gắn bootId, connectionId, modeEpoch, sessionId và sequence. Hai cycle cùng tập EPC trong 5 s mới READY_TO_PAY. Năm tag chuẩn gom thành 4 dòng/5 chiếc/1.995.000 đ. Giá từ catalog. Unknown/unstable chuyển NEEDS_ATTENTION với giỏ rỗng. Ready hết hạn sau 120 s. Cart SCANNING legacy bỏ dở theo CART_IDLE_TIMEOUT_S.

Startup hủy payability/ack, chờ broker và thu retained numeric floors trong 2 s rồi bootstrap_rebase lên revision/epoch cao hơn. Fresh live status xác nhận đúng mode/epoch mới mở ingest. Retained status không xác nhận; LWT đúng boot/connection có thể hủy phiên. Broker reconnect hủy ack và phát ping để yêu cầu acknowledgement mới. Firmware heartbeat 20 s; middleware hết presence sau 45 s. Ping cùng connection không đổi giỏ.

Domain enum: IDLE, STABILIZING, READY_TO_PAY, NEEDS_ATTENTION, SCANNING, ABORTED. Presentation ưu tiên SYSTEM_LOADING → DEVICE_OFFLINE → MODE_SYNCING → SUCCESS → domain. CHECKOUT là trạng thái trình bày pending, không persisted authority.

Dashboard token ngẫu nhiên, single-use, TTL 120 s, tối đa 20/device, ràng buộc revision/epoch/session/boot/connection. Browser chỉ gửi action/token (mode với set_mode); server gắn CAS. Customer projection không có EPC/correlation nội bộ. Operations chứa diagnostics/history/revenue; cả hai chung Basic Auth.

Checkout lưu 100 kết quả gần nhất và dedup orderId. Telegram attempt được claim trước dispatch. Asynchronous localfilesystem flush có thể mất hoặc lặp external receipt nếu crash đúng cửa sổ; không bảo đảm exactly-once qua nhiều hệ thống. Shared-broker device uplink chưa có chữ ký.

Compile không chứng minh runtime. Không có test/live Wokwi mới trong lần triển khai này. [Hợp đồng chuẩn](decisions/uniqlo-wokwi-bulk-checkout.md).
