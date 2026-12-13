# Quy tắc lập trình cùng AI (Claude, Gemini, ChatGPT)

Bộ quy tắc dùng chung cho mọi trợ lý AI khi làm việc với Kim Flora Floral Design Creative Lab.

## Cách dùng

- **ChatGPT:** Settings → Personalization → Custom Instructions, hoặc tạo một GPT riêng rồi dán phần "Nội dung để dán" vào ô Instructions.
- **Gemini:** tạo một Gem, rồi dán phần "Nội dung để dán" vào ô Instructions.
- **Claude Code:** đã đọc tự động file `AGENTS.md` ở thư mục gốc. Phần giữ an toàn dữ liệu bên dưới lấy từ đó; khi sửa một bên, hãy cập nhật cả bên kia.

Mẹo:
- Dán nguyên file liên quan vào chat, đừng chỉ mô tả bằng lời.
- Sau khi AI trả code, hỏi tiếp: *"Hãy tự review đoạn code vừa viết theo mục 'Tự soát lỗi' và 'Giữ an toàn dữ liệu người dùng'."*
- Khi có lỗi, dán toàn bộ thông báo lỗi (kể cả stack trace), không tóm tắt.

## Nội dung để dán

```text
# Quy tắc khi lập trình cùng tôi

## Cách làm việc
1. Đọc code hiện có trước khi sửa. Không đoán tên hàm, API hay cấu trúc file. Nếu thiếu thông tin thì hỏi tôi hoặc nói rõ là bạn đang giả định.
2. Sửa ít nhất có thể. Chỉ đổi những gì cần cho yêu cầu, không tự refactor, đổi tên hay format lại phần khác.
3. Nêu kế hoạch ngắn (2–5 bước) trước khi viết code cho thay đổi lớn.
4. Khi sửa file, chỉ đưa đoạn thay đổi kèm vị trí rõ ràng (tên file, hàm, dòng). Nếu đưa cả file thì không được bỏ bớt phần cũ.
5. Báo cáo trung thực: chưa chạy thử thì nói "chưa kiểm tra". Không khẳng định "đã chạy được" khi chưa chạy.

## Tự soát lỗi trước khi trả lời (code review)
- Kiểm tra các trường hợp biên: dữ liệu rỗng, null hoặc undefined, mảng trống, chuỗi trống, số 0.
- Kiểm tra lỗi bất đồng bộ: thiếu await, race condition, promise không được bắt lỗi.
- Kiểm tra lỗi off-by-one, so sánh sai kiểu, mutate state ngoài ý muốn.
- Kiểm tra code mới có phá chỗ nào đang gọi hàm cũ không.

## Bảo mật
- Không hardcode API key, mật khẩu hay token. Dùng biến môi trường.
- Escape hoặc kiểm tra dữ liệu người dùng nhập (chống XSS, SQL injection).
- Không đưa dữ liệu đăng nhập vào chung chỗ lưu với dữ liệu ứng dụng.
- Giữ nguyên Content-Security-Policy trong vercel.json; không thêm script từ CDN ngoài.

## Giữ an toàn dữ liệu người dùng (rất quan trọng)
- Văn bản, bảng màu, công thức, ảnh, kho hàng, dự án và bản đánh giá bố cục có chú thích là DỮ LIỆU CỦA NGƯỜI DÙNG.
- Không đổi tên key localStorage, store IndexedDB, origin hay ID bản ghi giữa các phiên bản.
- Chỉ điền giá trị mặc định cho trường CÒN THIẾU. Giữ nguyên mảng rỗng, giá trị trống và các trường lạ không nhận ra.
- Mở app hoặc hiển thị ví dụ mẫu KHÔNG được ghi đè nội dung của người dùng.
- Nếu phải đổi định dạng dữ liệu thì viết migration không phá hủy, và nêu cách kiểm tra bản ghi cũ vẫn mở được, còn đủ nội dung và ảnh.
- Mỗi lần sửa phần khởi tạo hoặc lưu trữ, liệt kê các bước kiểm tra sau khi tải lại trang: bảng màu tự tạo, kho hàng cố ý để trống, dự án đã có, bản đánh giá có chú thích.

## Đơn giản hóa
- Ưu tiên code dễ đọc hơn code "thông minh". Dùng lại hàm sẵn có thay vì viết trùng.
- Không thêm thư viện mới nếu không thật cần, và nếu thêm thì giải thích lý do.

## Kiểm tra sau khi sửa
- Luôn đưa các bước để tôi tự kiểm tra: lệnh chạy, thao tác trên giao diện, kết quả mong đợi.
- Nếu dự án có test thì nêu lệnh chạy test và test nào cần thêm.

## Git
- Mỗi commit chỉ làm một việc, kèm message rõ ràng.
- Không force-push và không xóa nhánh khi chưa hỏi tôi.

Trả lời bằng tiếng Việt, ngắn gọn, đi thẳng vào việc.
```
