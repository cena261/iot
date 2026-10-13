# Wokwi basket inventory contract

Implementation branch: `redesign/uniqlo-dayo`. Accepted plan: `plans/261010-0752-uniqlo-wokwi-bulk-checkout/plan.md`.

## Execution override, 2026-10-11

The user explicitly requests implementation and compilation only: no new tests, test scripts, shell scripts or test execution. Therefore test harnesses, automated evidence generation, live Wokwi verification and measured latency claims from the original plan are deferred. Existing tests are historical and have not been run against this redesign. No student hours, video publication, visual approval or successful live run is attested by this implementation.

## Boundary and authority

Six Wokwi selector buttons emulate the output of a UHF/RAIN reader. MFRC522 is a single-tag LEGACY input and does not implement multi-tag RF or anti-collision. Node-RED owns SKU, product name and price. Five known EPCs resolve to four SKUs; the sixth is deliberately unknown. The default mode is BULK. Each selector press/release toggles membership; Place Basket captures a fixed set and publishes two inventory cycles 300 ms apart.

Canonical authority is persisted `deviceStates`, never retained cart/session projections or a second `global.carts` store. Domain states: IDLE, STABILIZING, READY_TO_PAY, NEEDS_ATTENTION, SCANNING, ABORTED. UI precedence: SYSTEM_LOADING, DEVICE_OFFLINE, MODE_SYNCING, SUCCESS, then domain state. CHECKOUT is a local pending presentation only.

## Wire contract

Inventory topic: `smartcheckout/{deviceId}/inventory`. Exact fields: schema=1, deviceId, bootId (8 uppercase hex), connectionId (8 uppercase hex), modeEpoch (safe nonnegative integer), sessionId (`INV-<bootId>-<cycle1SeqHex>`), cycle (1 or 2), seq and ms (uint32), ts (safe nonnegative Unix time), complete (false then true), source=`wokwi-basket`, epcs (0–16 unique uppercase 24-hex identities). Maximum input is 1536 UTF-8 bytes. Unknown fields and unconfigured device IDs are rejected before allocation.

Every RFID and sensor event carries device/boot/connection/epoch/sequence identity. Bulk Confirm additionally names the exact ready session. A boot ID lasts one boot; a new connection ID is generated before each MQTT handshake. The LWT carries device/boot/connection and online=false. Only a live non-retained matching online status acknowledges mode; a retained status cannot authorize checkout. Ping reuses identity and preserves a ready basket. Reconnect, offline and middleware startup clear acknowledgement and require a new basket.

Cycle 1 clears payability; cycle 2 must match the captured sorted set within five seconds. Unknown or unstable inventory becomes NEEDS_ATTENTION with an empty cart. Stable empty inventory becomes IDLE with EMPTY_BASKET guidance. READY_TO_PAY expires after 120 seconds. Same sequence plus normalized content is a no-op; conflicting or older sequences are rejected. BULK and LEGACY cannot ingest concurrently.

Mode changes use revision/epoch compare-and-set first. Same-mode current-CAS commands do nothing. A changed mode or hard reset increments epoch and clears acknowledgement. Restart clears cart/session but preserves replay clock and checkout results. Dashboard uses server-issued single-use tokens binding revision, epoch, session, boot and connection; browser correlation fields are not trusted. Broker `/request` is disabled and `/checkout` is observation-only.

Every transition commits only against its baseRevision/device/epoch; normal revision is base+1. Startup collects retained numeric floors before one bootstrap_rebase, advancing revision/epoch above those floors and publishing a non-payable state. Projections mode/session/cart are retained; display/alert/checkout/input are not.

Checkout result keys bind device, modeEpoch and session; the 100 newest completed results remain canonical. Only a winning commit produces order/history/revenue/Telegram effects, and order IDs deduplicate history. Asynchronous Node-RED localfilesystem flushing leaves an abrupt-crash duplicate-or-loss window for external receipts; this is not cross-system exactly-once delivery. Shared broker uplinks are not cryptographically authenticated. Customer and operations pages share Basic Auth rather than RBAC.

Vietnamese demo wording: Đây là mô phỏng kết quả kiểm kê UHF trên Wokwi, không phải MFRC522 đọc nhiều thẻ đồng thời. Thanh toán và hóa đơn là mô phỏng; chưa tích hợp cổng thanh toán.

Counter safety: revision/epoch reserve safe-integer increment headroom; exhausted counters/floors fail closed. Mode tokens bind their target on the server; browser returns exactly action/token within 256 UTF-8 bytes. No test cleanup adapter is exposed in this compile-only build.
