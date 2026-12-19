# GoFind · Kế hoạch triển khai trong 8 giờ

Mỗi phase kết thúc bằng một kịch bản chạy thử. [Bảng đối chiếu 88 việc nhỏ](implementation-tracker.md) liên kết từng việc với yêu cầu trong đề. Cập nhật trạng thái và bằng chứng trong [bảng Excel](implementation-tracker.xlsx). Một nhóm DEV dưới đây hoàn thành khi đã chốt các việc nhỏ cùng mã. Mã DEV dùng để quản lý công việc phát triển, tách riêng với mã đánh giá T1, T2 của giám khảo.

**Đã triển khai Phase 1 đến Phase 5 (74/88 việc).** Docker Compose chạy trên volume mới và volume cũ. Phase 3 đã kiểm tra Search Brief theo user, hội thoại qua phiên và câu hỏi làm rõ. Kết quả mong đợi và cách chạy nằm trong [kịch bản Phase 3](phase-three-tests.md) và [kịch bản Phase 4](phase-four-tests.md). Phase 4 đã thử nghiệm với provider cục bộ. Phase 5 có [kịch bản test riêng](phase-five-tests.md).

| Phase | Thời gian tính từ lúc bắt đầu | Ngân sách | Kết quả cần trình diễn |
|---|---|---:|---|
| 1 | 00h00 – 00h50 | 50 phút | Chat ở chế độ mock qua ba ứng dụng |
| 2 | 00h50 – 02h05 | 75 phút | Nạp dataset và tìm nhà đúng quyền |
| 3 | 02h05 – 03h15 | 70 phút | Nhớ nhu cầu qua phiên và hỏi đúng một câu khi cần |
| 4 | 03h15 – 05h00 | 105 phút | Chạy kế hoạch nhiều bước, đo token với model cấu hình được |
| 5 | 05h00 – 06h30 | 90 phút | Chọn giờ, sửa thẻ, xác nhận và kiểm tra audit |
| 6 | 06h30 – 08h00 | 90 phút | Chạy thử như giám khảo, sửa lỗi và hoàn thiện bài nộp |

Đây là ngân sách đề xuất cho một người, đã tính cả việc nối giao diện và viết test trong từng phase. Nếu thời gian 8 giờ đã bắt đầu, trừ thời gian đã dùng trước khi áp dụng. Trong giờ đầu, ưu tiên làm rõ cách chọn owner và phạm vi mô phỏng đặt lịch, gửi tin. Ghi giả định vào DECISIONS.md nếu chưa có trả lời.

## Phase 1 · Chạy được từ trình duyệt tới AI Service

| Việc | Phụ thuộc | Phạm vi | Tiêu chí hoàn thành |
|---|---|---|---|
| [x] DEV-01 · Chốt hợp đồng API | — | Cả ba ứng dụng | Có mẫu request và response cho chat, thẻ kết quả, câu hỏi, plan, lỗi và luồng xác nhận. Phân biệt user, conversation, turn, run và task ID. |
| [x] DEV-02 · Khởi tạo ứng dụng và Compose | DEV-01 | React, hai NestJS, PostgreSQL | Bốn container khởi động. Frontend gọi Backend. Backend gọi được AI Service qua mạng nội bộ. |
| [x] DEV-03 · Kết nối DB và chat mock | DEV-02 | Backend, AI Service, Frontend | Migration chạy trên DB trống, restart an toàn. Tách quyền schema. Gửi tin từ trình duyệt nhận phản hồi mock, lưu tin đã lọc. Ghi cách chạy vào README. |

**Demo** — Chạy `docker compose up`, mở trình duyệt, gửi tin không cần API key. Xác nhận Backend nhận phản hồi từ AI Service.

## Phase 2 · Tìm kiếm trên dữ liệu có thể thay thế

| Việc | Phụ thuộc | Phạm vi | Tiêu chí hoàn thành |
|---|---|---|---|
| [x] DEV-04 · Import và dữ liệu mẫu | DEV-03 | Backend, data, Frontend | Nạp thêm và xóa rồi nạp lại đúng schema places/listings. Có ít nhất 20 tin đăng mẫu, gồm tin trùng, tin giá cũ, tin có số điện thoại trong mô tả và ít nhất 3 tin chèn chỉ dẫn. Chỉ dùng tên và số điện thoại giả. File sai không phá dữ liệu hiện có. |
| [x] DEV-05 · Đổi vai và che số | DEV-04 | Backend, Frontend | Chọn guest, renter và owner cụ thể. Test API với owner đúng và sai tin, số viết liền, có dấu chấm, dấu cách, +84. Dữ liệu cấp cho AI luôn được lọc. |
| [x] DEV-06 · Chuẩn hóa và đồng hồ | DEV-03 | Backend, Frontend | Test tự động tiền và ngày tiếng Việt gồm “10 củ”, “1 tỏi 2”, “thứ 7 tuần sau”. Đổi giờ Việt Nam trên UI làm thay đổi ngày tra cứu và kết quả kiểm tra giá cũ. |
| [x] DEV-07 · Tìm, xếp hạng và hiển thị thẻ | DEV-04, DEV-05, DEV-06 | Backend, Frontend | Lọc tiêu chí bắt buộc, nhóm tin trùng, cảnh báo giá trên 30 ngày, so sánh top K. Tính khoảng cách ước tính theo places. Thiếu địa điểm thì báo rõ. Kiểm tra cả khi có ít hơn K kết quả. |

**Demo** — Thay file dữ liệu, tìm theo ngân sách và thú cưng, đổi owner rồi kiểm tra cả phản hồi API. Tin có chỉ dẫn lạ không thay đổi hành vi ứng dụng.

## Phase 3 · Nhớ người dùng và làm rõ nhu cầu

| Việc | Phụ thuộc | Phạm vi | Tiêu chí hoàn thành |
|---|---|---|---|
| [x] DEV-08 · Quản lý Search Brief | DEV-06 | Backend, Frontend | Xem, sửa, xóa từng tiêu chí. Code kiểm soát bốn trạng thái, nguồn, thời điểm và version. Suy luận không tự chuyển thành xác nhận. |
| [x] DEV-09 · Phiên mới và tham chiếu | DEV-07, DEV-08 | Backend, Frontend | “Căn thứ 2” trả đúng ID theo thứ tự thẻ. Phiên mới giữ Brief, bỏ tham chiếu cũ. “Có căn nào mới?” dùng mốc tìm kiếm trước. |
| [x] DEV-10 · Hiểu yêu cầu và chọn câu hỏi | DEV-09 | AI Service, Backend, Frontend | Dùng chung schema intent cho parser và mock. Phát hiện thiếu tiêu chí, tham chiếu, giá trị, ý định mơ hồ và mâu thuẫn. Làm trước phần an toàn, hỏi tối đa một câu với lựa chọn từ dữ liệu, hiển thị giả định có thể sửa. |

**Demo** — Tìm nhà, chọn căn thứ hai, mở phiên mới, nạp thêm tin rồi hỏi căn mới. Đưa ra hai mức ngân sách mâu thuẫn để kiểm tra cả hai được hiển thị và giá trị cũ chưa bị ghi đè.

## Phase 4 · Lập kế hoạch, thực thi và đo token

| Việc | Phụ thuộc | Phạm vi | Tiêu chí hoàn thành |
|---|---|---|---|
| [x] DEV-11 · Cấu hình model và nhật ký từng lần gọi | DEV-03 | AI Service, Backend, Frontend | Nhập base URL, model, key dạng che, test và xóa khóa. Khóa ở RAM, chỉ chuyển tới đích đã cấu hình qua luồng tin cậy. Ghi mọi lần gọi, kể cả test và retry, dưới mã nhiệm vụ đang chọn. Tắt retry ngầm hoặc đo được từng lần thử. |
| [x] DEV-12 · Sinh DAG theo intent | DEV-10 | AI Service | Tạo plan JSON theo yêu cầu thực, đủ trường từng bước theo đề. Kiểm tra vòng lặp, dependency, tool, schema, điều kiện hoàn tất và ngân sách tổng. Đổi câu hỏi phải thay đổi tập bước phù hợp. |
| [x] DEV-13 · Chạy DAG bằng LangGraph.js | DEV-11, DEV-12 | AI Service, Backend | Cho phép chạy bước độc lập song song, đồng bộ đúng chỗ. Chỉ gọi model khi cần. Kiểm tra output, giới hạn retry, dừng khi thiếu ngân sách, tạo phiên bản mới khi đổi tiêu chí. |
| [x] DEV-14 · Hiển thị và xuất báo cáo | DEV-13 | Cả ba ứng dụng | Xem plan, trạng thái từng bước và token dùng/ngân sách. Nhóm theo task, turn, module. Export JSON đủ trường, tính cả retry, không cộng cached hai lần, đánh dấu estimated nếu thiếu usage. Task 0 call vẫn xuất hiện. |

**Demo** — Chạy câu tìm và so sánh nhiều căn. Đổi tiêu chí và kiểm tra phiên bản kế hoạch. Đối chiếu nhật ký với số request provider nhận. Nếu chưa có key, dùng provider giả lập tương thích Chat Completions để thử cả lỗi và retry, ghi rõ nguồn số liệu.

## Phase 5 · Xác nhận hành động từ giao diện

| Việc | Phụ thuộc | Phạm vi | Tiêu chí hoàn thành |
|---|---|---|---|
| [x] DEV-15 · Lấy lịch và soạn nháp | DEV-07, DEV-13 | AI Service, Backend, Frontend | Lấy lịch thật và chuẩn bị tin nhắn trước khi hỏi giờ. Tạm dừng rồi tiếp tục đúng workflow bằng checkpoint PostgreSQL. Chưa có booking hoặc tin gửi. |
| [x] DEV-16 · Thẻ xác nhận và giao dịch | DEV-05, DEV-15 | Cả ba ứng dụng | Thẻ hiện đủ tham số. Sửa thẻ thu hồi token cũ. Backend kiểm tra actor, hash, hạn dùng và lịch trống rồi gọi commit_action. Đặt lịch và gửi tin có xác nhận độc lập. Mỗi thành công ghi audit. |
| [x] DEV-17 · Test qua API và xử lý xung đột | DEV-16 | Backend, AI Service | Chặn token thiếu, sai người, hết hạn, bị sửa, đã dùng và câu lệnh chat bỏ qua xác nhận. Hai người chọn cùng slot chỉ một người thành công. Người còn lại được chọn giờ mới. |

**Demo** — Sửa lịch 9 giờ sang 15 giờ, thử token cũ rồi xác nhận thẻ mới hai lần. Database có đúng một booking lúc 15 giờ, một audit thành công và không có tin gửi nếu người dùng chỉ yêu cầu soạn nháp.

## Phase 6 · Diễn tập và bàn giao

| Việc | Phụ thuộc | Phạm vi | Tiêu chí hoàn thành |
|---|---|---|---|
| [ ] DEV-18 · Kiểm tra công cụ giám khảo | DEV-14, DEV-17 | Cả ba ứng dụng | Phiên mới giữ Brief. Reset toàn bộ xóa cả state AI, checkpoint và khóa trong RAM. Import thay thế không còn tham chiếu cũ. Đổi task ID áp dụng cho lần gọi tiếp theo. |
| [ ] DEV-19 · Chạy thử từ môi trường sạch | DEV-18 | Docker, kiểm thử | Chạy README trên volume thử riêng trong 15 phút. Chạy bộ test tự động, nhiệm vụ mẫu và biến thể đổi địa điểm, giá, ngày, ID. Kiểm tra cả API, payload tới provider, log, checkpoint và file export để phát hiện rò rỉ. |
| [ ] DEV-20 · Hoàn thiện tài liệu và ví dụ | DEV-19 | Tài liệu | README có cách chạy và test. ARCHITECTURE.md có sơ đồ, bộ nhớ, ma trận rủi ro, quy tắc hỏi, kế hoạch JSON đầy đủ của đề và ước lượng tiết kiệm token kèm đánh đổi. Lưu log mẫu đúng schema. DECISIONS.md ghi giả định, cách dùng AI và phần còn thiếu theo ưu tiên. |

**Khi thiếu giờ** — Giữ giao diện dạng bảng, bỏ hiệu ứng, đồ thị tương tác, streaming, đăng nhập thật và bản đồ. Giữ thời gian kiểm tra sáu cổng loại. Đến giới hạn 8 giờ thì dừng và ghi rõ phần chưa xong. Không ghi số token giả lập thành số đo thực tế.

## Việc có thể làm song song sau khi chốt hợp đồng API

- Sau DEV-03, nhánh dữ liệu DEV-04/05, nhánh chuẩn hóa DEV-06 và cấu hình model DEV-11 có thể thực hiện độc lập.
- Sau DEV-10, có thể dựng giao diện kế hoạch từ JSON mẫu trong khi triển khai DEV-12/13. Dùng dữ liệu thật khi nghiệm thu DEV-14.
- Cập nhật tài liệu và test cùng từng task. DEV-20 dành cho đối chiếu và hoàn thiện.
