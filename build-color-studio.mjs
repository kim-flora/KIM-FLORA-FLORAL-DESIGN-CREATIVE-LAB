// Simplifies the Phối màu tab: one place for ratios and analysis, fewer technical
// controls, saved palettes last. Elements that the Studio script binds to stay in
// the page (some only hidden), so existing handlers and saved data keep working.
function cut(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  if (a < 0 || b < 0) throw Error('Color Studio layout changed: ' + start.slice(0, 60));
  return [source.slice(0, a) + source.slice(b), source.slice(a, b)];
}
function replaceOnce(source, search, replacement) {
  const updated = source.replace(search, replacement);
  if (updated === source) throw Error('Color Studio template did not match: ' + String(search).slice(0, 80));
  return updated;
}

export function simplifyColorStudio(html) {
  // Colour-wheel generator (analogous, triadic…): kept in the page, not shown.
  html = replaceOnce(html,
    '<!-- Harmony Auto Generator -->\n            <div class="grid grid-cols-1 sm:grid-cols-12',
    '<!-- Harmony Auto Generator -->\n            <div aria-hidden="true" class="cs-retired grid grid-cols-1 sm:grid-cols-12');

  // Saved palettes move below both columns, as the last step.
  let saved;
  [html, saved] = cut(html, '<!-- Saved Color Palettes Library right inside Floral Color Studio -->',
    '\n        </div>\n\n        <!-- Right Column');
  saved = replaceOnce(saved, '6. Bảng màu đã lưu', '5. Bảng màu đã lưu');
  html = replaceOnce(html, '\n      </div>\n    </section>\n\n    <!-- ==================== TAB 2',
    '\n      </div>\n      ' + saved.trim() + '\n    </section>\n\n    <!-- ==================== TAB 2');

  // Ratio presets join the analysis; the separate ratio panel stays for its script.
  let presets;
  [html, presets] = cut(html, '<div class="color-ratio-actions"', '\n            <div class="color-track">');
  html = replaceOnce(html, '<section class="color-assessment panel-card" aria-labelledby="colorProportionTitle">',
    '<section class="color-assessment panel-card cs-retired" aria-hidden="true" aria-labelledby="colorProportionTitle">');
  html = replaceOnce(html, '>4. Phân tích thiết kế màu</h3>', '>3. Tỷ lệ &amp; phân tích màu</h3>');
  html = replaceOnce(html, '<p>Đánh giá theo tỷ lệ và vai trò từng màu trong bảng phối.</p></header>',
    '<p>Chọn tỷ lệ để chia lại bảng màu, rồi xem gợi ý bên dưới.</p></header>\n            ' + presets.trim());
  html = replaceOnce(html, '<details class="mt-3">\n              <summary class="text-xs font-medium text-[#5F6B64] cursor-pointer hover:text-[#1A2621] select-none py-1">Xem bảng thông số kỹ thuật',
    '<details class="mt-3 cs-retired">\n              <summary class="text-xs font-medium text-[#5F6B64] cursor-pointer hover:text-[#1A2621] select-none py-1">Xem bảng thông số kỹ thuật');
  html = replaceOnce(html, '>5. Mô phỏng bảng màu</h3>', '>4. Mô phỏng bảng màu</h3>');

  html = replaceOnce(html, '</head>', '<link rel="stylesheet" href="/color-studio-simplify.css"></head>');
  html = replaceOnce(html, '<script type="module" src="/video-studio-loader.js"></script>',
    '$&<script type="module" src="/color-studio-simplify.js"></script>');
  return html;
}
