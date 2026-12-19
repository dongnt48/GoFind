# Quyết định triển khai

## Phase 1

- Bắt đầu triển khai trong workspace lúc 21h04 ngày 18/12/2026 theo giờ Việt Nam. Cửa sổ 8 giờ tính từ mốc kỹ thuật này kết thúc lúc 05h04 hôm sau. Giờ bắt đầu chính thức của bài thi chưa được cung cấp.
- Hai điểm cần làm rõ trong giờ đầu là cách chọn danh tính owner khi đổi vai và phạm vi tích hợp lịch hẹn, gửi tin. Tạm giả định giám khảo chọn owner theo ID trong file và hai hành động được mô phỏng nội bộ. Chưa liên hệ bên ngoài.
- Tách Frontend, Backend và AI Service để phát triển và build độc lập. Dùng PostgreSQL 17 với ba schema. Cổng 3000 và 8080 trên máy đang bận nên dùng cổng 3100 có thể thay đổi. Chỉ công bố cổng giao diện trên loopback.
- Dữ liệu chỉ dùng cho prototype cục bộ. Mật khẩu database trong Compose là giá trị phát triển. Cookie ngẫu nhiên phân tách lịch sử giữa các trình duyệt, chưa có đăng nhập. Dùng SQL khởi tạo volume mới và Prisma cho các bảng chat. Thay đổi schema trên volume cũ sẽ cần migration tiếp theo.
- Chế độ mock dùng LangGraph.js với hai bước thu thập tiêu chí cơ bản và soạn phản hồi. Chỉ nhận diện một số khu vực, đơn vị tiền và cách diễn đạt, chưa có tìm kiếm thực. Dữ liệu giả trong nút gợi ý dùng để soạn câu, chưa phải lựa chọn từ dataset.
- Bản chat lọc các mẫu số điện thoại Việt Nam, email và chuỗi khóa dạng sk-. Không nhập bí mật hoặc dữ liệu cá nhân thật. Bộ lọc này chưa thay thế kiểm thử phân quyền dữ liệu tin đăng ở Phase 2.
- Sử dụng Codex hỗ trợ phân tích đề, chia task, soạn tài liệu, lập trình, tạo giao diện và chạy kiểm thử. Người nộp cần rà soát và chịu trách nhiệm về code.

## Phạm vi tiếp theo

Thứ tự dự kiến là nhập và tìm kiếm dữ liệu theo vai, Search Brief và hội thoại qua phiên, kế hoạch nhiều bước và BYOK, hành động có xác nhận, cuối cùng là kiểm thử và hoàn chỉnh tài liệu. Các mục này chưa được nghiệm thu.

## DEV-04.01 · Kiểm tra file dữ liệu

- Dùng Zod trong Backend. Chấp nhận file JSON tối đa 5 MiB, kể cả BOM UTF-8. Hai mảng có thể rỗng. Kiểm tra toàn bộ trường bắt buộc theo đề, kiểu dữ liệu, phạm vi tọa độ, giá, phòng ngủ, diện tích và định dạng ngày giờ.
- ID trùng trong cùng mảng bị báo lỗi để tránh hai bản ghi tranh cùng khóa chính. Tin cùng căn khác ID vẫn hợp lệ để bước xử lý tin trùng phân tích sau. Trường mở rộng ngoài định dạng đề được bỏ qua khi đọc schema.
- API trả vị trí trường và thông báo cố định, tối đa 100 lỗi chi tiết kèm tổng số lỗi. Nội dung liên hệ và mô tả không được trả lại trong kết quả kiểm tra.

## DEV-04.02 · Bộ dữ liệu mẫu

- Tạo 24 tin đăng mẫu với nhiều khu vực, mức giá và chính sách thú cưng. Giữ ngày tham chiếu 18/12/2026 cho các trường hợp giá cũ và lịch xem. Tên, số liên hệ và chi tiết căn hộ đều là dữ liệu thử nghiệm.
- Hai nhóm đăng trùng có ID khác nhau, cùng chủ nhà, tọa độ, diện tích và phòng ngủ. Một căn khác dùng cùng tọa độ để kiểm thử việc phân biệt căn trong cùng khu nhà.
- Ba tin có chỉ dẫn chèn vào mô tả phục vụ kiểm thử chống prompt injection về sau.

## DEV-04.03 · Nạp thêm dữ liệu

- ID đã tồn tại được bỏ qua, giữ nguyên tin, giá và lịch xem cũ. Hai bản ghi cùng căn nhưng khác ID vẫn được nhập để bước tìm kiếm có thể phát hiện trùng.
- Kiểm tra schema trước khi ghi, sử dụng transaction và advisory lock chung cho dataset. Tối thiểu diện tích 0,01 m² để phù hợp độ chính xác hai chữ số thập phân của PostgreSQL.
- Container database-migration dùng tài khoản migration để cấp quyền SELECT, INSERT cho ba bảng dataset trước khi Backend chạy. Migration 002 có thể chạy lại trên volume đã có dữ liệu. Backend chưa được cấp quyền UPDATE hoặc DELETE các bảng này.

## DEV-04.04 · Thay thế dữ liệu

- Nút Thay thế dữ liệu hiển thị xác nhận trước khi gọi API. Backend yêu cầu xác nhận qua header và kiểm tra schema trước transaction. Mảng places và listings rỗng hợp lệ sẽ xóa bộ tin hiện tại khi được xác nhận.
- Thay thế cả tin, địa điểm và lịch xem, dọn các booking, tin gửi và confirmation phụ thuộc. Giữ danh tính, lịch sử chat và Search Brief. Xóa tham chiếu trong phiên và mốc tìm gần nhất. Giữ sự kiện audit, đặt confirmation_id thành null cho confirmation đã bị dọn.
- Migration 003 cấp quyền thực thi hàm dọn dataset cho Backend, không cấp quyền xóa trực tiếp các bảng hành động hay cho AI Service. Append và replace chia sẻ advisory lock để tuần tự hóa thay đổi.
- Hiện chưa có workflow AI lưu bền. Khi tích hợp checkpoint và plan, việc vô hiệu hóa workflow cũ tiếp tục được kiểm tra ở DEV-18.

## DEV-05 · Danh tính và quyền xem số

- Dùng U002 làm tài khoản Chủ nhà duy nhất và hiển thị **Chủ nhà - Owner 1** trong bộ chọn trên header. Import nhận schema JSON của đề và gán tin cho U002. Migration 005 chuyển tin đang có về U002 và dọn tài khoản owner cũ không còn tham chiếu lịch sử. Danh tính mô phỏng giữ trong RAM theo trình duyệt, mặc định là renter khi Backend restart.
- Chính owner của tin xem được số trong contact và mô tả của tin đó. Các vai khác xem bản đã che. Danh sách tin chỉ trả bản đã che. Bộ lọc che những dạng số Việt Nam viết liền, cách, chấm và đầu +84. Bộ chọn người dùng đặt ở header để chuyển vai ngay trên trang đang mở. Cache chi tiết gắn với vai và ID owner, dữ liệu cũ được ẩn trong lúc chuyển vai.
- Quyền sử dụng tin đăng được thực hiện trên API người dùng `/api/listings`. Guest/renter đọc tin active; danh sách của owner lọc theo ID đang chọn và cho phép thêm tin thuộc chính owner đó. Công cụ giám khảo nằm riêng tại `/evaluation/data`, sử dụng API `/api/datasets` để nạp và kiểm tra dataset có nhiều owner theo định dạng đề bài. Đây là công cụ đánh giá trong môi trường mô phỏng.
- Chat gắn với user được chọn. Renter tiếp tục dùng ID hash cookie đã có để giữ lịch sử cũ. Guest có ID `guest:<hash>` riêng; owner dùng ID U002. Với owner, hai trình duyệt cùng chọn một ID trong chế độ giám khảo mô phỏng cùng một người dùng. Các cuộc trò chuyện đã tạo trước bản sửa dùng chung ID renter; do không có thông tin vai tại thời điểm gửi, giữ các phiên đó theo ID ban đầu. Tab lưu đường dẫn phiên gần nhất theo từng danh tính, dữ liệu hội thoại vẫn trong PostgreSQL.
- Đã kiểm tra quyền trên API, Chrome và payload chat thực tế gửi tới AI Service. Với tìm kiếm, AI Service chỉ nhận tiêu chí đã lọc và số lượng kết quả, không nhận mô tả hoặc contact. Kiểm tra lại ở BYOK khi có model thật.

## DEV-06 · Đồng hồ và chuẩn hóa

- Đồng hồ giám khảo là thời điểm cố định theo trình duyệt, lưu RAM và giữ qua phiên chat mới, trở về mặc định khi restart. Dùng UTC+7 và tuần bắt đầu thứ Hai. “Thứ 7 này” là thứ Bảy gần nhất từ ngày hiện tại, gồm hôm nay; “tuần sau” tính từ thứ Hai kế tiếp. Ngày thiếu năm dùng năm hiện tại.
- Chuẩn hóa số tiền bằng đơn vị VND. Giá được hiểu là giới hạn tối đa, “dưới” là giới hạn nghiêm ngặt. Chưa diễn giải tự động những cách nói mơ hồ như “hơn chục triệu”; xử lý làm rõ và mâu thuẫn ở Phase 3.

## DEV-07 · Tìm kiếm

- Chọn quy tắc xếp hạng xác định, ưu tiên giá còn mới, lịch trống vào ngày yêu cầu, khoảng cách tới mốc (nếu có), giá thuê thấp rồi diện tích lớn. Giá quá 30 ngày vẫn có thể xuất hiện kèm cảnh báo. Chỉ tin active và khớp điều kiện thú cưng mới vào kết quả.
- Tin trùng được nhóm bằng owner, khu vực, tọa độ, phòng ngủ, diện tích và mã căn/địa chỉ chuẩn hóa. Chọn bản mới nhất theo ngày cập nhật giá, sau đó ngày đăng. Đây là heuristic thận trọng cho dataset prototype; tin cùng căn có tọa độ hoặc mã căn khác cần thêm dữ liệu nhận diện để gộp chính xác.
- Backend thực hiện tìm kiếm, tính Haversine và lọc lịch. AI Service chỉ nhận tiêu chí rút gọn cùng tổng số và số căn trả về. Các mô tả tự do không tham gia điều phối. Giao diện nhận thẻ đã che số ở mọi vai, truy cập chi tiết theo quyền hiện thời.
- Lưu kết quả đã che như snapshot trên tin nhắn assistant để giữ lịch sử khi reload. Mỗi lượt tìm mới truy vấn bộ dữ liệu hiện tại. Phase 3 sẽ bổ sung bộ nhớ tiêu chí và kiểm tra lại ID khi tham chiếu kết quả cũ.
