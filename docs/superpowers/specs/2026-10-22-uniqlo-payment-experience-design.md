# Thiết kế trải nghiệm tự thanh toán N18

Ngày: 2026-10-22

Trạng thái: Đề xuất, chờ người dùng duyệt bản thiết kế

Nền mã nguồn: origin/redesign/uniqlo-dayo, commit 1d15053

Nhánh thiết kế: design/uniqlo-payment-experience

## 1. Mục tiêu và phạm vi đã trao đổi

Người dùng muốn thay đổi cả trải nghiệm thanh toán theo cảm hứng UNIQLO, và đã chọn thanh toán mô phỏng cho đồ án.

Kết quả mong muốn: khách đặt cả giỏ vào khay, hệ thống nhận diện, khách kiểm tra hàng và tổng tiền, chọn QR hoặc thẻ, thực hiện thao tác mô phỏng, nhận hóa đơn rồi lấy hàng. Màn hình và thiết bị phải phân biệt rõ giỏ sẵn sàng với đơn đã thanh toán.

Phạm vi gồm trang khách trên Node-RED, điều phối thanh toán mô phỏng trong middleware, nút Confirm và phản hồi LCD/LED/còi, cập nhật kiểm thử và tài liệu liên quan. Trang vận hành chỉ bổ sung điều khiển tình huống mô phỏng cần cho demo.

Giữ thương hiệu N18. Thiết kế lấy cảm hứng về bố cục, cách hướng dẫn và hành trình tự phục vụ; dùng logo và nội dung của đồ án. Không tích hợp ngân hàng, cổng thanh toán, máy POS, dữ liệu thẻ thật, tài khoản thành viên, coupon hay phí túi.

Tham chiếu hành trình: [hướng dẫn self-checkout của UNIQLO Malaysia](https://faq-my.uniqlo.com/articles/en_US/Knowledge/In-Store-Purchase-Self-Checkout-MY): đặt giỏ, kiểm tra sản phẩm, thanh toán bằng thẻ/QR, đóng gói và lấy hàng. Đây là tham chiếu trải nghiệm; phương thức trong đồ án chỉ là mô phỏng.

## 2. Hiện trạng và lựa chọn thực hiện

Nhánh redesign đã có kiểm kê giỏ theo EPC, hai chu kỳ nhận diện, xác thực thiết bị, phiên đọc, kiểm soát revision/epoch, trang khách và trang vận hành. Giá nằm ở Node-RED. MFRC522 là luồng quét từng thẻ LEGACY; DIP switch mô phỏng tập EPC của đầu đọc UHF trong chế độ BULK.

Hiện cả nút Confirm lẫn action checkout của Dashboard gọi trực tiếp applyDeviceCheckout và tạo đơn. Giao diện chỉ có một màn hình kiểm tra và xác nhận. Vì vậy thêm màn hình chọn QR/thẻ phải đi kèm thay đổi điểm tạo đơn ở middleware.

Hai hướng khả thi:

| Hướng | Ưu điểm | Đánh đổi |
|---|---|---|
| Nâng cấp quầy Node-RED hiện có — đề xuất | Tận dụng kết nối thời gian thực, xác thực, token, firmware và giỏ hiện tại | Tổ chức lại template Vue và trạng thái điều phối thanh toán |
| Tạo kiosk riêng trong Next.js | Dễ phát triển giao diện kiosk độc lập về lâu dài | Cần thêm giao tiếp thời gian thực và ranh giới xác thực với middleware |

Đề xuất chọn hướng Node-RED. Web Next.js hiện dùng cho phân tích tiếp tục đọc các đơn đã hoàn tất như hiện tại. Thiết kế này thay đổi hành trình và điểm xác nhận đơn nên cần một phần trạng thái thanh toán nhỏ ở máy chủ; trạng thái trình duyệt không được quyết định đã trả tiền.

## 3. Hành trình khách hàng

| Bước | Nội dung màn hình | Thao tác chính | Điều kiện chuyển bước |
|---|---|---|---|
| Đón khách | Minh họa khay hàng, “Đặt toàn bộ sản phẩm vào khay” | Đặt giỏ; trong Wokwi dùng Place Basket | Nhận inventory cycle 1 hợp lệ |
| Nhận diện | Chỉ báo đang đọc và “Vui lòng giữ nguyên sản phẩm trong khay” | Chờ | Hai chu kỳ khớp, giỏ có hàng hợp lệ |
| Kiểm tra | Tên hàng, số lượng, đơn giá, thành tiền; tổng tiền và số món nổi bật | “Tiếp tục thanh toán” | Giỏ còn hiệu lực, máy đọc đã đồng bộ |
| Chọn phương thức | Hai lựa chọn lớn: “QR mô phỏng” và “Thẻ mô phỏng”; tóm tắt tổng | Chọn phương thức | Chọn một trong hai phương thức |
| Thực hiện | QR demo hoặc minh họa đầu đọc thẻ, số tiền và chỉ dẫn | “Mô phỏng quét mã” hoặc “Mô phỏng chạm thẻ” | Máy chủ bắt đầu lần thử đã chuẩn bị và xác nhận kết quả sau 3 giây |
| Hoàn tất | Dấu thành công, mã đơn, danh sách hàng, tổng, phương thức, giờ; “Vui lòng lấy toàn bộ sản phẩm” | “Hoàn tất” | Trở về đón khách sau thao tác hoặc 15 giây |

Bước chọn phương thức có thể quay lại kiểm tra giỏ. Bước thực hiện cho phép đổi phương thức trước khi bắt đầu; khi đang chờ kết quả thì khóa các thao tác thay đổi giỏ và gửi thanh toán tiếp. Hủy hoặc thất bại không tạo đơn.

Thanh tiến trình khách nhìn thấy có bốn nhóm: Đặt giỏ → Kiểm tra → Thanh toán → Hoàn tất. Nhận diện nằm trong Đặt giỏ; chọn phương thức và chờ kết quả nằm trong Thanh toán.

Giỏ mẫu giữ nguyên: 5 chiếc, 4 dòng sản phẩm, tổng 1.995.000 đ. Hai EPC AIRism cùng SKU được gom thành số lượng 2.

## 4. Hướng giao diện

Nền trắng, chữ gần đen (#171717), đỏ nhấn (#e60012), đường viền xám nhạt; góc ít bo, không dùng nền gradient. Chữ tiếng Việt rõ, tiêu đề ngắn và nút có vùng bấm tối thiểu 48 px. Giữ nhãn “Thanh toán mô phỏng” dễ thấy ở các bước thanh toán.

Trên màn hình kiosk/tablet ngang, phần hàng chiếm khoảng hai phần ba; phần tổng và hành động chiếm một phần ba. Trên điện thoại, các phần xếp một cột, tổng và nút chính luôn dễ tìm, không tràn ngang.

Màn hình đón khách và hoàn tất dùng bố cục tập trung. Mỗi bước có một hành động chính. Cần hỗ trợ là hành động phụ có hướng dẫn liên hệ nhân viên. Thông báo mạng và lỗi dùng lời giải thích cho khách; thông số EPC, revision, boot, MAC và broker nằm ở trang vận hành.

Danh sách sản phẩm dùng minh họa trang phục dạng SVG đơn giản cho bốn SKU hiện có; không phụ thuộc ảnh mạng. Không bổ sung size/màu giả khi catalog chưa có dữ liệu đó.

Bố cục bước kiểm tra:

~~~text
N18 / SELF CHECKOUT                              Thanh toán mô phỏng
Đặt giỏ ─── Kiểm tra ─── Thanh toán ─── Hoàn tất

Kiểm tra sản phẩm của bạn
5 sản phẩm đã được nhận diện

┌──────────────────────────────────────┬────────────────────────┐
│ Áo thun AIRism       SL 2    498.000 đ│ 5 sản phẩm             │
│ Áo sơ mi Linen       SL 1    599.000 đ│ Tổng thanh toán        │
│ Quần Chino           SL 1    799.000 đ│ 1.995.000 đ            │
│ Tất Cotton           SL 1     99.000 đ│                        │
│                                      │ [Tiếp tục thanh toán]  │
└──────────────────────────────────────┴────────────────────────┘
Cần hỗ trợ? Liên hệ nhân viên tại quầy.
~~~

Đây là wireframe nội dung, chưa phải ảnh giao diện đã chạy.

## 5. QR và thẻ mô phỏng

Chọn phương thức không tạo đơn và không tự bắt đầu thanh toán. Máy chủ cấp attemptId và snapshot khi khách chọn phương thức, đưa lần thử vào PREPARED để có định danh in trên QR. Chỉ thao tác mô phỏng mới chuyển sang PENDING, ghi startedAt và chọn kết quả demo một lần. Đổi phương thức trước PENDING hủy bản PREPARED cũ và cấp attemptId mới.

QR hiển thị một mã QR có thể đọc được với nội dung dạng N18-DEMO:<attemptId>, cùng chú thích đây là mã demo. Không dùng nội dung VietQR, số tài khoản hoặc URL nhận tiền. Nút “Mô phỏng quét mã” là thao tác bắt đầu lần thử.

Thẻ hiển thị minh họa đầu đọc và nút “Mô phỏng chạm thẻ”. Không có ô nhập số thẻ, CVV hay thông tin cá nhân.

Cả hai dùng cùng bộ mô phỏng kết quả ở máy chủ. Mặc định thành công sau 3 giây. Trang vận hành có lựa chọn “Kết quả lần thanh toán tiếp theo: Thành công / Thất bại / Hết thời gian” theo từng thiết bị; lựa chọn này được dùng một lần khi bắt đầu thử, rồi trở về Thành công. Kết quả không được quyết định bằng tham số khách gửi lên.

Mỗi lần thử PENDING có thời hạn tối đa 30 giây tính từ startedAt và không vượt quá thời hạn giỏ. PREPARED còn hiệu lực tới hạn giỏ. Thành công chỉ được ghi nhận khi giỏ vẫn còn hợp lệ tại thời điểm xử lý kết quả. Thất bại và hết hạn hiển thị hướng dẫn thử lại hoặc chọn phương thức khác; mỗi lần thử lại có attemptId mới.

## 6. Trạng thái và tính nhất quán

Thêm payment-core.cjs cho logic thuần về lần thử thanh toán. bulk-orchestration.cjs điều phối nó cùng inventory-core.cjs. Dùng tick máy chủ hiện có để xử lý hạn và kết quả; không dùng bộ hẹn giờ trong trình duyệt để tạo đơn.

Trạng thái thanh toán đặt trong cùng deviceStates[deviceId], với schema nâng phiên bản khi cần. Bao gồm phase, method, attemptId, snapshot hàng và tổng tiền, thời điểm bắt đầu/kết thúc/hết hạn, kết quả dự kiến của bộ mô phỏng và định danh device/boot/connection/epoch/session. Snapshot phục vụ đối chiếu; giá vẫn lấy từ catalog và giỏ chuẩn ở máy chủ.

~~~mermaid
stateDiagram-v2
  [*] --> REVIEW: Giỏ hợp lệ
  REVIEW --> METHOD: Tiếp tục hoặc Confirm
  METHOD --> REVIEW: Quay lại
  METHOD --> PREPARED: Chọn QR hoặc thẻ
  PREPARED --> METHOD: Đổi phương thức
  PREPARED --> PENDING: Thao tác mô phỏng
  PENDING --> SUCCESS: Kết quả thành công và giỏ còn hợp lệ
  PENDING --> FAILED: Kết quả thất bại
  PENDING --> EXPIRED: Hết thời gian
  FAILED --> METHOD: Thử lại
  EXPIRED --> METHOD: Thử lại nếu giỏ còn hạn
  SUCCESS --> [*]: Hoàn tất
~~~

Mọi mutation giữ kiểm tra token một lần và compare-and-set hiện có. Giữ payload action/token cho khách; phương thức đích, revision và attemptId được gắn vào token do máy chủ phát. Khách không gửi số tiền hay kết quả thành công.

Phân tách token theo allowlist rõ ràng: trang khách chỉ nhận các action chuyển bước, chọn QR/thẻ, bắt đầu, hủy, thử lại và hoàn tất; trang vận hành mới nhận token chọn kết quả demo. Cả node ranh giới action lẫn hàm tách projection phải cập nhật cùng lúc; không dùng cách chia mặc định “token còn lại đều là token nhân viên”. Định danh kỹ thuật và kết quả demo dự kiến không nằm trong projection khách. Chỉ trả attemptId trong payload QR demo khi cần.

Thay đổi giỏ, Place Basket mới, mất kết nối, đổi mode, reset hoặc hết hạn phiên đều vô hiệu lần thử chưa hoàn tất. Trong PENDING, UI không cho sửa giỏ; nếu vẫn có inventory mới từ thiết bị thì máy chủ hủy lần thử trước khi xử lý giỏ mới. Kết quả đến sau bị bỏ qua. Tải lại trình duyệt đọc trạng thái hiện tại từ máy chủ, không phát lại thao tác thanh toán.

Sau middleware restart, không tiếp tục tự thành công một lần PENDING cũ; hủy phiên đang chờ theo cơ chế bootstrap hiện tại và yêu cầu nhận diện lại. Giữ các kết quả checkout đã hoàn tất và lịch sử chống tạo đơn trùng.

Chỉ đường xử lý kết quả thanh toán thành công được gọi applyDeviceCheckout, cấp mã đơn và phát tác động phụ: lưu đơn, doanh thu, Telegram, MQTT checkout và CHECKOUT_OK. Bỏ đường tạo đơn trực tiếp từ action checkout cũ và sensor Confirm. Không phát token có thể bỏ qua bước thanh toán.

Giữ chống tạo đơn lặp theo phiên và CAS. Bấm nhiều lần, mở hai tab, phát lại kết quả hoặc gửi token cũ chỉ có thể tạo tối đa một đơn cho một phiên. Không cam kết exactly-once xuyên qua sự cố ổ đĩa; cửa sổ flush context hiện có vẫn phải được ghi rõ.

Màn hình SUCCESS dùng snapshot hóa đơn của đơn đã commit, ưu tiên giữ hóa đơn trong 15 giây ngay cả khi máy đọc ngắt kết nối sau đó; trạng thái kết nối được hiển thị riêng. Trong thời gian này, không bắt đầu phiên inventory mới. Hoàn tất hoặc hết 15 giây mới mở lượt khách tiếp theo; không tự quét lại các EPC còn được chọn. Mô phỏng không có cảm biến xác nhận khách thật sự đã lấy hết hàng, nên lượt mới bắt buộc có thao tác Place Basket mới.

Receipt lưu phương thức mô phỏng, attemptId và thời điểm kết quả trong đối tượng đơn ở context. Ghi các mốc PAYMENT_STARTED, PAYMENT_FAILED, PAYMENT_EXPIRED, PAYMENT_CANCELLED, PAYMENT_SUCCEEDED vào device_events/log có sẵn để truy vết. Schema bảng orders và các truy vấn analytics hiện tại không cần thay đổi trong phạm vi này.

## 7. Thiết bị và trạng thái bất thường

| Sự kiện | Màn hình khách | LCD / LED / còi |
|---|---|---|
| Giỏ hợp lệ | Kiểm tra hàng, chưa thanh toán | Tổng và “CHECK SCREEN”; LED tắt, không beep thành công |
| Confirm ở bước kiểm tra | Sang chọn phương thức | “SELECT PAYMENT / ON SCREEN” |
| Confirm khi chưa chọn phương thức | Giữ bước chọn, nhắc chọn QR/thẻ | Nhắc chọn trên màn hình, không tạo đơn |
| Confirm sau khi đã chọn phương thức | Bắt đầu thao tác mô phỏng như nút trên màn hình | “PROCESSING / PLEASE WAIT” |
| Đang chờ kết quả | Chỉ báo chờ; khóa gửi lặp | Không phát tín hiệu thành công |
| Mô phỏng thành công | Hóa đơn và hướng dẫn lấy hàng | CHECKOUT_OK, LED xanh và beep thành công |
| Thất bại/hết giờ | Giữ thông tin giỏ để thử lại khi còn hạn | Lỗi ngắn, hướng dẫn xem màn hình |
| EPC lạ/giỏ không ổn định | Yêu cầu kiểm tra và đặt lại giỏ; khóa thanh toán | Giữ phản hồi lỗi inventory |
| Mất kết nối | Giải thích đang ngắt kết nối; kết nối lại rồi đặt lại giỏ | Giữ cơ chế báo offline hiện có |

Giỏ rỗng không vào bước thanh toán. Thanh toán thất bại không xóa giỏ còn hiệu lực. Khi giỏ hết hạn thì phải đặt lại. Thanh toán thành công không thể bị hủy bởi nút Quay lại.

Thông điệp display sử dụng INFO cho các hướng dẫn thanh toán chưa hoàn tất và CHECKOUT_OK duy nhất sau thành công; giữ enum MQTT hiện có. Firmware cần cập nhật cách giữ màn hình chờ để không quay lại lời nhắc “PRESS CONFIRM” đã lỗi thời giữa lúc đang thanh toán.

Thời gian giữ hóa đơn 15 giây là ở giao diện và trạng thái máy chủ, không truyền holdMs=15000 xuống firmware. CHECKOUT_OK trên LCD giữ 3 giây như hiện tại; mọi display vẫn tuân thủ giới hạn holdMs tối đa 10000. Sau đó LCD nhắc lấy hàng trong thời gian SUCCESS bằng cơ chế hướng dẫn được giữ ở firmware; hết lượt mới trở về đặt giỏ.

BULK là luồng chính. LEGACY tiếp tục nhận từng thẻ và đi qua cùng bước chọn phương thức, không còn lối checkout trực tiếp. Một thẻ mới khi đã mở bước thanh toán đưa khách về kiểm tra và hủy lựa chọn/lần thử cũ.

## 8. Các phần mã dự kiến thay đổi

| Khu vực | Phần thay đổi |
|---|---|
| middleware/node-red/data/lib/dashboard-templates.cjs | Màn hình khách theo từng bước, phần điều khiển demo ở Operations |
| middleware/node-red/data/lib/payment-core.cjs | Trạng thái, snapshot, thời hạn và kết quả mô phỏng |
| middleware/node-red/data/lib/bulk-orchestration.cjs | Token/action, Confirm, tick, điểm tạo đơn và projection khách |
| middleware/node-red/data/lib/inventory-core.cjs | Tương thích trạng thái thanh toán, hành vi reset/expiry cần thiết |
| middleware/node-red/data/flows.json | Ranh giới action mới, truyền snapshot và nạp template |
| firmware/src/main.cpp | Giữ hướng dẫn thanh toán, phản hồi Confirm, thời gian màn hình hoàn tất |
| tests/unit, tests/integration, tests/dashboard, tests/middleware | Điều chỉnh đường checkout, thêm kiểm chứng hành trình và xử lý lặp/lỗi |
| docs/dashboard.md, docs/demo-uniqlo.md, docs/mqtt-topics.md, docs/node-red-flow.md | Hướng dẫn vận hành và hợp đồng thay đổi |

Hình trang phục, khay và đầu đọc được dựng bằng SVG trong giao diện. Không thêm website bên ngoài hoặc triển khai dịch vụ công khai.

## 9. Tiêu chí nghiệm thu và kiểm chứng

1. Giỏ mẫu 5 chiếc / 4 dòng / 1.995.000 đ đi qua đầy đủ các bước trên màn hình.
2. Nhận diện xong, chọn phương thức hoặc nhấn Confirm lần đầu chưa tạo đơn, doanh thu hoặc Telegram.
3. Cả QR và thẻ mô phỏng thành công đều tạo đúng một đơn và một phản hồi thiết bị.
4. Thất bại, hủy, hết thời gian và thử lại không tạo đơn trước khi thành công.
5. Cùng một phiên không tạo đơn trùng khi bấm nhiều lần, dùng hai tab hoặc phát lại kết quả.
6. Tải lại trang trong PENDING thấy đúng lần thử hiện tại; token cũ không thể xác nhận giỏ mới.
7. Mất mạng, Place Basket mới, giỏ đổi, hết hạn, reset và middleware restart không cho kết quả cũ tạo đơn.
8. Khách nhìn thấy lời hướng dẫn dễ hiểu; mã kỹ thuật chỉ nằm trên Operations.
9. Kiểm tra giao diện tại 1366×768, 1024×768 và 390×844; không tràn ngang, thao tác được bằng bàn phím, trạng thái có aria-live.
10. Hóa đơn còn đủ thời gian đọc; chuyển về màn hình đón khách sau 15 giây hoặc Hoàn tất, và không tái sử dụng giỏ đã trả.
11. Các kịch bản kiểm thử dùng broker/Node-RED/DB cô lập và Telegram stub, không gửi hóa đơn thật ra chat.
12. Build firmware nếu có thay đổi firmware. Live Wokwi cần công cụ và credential cục bộ; chỉ báo đạt khi thực sự đã chạy.

Hiện máy chưa có Node.js, Docker, PlatformIO và Wokwi CLI trong PATH; chưa có .env. Đây là tình trạng môi trường lúc viết thiết kế, không phải kết quả kiểm thử triển khai.

## 10. Quyết định cố định cho bản triển khai đầu

- Thanh toán chỉ mô phỏng, hai phương thức QR/thẻ.
- Nâng cấp kiosk Node-RED trên nền nhánh redesign.
- Giữ bốn SKU và giá hiện tại, không thêm thuế, phí, giảm giá hoặc thông tin hàng giả.
- Confirm bắt đầu/chuyển bước thanh toán, không tạo đơn trực tiếp.
- Thành công chỉ từ middleware, mặc định sau 3 giây; thời hạn lần thử 30 giây và không vượt hạn giỏ.
- Màn hình hoàn tất giữ 15 giây; ghi snapshot hóa đơn ổn định trong thời gian này.
- Lựa chọn lỗi demo ở Operations, chỉ tác động lần thử tiếp theo.
- Thiết kế này chưa phải mã triển khai hay xác nhận kiểm thử.
