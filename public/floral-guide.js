// Collapsible user guide for the photo editor. Closed by default; the open state is
// remembered per device only (never synced with Studio content).
const KEY='kim-flora-editor-guide-open';

const sections=[
  ['Bắt đầu',[
    '<b>Mở ảnh</b> để chỉnh một ảnh mới, hoặc kéo thả ảnh vào vùng làm việc.',
    '<b>Chèn ảnh</b> thêm một ảnh khác thành lớp nằm trên ảnh nền.',
    'Mọi chỉnh sửa không phá ảnh gốc: có thể <b>Hoàn tác</b>, <b>Làm lại</b> hoặc quay về bất kỳ bước nào ở tab <b>Lịch sử</b>.'
  ]],
  ['Xem và phóng to',[
    'Cuộn chuột, chụm hai ngón hoặc nút <b>−</b> / <b>+</b> để phóng to, thu nhỏ quanh vị trí con trỏ.',
    '<b>Vừa khung</b> (phím <kbd>0</kbd>) đưa ảnh về vừa màn hình.',
    'Từ 100% trở lên, ảnh hiện từng điểm ảnh thật, không nhoè. Góc dưới trái hiện toạ độ và mã màu tại con trỏ.',
    'Giữ <kbd>\\</kbd> hoặc bấm <b>Xem ảnh gốc</b> để so sánh trước và sau.'
  ]],
  ['Công cụ bên trái',[
    '<kbd>H</kbd> Di chuyển khung nhìn · <kbd>V</kbd> Di chuyển lớp (phím mũi tên dịch 1 px, giữ <kbd>Shift</kbd> dịch 10 px).',
    '<kbd>W</kbd> Chọn nhanh bằng cọ · <kbd>A</kbd> AI khoanh đối tượng · <kbd>L</kbd> Khoanh tự do · <kbd>M</kbd> Chọn vùng màu liền nhau. Giữ <kbd>Alt</kbd> để bớt vùng.',
    '<kbd>C</kbd> Cắt ảnh: kéo chọn vùng giữ lại, <kbd>Enter</kbd> để áp dụng, <kbd>Esc</kbd> để hủy.',
    '<kbd>B</kbd> Cọ vẽ · <kbd>E</kbd> Tẩy · <kbd>[</kbd> / <kbd>]</kbd> đổi cỡ cọ. Nét vẽ tạo lớp riêng; tẩy khi không chọn lớp sẽ tẩy trực tiếp trên ảnh.',
    '<kbd>T</kbd> Chữ: bấm lên ảnh để thêm, sửa nội dung ở tab Lớp · <kbd>I</kbd> Hút màu cho cọ và chữ.'
  ]],
  ['Chỉnh',[
    '<b>Tự động cân chỉnh</b> đặt nhanh ánh sáng và màu, sau đó tinh chỉnh tiếp bằng thanh trượt.',
    'Nhóm <b>Ánh sáng</b>: sáng/tối, tương phản, vùng sáng, vùng tối, điểm trắng, điểm đen.',
    'Nhóm <b>Màu sắc</b>: nhiệt độ màu, sắc thái, độ rực, độ bão hoà. <b>Chi tiết</b>: độ trong, làm nét, khử mờ sương.',
    '<b>Màu theo dải (HSL)</b>: chọn ô màu rồi chỉnh sắc độ, bão hoà, độ sáng riêng cho dải màu đó.',
    'Nhấp đúp vào một thanh trượt để đưa về 0.'
  ]],
  ['Phân tích',[
    '<b>Histogram</b> cho thấy phân bố tối – sáng theo kênh đỏ, lục, lam.',
    'Các chỉ số tô cam là vượt ngưỡng: cháy sáng, mất chi tiết tối, ám màu, biên mềm.',
    '<b>Nhận định</b> gợi ý thanh chỉnh cần dùng. Bấm vào một màu chủ đạo để sao chép mã HEX.'
  ]],
  ['Lớp, Chọn và Hiệu ứng',[
    '<b>Lớp</b>: thêm lớp vẽ, chữ, ảnh; chỉnh độ mờ, chế độ hoà trộn, cỡ, góc xoay; ẩn, khoá, nhân bản, đổi thứ tự hoặc xoá.',
    '<b>Chọn</b>: <b>Xóa nền</b>, <b>Chọn chủ thể</b>, thay nền bằng màu; sau khi khoanh có thể thêm/bớt vùng, tinh chỉnh biên, chọn tương tự và <b>Tách thành lớp</b>.',
    '<b>Hiệu ứng</b>: bóng đổ cho đối tượng đã tách, mờ hậu cảnh, chiều sâu, tối viền, phủ màu và mẫu ánh sáng dựng sẵn.'
  ]],
  ['Xuất và lưu',[
    '<b>Lưu phiên bản</b> ở tab Xuất để giữ ảnh gốc, các bước chỉnh và lớp; mở lại để chỉnh tiếp bất cứ lúc nào. Phiên bản được đồng bộ lên kho trực tuyến.',
    'Xuất <b>PNG</b> (giữ nền trong suốt), <b>JPG</b> hoặc <b>WebP</b> (nhẹ nhất). Với JPG/WebP chọn chất lượng 85–95% để giảm dung lượng mà không thấy khác biệt.',
    'Chọn <b>Tùy chọn, giữ tỷ lệ</b> để xuất theo chiều rộng mong muốn. Sau khi xuất, dung lượng file được báo ở dòng trạng thái.'
  ]],
  ['Phím tắt chung',[
    '<kbd>Ctrl</kbd>+<kbd>Z</kbd> hoàn tác · <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> hoặc <kbd>Ctrl</kbd>+<kbd>Y</kbd> làm lại.',
    '<kbd>Ctrl</kbd>+<kbd>+</kbd> / <kbd>Ctrl</kbd>+<kbd>−</kbd> phóng to, thu nhỏ · <kbd>Ctrl</kbd>+<kbd>0</kbd> vừa khung.',
    'Giữ <kbd>Space</kbd> khi đang dùng công cụ khác để kéo khung nhìn · <kbd>Delete</kbd> xoá lớp đang chọn · <kbd>Esc</kbd> bỏ chọn lớp.'
  ]]
];

export function editorGuide(){
  const guide=document.createElement('details');
  guide.className='ps-guide';
  guide.innerHTML='<summary>Hướng dẫn sử dụng</summary><div class="ps-guide-grid">'+
    sections.map(([title,items])=>'<section><h4>'+title+'</h4><ul>'+items.map(item=>'<li>'+item+'</li>').join('')+'</ul></section>').join('')+
    '</div>';
  try{guide.open=localStorage.getItem(KEY)==='1';}catch{}
  guide.addEventListener('toggle',()=>{try{localStorage.setItem(KEY,guide.open?'1':'0');}catch{}});
  return guide;
}
