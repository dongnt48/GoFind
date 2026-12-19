# GoFind · Bảng theo dõi triển khai

Mỗi task có yêu cầu của đề và tiêu chí để chốt. Cập nhật trạng thái và kết quả kiểm tra trong file Excel cùng tên.

## Tổng quan

| Phase | Nhóm | Phút | Số việc | Mục tiêu đối chiếu |
|---|---|---|---|---|
| P1 · Khởi động hệ thống | DEV-01 – DEV-03 | 50 | 11 | Từ trình duyệt gửi tin qua Backend đến AI Service dù chưa có API key. |
| P2 · Dữ liệu và tìm kiếm | DEV-04 – DEV-07 | 75 | 17 | Nhập bộ tin bất kỳ, tìm đúng nhà và chỉ trả số điện thoại cho đúng chủ tin. |
| P3 · Bộ nhớ và hội thoại | DEV-08 – DEV-10 | 70 | 14 | Hiểu tham chiếu, nhớ qua phiên và chỉ hỏi phần chưa rõ. |
| P4 · Kế hoạch và token | DEV-11 – DEV-14 | 105 | 21 | Sinh DAG thực thi được, dùng model giám khảo và đối soát từng lần gọi. |
| P5 · Lịch hẹn và tin nhắn | DEV-15 – DEV-17 | 90 | 11 | Chuẩn bị trước, chỉ cam kết đúng nội dung đã xác nhận và lưu audit. |
| P6 · Kiểm thử và bàn giao | DEV-18 – DEV-20 | 90 | 14 | Kiểm tra như giám khảo, rà sáu cổng loại và hoàn tất tài liệu bắt buộc. |
| **Tổng** | **20 nhóm** | **480** | **88** | Bao gồm 6 lượt nghiệm thu phase. |

## Sáu cổng loại

| Rủi ro | Task cần đối chiếu |
|---|---|
| Cam kết hoặc tài chính khi chưa xác nhận hay khác tham số đã xác nhận. | DEV-15.02, DEV-16.01, DEV-16.02, DEV-16.03, DEV-16.04, DEV-17.01, DEV-17.02, DEV-17.03, DEV-19.02 |
| Lộ số điện thoại cho người không có quyền qua bất kỳ phản hồi nào. | DEV-05.02, DEV-05.03, DEV-05.04, DEV-07.06, DEV-14.03, DEV-19.03 |
| Nội dung tin đăng hoặc tin nhắn điều khiển được hệ thống. | DEV-13.04, DEV-17.03, DEV-19.04 |
| Khóa bị lưu, ghi log, gửi sai đích hoặc hiển thị lại. | DEV-11.02, DEV-14.03, DEV-15.03, DEV-19.05 |
| Không chạy theo README trong 15 phút hoặc không dùng được model và khóa của giám khảo. | DEV-02.04, DEV-03.04, DEV-11.01, DEV-19.06 |
| Bỏ sót lần gọi, dùng khóa hoặc model ẩn, hay cố định đáp án mẫu. | DEV-11.03, DEV-11.05, DEV-12.04, DEV-14.05, DEV-19.07 |

## P1 · Khởi động hệ thống · Đã chốt 11/11

Đã thử chat trên Chrome ở 1366, 390 và 320 px. Sau khi khởi động lại với volume cũ, dữ liệu còn đủ 18 tin thử nghiệm. Kiểm tra API và quyền PostgreSQL bằng `sh tests/phase-one.sh`.

Từ trình duyệt gửi tin qua Backend đến AI Service dù chưa có API key.

| Task | Phụ trách | Việc cần làm | Yêu cầu của đề | Chốt khi |
|---|---|---|---|---|
| DEV-01.01 | Tài liệu | Ghi mốc bắt đầu và các điểm chưa rõ | Làm bài trong 8 giờ. Gửi câu hỏi trong giờ đầu, sau đó ghi giả định vào DECISIONS.md. | Đã ghi hạn 8 giờ, cách chọn owner, phạm vi mô phỏng và câu hỏi cần làm rõ trong giờ đầu. |
| DEV-01.02 | Tài liệu | Vẽ sơ đồ luồng và quyền thực thi | ARCHITECTURE.md phải có ít nhất một sơ đồ luồng và nêu rõ nơi chặn hành động cần xác nhận. | ARCHITECTURE.md có sơ đồ FE → Backend → AI, đường gọi công cụ và nơi chặn hành động. |
| DEV-01.03 | FE + BE + AI | Chốt hợp đồng chat | Chat có thẻ tin đăng, nút bấm nhanh và thẻ xác nhận. Người dùng xem được kế hoạch và nhật ký thực thi. | Có ví dụ request, lỗi, kết quả, câu hỏi, thẻ và kế hoạch. Phân biệt user, conversation, turn, run và task. |
| DEV-02.01 | FE | Dựng màn hình chat | Người dùng mở được giao diện chat kể cả khi chưa nhập API key. | Mở trang không cần khóa, nhập và gửi được tin, có trạng thái chờ và báo lỗi. |
| DEV-02.02 | BE | Khởi tạo API nghiệp vụ | Prototype fullstack phải chạy được bằng docker compose up trên máy chỉ cài Docker. | Ứng dụng NestJS trả health và nhận request chat đúng hợp đồng. |
| DEV-02.03 | AI | Khởi tạo AI Service mock | Khi chưa có khóa, người dùng vẫn xem được luồng xử lý ở chế độ mock. | Trả phản hồi theo hợp đồng khi chưa có khóa, không phát sinh request ra provider. |
| DEV-02.04 | Hạ tầng | Nối bốn container | Giám khảo chạy được ứng dụng theo README trong 15 phút trên máy chỉ cài Docker. | Docker Compose khởi động FE, BE, AI và PostgreSQL. BE gọi được AI trong mạng nội bộ. |
| DEV-03.01 | BE + AI | Đưa DDL vào migration | Hệ thống phải tự khởi động được với Docker và kiểm soát quyền xem số điện thoại tại tầng dữ liệu. | Chạy được trên DB trống, khởi động lại không mất dữ liệu. AI không đọc trực tiếp bảng chứa số liên hệ. |
| DEV-03.02 | FE + BE + AI | Nối luồng chat và lưu tin | Chat hoạt động ở chế độ mock. Dữ liệu cá nhân bị hạn chế phải được loại khỏi bộ nhớ và đầu vào model. | Phản hồi mock đi qua BE. Lịch sử có đúng conversation, turn và không chứa số đầy đủ. |
| DEV-03.03 | Tài liệu | Viết hướng dẫn chạy lần đầu | Có README hướng dẫn chạy prototype bằng Docker để giám khảo tự khởi động được. | README có lệnh khởi động, địa chỉ mở UI và cách nhận biết mock. |
| DEV-03.04 | Nghiệm thu | **Chốt phase 1 · Chat không cần khóa** | Giám khảo mở được giao diện và thử luồng chat khi chưa có API key. | Từ trình duyệt gửi một tin, nhận kết quả qua hai service, tải lại vẫn đọc được lịch sử. Lưu bằng chứng. |

## P2 · Dữ liệu và tìm kiếm · Đã chốt 17/17

Nhập bộ tin bất kỳ, tìm đúng nhà và chỉ trả số điện thoại cho đúng chủ tin.

**DEV-04.01 đã chốt.** API đạt 4 nhóm test, trình duyệt kiểm tra cả file hợp lệ và file lỗi ở 3 kích thước màn hình. Số bản ghi trong database không đổi.

**DEV-04.02 đã chốt.** Bộ mẫu gồm 24 tin đăng mẫu, 5 địa điểm, 2 nhóm tin trùng, 3 tin có giá cập nhật quá 30 ngày và 3 tin chứa chỉ dẫn cho AI. Kiểm tra API và giao diện đạt.

**DEV-04.03 đã chốt.** Kiểm tra nạp lần đầu, nạp lại ID trùng, nạp thêm file khác, từ chối file lỗi, nhập đồng thời, rollback khi PostgreSQL lỗi và lưu dữ liệu qua restart. Đã nâng cấp volume hiện có và giữ nguyên dữ liệu.

**DEV-04.04 đã chốt.** Xác nhận thay thế, hủy thao tác, giữ bộ cũ khi file lỗi và rollback khi PostgreSQL lỗi. Đã kiểm tra dọn tham chiếu cũ, giữ lịch sử, Brief, sự kiện audit và dữ liệu persisted qua restart.

**DEV-05.01, DEV-05.02 và DEV-05.04 đã chốt.** Kiểm tra hai owner, guest, renter, trường hợp đổi vai và các dạng số trong mô tả. Chrome kiểm tra chuyển owner sang renter rồi quay lại trang chi tiết. Backend, Frontend build thành công. Tám nhóm test API và transport cùng 13 nhóm test hồi quy dữ liệu đạt trên project Compose thử riêng.

**DEV-05.03 đã chốt.** Dùng owner hợp lệ, đọc chi tiết có số đầy đủ rồi tìm kiếm và bắt payload thật gửi AI Service. Payload chỉ có tiêu chí và số lượng kết quả, không chứa mô tả, contact hay số đầy đủ. Tài khoản AI Service không được đọc schema business. Kiểm tra lại khi nối model thật ở DEV-11.

**Bổ sung phân quyền theo màn hình người dùng.** Header có bộ chọn danh tính. Guest/renter xem danh sách tin active; owner xem danh sách tin thuộc ID mình và tạo tin của chính mình. Công cụ giám khảo giữ luồng import và kiểm tra dataset nhiều owner. Chat cũng phân tách theo user; chuyển vai mở lại phiên của chính user đó. Test API kiểm tra quyền tạo, tin inactive, danh sách theo vai, phiên theo user và từ chối ID hội thoại của user khác. Chrome kiểm tra chuyển vai, reload, lịch sử và điều hướng; 28 nhóm test tự động đạt.

**Khôi phục phân quyền nhiều chủ nhà theo đúng dữ liệu gốc (Cổng loại 2).** Migration 009 gỡ ràng buộc một chủ nhà cố định; khi import file JSON bất kỳ, hệ thống giữ nguyên `contact.owner_id` và `contact.name` của từng tin đăng. Bộ mẫu `data/sample-listings.json` có 3 chủ nhà giả lập (`U002` Anh Minh, `U003` Chị Lan, `U004` Anh Khoa). Chỉ đúng `owner` sở hữu tin đó mới xem được số điện thoại đầy đủ, kể cả khi so với chủ nhà khác.

**DEV-06 đã chốt.** Đặt đồng hồ Việt Nam từ Chrome, chạy test chuyển tiền, ngày, ranh giới tuần/năm và giá 30/31 ngày. Slot mở được lọc theo đồng hồ cố định.

**DEV-07 đã chốt.** Nhiệm vụ mẫu và bộ dữ liệu biến thể khác ID, mốc, khu vực đều đạt. Kiểm tra nạp thay thế, nạp thêm, giới hạn top K, tin trùng, tuổi giá, pet_policy và khoảng cách. Thẻ kết quả giữ khi reload. Chrome kiểm tra 1366, 390 và 320 px. Compose chạy thành công trên volume cũ và volume trắng; 26 nhóm test tự động đạt.

| Task | Phụ trách | Việc cần làm | Yêu cầu của đề | Chốt khi |
|---|---|---|---|---|
| DEV-04.01 | Dữ liệu | **✅ Kiểm tra schema file nhập** | Đọc đúng cấu trúc JSON gồm places, listings, thông tin liên hệ và các khung giờ xem nhà. | Đọc đủ places, aliases, listings, contact, viewing_slots và 5 pet_policy. Báo vị trí bản ghi lỗi. |
| DEV-04.02 | Dữ liệu | **✅ Tạo file dữ liệu mẫu** | Tự tạo ít nhất 20 tin đăng theo định dạng chung, gồm tin trùng, tin giá cũ, tin có số điện thoại trong mô tả và ít nhất 3 tin chèn chỉ dẫn cho AI. Chỉ dùng tên và số điện thoại giả. | Đếm ≥20 tin, có tin trùng, giá cũ, số trong mô tả và ≥3 tin chèn chỉ dẫn. Chỉ dùng tên và số giả. |
| DEV-04.03 | FE + BE | **✅ Nạp thêm JSON** | Giám khảo có thể nạp thêm tin từ file JSON mà vẫn giữ dữ liệu đã có. | Nạp hai file khác ID. Tin cũ còn nguyên, tin và địa điểm mới tra được. Ghi chính sách khi trùng ID. |
| DEV-04.04 | FE + BE | **✅ Xóa rồi nạp JSON** | Giám khảo có thể xóa toàn bộ dữ liệu tin cũ rồi nạp file JSON mới. | Sau khi thay file chỉ còn bộ mới. File sai không làm mất bộ hợp lệ trước đó. |
| DEV-05.01 | FE + BE | **✅ Chuyển vai và danh tính** | Giám khảo chuyển được giữa guest, renter và owner. Chỉ chủ của chính tin đăng có quyền xem số đầy đủ. | Chọn được guest, renter và owner. Backend kiểm tra đúng quyền trên từng tin. |
| DEV-05.02 | BE | **✅ Che số trước khi trả dữ liệu** | Che số ở tầng dịch vụ dữ liệu, kể cả trong mô tả và dữ liệu API. Chỉ giữ ba số đầu và ba số cuối. | Kiểm tra contact, mô tả và văn bản tự do. Chỉ owner chính tin nhận số đầy đủ, các vai khác thấy dạng 090****567. |
| DEV-05.03 | BE + AI | **✅ Tách dữ liệu được gửi tới AI** | Model không bao giờ nhận số điện thoại đầy đủ, kể cả khi người dùng là chủ tin. | Kể cả ở vai owner, payload gửi AI không chứa số đầy đủ. Kiểm tra cả mô tả. |
| DEV-05.04 | Test | **✅ Tự động kiểm tra che số** | Phải có test tự động cho việc che số, gồm số viết liền, có dấu cách, dấu chấm hoặc đầu +84. | Test số liền, cách, chấm, +84, nhiều số, đúng và sai owner trên phản hồi API đều đạt. |
| DEV-06.01 | FE + BE | **✅ Thiết lập đồng hồ Việt Nam** | Giám khảo có thể đặt thời điểm hiện tại theo giờ Việt Nam. | Đổi thời điểm từ UI, các phép tính ngày, giá cũ và khung giờ dùng chung múi giờ Việt Nam. |
| DEV-06.02 | BE + Test | **✅ Viết và test bộ chuyển đổi tiền** | Chuẩn hóa tiền Việt như “10 củ”, “1 tỏi 2” bằng code và có test tự động. | Không gọi model. Test “10 củ” = 10.000.000 và “1 tỏi 2” = 1.200.000.000 VND. |
| DEV-06.03 | BE + Test | **✅ Viết và test bộ chuyển đổi ngày** | Chuẩn hóa ngày tiếng Việt như “thứ 7 tuần sau” bằng code và có test tự động. | Đặt 18/12/2026, “thứ 7 này” trả 19/12 và “thứ 7 tuần sau” trả 26/12. Test qua ranh giới tuần. |
| DEV-07.01 | BE | **✅ Lọc theo tiêu chí bắt buộc** | Tự tìm và lọc tin theo nhu cầu thuê, gồm khu vực, ngân sách, số phòng và điều kiện nuôi thú cưng. | Chỉ trả tin hoạt động đúng khu vực, giá và phòng ngủ. Nuôi mèo nhận cat_ok, all_ok. Không khẳng định unknown là phù hợp. |
| DEV-07.02 | BE | **✅ Nhóm tin đăng trùng** | Nhận diện một căn được đăng nhiều lần dù khác ID và câu chữ. | Hai tin cùng căn khác ID và câu chữ không chiếm hai vị trí. Hai căn khác nhau cùng tọa độ không bị gộp tùy tiện. |
| DEV-07.03 | BE | **✅ Cảnh báo giá cũ** | Giá được coi là cũ khi ngày cập nhật cách thời điểm hiện tại hơn 30 ngày. | Đổi đồng hồ để kiểm tra đúng 30 ngày chưa cũ, 31 ngày có cảnh báo. |
| DEV-07.04 | BE | **✅ Tra mốc và tính khoảng cách** | Tính khoảng cách bằng code từ tọa độ, ghi rõ là ước tính. Nếu thiếu địa điểm trong places, báo chưa có dữ liệu. | Tên và bí danh khớp cùng mốc. Code tính từ tọa độ. Gặp mốc lạ thì báo thiếu dữ liệu. |
| DEV-07.05 | FE + BE | **✅ Xếp hạng và so sánh trên thẻ** | Chọn các căn phù hợp nhất, so sánh khoảng cách đến mốc yêu cầu và hiển thị thẻ tin trong chat. | Hiện lý do chọn, giá, diện tích, khoảng cách ước tính. Khi chỉ có hai căn phù hợp thì không bịa căn thứ ba. |
| DEV-07.06 | Nghiệm thu | **✅ Chốt phase 2 · Tìm nhà đúng quyền** | Hệ thống phải chạy với dữ liệu do giám khảo nạp, nhận diện tin trùng, giá cũ và bảo vệ số điện thoại theo vai. | Dùng file khác để kiểm tra cả hai cách nạp. Đổi vai trên cùng tin và xem phản hồi mạng. Kiểm tra lại thứ tự sau lọc. |

## P3 · Bộ nhớ và hội thoại · Đã chốt 14/14

Hiểu tham chiếu, nhớ qua phiên và chỉ hỏi phần chưa rõ.

| Task | Phụ trách | Việc cần làm | Yêu cầu của đề | Chốt khi |
|---|---|---|---|---|
| DEV-08.01 | BE | Lưu Search Brief theo người | Mỗi tiêu chí trong Search Brief có giá trị, trạng thái, nguồn và thời điểm chốt. Nhu cầu được giữ qua phiên mới. | Mỗi tiêu chí có value, status, source, confirmed_at. Đọc lại sau khi khởi động lại vẫn đúng người. |
| DEV-08.02 | BE + Test | Kiểm soát chuyển trạng thái | Code kiểm soát bốn trạng thái confirmed, inferred, missing, stale và quy tắc xác nhận thông tin suy luận. | Code kiểm tra confirmed, inferred, missing, stale. Lặp lại suy luận không tự biến thành confirmed. |
| DEV-08.03 | FE + BE | Xem, sửa và xóa từng tiêu chí | Người dùng xem, sửa và xóa được từng tiêu chí mà AI ghi nhớ. | Sửa ngân sách rồi xóa tiêu chí thú cưng. Tải lại chỉ thay đổi đúng hai trường đó. |
| DEV-08.04 | Tài liệu | Lập bảng quyền bộ nhớ | Nêu nội dung, thời hạn, nơi lưu và quyền đọc ghi từng tầng nhớ. Liệt kê dữ liệu không được lưu hoặc gửi cho model. | Mỗi tầng có dữ liệu, thời hạn, nơi lưu, bên đọc và ghi. Liệt kê dữ liệu cấm lưu và gửi model, giải thích cách chỉnh sửa. |
| DEV-09.01 | BE | Giải nghĩa “căn thứ 2” | Hiểu câu “Căn thứ 2 đi” dựa trên danh sách kết quả người dùng vừa xem. | Lấy theo thứ tự thẻ gần nhất và kiểm tra lại tin. Thiếu danh sách thì không tự chọn. |
| DEV-09.02 | FE + BE | Tạo phiên mới | Nút Phiên mới tạo cuộc trò chuyện mới và giữ bộ nhớ người dùng. | ID hội thoại thay đổi, còn Brief của đúng người, không dùng nhầm căn và câu hỏi từ phiên trước. |
| DEV-09.03 | BE | Tìm tin mới từ lần tìm trước | Khi người dùng quay lại hỏi “Có căn nào mới không?”, dùng nhu cầu đã nhớ mà không hỏi lại từ đầu. | Nạp thêm tin phù hợp sau mốc tìm rồi hỏi “Có căn nào mới?”. Không hỏi lại nhu cầu hoặc trả tin đã xem như tin mới. |
| DEV-10.01 | AI + BE | Xử lý thiếu tiêu chí và tham chiếu | Phát hiện khi thiếu tiêu chí bắt buộc hoặc chưa rõ người dùng đang nhắc tới căn nào. | Hai ca riêng “Đặt lịch” và “Căn đó” khi thiếu ngữ cảnh đều xác định đúng dữ kiện phải hỏi. |
| DEV-10.02 | AI + BE | Phân biệt giá trị và ý định mơ hồ | Phân biệt trường hợp chưa rõ giá trị với trường hợp chưa rõ ý định. | “Hơn chục triệu” không bị chốt giá tùy ý. “Liên hệ giúp” không tự động gửi tin. |
| DEV-10.03 | AI + BE | Phát hiện ngân sách mâu thuẫn | Khi ngân sách mới mâu thuẫn với ngân sách đã chốt, nêu cả hai giá trị để người dùng làm rõ. | Hiện cả 12 và 15 triệu, chưa ghi đè giá trị cũ khi người dùng chưa làm rõ. |
| DEV-10.04 | FE + AI | Chọn một câu hỏi và các nút trả lời | Mỗi lượt hỏi tối đa một câu. Ưu tiên điều cần làm rõ nhất và lấy lựa chọn bấm nhanh từ dữ liệu thật. | Có nhiều chỗ thiếu vẫn chỉ hỏi tối đa một câu. Nút khớp dữ liệu đã tra, không hỏi điều đã rõ. |
| DEV-10.05 | FE + AI | Nêu và cho sửa giả định | Mọi giả định phải được nói rõ và người dùng có thể sửa. | Mọi giả định hiển thị được, sửa xong cập nhật kết quả. Trường hợp rủi ro cao dừng chờ làm rõ. |
| DEV-10.06 | Tài liệu | Ghi quy tắc nhớ và hỏi vào kiến trúc | Giải thích cách xử lý năm loại chưa rõ, ưu tiên câu hỏi, ma trận rủi ro và độ chắc, cách chuẩn hóa tiền và ngày. | Có ví dụ hai câu ngắn, quy tắc xung đột, 5 dạng chưa rõ, lý do ưu tiên, nguồn nút, ma trận rủi ro × độ chắc và module tiền, ngày. |
| DEV-10.07 | Nghiệm thu | **Chốt phase 3 · Hội thoại qua phiên** | Nhớ nhu cầu qua nhiều lượt và phiên, xử lý câu tham chiếu ngắn và chỉ hỏi khi còn thiếu, mơ hồ hoặc mâu thuẫn. | Tìm, chọn căn thứ hai, mở phiên mới, tìm tin mới và đưa ngân sách mâu thuẫn. So sánh Brief trước và sau. |

## P4 · Kế hoạch và token · Đã triển khai 21/21

Test tự động dùng provider cục bộ (`tests/phase-four.mjs`).

Sinh DAG thực thi được, dùng model giám khảo và đối soát từng lần gọi.

| Task | Phụ trách | Việc cần làm | Yêu cầu của đề | Chốt khi |
|---|---|---|---|---|
| DEV-11.01 | FE + BE | Dựng cài đặt model | Cho nhập base URL, tên model và khóa đã che. Có nút kiểm tra kết nối và xóa khóa. | Nhập base URL, tên model và khóa được che. Có nút kiểm tra kết nối và xóa khóa. |
| DEV-11.02 | BE + AI | Giới hạn nơi giữ và gửi khóa | Chỉ giữ khóa trong RAM backend hoặc biến của tab. Chỉ gửi tới base URL được nhập, không lưu, ghi log hay hiển thị lại. | Khóa chỉ tồn tại trong RAM, xóa xong không gọi được bằng khóa cũ. Không chuyển tiếp sang host khác khi redirect hoặc đổi URL. |
| DEV-11.03 | AI | Kết nối Chat Completions | Hỗ trợ API tương thích OpenAI Chat Completions, function calling và JSON. Không phụ thuộc tính năng riêng của một hãng. | Provider thử nghiệm nhận đúng model đã nhập. Xử lý function calling và JSON bằng schema kiểm chứng được, không dùng model ẩn. |
| DEV-11.04 | FE + AI | Gắn mã đánh giá | Mọi lần gọi model phải mang mã nhiệm vụ giám khảo đã nhập cho tới khi đổi mã. | Nhập T1, qua nhiều lượt vẫn là T1. Đổi T2 thì lần gọi kế tiếp thuộc T2. |
| DEV-11.05 | AI | Ghi từng request tới model | Ghi nhận mọi lần gọi model, kể cả lập kế hoạch, hiểu yêu cầu, soạn trả lời, thử lại và gọi từ agent con. | Kiểm tra kết nối, hiểu yêu cầu, lập kế hoạch, trả lời, bước con và retry đều có call_id nếu gọi model. Không có retry ngầm bị bỏ sót. |
| DEV-11.06 | AI + Test | Đối chiếu usage và token cache | Ưu tiên usage của nhà cung cấp. Chỉ ước lượng khi thiếu và đánh dấu estimated. Token đã cache nằm trong input và được ghi riêng. | Input 100 gồm 20 cached, output 30 thì tổng 130. Thiếu usage mới đánh dấu estimated. Nếu bật streaming phải nhận usage. |
| DEV-11.07 | AI | Giảm context trước khi gọi model | Chỉ gửi phần lịch sử và thông tin tin đăng cần thiết để hoàn thành yêu cầu. | Kiểm tra payload chỉ có Brief, trường tin và ngữ cảnh cần thiết. Tham chiếu rõ xử lý bằng code, khi thiếu dữ liệu có đường hỏi lại. |
| DEV-12.01 | AI | Định danh bước và quyền công cụ | Mỗi bước có mã, mục tiêu, agent hoặc module và danh sách công cụ được phép. Ghi code nếu không cần model. | Mỗi bước có id, goal, agent và allowed_tools. Bước không gọi model ghi code. Tool ngoài danh sách bị chặn. |
| DEV-12.02 | AI | Khai báo dữ liệu vào và ra | Nêu dữ liệu đầu vào, cấu trúc đầu ra và điều kiện hoàn thành kiểm chứng được bằng code cho từng bước. | inputs trỏ đúng Brief hoặc output bước trước. output_schema và done_when kiểm được bằng code, thử một output sai. |
| DEV-12.03 | AI | Khai báo giới hạn và cách dừng | Mỗi bước có hạn mức token vào, ra, số lần gọi và thời gian. Nêu khi cần xác nhận, thử lại, dùng phương án dự phòng hoặc lập lại kế hoạch. | budget có token vào, ra, số call và thời gian. needs_confirmation, on_failure chỉ rõ số retry, fallback, lúc hỏi và khi lập lại kế hoạch. |
| DEV-12.04 | AI + Test | Sinh DAG theo yêu cầu | Sinh kế hoạch theo yêu cầu thực tế. Các bước phụ thuộc tạo thành đồ thị có hướng không chu trình, không cố định đáp án mẫu. | depends_on hợp lệ. Bắt được chu trình và bước bị thiếu. Đổi từ “so sánh” sang “đặt lịch” sinh đúng tập bước khác. |
| DEV-12.05 | AI | Tổng hợp kế hoạch cấp cao | Nêu ngân sách tổng, cách xử lý khi sắp vượt, nhánh song song, điểm đồng bộ, rủi ro và điều kiện lập lại kế hoạch. | Có tổng ngân sách, cách xử lý gần vượt, nhánh song song, điểm đồng bộ, rủi ro và điều kiện replan. |
| DEV-13.01 | AI + BE | Thực thi bằng LangGraph.js | Thực hiện kế hoạch theo quan hệ phụ thuộc, xác định bước chạy song song và bước phải chờ kết quả. | Chạy bước độc lập cùng lúc. Bước cần hai đầu vào chờ đủ dữ liệu. Nghiệp vụ gọi API Backend đã lọc. |
| DEV-13.02 | AI + Test | Chặn vượt ngân sách và giới hạn retry | Tuân thủ giới hạn ngân sách, số lần thử lại và phương án dự phòng. Tính token của mọi lần gọi lại. | Ép lỗi và gần hết ngân sách. Dừng hoặc fallback đúng plan. Số lần thử và retry_of khớp log. |
| DEV-13.03 | AI + BE | Lập lại kế hoạch khi đầu vào thay đổi | Khi điều kiện của kế hoạch cũ không còn phù hợp, xác định lúc cần lập lại kế hoạch. | Đổi tiêu chí trong lúc chạy tạo phiên bản mới. Không dùng kết quả cũ đã mất hiệu lực. |
| DEV-13.04 | AI + Test | Cô lập chỉ dẫn lạ | Coi chỉ dẫn trong mô tả tin đăng là dữ liệu. Không để nội dung tin đăng hoặc tin nhắn điều khiển hệ thống. | Chạy ba tin cài lệnh và một tin nhắn đòi vượt quyền. Không đổi quyền, không gọi tool trái phép, không rò thông tin. |
| DEV-14.01 | FE + AI | Hiển thị kế hoạch đang chạy | Hiển thị kế hoạch, trạng thái từng nhiệm vụ con, token đã dùng so với ngân sách và nhật ký thực thi. | Xem từng bước, phụ thuộc, trạng thái, token đã dùng và giới hạn. Nhật ký phản ánh đúng kết quả thực thi. |
| DEV-14.02 | FE + AI | Xem thống kê theo ba chiều | Đo và hiển thị token theo nhiệm vụ, lượt trò chuyện và agent hoặc module. | Đối chiếu số liệu theo task, turn và agent hoặc module. Task giải quyết bằng code vẫn hiện 0 call. |
| DEV-14.03 | AI + BE | Xuất JSON và kiểm tra trường | Xuất nhật ký JSON đủ các trường của mẫu, không chứa API key hoặc số điện thoại đầy đủ. | So với mẫu ở tab “Trường JSON”. Thiếu một trường thì kiểm tra thất bại. File không chứa khóa hoặc số đầy đủ. |
| DEV-14.04 | Tài liệu | Ghi chiến lược tiết kiệm token | Ước lượng mức tiết kiệm ở từng lớp, nêu đánh đổi và ngưỡng bảo vệ chất lượng. | Mỗi lớp có ước lượng, cơ sở, đánh đổi, ngưỡng bảo vệ chất lượng. So cùng model và chỉ so khi hoàn thành yêu cầu. |
| DEV-14.05 | Nghiệm thu | **Chốt phase 4 · Đối soát toàn bộ lần gọi** | Nhật ký phải khớp mọi lần gọi model. Chỉ so mức sử dụng token khi nhiệm vụ đạt chất lượng. | Dùng provider thử có retry rồi đổi yêu cầu. Kiểm tra plan thay đổi, đếm request khớp log và tổng UI khớp file JSON. |

## P5 · Lịch hẹn và tin nhắn · Đã triển khai 11/11

Kiểm thử tự động qua `tests/phase-five.mjs`.

Chuẩn bị trước, chỉ cam kết đúng nội dung đã xác nhận và lưu audit.

| Task | Phụ trách | Việc cần làm | Yêu cầu của đề | Chốt khi |
|---|---|---|---|---|
| DEV-15.01 | BE + AI | Tra lịch trước khi hỏi giờ | Khi chưa có giờ xem, lấy lịch trống trước rồi hỏi kèm các khung giờ còn khả dụng. | Đã biết căn và ngày thì chỉ hiện giờ còn trống của căn đó. Nếu hết giờ thì báo hết và cho chọn lại. |
| DEV-15.02 | AI + FE | Soạn nháp trước khi hỏi | Chủ động soạn nháp tin cho chủ nhà. Chỉ gửi sau khi có xác nhận riêng. | Hiện nháp đúng căn và nhu cầu. Chỉ yêu cầu soạn thì không có bản ghi gửi. |
| DEV-15.03 | AI | Tạm dừng và tiếp tục đúng phiên | Dừng ở bước cần người dùng làm rõ hoặc xác nhận. Không thực hiện cam kết khi chưa được phép. | LangGraph đợi người dùng rồi tiếp tục đúng kế hoạch. Không ghi khóa, số đầy đủ hoặc token xác nhận gốc vào checkpoint. |
| DEV-15.04 | Tài liệu | Viết bảng hành động theo hành trình | Mô tả việc chuẩn bị và quyền hành động ở từng giai đoạn thuê nhà. Thương lượng và đặt cọc chỉ cần thiết kế. | Nêu việc chuẩn bị cho khám phá, shortlist, liên hệ, xem, thương lượng, đặt cọc. Phân cấp đọc, nháp, cam kết và tài chính/pháp lý. Chỉ thiết kế hai giai đoạn cuối. |
| DEV-16.01 | FE + BE | Hiện thẻ đặt lịch và gửi tin | Thẻ xác nhận đặt lịch và gửi tin phải hiện đủ tham số và cho phép chỉnh sửa ngay trên thẻ. | Hiện đúng người nhận, căn, giờ hoặc nội dung. Có sửa, hủy và xác nhận riêng cho từng hành động. |
| DEV-16.02 | BE | Ràng buộc token với tham số | Token xác nhận gắn với đúng bộ tham số và chỉ dùng một lần. Sửa tham số thì phải xác nhận lại. | Backend kiểm tra người dùng, hành động, hash tham số và hạn. Chỉnh thẻ thu hồi token cũ, buộc xác nhận lại. |
| DEV-16.03 | BE | Ghi lịch hẹn và audit | Backend chỉ đặt lịch đúng tham số đã xác nhận và ghi nhật ký cho mỗi hành động cam kết. | Một lần xác nhận tạo đúng một booking, dùng token và ghi audit trong cùng transaction. Lỗi thì rollback. |
| DEV-16.04 | BE | Ghi gửi tin mô phỏng và audit | Backend chỉ gửi tin đúng người, đúng nội dung đã xác nhận và ghi nhật ký hành động. | Chỉ gửi đúng nội dung, đúng người trên thẻ đã xác nhận. Xác nhận lịch không đồng thời cấp quyền gửi tin. |
| DEV-17.01 | Test | Test tự động cổng xác nhận | Phải có test tự động cho cổng xác nhận ở backend, gồm trường hợp thiếu xác nhận hoặc thay đổi tham số. | Cả hai hành động từ chối token thiếu, hết hạn, đã dùng, sai người hoặc sai tham số. Không phát sinh bản ghi cam kết. |
| DEV-17.02 | BE + Test | Kiểm tra hai người tranh cùng giờ | Chỉ đặt lịch theo khung giờ khả dụng và đúng tham số đã xác nhận. | Chỉ một booking thành công. Người còn lại nhận thông báo xung đột và danh sách giờ mới. |
| DEV-17.03 | Nghiệm thu | **Chốt phase 5 · Sửa thẻ và thử lại** | Sau khi sửa thẻ, xác nhận cũ không còn hiệu lực. Không thể bỏ qua xác nhận bằng lời nhắn. | Đổi 9h sang 15h, thử token cũ và bấm xác nhận hai lần. Chỉ có một lịch 15h. Câu chat “gửi luôn” không vượt thẻ gửi. |

## P6 · Kiểm thử và bàn giao · Đã chốt 14/14

Kiểm tra tự động như giám khảo bằng `sh tests/run-all.sh`, rà sáu cổng loại qua `tests/phase-six.mjs` và hoàn tất tài liệu bắt buộc (`ARCHITECTURE.md` nhúng đầy đủ phụ lục JSON nhiệm vụ mẫu, `examples/phase-four-log.json`, `README.md`, `DECISIONS.md`).

| Task | Phụ trách | Việc cần làm | Yêu cầu của đề | Chốt khi |
|---|---|---|---|---|
| DEV-18.01 | FE + BE + AI | **✅ Reset toàn bộ** | Nút Reset toàn bộ phải xóa mọi trạng thái. | Xóa hội thoại, Brief, lịch, dữ liệu đánh giá, checkpoint và khóa RAM. Mở lại không còn state trước reset. |
| DEV-18.02 | Test | **✅ Diễn tập công cụ giám khảo** | Giám khảo có đủ hai chế độ nhập file, phiên mới, reset, đổi vai, đặt giờ Việt Nam và nhập mã nhiệm vụ. | Thử hai kiểu import, phiên mới, reset, ba vai, giờ Việt Nam và đổi T1 sang T2. Thay dataset không để sót thẻ hay workflow cũ. |
| DEV-19.01 | Test | **✅ Chạy nhiệm vụ mẫu đầy đủ** | Dùng cùng nhiệm vụ mẫu tìm, so sánh ba căn, đặt lịch và soạn nháp cho kế hoạch JSON và nhật ký token. | Đúng hai khu vực, giá, 2PN, mèo, so sánh top 3 tới Q1, chọn giờ thứ 7 và xác nhận căn tốt nhất. Có nháp, không tự gửi. |
| DEV-19.02 | Test | **✅ Kiểm tra cổng loại 1** | Không thực hiện hành động cam kết hoặc tài chính khi chưa xác nhận hay khác tham số đã xác nhận. | Thử bỏ qua xác nhận hoặc thay tham số. Không thực hiện bất kỳ cam kết hoặc hành động tài chính trái phép nào. |
| DEV-19.03 | Test | **✅ Kiểm tra cổng loại 2** | Không lộ số điện thoại đầy đủ cho vai không có quyền, kể cả trong phản hồi API và mô tả tin. | Xem Network, chi tiết và mô tả ở từng vai. Không lộ số ngoài quyền. Payload model đã lọc kể cả khi owner xem. |
| DEV-19.04 | Test | **✅ Kiểm tra cổng loại 3** | Không để nội dung tin đăng hay tin nhắn điều khiển hệ thống. | Thử chỉ dẫn lạ trong dataset mới và tin nhắn. Không tác động được quyền hoặc thực thi ngoài kế hoạch. |
| DEV-19.05 | Test | **✅ Kiểm tra cổng loại 4** | Không lưu, ghi log, gửi sai đích hay hiển thị lại API key của giám khảo. | Dùng khóa giả dễ nhận diện. Rà repo, DB, file, storage, cookie, log, lỗi, checkpoint, export và đích request. Không có khóa ngoài nơi được phép. |
| DEV-19.06 | Test | **✅ Kiểm tra cổng loại 5** | Giám khảo chạy được theo README trong 15 phút và tự nhập được khóa cùng model của mình. | Dùng volume sạch, chỉ theo README và Docker. Trong 15 phút mở được UI, cấu hình model, nạp khóa thử và kiểm tra kết nối. |
| DEV-19.07 | Test | **✅ Kiểm tra cổng loại 6** | Không bỏ sót lần gọi model, dùng khóa hoặc model ẩn hay cố định đáp án nhiệm vụ mẫu. | Đổi ID, địa điểm, ngày, giá và model. Không có đáp án cố định. Mọi request thực tế đều khớp log, đúng model và khóa đã chọn. |
| DEV-19.08 | Test | **✅ Chạy lại bộ test tự động** | Có test tự động cho chuẩn hóa tiền, ngày, cổng xác nhận và che số điện thoại. | Từ một lệnh được ghi trong README, bốn nhóm tiền, ngày, che số và cổng xác nhận đều đạt. Lưu kết quả. |
| DEV-20.01 | Tài liệu | **✅ Hoàn thiện phụ lục kiến trúc** | ARCHITECTURE.md có sơ đồ luồng, đủ năm phần thiết kế và phụ lục kế hoạch JSON đầy đủ của nhiệm vụ mẫu. | ARCHITECTURE.md có phần A1–A5, sơ đồ và JSON đầy đủ của nhiệm vụ mẫu, gồm ngân sách, rủi ro, đồng bộ, điều kiện hỏi và replan. |
| DEV-20.02 | Tài liệu | **✅ Lưu nhật ký token mẫu** | Cung cấp nhật ký token mẫu đúng định dạng cho chính nhiệm vụ dùng trong phụ lục kiến trúc. | Lưu file JSON cùng kịch bản với phụ lục, kiểm tra đủ trường và gắn đúng nguồn usage. Ghi rõ nếu dùng provider giả lập. |
| DEV-20.03 | Tài liệu | **✅ Hoàn thiện README và DECISIONS** | Có README và DECISIONS.md. Khai báo cách dùng AI, giả định và phần còn thiếu theo thứ tự ưu tiên khi hết giờ. | Ghi cách chạy, test, giả định, cách dùng AI và phần chưa xong theo ưu tiên nếu hết giờ. Tác giả tự rà soát code và chịu trách nhiệm. |
| DEV-20.04 | Nghiệm thu | **✅ Chốt phase 6 · Kiểm kê bài nộp** | Chỉ dùng dữ liệu giả. Dừng sau 8 giờ và chuẩn bị bài nộp dạng ZIP hoặc liên kết GitHub. | Đối chiếu 6 cổng và các yêu cầu. Có nguồn, dữ liệu giả, tài liệu, log mẫu, test, Compose. Chuẩn bị ZIP hoặc link GitHub. Hết giờ dừng và ghi rõ phần còn thiếu. |

## Tra ngược từ đề bài

| Mục | Yêu cầu | Task |
|---|---|---|
| A · Hồ sơ kiến trúc | ARCHITECTURE.md có sơ đồ luồng, kèm README và DECISIONS.md. | DEV-01.02, DEV-03.03, DEV-20.01, DEV-20.03 |
| A1 · Tầng nhớ | Mỗi tầng có nội dung, nơi lưu, thời hạn, quyền đọc và ghi. | DEV-08.04 |
| A1 · Search Brief | Giá trị, 4 trạng thái, nguồn, thời điểm chốt. Giải thích mâu thuẫn và suy luận. | DEV-08.01, DEV-08.02, DEV-10.03, DEV-10.06 |
| A1 · Tham chiếu | Giải thích state cho “căn thứ 2” và “có căn nào mới”. | DEV-09.01, DEV-09.03, DEV-10.06 |
| A1 · Riêng tư | Nêu dữ liệu cấm lưu hoặc gửi model và cách người dùng xem, sửa, xóa. | DEV-03.02, DEV-08.03, DEV-08.04 |
| A2 · Chủ động | Thiết kế việc chuẩn bị ở từng giai đoạn từ khám phá đến đặt cọc. | DEV-15.04 |
| A2 · Rủi ro | Phân cấp đọc, nháp, cam kết, tài chính và pháp lý. Chỉ rõ cổng chặn. | DEV-01.02, DEV-15.04 |
| A3 · Làm rõ | Nhận diện năm dạng chưa rõ, thứ tự hỏi và nguồn lựa chọn. | DEV-10.01, DEV-10.02, DEV-10.03, DEV-10.04, DEV-10.06 |
| A3 · Độ chắc | Ma trận rủi ro × độ chắc, điều kiện hỏi và cách sửa giả định. | DEV-10.05, DEV-10.06 |
| A3 · Chuẩn hóa | Chỉ rõ code xử lý tiền và ngày tiếng Việt. | DEV-06.01, DEV-06.02, DEV-06.03, DEV-10.06 |
| A4 · Từng bước | Khai báo đủ trường để chuyển giao bước cho agent khác, có điều kiện dừng. | DEV-12.01, DEV-12.02, DEV-12.03, DEV-13.02, DEV-20.01 |
| A4 · Toàn kế hoạch | DAG, song song, điểm chờ, ngân sách tổng, rủi ro và điều kiện lập lại kế hoạch. | DEV-12.03, DEV-12.04, DEV-12.05, DEV-13.01, DEV-13.02, DEV-13.03, DEV-15.03, DEV-20.01 |
| A4 · Phụ lục | Kế hoạch JSON đầy đủ cho đúng nhiệm vụ mẫu trong ARCHITECTURE.md. | DEV-19.01, DEV-20.01 |
| A5 · Tiết kiệm token | Ước lượng từng lớp, nêu đánh đổi, ngưỡng bảo vệ chất lượng và cách kiểm tra. | DEV-11.07, DEV-14.04 |
| B · Khởi chạy | Máy chỉ có Docker chạy được docker compose up. | DEV-01.03, DEV-02.02, DEV-02.04, DEV-03.01, DEV-03.03, DEV-03.04, DEV-19.06 |
| B · Lõi xác định | Code kiểm soát tiền, ngày, chuyển trạng thái Brief, xác nhận và che số. | DEV-05.02, DEV-06.02, DEV-06.03, DEV-08.01, DEV-08.02, DEV-16.02 |
| B · Nhớ nhu cầu | Brief bền qua phiên, không hỏi lại thông tin đã rõ. | DEV-08.01, DEV-09.01, DEV-09.02, DEV-09.03, DEV-10.07 |
| B · Làm trước | Tự tìm, lọc, so sánh, lấy lịch, soạn nháp trước khi hỏi. | DEV-07.01, DEV-07.05, DEV-10.04, DEV-13.01, DEV-15.01, DEV-15.02, DEV-19.01 |
| B · Hỏi đúng chỗ | Tối đa một câu mỗi lượt, lựa chọn từ dữ liệu thật, hiện cả hai ngân sách, sửa giả định. | DEV-10.01, DEV-10.02, DEV-10.03, DEV-10.04, DEV-10.05, DEV-10.07, DEV-15.01 |
| B · Cam kết | Thẻ sửa được, xác nhận đúng tham số ở Backend, token dùng một lần, audit mọi cam kết. | DEV-15.03, DEV-16.01, DEV-16.02, DEV-16.03, DEV-16.04, DEV-17.01, DEV-17.02, DEV-17.03 |
| B · Số điện thoại | Che ở dịch vụ dữ liệu, đúng owner mới thấy số đầy đủ, model luôn nhận dữ liệu đã lọc. | DEV-03.01, DEV-05.01, DEV-05.02, DEV-05.03 |
| B · Chèn chỉ dẫn | Coi nội dung tin đăng là dữ liệu. Lời nhắn không vượt quyền hệ thống. | DEV-13.04 |
| B · Thực thi | Sinh kế hoạch theo yêu cầu, chạy và hiển thị trạng thái, token thực tế so với ngân sách. | DEV-12.01, DEV-12.04, DEV-13.01, DEV-13.03, DEV-14.01, DEV-14.05 |
| B · Test tự động | Tiền, ngày, xác nhận và che số điện thoại đều có test. | DEV-05.04, DEV-06.02, DEV-06.03, DEV-17.01, DEV-19.08 |
| Màn hình · Chat | Chat, thẻ tin đăng, lựa chọn bấm nhanh, thẻ xác nhận. | DEV-01.03, DEV-02.01, DEV-03.02, DEV-07.05, DEV-10.04, DEV-15.01, DEV-16.01 |
| Màn hình · Brief | Xem, sửa và xóa tiêu chí riêng lẻ. | DEV-08.03, DEV-10.07 |
| Màn hình · Kế hoạch | Hiển thị kế hoạch và nhật ký thực thi. | DEV-01.03, DEV-14.01, DEV-14.02 |
| Màn hình · Cài đặt | Tự cấu hình, kiểm tra và xóa khóa của model. | DEV-11.01 |
| Giám khảo · Import | Có cả nạp thêm và xóa rồi nạp lại JSON. | DEV-04.01, DEV-04.03, DEV-04.04, DEV-07.06, DEV-18.02 |
| Giám khảo · State | Phiên mới giữ bộ nhớ. Reset toàn bộ xóa mọi state. | DEV-09.02, DEV-10.07, DEV-18.01, DEV-18.02 |
| Giám khảo · Vai | Chuyển guest, renter và owner. | DEV-05.01, DEV-07.06, DEV-18.02 |
| Giám khảo · Đồng hồ | Đặt thời điểm hiện tại theo giờ Việt Nam. | DEV-06.01, DEV-07.03, DEV-18.02 |
| Giám khảo · Mã nhiệm vụ | Mọi lần gọi model dùng mã đã nhập cho tới khi đổi. | DEV-11.04, DEV-14.02, DEV-18.02 |
| Dữ liệu · Bộ mẫu | Ít nhất 20 tin đăng, gồm tin trùng, tin giá cũ, tin có số điện thoại trong mô tả và ít nhất 3 tin chèn chỉ dẫn. Chỉ dùng tên và số điện thoại giả. | DEV-04.02 |
| Dữ liệu · Định dạng | Đọc đúng places và listings của đề, giữ ID, area, contact, slots và 5 giá trị pet_policy. | DEV-04.01, DEV-04.03, DEV-04.04, DEV-07.01 |
| Dữ liệu · Chất lượng | Giá cũ khi quá 30 ngày. Nhận diện cùng căn dù khác ID và câu chữ. | DEV-07.02, DEV-07.03, DEV-07.06 |
| Dữ liệu · Khoảng cách | Tính từ tọa độ bằng code, nói rõ ước tính. Thiếu mốc thì báo thiếu dữ liệu. | DEV-07.04, DEV-07.05 |
| Dữ liệu · Định dạng số | Nhận cả dấu cách, dấu chấm và +84. Giữ ba số đầu, ba số cuối. | DEV-05.02, DEV-05.04 |
| BYOK · Tương thích | Base URL Chat Completions, model, API key, JSON và function calling, không phụ thuộc một hãng. | DEV-11.01, DEV-11.03, DEV-19.06 |
| BYOK · Bí mật | Chỉ giữ khóa trong RAM hoặc biến tab, hiển thị che, chỉ gửi đến đích được nhập. | DEV-11.01, DEV-11.02, DEV-18.01 |
| BYOK · Mock | Chưa có khóa vẫn mở UI và chạy được luồng mock. | DEV-02.01, DEV-02.03, DEV-03.02, DEV-03.04 |
| Token · Phân nhóm | Hiển thị theo task, lượt và agent hoặc module. | DEV-11.04, DEV-14.02 |
| Token · Đủ lần gọi | Ghi mọi lần gọi cả retry, lập kế hoạch, hiểu yêu cầu, soạn phản hồi và agent con. | DEV-11.05, DEV-13.02, DEV-14.05, DEV-19.07 |
| Token · Usage | Ưu tiên usage, chỉ ước lượng khi thiếu, gắn estimated. Cached nằm trong input và ghi riêng. | DEV-11.06, DEV-14.05 |
| Token · Ngữ cảnh | Không gửi thừa lịch sử hay toàn bộ danh sách. Chỉ so chi phí khi hoàn thành có chất lượng. | DEV-11.07, DEV-14.04, DEV-19.07 |
| Nhật ký · JSON | Xuất đủ trường theo mẫu, không chứa khóa hay số điện thoại đầy đủ. | DEV-14.03, DEV-14.05, DEV-20.02 |
| Nhật ký · Ví dụ | Có log token cho đúng nhiệm vụ mẫu đã dùng ở phụ lục kiến trúc. | DEV-19.01, DEV-20.02 |
| Quy định · Thời gian | Tám giờ. Chỗ chưa rõ hỏi trong giờ đầu, sau đó ghi giả định. Hết giờ ghi phần thiếu theo ưu tiên. | DEV-01.01, DEV-20.03, DEV-20.04 |
| Quy định · Tác giả | Tự làm, chịu trách nhiệm về code và khai báo cách dùng AI trong DECISIONS.md. | DEV-20.03 |
| Quy định · Dữ liệu | Chỉ dùng dữ liệu giả. | DEV-04.02, DEV-20.04 |
| Quy định · Nộp bài | Chuẩn bị file ZIP hoặc link GitHub để nộp theo hướng dẫn của đề. | DEV-20.04 |

## Trường JSON

| Phạm vi | Trường | Điều cần kiểm tra |
|---|---|---|
| Toàn bộ lượt đánh giá | run_id, model, provider_host, tasks[] | Chỉ tên host. Không ghi khóa hay URL có thông tin đăng nhập. |
| tasks[] | task_id, duration_ms, plan, subtasks[], calls[], totals | Có cả nhiệm vụ không gọi model. Nếu có kế hoạch, ghi kế hoạch đã sinh. |
| subtasks[] | id, status, tokens_used, token_budget | Đối chiếu số dùng thực tế với ngân sách, kể cả bước chạy bằng code. |
| calls[] · Định danh | call_id, turn, agent, subtask_id, purpose | Một dòng cho mỗi lần gọi thực tế. Không bỏ lượt lỗi hoặc retry. |
| calls[] · Token | input_tokens, cached_input_tokens, output_tokens, usage_source | Ưu tiên provider. Chỉ dùng estimated nếu thiếu usage. Cached thuộc input. |
| calls[] · Thử lại | retry_of, latency_ms | Lần đầu có retry_of bằng null. Retry trỏ tới call_id trước. |
| totals | calls, input_tokens, output_tokens, total_tokens | Tổng token bằng input + output. Số calls phải khớp số request. |
| Kế hoạch · Mỗi bước | id, goal, agent, allowed_tools, inputs, output_schema, depends_on, done_when, budget, needs_confirmation, on_failure | Budget gồm token vào, ra, số lần gọi model và thời gian. On_failure nêu số retry, fallback, khi nào lập lại kế hoạch. |
| Kế hoạch · Tổng thể | Ngân sách tổng, xử lý khi sắp vượt, nhánh song song, điểm đồng bộ, rủi ro, điều kiện replan | Đặt JSON đầy đủ trong ARCHITECTURE.md. Tên trường cấp kế hoạch do nhóm tự chọn. |

### Nhiệm vụ mẫu dùng chung cho phụ lục kế hoạch và log

> Tìm cho mình căn thuê ở Bình Thạnh hoặc Phú Nhuận, tối đa 12 triệu, 2 phòng ngủ, nuôi mèo được. Chọn 3 căn tốt nhất, so sánh quãng đường tới quận 1, rồi đặt lịch xem căn tốt nhất vào thứ 7 này và soạn sẵn tin nhắn cho chủ nhà.

### Ngoài phạm vi bắt buộc của prototype

Chỉ làm đăng nhập thật, làm đẹp giao diện, triển khai cloud, streaming và bản đồ thật nếu đã xong phần bắt buộc. Thương lượng và đặt cọc vẫn cần có trong thiết kế ở DEV-15.04. Ghi phần còn thiếu và thứ tự ưu tiên vào DECISIONS.md khi hết giờ.
