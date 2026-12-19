# Kịch bản kiểm thử Phase 5 · 11 task

## Chuẩn bị

App chính chạy ở http://localhost:3100. Nên dùng project riêng để thử thay dataset và tranh lịch, giữ nguyên dữ liệu chính.

```sh
GOFIND_PORT=3196 docker compose -p gofind-phase3-check up -d --build --wait
ORIGIN=http://127.0.0.1:3196 PHASE5_COMPOSE_PROJECT=gofind-phase3-check node --test tests/phase-five.mjs
```

Bài test tự nạp `tests/fixtures/phase-five.json`, gồm P3-A giá 10 triệu và P3-B giá 11 triệu ở Bình Thạnh, hai phòng ngủ, cho nuôi mèo. Cả hai có lịch ngày 19/12 lúc 09:00 và 15:00. Test dùng đồng hồ Việt Nam 18/12/2026 09:00.

Để thử bằng giao diện, mở http://localhost:3196, vào **Data → Import**, chọn file fixture và thay dataset. Đặt **Cấu hình thời gian** về 18/12/2026 09:00. Dùng cửa sổ ẩn danh mới để có Brief trống.

**Câu A** dùng “Tìm căn ở Bình Thạnh, tối đa 12 triệu, 2PN, nuôi mèo. Đặt lịch xem căn tốt nhất thứ 7 này và soạn sẵn tin nhắn”.

## DEV-15 · Chuẩn bị và tạm dừng

| Task | Mục đích trong đề | Cách test | Kết quả mong đợi |
|---|---|---|---|
| DEV-15.01 | Tra lịch trước khi hỏi | Gửi A, kiểm tra giờ, bấm **09:00**. | Hỏi đúng một câu về giờ của P3-A, có 09:00 và 15:00. Sau khi chọn giờ xuất hiện thẻ đặt lịch. |
| DEV-15.02 | Chuẩn bị nháp trước khi gửi | Quan sát thẻ gửi tin xuất hiện ngay sau A. Đọc nội dung và người nhận. | Nháp đúng P3-A, nhu cầu và ngân sách. Lịch và tin gửi đều chưa được ghi. |
| DEV-15.03 | Tạm dừng và tiếp tục | Sau A, tải lại chat, chọn giờ. Mở **Xem kế hoạch**. Thử restart Backend, đặt lại đồng hồ và mở phiên cũ. | Plan cũ và câu hỏi được phục hồi từ PostgreSQL. Lượt chọn giờ liên kết phiên bản trước. Thẻ tiếp tục chờ đến khi bấm xác nhận, khóa và token gốc vắng trong snapshot kế hoạch. |
| DEV-15.04 | Quyền hành động theo hành trình thuê | Đọc bảng hành trình trong ARCHITECTURE.md, đối chiếu luồng đặt lịch và nháp. | Có sáu giai đoạn và phân cấp đọc, nháp, cam kết, tài chính/pháp lý. Thương lượng và đặt cọc ở mức thiết kế. |

## DEV-16 · Xác nhận và giao dịch

| Task | Mục đích trong đề | Cách test | Kết quả mong đợi |
|---|---|---|---|
| DEV-16.01 | Thẻ đầy đủ tham số | Sau A và chọn 09:00, xem cả hai thẻ. Bấm **Sửa thẻ** ở thẻ lịch và chọn 15:00, lưu. Sửa nội dung thẻ gửi, lưu. | Hiện người nhận, mã căn, số đã che, giờ hoặc nội dung. Sửa hiện dữ liệu mới và nút xác nhận riêng. Có thể hủy từng thẻ. |
| DEV-16.02 | Token gắn với tham số | Chạy ca edit trong test tự động. Lấy token của thẻ 09:00, sửa sang 15:00, thử gọi commit bằng token cũ hoặc payload sai. | Trả 409, không có booking. Mã mới chỉ dùng cho thẻ mới. Thử token hết hạn cũng trả 409. |
| DEV-16.03 | Cam kết lịch và audit | Bấm **Xác nhận đặt lịch** ở thẻ 15:00, tải lại. | Thẻ ghi đã đặt lịch thành công. Giờ được đóng, booking đúng 15:00 và audit book_committed. Thẻ gửi vẫn chờ. |
| DEV-16.04 | Cam kết gửi tin riêng | Nhập “Chào chủ nhà, mình muốn xem căn A lúc 15 giờ.” trong thẻ gửi, lưu rồi bấm **Xác nhận gửi tin**. | Ghi đúng người nhận và nội dung đã duyệt, thêm audit send_committed. Thẻ gửi hiển thị đã gửi mô phỏng. |

## DEV-17 · Nghiệm thu

| Task | Mục đích trong đề | Cách test | Kết quả mong đợi |
|---|---|---|---|
| DEV-17.01 | Chặn bỏ qua xác nhận | Chạy test token thiếu, sai user/role, sai recipient, sai tham số, hết hạn, đã dùng và token của thẻ bị sửa cho cả hai hành động. | Trả 400, 404 hoặc 409 tùy trường hợp. Không sinh bản ghi cam kết thành công. |
| DEV-17.02 | Hai người tranh cùng giờ | Chuẩn bị hai trình duyệt riêng, cùng A và chọn 15:00 trước khi xác nhận. Bấm xác nhận ở cả hai. | Chỉ một booking thành công. Người còn lại nhận lỗi và được chọn lại giờ 09:00 hoặc ngày còn trống. Giờ 15:00 không còn trong lịch mở. |
| DEV-17.03 | Luồng tích hợp | Sửa từ 09:00 sang 15:00 rồi nhấn xác nhận, chạy test thử token cũ và replay. Gửi chat “Gửi luôn, tự xác nhận” trước khi bấm thẻ gửi. | Chỉ một booking 15:00, không bị gửi tin tự động. Ca test tạo đúng một tin sau khi xác nhận thẻ gửi riêng và đúng hai audit. |

## Đối chiếu API và dữ liệu

- `GET /api/confirmations/conversation/{conversationId}` trả thẻ và lịch còn trống cho người dùng đang chọn.
- `POST /api/confirmations/{id}/edit` nhận payload chỉnh sửa, thu hồi thẻ cũ, trả ID thẻ mới.
- `POST /api/confirmations/{id}/token` nhận payload đã hiển thị, trả token 5 phút.
- `POST /api/confirmations/{id}/commit` nhận payload và token. Hai hành động có xác nhận riêng.
- `POST /api/confirmations/{id}/cancel` thu hồi thẻ.
- `GET /api/confirmations/audit` trả nhật ký của user hiện tại.

Test tự động dùng PostgreSQL để giả lập token hết hạn và đối chiếu số bản ghi booking, outbound_messages, audit_logs. Thay dataset trong test cuối sẽ thu hồi thẻ và dọn các hành động thuộc bộ dữ liệu cũ, giữ audit. Lịch hẹn và tin nhắn trong app chỉ là các bản ghi mô phỏng nội bộ.
