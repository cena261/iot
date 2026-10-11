---
title: "Research: Uniqlo-like bulk RFID checkout redesign"
type: research-report
status: accepted-direction
date: 2026-10-10
conducted-at: "2026-10-10T14:15:15+07:00"
branch-reviewed: week-06
comparison-branch: main
supervisor-verdict: "GO WITH CAUTION"
---

# Research: Uniqlo-like bulk RFID checkout redesign

## Summary

Nên giữ nguyên stack bốn tầng hiện có nhưng thay semantics đầu vào từ **quét một UID rồi cộng một món** sang **một phiên inventory trả về tập tag đang nằm trong vùng đọc, sau đó Node-RED đối soát giỏ hàng một cách nguyên tử**.

Phương án phù hợp nhất với thời gian, workbook và repo hiện tại là:

1. Mô phỏng kết quả của một phiên UHF/RAIN inventory trong Wokwi bằng một thao tác `READ BASKET` nhìn thấy được.
2. Publish một snapshot `inventory` chứa các EPC/tag ID duy nhất.
3. Node-RED ánh xạ tag sang SKU từ Product DB, gom số lượng, tính tổng và thay thế giỏ hiện tại trong một lần xử lý.
4. Giữ luồng `/rfid` MFRC522 hiện tại làm chế độ fallback và regression.
5. Không mua/tích hợp phần cứng: người dùng đã xác nhận giảng viên chấp nhận toàn bộ bài làm trên Wokwi.

Không nên gọi phương án này là "MFRC522 đọc đồng thời nhiều thẻ". MFRC522 hiện tại là đầu đọc HF 13.56 MHz cho ISO/IEC 14443A/MIFARE/NTAG; nó không đại diện đúng cho vùng inventory UHF/RAIN kiểu quầy thanh toán quần áo. Wokwi chỉ nên được mô tả là **bộ mô phỏng output của UHF reader**.

## Mục lục

- [Hợp đồng tư vấn](#hợp-đồng-tư-vấn)
- [Bằng chứng từ workbook và repo](#bằng-chứng-từ-workbook-và-repo)
- [Cơ chế công khai của checkout kiểu Uniqlo](#cơ-chế-công-khai-của-checkout-kiểu-uniqlo)
- [So sánh phương án](#so-sánh-phương-án)
- [Kiến trúc đề xuất](#kiến-trúc-đề-xuất)
- [Thiết kế dashboard](#thiết-kế-dashboard)
- [Chiến lược chuyển đổi](#chiến-lược-chuyển-đổi)
- [Tiêu chí nghiệm thu](#tiêu-chí-nghiệm-thu)
- [Rủi ro và kiểm định đa góc nhìn](#rủi-ro-và-kiểm-định-đa-góc-nhìn)
- [Quyết định đã chốt](#quyết-định-đã-chốt)
- [Nguồn tham khảo](#nguồn-tham-khảo)

## Hợp đồng tư vấn

### Outcome

Khách đặt nhiều sản phẩm có tag vào vùng thanh toán, hệ thống tự nhận diện từng món vật lý, gom các món cùng SKU thành số lượng, tính tổng, cho phép xác nhận thanh toán và phát một checkout event/receipt duy nhất.

### Constraints

- Simulation vẫn bắt buộc; hệ thống phải giữ đủ bốn tầng IoT, uplink và downlink.
- ESP32, MQTT, Node-RED, Product DB, Dashboard 2.0, LCD/LED/buzzer và test hiện có cần được tái sử dụng tối đa.
- Các nhánh tuần là lịch sử báo cáo; không viết lại hoặc force-push chúng.
- Không tuyên bố đã mô phỏng vật lý UHF nếu chỉ phát snapshot tổng hợp.
- SKU và giá phải được tra cứu phía middleware; không tin dữ liệu sản phẩm do simulator gửi lên.
- Wokwi là môi trường nghiệm thu đủ cho redesign này; UHF reader thật nằm ngoài scope.

### Non-goals

- Không xây payment gateway thật.
- Không đổi sang React hoặc thêm backend mới nếu Node-RED Dashboard 2.0 đáp ứng được.
- Không cố mô phỏng antenna/RF/anti-collision chính xác trong Wokwi.
- Không dùng nhiều RC522 chỉ để tạo cảm giác "đồng thời".

### Acceptance

- Một thao tác Wokwi tạo một inventory session đi qua MQTT, không phải inject trực tiếp từ dashboard.
- Ít nhất năm tag, trong đó có hai tag khác nhau cùng SKU, cho đúng số lượng và tổng tiền.
- Replay snapshot không làm tăng số lượng; thêm hoặc lấy bớt tag làm giỏ thay đổi đúng.
- Unknown, stale hoặc partial snapshot chặn checkout và có hướng phục hồi.
- Confirm tạo đúng một checkout event/receipt và có downlink phản hồi LCD/LED/buzzer.

## Bằng chứng từ workbook và repo

### Workbook và rubric

Đề tài 51 yêu cầu `RFID RC522 + IR -> ESP32/MQTT -> Product DB/Node-RED -> Dashboard`, với demo "quét nhiều SKU -> cart đúng -> total đúng -> confirm -> checkout event". Workbook không nói rõ việc quét phải tuần tự hay đồng thời.

Các điều kiện không được mất khi redesign:

- Simulation hoạt động.
- Đủ bốn tầng IoT.
- Có ít nhất một uplink và một downlink.
- Có physical input/event và actuator; POS web thuần không đạt.
- Dashboard có cart, số lượng, thành tiền, total, checkout/clear, alert và trạng thái thiết bị.
- Hardware thật là bonus; không thay thế simulation bắt buộc.

Nguồn nội bộ: `Danh_sach_58_de_tai_IoT_Ke_hoach_10_tuan_60h.xlsx`, `plans/reports/scout-260921-1517-baseline-and-requirements.md`, `docs/project-scope.md` và `Huong_dan_de_tai_51_Smart_Checkout.md`.

### Semantics hiện tại

Repo hiện tại là một hệ thống IoT hoàn chỉnh nhưng vẫn là checkout tuần tự:

- `firmware/diagram.json:8` chỉ có một MFRC522.
- `firmware/src/main.cpp:252` trên `week-06` đọc và publish đúng một UID rồi halt thẻ; `main` vẫn giữ cùng mô hình tại dòng 282.
- `main:firmware/src/mqtt_link.cpp:168` tạo một event có trường `uid` duy nhất.
- `main:middleware/node-red/data/lib/checkout-core.cjs:93` gọi `applyScan()` cho một UID và tăng `qty` thêm một.
- Cùng UID sau cửa sổ 2 giây lại được tính thêm. Đây là debounce cho thao tác quét, không phải identity của một món vật lý.
- `main:tests/e2e/assert-e2e-log.mjs:51` ghép scan và reply theo vị trí 1:1.
- IR hiện chỉ xác nhận "có bất kỳ tag nào gần đây", không chứng minh toàn bộ tập tag đã được đọc.

Điểm lệch quan trọng nhất: với apparel RFID, mỗi món vật lý có tag/EPC riêng. Hai áo cùng mẫu phải là hai tag khác nhau cùng trỏ tới một SKU. Reader có thể quan sát lại cùng tag nhiều lần, nhưng một tag chỉ được tính một lần trong phiên.

### Phần nên tái sử dụng

- ESP32 -> MQTT TLS -> Node-RED -> Dashboard và downlink.
- Reconnect, LWT/status, authentication và routing theo device.
- Product DB, `cartTotals`, checkout/order ID, receipt và retained cart.
- Các rule offline/timeout/abandoned cart trên `main` sau khi điều chỉnh cho snapshot.
- Lịch sử đơn, doanh thu và Telegram receipt trên `main`.
- Test infrastructure hiện có, nhưng thêm test contract mới cho inventory.

### Khoảng trống kỹ thuật

- UID validator hiện chỉ nhận 8-14 ký tự hex, trong khi EPC UHF thường dài hơn.
- MQTT buffer hiện là 768 byte; snapshot lớn cần giới hạn số tag, tăng buffer hoặc chia chunk.
- Firmware chỉ có một pending response toàn cục; burst nhiều event có thể ghi đè correlation.
- Unknown UID hiện có thể ghi vào `lastScan` và làm hủy timer IR. Flow mới chỉ được xác nhận thành công sau một snapshot đầy đủ, hợp lệ.

## Cơ chế công khai của checkout kiểu Uniqlo

Các nguồn công khai của Fast Retailing/UNIQLO xác nhận việc dùng RFID và trải nghiệm khách đặt sản phẩm vào vùng RFID để hệ thống quét và tính tổng. Tiêu chuẩn GS1 EPC Gen2 mô tả UHF/RAIN RFID trong dải 860-930 MHz cùng thao tác inventory/tag selection. Impinj mô tả automated checkout đọc nhiều sản phẩm gắn tag mà không cần line-of-sight.

Không có đủ bằng chứng công khai để khẳng định model reader, antenna layout hoặc thuật toán proprietary cụ thể của UNIQLO. Vì vậy báo cáo chỉ dùng thuật ngữ **Uniqlo-like UHF/RAIN basket inventory**, không sao chép hay tuyên bố biết chính xác thiết kế nội bộ của hãng.

Mô hình khái niệm phù hợp là:

```text
N món vật lý -> N EPC duy nhất -> Tag registry -> SKU catalog
                                        |
                                        +-> nhiều EPC có thể cùng một SKU
```

## So sánh phương án

| Phương án | Độ trung thực | Chi phí/công sức | Rủi ro lớn nhất | Kết luận |
|---|---|---|---|---|
| UHF EPC/RAIN thật | Cao nhất | Reader, antenna, tags, UART/USB, tuning và test phần cứng | Mua hàng, tần số khu vực, read-zone tuning, deadline | Ngoài scope vì môn học chấp nhận Wokwi |
| Simulated UHF inventory session | Logic cao, RF thấp | Tái sử dụng gần như toàn bộ stack | Bị hiểu là giả lập không trung thực nếu mô tả sai | **Khuyến nghị chính** với disclosure rõ ràng |
| Nhiều RC522/quét nhanh | Thấp so với trải nghiệm Uniqlo | Wiring, reader array, state và interference tăng | Vẫn là HF cự ly gần, không chứng minh bulk UHF inventory | Không khuyến nghị |

Phương án simulator-first đã được chốt. Contract `inventory` vẫn giữ ranh giới adapter sạch, nhưng plan không dành thời gian hay acceptance criteria cho UHF reader thật.

## Kiến trúc đề xuất

```mermaid
flowchart LR
    A[Wokwi READ BASKET\nUHF-result emulator] -->|inventory snapshot| B[ESP32 / adapter]
    H[Optional real UHF reader] -->|same contract| B
    B -->|MQTT TLS| C[HiveMQ]
    C --> D[Node-RED validator]
    D --> E[Tag registry\nEPC to SKU]
    E --> F[Atomic cart reconcile]
    F --> G[Customer checkout UI]
    F --> I[Staff diagnostics]
    F -->|display/status downlink| B
    G -->|confirm| J[One checkout event\nreceipt + order history]
```

### MQTT contract

> Ghi chú sau khi chốt plan: payload bên dưới là phác thảo nghiên cứu, không còn là contract chuẩn để triển khai. Contract authoritative nằm ở Phase 1 của `plans/261010-0752-uniqlo-wokwi-bulk-checkout/` và bổ sung `schema`, `bootId`, `modeEpoch`, session gắn với sequence bắt đầu, hai cycle ổn định và mảng `epcs`. Khi có khác biệt, Phase 1 thắng.

Topic đề xuất:

```text
smartcheckout/{deviceId}/inventory
```

Payload tối thiểu:

```json
{
  "deviceId": "checkout01",
  "sessionId": "INV-0042",
  "seq": 3,
  "capturedAt": "2026-10-10T07:15:00Z",
  "complete": true,
  "source": "wokwi-basket",
  "tags": [
    { "epc": "E2000017221101441890A001" },
    { "epc": "E2000017221101441890A002" },
    { "epc": "E2000017221101441890B001" }
  ]
}
```

Payload không chứa giá hoặc dữ liệu sản phẩm đáng tin cậy. Node-RED phải tra cứu `epc -> sku`, sau đó `sku -> name/price` từ dữ liệu server-side.

Validator cần giới hạn kích thước payload, số tag tối đa, format EPC, độ dài `sessionId`, `seq` tăng dần và source allowlist. Cùng `sessionId + seq` phải là no-op; sequence cũ bị từ chối.

### Data model

Nên tách hai lớp:

```json
{
  "tagRegistry": {
    "E2000017221101441890A001": "TSHIRT-WHITE-M",
    "E2000017221101441890A002": "TSHIRT-WHITE-M"
  },
  "products": {
    "TSHIRT-WHITE-M": {
      "name": "Ao thun trang size M",
      "price": 199000
    }
  }
}
```

Cart cần giữ cả tập tag đang hiện diện và các line đã aggregate theo SKU. Không dùng thời gian 2 giây để quyết định một tag có được tính lại hay không.

### Middleware semantics

Thêm hàm thuần `applyInventorySnapshot()` thay vì lặp `applyScan()` cho từng tag:

1. Validate toàn bộ snapshot.
2. Deduplicate EPC trong payload.
3. Tra cứu tất cả EPC trong registry.
4. Nếu có tag lạ hoặc batch chưa hoàn chỉnh, phát một kết quả `NEEDS_ATTENTION`; không publish cart mới như một phiên sẵn sàng thanh toán.
5. Gom các EPC hợp lệ theo SKU.
6. Atomically replace/reconcile giỏ theo snapshot mới.
7. Publish một cart projection và một display/result tổng hợp.

State machine đề xuất:

```text
IDLE
  -> STABILIZING
  -> READY_TO_PAY
  -> CHECKOUT
  -> SUCCESS
  -> IDLE

STABILIZING
  -> NEEDS_ATTENTION
  -> RESCAN
```

Chỉ `READY_TO_PAY` mới cho checkout. IR có thể khởi động session hoặc báo có vật nhưng không có tag; IR không phải bằng chứng đã đọc đủ sản phẩm.

### Wokwi interaction

Phương án KISS:

- Một nút `READ BASKET` bắt đầu session.
- Một tập switch/preset đại diện các tag đang nằm trong vùng đọc.
- Firmware/adapter đóng gói danh sách được chọn thành một snapshot và publish qua MQTT.
- LCD hiển thị trạng thái như `READING TAGS` (thông điệp thiết bị, không phải domain state), `5 ITEMS`, `TOTAL 627K`, `UNKNOWN TAG` hoặc `CHECKOUT OK`.

Custom Wokwi UART chip có thể gần adapter phần cứng hơn nhưng không cần thiết cho bản đầu. Điều quan trọng là một thao tác hiển thị trong Wokwi phải tạo được event đi xuyên đủ bốn tầng.

Luồng MFRC522 `/rfid` cũ được giữ ở chế độ fallback. Hai ingestion path phải có mode rõ ràng để cùng một thao tác vật lý không bị double-count.

## Thiết kế dashboard

Dashboard hiện tại có đủ widget kỹ thuật nhưng chưa có hierarchy cho trải nghiệm checkout hàng loạt. Nên dùng FlowFuse Dashboard 2.0 cùng `ui-template`, không thêm frontend framework mới.

### Customer/checkout view

- Header lớn theo trạng thái: `Đặt toàn bộ sản phẩm vào khay`, `Đang đọc`, `Đã nhận 5 món`, `Cần hỗ trợ`.
- Cart là nội dung chính, có ảnh/tên nếu sẵn có, quantity, unit price và subtotal.
- Tổng tiền nổi bật và một nút chính `Xác nhận thanh toán`.
- Nút phụ `Quét lại`; `Xóa giỏ` không đặt cạnh CTA chính.
- Disable checkout trong `STABILIZING` hoặc `NEEDS_ATTENTION`.
- Success screen rõ ràng với order ID/receipt, sau đó trở về trạng thái chờ.

### Staff/diagnostics view

- Device/middleware/MQTT health.
- Session ID, tag count, unknown EPC và stale/partial warnings.
- Event log, ping, beep, reset và clear.
- Order history, revenue và Telegram status từ `main`.

Status không chỉ dựa vào màu; dùng icon + text, focus rõ, target tối thiểu 44 px và hướng dẫn phục hồi cụ thể.

## Chiến lược chuyển đổi

Đây là architectural feature mới, không phải chỉnh CSS hoặc thêm một rule nhỏ.

1. Giữ nguyên `week-03` đến `week-10` làm lịch sử báo cáo.
2. Tạo nhánh mới từ `main`, tên đã chốt là `redesign/uniqlo-wokwi-bulk-checkout`, để tận dụng R4-R6, E2E, order history và Telegram.
3. Bổ sung `inventory` contract song song với `/rfid`; chưa xóa legacy path.
4. Thêm tag registry, `applyInventorySnapshot()` và unit tests trước khi sửa dashboard.
5. Thêm Wokwi basket adapter và black-box MQTT/E2E evidence.
6. Redesign hai dashboard view sau khi contract ổn định.
7. Ghi rõ scope pivot đến từ phản hồi giảng viên trong tài liệu final/report hiện hành; giữ các báo cáo tuần và nhánh tuần làm lịch sử bất biến.

Không rewrite hoặc force-push các nhánh tuần nếu chưa có quyết định riêng của nhóm. Lưu ý độc lập: `main` hiện vẫn thiếu một số deliverable W10 như report/slides/checklist/Q&A/work-log; redesign không được làm che mất rủi ro chấm điểm này.

## Tiêu chí nghiệm thu

| Test | Kết quả bắt buộc |
|---|---|
| Một basket có 5 EPC | Dashboard hiển thị đúng 5 món trong khoảng 2 giây ở simulation; E2E không quá 4 giây |
| Hai EPC cùng SKU | Một product line với `qty = 2` |
| Replay cùng snapshot | Cart và total không đổi |
| Snapshot mới thiếu một EPC | Quantity/total giảm đúng |
| Snapshot thêm một EPC | Quantity/total tăng đúng |
| EPC lạ | Checkout bị khóa, hiển thị tag cần xử lý và nút rescan |
| `seq` cũ hoặc duplicate | Bị từ chối/no-op theo contract, không phát thêm receipt |
| Partial/unstable read | Không chuyển sang `READY_TO_PAY` |
| Confirm hợp lệ | Đúng một checkout event, một receipt, session đóng và có downlink |
| Legacy MFRC522 | Single-tag fallback vẫn qua regression test |

Bằng chứng nên commit gồm unit test, MQTT black-box test, Wokwi serial/MQTT log, screenshot các state dashboard và limitation statement rằng chưa chứng minh UHF RF/anti-collision thật.

## Rủi ro và kiểm định đa góc nhìn

### Kết quả `ak-predict`

**Verdict ban đầu: GO WITH CAUTION. Quyết định sau tư vấn: GO.** Tất cả góc nhìn đồng ý giữ stack và thay input semantics; điều kiện từng có thể đảo lựa chọn kỹ thuật đã được giải quyết khi người dùng xác nhận giảng viên chấp nhận Wokwi và không yêu cầu phần cứng.

| Góc nhìn | Kết luận chính |
|---|---|
| Architect | Thêm adapter + snapshot contract ít coupling hơn viết lại hệ thống; cart reconcile phải nguyên tử |
| Security | Không tin SKU/price từ device; validate schema, payload size, sequence và device/session identity |
| Performance | Snapshot 5-20 tag phù hợp, nhưng cần kiểm soát buffer/chunking và chỉ publish một cart result |
| UX | Người dùng cần state đọc rõ, checkout bị khóa khi chưa ổn định và lỗi phải có đường phục hồi |
| Devil's advocate | Rủi ro scope phần cứng đã đóng; còn phải ngăn báo cáo gọi nhầm snapshot Wokwi là proof RF |

### Risk register

| Rủi ro | Mức | Dấu hiệu sớm | Giảm thiểu |
|---|---|---|---|
| Nhóm gọi sai là RC522 bulk read | High | Slide/demo mô tả "đồng thời" từ MFRC522 | Dùng thuật ngữ UHF-result emulator và limitation statement |
| Replay làm double-count | High | Cùng batch tăng qty | Set semantics, `sessionId + seq`, idempotency tests |
| Partial/missed read cho tổng sai | High | Tag count dao động nhưng checkout vẫn bật | Stabilization window, `complete`, rescan và block checkout |
| Unknown EPC vẫn hủy timer | Medium | Vật lạ làm session có vẻ thành công | Chỉ cancel timer sau complete validated inventory |
| Payload vượt MQTT buffer | Medium | Publish fail hoặc JSON bị truncate | Bounded tag count, tăng buffer hoặc chunk contract |
| Hai input path double-count | Medium | `/rfid` và `/inventory` cùng active | Mode gate hoặc adapter hóa single tag thành một contract thống nhất |

## Quyết định đã chốt

1. Wokwi mô phỏng **output của một UHF inventory session** là đủ; không làm UHF reader thật.
2. Demo dùng sáu selector, tối đa 16 EPC trên wire, với trần latency E2E 4000 ms.
3. Một EPC lạ chặn toàn bộ checkout và yêu cầu đọc lại; không cho customer bỏ qua.
4. Hai chu kỳ của cùng tập EPC trong tối đa năm giây mới được coi là ổn định.
5. Giữ nguyên các nhánh tuần làm lịch sử; phát triển trên `redesign/uniqlo-wokwi-bulk-checkout`.

## Nguồn tham khảo

### Nguồn bên ngoài

- Fast Retailing annual report 2019: https://www.fastretailing.com/eng/ir/library/pdf/ar2019_en.pdf
- UNIQLO customer guidance mentioning the RFID area: https://faq-us.uniqlo.com/articles/en_US/FAQ/Alterations-for-In-Store-Purchases/
- GS1 UHF Air Interface Protocol: https://www.gs1.org/standards/rfid/uhf-air-interface-protocol
- GS1 RFID guidelines: https://www.gs1.org/standards/rfid/guidelines
- Impinj automated checkout overview: https://www.impinj.com/solutions/automated-checkout
- NXP MFRC522 product page: https://www.nxp.com/products/rfid-nfc/nfc-hf/nfc-readers/standard-performance-mifare-and-ntag-frontend%3AMFRC52202HN1
- Wokwi MFRC522 documentation: https://docs.wokwi.com/parts/board-mfrc522
- M5Stack UHF RFID Unit: https://docs.m5stack.com/en/unit/Unit_UHF-RFID
- SparkFun Simultaneous RFID Reader M6E Nano: https://www.sparkfun.com/sparkfun-simultaneous-rfid-reader-m6e-nano.html

### Nguồn nội bộ

- `Danh_sach_58_de_tai_IoT_Ke_hoach_10_tuan_60h.xlsx`
- `Huong_dan_de_tai_51_Smart_Checkout.md`
- `plans/reports/scout-260921-1517-baseline-and-requirements.md`
- `plans/260921-0822-smart-checkout-final/plan.md`
- `firmware/src/main.cpp`
- `firmware/src/mqtt_link.cpp`
- `middleware/node-red/data/lib/checkout-core.cjs`
- `middleware/node-red/data/products.json`
- `docs/dashboard.md`
- `tests/e2e/assert-e2e-log.mjs`
