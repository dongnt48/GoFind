# GoFind AI · Trợ lý tìm nhà thuê

Prototype fullstack trợ lý AI tìm nhà thuê (React, NestJS, PostgreSQL 17), chạy hoàn toàn bằng Docker Compose.

## 1. Chạy ứng dụng

Yêu cầu: máy đã cài Docker và Docker Compose.

```sh
docker compose up
```

Sau khi các container khởi động xong, mở trình duyệt tại: **http://localhost:3100**  
*(Nếu cổng `3100` đang bận, chạy `GOFIND_PORT=3200 docker compose up` rồi mở cổng tương ứng. Dừng bằng `docker compose down`.)*

## 2. Chạy kiểm thử tự động

Chạy toàn bộ các bài test bắt buộc (chuẩn hóa tiền và ngày tiếng Việt, che số điện thoại theo vai, nạp/thay thế dataset, Search Brief, DAG/token BYOK, cổng xác nhận/tranh chấp lịch, Reset toàn bộ và 6 cổng loại) chỉ bằng một lệnh:

```sh
sh tests/run-all.sh
```

Script tự dựng một Docker Compose project cô lập (`gofind-autotest`) và tự dọn sau khi chạy xong, không ảnh hưởng dữ liệu đang chạy ở cổng `3100`.

## 3. Hướng dẫn nhanh trên giao diện

- **Nạp dữ liệu mẫu**: Vào tab **Data → Import**, chọn file `data/sample-listings.json`, bấm **Nạp thêm** hoặc **Thay thế dữ liệu**.
- **Trợ lý AI (`/`)**: Nhắn tin tìm nhà, chọn căn, đặt lịch xem và soạn tin nhắn nháp. Cột trái có **Phiên mới** (giữ Search Brief) và **Reset toàn bộ** (xóa dữ liệu phiên, lịch hẹn, log, đặt lại đồng hồ & vai).
- **Search Brief (`/search-brief`)**: Xem, sửa hoặc xóa từng tiêu chí đã nhớ (`khu vực`, `ngân sách`, `phòng ngủ`, `thú cưng`).
- **Cài đặt model (`/evaluation/model`)**: Nhập Base URL tương thích OpenAI Chat Completions, tên model, API key (chỉ giữ trong RAM Backend) và Mã nhiệm vụ (`T1`, `T2`...). Chưa nhập key vẫn dùng được chế độ mock.
- **Nhật ký Log (`/evaluation/plans`)**: Xem đồ thị DAG từng lượt, trạng thái, thống kê token và bấm **Xuất nhật ký JSON**.
- **Thời gian (`/evaluation/clock`) & Vai người dùng**: Đặt đồng hồ theo giờ Việt Nam (UTC+7) và chuyển vai `Guest / Renter / Owner` ở góc phải trên cùng.

## 4. Cấu trúc chính

- `frontend/` — React, Vite, Nginx
- `backend/` — NestJS, Prisma, LangGraph.js (nghiệp vụ, kế hoạch, BYOK, cổng xác nhận)
- `ai-service/` — NestJS (tóm tắt mock nội bộ)
- `data/sample-listings.json` — 24 tin đăng mẫu phục vụ kiểm thử
- `examples/phase-four-log.json` — Nhật ký token mẫu
- `ARCHITECTURE.md` — Kiến trúc hệ thống và phụ lục kế hoạch JSON đầy đủ
- `DECISIONS.md` — Phần đã hoàn thành và các phần còn thiếu theo thứ tự ưu tiên
