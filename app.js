/* 화면 구성, 인원 관리, 저장된 배치, 시작 */
const filters = { q: '', part: '', gender: '', team: '', group: '' };
const poolFilter = { group: '', q: '' };
let savedQuery = '';
let gridPos = null;
const editing = { dan: false, dae: false };   // false면 저장 목록, true면 배치 수정 화면
const isBoard = () => (tab === 'dan' || tab === 'dae') && editing[tab];
let stepSel = 0;                       // 휴대폰 조절판이 다루는 단
const isTouchLayout = () => matchMedia('(max-width:760px), (pointer:coarse)').matches;
const TITLES = { dan: '찬양단', dae: '찬양대', people: '인원 관리', saved: '저장된 배치', settings: '설정' };
const ICONS = {
  undo: '<path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6"/>',
  redo: '<path d="m15 7 5 5-5 5M20 12H10a6 6 0 0 0-6 6"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>',
  down: '<path d="m7 10 5 5 5-5"/>'
};
function iconBtn(name, label, onclick, className = '') {
  const b = btn('', onclick, 'icon ' + className);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  b.title = label; b.setAttribute('aria-label', label);
  return b;
}

/* 쓴 숫자는 보일 전체 줄 수. 가운데에서 반씩 나누고 홀수면 하나를 뺀다 (15 → 양옆 7줄씩). 모든 배치에 똑같이 적용 */
const maxSide = l => l.cols - midCol(l);
const wanted = () => state.show ?? (state.side || 0) * 2;          // side: 예전의 '양옆 줄 수' 설정
function sideCount(l) {
  const n = Math.floor(wanted() / 2);
  return n > 0 && n < maxSide(l) ? n : 0;                          // 0이면 전체
}
function daeView(l) {
  const n = sideCount(l);
  if (!n || search) return undefined;                    // 이름을 찾을 때는 전체에서
  return { r0: 0, r1: l.rows - 1, c0: Math.max(0, midCol(l) - n), c1: Math.min(l.cols, midCol(l) + n) - 1 };
}
function setShown(total) {
  total = Math.max(0, Math.round(total) || 0);
  if (total === 1) total = 2;
  if (Math.floor(total / 2) >= maxSide(cur())) total = 0;
  if (total === wanted()) return render();
  state.show = total; delete state.side;
  $('.gridScroll')?.remove(); gridPos = null; gridZoom = 1;            // 보이는 위치를 새로 잡는다
  save(); render();
}
function showPicker(l) {
  const n = sideCount(l);
  const input = el('input', { type: 'number', inputMode: 'numeric', min: 2, max: l.cols, value: n ? wanted() : l.cols });
  input.setAttribute('aria-label', '가운데를 기준으로 보일 전체 줄 수');
  input.onchange = () => setShown(Number(input.value));
  const view = daeView(l);
  const hidden = view ? Object.keys(l.cells).filter(k => { const c = Number(k.split(',')[1]); return c < view.c0 || c > view.c1; }).length : 0;
  return el('div', { className: 'showset' },
    el('span', { textContent: n ? `가운데부터 양옆 ${n}줄씩` : '가운데 기준 전체 보기' }),
    btn('−', () => setShown((n ? n * 2 : l.cols) - 2)), input, el('span', { textContent: '줄' }), btn('＋', () => setShown((n ? n * 2 : l.cols) + 2)),
    btn('전체', () => setShown(0), n ? '' : 'on'),
    hidden ? el('small', { textContent: `가려진 ${hidden}명` }) : null);
}

/* 찬양대 격자 칸 크기: 휴대폰은 남은 높이에, 줄 수를 정했으면 폭에도 맞춘다 */
function fitBoard() {
  const grid = $('.gridScroll');
  if (!grid) return;
  const dae = grid.querySelector('.dae'), phone = !!grid.closest('.phone'), side = sideCount(cur()), v = daeView(cur());
  dae.style.removeProperty('--cw');
  const sizes = [];
  if (phone) sizes.push(Math.min(64, ((grid.clientHeight - 56) / cur().rows - 22) / 1.333));   // 56 = 칸 번호 줄과 여백
  if (side && v) {
    if (!phone) sizes.push(((innerHeight * .72 - 56) / cur().rows - 22) / 1.333);        // PC에서도 모든 줄이 한눈에
    const tool = dae.querySelector('.rowtool')?.offsetWidth || 0;
    sizes.push(Math.min(phone ? 64 : 90, (grid.clientWidth - (phone ? 13 : 22) - tool) / (v.c1 - v.c0 + 1)));
  }
  const base = sizes.length ? Math.floor(Math.max(side && v ? 15 : 20, Math.min(...sizes))) : phone ? 40 : 54;
  if (sizes.length || gridZoom !== 1) dae.style.setProperty('--cw', Math.max(8, Math.min(180, base * gridZoom)).toFixed(1) + 'px');
}

/* 격자만 확대·축소: PC는 Ctrl+휠, 휴대폰은 두 손가락. 손가락(마우스) 위치를 기준으로 커진다 */
let gridZoom = 1, pinch = null, pinchEnded = 0;
function zoomGrid(zoom, x, y) {
  const grid = $('.gridScroll');
  if (!grid) return;
  const box = grid.getBoundingClientRect(), dx = x - box.left, dy = y - box.top;
  const rx = (grid.scrollLeft + dx) / grid.scrollWidth, ry = (grid.scrollTop + dy) / grid.scrollHeight;
  gridZoom = grid.closest('.phone') ? Math.max(1, Math.min(6, zoom)) : Math.max(.4, Math.min(3, zoom));
  fitBoard();
  grid.scrollLeft = rx * grid.scrollWidth - dx;
  grid.scrollTop = ry * grid.scrollHeight - dy;
}
const inGrid = e => !!e.target.closest?.('.gridScroll');
const spread = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
document.addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey) || !inGrid(e)) return;
  e.preventDefault();
  zoomGrid(gridZoom * Math.exp(-e.deltaY * .002), e.clientX, e.clientY);
}, { passive: false });
document.addEventListener('touchstart', e => {
  if (e.touches.length !== 2 || !inGrid(e)) return;
  endDrag(false);
  pinch = { from: spread(e.touches), zoom: gridZoom };
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const [a, b] = e.touches;
  zoomGrid(pinch.zoom * spread(e.touches) / pinch.from, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
}, { passive: false });
for (const type of ['touchend', 'touchcancel']) document.addEventListener(type, e => { if (pinch && e.touches.length < 2) { pinch = null; pinchEnded = Date.now(); } });
document.addEventListener('click', e => { if (Date.now() - pinchEnded < 350 && inGrid(e)) { e.stopPropagation(); e.preventDefault(); } }, true);   // 확대하던 손가락이 선택으로 먹지 않게
document.addEventListener('gesturestart', e => { if (inGrid(e)) e.preventDefault(); });   // 아이폰: 화면 전체가 커지지 않게
let wasTouch = isTouchLayout();
addEventListener('resize', () => {
  if (isTouchLayout() === wasTouch) return isBoard() && fitBoard();
  wasTouch = isTouchLayout(); render();
});

function render() {
  const view = $('#view');
  const grid = $('.gridScroll');
  if (grid) gridPos = [grid.scrollLeft, grid.scrollTop];
  const y = pageScroller().scrollTop;
  const logOpen = $('#logbox')?.open;
  const poolTop = $('.pool .items')?.scrollTop;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  view.className = isBoard() ? 'board' : 'plain';
  $('#title').textContent = isTouchLayout() ? TITLES[tab] : '배치도 관리';
  $('#barActions').replaceChildren();
  view.replaceChildren(...(tab === 'people' ? peopleView() : tab === 'saved' ? savedView() : tab === 'settings' ? settingsView() : editing[tab] ? boardView() : listView(tab)));
  if (logOpen) $('#logbox').open = true;
  if (poolTop) $('.pool .items').scrollTop = poolTop;
  renderSelbar();
  fitBoard();
  const g = $('.gridScroll');
  if (g) {
    if (gridPos) [g.scrollLeft, g.scrollTop] = gridPos;
    else {
      // 처음에는 사람이 있는 곳(없으면 가운데)이 보이게
      const cols = Object.keys(cur().cells).map(k => Number(k.split(',')[1]));
      const mid = cols.length ? (Math.min(...cols) + Math.max(...cols)) / 2 : cur().cols / 2;
      g.scrollLeft = (mid / cur().cols) * g.scrollWidth - g.clientWidth / 2;
    }
  }
  pageScroller().scrollTop = y;
}

function renderSelbar() {
  const bar = $('#selbar');
  if (!sel || !isBoard()) { bar.hidden = true; return; }
  const id = sel.pid || getAt(sel.ref);
  if (!person(id)) { sel = null; bar.hidden = true; return; }
  bar.hidden = false;
  bar.dataset.tab = tab;
  const space = () => {
    const [s, i] = sel.ref.split(':').map(Number), seats = cur().steps[s].seats;
    const one = (text, ref, d) => {
      const b = btn(text, () => spaceSeat(ref, d));
      b.disabled = !ref || (d < 0 ? !slotOf(ref).sp : (slotOf(ref).sp || 0) >= 6);
      return b;
    };
    const left = sel.ref, right = i + 1 < seats.length ? `${s}:${i + 1}` : null;
    return el('div', { className: 'space' },
      el('div', {}, one('−', left, -1), el('span', { textContent: '왼쪽 간격' }), one('＋', left, 1)),
      el('div', {}, one('−', right, -1), el('span', { textContent: '오른쪽 간격' }), one('＋', right, 1)));
  };
  bar.replaceChildren(el('span', {}, el('b', { textContent: pname(id) }),
    tab === 'dae' ? el('em', { className: 'tall', textContent: person(id).height ? `키 ${person(id).height}cm` : '키 미입력' }) : '', lockedEntry(tab) ? '' : sel.done ? ' 간격 조절 중' : sel.ref ? ' 바꿀 자리를 누르세요' : ' 놓을 자리를 누르세요'),
    ...(sel.ref && tab === 'dan' && !isClap(sel.ref) && !lockedEntry(tab) ? [space(),
      btn(cur().mic?.includes(id) ? '마이크 빼기' : '마이크 표시', () => toggleMic(id)),
      btn(slotOf(sel.ref).k === 'leader' ? '리더 빼기' : '리더 표시', () => toggleLead(sel.ref))] : []),
    ...(sel.ref && !lockedEntry(tab) ? [btn('다른 사람', () => { const r = sel.ref; sel = null; render(); picker(r); }),
      btn('빼기', () => { const r = sel.ref; sel = null; removeFrom(r); })] : []),
    btn(lockedEntry(tab) ? '닫기' : '취소', () => { sel = null; render(); }));
  // 휴대폰: 조절판 자리를 그대로 둔 채 그 위를 덮는다 (배치도가 움직이거나 커지지 않게)
  const panel = $('.phone > .panel');
  bar.style.minHeight = '';
  if (panel) {
    panel.style.visibility = 'hidden';
    bar.style.minHeight = panel.offsetHeight + 4 + 'px';
  }
}

/* ── 배치 탭 ── */
/* 마이크싱어는 자리가 아니라 사람에게 붙는다 (자리를 바꿔도 따라간다) */
function toggleMic(id) {
  const on = cur().mic?.includes(id);
  change('dan', `${pname(id)} 마이크 ${on ? '빼기' : '표시'}`, () => cur().mic = on ? cur().mic.filter(x => x !== id) : [...(cur().mic || []), id]);
}
function toggleLead(ref) {
  const on = slotOf(ref).k === 'leader';
  change('dan', `${pname(getAt(ref))} 리더 ${on ? '빼기' : '표시'}`, () => slotOf(ref).k = on ? 'seat' : 'leader');
}
/* 복장·박수·불참처럼 배치도에 같이 적어 두는 글. 사진·인쇄에도 나온다 */
function noteBox(l) {
  const note = el('textarea', { value: l.note || '', rows: Math.max(3, (l.note || '').split('\n').length), maxLength: 1000, readOnly: !!lockedEntry(tab), placeholder: '예) 복장: 3층 하늘색 셔츠 / 불참: 홍길동(직장)' });
  note.setAttribute('aria-label', '안내 메모');
  note.onchange = () => change(tab, '안내 메모 변경', () => cur().note = note.value.trim());
  return el('div', { className: 'noteBox' }, el('label', { textContent: '안내 메모 (사진·인쇄에도 나옵니다)' }), note);
}
function dateInput(l) {
  const date = el('input', { type: 'date', value: l.date });
  date.onchange = () => date.value && !takenByOther(tab, date.value, cur().name) && change(tab, `날짜 변경 ${date.value}`, () => cur().date = date.value);
  return date;
}
function nameInput(l) {
  const name = el('input', { value: l.name, placeholder: '모임명', maxLength: 40 });
  name.setAttribute('list', 'meetings');
  name.setAttribute('aria-label', '모임명');
  name.onchange = () => !takenByOther(tab, cur().date, name.value.trim()) && change(tab, `모임명 변경 ${name.value}`, () => cur().name = name.value.trim());
  return name;
}
function findBox() {
  const find = el('input', { type: 'search', placeholder: '이름 찾기', value: search });
  find.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) findName(find.value.trim()); };
  return el('div', { className: 'find' }, find, btn('찾기', () => findName(find.value.trim())));
}
function historyButtons() {
  const u = iconBtn('undo', '실행 취소', undo), r = iconBtn('redo', '다시 실행', redo);
  u.disabled = !past.length; r.disabled = !future.length;
  return [u, r];
}

/* 찬양대 도구 */
function gridSettings(l) {
  const sizeInput = (value, max) => el('input', { type: 'number', min: 1, max, value });
  const cols = sizeInput(l.cols, 60), rows = sizeInput(l.rows, 12);
  cols.onchange = rows.onchange = () => resize(Number(cols.value), Number(rows.value));
  const away = [...new Set(l.dividers.map(d => Math.abs(d - midCol(l)) * 2).filter(n => n > 0))].sort((a, b) => a - b);
  const div = el('input', { value: away.join(', '), placeholder: '예) 10' });
  div.onchange = () => change('dae', '구분선 변경', () => {
    const l = cur(), mid = midCol(l);
    const picked = div.value.split(/[^0-9]+/).map(n => Math.floor(Number(n) / 2)).filter(n => n > 0);
    l.dividers = [...new Set(picked.flatMap(n => [mid - n, mid + n]).filter(d => d > 0 && d < l.cols))].sort((a, b) => a - b);
  });
  return el('details', { className: 'gridset' }, el('summary', { textContent: '격자 설정' }),
    field('칸 수', cols), field('줄 수', rows), field('양옆 구분선', div), el('p', { className: 'muted', textContent: '10을 쓰면 가운데에서 양옆 5줄 뒤에 검은 선' }));
}
function paintButtons() {
  return [...Object.entries(ZONES), ['none', ['지우기', '#fff']]].map(([k, [zname, color]]) => {
    const b = btn('', () => { paint = k; paintAnchor = null; render(); }, 'swatch' + (paint === k ? ' on' : ''));
    b.append(el('i', { style: `background:${color}` }), zname);
    return b;
  });
}
const togglePaint = () => { paint = paint ? null : 'T'; paintAnchor = null; sel = null; render(); };
const toggleInsert = () => { insertMode = !insertMode; toast(insertMode ? '사람이 있는 칸에 놓으면 옆으로 밀고 끼워 넣습니다' : '놓으면 서로 자리를 바꿉니다'); render(); };

/* 휴대폰 찬양단: 단 하나를 고르고 큰 버튼으로 조절 */
function stepPanel() {
  const steps = cur().steps;
  const st = steps[stepSel];
  const label = `${stepSel + 1}단`;
  const people = x => x.seats.filter(seat => seat.k !== 'gap').length;
  const edit = (text, fn) => change('dan', `${label} ${text}`, () => fn(cur().steps[stepSel]));
  const count = d => edit(`인원수 ${d > 0 ? '늘림' : '줄임'}`, x => {
    if (d > 0 && x.seats.length < MAX_STEP_SEATS) x.seats.push(slot());
    if (d < 0 && x.seats.length > 1) x.seats.pop();
  });
  const nudge = d => edit('위치 이동', x => x.start = Math.max(-20, Math.min(20, x.start + d)));
  const toggle = () => edit(st.on ? '비움' : '사용', x => { x.on = !x.on; if (!x.on) x.seats.forEach(seat => seat.p = null); });

  const tabs = steps.map((x, s) => el('button', { type: 'button', className: s === stepSel ? 'on' : '', onclick: () => { stepSel = s; render(); } },
    el('b', { textContent: `${s + 1}단` }), el('small', { textContent: x.on ? `${people(x)}명` : '비움' })));
  const minus = btn('−', () => count(-1), 'round'), plus = btn('＋', () => count(1), 'round');
  minus.setAttribute('aria-label', '자리 줄이기'); plus.setAttribute('aria-label', '자리 늘리기');
  const left = iconBtn('left', '왼쪽으로 옮기기', () => nudge(-1)), right = iconBtn('right', '오른쪽으로 옮기기', () => nudge(1));
  for (const b of [minus, plus, left, right]) b.disabled = !st.on;
  return el('section', { className: 'panel steps' },
    el('div', { className: 'seg' }, tabs),
    el('div', { className: 'controls' },
      el('div', { className: 'stepper' }, minus, el('output', { textContent: st.on ? `${people(st)}명` : '–' }), plus),
      el('div', { className: 'nudge' }, left, right),
      btn(st.on ? '단 비우기' : '단 쓰기', toggle, 'toggle' + (st.on ? '' : ' primary'))));
}
function daePanel() {
  if (paint) return el('section', { className: 'panel' },
    el('p', { className: 'hint', textContent: '색을 고르고, 시작 칸과 끝 칸을 차례로 누르세요' }),
    el('div', { className: 'tools' }, paintButtons(), btn('완료', togglePaint, 'primary')));
  return el('section', { className: 'panel' }, showPicker(cur()), el('div', { className: 'tools three' },
    btn('구역 색칠', togglePaint), btn(insertMode ? '끼워넣기 켜짐' : '끼워넣기', toggleInsert, insertMode ? 'on' : ''),
    btn('보이는 구역 저장', () => saveImage(true))));
}

/* 휴대폰: 자주 안 쓰는 기능은 아래에서 올라오는 창에 */
function moreSheet() {
  const l = cur();
  const act = (text, fn) => btn(text, () => { closeDlg(); fn(); }, 'row');
  openDlg(el('h2', { textContent: '더보기' }), findBox(), noteBox(l),
    el('div', { className: 'rows' },
      act('이미지로 저장', () => saveImage()),
      ...(tab === 'dan' ? [act('보고용 이미지 저장', saveReport)] : []),
      act('PDF로 저장', savePdf),
      act('인쇄', () => window.print()),
      act('저장 목록으로', () => go(tab))),
    ...(tab === 'dae' && !lockedEntry(tab) ? [gridSettings(l)] : []),
    logBox(),
    el('div', { className: 'actions' }, btn('닫기', closeDlg)));
}

function phoneBoard(l) {
  $('#barActions').replaceChildren(btn('‹ 목록', () => go(tab), 'back'), ...historyButtons(), iconBtn('more', '더보기', moreSheet), btn('저장', saveNow, 'primary'));
  const date = dateInput(l);
  date.onclick = () => { try { date.showPicker(); } catch { /* 지원하지 않는 기기는 기본 동작 */ } };
  const d = new Date(l.date + 'T00:00');
  const chip = el('label', { className: 'datechip' },
    el('span', { textContent: `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})` }), date);
  return [el('div', { className: 'phone' },
    el('div', { className: 'meta' }, chip, nameInput(l), meetingList()),
    counts(),
    lockedEntry(tab) ? lockNotice(lockedEntry(tab)) : null,
    tab === 'dan' ? danSheet(l, true) : el('div', { className: 'gridScroll' }, daeGrid(l, true, daeView(l))),
    lockedEntry(tab) ? (tab === 'dae' ? el('section', { className: 'panel' }, showPicker(l), btn('보이는 구역 저장', () => saveImage(true))) : null)
      : tab === 'dan' ? stepPanel() : daePanel())];
}

function deskBoard(l) {
  const head = el('div', { className: 'boardHead' },
    btn('‹ 목록', () => go(tab)),
    el('label', { className: 'labeled' }, el('span', { textContent: '날짜' }), dateInput(l)),
    el('label', { className: 'labeled grow' }, el('span', { textContent: '모임명' }), nameInput(l)),
    meetingList(), findBox(),
    el('div', { className: 'history' }, historyButtons()),
    btn('저장', saveNow, 'primary'));
  const tools = el('div', { className: 'boardTools' }, counts(), el('span', { className: 'grow' }),
    el('div', { className: 'group3' }, btn('인쇄', () => window.print()), btn('이미지', () => saveImage()),
      tab === 'dan' ? btn('보고용 이미지', saveReport) : null,
      tab === 'dae' ? btn('보이는 구역 이미지', () => saveImage(true)) : null, btn('PDF', savePdf)));
  const main = el('div', { className: 'boardCol' }, head, tools, lockedEntry(tab) ? lockNotice(lockedEntry(tab)) : null);
  if (tab === 'dan') main.append(danSheet(l, true), stepSettings());
  else main.append(
    el('div', { className: 'paintbar' }, btn('구역 색칠', togglePaint, paint ? 'on' : ''), btn('끼워넣기', toggleInsert, insertMode ? 'on' : ''),
      paint ? paintButtons() : null, el('span', { className: 'grow' }), showPicker(l), gridSettings(l)),
    el('div', { className: 'gridScroll' }, daeGrid(l, true, daeView(l))), zoneLegend(l));
  main.append(noteBox(l), logBox());
  return [el('div', { className: 'work' }, poolPanel(), main)];
}

const boardView = () => isTouchLayout() ? phoneBoard(cur()) : deskBoard(cur());

function meetingList() {
  const names = new Set(['주일 낮예배', '주일 저녁예배', '수요예배', '기도회', '새벽기도', ...state.saved.map(s => s.layout.name)]);
  return el('datalist', { id: 'meetings' }, [...names].filter(Boolean).map(v => el('option', { value: v })));
}

function poolPanel() {
  const placed = placedIds();
  const all = state.people.filter(p => inTeam(p, tab) && p.active && !placed.has(p.id));
  const order = p => tab === 'dae' ? 'SATB'.indexOf(p.daePart) : 0;
  all.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name, 'ko'));
  const title = el('span'), items = el('div', { className: 'items' });
  const group = select([['', '팀 전체'], ...Object.entries(GROUPS)], poolFilter.group);
  const q = el('input', { type: 'search', placeholder: '이름 검색', value: poolFilter.q });
  const draw = () => {
    const hits = all.filter(p => inGroup(p, poolFilter.group) && nameHit(p.name, poolFilter.q));
    title.textContent = '인원 목록';
    items.replaceChildren(...hits.map(p => personItem(p, () => tapPool(p.id), true)));
    if (!hits.length) items.append(el('p', { className: 'muted', textContent: '고를 수 있는 사람이 없습니다. 자리의 사람을 여기로 끌면 빠집니다.' }));
  };
  group.onchange = () => { poolFilter.group = group.value; draw(); };
  q.oninput = () => { poolFilter.q = q.value.trim(); draw(); };
  draw();
  return el('aside', { className: 'pool card' },
    el('h3', {}, title, el('span', { className: 'muted', textContent: '길게 눌러 끌기' })),
    el('div', { className: 'poolFilter' }, group, q), items);
}

function counts() {
  const placed = [...placedIds()].map(person);
  const items = tab === 'dae'
    ? Object.entries(DAE_PARTS).map(([k, n]) => el('span', {}, el('i', { style: `background:${ZONES[k][1]};border:1px solid #0003` }), `${n} ${placed.filter(p => p.daePart === k).length}명`))
    : [['M', '남'], ['F', '여']].map(([k, n]) => el('span', {}, `${n} ${placed.filter(p => p.gender === k).length}명`));
  const mic = tab === 'dan' ? placed.filter(p => cur().mic?.includes(p.id)).length : 0;
  return el('div', { className: 'counts' }, items, el('span', { className: 'auto', textContent: '자동 저장' }), mic ? el('span', {}, el('i', { style: 'background:var(--mic)' }), `마이크 ${mic}명`) : null, el('b', { textContent: `배치 ${placed.length}명` }));
}

function logBox() {
  const rows = state.log.filter(x => x.tab === tab).slice(0, 100);
  return el('details', { className: 'card', id: 'logbox' }, el('summary', { textContent: `변경 내역 (${rows.length})` }),
    el('ul', { className: 'log' }, rows.map(x => el('li', {},
      el('time', { textContent: new Date(x.t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) }), String(x.text)))));
}

function findName(q) {
  search = q;
  closeDlg();
  render();
  if (!q) return;
  const hit = $('.flash');
  if (hit) hit.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  else toast(`'${q}'은(는) 배치되어 있지 않습니다`);
  setTimeout(() => { search = ''; document.querySelectorAll('.flash').forEach(n => n.classList.remove('flash')); }, 3200);
}

function resize(cols, rows) {
  cols = Math.min(60, Math.max(1, Math.round(cols) || 38));
  rows = Math.min(12, Math.max(1, Math.round(rows) || 5));
  const outside = k => { const [r, c] = k.split(',').map(Number); return r >= rows || c >= cols; };
  const lost = Object.keys(cur().cells).filter(outside).length;
  if (lost && !confirm(`${lost}명이 격자를 벗어나 자리에서 빠집니다. 계속할까요?`)) return render();
  change('dae', `격자 ${cols}칸 × ${rows}줄`, () => {
    const l = cur(); l.cols = cols; l.rows = rows;
    for (const key of ['cells', 'zones']) Object.keys(l[key]).filter(outside).forEach(k => delete l[key][k]);
    l.dividers = l.dividers.filter(d => d < cols);
  });
}

/* ── 저장한 사람만 수정 ── (DB에도 같은 규칙의 잠금이 걸려 있다) */
const myId = () => user?.id || meta.member || null;
const myProfile = () => user?.user_metadata || meta.profile || {};
const myLabel = () => [myProfile().name, myProfile().duty].filter(Boolean).join(' ');
const owns = s => !s.owner || s.owner === myId();           // 예전에 저장해 주인이 없는 배치는 처음 저장한 사람 것이 된다
const ownerName = s => s.by || '이름 미설정';
const byText = s => s.owner ? `저장: ${ownerName(s)}${s.owner === myId() ? ' (나)' : ''}` : '저장한 사람 기록 없음';
/* 지금 열어 둔 배치가 다른 사람이 저장한 것이면 그 항목 */
const lockedEntry = type => { const s = sameEntry(type, state.current[type]); return s && !owns(s) ? s : null; };
const lockText = s => `${ownerName(s)} 님이 저장한 배치라 보기만 할 수 있습니다`;
/* 날짜·모임명을 바꿔 남의 배치와 겹치지 않게 */
function takenByOther(type, date, name) {
  const s = sameEntry(type, { date, name });
  if (!s || owns(s)) return false;
  toast(`그 날짜·모임명은 ${ownerName(s)} 님이 이미 저장했습니다`); render();
  return true;
}
function copyMine(s) {
  metaDialog('복사해서 내 배치 만들기', { date: s.layout.date, name: s.layout.name + ' (복사)' }, (date, name) => {
    if (takenByOther(s.type, date, name)) return;
    if (sameEntry(s.type, { date, name }) && !confirm('같은 날짜·모임명의 배치가 있습니다. 덮어쓸까요?')) return;
    const next = { ...structuredClone(state.current[s.type]), date, name };
    closeDlg(); change(s.type, `복사: ${layoutTitle(next)}`, () => state.current[s.type] = next, true);
    store(s.type, next); save(); openEditor(s.type); toast('내 배치로 복사했습니다');
  });
}
const lockNotice = s => el('div', { className: 'lockNote' }, el('span', { textContent: '🔒 ' + lockText(s) }), btn('복사해서 내 것으로', () => copyMine(s), 'primary'));

/* ── 저장된 배치 ── */
const sameEntry = (type, l) => state.saved.find(s => s.type === type && s.layout.date === l.date && s.layout.name === l.name);
function store(type, layout) {
  const found = sameEntry(type, layout);
  if (found && !owns(found)) return false;
  const mine = myId() ? { owner: myId(), by: myLabel() } : {};
  const copy = structuredClone(layout);
  if (found) Object.assign(found, { layout: copy, updated: Date.now() }, mine);
  else state.saved.push({ id: uid(), type, layout: copy, updated: Date.now(), ...mine });
  return true;
}
/* 고칠 때마다 저절로 저장한다. 날짜·모임명을 바꾸면 새 항목이 되고 이전 것은 남는다 */
function autoSave(type) {
  const l = state.current[type];
  if (!l.date || !l.name) return;
  const found = sameEntry(type, l);
  if (!found && !placedCount(type, l) && !l.note) return;          // 아무것도 없는 새 배치는 쌓지 않는다
  if (found && !found.owner) Object.assign(found, { layout: structuredClone(l), updated: Date.now() });   // 주인 없는 배치는 [저장]을 눌러야 내 것이 된다
  else store(type, l);
}
function metaDialog(title, base, onOk) {
  const date = el('input', { type: 'date', value: base.date });
  const name = el('input', { value: base.name, maxLength: 40 });
  name.setAttribute('list', 'meetings');
  openDlg(el('h2', { textContent: title }), field('날짜', date), field('모임명', name), meetingList(),
    el('div', { className: 'actions' }, btn('취소', closeDlg), btn('확인', () => {
      if (!date.value || !name.value.trim()) return toast('날짜와 모임명을 입력해 주세요');
      onOk(date.value, name.value.trim());
    }, 'primary')));
}
/* 저장은 묻지 않고 바로. 날짜·모임명은 화면 위 칸의 값을 쓴다 */
function saveNow() {
  const l = cur();
  if (!l.date || !l.name) return toast('위쪽에 날짜와 모임명을 입력해 주세요');
  if (!store(tab, l)) return toast(lockText(lockedEntry(tab)));
  log(tab, `저장: ${layoutTitle(l)}`);
  save(); render(); toast(myId() && !myLabel() ? '저장했습니다. [설정]에서 이름·사명을 적어 주세요' : `저장했습니다: ${layoutTitle(l)}`);
}
const skeletons = () => [el('p', { className: 'muted', textContent: '저장 목록을 불러오는 중…' }),
  ...[1, 2, 3].map(() => el('div', { className: 'card skeleton' }, el('i'), el('i')))];
function savedView() {
  purgeTrash();
  const q = el('input', { type: 'search', placeholder: '날짜(12/27, 2026-12) 또는 모임명 검색', value: savedQuery, style: 'width:min(320px,100%)' });
  const list = el('div');
  const draw = () => {
    const hits = state.saved.filter(s => !savedQuery || [s.layout.date, shortDate(s.layout.date), s.layout.name].some(t => t.includes(savedQuery)))
      .sort((a, b) => b.layout.date.localeCompare(a.layout.date) || a.layout.name.localeCompare(b.layout.name, 'ko') || a.type.localeCompare(b.type));
    const dates = [...new Set(hits.map(s => s.layout.date))];
    list.replaceChildren(...dates.map(d => el('section', { className: 'card group' },
      el('h3', { textContent: `${d} (${'일월화수목금토'[new Date(d + 'T00:00').getDay()]})` }),
      hits.filter(s => s.layout.date === d).map(entryRow))));
    if (!dates.length && syncing) list.append(...skeletons());
    else if (!dates.length) list.append(el('p', { className: 'muted', textContent: state.saved.length ? '검색 결과가 없습니다.' : '저장한 배치가 없습니다. 배치 화면의 [저장]을 눌러 주세요.' }));
  };
  q.oninput = () => { savedQuery = q.value.trim(); draw(); };
  draw();
  return [el('div', { className: 'toolbar' }, q), list, trashBox()].filter(Boolean);
}
function entryRow(s) {
  const use = (layout, text) => { tab = s.type; editing[tab] = true; sel = null; gridPos = null; change(s.type, text, () => state.current[s.type] = layout, true); render(); };
  return el('div', { className: 'entry' },
    el('span', { className: `tag ${s.type}`, textContent: s.type === 'dan' ? '찬양단' : '찬양대' }),
    el('b', {}, s.layout.name, el('small', { className: 'byline', textContent: byText(s) })),
    btn('불러오기', () => use(structuredClone(s.layout), `불러오기: ${layoutTitle(s.layout)}`)),
    btn('복사해서 새로 만들기', () => metaDialog('지난 배치를 복사해서 새로 만들기', { date: nextSunday(), name: s.layout.name }, (date, name) => {
      const next = { ...structuredClone(s.layout), date, name };
      if (takenByOther(s.type, date, name)) return;
      if (sameEntry(s.type, next) && !confirm('같은 날짜·모임명의 배치가 있습니다. 덮어쓸까요?')) return;
      store(s.type, next); closeDlg();
      use(next, `복사: ${layoutTitle(s.layout)} → ${layoutTitle(next)}`);
      save(); toast('복사했습니다. 고친 뒤 [저장]을 누르세요.');
    }), 'primary'),
    owns(s) ? btn('삭제', () => removeSaved(s), 'danger') : null);
}

/* ── 휴지통: 지운 배치는 3일 동안 두었다가 없앤다 ── */
const TRASH_MS = 3 * 24 * 60 * 60 * 1000;
let trashOpen = false;
function purgeTrash() {
  const keep = (state.trash || []).filter(t => Date.now() - t.deleted < TRASH_MS);
  if (keep.length !== (state.trash || []).length) { state.trash = keep; save(); }
}
function toTrash(type, layout, from, draft = false) {
  const who = from?.owner ? { owner: from.owner, by: from.by } : myId() ? { owner: myId(), by: myLabel() } : {};
  state.trash = [...(state.trash || []), { id: uid(), type, layout: structuredClone(layout), deleted: Date.now(), draft, ...who }];
}
/* 작업 중이던 배치를 비운다. 실행 취소로 되살아나지 않게 기록도 비운다 */
function clearCurrent(type) {
  state.current[type] = type === 'dan' ? emptyDan() : emptyDae();
  past.length = future.length = 0; sel = null; gridPos = null;
}
function removeSaved(s) {
  if (!confirm(`${s.layout.date} ${s.layout.name} 배치를 삭제할까요?\n휴지통에 3일 동안 보관됩니다.`)) return;
  const now = state.current[s.type];
  // 지운 배치를 작업 중이었다면 '저장 안 한 작업'으로 다시 뜨지 않게 함께 치운다
  if (now.date === s.layout.date && now.name === s.layout.name) {
    if (placedCount(s.type, now) && stable(now) !== stable(s.layout)) toTrash(s.type, now, s, true);
    clearCurrent(s.type);
  }
  toTrash(s.type, s.layout, s);
  state.saved = state.saved.filter(x => x !== s);
  log(s.type, `삭제: ${layoutTitle(s.layout)}`);
  save(); render(); toast('휴지통으로 옮겼습니다');
}
function removeDraft(type) {
  const l = state.current[type];
  if (!confirm(`저장 안 한 작업(${layoutTitle(l)})을 삭제할까요?\n휴지통에 3일 동안 보관됩니다.`)) return;
  toTrash(type, l, null, true);
  clearCurrent(type);
  save(); render(); toast('휴지통으로 옮겼습니다');
}
function restore(t) {
  const layout = structuredClone(t.layout);
  const base = layout.name;
  for (let n = 1; sameEntry(t.type, layout); n++) layout.name = `${base} (복원${n > 1 ? ' ' + n : ''})`;
  const who = t.owner ? { owner: t.owner, by: t.by } : {};
  state.saved.push({ id: uid(), type: t.type, layout, updated: Date.now(), ...who });
  state.trash = state.trash.filter(x => x !== t);
  log(t.type, `복원: ${layoutTitle(layout)}`);
  save(); render(); toast(`복원했습니다: ${layoutTitle(layout)}`);
}
function trashBox(type) {
  const items = (state.trash || []).filter(t => owns(t) && (!type || t.type === type)).sort((a, b) => b.deleted - a.deleted);
  if (!items.length) return null;
  const left = t => Math.max(1, Math.ceil((t.deleted + TRASH_MS - Date.now()) / 86400000));
  const box = el('details', { className: 'card trash', open: trashOpen }, el('summary', { textContent: `휴지통 (${items.length})` }),
    items.map(t => el('div', { className: 'entry' },
      el('span', { className: `tag ${t.type}`, textContent: t.type === 'dan' ? '찬양단' : '찬양대' }),
      el('b', {}, `${dayLabel(t.layout.date)} ${t.layout.name}`, el('small', { className: 'byline', textContent: `${t.draft ? '저장 안 한 작업 · ' : ''}${left(t)}일 안에 완전히 삭제` })),
      btn('복원', () => restore(t)),
      btn('완전 삭제', () => {
        if (!confirm(`${layoutTitle(t.layout)}를 완전히 삭제할까요? 되돌릴 수 없습니다.`)) return;
        state.trash = state.trash.filter(x => x !== t); save(); render();
      }, 'danger'))));
  box.ontoggle = () => trashOpen = box.open;
  return box;
}

/* ── 찬양단·찬양대 탭의 첫 화면: 저장 목록 ── */
/* 키 순서와 상관없이 같은 내용인지 비교 */
const stable = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x);
/* 저장하지 않고 남아 있는 작업이 있으면 돌려준다 */
function draftOf(type) {
  const l = state.current[type];
  const used = placedCount(type, l);
  const saved = sameEntry(type, l);
  return used && (!saved || (owns(saved) && stable(saved.layout) !== stable(l))) ? l : null;
}
function openEditor(type) {
  tab = type; editing[type] = true; sel = null; paint = null; paintAnchor = null; search = ''; gridPos = null; gridZoom = 1;
  closeDlg(); render(); pageScroller().scrollTop = 0;
}
function openLayout(type, layout, text) {
  const draft = draftOf(type);
  if (draft && (draft.date !== layout.date || draft.name !== layout.name)
    && !confirm(`저장하지 않은 작업(${layoutTitle(draft)})이 있습니다. 버리고 열까요?`)) return false;
  change(type, text, () => state.current[type] = layout, true);
  openEditor(type);
  return true;
}
const dayLabel = d => d ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일 (${'일월화수목금토'[new Date(d + 'T00:00').getDay()]})` : '날짜 없음';
const placedCount = (type, l) => type === 'dae' ? Object.keys(l.cells).length : l.steps.reduce((n, s) => n + s.seats.filter(x => x.p).length, 0) + (l.clap?.filter(Boolean).length || 0);
function newLayout(type) {
  metaDialog('새 배치 만들기', { date: nextSunday(), name: '주일 낮예배' }, (date, name) => {
    const layout = { ...(type === 'dan' ? emptyDan() : emptyDae()), date, name };
    if (sameEntry(type, layout)) return toast('같은 날짜·모임명의 배치가 있습니다. 목록에서 눌러 여세요');
    openLayout(type, layout, `새 배치: ${layoutTitle(layout)}`);
  });
}
function listView(type) {
  purgeTrash();
  const draft = syncing ? null : draftOf(type);
  const items = state.saved.filter(s => s.type === type)
    .sort((a, b) => b.layout.date.localeCompare(a.layout.date) || (b.updated || 0) - (a.updated || 0));
  const card = (title, sub, open, extra, className = '', by = '') => el('div', { className: 'card listItem ' + className },
    el('button', { type: 'button', className: 'open', onclick: open }, el('b', { textContent: title }), el('span', { textContent: sub }),
      by ? el('small', { className: 'byline', textContent: by }) : null),
    extra);
  const rows = items.map(s => card(dayLabel(s.layout.date), `${s.layout.name} · ${placedCount(type, s.layout)}명`,
    () => openLayout(type, structuredClone(s.layout), `불러오기: ${layoutTitle(s.layout)}`),
    el('div', { className: 'side' },
      btn('복사', () => metaDialog('복사해서 새로 만들기', { date: nextSunday(), name: s.layout.name }, (date, name) => {
        const next = { ...structuredClone(s.layout), date, name };
        if (takenByOther(type, date, name)) return;
        if (sameEntry(type, next) && !confirm('같은 날짜·모임명의 배치가 있습니다. 덮어쓸까요?')) return;
        if (!openLayout(type, next, `복사: ${layoutTitle(s.layout)} → ${layoutTitle(next)}`)) return;
        store(type, next); save(); render(); toast('복사했습니다. 고친 뒤 [저장]을 누르세요.');
      })),
      owns(s) ? btn('삭제', () => removeSaved(s), 'danger') : null), '', byText(s)));
  return [el('div', { className: 'listView' },
    el('div', { className: 'listHead' }, el('h2', { textContent: `${TITLES[type]} 저장 목록` }), btn('＋ 새 배치', () => newLayout(type), 'primary')),
    type === 'dan' ? excelTools() : null,
    draft ? card('저장 안 한 작업 이어서 하기', `${dayLabel(draft.date)} · ${draft.name} · ${placedCount(type, draft)}명`, () => openEditor(type),
      el('div', { className: 'side' }, btn('삭제', () => removeDraft(type), 'danger')), 'draft') : null,
    rows,
    !items.length && syncing ? skeletons() : null,
    items.length || syncing ? null : el('p', { className: 'muted', textContent: '저장한 배치가 없습니다. [＋ 새 배치]로 만들면 자동으로 저장되어 여기에 쌓입니다.' }),
    trashBox(type))];
}

/* ── 인원 관리 ── */
let pasteTarget = null;          // 인원 창이 열려 있을 때 Ctrl+V로 받은 사진을 넣을 곳
document.addEventListener('paste', e => {
  if (!dlg.open || !pasteTarget?.node.isConnected) return;
  const image = [...e.clipboardData?.files || []].find(f => f.type.startsWith('image/'));
  if (!image) return;            // 글자 붙여넣기는 그대로 둔다
  e.preventDefault();
  pasteTarget.use(image);
});
function peopleView() {
  const q = el('input', { type: 'search', placeholder: '이름 · 초성 검색', value: filters.q });
  const list = el('div', { className: 'plist' });
  const total = el('span', { className: 'muted' });
  const draw = () => {
    const hits = state.people.filter(p => nameHit(p.name, filters.q)
      && (!filters.gender || p.gender === filters.gender)
      && inGroup(p, filters.group)
      && (!filters.team || (filters.team === 'help' ? p.team === 'help' : p.team !== 'help' && inTeam(p, filters.team)))
      && (!filters.part || p.daePart === filters.part || p.danPart === filters.part))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    total.textContent = `${hits.length} / ${state.people.length}명`;
    list.replaceChildren(...hits.map(p => el('button', { type: 'button', className: 'card pcard' + (p.active ? '' : ' inactive'), style: `--c:${GENDER_COLOR[p.gender]}`, onclick: () => editPerson(p) },
      p.photo ? el('img', { className: 'ph', src: p.photo, alt: '' }) : el('span', { className: 'ph', textContent: '사진 없음' }),
      el('b', { textContent: p.name }),
      el('span', { className: 'muted', textContent: [p.age && `${ageOf(p)}세`, p.height && `${p.height}cm`, ...(p.groups || []), GENDER_NAME[p.gender], { dan: '찬양단', dae: '찬양대', both: '둘 다', help: '협조인원' }[p.team], p.team !== 'dan' && DAE_PARTS[p.daePart], p.team !== 'dae' && p.danPart].filter(Boolean).join(' · ') }))));
  };
  q.oninput = () => { filters.q = q.value.trim(); draw(); };
  const filter = (key, options) => { const s = select(options, filters[key]); s.onchange = () => { filters[key] = s.value; draw(); }; return s; };
  const parts = [...new Set(['리더', '보컬', ...state.people.map(p => p.danPart)])].filter(Boolean);
  const hidden = (accept, onchange, multiple = false) => { const i = el('input', { type: 'file', accept, hidden: true, multiple }); i.onchange = () => { onchange([...i.files]); i.value = ''; }; return i; };
  const sheet = hidden('.xlsx,.xls,.csv', f => importSheet(f[0]));
  const photos = hidden('image/*', bulkPhotos, true);
  const restore = hidden('.json,application/json', f => importBackup(f[0]));
  draw();
  return [
    el('div', { className: 'toolbar tiles' }, btn('＋ 인원 등록', () => editPerson(null), 'primary'), btn('엑셀·CSV 불러오기', () => sheet.click()), btn('사진 여러 장 넣기', () => photos.click()),
      el('span', { className: 'grow' }), btn('전체 백업(JSON)', exportBackup), btn('백업 복원', () => restore.click()), sheet, photos, restore),
    el('div', { className: 'toolbar filters' }, q,
      filter('group', [['', '팀 전체'], ...Object.entries(GROUPS)]),
      filter('team', [['', '소속 전체'], ['dan', '찬양단'], ['dae', '찬양대'], ['help', '협조인원']]),
      filter('part', [['', '파트 전체'], ...Object.entries(DAE_PARTS), ...parts.map(p => [p, p])]),
      filter('gender', [['', '성별 전체'], ['M', '남'], ['F', '여'], ['U', '성별 미정']]), total),
    list];
}

function editPerson(p) {
  const d = p || { name: '', gender: 'F', team: 'dan', danPart: '보컬', daePart: 'S', photo: '', memo: '', active: true };
  let photo = d.photo;
  const name = el('input', { value: d.name, maxLength: 20 });
  const gender = select([['F', '여'], ['M', '남'], ['U', '미정']], d.gender);
  const team = select([['dan', '찬양단'], ['dae', '찬양대'], ['both', '둘 다'], ['help', '협조인원']], d.team);
  const daePart = select(Object.entries(DAE_PARTS), d.daePart || 'S');
  const preset = ['리더', '보컬'].includes(d.danPart) || !d.danPart;
  const danPart = select([['리더', '리더'], ['보컬', '보컬'], ['', '직접 입력']], preset ? d.danPart || '보컬' : '');
  const custom = el('input', { value: preset ? '' : d.danPart, placeholder: '예) 건반', maxLength: 20 });
  const rDae = field('찬양대', daePart), rDan = field('찬양단', danPart), rCustom = field('직접 입력', custom);
  const sync = () => { rDae.hidden = team.value === 'dan'; rDan.hidden = team.value === 'dae'; rCustom.hidden = team.value === 'dae' || danPart.value !== ''; };
  team.onchange = danPart.onchange = sync; sync();
  const memo = el('textarea', { value: d.memo, rows: 2 });
  const age = el('input', { type: 'number', min: 1, max: 120, value: ageOf(d) });
  const height = el('input', { type: 'number', inputMode: 'numeric', min: 50, max: 250, value: d.height || '', placeholder: 'cm' });
  const groupBoxes = Object.entries(GROUPS).map(([value, text]) => [el('input', { type: 'checkbox', value, checked: !!d.groups?.includes(value) }), text]);
  const groups = el('div', { style: 'display:flex;flex-wrap:wrap;gap:10px;flex:1' }, groupBoxes.map(([box, text]) => el('label', {}, box, ' ' + text)));
  const active = el('input', { type: 'checkbox', checked: d.active });
  const file = el('input', { type: 'file', accept: 'image/*' });
  const preview = el('img', { style: 'width:45px;height:60px;border-radius:6px;object-fit:cover', src: photo, hidden: !photo, alt: '' });

  const hint = '사진을 복사한 뒤 [붙여넣기]를 누르거나 Ctrl+V';
  const note = el('p', { className: 'muted pasteNote', textContent: hint });
  const usePhoto = async image => {
    note.textContent = hint;
    try {
      const result = await cropPhoto(image);
      if (result) { photo = result; preview.src = result; preview.hidden = false; }
    } catch { alert('이 사진은 읽을 수 없습니다. 다른 사진 파일로 바꿔 주세요.'); }
    openDlg(...form);
  };
  file.onchange = async () => {
    if (!file.files[0]) return;
    await usePhoto(file.files[0]);
    file.value = '';
  };
  const paste = btn('📋 붙여넣기', async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find(t => t.startsWith('image/'));
        if (type) return usePhoto(await item.getType(type));
      }
      note.textContent = '복사해 둔 사진이 없습니다. 사진을 먼저 복사해 주세요.';
    } catch { note.textContent = '붙여넣기가 허용되지 않았습니다. 다시 누르고 "붙여넣기 허용"을 선택해 주세요.'; }
  });
  const form = [el('h2', { textContent: p ? '인원 수정' : '인원 등록' }),
  field('이름', name), field('나이', age), field('키(cm)', height), field('팀', groups), field('성별', gender), field('소속', team), rDae, rDan, rCustom,
  field('증명사진', el('div', { className: 'photoPick' }, preview, file, paste)), note,
  field('메모', memo), field('활동 중', active)];
  // 자르기 화면은 같은 창 안에서 보여 주고 끝나면 입력하던 내용을 그대로 되돌린다
  form.push(el('div', { className: 'actions' },
    p ? btn('삭제', () => {
      if (!confirm(`${p.name} 님을 삭제할까요? 모든 배치에서 빈자리가 됩니다.`)) return;
      state.people = state.people.filter(x => x !== p); save(); closeDlg(); render();
    }, 'danger') : null,
    btn('취소', closeDlg),
    btn('저장', () => {
      if (!name.value.trim()) return name.focus();
      const data = {
        name: name.value.trim(), gender: gender.value, team: team.value,
        daePart: team.value === 'dan' ? d.daePart : daePart.value,
        danPart: team.value === 'dae' ? d.danPart : danPart.value || custom.value.trim(),
        photo, memo: memo.value.trim(), active: active.checked,
        age: age.value, ageYear: thisYear(), height: height.value, groups: groupBoxes.filter(([box]) => box.checked).map(([box]) => box.value)
      };
      if (p) Object.assign(p, data); else state.people.push({ id: uid(), ...data });
      save(); closeDlg(); render();
    }, 'primary')));
  pasteTarget = { node: form[0], use: usePhoto };
  openDlg(...form);
}

/* ── 사진: 3:4로 자르고 작게 저장 ── */
function cropPhoto(file) {
  return createImageBitmap(file, { imageOrientation: 'from-image' }).then(bmp => new Promise(done => {
    const W = 240, H = 320;
    const canvas = el('canvas', { width: W * 2, height: H * 2, style: `width:${W}px;height:${H}px` });
    const base = Math.max(W / bmp.width, H / bmp.height);
    let zoom = 1, x = (W - bmp.width * base) / 2, y = (H - bmp.height * base) * .2, last = null;
    const draw = () => {
      const w = bmp.width * base * zoom, h = bmp.height * base * zoom;
      x = Math.min(0, Math.max(W - w, x)); y = Math.min(0, Math.max(H - h, y));
      const g = canvas.getContext('2d');
      g.drawImage(bmp, x * 2, y * 2, w * 2, h * 2);
    };
    const range = el('input', { type: 'range', min: 1, max: 4, step: .01, value: 1, style: 'width:100%' });
    range.oninput = () => {
      const k = Number(range.value) / zoom;
      x = W / 2 - (W / 2 - x) * k; y = H / 2 - (H / 2 - y) * k;
      zoom = Number(range.value); draw();
    };
    canvas.onpointerdown = e => { last = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = e => { if (!last) return; x += e.clientX - last[0]; y += e.clientY - last[1]; last = [e.clientX, e.clientY]; draw(); };
    canvas.onpointerup = canvas.onpointercancel = () => last = null;
    let finished = false;
    const finish = v => { if (finished) return; finished = true; dlg.removeEventListener('close', cancel); done(v); };
    const cancel = () => finish(null);
    dlg.addEventListener('close', cancel);
    draw();
    openDlg(el('h2', { textContent: '사진 자르기 (3:4)' }), el('div', { className: 'crop' }, canvas), range,
      el('p', { className: 'muted', textContent: '끌어서 위치를, 막대로 크기를 맞추세요.' }),
      el('div', { className: 'actions' }, btn('취소', () => finish(null)), btn('이대로 사용', () => {
        const out = el('canvas', { width: 300, height: 400 });
        out.getContext('2d').drawImage(canvas, 0, 0, 300, 400);
        finish(out.toDataURL('image/jpeg', .82));
      }, 'primary')));
  }));
}
/* 여러 장: 파일 이름이 "이름-나이-파트" 또는 "이름". 팀을 고르면 없는 사람은 새로 등록 */
function bulkPhotos(files) {
  if (!files.length) return;
  const group = select(Object.entries(GROUPS), '유리바다');
  const gender = select([['U', '미정'], ['F', '여'], ['M', '남']], 'U');
  const run = async () => {
    closeDlg();
    toast(`사진 ${files.length}장을 읽는 중…`);
    const entries = [], failed = [];
    for (const f of files) {
      try {
        const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
        const c = el('canvas', { width: 270, height: 360 });
        const k = Math.max(270 / bmp.width, 360 / bmp.height);
        c.getContext('2d').drawImage(bmp, (270 - bmp.width * k) / 2, (360 - bmp.height * k) * .2, bmp.width * k, bmp.height * k);
        entries.push({ file: f.name, group: group.value, gender: gender.value, photo: c.toDataURL('image/jpeg', .78) });
      } catch { failed.push(f.name); }
    }
    const r = importEntries(entries);
    save(); render();
    alert(`새로 ${r.added}명, 기존 ${r.updated}명에 반영했습니다.` + (failed.length ? `\n\n읽지 못한 파일:\n${failed.join('\n')}` : ''));
  };
  openDlg(el('h2', { textContent: `사진 ${files.length}장 넣기` }), field('팀', group), field('성별', gender),
    el('p', { className: 'muted', textContent: '파일 이름: 이름-나이-파트 (예: 홍길동-30-테너). 성별은 파트가 소프라노·알토·테너·베이스면 자동입니다.' }),
    el('div', { className: 'actions' }, btn('취소', closeDlg), btn('넣기', run, 'primary')));
}

/* ── 엑셀·CSV ── */
async function importSheet(file) {
  if (!file) return;
  if (!window.XLSX) return alert('엑셀을 읽으려면 인터넷 연결이 필요합니다.');
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let book;
    if (/\.csv$/i.test(file.name)) {
      let text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { text = new TextDecoder('euc-kr').decode(bytes); }   // 윈도우 엑셀이 만든 CSV
      book = XLSX.read(text.replace(/^\uFEFF/, ''), { type: 'string', raw: true });
    } else book = XLSX.read(bytes, { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, defval: '' }).map(r => r.map(c => String(c).trim()));
    const head = rows.findIndex(r => r.includes('이름'));
    if (head < 0) return alert("첫 번째 시트에 '이름' 칸이 있는 제목 줄이 필요합니다.\n예) 이름 | 성별 | 파트 | 소속");
    const col = n => rows[head].indexOf(n);
    let added = 0, updated = 0;
    for (const r of rows.slice(head + 1)) {
      const get = n => col(n) < 0 ? '' : r[col(n)] || '';
      const name = get('이름');
      if (!name) continue;
      const part = get('파트'), teamText = get('소속');
      const dae = Object.keys(DAE_PARTS).find(k => DAE_PARTS[k] === part || k === part.toUpperCase()) || '';
      const team = teamText.includes('협조') ? 'help' : /둘|모두/.test(teamText) || (teamText.includes('단') && teamText.includes('대')) ? 'both'
        : teamText.includes('대') ? 'dae' : teamText.includes('단') ? 'dan' : dae ? 'dae' : 'dan';
      const g = get('성별');
      const gender = /^(남|m)/i.test(g) ? 'M' : /^(여|f)/i.test(g) ? 'F' : null;
      const found = state.people.find(p => p.name === name);
      if (found) {
        if (gender) found.gender = gender;
        if (dae) found.daePart = dae; else if (part) found.danPart = part;
        if (found.team !== team && (teamText || (part && found.team !== 'help'))) found.team = teamText ? team : 'both';
        updated++;
      } else {
        state.people.push({ id: uid(), name, gender: gender || (dae === 'T' || dae === 'B' ? 'M' : 'F'), team, daePart: dae, danPart: dae ? '' : part || '보컬', photo: '', memo: get('메모'), active: true });
        added++;
      }
    }
    save(); render();
    alert(`새로 ${added}명, 기존 ${updated}명 갱신했습니다.`);
  } catch (e) { alert('파일을 읽지 못했습니다: ' + e.message); }
}

/* ── 백업 ── */
const exportBackup = () => download(new Blob([JSON.stringify(state)], { type: 'application/json' }), `배치도_백업_${isoDate()}.json`);
async function importBackup(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.type === 'people-pack') {
      if (!data.entries?.every(e => typeof e.file === 'string' && GROUPS[e.group] && String(e.photo).startsWith('data:image/'))) throw new Error('인원 묶음 형식이 다릅니다');
      const r = importEntries(data.entries, data.renames);
      save(); render(); toast(`새로 ${r.added}명, 기존 ${r.updated}명에 반영했습니다`);
      return;
    }
    if (!validState(data)) throw new Error('이 앱의 백업 파일이 아닙니다');
    if (!confirm('지금 데이터를 모두 지우고 백업 파일 내용으로 바꿀까요?')) return;
    const others = state.saved.filter(s => !owns(s));
    data.saved = [...others, ...data.saved.filter(s => !others.some(o => o.id === s.id || (o.type === s.type && o.layout.date === s.layout.date && o.layout.name === s.layout.name)))];
    data.trash = [...(state.trash || []).filter(t => !owns(t)), ...(Array.isArray(data.trash) ? data.trash : []).filter(t => owns(t) && validLayout(t.type, t.layout))];
    state = data; past.length = future.length = 0; sel = null;
    await save(); render(); toast('복원했습니다');
  } catch (e) { alert('복원하지 못했습니다: ' + e.message); }
}

/* ── 설정 ── */
function settingsView() {
  const input = (autocomplete) => el('input', { type: 'password', autocomplete, required: true });
  const now = input('current-password'), next = input('new-password'), again = input('new-password');
  const message = el('p', { className: 'muted' });
  const submit = el('button', { type: 'submit', className: 'primary', textContent: '비밀번호 바꾸기' });
  const form = el('form', { className: 'card settings' }, el('h2', { textContent: '비밀번호 변경' }),
    field('지금 비밀번호', now), field('새 비밀번호', next), field('새 비밀번호 확인', again), message,
    el('div', { className: 'actions' }, submit));
  form.onsubmit = async e => {
    e.preventDefault();
    if (next.value.length < 8) return message.textContent = '새 비밀번호는 8자 이상으로 해 주세요.';
    if (next.value !== again.value) return message.textContent = '새 비밀번호 두 칸이 서로 다릅니다.';
    submit.disabled = true;
    message.textContent = '바꾸는 중…';
    message.textContent = await changePassword(now.value, next.value);
    if (message.textContent.startsWith('바꿨습니다')) form.reset();
    submit.disabled = false;
  };
  const myName = el('input', { value: myProfile().name || '', maxLength: 20, autocomplete: 'name' });
  const duty = el('input', { value: myProfile().duty || '', maxLength: 20, placeholder: '예) 총무, 파트장' });
  const note = el('p', { className: 'muted', textContent: '저장한 배치에 이 이름과 사명이 표시됩니다.' });
  const info = el('form', { className: 'card settings' }, el('h2', { textContent: '내 정보' }), field('이름', myName), field('사명', duty), note,
    el('div', { className: 'actions' }, el('button', { type: 'submit', className: 'primary', textContent: '저장' })));
  info.onsubmit = async e => {
    e.preventDefault();
    if (!myName.value.trim()) return note.textContent = '이름을 적어 주세요.';
    note.textContent = '저장하는 중…';
    note.textContent = await saveProfile(myName.value.trim(), duty.value.trim());
  };
  return [info, form, el('div', { className: 'card settings' }, el('h2', { textContent: '계정' }),
    el('p', { textContent: user?.email || '인터넷에 연결되면 표시됩니다' }),
    el('p', { className: 'muted', textContent: '로그아웃하기 전까지 이 기기에서는 로그인이 유지됩니다.' }),
    el('div', { className: 'actions' }, btn('로그아웃', logout, 'danger')))];
}

/* ── 시작 ── */
function go(name) { if (name in editing) editing[name] = false; tab = name; sel = null; paint = null; paintAnchor = null; search = ''; gridPos = null; closeDlg(); render(); pageScroller().scrollTop = 0; }
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => go(b.dataset.tab));
dlg.addEventListener('click', e => { if (e.target === dlg) closeDlg(); });
document.addEventListener('keydown', e => {
  if (document.body.classList.contains('locked') || dlg.open || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || !isBoard()) return;
  if (e.key === 'Escape') { sel = null; paintAnchor = null; render(); }
  else if (e.ctrlKey || e.metaKey) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (k === 'y') { e.preventDefault(); redo(); }
  }
});
load().then(async () => {
  render();
  await startCloud();
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
});
