# Node-RED orchestration

`flows.json` có Canonical checkout, Customer and operations, Committed receipts và Logging. Function modules được allowlist trong settings.js; không bật arbitrary external modules. Basic Auth bảo vệ HTTP và socket Dashboard như trước.

1. Module runtime nạp atomically products.json (legacy), catalog.json và tag-registry.json. Bất kỳ lỗi nào đều giữ SYSTEM_LOADING, chặn mutation.
2. MQTT chỉ subscribe inventory/rfid/sensor/status và retained mode/session/cart floors. Không subscribe `/request` hoặc `/checkout`.
3. `bulkRuntime.dispatch` parse giới hạn 1536 bytes, allowlist device trước allocation, validate exact fields. Domain trả transition immutable; commit đọc lại canonical `deviceStates` để CAS revision/device/epoch.
4. Chỉ winner ghi state, projections, display/alerts, order history/revenue và claim Telegram attempt. `orderSeq` chỉ ghi sau winning commit. Order ID dedup; completed result cap 100.
5. Tick mỗi giây chạy bootstrap, expiry, legacy tag timeout, presence timeout và UI refresh. Sau broker sẵn sàng, đợi retained floor 2 s rồi one-shot bootstrap_rebase. Reconnect phải có fresh acknowledgement và giỏ mới.
6. UI gửi action/token. Function boundary yêu cầu Dashboard client context; server consume token rồi gắn current CAS/session/identity. Customer chỉ checkout/restart, Operations mode/reset/ping/beep. Cùng Basic Auth, không RBAC.
7. Split view xóa diagnostics và operator tokens khỏi customer. History/log bounded; file events.jsonl dùng event metadata, không raw MQTT hay credential.
8. Receipt đi bằng wire nội bộ từ winning commit. HTTP token chỉ nằm trên request URL, bị change node xóa trước result logger. Không nhận order từ broker.

LEGACY giữ duplicate 2 s, IR tag window 5 s, abandoned SCANNING timeout; BULK dùng set reconcile, ready expiry 120 s. Shared-broker uplink chưa có chữ ký; async filesystem persistence không bảo đảm exactly-once Telegram qua abrupt crash.

Không chạy tests hay Node-RED live trong phiên compile-only. [Architecture](architecture.md) · [Contract](decisions/uniqlo-wokwi-bulk-checkout.md).
