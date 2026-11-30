// Học bố cục nội thất: tiến độ học, mục lục, công cụ tính nhanh và bài kiểm tra.
// Tiến độ chỉ lưu dưới khóa riêng của trang này, không đọc hay ghi dữ liệu Studio.
(() => {
  const PROGRESS_KEY = 'kim-flora-interior-course-progress';
  const lessons = [...document.querySelectorAll('.ic-lesson[data-lesson]')];
  const total = lessons.length;

  function readProgress() {
    try {
      const value = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '[]');
      return new Set(Array.isArray(value) ? value.map(String) : []);
    } catch { return new Set(); }
  }
  const done = readProgress();
  function saveProgress() {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify([...done])); } catch {}
  }

  const progressText = document.getElementById('icProgressText');
  const progressFill = document.getElementById('icProgressFill');
  function renderProgress() {
    const count = lessons.filter(l => done.has(l.dataset.lesson)).length;
    progressText.textContent = `${count}/${total} bài đã học`;
    progressFill.style.width = (total ? count / total * 100 : 0) + '%';
    for (const lesson of lessons) {
      const link = document.querySelector(`.ic-toc a[href="#${lesson.id}"]`);
      link?.classList.toggle('is-done', done.has(lesson.dataset.lesson));
    }
  }

  for (const lesson of lessons) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ic-done';
    const sync = () => {
      const isDone = done.has(lesson.dataset.lesson);
      button.setAttribute('aria-pressed', String(isDone));
      button.textContent = isDone ? '✓ Đã học' : 'Đánh dấu đã học';
    };
    button.addEventListener('click', () => {
      const id = lesson.dataset.lesson;
      done.has(id) ? done.delete(id) : done.add(id);
      saveProgress(); sync(); renderProgress();
    });
    sync();
    lesson.append(button);
  }
  renderProgress();

  // Đánh dấu mục đang đọc trong mục lục.
  const tocLinks = new Map([...document.querySelectorAll('.ic-toc a[href^="#"]')].map(a => [a.getAttribute('href').slice(1), a]));
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        tocLinks.forEach(a => a.classList.remove('is-current'));
        tocLinks.get(entry.target.id)?.classList.add('is-current');
      }
    }, { rootMargin: '-20% 0px -70% 0px' });
    tocLinks.forEach((_, id) => { const el = document.getElementById(id); if (el) observer.observe(el); });
  }

  // ---------- Công cụ tính nhanh ----------
  const num = (form, name) => Number(form.elements[name].value);
  const cm = v => `${Math.round(v)} cm`;
  const m = v => `${(v / 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} m`;
  function list(items) {
    const ul = document.createElement('ul');
    for (const [label, value, cls] of items) {
      const li = document.createElement('li');
      li.append(label + ': ');
      const strong = document.createElement('strong');
      strong.textContent = value;
      if (cls) strong.className = cls;
      li.append(strong);
      ul.append(li);
    }
    return ul;
  }
  function show(form, content) {
    const out = form.elements.result;
    out.replaceChildren(typeof content === 'string' ? document.createTextNode(content) : content);
  }
  const valid = (...values) => values.every(v => Number.isFinite(v) && v > 0);

  function living(form) {
    const sofa = num(form, 'sofa'), tv = num(form, 'tv'), room = num(form, 'room');
    if (!valid(sofa, tv, room)) return show(form, 'Nhập đủ ba số đo lớn hơn 0.');
    const diag = tv * 2.54;
    const near = diag * 1.0, far = diag * 1.5;
    const rugs = [[160, 230], [200, 290], [240, 340], [300, 400]];
    const rug = rugs.find(([, len]) => len >= sofa + 30) || rugs.at(-1);
    // Sofa sâu ~90 cm, tủ TV sâu ~40 cm.
    const need = near + 90 + 40;
    const fits = room >= need;
    show(form, list([
      ['Khoảng cách mắt – TV (4K)', `${m(near)} – ${m(far)}`],
      ['Bàn trà dài khoảng', cm(sofa * 2 / 3)],
      ['Tranh trên sofa rộng khoảng', cm(sofa * 2 / 3)],
      ['Thảm gợi ý', `${rug[0]} × ${rug[1]} cm`],
      ['Chiều ngang phòng', fits ? `Đủ (cần ≥ ${cm(need)})` : `Hơi chật (cần ≥ ${cm(need)}), cân nhắc TV nhỏ hơn hoặc bố trí chữ L`, fits ? 'ic-ok' : 'ic-bad'],
    ]));
  }

  function dining(form) {
    const seats = Math.round(num(form, 'seats')), walk = num(form, 'walk');
    if (!valid(seats, walk) || seats < 2) return show(form, 'Nhập số người từ 2 trở lên.');
    let length, width;
    if (form.elements.shape.value === 'round') {
      length = width = Math.max(90, Math.round(seats * 62 / Math.PI / 5) * 5);
    } else if (seats <= 4) {
      length = 120 + (seats > 2 ? 10 : 0); width = 80;
    } else {
      const perSide = Math.ceil((seats - 2) / 2);
      length = Math.round((perSide * 65 + 30) / 10) * 10;
      width = seats >= 8 ? 100 : 90;
    }
    const round = form.elements.shape.value === 'round';
    show(form, list([
      ['Kích thước bàn', round ? `Ø ${cm(length)}` : `${cm(length)} × ${cm(width)}`],
      ['Phòng tối thiểu', `${m(length + 2 * walk)} × ${m(width + 2 * walk)}`],
      ['Thảm dưới bàn', round ? `Ø ${cm(length + 140)}` : `${cm(length + 140)} × ${cm(width + 140)}`],
      ['Đèn thả đường kính', `${cm(width / 2)} – ${cm(width * 2 / 3)}`],
      ['Đáy đèn cách mặt bàn', '75 – 90 cm'],
    ]));
  }

  function kitchen(form) {
    const sides = ['a', 'b', 'c'].map(n => num(form, n));
    if (!valid(...sides)) return show(form, 'Nhập ba cạnh lớn hơn 0.');
    const sum = sides.reduce((s, v) => s + v, 0);
    const names = ['Tủ lạnh → Chậu', 'Chậu → Bếp', 'Bếp → Tủ lạnh'];
    const rows = sides.map((v, i) => {
      const ok = v >= 120 && v <= 270;
      return [names[i], `${cm(v)} · ${ok ? 'tốt' : v < 120 ? 'quá gần' : 'quá xa'}`, ok ? 'ic-ok' : 'ic-bad'];
    });
    const totalOk = sum >= 400 && sum <= 800;
    rows.push(['Tổng chu vi', `${m(sum)} · ${totalOk ? 'trong khoảng 4–8 m' : sum < 400 ? 'chật, dễ va chạm' : 'đi lại nhiều, mỏi'}`, totalOk ? 'ic-ok' : 'ic-bad']);
    show(form, list(rows));
  }

  for (const [id, fn] of [['toolLiving', living], ['toolDining', dining], ['toolKitchen', kitchen]]) {
    const form = document.getElementById(id);
    if (!form) continue;
    form.addEventListener('input', () => fn(form));
    form.addEventListener('change', () => fn(form));
    form.addEventListener('submit', e => { e.preventDefault(); fn(form); });
    fn(form);
  }

  // ---------- Kiểm tra nhanh ----------
  const quiz = document.getElementById('icQuiz');
  const score = document.getElementById('icQuizScore');
  if (quiz) {
    const sets = [...quiz.querySelectorAll('fieldset')];
    for (const set of sets) {
      const feedback = document.createElement('p');
      feedback.className = 'ic-feedback';
      feedback.setAttribute('aria-live', 'polite');
      set.append(feedback);
      set.addEventListener('change', () => {
        const picked = set.querySelector('input:checked');
        const right = picked?.value === set.dataset.answer;
        set.dataset.result = right ? 'right' : 'wrong';
        feedback.className = 'ic-feedback ' + (right ? 'ic-ok' : 'ic-bad');
        feedback.textContent = (right ? 'Chính xác. ' : 'Chưa đúng. ') + set.dataset.explain;
        const answered = sets.filter(s => s.dataset.result).length;
        const correct = sets.filter(s => s.dataset.result === 'right').length;
        score.textContent = `Đã trả lời ${answered}/${sets.length} · Đúng ${correct}`;
      });
    }
  }
})();
