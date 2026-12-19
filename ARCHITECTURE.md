# Kiến trúc GoFind

## Phase 1 · Luồng đang chạy

```mermaid
sequenceDiagram
    actor U as Người thuê
    participant FE as React và Nginx
    participant BE as Backend NestJS
    participant DB as PostgreSQL
    participant AI as AI Service
    U->>FE: Nhập tin nhắn
    FE->>BE: POST /api/chat
    BE->>BE: Kiểm tra dữ liệu và lọc thông tin liên hệ
    BE->>DB: Đọc hội thoại của đúng người, tối đa 6 tin người dùng trước
    BE->>AI: POST /respond với dữ liệu đã lọc
    AI->>AI: LangGraph intake → compose
    AI-->>BE: mode mock và câu trả lời
    BE->>DB: Ghi cả hai tin nhắn trong một giao dịch
    BE-->>FE: conversationId, turn, mode, messages
    FE-->>U: Hiển thị phản hồi
```

Trình duyệt chỉ truy cập Nginx qua cổng loopback. Mạng Docker nội bộ chứa Backend, AI Service và PostgreSQL. Ở phase này AI Service không có đường ra Internet. Backend dùng cookie ngẫu nhiên HttpOnly để xác định phiên, lấy hash làm ID người dùng và kiểm tra quyền trước khi đọc hoặc ghi hội thoại. Mã hội thoại trong URL không cấp quyền đọc.

Giao dịch chỉ mở sau khi AI trả lời. Nếu AI lỗi, Backend trả 503 và không ghi nửa lượt chat. Ràng buộc duy nhất trên bộ conversation_id, turn và sender chặn hai lượt tranh cùng vị trí. Bên gửi bị trùng nhận 409.

## Phân quyền và luồng dự kiến

- Backend hiện được đọc và thêm user, hội thoại, tin nhắn, địa điểm, tin đăng và lịch xem. Prisma ánh xạ các bảng đang sử dụng. Migration SQL khởi tạo cả ba schema.
- AI Service có quyền trong ai và checkpoint, không được đọc business. Luồng mock xử lý trong RAM, chưa ghi checkpoint hay gọi model.
- Khi triển khai tìm nhà, AI Service gọi các công cụ đọc qua API nội bộ Backend. Dịch vụ dữ liệu kiểm tra quyền theo tin, tạo bản đã che thông tin riêng cho AI.
- Khi triển khai cam kết, chỉ Backend nhận yêu cầu xác nhận từ giao diện. Backend kiểm tra danh tính, tham số, hạn token và quyền trước khi gọi business.commit_action trong giao dịch. Công cụ AI chỉ chuẩn bị thẻ. Vai runtime hiện chưa có quyền chạy hàm này.

## Hợp đồng API

`GET /api/conversations` khởi tạo cookie nếu cần và trả danh sách hội thoại của trình duyệt theo hoạt động gần nhất. `GET /api/conversations/{id}` trả id và mảng messages theo lượt. `GET /api/health` kiểm tra kết nối PostgreSQL.

`POST /api/chat` nhận JSON có trường text dài 1–2.000 ký tự sau khi cắt khoảng trắng. Bỏ conversationId để tạo hội thoại, truyền lại UUID để nối lượt sau. Ví dụ yêu cầu và phản hồi 201 rút gọn

```json
{"text":"Tìm nhà ở Bình Thạnh"}
```
```json
{
  "conversationId":"e2b0200e-b8c2-4096-8619-73d9dd8fd60b",
  "turn":1,
  "mode":"mock",
  "messages":[
    {"id":"1f7e1afb-42c3-4ec3-902e-1067588a3b9a","sender":"user","turn":1,"text":"Tìm nhà ở Bình Thạnh"},
    {"id":"52694eb5-2dbf-4051-82d3-1222895f4758","sender":"assistant","turn":1,"text":"Bạn đang tìm nhà ở Bình Thạnh.\n\nBạn dự định chi tối đa bao nhiêu tiền thuê mỗi tháng?"}
  ]
}
```

Backend gọi nội bộ `POST /respond` với conversationId, turn, text và context gồm tối đa sáu chuỗi gần nhất theo thứ tự mới trước. Kết quả chỉ gồm mode và text. Lỗi đầu vào trả 400, hội thoại thiếu hoặc khác chủ trả 404. Ví dụ khi ngắt AI Service

```json
{"statusCode":503,"message":"Trợ lý đang bận. Bạn thử gửi lại nhé.","error":"Service Unavailable"}
```

## Dữ liệu dự kiến cho các phase sau

Các trường minh họa dưới đây chưa được trả trong Phase 1. userId do Backend xác định. conversationId định danh hội thoại, turn đếm từ 1 trong hội thoại. runId định danh đợt đánh giá và taskId là mã giám khảo chọn, có thể kéo dài qua nhiều lượt. Mỗi bước thuộc một phiên bản plan.

```json
{
  "runId":"run-01",
  "taskId":"T1",
  "listings":[{"id":"L001","title":"Căn hộ 2PN","priceVnd":11500000}],
  "question":{"text":"Bạn muốn xem lúc nào?","choices":[{"label":"09:00","slotId":"S01"}]},
  "plan":{"version":1,"subtasks":[{"id":"S1","status":"done","tokensUsed":0,"tokenBudget":0}]}
}
```

Sau khi chọn giờ, Backend trả thẻ riêng cho trình duyệt. Token thật không nằm trong lịch sử, checkpoint hoặc log. Chỉnh tham số sẽ yêu cầu thẻ mới.

```json
{"confirmation":{"action":"book","listingId":"L001","ownerId":"U045","slotId":"S01","startAt":"2026-12-19T09:00:00+07:00","token":"<một lần>"}}
```

## Nhập thêm dữ liệu (DEV-04.03)

Backend kiểm tra toàn bộ JSON với schema chung trước khi mở transaction. Transaction lấy advisory lock của dataset để các lượt nhập chạy tuần tự. ID địa điểm hoặc tin đã có được bỏ qua. Chủ tin được tạo nếu chưa tồn tại, tin mới và lịch xem của chúng được ghi trong cùng transaction. Lỗi ghi dữ liệu làm rollback toàn bộ. Phản hồi chỉ có số lượng bản ghi, không chứa nội dung liên hệ hay mô tả.

Migration 002 cấp SELECT và INSERT cho ba bảng dữ liệu thuộc business. Tài khoản AI Service vẫn bị giới hạn vào schema ai và checkpoint. Một service migration chạy một lần trước khi Backend khởi động để nâng cấp cả volume hiện có.

## Thay thế dữ liệu (DEV-04.04)

Endpoint replace đòi hỏi xác nhận rõ ràng và dùng chung bước parse JSON, advisory lock cùng logic nhập với append. Sau khi kiểm tra file, Backend lấy thống kê cũ, gọi hàm business.clear_dataset rồi nạp bộ mới trong cùng transaction. Nếu nạp thất bại, toàn bộ thao tác xóa được rollback.

Hàm clear_dataset có quyền giới hạn để dọn lịch hẹn, tin gửi mô phỏng và confirmation phụ thuộc tin cũ trước khi xóa lịch xem, tin và địa điểm. Các sự kiện audit được giữ, liên kết confirmation đã bị xóa được đặt null. Hàm cũng xóa tham chiếu kết quả cũ, căn đang chọn, câu hỏi đang chờ và mốc tìm gần nhất, giữ nội dung Search Brief và lịch sử hội thoại. Khi triển khai task plan và checkpoint lưu bền, DEV-18 bổ sung việc vô hiệu hóa workflow phụ thuộc bộ dữ liệu cũ.

## Các trang Frontend

React Router phân tách trang Trợ lý AI (`/`) và Quản lý dữ liệu (`/evaluation/data`). Chức năng chat nằm trong `frontend/src/features/chat`, chức năng nhập dữ liệu nằm trong `frontend/src/features/dataset`. Thanh điều hướng dùng chung AppHeader. URL chat giữ hash conversationId để tải lại hội thoại và kiểm tra quyền trên Backend. Các công cụ giám khảo tiếp theo sẽ được tổ chức thành các khu vực riêng trong phần evaluation.

Module dữ liệu có các route tin đăng, địa điểm, chi tiết bản ghi, tạo bản ghi và Import. API GET danh sách phân trang và chỉ lấy các trường cần thiết. API GET chi tiết trả dữ liệu đã lọc thông tin liên hệ. API POST tạo từng loại bản ghi dùng chung schema và logic append để giữ tính nhất quán với nhập JSON. Phân quyền owner đầy đủ vẫn thuộc DEV-05.
