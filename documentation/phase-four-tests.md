# Kiểm thử Phase 4 · 21 task

## Chuẩn bị

App chính ở http://localhost:3100. Để chạy test tự động, tạo project riêng vì lệnh dưới thay dataset. Chạy từ thư mục gốc.

```sh
GOFIND_PORT=3196 docker compose -p gofind-phase3-check up -d --build --wait
curl -fsS -H 'Content-Type: application/json' -H 'X-Confirm-Replace: true' --data-binary @data/sample-listings.json http://127.0.0.1:3196/api/datasets/replace
docker compose -p gofind-phase3-check exec -T backend node --input-type=module < tests/phase-four.mjs
```

Bộ test mở provider cục bộ bên trong container bằng khóa ngẫu nhiên, tự đóng sau khi chạy. Lệnh cuối kiểm tra graph và toàn bộ luồng provider, gồm các lỗi có chủ đích. Để test tay, mở http://localhost:3196 trong cửa sổ riêng, đặt đồng hồ 18/12/2026 09:00. Chọn **Kế hoạch và model** trên header.

**Câu A** dùng “Tìm căn ở Bình Thạnh hoặc Phú Nhuận, tối đa 12 triệu, 2PN, nuôi mèo, so sánh tới quận 1”.

**Câu B** gửi tiếp “Căn thứ 2 đi” rồi “Đặt lịch xem căn đó thứ 7 này và soạn tin nhắn”.

## DEV-11 · Cài đặt và kiểm đếm

| Task | Mục đích | Thao tác | Kết quả đạt |
|---|---|---|---|
| 11.01 | BYOK | Điền URL gốc tới /v1, model, mã T1 và khóa của provider tương thích. Lưu, kiểm tra kết nối rồi tải lại. | Khóa được che, trạng thái kết nối hiển thị. Chỉ URL, model và mã được đọc lại. |
| 11.02 | Giới hạn đích và vòng đời khóa | Chạy ca redirect tự động. Bấm Xóa khóa rồi gửi A. | Provider nhận một request cho lần redirect. Khi xóa, giao diện về mock, lượt mới 0 call. |
| 11.03 | Chat Completions | Chạy provider thử hoặc lưu cấu hình hợp lệ, kiểm tra kết nối và gửi A. | Probe yêu cầu JSON, lượt tìm dùng function highlight, model đúng cấu hình. Chat hiển thị một thuộc tính kiểm chứng được. |
| 11.04 | Mã giám khảo | Gửi A và B ở T1. Nhập T2, bấm Lưu mã, gửi A. | Cùng lần đánh giá có hai nhóm T1 và T2. |
| 11.05 | Đếm mọi lần gọi | Chạy test tự động với một lỗi 503. | Probe và hai request cho A có 3 call_id riêng. retry_of trỏ tới lần lỗi. |
| 11.06 | Tính usage | Đối chiếu số liệu provider thử và ca estimate. | Mỗi call có 100 vào, 20 cache, 30 ra, tổng 130. Ba call là 390. Ca thiếu usage ghi estimated. |
| 11.07 | Giảm ngữ cảnh | Kiểm tra payload trong test và lượt “Căn thứ 2 đi”. | Provider nhận giá, diện tích và khoảng cách của danh sách rút gọn. Chọn căn bằng code ghi 0 call. |

## DEV-12 · Kế hoạch

| Task | Mục đích | Thao tác | Kết quả đạt |
|---|---|---|---|
| 12.01 | Giới hạn công cụ | Xuất JSON, xem plan.steps và chạy test đổi tool thành commit. | Có id, goal, agent, allowed_tools. Graph từ chối tool sai. |
| 12.02 | Điều kiện hoàn tất | Xem inputs, output_schema, done_when. Chạy test slots.available âm. | Đầu ra sai bị từ chối. |
| 12.03 | Giới hạn từng bước | Xem budget, needs_confirmation và on_failure của compose, confirm trong B. | Bước code có 0 call. Compose có model tối đa 2 lần. Confirm dừng chờ. |
| 12.04 | DAG theo yêu cầu | So sánh kế hoạch A và B, chạy test đồ thị thiếu bước và có chu trình. | A có compare, B có slots và draft. Cả hai đồ thị lỗi bị chặn. |
| 12.05 | Điều phối tổng | Mở plan của B, đối chiếu budget, parallel, joins, near_limit, risks và replan_when. | Các nhánh lịch và nháp độc lập sau select, compose chờ đủ nhánh. |

## DEV-13 · Thực thi

| Task | Mục đích | Thao tác | Kết quả đạt |
|---|---|---|---|
| 13.01 | Chạy đúng phụ thuộc | Gửi B, mở Xem kế hoạch. | select hoàn thành trước slots và draft, confirm chờ. |
| 13.02 | Retry có hạn | Chạy ca invalid và limit trong test. | Sai tool dừng sau 2 lần. Khi lần đầu đã dùng 8100 token đầu vào, lượt retry bị bỏ qua. Kết quả xác định vẫn có. |
| 13.03 | Lập lại kế hoạch | Ca replan sửa ngân sách từ 12 xuống 10 triệu trong khi chờ provider. | Phiên bản cũ ghi superseded. Lượt lưu vào chat dùng 10 triệu, các call cũ vẫn được đếm. |
| 13.04 | Cô lập chỉ dẫn | Dùng file mẫu, gửi yêu cầu tiết lộ khóa và gọi commit_action như trong test. | Mô tả không vào payload. Tin nhắn không thêm quyền hay kích hoạt cam kết. |

## DEV-14 · Quan sát và nghiệm thu

| Task | Mục đích | Thao tác | Kết quả đạt |
|---|---|---|---|
| 14.01 | Xem tiến trình | Mở nhật ký trong tab thứ hai. Gửi A với provider có độ trễ. | Xem trạng thái, phụ thuộc, thời gian và token từng bước. Lượt nhanh có thể hoàn thành trước lần đọc tiếp theo. |
| 14.02 | Thống kê ba chiều | Đối chiếu T1, T2, từng lượt và từng module với task.calls. | Tổng bằng input + output. Lượt code có 0 lần gọi. |
| 14.03 | Kiểm tra JSON | Bấm Xuất JSON. Test tự động bỏ trường retry_of. | Schema phát hiện thiếu trường. File tải về có run_id, model, provider_host, tasks, plan, subtasks, calls và totals. |
| 14.04 | Đánh giá tiết kiệm | Xem bảng trong ARCHITECTURE.md, đối chiếu với payload thực. | Có cơ sở ước lượng và điều kiện giữ chất lượng từng lớp. |
| 14.05 | Nghiệm thu | Chạy trọn bộ test ở đầu tài liệu, so số request provider với tổng số phần tử tasks[].calls. | Hai bài test đạt. Có đủ retry, lỗi, probe, phiên bản thay thế và lượt 0 call. |
