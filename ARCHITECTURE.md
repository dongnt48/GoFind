# Kiến trúc GoFind

## Phase 2 · Luồng đang chạy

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
    BE->>BE: Chuẩn hóa yêu cầu và lấy đồng hồ đánh giá
    BE->>DB: Đọc mốc, khu vực, tin hoạt động và lịch trống
    BE->>BE: Lọc, gộp tin trùng, tính khoảng cách và xếp hạng
    BE->>AI: POST /respond với tiêu chí và số lượng kết quả
    AI->>AI: LangGraph intake → compose
    AI-->>BE: mode mock và câu trả lời
    BE->>DB: Ghi hai tin nhắn và kết quả đã che trong một giao dịch
    BE-->>FE: conversationId, turn, mode, messages
    FE-->>U: Hiển thị phản hồi
```

Trình duyệt chỉ truy cập Nginx qua cổng loopback. Mạng Docker nội bộ chứa Backend, AI Service và PostgreSQL. Ở phase này AI Service không có đường ra Internet. Backend dùng cookie ngẫu nhiên HttpOnly để xác định trình duyệt và IdentityService để xác định user đang chọn. Renter giữ ID hash cookie cũ, guest có ID riêng theo trình duyệt, owner dùng ID của chủ nhà trong dataset. Chat Service đọc và ghi hội thoại theo ID và role của user hiện hành. Mã hội thoại trong URL không cấp quyền đọc.

Giao dịch chỉ mở sau khi AI trả lời. Nếu AI lỗi, Backend trả 503 và không ghi nửa lượt chat. Ràng buộc duy nhất trên bộ conversation_id, turn và sender chặn hai lượt tranh cùng vị trí. Bên gửi bị trùng nhận 409.

## Phân quyền và luồng dự kiến

- Backend hiện được đọc và thêm user, hội thoại, tin nhắn, địa điểm, tin đăng và lịch xem. Prisma ánh xạ các bảng đang sử dụng. Migration SQL khởi tạo cả ba schema.
- AI Service có quyền trong ai và checkpoint, không được đọc business. Luồng mock xử lý trong RAM, chưa ghi checkpoint hay gọi model.
- Backend chạy tìm kiếm và xếp hạng xác định, tạo bản kết quả đã che cho trình duyệt. AI Service nhận tiêu chí và số lượng kết quả. Khi nối công cụ AI ở phase sau, công cụ đọc dùng cùng dịch vụ dữ liệu.
- Khi triển khai cam kết, chỉ Backend nhận yêu cầu xác nhận từ giao diện. Backend kiểm tra danh tính, tham số, hạn token và quyền trước khi gọi business.commit_action trong giao dịch. Công cụ AI chỉ chuẩn bị thẻ. Vai runtime hiện chưa có quyền chạy hàm này.

## Hợp đồng API

`GET /api/conversations` khởi tạo cookie nếu cần và trả danh sách hội thoại của user đang chọn theo hoạt động gần nhất. `GET /api/conversations/{id}` trả id và mảng messages theo lượt. `GET /api/health` kiểm tra kết nối PostgreSQL.

Danh sách và nội dung hội thoại được phân tách theo user đang chọn. Frontend đặt cache theo role/owner ID và gửi `X-Chat-Identity` để Backend phát hiện khi danh tính thay đổi giữa lúc gọi API. Header thực hiện chọn danh tính qua API đánh giá, còn Backend tự xác định user và kiểm tra quyền từ cookie. Đồng hồ đánh giá vẫn lấy theo trình duyệt. Owner trùng ID trong bộ dữ liệu biểu thị cùng một user mô phỏng.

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

Backend gọi nội bộ `POST /respond` với conversationId, turn và text đã che. Backend dùng tối đa sáu tin trước để trích tiêu chí tìm kiếm. Với lượt tìm kiếm, AI Service nhận thêm `search` gồm criteria, total và returned. Kết quả AI gồm mode và text. Tin nhắn assistant của API chat có `searchResult` với thẻ tìm kiếm đã lọc, nếu lượt đó thực hiện tìm kiếm. Lỗi đầu vào trả 400, hội thoại thiếu hoặc khác chủ trả 404. Ví dụ khi ngắt AI Service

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

Backend kiểm tra toàn bộ JSON với schema chung trước khi mở transaction. Transaction lấy advisory lock của dataset để các lượt nhập chạy tuần tự. ID địa điểm hoặc tin đã có được bỏ qua. Tin mới được gán về tài khoản Chủ nhà (U002) và ghi cùng lịch xem trong transaction. Lỗi ghi dữ liệu làm rollback toàn bộ. Phản hồi chỉ có số lượng bản ghi, không chứa nội dung liên hệ hay mô tả.

Migration 002 cấp SELECT và INSERT cho ba bảng dữ liệu thuộc business. Tài khoản AI Service vẫn bị giới hạn vào schema ai và checkpoint. Một service migration chạy một lần trước khi Backend khởi động để nâng cấp cả volume hiện có.

## Thay thế dữ liệu (DEV-04.04)

Endpoint replace đòi hỏi xác nhận rõ ràng và dùng chung bước parse JSON, advisory lock cùng logic nhập với append. Sau khi kiểm tra file, Backend lấy thống kê cũ, gọi hàm business.clear_dataset rồi nạp bộ mới trong cùng transaction. Nếu nạp thất bại, toàn bộ thao tác xóa được rollback.

Hàm clear_dataset có quyền giới hạn để dọn lịch hẹn, tin gửi mô phỏng và confirmation phụ thuộc tin cũ trước khi xóa lịch xem, tin và địa điểm. Các sự kiện audit được giữ, liên kết confirmation đã bị xóa được đặt null. Hàm cũng xóa tham chiếu kết quả cũ, căn đang chọn, câu hỏi đang chờ và mốc tìm gần nhất, giữ nội dung Search Brief và lịch sử hội thoại. Khi triển khai task plan và checkpoint lưu bền, DEV-18 bổ sung việc vô hiệu hóa workflow phụ thuộc bộ dữ liệu cũ.

## Các trang Frontend

React Router phân tách trang Trợ lý AI (`/`) và Quản lý dữ liệu (`/evaluation/data`). Chức năng chat nằm trong `frontend/src/features/chat`, chức năng nhập dữ liệu nằm trong `frontend/src/features/dataset`. AppHeader được mount một lần ở layout gốc; các trang cuộn riêng dưới header. Lịch sử theo user và nút phiên mới nằm trong cột bên trái của chat. URL chat giữ hash conversationId để tải lại hội thoại và kiểm tra quyền trên Backend. Các công cụ giám khảo tiếp theo sẽ được tổ chức thành các khu vực riêng trong phần evaluation.

Trang người dùng `/listings` gọi API `/api/listings` theo danh tính hiện thời. Guest/renter xem tin active; owner xem danh sách tin của mình và tạo tin với đúng owner_id. Các tin inactive chỉ hiện ở chi tiết người dùng khi thuộc chính owner đang chọn. Công cụ giám khảo `/evaluation/data` sử dụng API `/api/datasets` để kiểm tra toàn bộ bộ dữ liệu và nhập file của nhiều owner. Cả hai luồng cùng dùng Dataset Service và bộ lọc thông tin liên hệ.

Module dữ liệu có các route tin đăng, địa điểm, chi tiết bản ghi, tạo bản ghi và Import. API GET danh sách phân trang và chỉ lấy các trường cần thiết. API POST tạo từng loại bản ghi dùng chung schema và logic append để giữ tính nhất quán với nhập JSON.

## Danh tính và quyền xem số điện thoại (DEV-05)

IdentityService giữ vai mô phỏng và ID owner theo hash cookie trình duyệt trong RAM. Tài khoản Chủ nhà (U002) là owner duy nhất có thể chọn sau migration 005. Dataset Service kiểm tra đồng thời viewer.role và viewer.owner_id với ownerId của bản ghi, rồi mới xuất số đầy đủ cho chính chủ ở trang chi tiết. Các vai còn lại nhận số đã che ở contact và mô tả. Danh sách tin luôn là bản rút gọn đã che. Header có bộ chọn danh tính, mặc định là Người dùng (renter). Frontend tải chi tiết theo vai và ID owner hiện tại, ẩn dữ liệu cũ trong lúc chuyển vai.

Chi tiết mặc định của Dataset Service sử dụng quyền renter. Tài khoản DB của AI Service không được truy cập schema business. Chat Service che số ở cả tin hiện tại và ngữ cảnh, đồng thời lọc phản hồi trước khi ghi vào lịch sử. Search projection loại bỏ mô tả, tên và số liên hệ ngay ở truy vấn. Kết quả trình duyệt dùng `listingRecord` để che các trường văn bản. Payload tới AI Service chỉ gồm tiêu chí và số lượng kết quả, bất kể vai đang dùng. Đã kiểm tra trực tiếp payload trong chế độ owner; khi kết nối model thật, tiếp tục kiểm tra nhật ký ở DEV-11/14.

## Đồng hồ và chuẩn hóa (DEV-06)

`ClockService` giữ thời điểm cố định theo hash cookie trình duyệt trong RAM. Mặc định dùng giờ thực, `GET/POST /api/evaluation/clock` đọc/đặt ISO timestamp; giá trị null trở về giờ thực. Backend lấy một `now` đầu lượt rồi dùng chung cho số ngày cập nhật giá, ngày tương đối và lọc slot mở trong tương lai. Ngày Việt Nam được tính theo UTC+7, tuần bắt đầu thứ Hai.

`backend/src/modules/search/normalization.ts` chuyển tiền thành số nguyên VND, hỗ trợ củ, triệu, tr, tỷ/tỏi và phần lẻ. Ngày trả `YYYY-MM-DD`, hỗ trợ ngày tuyệt đối, hôm nay/ngày mai và thứ trong tuần. Ví dụ ngày 18/12/2026, thứ 7 này là 19/12 và thứ 7 tuần sau là 26/12. Các phép tính nằm ở code Backend, có test tự động. Mức tiền thường được hiểu là trần ngân sách; “dưới” là so sánh nhỏ hơn. Phase 3 xử lý các giá trị mơ hồ và xung đột.

## Tìm kiếm và xếp hạng (DEV-07)

`DatasetService.search` đọc tên khu vực và places hiện có, trích tiêu chí từ tin mới nhất và tối đa sáu tin người dùng trước trong cùng hội thoại. Khu vực và mốc so khớp theo tên chuẩn hóa/bí danh, bỏ dấu khi so khớp. Truy vấn trong transaction Repeatable Read chỉ lấy tin `active`, khu vực/loại căn phù hợp và các trường cần cho kết quả. Tiêu chí ngân sách và thú cưng được áp dụng sau khi gộp tin trùng để dùng giá mới nhất của mỗi căn.

Khóa gộp tin dựa trên owner, khu vực, tọa độ, phòng ngủ, diện tích và địa chỉ chuẩn hóa hoặc mã căn trong địa chỉ. Giữ bản cập nhật giá mới nhất, sau đó ưu tiên ngày đăng mới hơn. Nếu thiếu trường nhận diện đủ rõ, giữ các tin riêng khi địa chỉ khác nhau. Mỗi tin có giá cũ nếu chênh lệch ngày Việt Nam lớn hơn 30 ngày. `cat_ok` và `all_ok` đáp ứng điều kiện nuôi mèo, `unknown` bị loại khi có yêu cầu thú cưng.

Khoảng cách Haversine tính từ tọa độ, ghi rõ là ước tính đường thẳng. Mốc ngoài places trả không có dữ liệu. Thứ tự ưu tiên là giá còn mới, có lịch ngày yêu cầu (nếu có ngày), khoảng cách nếu có mốc, giá thuê thấp, diện tích lớn, sau cùng ID để ổn định kết quả. Mặc định trả tối đa ba căn; yêu cầu top K hỗ trợ 1–10 căn. Kết quả ít hơn K được giữ đúng số thực có.

Migration 004 thêm `business.messages.search_result` JSONB. Tin nhắn assistant lưu snapshot đã che kèm thời điểm tính, tiêu chí đã dùng, số lượng và các thẻ; tải lại hội thoại đọc được kết quả cũ. Kết quả lịch sử có thời điểm rõ ràng, các lần tìm mới luôn truy vấn dataset hiện tại. Search Brief xuyên phiên và xác thực tham chiếu căn được triển khai ở Phase 3.
