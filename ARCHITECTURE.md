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

Backend đọc dữ liệu trong snapshot, gọi AI Service bên ngoài giao dịch, rồi lưu kết quả và cập nhật bộ nhớ trong một giao dịch mới. Nếu AI lỗi, Backend trả 503 và không ghi nửa lượt chat. Ràng buộc duy nhất trên bộ conversation_id, turn và sender chặn hai lượt tranh cùng vị trí. Bên gửi bị trùng nhận 409.

## Phân quyền và luồng dự kiến

- Backend hiện được đọc và thêm user, hội thoại, tin nhắn, địa điểm, tin đăng và lịch xem. Prisma ánh xạ các bảng đang sử dụng. Migration SQL khởi tạo cả ba schema.
- AI Service có quyền trong ai và checkpoint, không được đọc business. Luồng mock xử lý trong RAM, chưa ghi checkpoint hay gọi model.
- Backend chạy tìm kiếm và xếp hạng xác định, tạo bản kết quả đã che cho trình duyệt. AI Service nhận tiêu chí và số lượng kết quả. Khi nối công cụ AI ở phase sau, công cụ đọc dùng cùng dịch vụ dữ liệu.
- Chỉ Backend nhận yêu cầu xác nhận từ giao diện. Backend kiểm tra danh tính, tham số, hạn token và quyền trước khi gọi business.commit_action trong giao dịch. Công cụ AI chỉ chuẩn bị thẻ. Backend có quyền thực thi hàm này từ migration 008.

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

Backend gọi nội bộ `POST /respond` với conversationId, turn, intent và text đã che. Backend phối hợp ý định của lượt hiện tại với Search Brief và trạng thái phiên. Với lượt tìm kiếm, AI Service nhận thêm `search` gồm criteria, total và returned. Kết quả AI gồm mode và text. Tin nhắn assistant của API chat có `searchResult` với thẻ tìm kiếm đã lọc, nếu lượt đó thực hiện tìm kiếm. Lỗi đầu vào trả 400, hội thoại thiếu hoặc khác chủ trả 404. Ví dụ khi ngắt AI Service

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

Chi tiết mặc định của Dataset Service sử dụng quyền renter. Tài khoản DB của AI Service không được truy cập schema business. Chat Service che số, email và mẫu khóa trong tin hiện tại và phản hồi trước khi ghi lịch sử. Search projection loại bỏ mô tả, tên và số liên hệ ngay ở truy vấn. Kết quả trình duyệt dùng `listingRecord` để che các trường văn bản. Payload tới AI Service chỉ gồm tiêu chí và số lượng kết quả, bất kể vai đang dùng. Đã kiểm tra trực tiếp payload trong chế độ owner; khi kết nối model thật, tiếp tục kiểm tra nhật ký ở DEV-11/14.

## Đồng hồ và chuẩn hóa (DEV-06)

`ClockService` giữ thời điểm cố định theo hash cookie trình duyệt trong RAM. Mặc định dùng giờ thực, `GET/POST /api/evaluation/clock` đọc/đặt ISO timestamp; giá trị null trở về giờ thực. Backend lấy một `now` đầu lượt rồi dùng chung cho số ngày cập nhật giá, ngày tương đối và lọc slot mở trong tương lai. Ngày Việt Nam được tính theo UTC+7, tuần bắt đầu thứ Hai.

`backend/src/modules/search/normalization.ts` chuyển tiền thành số nguyên VND, hỗ trợ củ, triệu, tr, tỷ/tỏi và phần lẻ. Ngày trả `YYYY-MM-DD`, hỗ trợ ngày tuyệt đối, hôm nay/ngày mai và thứ trong tuần. Ví dụ ngày 18/12/2026, thứ 7 này là 19/12 và thứ 7 tuần sau là 26/12. Các phép tính nằm ở code Backend, có test tự động. Mức tiền thường được hiểu là trần ngân sách; “dưới” là so sánh nhỏ hơn. Giá trị mơ hồ và xung đột được xử lý trong module bộ nhớ.

## Tìm kiếm và xếp hạng (DEV-07)

`prepareTurn` đọc tên khu vực và places hiện có, cập nhật Brief từ lượt hiện tại rồi đưa tiêu chí có thể dùng sang `DatasetService.search`. Khu vực và mốc so khớp theo tên chuẩn hóa/bí danh, bỏ dấu khi so khớp. Truy vấn trong transaction Repeatable Read chỉ lấy tin `active`, khu vực/loại căn phù hợp và các trường cần cho kết quả. Tiêu chí ngân sách và thú cưng được áp dụng sau khi gộp tin trùng để dùng giá mới nhất của mỗi căn.

Khóa gộp tin dựa trên owner, khu vực, tọa độ, phòng ngủ, diện tích và địa chỉ chuẩn hóa hoặc mã căn trong địa chỉ. Giữ bản cập nhật giá mới nhất, sau đó ưu tiên ngày đăng mới hơn. Nếu thiếu trường nhận diện đủ rõ, giữ các tin riêng khi địa chỉ khác nhau. Mỗi tin có giá cũ nếu chênh lệch ngày Việt Nam lớn hơn 30 ngày. `cat_ok` và `all_ok` đáp ứng điều kiện nuôi mèo, `unknown` bị loại khi có yêu cầu thú cưng.

Khoảng cách Haversine tính từ tọa độ, ghi rõ là ước tính đường thẳng. Mốc ngoài places trả không có dữ liệu. Thứ tự ưu tiên là giá còn mới, có lịch ngày yêu cầu (nếu có ngày), khoảng cách nếu có mốc, giá thuê thấp, diện tích lớn, sau cùng ID để ổn định kết quả. Mặc định trả tối đa ba căn; yêu cầu top K hỗ trợ 1–10 căn. Kết quả ít hơn K được giữ đúng số thực có.

Migration 004 thêm `business.messages.search_result` JSONB. Tin nhắn assistant lưu snapshot đã che kèm thời điểm tính, tiêu chí đã dùng, số lượng và các thẻ; tải lại hội thoại đọc được kết quả cũ. Kết quả lịch sử có thời điểm rõ ràng, các lần tìm mới luôn truy vấn dataset hiện tại. Snapshot lịch sử và tham chiếu căn hiện hành do Backend quản lý.

## Bộ nhớ và làm rõ (DEV-08–10)

| Tầng | Nội dung | Nơi lưu và thời hạn | Quyền đọc và ghi |
|---|---|---|---|
| Lượt | Intent, tiêu chí chuẩn hóa, tin có thể trả, ứng viên giải nghĩa, câu hỏi | RAM trong lượt, snapshot PostgreSQL trong lúc đọc | Backend điều phối. AI Service chỉ nhận văn bản lượt đã lọc và dữ liệu tóm tắt cần để soạn câu trả lời. |
| Phiên | Lịch sử đã lọc, snapshot thẻ, ID tin theo thứ tự, ID căn đang chọn, câu hỏi đang chờ | `business.messages` và `business.conversations`. Lịch sử lưu trong PostgreSQL cùng hội thoại. Câu hỏi gắn với lượt và version Brief, kết quả chỉ dùng trong đúng phiên. Thay dataset xóa tham chiếu hiện hành. | Người dùng đọc phiên thuộc danh tính hiện tại qua API. Backend truy vấn và cập nhật. AI Service không có quyền vào schema business. |
| Người dùng | Khu vực, trần ngân sách, phòng ngủ, thú cưng, trạng thái, nguồn, ngày cập nhật và xác nhận, version, mốc lần tìm | `business.search_briefs`. Giữ qua phiên và restart. Tiêu chí được đánh dấu cần xác nhận lại sau 30 ngày kể từ cập nhật hoặc xác nhận theo đồng hồ đánh giá. | Người dùng hiện hành xem, sửa, xóa từng tiêu chí. Backend chỉ ghi tiêu chí đã qua schema và quy tắc chuyển trạng thái. |
| Ngữ cảnh đánh giá | Thời điểm giả lập và vai mô phỏng của trình duyệt | RAM Backend, về mặc định khi restart. Cookie định danh có hạn 30 ngày. | Header và trang Cấu hình thời gian gọi Backend để đọc hoặc thay đổi. |

Search Brief chỉ lưu bốn trường có kiểu, có `value`, `status`, `source`, `confirmed_at` và `updated_at` cho mỗi trường. Thông tin suy luận có trạng thái `inferred` và ngày xác nhận rỗng. Nhắc lại cùng một ước lượng giữ trạng thái này. Tiêu chí rõ ràng hoặc được xác nhận chuyển sang `confirmed`. Xóa chuyển về `missing`. Giá trị `stale` vẫn hiển thị để người dùng chỉnh hoặc xác nhận và bị bỏ qua trong bộ lọc. Mở **Search Brief** để xem, chỉnh hoặc xóa, hoặc dùng liên kết **Chỉnh tiêu chí đã nhớ** trong chat.

Brief và chat lưu bản đã lọc. Số điện thoại thô, email, khóa API và token xác nhận không được lưu vào Brief, lịch sử chat hay checkpoint AI. Contact nguồn trong bộ dữ liệu chỉ phục vụ nghiệp vụ hiển thị cho đúng chủ nhà. AI Service không nhận contact, mô tả tin, thẻ kết quả, cookie hoặc lịch sử chat. Parser quyết định intent và dùng hợp đồng chung `contracts/intent.cjs` gồm `greeting`, `search` và `new_listings`. Mock kiểm tra payload bằng Zod và soạn tóm tắt từ tiêu chí và số lượng. Bộ điều phối Backend phát sinh câu hỏi và các nút trả lời.

### Quy tắc tham chiếu và mốc

“Căn thứ 2 đi” lấy vị trí thứ hai từ danh sách ID theo thứ tự thẻ gần nhất của hội thoại, sau đó kiểm tra tin còn active. “Căn đó” dùng căn đã chọn hoặc một kết quả duy nhất. Khi có nhiều khả năng, Backend hỏi và đưa các căn còn active. Phiên mới có ID và trạng thái tham chiếu riêng, đọc Brief của cùng user. Hội thoại có từ trước Phase 3 cần một lượt tìm mới để tạo tham chiếu.

“Có căn nào mới không?” dùng tiêu chí có thể dùng trong Brief. Khi đủ khu vực, ngân sách và số phòng ngủ đã xác nhận, lượt tìm hoàn tất cập nhật `last_search_at`. Với câu hỏi tin mới, lọc theo `posted_at > last_search_at` đến thời điểm đánh giá và bỏ nhóm trùng đã đăng trước mốc. Lượt đầu chưa có mốc hiển thị kết quả hiện tại và giải thích cách dùng. Đổi tiêu chí hoặc thay dataset đưa mốc về rỗng. Nạp thêm dùng ngày đăng trong file, nên tin nạp sau với ngày đăng cũ vẫn được xem là tin cũ.

Chat đọc snapshot theo đúng user và phiên. Trước khi ghi, Backend đối chiếu version Brief và phiên bản catalogue. Ghi Brief, tham chiếu, câu hỏi và hai tin nhắn trong một giao dịch. Chọn nút của câu hỏi cũ hoặc sửa Brief từ bản đã lỗi thời nhận 409.

### Một câu hỏi mỗi lượt

| Dạng | Ví dụ | Backend xử lý |
|---|---|---|
| Thiếu tiêu chí | “Tìm nhà” | Chạy tìm tạm được trước. Hỏi tiêu chí thiếu theo thứ tự khu vực, ngân sách, phòng ngủ. |
| Tham chiếu chưa rõ | “Căn đó” khi chưa có căn được chọn | Hỏi căn nào. Nếu có danh sách hợp lệ, hiển thị nút từ các ID trong danh sách. |
| Giá trị mơ hồ | “Hơn chục triệu” | Hỏi một trần chính xác và dùng các mức giá đang có làm lựa chọn. |
| Ý định mơ hồ | “Liên hệ giúp” | Hỏi muốn soạn tin nháp hay chuẩn bị lịch xem. |
| Mâu thuẫn | Đã chốt 12 triệu rồi nói “Tìm căn tối đa 15 triệu” | Hiển thị cả hai mức, giữ 12 triệu cho đến khi người dùng chọn. Lệnh tường minh “Đổi ngân sách thành tối đa 15 triệu” là một cách xác nhận thay đổi. |

Nếu có mâu thuẫn hoặc mức tiền chưa đủ rõ, làm rõ trước khi dựa vào tiêu chí đó. Nếu đang chuẩn bị lịch hoặc nháp, xác định căn trước, rồi hỏi ngày hoặc giờ còn thiếu. Khi chỉ tìm kiếm, ưu tiên tiêu chí lọc còn thiếu. Khu vực, mức giá, số phòng, căn và giờ xem lấy từ dữ liệu đang hoạt động. Giữ/đổi và nháp/lịch là các lựa chọn điều khiển. Khi nhập “Tầm 12 triệu”, chat có thể tạm lọc và nêu giả định để sửa. Code tiền và ngày nằm trong `backend/src/modules/search/normalization.ts`. Tiền dùng số nguyên VND, “dưới” dùng so sánh nhỏ hơn và ngày tương đối lấy theo UTC+7.

| Rủi ro | Thông tin rõ | Thông tin thiếu hoặc mơ hồ |
|---|---|---|
| Thấp, đọc dữ liệu | Tìm, lọc, xếp hạng, tra lịch hoặc soạn nháp | Tìm theo phần đã biết, nói rõ giả định, hỏi tối đa một câu. |
| Cao, đặt lịch hoặc gửi tin | Chuẩn bị thông tin và hiển thị trạng thái chưa thực hiện. Cam kết cần thẻ xác nhận riêng. | Hỏi đúng căn/ngày/giờ hoặc mục đích. Chờ người dùng làm rõ trước khi chuẩn bị cam kết. |

## Kế hoạch, thực thi và token (DEV-11–14)

Backend điều phối LangGraph.js trong tiến trình giữ dữ liệu nghiệp vụ. AI Service vẫn phục vụ tóm tắt mock. Backend mở kết nối Chat Completions trực tiếp để khóa nằm trong RAM của tiến trình này và đi tới duy nhất endpoint do giám khảo nhập. Docker thêm mạng outbound cho Backend, giữ PostgreSQL và AI Service trong mạng private. Cấu hình cho phép HTTPS và HTTP loopback hoặc host.docker.internal để thử model cục bộ, cấm thông tin đăng nhập, query và fragment trong URL. Fetch không theo redirect, không bật streaming và không có retry tự động từ SDK.

Cài đặt và mã T1/T2 gắn với cookie trình duyệt để giám khảo chuyển vai mà vẫn theo dõi cùng một lần đánh giá. Lưu cấu hình mới hoặc xóa khóa tạo run_id mới. Mã nhiệm vụ giữ nguyên đến khi chỉnh. API đọc trả URL, model, mã, run_id và cờ đã cấu hình. Khóa chỉ được dùng ở Authorization header. Log lưu host, tên model hợp lệ, cấu trúc kế hoạch và số liệu, không lưu request hoặc phản hồi provider. Sau restart, mất khóa và cấu hình RAM, vẫn xem được các run cũ.

### Sinh và chạy kế hoạch

`backend/src/modules/planning/graph.ts` định nghĩa tập bước, tool cho phép, schema đầu ra và ngân sách. Bước prepare chạy parser và tra dữ liệu qua `prepareTurn` trong snapshot, sinh nhánh dựa trên hành động và dữ liệu thực tế. Bước search kiểm tra kết quả và giữ thứ tự ID cho tham chiếu. Bước compare dùng giá và khoảng cách đã tính. Bước select kiểm tra trạng thái căn trước khi thực hiện slots và draft. Các hàm dùng snapshot và đầu ra của bước trước trong bộ nhớ lượt. Kế hoạch kiểm tra trùng ID, công cụ hợp lệ, dependency thiếu và chu trình. LangGraph chạy các nhóm bước sẵn sàng, dùng Promise.all trong nhóm độc lập, kiểm schema trước khi cho nhóm sau chạy.

```mermaid
flowchart TD
  P[prepare] --> S[search]
  S --> C[compare]
  S --> L[select]
  L --> V[slots]
  L --> D[draft]
  V --> Q[clarify]
  C --> A[compose]
  V --> A
  D --> A
  Q --> A
  A --> F[confirm: waiting]
```

Đồ thị minh họa nhiệm vụ mẫu có yêu cầu đặt lịch và nháp. Nếu câu hỏi chỉ tìm hoặc chọn căn, builder bỏ nhánh không cần thiết. Model chỉ được gọi để chọn một điểm đáng chú ý trong kết quả tìm có dữ liệu đủ dùng. Tool highlight nhận index và enum thuộc tính, được kiểm tra với danh sách thực tế; Backend ghép giá trị đã kiểm chứng thành câu trả lời. Probe dùng JSON object. Bước tham chiếu, câu hỏi làm rõ, nháp và lịch chạy bằng code. Bước confirm đánh dấu chờ người dùng. API cam kết và thẻ xác nhận được triển khai ở Phase 5.

Trước khi lưu chat, kiểm lại version Brief và catalogue dưới khóa giao dịch. Nếu đổi đầu vào, lượt cũ marked superseded, lập kế hoạch lại tối đa một lần trên đầu vào mới nếu không dùng nút trả lời cũ. Nút cũ vẫn bị từ chối khi version đã thay đổi. Các call và plan thất bại vẫn giữ trong log.

### Ngân sách và đối soát

Mỗi bước có budget input_tokens, output_tokens, calls, time_ms. Bước compose có tối đa 2 call, 8192 token vào và 256 token ra, tổng thời gian 16000 ms. Probe có tối đa 1 call. Before fetch kiểm số byte payload và ngân sách còn lại, giới hạn max_tokens, timeout và run đang dùng. Retry tối đa một lần sau lỗi tạm thời hoặc schema/tool sai, dùng kết quả xác định khi hết ngân sách. Nếu nhà cung cấp trả usage cao hơn ước tính, ghi đúng thực tế rồi dừng gọi tiếp. Việc giới hạn token vào trước khi gửi dựa trên kích thước payload, có thể sai lệch theo tokenizer và framing của nhà cung cấp.

Migration 007 lưu snapshot metadata từng plan trong business.execution_log, giới hạn đọc theo browser ID. Mỗi lần fetch có call_id ghi trước khi gửi, cập nhật trạng thái sau khi nhận kết quả. Nếu crash giữa request, bản ghi started có số ước lượng và trạng thái chưa hoàn tất. usage_source = provider khi có usage hợp lệ, nếu thiếu thì ước lượng theo byte UTF-8/3. cached_input_tokens là phần nằm trong input_tokens. total_tokens = input_tokens + output_tokens. Retry_of nối đúng UUID lần thử trước. Export gom theo run và task, dùng call_ids liên kết từng lượt tới calls, subtasks có version và turn. Các lượt không gọi model có totals bằng 0. UI đọc lại log định kỳ và tải JSON theo run.

### Chiến lược tiết kiệm token

| Lớp | Cơ sở ước lượng | Đánh đổi và ngưỡng giữ chất lượng |
|---|---|---|
| Brief thay lịch sử | Ví dụ 10 lượt × 150 token = 1500 token, 4 tiêu chí khoảng 80 token, giảm khoảng 95% phần lịch sử. | Giữ tham chiếu và câu hỏi trong state phiên. Thiếu dữ liệu hoặc mâu thuẫn hỏi lại theo Phase 3. |
| Parser, lọc và lịch bằng code | Một lượt tham chiếu hoặc làm rõ thay một call giả định 500–1000 token bằng 0 call. | Giữ đầy đủ thẻ đã lọc, thứ tự, lựa chọn từ dữ liệu và câu hỏi. |
| Chiếu thuộc tính tin | 24 tin × giả định 150 token = 3600 token. 3 ứng viên × khoảng 30 token = 90 token, giảm khoảng 97% phần dữ liệu tin. | Mô hình chỉ chọn thuộc tính trong dữ liệu đã xác minh. User vẫn xem đủ thẻ và so sánh tính bằng code. |
| Function output ngắn | Giới hạn 128 token ra, so với đoạn phản hồi tự do 250 token, khoảng 49% theo giới hạn. | Dùng schema index và thuộc tính, dựng văn bản và kết quả đầy đủ ở Backend. |
| Dừng và fallback | Một call thành công tránh call thứ hai, giảm một nửa số lần gọi so với dùng hai call cố định. | Sai schema hoặc thiếu usage vẫn ghi đúng lần thử. Hết ngân sách vẫn soạn kết quả từ dữ liệu thực. |

Ước lượng trên dùng giả định minh họa theo thành phần, không cộng các phần trăm. Số token thật đọc từ usage của cùng model và chỉ so ở nhiệm vụ hoàn thành tiêu chí chất lượng. Không dùng model phụ ẩn hoặc phụ thuộc một hãng.

### Phụ lục JSON nhiệm vụ mẫu

Các file dưới được sinh khi chạy câu nhiệm vụ mẫu trong đề qua provider kiểm thử cục bộ, với dataset mẫu và giờ Việt Nam 18/12/2026 09:00. File log chứa một probe và một call chọn thuộc tính, số liệu usage do provider fixture trả.

- [Kế hoạch JSON đầy đủ](examples/phase-four-plan.json)
- [Nhật ký JSON đầy đủ](examples/phase-four-log.json)
- [Kịch bản kiểm thử DEV-11 đến DEV-14](documentation/phase-four-tests.md)

## Chuẩn bị và cam kết (DEV-15–17)

### Hành trình thuê nhà

| Giai đoạn | Đọc và chuẩn bị | Cam kết và quyền |
|---|---|---|
| Khám phá | Đọc Brief, lọc khu vực, giá, số phòng, thú cưng, hỏi tiêu chí thiếu. | Người dùng xác nhận hoặc chỉnh Brief. |
| Shortlist | Gộp, xếp hạng, so sánh giá, khoảng cách đường thẳng, chọn căn theo thứ tự thẻ. | Người dùng chọn căn hoặc bổ sung tiêu chí. |
| Liên hệ | Soạn nháp theo căn, ngân sách và nhu cầu đã xác nhận, hiển thị người nhận đã che số. | Gửi tin mô phỏng cần thẻ send đã xác nhận riêng. |
| Xem nhà | Kiểm tra tin active và lịch mở theo giờ Việt Nam, hỏi ngày/giờ còn thiếu, chuẩn bị lịch. | Đặt lịch cần thẻ book đã xác nhận, giờ phải còn khả dụng. |
| Thương lượng | Thiết kế: chuẩn bị bảng giá, điều kiện đề nghị và nháp trao đổi. | Gửi đề nghị hoặc chấp thuận điều khoản cần xác nhận từng nội dung. |
| Đặt cọc | Thiết kế: kiểm tra thông tin bên nhận, hợp đồng, hạn và số tiền. | Hành động tài chính/pháp lý cần xác minh và phê duyệt rõ ràng qua cổng chuyên dụng. |

Thương lượng và đặt cọc dừng ở thiết kế. Đặt lịch và gửi tin ở prototype tạo bản ghi nội bộ.

### Tạm dừng và tiếp tục

LangGraph chạy bước đọc, lọc, tra lịch và soạn nháp. Khi có thông tin thiếu, Backend ghi `pending_question` theo conversation, turn, version Brief và planVersion. Khi chọn giờ, parser dùng đúng câu hỏi và căn của phiên, sinh kế hoạch mới có trường resumes trỏ phiên bản đã dừng. Snapshot plan và trạng thái câu hỏi là checkpoint nghiệp vụ lưu PostgreSQL. Các thẻ lưu theo origin_turn và plan_version. Giao diện đọc lại từ API khi tải trang hoặc sau backend restart. Dữ liệu chờ dùng checkpoint nghiệp vụ do Backend quản lý. Luồng LangGraph được dựng lại từ state đã lưu và chạy node tiếp theo, không cần lưu ngữ cảnh model hoặc secret.

Khi đủ ngày giờ, tạo thẻ book, và khi có yêu cầu soạn hoặc gửi, tạo thẻ send độc lập. Thẻ send chứa nháp đã lọc, đủ tham số. Nếu chưa có giờ, lịch đọc trước và chỉ hỏi giờ còn mở. Khi thẻ xác nhận được commit, Backend chạy node commit_action trong transaction theo đúng card và cập nhật kết quả vào checkpoint plan. Khi các thẻ và câu hỏi của plan được xử lý, trạng thái chuyển done, cancelled hoặc continued. Phiên bản cũ, thẻ bị hủy, và audit vẫn đối chiếu được.

### Token và giao dịch

```mermaid
sequenceDiagram
  participant U as Người dùng
  participant FE as Frontend
  participant BE as Backend
  participant DB as PostgreSQL
  U->>FE: Chọn giờ hoặc yêu cầu nháp
  FE->>BE: Chat
  BE->>DB: Lưu câu hỏi, plan và thẻ pending
  BE-->>FE: Đọc thẻ bằng API
  opt Chỉnh tham số
    FE->>BE: edit payload
    BE->>DB: Revoke thẻ cũ, insert thẻ mới
  end
  U->>FE: Bấm xác nhận hành động
  FE->>BE: token với payload hiển thị
  BE->>DB: Kiểm quyền, hash, ghi token hash
  BE-->>FE: Token ngẫu nhiên
  FE->>BE: commit token + payload
  BE->>DB: commit_action trong transaction
  DB-->>BE: Booking hoặc tin gửi và audit
  BE-->>FE: Trạng thái used
```

Migration 008 cấp cho Backend quyền tạo thẻ, cập nhật trạng thái/token hash/hạn và thực thi hàm `business.commit_action`. Hàm dùng SECURITY DEFINER với search_path cố định. Backend và AI Service không có quyền INSERT trực tiếp bookings/outbound_messages. SHA-256 ràng buộc token ngẫu nhiên 32 byte và hash bộ tham số chuẩn hóa gồm user, phiên, hành động, listing, recipient, slot ID và thời điểm hoặc nội dung. Thẻ lưu hash, trạng thái, hạn thật 5 phút, phiên bản plan. Token gốc chỉ xuất hiện trong phản hồi API token và yêu cầu commit, ở RAM trình duyệt. Mỗi lần phát lại token đổi hash. Chỉnh sửa thu hồi thẻ cũ và tạo thẻ mới trong một giao dịch, hủy chuyển revoked. API kiểm danh tính từ cookie và role, thẻ phải thuộc user đang chọn. Người nhận được xác định lại theo tin đăng. Các số liên hệ ở thẻ luôn được che và tin nháp được lọc.

Commit khóa thẻ theo row lock, kiểm thời hạn thật, kiểm hash và đối chiếu lịch theo đồng hồ nghiệp vụ. Hàm đóng slot bằng UPDATE có điều kiện is_open, đồng thời kiểm slot thuộc tin và còn ở tương lai. Ràng buộc unique slot_id ở bookings cùng row lock đảm bảo một khung giờ chỉ được đặt một lần. Tin gửi lưu đúng confirmation ID. Cùng giao dịch ghi audit, sử dụng token, cập nhật kết quả plan. Lỗi gây rollback toàn bộ. Người thua tranh giờ nhận 409, thẻ tải lại lịch mở và cho sửa. Câu lệnh chat chỉ chuẩn bị thẻ và dữ liệu, model không được cấp công cụ commit.

Replace lấy advisory lock riêng của catalogue và dọn confirmations, bookings và outbound_messages trước khi xóa tin. Audit giữ card_id, listing_id, slot_id, conversation_id và hash tham số để đối chiếu. Lịch sử cũ giữ các thẻ tìm kiếm đã lọc. Việc reset toàn bộ và trạng thái plan bị vô hiệu khi import thuộc DEV-18.

[Kịch bản test DEV-15 đến DEV-17](documentation/phase-five-tests.md)
