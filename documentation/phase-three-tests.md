# Kịch bản kiểm thử Phase 3

## Chuẩn bị

Dùng project Docker riêng để có thể thay bộ tin mà vẫn giữ dữ liệu đang dùng ở cổng 3100.

```sh
GOFIND_PORT=3196 docker compose -p gofind-phase3-check up -d --build --wait
```

Mở **http://localhost:3196**. Vào **Data → Import**, chọn `tests/fixtures/phase-three.json`, bấm **Thay thế dữ liệu** rồi xác nhận. File có hai căn 2 phòng ngủ ở Bình Thạnh, P3-A giá 10 triệu và P3-B giá 11 triệu. Cả hai cho nuôi mèo.

Vào **Cấu hình thời gian**, đặt ngày **18/12/2026 lúc 09:00** (giờ Việt Nam). Ở đầu mỗi ca độc lập, dùng cửa sổ ẩn danh mới với vai **Người dùng · Renter**, hoặc xóa từng tiêu chí trong **Search Brief**. Nếu thay đổi giờ ở ca trước, đặt lại mốc mặc định. Mở **Search Brief** trên header.

**Câu tìm chuẩn** dùng trong bảng là “Tìm căn ở Bình Thạnh, tối đa 12 triệu, 2PN, nuôi mèo”.

## DEV-08 · Search Brief

| Task | Mục đích trong đề | Cách test | Kết quả mong đợi |
|---|---|---|---|
| DEV-08.01 | Nhớ nhu cầu theo người dùng | Gửi câu tìm chuẩn rồi mở **Search Brief**. Tải lại trang. Chuyển sang **Khách**, sau đó quay về **Người dùng**. Có thể chạy `docker compose -p gofind-phase3-check restart backend` rồi đặt lại đồng hồ. | Người dùng có đủ 4 tiêu chí, nguồn **Trò chuyện** và thời điểm xác nhận. Khách có Brief riêng. Cùng cookie và vai Người dùng vẫn đọc được dữ liệu sau khi restart. |
| DEV-08.02 | Phân biệt thông tin suy luận và đã chốt | Với Brief trống, gửi “Tìm căn ở Bình Thạnh, tầm 12 triệu, 2PN”. Gửi lại “Tầm 12 triệu”, bấm **Xác nhận ngân sách**, rồi đặt đồng hồ sang **17/01/2027 09:00**. | Ngân sách đi qua **Chưa có → Suy luận → Đã xác nhận → Cần xác nhận lại**. Nhắc lại “tầm 12 triệu” giữ trạng thái **Suy luận**. Gửi lại câu tìm chuẩn để xác nhận tiêu chí cũ. |
| DEV-08.03 | Cho người dùng sửa phần AI đã nhớ | Sau câu tìm chuẩn, vào Brief, nhập `13000000`, bấm **Lưu ngân sách** rồi bấm **Xóa thú cưng**. Tải lại trang. | Ngân sách hiển thị 13 triệu với nguồn **Chỉnh trong Search Brief**, thú cưng về **Chưa có**. Khu vực và số phòng ngủ giữ nguyên. |
| DEV-08.04 | Kiểm tra quyền và dữ liệu được truyền | Đối chiếu bảng tầng nhớ trong [kiến trúc](../ARCHITECTURE.md#bộ-nhớ-và-làm-rõ-dev-0810). Chạy test payload bên dưới. | Xác định được nơi lưu, thời hạn, quyền đọc/ghi của từng tầng. Test xác nhận số thô, mô tả tin và lịch sử chat vắng mặt trong payload gửi AI Service. |

## DEV-09 · Phiên và tham chiếu

| Task | Mục đích trong đề | Cách test | Kết quả mong đợi |
|---|---|---|---|
| DEV-09.01 | Hiểu “căn thứ 2” theo thứ tự vừa hiển thị | Gửi câu tìm chuẩn, ghi ID thẻ thứ hai rồi gửi “Căn thứ 2 đi” và “Căn đó”. | Trợ lý trỏ tới P3-B trong cả hai lượt. Nếu vừa thay bộ tin, hỏi lại “Căn đó” trong hội thoại cũ sẽ yêu cầu chỉ rõ căn. |
| DEV-09.02 | Giữ nhu cầu qua phiên và cách ly tham chiếu căn | Sau khi chọn P3-B, bấm **Phiên mới** rồi gửi “Căn đó”. Mở lại Brief và phiên cũ. | Phiên mới có ID khác và hỏi bạn đang nhắc căn nào. Brief vẫn giữ bốn tiêu chí, phiên cũ còn lịch sử và căn đã chọn. |
| DEV-09.03 | Tìm thêm tin phù hợp kể từ lần trước | Sau câu tìm chuẩn, vào **Data → Import** và **Nạp thêm** file `tests/fixtures/phase-three-new.json`. Đặt đồng hồ **21/12/2026 09:00**. Bấm **Phiên mới**, hỏi “Có căn nào mới không?” hai lần. | Lượt đầu chỉ có P3-C và dùng lại Brief. Lượt sau báo chưa có căn mới. Nếu chạy lại ca này, thay dataset về file ban đầu trước khi bắt đầu. |

## DEV-10 · Hỏi làm rõ

| Task | Mục đích trong đề | Cách test | Kết quả mong đợi |
|---|---|---|---|
| DEV-10.01 | Tách thiếu tiêu chí và thiếu tham chiếu | Ở các phiên trống, lần lượt gửi “Tìm nhà”, “Đặt lịch”, “Căn đó”. | Hỏi khu vực cho câu đầu, hỏi căn muốn đặt lịch cho câu hai, hỏi căn đang được nhắc cho câu ba. |
| DEV-10.02 | Tách giá trị mơ hồ và ý định mơ hồ | Gửi “Hơn chục triệu”. Sau đó dùng câu tìm chuẩn, chọn căn thứ 2, gửi “Liên hệ giúp” và chọn **Soạn tin nháp**. | Câu đầu hỏi trần cụ thể và chưa lưu mức tiền. “Liên hệ giúp” cho hai lựa chọn **Soạn tin nháp** và **Chuẩn bị lịch xem**. Chọn soạn nháp sẽ hiển thị nội dung cho P3-B. |
| DEV-10.03 | Giữ giá trị đã chốt khi gặp mâu thuẫn | Sau câu tìm chuẩn, gửi “Tìm căn tối đa 15 triệu”. Xem Brief trước khi bấm nút. Thử **Giữ tối đa 12 triệu**, hỏi lại và chọn **Đổi sang tối đa 15 triệu**. | Câu hỏi nêu cả 12 và 15 triệu. Brief và kết quả tiếp tục dùng 12 triệu tới khi bạn chọn đổi. Khi đổi, Brief ghi 15 triệu với nguồn **Trả lời làm rõ**. |
| DEV-10.04 | Hỏi một câu và đưa đáp án từ dữ liệu thực | Gửi “Tìm nhà”. Bấm **Bình Thạnh**, **11 triệu**, **2 phòng ngủ**. Gửi “Xem căn thứ 2 vào thứ 7 này”. Bấm **09:00**. | Mỗi lượt có một câu. Hai mức ngân sách lấy từ file thử. Khi đã có ngày và căn, chỉ hỏi giờ với **09:00** và **14:00** của 19/12. Kết quả xác nhận giờ còn trống và báo trạng thái chưa đặt lịch. |
| DEV-10.05 | Công khai giả định và cho sửa | Gửi “Tìm căn ở Bình Thạnh, tầm 12 triệu, 2PN”. Bấm **Chỉnh tiêu chí đã nhớ**, lưu 10 triệu rồi quay lại chat. Gửi “Tìm nhà”, sau đó “Đặt lịch xem căn đó”. | Chat nói rõ đang tạm dùng 12 triệu. Sau khi sửa, lần tìm mới chỉ còn P3-A. Khi thiếu ngày xem, trợ lý hỏi ngày và dừng ở bước chuẩn bị. |
| DEV-10.06 | Đối chiếu quy tắc của hệ thống | Đọc phần Bộ nhớ và làm rõ trong [kiến trúc](../ARCHITECTURE.md#bộ-nhớ-và-làm-rõ-dev-0810). Đối chiếu với câu “Căn thứ 2 đi”, “Hơn chục triệu” và “Tìm căn tối đa 15 triệu” khi có Brief 12 triệu. | Tài liệu giải thích 5 loại câu hỏi, mức ưu tiên, ma trận rủi ro × độ chắc, nguồn nút trả lời và module chuẩn hóa tiền, ngày. |
| DEV-10.07 | Nghiệm thu cả luồng qua nhiều phiên | Thay dataset về hai căn ban đầu. Với Brief trống, gửi câu tìm chuẩn, chọn căn thứ 2, xem Brief. Nạp P3-C, đặt đồng hồ 21/12/2026, bấm **Phiên mới**, hỏi tin mới rồi gửi “Tìm căn tối đa 15 triệu”. | Căn thứ hai là P3-B, tin mới là P3-C. Trợ lý hỏi giữ 12 hay đổi 15 triệu. Đối chiếu Brief trước và sau để xác nhận các tiêu chí vẫn giữ nguyên đến khi trả lời. |

## Chạy tự động

Từ thư mục gốc, dùng Node.js 24 và project ở cổng 3196. Tham số `PHASE3_COMPOSE_PROJECT` bật bước khởi động lại Backend trong bài test lưu bền.

```sh
ORIGIN=http://127.0.0.1:3196 PHASE3_COMPOSE_PROJECT=gofind-phase3-check node --test tests/phase-three.mjs
docker compose -p gofind-phase3-check exec -T backend node --input-type=module < tests/assistant-privacy.mjs
```

Bộ test Phase 3 tự thay dataset trên instance được chỉ định. Hai mục DEV-08.04 và DEV-10.06 được đối chiếu theo tài liệu kiến trúc.
