DECISIONS.md

Đã làm

1. Chạy được bằng docker compose up (frontend, backend, AI service, PostgreSQL). Một lệnh sh tests/run-all.sh chạy toàn bộ test tự động trong Docker.
2. Nhớ user: Search Brief có giá trị, trạng thái confirmed, inferred, missing, stale, nguồn và thời điểm chốt. Lưu bền qua phiên mới và qua restart. Xem, sửa, xóa từng tiêu chí ở màn Search Brief. Hiểu "Căn thứ 2 đi" và "Có căn nào mới không?" dựa trên state.
3. Làm trước một bước: tự tìm, lọc, gộp tin trùng, xếp hạng, so sánh khoảng cách tới mốc, lấy lịch trống và soạn nháp tin nhắn trước khi hỏi.
4. Hỏi đúng chỗ: phát hiện đủ năm loại chưa rõ (thiếu, tham chiếu, giá trị mơ hồ, ý định mơ hồ, mâu thuẫn), mỗi lượt tối đa một câu, nút bấm nhanh lấy từ dữ liệu thật.
5. Chuẩn hóa tiền và ngày tiếng Việt bằng code (10 củ, 1 tỏi 2, thứ 7 tuần sau).
6. Cổng xác nhận ở backend cho đặt lịch và gửi tin: thẻ hiện đủ tham số, sửa được trên thẻ, token gắn với tham số và dùng một lần, có audit log, hai người tranh một giờ thì chỉ một người thành công.
7. Che số điện thoại theo vai ở tầng dịch vụ dữ liệu, kể cả số trong mô tả. Chỉ owner của đúng tin thấy số đầy đủ. Model không nhận số đầy đủ.
8. Chống chèn chỉ dẫn: mô tả tin đăng chỉ là dữ liệu, không đưa vào model và không điều khiển hệ thống.
9. Kế hoạch nhiều bước dạng DAG đủ các trường của đề, hiển thị trạng thái từng bước và token đã dùng so với ngân sách. Có kế hoạch JSON cho nhiệm vụ mẫu trong ARCHITECTURE.md.
10. BYOK: giám khảo nhập base URL tương thích OpenAI, tên model, khóa. Có nút kiểm tra kết nối và xóa khóa. Khóa chỉ nằm trong RAM. Đo token theo nhiệm vụ, theo lượt, theo agent hoặc module, ghi mọi lần gọi model và xuất được nhật ký JSON.
11. Công cụ cho giám khảo: nạp JSON (nạp thêm và xóa hết rồi nạp), phiên mới, reset toàn bộ, đổi vai guest, renter, owner, đặt giờ Việt Nam, nhập mã nhiệm vụ.
12. 24 tin mẫu gồm tin trùng, giá cũ, số điện thoại trong mô tả và 3 tin chèn chỉ dẫn. Test tự động cho tiền và ngày, cổng xác nhận, che số và 6 cổng loại.
13. Tài liệu: README.md, ARCHITECTURE.md (có sơ đồ luồng) và file này.

Còn thiếu, theo thứ tự ưu tiên

1. Cho model giúp hiểu câu tự nhiên khi code không chắc. Hiện bước hiểu câu chỉ dùng regex và từ khóa, nên các cách nói như "2 ngủ", "căn rẻ nhất", "không quá 10 củ đổ lại", "nhà có boss" có thể bị bỏ sót. Đây là điểm yếu lớn nhất và ảnh hưởng trực tiếp tới chất lượng nhiệm vụ nên tôi xếp đầu tiên. Hướng làm: thêm bước `understand` gọi model theo schema JSON chặt, chỉ chạy khi có khóa và code không khớp chắc chắn. Chỉ gửi câu đã che số, ghi đủ vào nhật ký token, và kết quả vẫn đi qua bộ quy tắc Search Brief hiện có (kiểm tra mâu thuẫn, tối đa một câu hỏi, thẻ xác nhận).
2. Chạy nhiệm vụ mẫu trên model thật. Hai file `examples/phase-four-plan.json` và `examples/phase-four-log.json` đang sinh từ provider giả lập chạy cục bộ, cần chạy lại bằng model thật để có số token thực.
3. Mở rộng việc model làm có kiểm soát, ví dụ soạn nháp tin nhắn tự nhiên hơn, chỉ làm khi đo thấy đáng.
4. Streaming kèm `include_usage`.
5. Thương lượng và đặt cọc. Hiện mới có thiết kế trong ARCHITECTURE.md.
6. Đăng nhập thật thay cho bộ chọn vai.
7. Bản đồ thật thay cho khoảng cách đường thẳng.
8. Deploy lên cloud.

Khai báo dùng AI

Tôi có dùng công cụ AI và agentic coding (Codex và Antigravity) để phân tích đề, viết code, viết test và soạn tài liệu. Tôi đã tự chạy lại test và kiểm tra, và chịu trách nhiệm về mọi dòng code nộp.
