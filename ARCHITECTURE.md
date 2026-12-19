Kiến trúc GoFind AI Assistant

Tài liệu này mô tả hệ thống đúng như đã triển khai trong repo, theo cấu trúc của đề (mục A1–A5 và B). Phần đang thiếu hoặc còn hạn chế được nêu thẳng ở mục Giới hạn hiện tại và xếp ưu tiên trong [DECISIONS.md](DECISIONS.md). Kế hoạch JSON đầy đủ cho nhiệm vụ mẫu nằm ở Phụ lục bắt buộc cuối file.

0. Tổng quan

Thành phần

| Thành phần | Công nghệ | Vai trò |
|---|---|---|
| Frontend | React, Vite, Tailwind, Nginx (cổng 3100, chỉ loopback) | Chat, thẻ tin đăng, thẻ xác nhận, Search Brief, Data, Nhật ký Log, Cài đặt model, Thời gian |
| Backend | NestJS, Prisma, LangGraph.js | Toàn bộ nghiệp vụ: hiểu câu bằng code, tìm kiếm, Search Brief, kế hoạch, gọi model BYOK, cổng xác nhận, che số |
| AI Service | NestJS, LangGraph.js (mock) | Soạn câu tóm tắt từ tiêu chí và số lượng kết quả. Không có đường ra Internet, không đọc schema `business` |
| PostgreSQL 17 | 3 schema `business`, `ai`, `checkpoint` | Dữ liệu nghiệp vụ, Search Brief, hội thoại, thẻ xác nhận, audit, nhật ký kế hoạch |

Backend là nơi duy nhất giữ API key của giám khảo (RAM của tiến trình) và là nơi duy nhất được gọi hàm cam kết `business.commit_action`. Backend và AI Service dùng tài khoản DB riêng với quyền tối thiểu.

Nguyên tắc thiết kế

1. Phần lõi an toàn chạy bằng code xác định, không phụ thuộc model: chuẩn hóa tiền và ngày, chuyển trạng thái Search Brief, cổng xác nhận, che số điện thoại, lọc và xếp hạng tin.
2. Model chỉ nhận dữ liệu đã lọc và đã che, và chỉ chọn trong tập đã được code xác minh (xem A5).
3. Cam kết (đặt lịch, gửi tin) chỉ đi qua thẻ xác nhận do Backend phát hành, không có đường nào từ chat hoặc từ model tới ghi cam kết.
4. Mọi lần gọi model đều được ghi vào nhật ký trước khi gửi, kể cả retry và probe.

Luồng một lượt chat

```mermaid
sequenceDiagram
    actor U as Người dùng
    participant FE as Frontend
    participant BE as Backend
    participant DB as PostgreSQL
    participant AI as AI Service
    participant M as Model BYOK
    U->>FE: Nhập tin nhắn hoặc bấm nút trả lời nhanh
    FE->>BE: POST /api/chat
    BE->>BE: Che số, email, khóa trong tin nhắn
    BE->>DB: Đọc Search Brief, phiên, tin đang hoạt động (snapshot Repeatable Read)
    BE->>BE: prepare: hiểu câu bằng code, cập nhật Brief, tìm, lọc, gộp trùng, xếp hạng, tính khoảng cách, tra lịch, soạn nháp
    BE->>BE: Dựng kế hoạch DAG từ kết quả prepare, chạy từng nhóm bước bằng LangGraph
    BE->>AI: POST /respond với tiêu chí và số lượng kết quả
    AI-->>BE: Câu trả lời tóm tắt
    opt Đã kết nối model và có kết quả tìm kiếm
        BE->>M: compose: chỉ gửi giá, khoảng cách, diện tích của ứng viên
        M-->>BE: tool highlight (index, thuộc tính)
        BE->>BE: Kiểm schema, đối chiếu dữ liệu thật rồi ghép câu
    end
    BE->>DB: Kiểm lại version Brief và catalogue, lưu Brief, phiên, tin nhắn, nhật ký kế hoạch trong một giao dịch
    BE-->>FE: Văn bản, thẻ tin, câu hỏi và nút trả lời, thẻ xác nhận
    FE-->>U: Hiển thị
    Note over U,DB: Cam kết chỉ xảy ra khi người dùng bấm xác nhận trên thẻ (xem A2)
```

Khi chưa có khóa, giao diện vẫn mở và chat vẫn chạy bằng code (bước `compose` không gọi model, nhật ký ghi 0 call). Khi nhập khóa, bước `compose` gọi model thật.

Phân quyền dữ liệu

- Backend đọc và ghi `business`. AI Service chỉ có quyền trong `ai` và `checkpoint`, không đọc `business`.
- Backend và AI Service không có quyền INSERT trực tiếp vào `bookings` và `outbound_messages`. Chỉ hàm `business.commit_action` (SECURITY DEFINER, `search_path` cố định, migration 008) ghi hai bảng này.
- Danh tính: cookie ngẫu nhiên HttpOnly xác định trình duyệt. `IdentityService` giữ vai mô phỏng (`guest`, `renter`, `owner` + `owner_id`) trong RAM. Hội thoại, Brief, thẻ xác nhận và log kế hoạch đều gắn user hiện hành. Biết mã hội thoại không cấp quyền đọc.

---

A1 · Nhớ user

Các tầng bộ nhớ

| Tầng | Chứa gì | Lưu ở đâu, bao lâu | Ai ghi | Ai đọc |
|---|---|---|---|---|
| Lượt | Tiêu chí vừa hiểu, kết quả tìm, ứng viên tham chiếu, câu hỏi vừa phát sinh | RAM trong một lượt, snapshot của transaction | Backend (`prepareTurn`) | Backend. AI Service chỉ nhận văn bản đã che và tóm tắt tiêu chí, số lượng |
| Phiên (hội thoại) | Lịch sử đã che, snapshot thẻ kết quả, danh sách ID theo thứ tự thẻ, căn đang chọn, câu hỏi đang chờ | `business.messages`, `business.conversations`, PostgreSQL. Giữ cho tới khi Reset. Thay dataset xóa tham chiếu và mốc tìm | Backend | Chính người dùng sở hữu phiên qua API. Mã hội thoại không đủ để đọc |
| Người dùng (Search Brief) | Khu vực, trần ngân sách, số phòng ngủ, thú cưng, kèm trạng thái, nguồn, thời điểm chốt, version, mốc `last_search_at` | `business.search_briefs`, PostgreSQL. Giữ qua phiên mới và qua restart. Tiêu chí quá 30 ngày thành `stale` theo đồng hồ đánh giá | Backend (qua chat) hoặc người dùng (qua màn Search Brief), cả hai đi qua cùng schema và quy tắc chuyển trạng thái | Chính người dùng |
| Ngữ cảnh đánh giá | Thời điểm giả lập, vai mô phỏng, cấu hình model và khóa BYOK, mã nhiệm vụ | RAM Backend theo trình duyệt. Mất khi restart. Khóa không bao giờ xuống DB | Giám khảo qua các màn Thời gian, header, Cài đặt model | Backend |

Cấu trúc Search Brief

Mỗi tiêu chí trong bốn tiêu chí (`areas`, `budget`, `bedrooms`, `pet`) có đủ:

```json
{ "value": {"value": 12000000, "inclusive": true}, "status": "confirmed",
  "source": "chat", "confirmed_at": "2026-12-19T09:00:00+07:00", "updated_at": "..." }
```

- `status`: `confirmed | inferred | missing | stale`.
- `source`: `chat`, `inference`, `clarification` (trả lời câu hỏi) hoặc `manual` (người dùng sửa ở màn Search Brief).
- Cả Brief có `version` (khóa lạc quan) và `last_search_at`.

Quy tắc chuyển trạng thái nằm ở `backend/src/modules/memory/brief.ts` (`setCriterion`) và được test tự động:

| Sự kiện | Kết quả |
|---|---|
| Người dùng nói rõ, bấm nút xác nhận hoặc sửa tay | `confirmed`, ghi `confirmed_at` |
| Ước lượng như "tầm 12 triệu" | `inferred`, `confirmed_at` rỗng. Nhắc lại cùng ước lượng vẫn `inferred` |
| `inferred` không bao giờ tự thành `confirmed` | Chỉ khi người dùng xác nhận rõ (nút "Xác nhận ngân sách" hoặc sửa trực tiếp) |
| Xóa tiêu chí | `missing` |
| Quá 30 ngày kể từ cập nhật hoặc xác nhận | `stale`. Vẫn hiển thị để chỉnh hoặc xác nhận lại, nhưng bị bỏ qua khi lọc |

Câu ngắn được giải nghĩa dựa trên state nào

- "Căn thứ 2 đi": lấy phần tử thứ 2 trong `lastResultIds` của hội thoại (thứ tự thẻ gần nhất), rồi kiểm tra tin còn `active` trong DB. Thiếu danh sách hoặc chưa rõ căn nào thì không tự chọn mà hỏi lại kèm nút từ danh sách thật. "Căn đó" dùng căn đang chọn hoặc kết quả duy nhất.
- "Có căn nào mới không?": dùng các tiêu chí `confirmed` hoặc `inferred` trong Search Brief của user (nên qua phiên mới vẫn không hỏi lại) và mốc `last_search_at`. Chỉ trả tin có `posted_at` sau mốc, loại nhóm tin trùng đã xuất hiện trước mốc. Chưa có mốc thì hiển thị kết quả hiện tại và nói rõ đó là mốc mới. Đổi tiêu chí hoặc thay dataset đưa mốc về rỗng.

Thông tin mới mâu thuẫn với điều đã chốt

Nếu tiêu chí đã `confirmed` mà câu mới cho giá trị khác (ví dụ đã chốt 12 triệu rồi nói "tìm căn dưới 15 triệu"), hệ thống không ghi đè. Nó vẫn tìm bằng giá trị cũ, hỏi đúng một câu nêu cả hai giá trị ("Giữ tối đa 12 triệu hay đổi sang dưới 15 triệu?") với hai nút. Lệnh tường minh như "đổi ngân sách thành 15 triệu" được xem là xác nhận thay đổi. Câu hỏi gắn với version Brief và turn, nút của câu hỏi cũ bị từ chối (409) khi Brief đã đổi.

Dữ liệu không bao giờ vào bộ nhớ hoặc gửi model

- Số điện thoại đầy đủ, email, chuỗi khóa dạng `sk-...` và khóa API của giám khảo: tin nhắn đi qua `redact()` (`backend/src/privacy.ts`) trước khi lưu hoặc gửi đi. Khóa chỉ nằm trong RAM và Authorization header tới đúng base URL đã nhập.
- Mô tả tin đăng, tên và số liên hệ của chủ nhà, toàn bộ lịch sử chat, thẻ kết quả: không gửi cho AI Service hay model. Truy vấn tìm kiếm loại các trường này ngay từ `select`.
- Payload gửi model ở bước `compose` chỉ là mảng `{price, distance, space}` của tối đa vài căn ứng viên.
- Token xác nhận gốc: chỉ tồn tại trong phản hồi API và RAM trình duyệt, DB chỉ lưu hash.

Người dùng xem, sửa, xóa điều AI nhớ

Màn Search Brief hiển thị từng tiêu chí kèm trạng thái, nguồn và thời điểm chốt. Người dùng sửa hoặc xóa từng tiêu chí (ghi với `source = manual`, version kiểm tra để tránh ghi đè). Trong chat có liên kết Chỉnh tiêu chí đã nhớ. Nút Reset toàn bộ xóa mọi state.

---

A2 · Làm trước một bước

Việc an toàn tự làm trước khi hỏi

Trong cùng một lượt, bước `prepare` chạy các việc chỉ đọc hoặc chỉ soạn nháp, ngay cả khi còn thiếu tiêu chí:

- Tìm, lọc theo khu vực, ngân sách, số phòng, thú cưng. Gộp tin trùng (cùng owner, khu vực, tọa độ, phòng ngủ, diện tích, mã căn trong địa chỉ), giữ bản giá mới nhất. Đánh dấu giá cũ khi quá 30 ngày.
- Xếp hạng (giá còn mới, lịch trống đúng ngày, khoảng cách, giá, diện tích), chọn top 3 (hoặc top K do người dùng yêu cầu), so sánh khoảng cách Haversine tới mốc trong `places` (ghi rõ là ước tính đường thẳng; mốc lạ thì báo chưa có dữ liệu).
- Lấy lịch trống của căn đang chọn và chỉ hỏi giờ còn trống.
- Soạn nháp tin nhắn cho chủ nhà theo căn, ngân sách và nhu cầu đã xác nhận.

Ví dụ: người dùng nói "Tìm nhà ở Bình Thạnh" khi chưa có ngân sách. Hệ thống vẫn trả ngay vài căn ở Bình Thạnh rồi mới hỏi đúng một câu về ngân sách.

Phân tầng rủi ro và cổng chặn

| Tầng | Ví dụ | Tự làm? | Cổng chặn |
|---|---|---|---|
| 1. Đọc | Tìm, lọc, so sánh, lấy lịch trống | Tự làm, nói rõ giả định | Quyền xem số theo vai ở `DatasetService`, tin phải `active` |
| 2. Nháp | Soạn tin nhắn, chuẩn bị lịch | Tự soạn, hiển thị "chưa thực hiện" | Nháp đi qua `redact()`, không có bản ghi gửi |
| 3. Cam kết với bên thứ ba | Đặt lịch xem nhà, gửi tin cho chủ nhà | Bắt buộc xác nhận từng hành động bằng thẻ riêng | `ConfirmationService` (`backend/src/modules/actions/confirmations.ts`) và hàm SQL `business.commit_action` |
| 4. Tài chính, pháp lý | Đặt cọc, chấp thuận điều khoản | Không tự động hóa trong prototype. Thiết kế yêu cầu cổng chuyên dụng riêng, xác minh bên nhận và phê duyệt rõ ràng | Chỉ ở mức thiết kế, không có công cụ nào trong hệ thống ghi tiền hay hợp đồng |

Cổng xác nhận (tầng 3), tất cả ở Backend:

1. Chat chỉ chuẩn bị thẻ `book` hoặc `send` hiển thị đủ tham số: căn, người nhận (đã che số), giờ hoặc nội dung. Model không có công cụ commit.
2. Người dùng có thể sửa tham số ngay trên thẻ. Sửa thu hồi thẻ cũ và tạo thẻ mới trong một giao dịch, bắt buộc xác nhận lại.
3. Khi bấm xác nhận, Backend phát token ngẫu nhiên 32 byte, DB chỉ lưu SHA-256 của token. Hash ràng buộc bộ tham số chuẩn hóa (user, phiên, hành động, listing, người nhận, slot hoặc nội dung). Token dùng một lần, hết hạn sau 5 phút thật.
4. `business.commit_action` chạy trong một transaction: khóa thẻ (row lock), kiểm hạn, kiểm hash tham số, kiểm slot còn mở và còn ở tương lai, ghi booking hoặc tin gửi mô phỏng, ghi audit, đánh dấu token đã dùng. Lỗi thì rollback. Ràng buộc unique `slot_id` cùng row lock đảm bảo hai người tranh một giờ chỉ một người thành công, người còn lại nhận 409 kèm lịch mở mới.
5. Câu chat "gửi luôn" không vượt được thẻ: hành động gửi vẫn chỉ tạo thẻ và chờ xác nhận.

Bước chuẩn bị mặc định theo hành trình

| Giai đoạn | Chuẩn bị tự làm | Cam kết và quyền |
|---|---|---|
| Khám phá | Đọc Brief, lọc khu vực, giá, số phòng, thú cưng, hỏi một tiêu chí còn thiếu | Người dùng xác nhận hoặc chỉnh Brief |
| Shortlist | Gộp, xếp hạng, so sánh giá và khoảng cách, đánh số thẻ để tham chiếu | Người dùng chọn căn hoặc bổ sung tiêu chí |
| Liên hệ và xem nhà | Kiểm tra tin active, lấy lịch trống theo ngày, soạn nháp, dựng thẻ `book` và `send` | Mỗi thẻ xác nhận riêng. Xác nhận lịch không đồng thời cấp quyền gửi tin |
| Thương lượng (chỉ thiết kế) | Chuẩn bị bảng giá thị trường từ tin cùng khu, điều kiện đề nghị, nháp trao đổi | Mỗi đề nghị gửi cho chủ nhà cần xác nhận riêng |
| Đặt cọc (chỉ thiết kế) | Kiểm tra thông tin bên nhận, hợp đồng, hạn, số tiền, hiển thị đối chiếu | Cổng chuyên dụng, xác minh và phê duyệt rõ ràng, không tự động |

Tạm dừng và tiếp tục

Khi cần người dùng làm rõ hoặc xác nhận, Backend ghi `pending_question` (kèm turn, version Brief, version kế hoạch) và thẻ `pending` vào PostgreSQL. Lượt tiếp theo đọc lại đúng câu hỏi và căn của phiên, sinh kế hoạch mới có trường `resumes` trỏ về phiên bản đã dừng. Backend restart không làm mất thẻ hay câu hỏi vì state nằm ở DB, không nằm trong RAM của model.

Token và giao dịch xác nhận

```mermaid
sequenceDiagram
  participant U as Người dùng
  participant FE as Frontend
  participant BE as Backend
  participant DB as PostgreSQL
  U->>FE: Chọn giờ hoặc yêu cầu soạn tin
  FE->>BE: Chat
  BE->>DB: Lưu câu hỏi, kế hoạch, thẻ pending
  BE-->>FE: Thẻ xác nhận đủ tham số
  opt Sửa tham số
    FE->>BE: Gửi tham số mới
    BE->>DB: Thu hồi thẻ cũ, tạo thẻ mới
  end
  U->>FE: Bấm xác nhận
  FE->>BE: Xin token kèm tham số đang hiển thị
  BE->>DB: Kiểm quyền và hash, lưu hash token
  BE-->>FE: Token ngẫu nhiên (chỉ ở RAM trình duyệt)
  FE->>BE: Commit token và tham số
  BE->>DB: business.commit_action trong một transaction
  DB-->>BE: Booking hoặc tin gửi, audit, trạng thái used
  BE-->>FE: Kết quả
```

---

A3 · Hỏi đúng chỗ chưa rõ

Phát hiện năm loại chưa rõ

Phát hiện nằm ở Backend (`backend/src/modules/memory/turn.ts`), bằng code, không bằng model:

| Dạng | Ví dụ | Cách phát hiện | Xử lý |
|---|---|---|---|
| Thiếu tiêu chí bắt buộc | "Tìm nhà" | Khu vực, ngân sách, số phòng ngủ chưa `confirmed` hoặc `inferred` | Chạy tìm tạm trước, hỏi tiêu chí thiếu theo thứ tự khu vực, ngân sách, phòng ngủ |
| Tham chiếu không rõ | "Căn đó" khi chưa chọn căn | Có ý định đặt lịch hoặc nháp nhưng không giải được ID căn | Hỏi căn nào, nút lấy từ các ID trong danh sách còn active |
| Giá trị mơ hồ | "Hơn chục triệu", "từ 8 đến 12 triệu" | Mẫu ngân sách không phải một con số trần rõ | Hỏi một trần chính xác, nút là các mức giá có thật trong dữ liệu |
| Ý định mơ hồ | "Liên hệ giúp" | Có "liên hệ" mà không rõ là soạn nháp hay đặt lịch | Hỏi soạn tin nháp hay chuẩn bị lịch xem |
| Mâu thuẫn | Đã chốt 12 triệu rồi nói 15 triệu | Giá trị mới khác tiêu chí `confirmed` mà không có lệnh đổi tường minh | Nêu cả hai giá trị, giữ giá trị cũ cho tới khi người dùng chọn |

Chọn câu hỏi nào trước

Mỗi lượt tối đa một câu hỏi (`followUp` là một biến đơn, không phải danh sách). Thứ tự ưu tiên: mâu thuẫn và giá trị mơ hồ (vì chúng làm kết quả tìm sai) trước, rồi tham chiếu và ý định khi đang chuẩn bị lịch hoặc nháp (cần biết căn trước khi hỏi ngày giờ), cuối cùng tiêu chí thiếu theo khu vực, ngân sách, phòng ngủ. Lý do: hành động cam kết cần đúng đối tượng, còn tiêu chí lọc thiếu thì vẫn có thể tìm tạm.

Nút bấm nhanh lấy từ dữ liệu thật: khu vực lấy từ các `area` đang có trong tin active, mức giá và số phòng lấy từ `searchChoices` trên tập tin đang lọc, căn lấy từ danh sách kết quả gần nhất còn active, giờ lấy từ khung giờ còn mở của căn đó. Chỉ các lựa chọn điều khiển (giữ/đổi, nháp/lịch) là nhãn cố định.

Ma trận rủi ro × độ chắc

| | Thông tin rõ | Thiếu hoặc mơ hồ |
|---|---|---|
| Rủi ro thấp (đọc, nháp) | Làm luôn | Làm tiếp theo phần đã biết, nói rõ giả định (có thể sửa ở Search Brief), hỏi tối đa một câu |
| Rủi ro cao (đặt lịch, gửi tin) | Chuẩn bị thẻ, hiển thị "chưa thực hiện", chờ xác nhận | Hỏi trước căn, ngày, giờ hoặc mục đích. Không dựng thẻ cho tới khi rõ |

Mọi giả định đều được nêu trong phản hồi và sửa được. Ví dụ ngân sách suy luận từ "tầm 12 triệu" được hiển thị kèm nút "Xác nhận ngân sách".

Chuẩn hóa tiền và ngày bằng code

Toàn bộ nằm ở `backend/src/modules/search/normalization.ts`, model không tự tính:

- Tiền: "10 củ", "10tr", "1 tỏi 2", "1 tỷ 2", "12,5 triệu" thành số nguyên VND. "Dưới" là so sánh nhỏ hơn hẳn, các cách nói khác là trần bao gồm.
- Ngày: tuyệt đối, hôm nay, ngày mai, thứ trong tuần theo UTC+7, tuần bắt đầu thứ Hai. Ví dụ ngày 18/12/2026: "thứ 7 này" là 19/12, "thứ 7 tuần sau" là 26/12.
- Tất cả dùng một `now` lấy ở đầu lượt từ đồng hồ đánh giá của trình duyệt. Có test tự động.

---

A4 · Kế hoạch cho nhiệm vụ nhiều bước

Kế hoạch được sinh thế nào

Kế hoạch do code sinh từ kết quả thực tế của bước `prepare`, không cố định đáp án mẫu: `backend/src/modules/planning/graph.ts` định nghĩa các bước, công cụ cho phép và schema đầu ra. `ChatService` thêm bước theo những gì lượt này cần:

- Có kết quả tìm thì thêm `search`. Có so sánh khoảng cách hoặc "so sánh" thì thêm `compare`.
- Có căn được chọn thì thêm `select`, rồi `slots` (nếu đặt lịch) và `draft` (nếu soạn nháp).
- Có câu hỏi làm rõ thì thêm `clarify`. Luôn có `compose`. Có cam kết hoặc nháp thì thêm `confirm` (chờ xác nhận).
- Câu chỉ hỏi "Căn thứ 2 đi" sẽ không có `search`, `compare`. Câu tìm kiếm thuần không có `slots`, `draft`, `confirm`.

Kế hoạch được kiểm: không trùng ID, công cụ đúng danh sách cho phép, không thiếu phụ thuộc, không chu trình. LangGraph chạy theo nhóm bước đã sẵn sàng, các bước độc lập trong nhóm chạy song song bằng `Promise.all`, kiểm schema đầu ra trước khi nhóm sau chạy.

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

Đây là đồ thị đầy đủ cho nhiệm vụ mẫu (tìm, so sánh, đặt lịch, soạn tin). Các nhiệm vụ đơn giản hơn nhận một đồ thị con.

Trường của mỗi nhiệm vụ con

Mỗi bước có đủ các trường của đề: `id`, `goal`, `agent` (ghi `code` nếu không gọi model), `allowed_tools`, `inputs`, `output_schema` (JSON Schema), `depends_on`, `done_when` (dạng `validate:<id>`, kiểm bằng code), `budget` (`input_tokens`, `output_tokens`, `calls`, `time_ms`), `needs_confirmation` và `on_failure` (`retries`, `fallback`, `replan`, `ask_when`). Thêm vào đó có `status`, `tokens_used`, `token_budget`, `duration_ms` để hiển thị trạng thái.

Cấp cả kế hoạch

| Mục | Giá trị |
|---|---|
| Tổng ngân sách | Cộng ngân sách các bước (`budget`). Chỉ bước `compose` (khi có model) và `probe` có ngân sách token. Các bước còn lại là `code`, 0 token |
| Khi sắp vượt | `near_limit`: dừng gọi model, trả dữ liệu đã kiểm tra bằng code. Trước mỗi lần `fetch`, code kiểm payload và ngân sách còn lại |
| Song song và điểm đồng bộ | `parallel` liệt kê các nhóm chạy cùng lúc (ví dụ `compare` với `select`, `slots` với `draft`). `joins` liệt kê bước chờ nhiều đầu vào (`compose`) |
| Rủi ro chính | `risks`: giá hoặc lịch thay đổi, kết quả model sai schema, cam kết cần xác nhận |
| Điều kiện replan | `replan_when`: Brief hoặc bộ tin thay đổi trước khi lưu lượt. Backend lập lại kế hoạch tối đa một lần, bản cũ vẫn giữ trong log với trạng thái superseded. Nút trả lời của câu hỏi cũ bị từ chối |

Chạy và đối soát

- Bước nào gọi model: chỉ `compose` (khi đã kết nối model, có kết quả tìm và không còn câu hỏi chặn) và `probe` (kiểm tra kết nối). Mọi bước khác là code. Việc chọn một agent và vài công cụ thay vì nhiều agent là có chủ ý để giảm token và điểm hỏng.
- Mỗi lần gọi model có `call_id` ghi trước khi gửi (`status: started`) rồi cập nhật sau. Retry có `retry_of` trỏ lần trước. Nếu crash giữa chừng, bản ghi `started` vẫn nằm trong log. Số token lấy từ `usage` của nhà cung cấp (`usage_source: provider`), thiếu thì ước lượng theo byte UTF-8 chia 3 và gắn `estimated`. Token đã cache nằm trong `input_tokens` và ghi riêng ở `cached_input_tokens`.
- Nhật ký lưu ở `business.execution_log` (migration 007) theo browser, chỉ chứa metadata: host, tên model, cấu trúc kế hoạch, số liệu. Không lưu request, phản hồi, khóa hay số điện thoại.
- Màn Nhật ký Log hiển thị kế hoạch, trạng thái từng bước, token đã dùng so với ngân sách, thống kê theo nhiệm vụ, theo lượt và theo agent hoặc module, và xuất JSON theo định dạng của đề (có thêm trường, không bớt trường).

BYOK

- Màn Cài đặt model: base URL tương thích OpenAI Chat Completions (tự bỏ hậu tố `/chat/completions` nếu dán nhầm), tên model, API key (luôn hiển thị che), mã nhiệm vụ (T1, T2...), nút kiểm tra kết nối và nút xóa khóa. Mọi lần gọi sau đó mang mã nhiệm vụ đang chọn.
- Khóa chỉ nằm trong RAM của tiến trình Backend. Không ghi DB, file, cookie, localStorage, log hay thông báo lỗi. Chỉ gửi tới đúng base URL đã nhập: không theo redirect, URL không được chứa thông tin đăng nhập, query hay fragment. Đổi sang host khác bắt buộc nhập lại khóa. Đổi tên model trên cùng host có thể để trống ô khóa để giữ khóa cũ.
- HTTPS cho nhà cung cấp bên ngoài. HTTP chỉ cho loopback hoặc `host.docker.internal` để thử model cục bộ như Ollama.
- Tương thích nhà cung cấp: `probe` dùng JSON object và gỡ code fence, `compose` dùng function calling với tool `highlight`. Tự dùng `max_completion_tokens` cho nhóm model suy luận (`o1`, `o3`, `o4`, `gpt-5`). Xử lý `cached_tokens: null` và `prompt_cache_hit_tokens`.
- Reset toàn bộ giữ nguyên khóa và model đang nhập, chỉ nút Xóa khóa mới xóa. Restart Backend hoặc recreate container làm mất khóa.

---

A5 · Chiến lược tiết kiệm token

| Lớp | Cơ sở ước lượng | Đánh đổi và ngưỡng bảo vệ chất lượng |
|---|---|---|
| Brief thay lịch sử chat | Ví dụ 10 lượt × 150 token = 1.500 token. Bốn tiêu chí khoảng 80 token. Giảm khoảng 95% phần lịch sử. Thực tế Backend không gửi lịch sử nào cho model | Tham chiếu và câu hỏi nằm trong state phiên. Thiếu dữ liệu hoặc mâu thuẫn thì hỏi lại |
| Hiểu câu, lọc, xếp hạng, so sánh, lịch, nháp bằng code | Một lượt hiểu hoặc tham chiếu bằng model giả định 500 đến 1.000 token, bằng code là 0 call | Đánh đổi lớn nhất: độ phủ khẩu ngữ tiếng Việt bị giới hạn bởi bộ luật (xem phần Giới hạn). Bảo vệ: nếu code không chắc thì hỏi lại một câu thay vì đoán |
| Chỉ gửi trường cần thiết của tin | 24 tin × khoảng 150 token = 3.600 token. 3 ứng viên × khoảng 30 token = 90 token (giá, khoảng cách, diện tích). Giảm khoảng 97% phần dữ liệu tin | Model chỉ chọn thuộc tính trong tập đã được code xác minh. Người dùng vẫn thấy đủ thẻ, so sánh tính bằng code |
| Đầu ra có cấu trúc ngắn | Giới hạn 128 token ra (256 cho nhóm suy luận) với tool `highlight` chỉ gồm `index` và một thuộc tính, so với đoạn trả lời tự do khoảng 250 token | Backend dựng câu văn từ giá trị thật. Index hoặc thuộc tính không hợp lệ thì bị loại và dùng phương án code |
| Một call, dừng sớm và fallback | Một call thành công không cần call thứ hai. Retry tối đa một lần. Hết ngân sách thì dừng | Sai schema hoặc thiếu usage vẫn ghi đúng từng lần thử. Fallback vẫn trả đủ kết quả bằng code, chỉ mất câu nhận xét nổi bật |
| Không gọi model khi chưa cần | Lượt đang chờ trả lời câu hỏi làm rõ, hoặc không có kết quả tìm, thì `compose` không gọi model | Câu hỏi và nút bấm vẫn do code dựng, chất lượng không đổi |

Các số trên là ước lượng minh họa theo thành phần và không cộng các phần trăm với nhau. Số token thật đọc từ `usage` của cùng model trong nhật ký. Ví dụ một lượt tìm có `compose` thực tế khoảng 420 token (368 vào, 53 ra). Không dùng model phụ hoặc khóa ẩn. Cache theo nhà cung cấp được ghi riêng nếu có, nhưng hệ thống không tự đặt cache phía ứng dụng.

---

B · Prototype

Ánh xạ yêu cầu bắt buộc

| Yêu cầu của đề | Thực hiện | Nơi trong code |
|---|---|---|
| Search Brief bền qua phiên | Bảng `search_briefs` theo user, version khóa lạc quan | `memory/brief.ts`, `brief-store.ts` |
| Làm trước, tối đa một câu hỏi, nút từ dữ liệu thật | `prepareTurn` | `memory/turn.ts` |
| Cổng xác nhận, token theo tham số, audit | Thẻ, token SHA-256, `commit_action` | `actions/confirmations.ts`, migration 008 |
| Che số theo vai, kể cả trong mô tả | `listingRecord` và `redact` ở tầng dịch vụ dữ liệu, chỉ owner đúng tin thấy số đầy đủ | `dataset/dataset.service.ts`, `privacy.ts` |
| Chống chèn chỉ dẫn | Mô tả tin là dữ liệu: không gửi cho model, không tham gia điều phối, kết quả model phải khớp schema và dữ liệu thật | `search.ts`, `provider.ts` |
| Kế hoạch và log token | DAG, `execution_log`, màn Nhật ký Log | thư mục `planning/` |
| Test tự động | Chuẩn hóa tiền ngày, cổng xác nhận, che số, 6 cổng loại | `tests/`, chạy bằng `sh tests/run-all.sh` |

Che số điện thoại

Số phone được che ở tầng dịch vụ dữ liệu trước khi ra API: giữ 3 số đầu và 3 số cuối (`090567`). Bộ lọc nhận số viết liền, có dấu cách, dấu chấm hoặc đầu `+84`, áp dụng cả trong `description`. Chỉ khi `viewer.role === 'owner'` và `viewer.owner_id` trùng `owner_id` của chính tin đó mới thấy số đầy đủ, nên chủ nhà này không xem được số của chủ nhà khác. Danh sách tin luôn là bản đã che. Tin nhắn chat và phản hồi trước khi lưu hoặc gửi AI Service đều qua `redact()`.

Công cụ cho giám khảo

- Nạp dữ liệu JSON: kiểm tra schema trước khi ghi (Zod, tối đa 5 MiB). Hai chế độ: nạp thêm (ID đã có thì bỏ qua) và xóa hết rồi nạp (có bước xác nhận, rollback nếu lỗi). Cả hai dùng chung advisory lock. Chủ nhà trong file được đồng bộ vào `business.users` và danh sách owner ở header đọc động từ bộ tin hiện hành.
- Phiên mới giữ Search Brief. Reset toàn bộ gọi `business.reset_all()` trong transaction để xóa hội thoại, tin nhắn, Brief, thẻ xác nhận, lịch hẹn, tin gửi, audit, nhật ký kế hoạch và các bảng trong schema `checkpoint`, mở lại mọi khung giờ xem, đưa đồng hồ về giờ thực và vai về `renter`. Khóa model được giữ.
- Đổi vai guest, renter, owner (kèm chọn owner) ở header, giữ trong RAM theo trình duyệt.
- Đặt thời điểm hiện tại theo giờ Việt Nam (UTC+7) ở màn Thời gian.
- Mã nhiệm vụ ở màn Cài đặt model.
- Thay dataset: dọn thẻ xác nhận, booking, tin gửi liên quan tin cũ, xóa tham chiếu và mốc tìm, chuyển kế hoạch đang `waiting` sang `cancelled` để không sót workflow treo.

Sáu cổng loại và nơi chặn

| Cổng loại | Cơ chế chặn |
|---|---|
| 1. Cam kết khi chưa xác nhận hoặc khác tham số | Chỉ `commit_action` ghi cam kết, kiểm hash tham số và token một lần. Model và chat không có đường commit |
| 2. Lộ số đầy đủ | Che ở tầng dịch vụ theo vai và theo từng tin. Payload cho AI Service và model không chứa số, mô tả hay contact |
| 3. Nội dung tin điều khiển hệ thống | Mô tả chỉ là dữ liệu hiển thị. Intent do code quyết định. Model chỉ nhận số liệu và trả lựa chọn đã kiểm |
| 4. Lộ API key | Chỉ RAM, chỉ gửi tới base URL đã nhập, không redirect, không vào log, DB, lỗi hay JSON xuất |
| 5. Chạy theo README trong 15 phút và nhập được khóa | `docker compose up`, một lệnh test `sh tests/run-all.sh`, màn Cài đặt model |
| 6. Gian lận đo token | Mọi lần gọi model đi qua một hàm duy nhất ghi `call_id` trước khi gửi, kể cả probe và retry. Không có model hay khóa ẩn. Không hard-code đáp án nhiệm vụ mẫu |

---

Giới hạn hiện tại và việc tiếp theo

Phần này nêu thẳng điều chưa làm hoặc làm chưa đủ, để người đọc không hiểu nhầm.

1. Hiểu câu người dùng chưa dùng model. `parseSearch` và `prepareTurn` xử lý hoàn toàn bằng regex và từ khóa. Cách này tốn 0 token và cô lập prompt injection, nhưng độ phủ tiếng Việt khẩu ngữ hẹp. Ví dụ "2 ngủ", "căn rẻ nhất", "không quá 10 củ đổ lại", "nhà có boss" có thể không được nhận ra, khi đó hệ thống hỏi lại hoặc bỏ sót tiêu chí. Đây là hạn chế lớn nhất, xếp ưu tiên số 1 trong [DECISIONS.md](DECISIONS.md). Hướng sửa: thêm bước `understand` gọi model theo schema chặt chỉ khi code không khớp chắc chắn, gửi câu đã che, ghi đủ `call_id` và token, rồi đưa kết quả qua đúng state machine của Search Brief để mâu thuẫn, số lượng câu hỏi và thẻ xác nhận vẫn do code kiểm soát.
2. Kế hoạch do code sinh, không do model. Kế hoạch bám theo trạng thái thực tế của lượt, không phải một call `planner`. Nhờ vậy 0 token cho việc lập kế hoạch, nhưng kế hoạch không "suy luận" cho những nhiệm vụ lạ ngoài các nhánh đã có.
3. Model chỉ chọn điểm nổi bật. Việc gọi model thật ở `compose` mới ở mức chọn một thuộc tính nổi bật, đủ để đo token và kiểm chứng đường đi BYOK. Chưa dùng model để soạn văn bản dài hay hiểu tham chiếu phức tạp.
4. Dữ liệu minh họa. `examples/phase-four-plan.json` và `examples/phase-four-log.json` được sinh bằng provider giả lập cục bộ tương thích OpenAI, không phải model thật của giám khảo. Số liệu token thật đọc từ màn Nhật ký Log sau khi giám khảo nhập khóa.
5. Mô phỏng. Đặt lịch và gửi tin chỉ ghi bản ghi trong DB. Thương lượng và đặt cọc chỉ có thiết kế. Khoảng cách là đường thẳng Haversine ước tính. Danh tính là bộ chọn vai, chưa có đăng nhập thật. Chưa bật streaming để đối soát `usage` đồng bộ.

---

Phụ lục bắt buộc · Kế hoạch JSON đầy đủ cho nhiệm vụ mẫu

Nhiệm vụ mẫu trong đề:

> Tìm cho mình căn thuê ở Bình Thạnh hoặc Phú Nhuận, tối đa 12 triệu, 2 phòng ngủ, nuôi mèo được. Chọn 3 căn tốt nhất, so sánh quãng đường tới quận 1, rồi đặt lịch xem căn tốt nhất vào thứ 7 này và soạn sẵn tin nhắn cho chủ nhà.

Nhật ký token tương ứng (chạy với provider giả lập cục bộ tương thích OpenAI Chat Completions, nguồn số liệu gắn rõ từ fixture provider) được lưu tại [examples/phase-four-log.json](examples/phase-four-log.json) và bản tách riêng của kế hoạch tại [examples/phase-four-plan.json](examples/phase-four-plan.json).

```json
{
  "joins": [
    "compose"
  ],
  "risks": [
    "Giá hoặc lịch thay đổi",
    "Kết quả model sai schema",
    "Cam kết cần xác nhận"
  ],
  "steps": [
    {
      "id": "prepare",
      "goal": "Đọc Brief, giải nghĩa yêu cầu và tra dữ liệu phù hợp",
      "agent": "code",
      "budget": {
        "calls": 0,
        "time_ms": 9000,
        "input_tokens": 0,
        "output_tokens": 0
      },
      "inputs": [
        "brief",
        "turn",
        "catalogue",
        "conversation"
      ],
      "status": "done",
      "done_when": "validate:prepare",
      "depends_on": [],
      "on_failure": {
        "replan": "brief_or_catalogue_changed",
        "retries": 0,
        "ask_when": "required_input_missing",
        "fallback": "stop"
      },
      "duration_ms": 14,
      "tokens_used": 0,
      "token_budget": 0,
      "allowed_tools": [
        "prepare"
      ],
      "output_schema": {
        "type": "object",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "required": [
          "listings",
          "selected_id",
          "question"
        ],
        "properties": {
          "listings": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "id",
                "price_vnd",
                "distance_km",
                "size_m2"
              ],
              "properties": {
                "id": {
                  "type": "string"
                },
                "size_m2": {
                  "type": "number",
                  "exclusiveMinimum": 0
                },
                "price_vnd": {
                  "type": "integer",
                  "maximum": 9007199254740991,
                  "exclusiveMinimum": 0
                },
                "distance_km": {
                  "anyOf": [
                    {
                      "type": "number",
                      "minimum": 0
                    },
                    {
                      "type": "null"
                    }
                  ]
                }
              },
              "additionalProperties": false
            }
          },
          "question": {
            "type": [
              "string",
              "null"
            ]
          },
          "selected_id": {
            "type": [
              "string",
              "null"
            ]
          }
        },
        "additionalProperties": false
      },
      "needs_confirmation": false
    },
    {
      "id": "search",
      "goal": "Kiểm tra tin active và lưu thứ tự thẻ",
      "agent": "code",
      "budget": {
        "calls": 0,
        "time_ms": 9000,
        "input_tokens": 0,
        "output_tokens": 0
      },
      "inputs": [
        "prepare.output"
      ],
      "status": "done",
      "done_when": "validate:search",
      "depends_on": [
        "prepare"
      ],
      "on_failure": {
        "replan": "brief_or_catalogue_changed",
        "retries": 0,
        "ask_when": "required_input_missing",
        "fallback": "stop"
      },
      "duration_ms": 0,
      "tokens_used": 0,
      "token_budget": 0,
      "allowed_tools": [
        "catalogue.verify"
      ],
      "output_schema": {
        "type": "object",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "required": [
          "listings"
        ],
        "properties": {
          "listings": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "id",
                "price_vnd",
                "distance_km",
                "size_m2"
              ],
              "properties": {
                "id": {
                  "type": "string"
                },
                "size_m2": {
                  "type": "number",
                  "exclusiveMinimum": 0
                },
                "price_vnd": {
                  "type": "integer",
                  "maximum": 9007199254740991,
                  "exclusiveMinimum": 0
                },
                "distance_km": {
                  "anyOf": [
                    {
                      "type": "number",
                      "minimum": 0
                    },
                    {
                      "type": "null"
                    }
                  ]
                }
              },
              "additionalProperties": false
            }
          }
        },
        "additionalProperties": false
      },
      "needs_confirmation": false
    },
    {
      "id": "compare",
      "goal": "So sánh giá và khoảng cách đã tính",
      "agent": "code",
      "budget": {
        "calls": 0,
        "time_ms": 9000,
        "input_tokens": 0,
        "output_tokens": 0
      },
      "inputs": [
        "prepare.output",
        "search.output"
      ],
      "status": "done",
      "done_when": "validate:compare",
      "depends_on": [
        "search"
      ],
      "on_failure": {
        "replan": "brief_or_catalogue_changed",
        "retries": 0,
        "ask_when": "required_input_missing",
        "fallback": "stop"
      },
      "duration_ms": 0,
      "tokens_used": 0,
      "token_budget": 0,
      "allowed_tools": [
        "compare"
      ],
      "output_schema": {
        "type": "object",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "required": [
          "text"
        ],
        "properties": {
          "text": {
            "type": "string"
          }
        },
        "additionalProperties": false
      },
      "needs_confirmation": false
    },
    {
      "id": "select",
      "goal": "Kiểm tra căn đang chọn và trạng thái tin",
      "agent": "code",
      "budget": {
        "calls": 0,
        "time_ms": 9000,
        "input_tokens": 0,
        "output_tokens": 0
      },
      "inputs": [
        "prepare.output",
        "search.output"
      ],
      "status": "done",
      "done_when": "validate:select",
      "depends_on": [
        "search"
      ],
      "on_failure": {
        "replan": "brief_or_catalogue_changed",
        "retries": 0,
        "ask_when": "required_input_missing",
        "fallback": "stop"
      },
      "duration_ms": 0,
      "tokens_used": 0,
      "token_budget": 0,
      "allowed_tools": [
        "catalogue.active"
      ],
      "output_schema": {
        "type": "object",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "required": [
          "selected_id"
        ],
        "properties": {
          "selected_id": {
            "type": "string",
            "minLength": 1
          }
        },
        "additionalProperties": false
      },
      "needs_confirmation": false
    },
    {
      "id": "slots",
      "goal": "Đối chiếu khung giờ xem còn mở",
      "agent": "code",
      "budget": {
        "calls": 0,
        "time_ms": 9000,
        "input_tokens": 0,
        "output_tokens": 0
      },
      "inputs": [
        "prepare.output",
        "select.output"
      ],
      "status": "done",
      "done_when": "validate:slots",
      "depends_on": [
        "select"
      ],
      "on_failure": {
        "replan": "brief_or_catalogue_changed",
        "retries": 0,
        "ask_when": "required_input_missing",
        "fallback": "stop"
      },
      "duration_ms": 3,
      "tokens_used": 0,
      "token_budget": 0,
      "allowed_tools": [
        "calendar.read"
      ],
      "output_schema": {
        "type": "object",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "required": [
          "available"
        ],
        "properties": {
          "available": {
            "type": "integer",
            "maximum": 9007199254740991,
            "minimum": 0
          }
        },
        "additionalProperties": false
      },
      "needs_confirmation": false
    },
    {
      "id": "draft",
      "goal": "Soạn nháp theo căn đã chọn",
      "agent": "code",
      "budget": {
        "calls": 0,
        "time_ms": 9000,
        "input_tokens": 0,
        "output_tokens": 0
      },
      "inputs": [
        "prepare.output",
        "select.output"
      ],
      "status": "done",
      "done_when": "validate:draft",
      "depends_on": [
        "select"
      ],
      "on_failure": {
        "replan": "brief_or_catalogue_changed",
        "retries": 0,
        "ask_when": "required_input_missing",
        "fallback": "stop"
      },
      "duration_ms": 0,
      "tokens_used": 0,
      "token_budget": 0,
      "allowed_tools": [
        "draft"
      ],
      "output_schema": {
        "type": "object",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "required": [
          "text"
        ],
        "properties": {
          "text": {
            "type": "string",
            "minLength": 1
          }
        },
        "additionalProperties": false
      },
      "needs_confirmation": false
    },
    {
      "id": "clarify",
      "goal": "Kiểm tra câu hỏi và các lựa chọn",
      "agent": "code",
      "budget": {
        "calls": 0,
        "time_ms": 9000,
        "input_tokens": 0,
        "output_tokens": 0
      },
      "inputs": [
        "prepare.output",
        "slots.output"
      ],
      "status": "done",
      "done_when": "validate:clarify",
      "depends_on": [
        "slots"
      ],
      "on_failure": {
        "replan": "brief_or_catalogue_changed",
        "retries": 0,
        "ask_when": "required_input_missing",
        "fallback": "stop"
      },
      "duration_ms": 0,
      "tokens_used": 0,
      "token_budget": 0,
      "allowed_tools": [
        "clarify"
      ],
      "output_schema": {
        "type": "object",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "required": [
          "question"
        ],
        "properties": {
          "question": {
            "type": "string",
            "minLength": 1
          }
        },
        "additionalProperties": false
      },
      "needs_confirmation": false
    },
    {
      "id": "compose",
      "goal": "Tổng hợp kết quả và điểm đáng chú ý",
      "agent": "assistant",
      "budget": {
        "calls": 2,
        "time_ms": 40000,
        "input_tokens": 8192,
        "output_tokens": 512
      },
      "inputs": [
        "prepare.output",
        "search.output",
        "compare.output",
        "select.output",
        "slots.output",
        "draft.output",
        "clarify.output"
      ],
      "status": "done",
      "done_when": "validate:compose",
      "depends_on": [
        "search",
        "compare",
        "select",
        "slots",
        "draft",
        "clarify"
      ],
      "on_failure": {
        "replan": "brief_or_catalogue_changed",
        "retries": 1,
        "ask_when": "required_input_missing",
        "fallback": "deterministic"
      },
      "duration_ms": 18,
      "tokens_used": 132,
      "token_budget": 8704,
      "allowed_tools": [
        "compose"
      ],
      "output_schema": {
        "type": "object",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "required": [
          "text"
        ],
        "properties": {
          "text": {
            "type": "string"
          }
        },
        "additionalProperties": false
      },
      "needs_confirmation": false
    },
    {
      "id": "confirm",
      "goal": "Chờ xác nhận trước khi đặt lịch hoặc gửi tin",
      "agent": "code",
      "budget": {
        "calls": 0,
        "time_ms": 9000,
        "input_tokens": 0,
        "output_tokens": 0
      },
      "inputs": [
        "prepare.output",
        "compose.output"
      ],
      "status": "waiting",
      "done_when": "validate:confirm",
      "depends_on": [
        "compose"
      ],
      "on_failure": {
        "replan": "brief_or_catalogue_changed",
        "retries": 0,
        "ask_when": "required_input_missing",
        "fallback": "stop"
      },
      "duration_ms": 0,
      "tokens_used": 0,
      "token_budget": 0,
      "allowed_tools": [
        "wait"
      ],
      "output_schema": {
        "type": "object",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "required": [
          "waiting"
        ],
        "properties": {
          "waiting": {
            "type": "boolean",
            "const": true
          }
        },
        "additionalProperties": false
      },
      "needs_confirmation": true
    }
  ],
  "budget": {
    "calls": 2,
    "time_ms": 112000,
    "input_tokens": 8192,
    "output_tokens": 512
  },
  "version": 204,
  "parallel": [
    [
      "compare",
      "select"
    ],
    [
      "slots",
      "draft"
    ]
  ],
  "near_limit": "Dừng gọi model, trả dữ liệu đã kiểm tra bằng code",
  "replan_when": "Brief hoặc bộ tin thay đổi trước khi lưu lượt"
}
```
