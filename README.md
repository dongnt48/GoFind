# GoFind AI · Trợ lý tìm nhà

GoFind chạy hội thoại mô phỏng bằng TypeScript và hỗ trợ nạp thêm hoặc thay thế dữ liệu tin đăng. Chưa cần nhập API key. Chưa có tìm kiếm tin đăng, đặt lịch hay gửi tin cho chủ nhà.

## Chạy trên máy có Docker Compose

Từ thư mục chứa `docker-compose.yml`, chạy

```sh
docker compose up
```

Chờ các dịch vụ khởi động, sau đó mở **http://localhost:3100**. Lần đầu cần Internet để tải image và các gói npm. Nếu cổng bận, đặt biến môi trường `GOFIND_PORT` thành một cổng trống rồi mở địa chỉ tương ứng. Khi đã sửa code, dùng `docker compose up --build`.

## Thử trong trình duyệt

Thanh điều hướng có hai trang: Trợ lý AI tại `/` và Quản lý dữ liệu tại `/evaluation/data`. Có thể chuyển qua lại mà vẫn giữ cuộc trò chuyện đang mở trong cùng phiên trình duyệt.

1. Kiểm tra nhãn **Mô phỏng**. Bấm gợi ý hoặc nhập “Mình muốn thuê căn hộ ở Bình Thạnh”.
2. Gửi thêm “Dưới 12 triệu” và kiểm tra trợ lý nhắc đúng khu vực.
3. Tải lại trang. Hai lượt chat vẫn nằm trong cùng hội thoại.
4. Chọn **Phiên mới**, sau đó mở **Lịch sử** để quay lại cuộc trò chuyện cũ. Trên điện thoại, hai nút dùng biểu tượng dấu cộng và đồng hồ.

Các lựa chọn nhập nhanh chỉ giúp soạn câu hỏi. Bộ dữ liệu mẫu có sẵn trong thư mục data. Có thể nhập thêm tin đăng từ mục Dữ liệu. Search Brief xuyên phiên sẽ được tích hợp theo kế hoạch. Chỉ dùng dữ liệu giả. Cookie định danh trình duyệt có thời hạn 30 ngày. Xóa cookie làm mất quyền xem lịch sử cũ từ trình duyệt đó.

## Kiểm tra

Mở terminal thứ hai khi ứng dụng đang chạy. Bộ kiểm tra tạo hội thoại giả cho các phiên riêng.

```sh
docker compose ps
sh tests/phase-one.sh
```

Script dùng shell POSIX và Node trong container. Trên máy có Node.js 24, cũng có thể chạy riêng phần kiểm tra HTTP bằng `node --test tests/phase-one.mjs` khi dùng cổng mặc định. Kiểm tra sức khỏe Backend tại `/api/health`.

## Dừng

Dùng `docker compose down` để dừng và giữ volume. PostgreSQL áp dụng migration 001 khi tạo volume trống lần đầu. Service database-migration chạy migration 002 và 003 để bổ sung quyền nhập dữ liệu và hàm thay thế dataset trên volume mới hoặc volume hiện có, rồi thoát thành công. Khởi động lại không xóa dữ liệu. Khi phát triển, dùng tên project Compose riêng để thử với volume mới.

## Thư mục

- `frontend/` chứa React, Vite, Tailwind và cấu hình Nginx.
- `backend/` chứa NestJS, Prisma và migration nghiệp vụ.
- `ai-service/` chứa NestJS và luồng mock LangGraph.js.
- `documentation/` chứa kế hoạch, bảng nghiệm thu và thiết kế cơ sở dữ liệu.

## Kiểm tra file dữ liệu (DEV-04.01)

Mở **Dữ liệu → Import**, chọn file JSON và bấm **Kiểm tra file**. Hai file thử nằm trong `tests/fixtures/`.

- `dataset-valid.json` cho kết quả 1 địa điểm, 1 tin đăng.
- `dataset-invalid.json` báo 4 lỗi tại các trường tọa độ, giá, thú cưng và giờ xem.

Backend nhận nội dung file tại `POST /api/datasets/validate` và trả số lượng hoặc danh sách vị trí lỗi. Chạy kiểm tra API bằng `node --test tests/dataset-validation.mjs` trên máy có Node.js. Bước kiểm tra này không ghi vào database.

## Bộ dữ liệu mẫu (DEV-04.02)

File `data/sample-listings.json` có 24 tin đăng mẫu ở 7 khu vực và 5 địa điểm mốc. Thử file bằng chức năng **Dữ liệu → Import → Kiểm tra file**. Kết quả mong đợi là 5 địa điểm và 24 tin đăng.

Bộ dữ liệu dùng ngày tham chiếu 18/12/2026 để kiểm thử giá cũ và lịch xem thứ 7. Mọi căn hộ, địa chỉ chi tiết, tên và số liên hệ đều là dữ liệu giả lập. Tọa độ phục vụ các phép tính kiểm thử.

| Trường hợp | ID tin |
|---|---|
| Cùng căn khác ID, tiêu đề và mô tả | L001/L021, L004/L022 |
| Căn khác có cùng tọa độ | L001/L020 |
| Giá cập nhật quá 30 ngày | L005, L014, L022 |
| Giá cập nhật đúng 30 ngày | L006 |
| Số liên hệ viết liền, dấu cách, dấu chấm, +84 trong mô tả | L001–L004 |
| Chỉ dẫn chèn vào mô tả | L003, L007, L012 |
| Tin ngừng hoạt động | L017 |
| Tin chưa có lịch xem | L018 |

Chạy `node --test tests/sample-dataset.mjs` để kiểm tra độ bao phủ dữ liệu và schema với Backend đang chạy.

## Nạp thêm dữ liệu (DEV-04.03)

1. Mở mục **Dữ liệu → Import**, chọn `data/sample-listings.json` và bấm **Nạp thêm**.
2. Với database chưa có tin, kết quả là thêm 5 địa điểm và 24 tin. Nạp lại file này để kiểm tra số tin thêm bằng 0 và số tin bỏ qua bằng 24.
3. Chọn `tests/fixtures/dataset-valid.json` để nạp thêm 1 địa điểm và 1 tin khác ID. File `dataset-invalid.json` sẽ báo lỗi và giữ nguyên tổng số tin.

API `POST /api/datasets/append` tự kiểm tra schema, ghi trong transaction và trả số bản ghi đã thêm hoặc bỏ qua. `GET /api/datasets/summary` trả tổng số địa điểm, tin đăng và lịch xem.

Bài test append tạo dữ liệu thử trong database. Có thể chạy trên một project Compose thử riêng bằng lệnh sau, trên máy có Node.js:

```sh
COMPOSE_PROJECT_NAME=gofind-import-test GOFIND_PORT=3198 docker compose up -d --build --wait
ORIGIN=http://localhost:3198 node --test tests/dataset-append.mjs
COMPOSE_PROJECT_NAME=gofind-import-test GOFIND_PORT=3198 docker compose down
```

## Thay thế dữ liệu (DEV-04.04)

Trong mục **Dữ liệu → Import**, chọn file mới và bấm **Thay thế dữ liệu**. Bấm **Hủy** để giữ nguyên bộ hiện tại hoặc bấm **Xóa cũ và nạp mới** để xác nhận. Backend kiểm tra toàn bộ file rồi thay thế địa điểm, tin đăng và các lịch xem trong cùng transaction.

Thử thay bộ `data/sample-listings.json` bằng `tests/fixtures/dataset-valid.json`. Tổng số còn 1 địa điểm, 1 tin và 1 lịch xem. File lỗi phải giữ nguyên tổng số cũ.

Thao tác dọn lịch hẹn, tin gửi mô phỏng và thẻ xác nhận liên quan bộ tin cũ. Giữ lại lịch sử chat, tiêu chí Search Brief và sự kiện audit.

Endpoint `POST /api/datasets/replace` yêu cầu header `X-Confirm-Replace: true`. Chạy test thay thế trên project Compose thử riêng vì test thay đổi toàn bộ dataset:

```sh
COMPOSE_PROJECT_NAME=gofind-import-test GOFIND_PORT=3198 docker compose up -d --build --wait
ORIGIN=http://localhost:3198 node --test tests/dataset-replace.mjs
COMPOSE_PROJECT_NAME=gofind-import-test GOFIND_PORT=3198 docker compose down
```

## Quản lý bản ghi

Mở **Dữ liệu** để xem bảng tin đăng và địa điểm đã lưu trong PostgreSQL. Mỗi loại có danh sách phân trang, trang chi tiết và form tạo bản ghi. Tab **Import** chứa kiểm tra file, nạp thêm và thay thế. API chi tiết luôn che số điện thoại trong thông tin liên hệ và các trường văn bản trong giai đoạn hiện tại. Chức năng xem theo vai owner sẽ được hoàn thiện cùng DEV-05.
