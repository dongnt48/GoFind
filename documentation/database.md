# Cơ sở dữ liệu GoFind

Một database PostgreSQL phục vụ hai ứng dụng NestJS. Backend quản lý nghiệp vụ và cung cấp dữ liệu đã lọc cho AI Service qua API nội bộ. AI Service lưu kế hoạch, các lần gọi model và trạng thái điều phối. Frontend chỉ gọi Backend.

[DDL tham khảo cho PostgreSQL 17](database.sql) tạo 16 bảng ứng dụng, một view thống kê và hàm thực hiện hành động mô phỏng. Chạy trên database trống. Đây là bản thiết kế để chuyển thành migration, chưa cấu hình tài khoản ứng dụng hoặc tích hợp Prisma.

| Schema | Thành phần ghi | Phạm vi |
|---|---|---|
| `business` | Backend | Danh tính giả lập, bộ nhớ, tin đăng, lịch hẹn, xác nhận và audit |
| `ai` | AI Service | Lượt đánh giá, mã nhiệm vụ, phiên bản DAG, trạng thái bước, từng lần gọi model |
| `checkpoint` | LangGraph trong AI Service | Dành riêng cho trạng thái tạm dừng và tiếp tục. Cần cấu hình kết nối riêng để checkpointer tạo bảng tại đây |

## Quan hệ nghiệp vụ

```mermaid
erDiagram
  users ||--o| search_briefs : remembers
  users ||--o{ conversations : opens
  conversations ||--o{ messages : contains
  users ||--o{ listings : owns
  listings ||--o{ viewing_slots : offers
  listings ||--o{ confirmations : concerns
  conversations ||--o{ confirmations : requests
  viewing_slots o|--o{ confirmations : proposed
  viewing_slots ||--o| bookings : reserves
  confirmations ||--o| bookings : authorizes
  confirmations ||--o| outbound_messages : authorizes
  confirmations o|--o{ audit_logs : records
  users ||--o{ audit_logs : acts
  places {
    text id PK
    text name
    text_array aliases
    float lat
    float lng
  }
```

### Bộ nhớ và dữ liệu tìm kiếm

- Mỗi người dùng có tối đa một `search_briefs`. Phiên mới chỉ tạo `conversations`. Mảng `last_result_ids` giữ đúng thứ tự các thẻ vừa hiển thị. Khi nhận “căn thứ 2”, Backend lấy ID thứ hai và kiểm tra lại quyền cùng trạng thái tin.
- Backend kiểm tra từng trường JSONB bằng Zod. Bốn trạng thái hợp lệ là `confirmed`, `inferred`, `missing`, `stale`. Thông tin mâu thuẫn giữ trong `pending_question`, chưa ghi đè giá trị đã chốt. Khi cập nhật dùng điều kiện `WHERE user_id = $1 AND version = $2` và tăng version. Nếu không có dòng cập nhật, tải lại bộ nhớ trước khi xử lý tiếp.
- “Có căn nào mới?” dùng tiêu chí đã lưu và `posted_at > last_search_at`. Chỉ cập nhật mốc sau khi tìm thành công. Xóa mốc khi thay bộ dữ liệu hoặc thay phạm vi tìm kiếm. Chỉ lưu nội dung chat đã loại dữ liệu nhạy cảm.
- Khi import, giữ nguyên ID văn bản như L001, P01, U045. Tạo user owner từ contact trước khi thêm tin, tách từng phần tử viewing_slots thành một hàng. Thời điểm dùng TIMESTAMPTZ, riêng ngày cập nhật giá giữ DATE. Giá cũ khi ngày Việt Nam giả lập trừ ngày cập nhật lớn hơn 30. Tính lại khi truy vấn.
- `places` là bảng mốc độc lập. Tìm theo tên hoặc bí danh, tính khoảng cách đường chim bay từ tọa độ. Không lưu cột khoảng cách cố định vì mỗi lượt có thể đổi điểm đến.
- Migration 004 bổ sung `messages.search_result` để lưu snapshot thẻ kết quả đã che, tiêu chí và thời điểm tìm. Kết quả được ghi cùng hai tin nhắn. Lượt tìm mới luôn đọc dataset hiện tại.

Ví dụ một phần của `criteria` cho ngân sách đã chốt

```json
{
  "max_price": {
    "value": 12000000,
    "status": "confirmed",
    "source": "user_message",
    "confirmed_at": "2026-12-18T10:00:00+07:00"
  }
}
```

### Từ thẻ xác nhận đến lịch hẹn

1. Backend xác thực danh tính và lấy dữ liệu tin hiện tại. Tạo thẻ với ID tin, ID chủ nhà, hành động, giờ và ID slot hoặc nội dung tin nhắn. Lưu hash của tham số đã chuẩn hóa và hash token ngẫu nhiên. Không lưu token gốc. Sửa thẻ phải thu hồi bản cũ và tạo bản mới trong cùng giao dịch.
2. Khi người dùng bấm xác nhận, Backend tính lại hash từ dữ liệu người dùng xác nhận và đối chiếu thông tin hiện tại. Không nhận hash, danh tính hoặc giờ hệ thống do client tự khai. Giữ bất biến giờ của slot và chủ tin khi còn thẻ liên quan. Nếu thay dữ liệu phải thu hồi thẻ trước.
3. Backend gọi `business.commit_action`. Hàm khóa hàng xác nhận, kiểm tra chủ thẻ, hash, trạng thái, hạn dùng và hiệu lực của tin. Với booking, hàm kiểm tra slot mở và chưa qua giờ. UNIQUE trên bookings.slot_id bảo đảm tối đa một lượt đặt thành công. Gửi tin được mô phỏng bằng một hàng outbound_messages, nội dung nằm trên thẻ đã dùng.
4. Hàm ghi kết quả, tiêu thụ token và ghi audit cùng giao dịch. Gặp lỗi thì rollback. Backend xử lý xung đột slot thành HTTP 409, thu hồi thẻ cũ và trả giờ còn trống. Nếu cần audit lần bị từ chối, Backend ghi riêng sau rollback.

Giả định prototype chưa hỗ trợ hủy lịch đã đặt. Slot còn trống khi mở, nằm trong tương lai và chưa có booking. Giờ mô phỏng dùng cho nghiệp vụ. Hạn token dựa trên đồng hồ thực để tránh thay đổi hiệu lực khi giám khảo chỉnh thời gian.

## Quan hệ đánh giá và nhật ký AI

```mermaid
erDiagram
  evaluation_runs ||--o{ evaluation_tasks : contains
  evaluation_tasks ||--o{ task_plans : versions
  task_plans ||--o{ subtasks : defines
  evaluation_tasks ||--o{ model_calls : counts
  subtasks o|--o{ model_calls : uses
  model_calls o|--o{ model_calls : retries
```

- Một mã như T1 có thể tái sử dụng ở lượt đánh giá khác nhờ khóa kép `(run_id, task_id)`. Đổi model hoặc provider thì mở run khác. `conversation_id` là khóa tham chiếu logic qua API, không cấp AI quyền đọc bảng hội thoại.
- Mỗi lần replan tạo phiên bản mới. `task_plans.plan` giữ JSON đầy đủ gồm các bước, depends_on, công cụ, schema, điều kiện hoàn thành, ngân sách, xác nhận và fallback. Kiểm tra DAG không có chu trình ở AI Service. `subtasks` giữ trạng thái thực thi và ngân sách mỗi bước.
- Tạo một dòng `model_calls` trước mỗi lần gọi, kể cả kiểm tra kết nối, lập kế hoạch và retry. Có thể chưa có plan hoặc subtask. Khi có kế hoạch, liên kết lại lần gọi lập kế hoạch nếu phù hợp. Nếu chưa chọn mã đánh giá, dùng một mã riêng được công khai cho giám khảo.
- Cập nhật usage, độ trễ và trạng thái khi kết thúc. Chỉ ước lượng khi nhà cung cấp thiếu usage. Mỗi retry có call_id riêng và retry_of. Không xuất báo cáo cuối nếu còn unfinished_calls chưa đối soát.
- `ai.task_totals` tính tổng trực tiếp từ model_calls, kể cả task không gọi model. Cached input đã nằm trong input. Khi xuất JSON, tính tokens_used theo plan_id và subtask_id. Hiển thị theo lượt và module bằng cách nhóm theo turn và agent.

## Ranh giới cần cấu hình khi triển khai

- Dùng tài khoản migration riêng. Backend runtime được phép gọi hàm commit, không được ghi trực tiếp vào bookings hoặc outbound_messages. Chỉ cho phép tạo thẻ pending và thu hồi thẻ pending qua thao tác được giới hạn. DDL đã thu hồi quyền chạy hàm từ PUBLIC. Cần cấp EXECUTE riêng cho Backend, không cấp cho AI Service.
- Chỉ Backend đọc dữ liệu liên hệ gốc. Chỉ owner của chính tin được xem số đầy đủ. Che cả số trong các trường văn bản tại dịch vụ dữ liệu. Model, plan, checkpoint và file export luôn nhận dữ liệu đã lọc. Không ghi API key hoặc URL chứa thông tin xác thực vào PostgreSQL.
- Khi nạp thay thế, giả định xóa dữ liệu phụ thuộc bộ tin cũ, hủy workflow đang chạy và xóa tham chiếu kết quả cũ. Giữ Search Brief. Với reset toàn bộ, xóa cả ba phạm vi dữ liệu qua từng service và xóa khóa trong RAM. Hai thao tác cần tạm ngừng nhận yêu cầu mới trong lúc thực hiện.
- Các quy tắc quyền, che dữ liệu, xử lý nhập liệu và liên kết với LangGraph cần kiểm thử ở tầng ứng dụng sau khi tích hợp.
