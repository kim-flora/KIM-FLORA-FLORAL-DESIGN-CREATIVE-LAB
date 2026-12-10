# VIDEO_STUDIO_STATUS — KF-LAB-20261207-VIDEO

- Đặc tả: `AI-workspace/TASK-CREATIVE-LAB-VIDEO-STUDIO-20261207.md`
- Commit gốc: `6d9cbb8` (main, 07/12/2026) · Nhánh: `feat/video-studio-20261207`
- Phạm vi người dùng chốt ngày 07/12/2026: **bản lõi dùng được ngay**, đặt trong tab mới của Creative Lab, ưu tiên **Chrome/Edge trên máy tính**. Tính năng AI (avatar, lồng tiếng, phụ đề tự động, dịch) **làm sau**, khi đã chọn nhà cung cấp và ngân sách.
- Chưa merge, chưa deploy, không đổi cơ sở dữ liệu máy chủ, không dùng API trả phí.

## Kiến trúc

| Tệp | Vai trò |
| --- | --- |
| `public/video-studio-loader.js` | Chỉ tải editor khi mở tab “Chỉnh sửa video”; tạm dừng phát khi sang tab khác; chờ lưu xong trước khi đăng xuất. |
| `public/video-studio/color.js` | Engine màu WebGL2. Công thức là bản chuyển sang GPU của `public/floral-adjust.js` (Photo Studio). Có thêm gamma, curves RGB/R/G/B và 11 preset. |
| `public/video-studio/engine.js` | Mô hình timeline, hàm `compose()` dùng chung cho xem trước và xuất, trình phát xem trước. |
| `public/video-studio/mp4-demux.js` | Đọc track video MP4/MOV (H.264, HEVC nếu máy giải mã được) để giải mã **từng khung** bằng WebCodecs. |
| `public/video-studio/mp4-mux.js` | Ghi MP4 (H.264 + AAC hoặc Opus), moov đặt đầu tệp. |
| `public/video-studio/export.js` | Xuất video, trộn âm thanh offline, lưu khung PNG. |
| `public/video-studio/store.js` | IndexedDB riêng `kim-flora-video-studio` (projects, media, presets). Không chạm vào kho dữ liệu cũ của Lab. |
| `public/video-studio/app.js`, `video-studio.css` | Giao diện. |
| `build-studio.mjs` | Thêm nút tab, panel rỗng, script loader, và đường dẫn `#video-studio` / `#chinh-sua-video`. |
| `vercel.json` | CSP thêm `media-src 'self' blob:` để phát video/nhạc từ tệp trên máy. Các chỉ thị khác giữ nguyên. |

Engine xuất: **WebCodecs** + demux/mux tự viết, vì npm bị chặn trong môi trường làm việc nên không dùng thư viện ngoài. Với MP4/MOV, đường xuất giải mã từng khung. Định dạng khác (WebM…) dùng seek từng khung (chính xác nhưng chậm hơn). Không dùng MediaRecorder và không đổi đuôi WebM thành MP4.

## Trạng thái tính năng

DONE = đã chạy và đã kiểm thử, theo mục Kiểm thử bên dưới.

| Hạng mục | Trạng thái | Ghi chú |
| --- | --- | --- |
| Nhập video/ảnh/nhạc (chọn tệp, kéo thả); đọc thời lượng, độ phân giải, FPS, hình thu nhỏ | DONE | Tệp lưu dạng Blob trong IndexedDB, không dùng base64. |
| Báo tệp không giải mã được; liên kết lại tệp mất | DONE (báo lỗi) / CHƯA KIỂM (liên kết lại) | Đã viết luồng liên kết lại nhưng chưa có kịch bản thử “mất tệp”. |
| Timeline: tách tại playhead, cắt mép, kéo đổi thứ tự, xóa, nhân bản, thu phóng, kéo playhead | DONE | Một track video (ripple), một track chữ, một track nhạc. |
| Tốc độ 0,25–4×, khung đóng băng | DONE | Đổi tốc độ làm đổi cao độ tiếng gốc (giống nhau khi xem trước và khi xuất). |
| Tỷ lệ 9:16 / 4:5 / 1:1 / 16:9; lấp đầy hoặc hiện trọn; phóng to, dịch, xoay, lật; nền đen/trắng/kem/mờ | DONE | Video quay dọc có metadata xoay (kiểu iPhone) hiển thị giống nhau khi xem trước và khi xuất. |
| Cắt khung tự do (crop trái/phải/trên/dưới) | DONE | Đã kiểm qua giao diện và xuất video. |
| Hiện dần / tắt dần (từ/về đen) | DONE | |
| Chuyển cảnh chồng lấn giữa 2 clip: hòa tan, chớp trắng, qua đen, trượt trái/lên, đẩy, quét ngang/dọc, phóng vào, thu nhỏ, nhòe mờ, mở vòng tròn, xoáy nhẹ; 0,2–2 s; áp cho mọi điểm nối | DONE (trượt trái đã kiểm khi xuất) / CHƯA KIỂM từng kiểu khi xuất | Âm thanh hai clip tự hòa vào nhau trong đoạn chuyển. Bấm nút tròn giữa hai clip trên timeline để chọn. |
| Keyframe phóng to / dịch / xoay góc tự do, 6 kiểu chuyển động có sẵn (zoom vào/ra, lướt ngang/dọc, zoom chi tiết, xoay nhẹ), nhảy giữa keyframe | DONE | Chuyển động mượt (ease in/out). Tách clip giữ chuyển động liên tục. |
| Màu: phơi sáng, tương phản, vùng sáng/tối, điểm trắng/đen, gamma, nhiệt độ, tint, vibrance, bão hòa, clarity, sharpen | DONE | Lệch so với Photo Studio tối đa 1/255; clarity tối đa 2/255. |
| HSL 8 dải, Curves RGB/R/G/B | DONE | |
| 11 preset (Douyin Natural White, Douyin Soft Dark, True Color, Korean Soft, Clean Product, Fine Art, Soft Pastel, Cinematic Neutral, Dark Background, Christmas, Nail Close-up), cường độ 0–100%, preset riêng, xuất/nhập .json | DONE (preset có sẵn, cường độ) / CHƯA KIỂM (lưu, xuất, nhập preset riêng) | Preset chỉ là điểm xuất phát, chưa được Kim Flora duyệt trên hàng thật. |
| Gợi ý tự động (dùng chung `autoTone` của Photo Studio), cân trắng bằng chấm điểm | DONE | Chỉ là đề xuất, có thể hoàn tác. |
| So sánh: giữ để xem gốc, chia đôi trước/sau | DONE | |
| Sao chép/dán màu, áp cho mọi clip | CHƯA KIỂM | |
| Mask vùng (da tay, hoa, nền), tracking | CHƯA LÀM | Ngoài phạm vi bản lõi đã chốt. |
| Waveform, histogram | CHƯA LÀM | |
| Chữ tiếng Việt: phông, cỡ, màu, nền, viền, bóng, căn, vị trí, kéo trên khung, hiệu ứng hiện dần/trượt lên, tự xuống dòng | DONE | |
| 12 mẫu chữ động bấm-là-thêm (Tiêu đề sang, Nảy từng từ, Chữ chạy ngang, Gõ chữ, Karaoke, Ánh kim, Neon, Sóng chữ, Giá/ưu đãi, Trượt vào, Hiện từ mờ, Phụ đề gọn); đổi hiệu ứng/mẫu cho chữ đã có; màu nhấn, dải nền, giãn chữ | DONE | Thêm mẫu thì tự phát thử và đặt con trỏ vào ô nội dung. Đã kiểm qua giao diện và xuất video (đợt chữ 07/12). |
| Tab **Mẫu dựng** (theo 4 video mẫu người dùng gửi 07/12): (1) Hoa Pastel Douyin – preset đo từ clip hoa + cắt gọn ≤3 s; (2) Chuyển cảnh tốc độ mượt – biến tốc thật (×3,5 ở điểm nối) + phóng/nhòe/chớp sáng; (3) Chữ điện ảnh – tiêu đề 2 tầng, chữ bay ánh sáng, trượt nhòe; (4) Vòng icon xoay | DONE | Đã kiểm qua giao diện và xuất video. |
| Lớp chồng: vòng icon xoay (icon tự chọn/thay, nửa trên/cả vòng, nhịp xoay bằng phím B lúc phát hoặc chia đều, nảy + nhòe chuyển động) và ảnh/logo/sticker (vị trí, cỡ, xoay, độ đậm, 4 hiệu ứng) | DONE (vòng icon) / CHƯA KIỂM (sticker khi xuất) | Chưa có: tay che lên icon (cần tách nền). |
| Mẫu 5 – Mở đầu & kết thúc: chữ lồng video (video hiện trong nét chữ, chữ khép lại, màn tách đôi) + khung tròn kết thúc viền trắng + chữ kêu gọi theo dõi | DONE | Đã kiểm qua giao diện và xuất video. |
| (07/12: đã bỏ thẻ mẫu; các công cụ nằm ở tab Sticker và Chữ) Doodle vlog: bút vẽ tay trên khung xem trước (nét hiện dần đúng thứ tự/hướng vẽ, rung nét, phát sáng), chữ viết tay hiện theo nét bằng font viết tay (Dancing Script / Patrick Hand), 8 sticker vẽ tay tự làm (không dùng hình bên thứ ba), sticker có đường di chuyển, rải sticker hoa | DONE | Font viết tay tải từ Google Fonts (CSP hiện có đã cho phép); chưa kiểm hiển thị font thật vì môi trường thử chặn Google Fonts. |
| Phụ đề SRT/VTT, che chữ gốc | CHƯA LÀM | |
| Tiếng gốc bật/tắt, âm lượng clip; nhạc nền: vị trí, đoạn dùng, âm lượng, to/nhỏ dần | DONE | Chưa có ducking, giảm ồn. |
| Xuất MP4 H.264 720p/1080p, 24/25/30/60 fps, 3 mức chất lượng, có tiến độ và nút hủy, kiểm phát được trước khi cho tải | DONE (1080p30, 720p30) / CHƯA KIỂM (60 fps, 24/25 fps) | Âm thanh AAC nếu trình duyệt mã hóa được, nếu không thì Opus (có thông báo). |
| Lưu khung hiện tại thành PNG đúng độ phân giải xuất | CHƯA KIỂM | Chỉ tải xuống, chưa gửi sang Photo Studio hay Moodboard. |
| Tự lưu nháp, trạng thái lưu, hoàn tác/làm lại (100 bước), nhiều dự án, nhân bản/xóa dự án | DONE | Tải lại trang giữ nguyên clip, chữ và màu. |
| Hai tab cùng sửa một dự án | DONE (cơ chế) / CHƯA KIỂM (2 tab thật) | Kiểm số phiên bản trước khi ghi. Nếu tab khác đã lưu, bản này được lưu thành bản sao, không ghi đè. |
| Chế độ Nhanh / Nâng cao, phím tắt (Space, S, Del, Ctrl+Z/Y, ←/→) | DONE | |
| Đồng bộ đám mây, liên kết project_id với Dự án của Lab | CHƯA LÀM | Dữ liệu hiện chỉ nằm trong trình duyệt của máy đang dùng. |
| Hàng loạt, reverse, speed ramp, ASR/TTS/dịch, avatar AI | CHƯA LÀM | Thuộc GĐ2–GĐ3; AI cần duyệt nhà cung cấp và chi phí. |

## Bố cục (07/12, theo yêu cầu “sắp xếp như CapCut”)

- Editor vừa một màn hình (không cuộn trang trên máy tính): đầu trang · thư viện trái · khung xem giữa · thuộc tính phải · timeline đáy (kéo đổi chiều cao, nhớ lựa chọn).
- Thư viện trái có thanh dọc: Media (lưới ô hình, kéo thả xuống timeline) · Âm thanh · Chữ · Sticker · Chuyển cảnh · Bộ lọc · Mẫu.
- Bảng phải đổi theo mục đang chọn: clip (tab Cơ bản / Màu, chia nhóm Cắt & tốc độ · Khung hình · Chuyển động · Crop · Vào/ra), chữ, lớp, nhạc; không chọn gì thì là thiết lập dự án.
- Timeline: thanh công cụ (hoàn tác, tách, xóa, nhân bản, đóng băng, thu phóng), làn trống có gợi ý bấm để thêm.
- Xuất video mở trong hộp thoại (Esc để đóng).
- Đã kiểm qua giao diện ở 1600×900: chuyển thư viện, chọn clip/chữ, bộ lọc, chuyển cảnh, kéo thả media vào đầu timeline, kéo đổi cao timeline, xuất trong hộp thoại; không có lỗi JavaScript. Chưa kiểm trên màn hình nhỏ hơn 1300 px và trên điện thoại.

## Preset “Điện ảnh (Cinematic Film)” (07/12)

- Dựng theo clip mẫu CapCut (亮度 5, 对比度 5, 清晰度 15, 阴影 −5, 色温 −5, 暗角 10, lọc 青橙 80, lọc 敦刻尔克 60, 电影感画幅 30). Thông số được khớp trên cặp khung trước/sau cùng thời điểm trong clip mẫu; sai số trung bình 7,4/255 mỗi kênh (render bằng chính shader của Studio).
- Thêm 2 thanh mới ở nhóm “Hiệu ứng khung”: Tối góc (vignette) và Viền điện ảnh (khung đen trên/dưới, 30 = mỗi viền 9 % chiều cao). Vẽ sau màu, trước sticker và chữ; có trong cả xem trước lẫn xuất.
- Giới hạn: thanh Cường độ bộ lọc giảm các thanh trượt, tối góc và viền, nhưng không giảm phần đường cong tách tông (R/B) — chỉnh trong Đường cong nếu muốn nhẹ hơn.

## Điều chỉnh, lớp phủ, giảm ồn, hoàn tác (07/12)

- **Điều chỉnh** (thanh trái): tab Ánh sáng · Màu sắc · HSL · Đường cong · Hiệu ứng, hiện đủ mọi thanh (không phụ thuộc chế độ Nhanh). Áp cho clip đang chọn / clip tại đầu phát, hoặc cho lớp điều chỉnh.
- **Lớp điều chỉnh**: dải trên làn Lớp; ánh sáng/màu/hiệu ứng áp cho mọi thứ nằm dưới trong đoạn đó (vẽ lại khung bằng cùng shader màu). Mặc định phủ clip tại đầu phát; nút “Áp cho cả video”.
- **Lớp phủ (PiP)**: chồng video hoặc ảnh lên video chính — kích thước, vị trí (kéo trên khung xem), xoay, độ đậm, bo góc, viền, hiệu ứng xuất hiện, giây bắt đầu trong tệp, âm lượng/tắt tiếng, giảm ồn. Thứ tự lớp: Lên trên / Xuống dưới / Trên cùng; các lớp trùng thời gian xếp thành nhiều hàng trên làn Lớp.
- **Giảm tiếng ồn** cho tiếng clip, nhạc/giọng đọc và lớp phủ: lọc phổ (spectral gating) chạy nền trong Web Worker, không gửi tệp đi đâu. Nghe được ngay khi phát (Web Audio) và giống khi xuất. Đo trên tín hiệu thử (tiếng ngắt quãng + ồn trắng): ồn trong khoảng lặng giảm ~11 dB ở 60 %, ~24 dB ở 100 %; mức tiếng chính giữ nguyên (±0,6 dB). Hợp với ồn đều (quạt, máy lạnh, xì); không tách được tiếng người khác hay nhạc nền lẫn vào.
- **Hoàn tác / Làm lại** có nhãn chữ ở đầu trang và trên thanh timeline.
- Đã kiểm (Playwright + ffprobe): hoàn tác/làm lại, 5 tab Điều chỉnh không trùng bộ vẽ đường cong, lớp điều chỉnh làm tối khung (trung bình 126 → 67 khi Phơi sáng −60), thêm lớp phủ từ ô Media, đổi thứ tự lớp, giảm ồn chạy xong và xuất MP4 có lớp phủ + lớp điều chỉnh + tiếng lớp phủ.

## Chữ sau chủ thể + Tách chủ thể (07/12)

- **Tách chủ thể** (clip → mục “Tách chủ thể”): “Tự nhận chủ thể” hoặc “Khoanh chủ thể” (vẽ vòng trên khung xem). Mỗi giây 10 khung, khung giữa nội suy. Nền trơn → mô hình màu viền (nhanh, viền sát); nền rối → AI MagicTouch trên máy (cùng bộ với Chỉnh sửa ảnh), bám theo khung trước. Dữ liệu tách lưu trong IndexedDB (kho mới `masks`, DB lên version 2, các kho cũ giữ nguyên), gắn với tệp media; xóa khi tệp không còn dùng.
- **Chữ sau chủ thể**: ô “Đặt chữ phía sau chủ thể” cho mọi chữ; mẫu mới **“Màn chữ sau chủ thể”** (các hàng chữ rơi xuống lần lượt, xen 2 màu, viền trắng, trôi ngang) tự tách chủ thể clip bên dưới khi thêm.
- Kiểm tra viền: “Tô xanh vùng đã tách”.
- Đã kiểm (Playwright + ffmpeg) trên clip nền trơn có chủ thể di chuyển: tách 40 khung trong ~6 giây, chữ nằm sau chủ thể ở xem trước và video xuất, đúng cả khi clip bị crop + phóng 130 %.
- **Chưa kiểm được**: đường AI cho nền rối (mô hình chỉ có trên bản dựng Vercel, môi trường thử không tải được); trong lúc chuyển cảnh giữa 2 clip, chữ tạm nằm trên.
- Bỏ dòng “Theo video …” trên các thẻ Mẫu; xem trước dừng ở khung cuối thay vì màn đen.

## Xem trước mượt hơn + cắt clip dễ hơn (07/12)

- **Xem trước**: khi chỉ có một clip video trên màn hình, đầu phát chạy theo đồng hồ của chính video (không lệch, không phải seek sửa lệch). Lúc chuyển cảnh, speed-ramp, ảnh tĩnh: lệch nhỏ được bù bằng cách tăng/giảm tốc độ phát một chút; chỉ seek khi lệch > 0,5 s. Clip kế tiếp được nạp sẵn đúng khung đầu khoảng 1,2 s trước điểm nối. Kéo đầu phát: chỉ giữ lệnh seek mới nhất, không xếp hàng các khung cũ.
- Đo (Chrome headless, không GPU, 3 clip): ở điểm nối b→a bản cũ đứng hình **1,3 s**, bản mới tối đa **0,1 s**; phát 4 s không có lần seek sửa lệch nào và đầu phát không giật lùi.
- **Timeline**: hút dính (🧲, phím N) vào đầu phát, điểm nối, mép chữ/lớp/nhạc, có vạch vàng báo; kéo mép clip thì khung xem hiện đúng khung ở mép đang cắt, thả ra đầu phát quay lại chỗ cũ; nhãn nổi hiện độ dài / thời điểm khi kéo; nút **Cắt trái / Cắt phải** (Q / W) cắt bỏ phần trước/sau đầu phát của clip, chữ, lớp hoặc nhạc; ↑/↓ nhảy điểm nối; +/− và Ctrl+cuộn thu phóng giữ nguyên vị trí dưới chuột/đầu phát; cuộn thường để trượt ngang; nhấp đúp clip để về đầu clip; Esc bỏ chọn.
- **Sửa lỗi**: nút tròn chuyển cảnh nằm đè đúng lên điểm nối nên che cả hai tay cắt mép — kéo mép ở điểm nối bị bấm nhầm vào nút. Nút đã chuyển lên mép trên của làn. Tay cắt rộng hơn (12 px), hiện rõ khi rê chuột và khi clip được chọn.
- Đã kiểm (Playwright): cắt mép phải bằng chuột (xem khung theo mép, nhãn độ dài), hút dính chữ vào điểm nối chính xác, Q/W, hoàn tác, ↑/↓, thu phóng; không có lỗi JavaScript. Lựa chọn bật/tắt hút dính lưu ở `localStorage` khóa `kim-flora-video-snap`; không đổi cấu trúc dự án hay IndexedDB.
- Chưa kiểm: máy có GPU thật, tệp iPhone/Android thật.

## Kiểm thử thực tế

Môi trường: Google Chrome for Testing 158 trên Linux, chạy headless. WebGL dùng SwiftShader (phần mềm, **không có GPU**). Tệp mẫu do ffmpeg tạo (bảng màu thử, ảnh hoa có sẵn trong repo, âm sine), không dùng dữ liệu thật.

- **Độ khớp màu với Photo Studio** (ảnh `floral-proofs/bouquet.webp`, so cả ảnh): tone/temp/sat, tint+vibrance, HSL và sharpen lệch tối đa 1/255; clarity tối đa 2/255; preset Douyin tối đa 3–4/255 (sau khi loại trừ lỗi Photo Studio nêu ở mục “Lỗi phát hiện” bên dưới).
- **Đúng khung hình:** xuất clip có điểm vào 0,5 s rồi so từng khung với khung gốc giải mã bằng ffmpeg. Lệch 0 khung là khớp nhất (PSNR 33,4 dB; lệch ±1 khung chỉ 26 dB). Kết quả giống hệt chế độ seek, trong khi nhanh hơn khoảng 12 lần.
- **Video có metadata xoay 90°:** đường giải mã và đường seek cho cùng kết quả (PSNR 43 dB).
- **Xuất hỗn hợp** (cắt điểm vào, tốc độ 2×, hiện dần, clip 60 fps không tiếng, ảnh tĩnh, nhạc có to/nhỏ dần, chữ Việt): H.264 High 1080×1920, 30 fps, đúng 300 khung trong 10,00 s, ffmpeg giải mã không lỗi. Âm lượng đo theo từng giây khớp kịch bản.
- **Toàn bộ thao tác qua giao diện** (đúng CSP sản xuất): nhập 4 tệp → tách → cắt mép → kéo đổi thứ tự → hoàn tác/làm lại → preset → chỉnh thanh trượt → chia đôi → thêm chữ và kéo trên khung → phát → tải lại trang (dữ liệu còn nguyên) → xuất 720p. Kết quả: 330 khung, 11,02 s, giải mã không lỗi, không có lỗi JavaScript.
- Đã kiểm thêm: khung đóng băng (xuất 300 khung, giải mã không lỗi), gợi ý tự động, cân trắng, HSL, curves.

**Chưa kiểm**, nên không tuyên bố đạt:
- Windows/macOS với GPU thật; Edge; Safari; điện thoại.
- Tệp thật từ iPhone (HEVC, HDR) và Android.
- Clip dài trên 1 phút; giới hạn bộ nhớ.
- 60 fps khi xuất.
- AAC: Chrome trên Linux không có bộ mã hóa AAC nên bản thử dùng Opus.
- `npm run build` đầy đủ: môi trường làm việc không cài được gói npm và không tải được model MediaPipe. Đã kiểm riêng rằng hai chỗ chèn của build khớp đúng 1 lần trong `index.txt` và cú pháp hợp lệ.

## Giới hạn đã biết

- Xem trước dùng phần tử `<video>`, còn khi xuất thì giải mã từng khung, nên lúc xem trước có thể khựng nhẹ khi chuyển clip. Tệp xuất không bị ảnh hưởng.
- Dữ liệu chỉ nằm trong trình duyệt của máy đang dùng. Xóa dữ liệu trình duyệt sẽ mất dự án video. Tệp gốc trên máy không bị sửa.
- MP4/MOV trên 1,5 GB, hoặc codec mà máy không giải mã được bằng WebCodecs, sẽ chuyển sang chế độ seek (chậm hơn).
- Opus trong MP4 phát tốt trên Chrome, Android và VLC; một số ứng dụng cũ có thể không đọc được tiếng.

## Lỗi phát hiện ngoài phạm vi (chưa sửa)

- `public/floral-adjust.js` dòng có `(1-sat)**1.4`: khi Vibrance > 0, điểm ảnh rất rực (cam/đỏ đậm) có thể cho `sat > 1`, lũy thừa số âm trả về NaN và điểm ảnh bị **ghi thành đen**. Ảnh thử hoa cam bị ảnh hưởng 0,7–1,8% điểm ảnh khi áp preset Douyin. Sửa tối thiểu: `Math.max(0,1-sat)**1.4`. Chưa sửa vì nằm ngoài nhiệm vụ video; cần chủ dự án duyệt. Engine video đã chặn trường hợp này.

## Migration và rollback

- Không có migration. Video Studio dùng IndexedDB mới `kim-flora-video-studio`, không đọc hay ghi kho cũ.
- Rollback: revert PR. Dữ liệu video đã lưu vẫn nằm trong IndexedDB riêng, không ảnh hưởng các tab khác.

## Làm đẹp (mịn da, sáng da, mắt to)

- Tab **Điều chỉnh → Làm đẹp**: 3 thanh `Mịn da`, `Sáng da`, `Mắt to` (0–100) và nút **✦ Đẹp tự nhiên** (40 / 15 / 20) cùng nút tắt.
- **Mịn da** (color.js): chỉ tác động lên vùng màu da (mặt nạ YCbCr, mép mềm), làm mịn bằng bộ lọc song phương (bilateral) nên giữ cạnh mắt, môi, tóc; luôn giữ lại một phần kết cấu da để không bị "da nhựa". Bán kính theo độ phân giải khung hình nên xem trước và xuất cho kết quả giống nhau.
- **Sáng da**: làm sáng kiểu screen chỉ trong vùng da, không đẩy vùng sáng bị cháy.
- **Mắt to**: phóng to cục bộ quanh tròng mắt. Vị trí mắt lấy từ MediaPipe FaceLandmarker (`/selection-ai/face_landmarker.task`, tải lúc build, không bắt buộc). Nếu không tải được mô hình, tab hiện thông báo và chỉ mắt to bị tắt.
- Đã kiểm chứng tự động: độ nhiễu vùng má giảm (std 3,88 → 2,67 ở mức tự nhiên), nền ngoài da không đổi, độ tương phản mép mắt giữ nguyên, phép phóng mắt hoạt động với vị trí mắt cho sẵn, xuất video không lỗi.
- **Chưa kiểm chứng**: nhận diện khuôn mặt thật (môi trường thử không có mạng để tải mô hình); hiệu quả trên da thật, nhiều kiểu ánh sáng và tông da tối/rất sáng (mặt nạ YCbCr có thể bắt nhầm gỗ, tường màu be).

## Bộ lọc màu trong và rõ hơn (07/12)

- Các preset cũ hầu hết kéo vùng sáng xuống nên nền trắng/xám của ảnh hoa chỉ còn ~205/255, nhìn mờ và giống nhau. Đã chỉnh lại 12 preset (trừ "Điện ảnh (Cinematic Film)" dựng theo clip mẫu): mỗi preset có điểm trắng thật (~235–250), điểm đen rõ, và một tính cách riêng (trắng trong, tối sâu, pastel, Hàn sáng mềm, trầm fine art, teal-orange…).
- Ô bộ lọc hiện ảnh thu nhỏ của chính clip đã áp preset (thay cho ô màu chung chung).
- Sửa lỗi: chọn preset có đường cong (Cinematic Film, Hoa Pastel) rồi đổi sang preset khác vẫn giữ đường cong cũ. Giờ đường cong của preset trước được bỏ, trừ khi người dùng đã tự sửa.
- Đo trên 4 ảnh floral-proofs; chưa thử trên video quay thật (đèn vàng, ngược sáng).

## Bố cục kiểu CapCut + Mặt nạ, Hòa trộn, Xóa phông (08/12)

- Cột trái chỉ còn thư viện để thêm: Media · Âm thanh · Chữ · Sticker · Chuyển cảnh · Bộ lọc · Mẫu. Tab "Điều chỉnh" bỏ khỏi cột trái; nút "+ Lớp điều chỉnh" chuyển sang tab Bộ lọc.
- Chọn clip → khung phải chia tab: Cơ bản (khung hình, chuyển động/keyframe, crop) · Âm thanh · Tốc độ (hoặc Thời lượng với ảnh) · Hoạt ảnh (hiện/tắt dần, chuyển cảnh) · Mặt nạ (mặt nạ, xóa phông, tách chủ thể) · Màu (Làm đẹp, Ánh sáng, Màu sắc, HSL, Đường cong, Hiệu ứng).
- Lớp phủ video/ảnh (PiP): tab Cơ bản · Mặt nạ & phông · Hòa trộn · Âm thanh.
- Mặt nạ (mask.js): tuyến tính, gương, tròn/elip, chữ nhật bo góc, trái tim, ngôi sao; vị trí, kích thước, xoay, làm mềm cạnh, đảo ngược; đường viền vàng nét đứt trên khung xem trước khi đang mở tab Mặt nạ. Clip: phần bị che hiện nền khung hình; lớp phủ: lộ video bên dưới.
- Xóa phông theo màu (chroma key trong shader color.js): màu nền (xanh lá / xanh dương / chọn màu / hút màu trên khung xem trước), độ mạnh, làm mềm viền, khử viền ám màu. Clip lấy mẫu màu từ khung gốc chưa chỉnh màu.
- Hòa trộn cho lớp phủ: 15 chế độ (Nhân, Màn hình, Lớp phủ, Ánh sáng dịu/gắt, Tối/Sáng hơn, Cộng…).
- Dữ liệu: thêm trường tùy chọn `mask`, `key` (clip và lớp phủ), `blend` (lớp phủ). Dự án cũ không có các trường này → tắt, không cần chuyển đổi.
- Đã kiểm chứng tự động: phông xanh của clip → nền đen, chủ thể giữ nguyên; lớp phủ phông xanh trên video hoa → còn 0 điểm ảnh xanh; mặt nạ tròn/tim; hòa trộn Nhân; xuất 1080×1920 không lỗi; hồi quy ui-layers, ui-behind, sel, stkui, tlrows đạt.
- Chưa kiểm chứng: phông xanh quay thật (ánh sáng không đều, tóc, nhòe chuyển động).

## Tự dựng video — mục 11 đặc tả (Mức 1, 08/12)

- Tab trái **⚡ Tự dựng** (autoedit.js): chọn vai trò từng clip (Quá trình / Thành phẩm / Phải giữ / Bỏ qua), thời lượng 9/10/15/30/60 s hoặc tùy chỉnh, chủ đề, phong cách (Doodle Vlog Intro, Floral Reveal, Making Process, Tối giản, Nail Showcase), mức hiệu ứng, màu (Douyin Natural White / Soft Dark / Pastel / True Color), có chữ, giữ tiếng thật, có nhạc. Bấm **Tự dựng giúp tôi** → timeline thật, xem ngay, xuất bằng engine hiện có.
- Phân tích local trên khung lấy mẫu (≤240 khung/clip, 96 px): độ nét (phương sai Laplacian), phơi sáng, bão hòa, cháy/đen, chuyển động giữa khung; độ ồn âm thanh 0,25 s (đọc từ tệp đã lưu, không fetch). Không gửi clip ra ngoài, không gọi API.
- Kế hoạch có cấu trúc (JSON, có version): mở đầu = đoạn đẹp nhất của clip thành phẩm, quá trình theo đúng thứ tự nguồn (mỗi clip chia nhiều cửa sổ rải đều để giữ trình tự bước), tăng tốc 1,5–2× cho clip dài khi thời lượng ngắn, kết thúc = đoạn đẹp nhất nửa sau clip thành phẩm, zoom chậm. Đoạn mờ/thiếu sáng tránh tự động; clip quá yếu được ghi chú. Bù phần chồng của chuyển cảnh để video đúng thời lượng đã chọn.
- Màu: preset theo lựa chọn × 85% + đề xuất cân sáng/màu (thuật toán Tự động của Chỉnh sửa ảnh, 60%) lấy từ khung nét nhất của từng clip.
- Doodle Vlog Intro: đường viền vẽ tay bám vật thể nổi bật ở khung mở đầu (tách theo màu nền viền khung + Otsu + closing, truy biên, làm mượt) — vẽ theo path thật (công cụ Vẽ tay), không phải fade; sticker hoa/lấp lánh bật ra theo nhịp quanh viền; tiêu đề chữ viết tay. Không tách được → khung vẽ tay mặc định và ghi chú.
- Sửa bằng lời (quy tắc, không LLM): thời lượng, bỏ/thêm chữ, nhạc, tiếng gốc, da tay sáng hơn, sáng/tối hơn, vẽ viền, ít/nhiều hiệu ứng, nhanh/chậm, tông màu. Câu không hiểu được (vd "giữ cảnh gấp giấy") báo lại, không đoán. Mỗi lần dựng/sửa là một bước Hoàn tác; chữ/sticker người dùng tự thêm được giữ.
- Đã kiểm chứng (Chrome headless, GPU phần mềm): 3 clip + 1 nhạc → bản 15,00 s trong ~7 s; lệnh "bỏ chữ, da tay sáng hơn, clip 10 giây" → 10 s, 0 chữ, da +20; hoàn tác/làm lại đúng; xuất 720p 24 fps, 10,02 s, H.264 + Opus.
- Giới hạn: không hiểu nội dung hình (đâu là thao tác, đâu là thành phẩm) — dựa vào vai trò người dùng đặt, mặc định clip cuối là thành phẩm; chưa beat-sync; viền doodle chỉ từ 1 khung, không bám theo khi vật thể di chuyển (đặt ở cảnh mở đầu tĩnh); Mức 2–3 (model thị giác, LLM) chưa làm.
- Ghi chú hiệu năng: các preset có Độ trong/Độ nét tốn ~2–3 s/khung 1080p trên GPU phần mềm (máy không có GPU); trên máy có GPU là vài ms.

## Màu và độ nét video xuất (10/12)

- Trước: khung đưa vào bộ mã hóa là canvas RGB nên Chrome gắn nhãn tệp là full-range + sRGB (yuvj420p). Nhiều thư viện ảnh / ứng dụng trên điện thoại đọc sai nhãn này → màu nhạt hoặc gắt, lệch màu. Nay chuyển sang I420 BT.709 giới hạn (chuẩn của video quay bằng điện thoại) ngay trong trình duyệt; tệp mang nhãn bt709/tv. Kiểm bảng màu: sai lệch tối đa 3/255 so với ảnh gốc.
- Bitrate mức Cao: 12 → 16 Mbps cho 1080×1920 30 fps (Vừa 60%, Nhẹ 35%).
- Clip quay HDR (iPhone HDR/Dolby Vision): xuất ra SDR, có thông báo nên tắt Video HDR khi quay. Chưa kiểm được trên tệp HDR thật (môi trường thử không giải mã HEVC 10-bit).
