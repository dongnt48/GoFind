# GoFind AI · Trợ lý tìm nhà

GoFind chạy hội thoại mô phỏng bằng TypeScript, tìm kiếm và so sánh tin đăng từ PostgreSQL, hỗ trợ nạp thêm hoặc thay thế dataset, chuyển vai và đặt đồng hồ đánh giá. Chưa cần nhập API key. Hỗ trợ xác nhận đặt lịch và gửi tin mô phỏng cho chủ nhà.

## Chạy trên máy có Docker Compose

Từ thư mục chứa `docker-compose.yml`, chạy

```sh
docker compose up
```

Chờ các dịch vụ khởi động, sau đó mở **http://localhost:3100**. Lần đầu cần Internet để tải image và các gói npm. Nếu cổng bận, đặt biến môi trường `GOFIND_PORT` thành một cổng trống rồi mở địa chỉ tương ứng. Khi đã sửa code, dùng `docker compose up --build`.

## Thử trong trình duyệt

Thanh điều hướng có Trợ lý AI tại `/`, Search Brief tại `/search-brief`, Data tại `/listings`, Kế hoạch và model tại `/evaluation/plans` và Cấu hình thời gian tại `/evaluation/clock`. Có thể chuyển qua lại mà vẫn giữ cuộc trò chuyện đang mở trong cùng phiên trình duyệt.

1. Bấm gợi ý hoặc nhập “Mình muốn thuê căn hộ ở Bình Thạnh”.
2. Gửi thêm “Dưới 12 triệu” và kiểm tra trợ lý nhắc đúng khu vực.
3. Tải lại trang. Hai lượt chat vẫn nằm trong cùng hội thoại.
4. Chọn **Phiên mới** trong cột bên trái, rồi chọn lại cuộc trò chuyện cũ trong **Lịch sử trò chuyện**. Trên điện thoại, bấm **Lịch sử** để mở cột này.

Các lựa chọn nhập nhanh giúp soạn câu hỏi. Bộ dữ liệu mẫu có sẵn trong thư mục data. Nhập dữ liệu trước để xem kết quả tìm nhà thực tế trong chế độ mock. Mở **Search Brief** trên header để xem, sửa hoặc xóa từng tiêu chí đã nhớ. **Phiên mới** giữ Brief của người đang chọn. Chỉ dùng dữ liệu giả. Cookie định danh trình duyệt có thời hạn 30 ngày. Guest và renter có lịch sử riêng theo trình duyệt; mỗi owner có lịch sử riêng theo ID chủ nhà trong dataset. Khi đổi người dùng ở header, trang chat mở phiên mà người dùng đó đã mở gần nhất trong tab, nếu có. Các phiên trước khi bổ sung phân tách user vẫn thuộc danh tính renter ban đầu.

## Kiểm tra

Mở terminal thứ hai khi ứng dụng đang chạy. Bộ kiểm tra tạo hội thoại giả cho các phiên riêng.

```sh
docker compose ps
sh tests/phase-one.sh
```

Script dùng shell POSIX và Node trong container. Trên máy có Node.js 24, cũng có thể chạy riêng phần kiểm tra HTTP bằng `node --test tests/phase-one.mjs` khi dùng cổng mặc định. Kiểm tra sức khỏe Backend tại `/api/health`.

## Dừng

Dùng `docker compose down` để dừng và giữ volume. PostgreSQL áp dụng migration 001 khi tạo volume trống lần đầu. Service database-migration chạy migration 002 đến 008 để bổ sung quyền nhập dữ liệu, hàm thay thế dataset, trường lưu kết quả tìm kiếm, một owner cố định, bộ nhớ chat, nhật ký thực thi và cổng xác nhận. Khi phát triển, dùng tên project Compose riêng để thử với volume mới.

## Thư mục

- `frontend/` chứa React, Vite, Tailwind và cấu hình Nginx.
- `backend/` chứa NestJS, Prisma và migration nghiệp vụ.
- `ai-service/` chứa NestJS và luồng mock LangGraph.js.
- `documentation/` chứa kế hoạch, bảng nghiệm thu và thiết kế cơ sở dữ liệu.

## Kiểm tra file dữ liệu (DEV-04.01)

Mở **Data → Import**, chọn file JSON và bấm **Kiểm tra file**. Hai file thử nằm trong `tests/fixtures/`.

- `dataset-valid.json` cho kết quả 1 địa điểm, 1 tin đăng.
- `dataset-invalid.json` báo 4 lỗi tại các trường tọa độ, giá, thú cưng và giờ xem.

Backend nhận nội dung file tại `POST /api/datasets/validate` và trả số lượng hoặc danh sách vị trí lỗi. Chạy kiểm tra API bằng `node --test tests/dataset-validation.mjs` trên máy có Node.js. Bước kiểm tra này không ghi vào database.

## Bộ dữ liệu mẫu (DEV-04.02)

File `data/sample-listings.json` có 24 tin đăng mẫu ở 7 khu vực và 5 địa điểm mốc. Tài khoản Chủ nhà (U002) sở hữu cả 24 tin. Thử file bằng chức năng **Data → Import → Kiểm tra file**. Kết quả mong đợi là 5 địa điểm và 24 tin đăng.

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

1. Mở mục **Data → Import**, chọn `data/sample-listings.json` và bấm **Nạp thêm**.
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

Trong mục **Data → Import**, chọn file mới và bấm **Thay thế dữ liệu**. Bấm **Hủy** để giữ nguyên bộ hiện tại hoặc bấm **Xóa cũ và nạp mới** để xác nhận. Backend kiểm tra toàn bộ file rồi thay thế địa điểm, tin đăng và các lịch xem trong cùng transaction.

Thử thay bộ `data/sample-listings.json` bằng `tests/fixtures/dataset-valid.json`. Tổng số còn 1 địa điểm, 1 tin và 1 lịch xem. File lỗi phải giữ nguyên tổng số cũ.

Thao tác dọn lịch hẹn, tin gửi mô phỏng và thẻ xác nhận liên quan bộ tin cũ. Giữ lại lịch sử chat, tiêu chí Search Brief và sự kiện audit.

Endpoint `POST /api/datasets/replace` yêu cầu header `X-Confirm-Replace: true`. Chạy test thay thế trên project Compose thử riêng vì test thay đổi toàn bộ dataset:

```sh
COMPOSE_PROJECT_NAME=gofind-import-test GOFIND_PORT=3198 docker compose up -d --build --wait
ORIGIN=http://localhost:3198 node --test tests/dataset-replace.mjs
COMPOSE_PROJECT_NAME=gofind-import-test GOFIND_PORT=3198 docker compose down
```

## Quản lý bản ghi

Mở **Data** để xem tin công khai đang hoạt động ở vai guest/renter. Với owner, tab **Tin đăng** hiển thị các tin thuộc sở hữu, gồm tin đang đăng và ngừng đăng. Owner có thể tạo tin mới cho chính mình. Khu vực này có các tab **Tin đăng**, **Địa điểm** và **Import** để truy cập trực tiếp công cụ quản lý địa điểm và nhập dataset của giám khảo. Danh sách toàn bộ dữ liệu đánh giá nằm tại `/evaluation/data`.

## Chuyển vai và kiểm tra quyền xem số điện thoại (DEV-05)

1. Nạp `data/sample-listings.json`. Trên header, mở bộ chọn đang hiển thị **Người dùng · Renter** rồi chọn **Chủ nhà** trực tiếp.
2. Mở chi tiết tin thuộc chủ nhà đã chọn. Thông tin liên hệ và số trong mô tả hiển thị đầy đủ.
3. Chuyển sang `Guest` hoặc `Renter` ngay tại header. Trang chi tiết đang mở cập nhật quyền và hiển thị số đã che, ví dụ `090****567`.

Danh tính mô phỏng được Backend giữ trong RAM theo trình duyệt. Khi Backend khởi động lại, vai mặc định là renter. Dữ liệu chat gửi AI Service được che số ở mọi vai.

Khi import, mọi tin đăng được gán về tài khoản Chủ nhà (U002). Số điện thoại và nội dung tin vẫn được nhập từ file. Migration 005 chuyển các tin hiện có sang U002 và dọn tài khoản owner cũ khi không có dữ liệu lịch sử tham chiếu.

Kiểm tra quyền và bộ lọc qua API trên máy có Node.js 24, hoặc kiểm tra trực tiếp luồng dữ liệu AI trong container Backend:

```sh
node --test tests/evaluation-identity.mjs tests/dataset-records.mjs
docker compose exec -T backend node --input-type=module < tests/assistant-privacy.mjs
```

Các test tạo bản ghi giả. Nên dùng project Compose thử riêng.

## Đồng hồ, tìm kiếm và so sánh (DEV-06/07)

1. Nạp `data/sample-listings.json` qua **Data → Import**.
2. Mở **Cấu hình thời gian**, đặt `18/12/2026 09:00` theo giờ Việt Nam. Nút **Dùng giờ thực** đưa đồng hồ về thời gian hệ thống.
3. Mở **Trợ lý AI**, nhập “Tìm căn ở Bình Thạnh hoặc Phú Nhuận, tối đa 12 triệu, 2 phòng ngủ, nuôi mèo. Chọn 3 căn, so sánh quãng đường tới quận 1, xem thứ 7 này”.
4. Kết quả hiển thị thẻ căn phù hợp, giá thuê, diện tích, chính sách thú cưng, khoảng cách đường thẳng ước tính và lịch còn trống ngày 19/12/2026. Tải lại hội thoại để xem kết quả đã lưu.
5. Thử đổi thời điểm sang ngày 19/12 hoặc thay địa điểm mốc chưa có trong file. Giá cập nhật ngày 18/11 từ đúng 30 ngày chuyển thành giá cũ; mốc không có dữ liệu sẽ được báo rõ.

Backend chuẩn hóa tiền và ngày, lọc tin active, gộp tin cùng căn và xếp hạng bằng code. AI Service nhận tiêu chí và tổng số kết quả. Cơ chế mock hỗ trợ những cách diễn đạt phổ biến; Search Brief giữ các tiêu chí đã biết và chat hỏi lại khi có mâu thuẫn.

Kiểm tra Phase 2 trên Compose project riêng vì bộ test có thao tác thay thế dataset:

```sh
COMPOSE_PROJECT_NAME=gofind-phase2-test GOFIND_PORT=3192 docker compose up -d --build --wait
COMPOSE_PROJECT_NAME=gofind-phase2-test docker compose exec -T backend node --input-type=module < tests/normalization.mjs
COMPOSE_PROJECT_NAME=gofind-phase2-test docker compose exec -T backend node --input-type=module < tests/assistant-privacy.mjs
ORIGIN=http://localhost:3192 node --test tests/phase-two.mjs
COMPOSE_PROJECT_NAME=gofind-phase2-test docker compose down
```

Lệnh kiểm tra HTTP dùng Node.js 24 trên máy phát triển. Khi chạy thử bằng Docker, ứng dụng và giao diện chỉ cần các container.

## Bộ nhớ và làm rõ (DEV-08–10)

- Tìm một lượt đầy đủ, sau đó gửi “Căn thứ 2 đi” để chọn theo thứ tự thẻ tìm kiếm.
- Bấm **Phiên mới** và hỏi “Có căn nào mới không?” để dùng lại Brief và mốc tìm kiếm của người hiện tại.
- Thử tìm với ngân sách 15 triệu sau khi đã xác nhận 12 triệu. Chọn giữ hoặc đổi trong chat, hoặc mở **Search Brief** để sửa trực tiếp.
- Chat có thể tra lịch trống và soạn nháp. Các hành động đặt lịch và gửi tin thuộc phase cam kết.

Xem [kịch bản kiểm thử từng task Phase 3](documentation/phase-three-tests.md) để có dữ liệu, thao tác và kết quả mong đợi.

## Kế hoạch và model (Phase 4)

Trên header, chọn **Kế hoạch và model**. Cài đặt URL gốc tương thích Chat Completions, model, khóa và mã nhiệm vụ. Ví dụ với model chạy trên máy host, URL có thể là `http://host.docker.internal:11434/v1` nếu provider lắng nghe trên địa chỉ Docker truy cập được. Bấm Lưu cấu hình rồi Kiểm tra kết nối. Nút Xóa khóa trở về mock. Sau mỗi lượt chat, bấm **Xem kế hoạch** để xem bước, ngân sách, trạng thái và nhật ký. Có thể xuất JSON từng lần đánh giá.

[Kịch bản test 21 task Phase 4](documentation/phase-four-tests.md) có lệnh chạy provider thử cục bộ và từng kết quả mong đợi. Kiểm thử với nhà cung cấp thật cần cấu hình do giám khảo nhập.

## Đặt lịch và gửi tin (Phase 5)

Gửi một câu tìm có yêu cầu đặt lịch và soạn nháp, chọn giờ từ các lựa chọn còn trống. Chat hiển thị thẻ đặt lịch và thẻ gửi tin. Kiểm tra căn, người nhận, thời gian/nội dung. Dùng **Sửa thẻ** để đổi tham số, **Lưu thay đổi** rồi xác nhận riêng từng hành động. Có thể hủy trước khi xác nhận. Kết quả lưu bền trong PostgreSQL, lịch đã đặt được loại khỏi lựa chọn giờ còn trống. Việc gửi tin tạo bản ghi mô phỏng nội bộ.

[Kịch bản test 11 task Phase 5](documentation/phase-five-tests.md) gồm các bước test UI, token hết hạn, chỉnh thẻ, replay và hai người tranh giờ.
