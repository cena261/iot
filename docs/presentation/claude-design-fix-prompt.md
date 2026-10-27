Sửa bộ slide "Smart Checkout · Báo cáo IoT N18" theo các điểm dưới đây. Giữ nguyên design system, màu sắc, bố cục chung và toàn bộ nội dung chữ không được nhắc tới. Chỉ thay đổi đúng những chỗ được liệt kê.

## 1. Slide 5 – Part 2: thay ảnh flow Node-RED (bắt buộc)

- Ảnh flow hiện tại là bản cũ của hệ thống. Thay bằng ảnh mới đính kèm: **`nodered-canonical-checkout.png`**.
- Đổi chú thích dưới ảnh thành: **"Flow Node-RED, tab Canonical checkout: các topic MQTT, trong đó có `auth`, cùng đổ vào một bước xử lý trạng thái"**.
- Ảnh mới tỉ lệ khoảng 1,6 : 1, chi tiết nhỏ. Nếu khung ảnh hiện tại quá hẹp:
  - nới khung cho ảnh lớn hơn;
  - giảm cỡ chữ hoặc bề rộng bảng 4 dịch vụ bên trái, sao cho cả hai vẫn đọc được.

## 2. Phụ lục A1: số tiền bị ngắt dòng (bắt buộc)

- Cột **Đơn giá** đang quá hẹp, nên `1.486.560` và `1.799.520` bị xuống dòng giữa số.
- Nới cột Đơn giá để mọi số tiền nằm trên **một dòng**. Lấy bớt bề rộng từ cột Model hoặc Thông số chính.
- Căn phải các số trong cột Đơn giá.

## 3. Phụ lục A2: cột SL bị ngắt

- Dòng P6 (Dây điện) có SL `3 m` đang bị tách thành 2 dòng. Nới cột **SL** vừa đủ để `3 m` nằm trên một dòng.

## 4. Slide 4 – Part 1 phần cứng: bản vẽ và bảng

- **Thay bản vẽ:** dùng ảnh mới **`enclosure-top-view.png`** (chỉ hình chiếu bằng của khoang đặt giỏ) thay cho bản vẽ đầy đủ hiện tại, vì bản cũ quá nhỏ để đọc. Cho ảnh lớn nhất có thể trong cột trái.
- **Chú thích ảnh:** "Hình chiếu bằng: khoang giỏ lót nhôm, anten UHF ở đáy (vít 1–4), hộp R200 (vít 5–6), cảm biến E18 ở thành trái".
- **Dòng "Cơ khí" bị dải số liệu đè.** Rút gọn ô "Linh kiện chính" thành: **"Thùng PP 570×380×210 mm, hộp điều khiển, băng keo nhôm, vít/đai ốc"**. Đảm bảo bảng không chạm dải 3 con số (35 · 3.986.080 đ · 22).

## 5. Slide 6 – Part 3: số liệu mâu thuẫn với slide 7

- Ảnh "Web phân tích, trang Tổng quan" ở slide 6 ghi *9.579.000 đ, 5 đơn hôm nay*. Ảnh bước 4 ở slide 7 ghi *3.990.000 đ, 2 đơn hôm nay*. Hai ảnh chụp ở hai thời điểm khác nhau.
- Ở slide 6, **cắt ảnh chỉ giữ phần biểu đồ "Doanh thu theo giờ"** cùng thanh menu bên trái. Bỏ hàng 4 thẻ số liệu ở trên, để không mâu thuẫn với slide 7.
- Giữ nguyên hai gạch đầu dòng Data management / Data analysis bên dưới.

## Kiểm tra sau khi sửa

- Không còn chữ hoặc số nào bị ngắt giữa chừng, nhất là trong các bảng phụ lục.
- Không có chữ nào bị đè hoặc tràn khỏi khung.
- Slide 5 hiển thị tab "Canonical checkout" và đọc được node `smartcheckout/+/auth`.
- Xuất lại cả PPTX và PDF.
