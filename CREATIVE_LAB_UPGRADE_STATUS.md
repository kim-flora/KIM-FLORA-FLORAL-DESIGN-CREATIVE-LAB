# KF-LAB-20261205-01 — Trạng thái nâng cấp Creative Lab

Commit gốc: 915e33d (main, 08/12/2026). Đặc tả: AI-workspace/TASK-CREATIVE-LAB-UPGRADE-20261205.md.
Quy ước: DONE = đã chạy và kiểm thử; PARTIAL = làm một phần; CHƯA RÀ = chưa đối chiếu với đặc tả; BLOCKED = thiếu dữ liệu/quyền.

## GĐ0 — hiện trạng (rà sơ bộ theo mã nguồn, chưa mở từng màn hình trên thiết bị thật)
| Mục | Hiện có (index.txt / public/*) | Trạng thái |
|---|---|---|
| 01 Phối màu | Floral Color Studio, tách màu, vai trò/phân cấp màu (studio-color-*.js) | CHƯA RÀ chi tiết mask vùng, A/B/C |
| 02 Bố cục | Phân tích bố cục: chọn ảnh, bút vẽ tự do, nhận xét; studio-composition-measure.js | CHƯA RÀ |
| 03 Moodboard | Moodboard tự do, api/moodboard.js | CHƯA RÀ nhiều trang/phiên bản/PDF |
| 04 Chỉnh ảnh | floral-editor/adjust/effects/selection (HSL, curve, mask) | CHƯA RÀ batch, export |
| 05 Định mức & Giá | Công thức, kho, giá thành, biên LN, ảnh thành phẩm | PARTIAL — xem dưới |
| 06 Kho | Kho nguyên liệu (SKU, tồn, giá) | CHƯA RÀ lô/FEFO/nhật ký |
| 07 Dự án | Dự án & Lưu trữ, studio-project-archive.js | CHƯA RÀ |
| 08 Lưu/đồng bộ | content-backups (api), Store theo revision ở Video Studio | CHƯA RÀ |
| 09 Điều hướng | 7 tab ngang + Chỉnh sửa video | CHƯA LÀM |

## 05 Định mức & Giá thành — đã làm (08/12)
- Giá tính đúng công thức đặc tả: giá sau giảm P = C/(1−f−m), giá niêm yết = P/(1−d); chỉ khi f+m < 1, ngược lại báo "cấu hình vô lý" và không hiện giá.
- Trường mới (mặc định 0, công thức cũ đã lưu mở ra cho kết quả y như trước): Phí kênh bán (% doanh thu), Giảm giá cho khách (% giá niêm yết), Nhân công theo thời gian (phút/SP × ₫/giờ, thay cho % khi có nhập).
- Hiển thị thêm: giá hòa vốn sau phí, giá khách trả sau giảm, giá chưa làm tròn (2 số lẻ) và làm tròn lên 1.000 ₫, markup tương đương (phân biệt với margin), mức giảm thêm tối đa trước khi lỗ.
- Kiểm thử (Chrome, đăng nhập giả lập): C = 1.610.830, f = 10%, m = 30%, d = 10% → sau giảm 2.684.716,67; niêm yết 2.983.018,52; hòa vốn 1.789.811 (khớp công thức; với C = 550.000 cùng công thức cho 916.666,67 và 1.018.518,52 như nghiệm thu). f+m ≥ 100% → cảnh báo, giá "—". Mặc định f = d = 0 → giá bằng bản cũ (2.928.782 = C/0,55). Tải lại trang giữ trường mới.
- Chưa làm trong 05: cấu hình phí theo từng kênh (Shopee/Facebook/web) có ngày hiệu lực, công đoạn nhân công nhiều người, phí cố định/đơn theo kênh, so sánh lợi nhuận các kênh, lợi nhuận thực tế (cần dữ liệu doanh thu/QLTC), phiên bản công thức theo giá lô.
