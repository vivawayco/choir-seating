/* 화면 구성, 인원 관리, 저장된 배치, 시작 */
const filters = { q: '', part: '', gender: '', team: '', group: '' };
const poolFilter = { group: '', q: '' };
let savedQuery = '';
let gridPos = null;
let boardMenu = false;   // 휴대폰: 메뉴를 열면 배치도 대신 버튼·설정을 보여 준다
const isTouchLayout = () => matchMedia('(max-width:760px), (pointer:coarse)').matches;

/* 휴대폰: 배치도가 스크롤 없이 한 화면에 들어가게 크기를 맞춘다 */
function fitBoard() {
  const view = $('#view'), col = view.querySelector('.boardCol');
  if (!col) return;
  const sheet = col.querySelector('.sheet'), grid = col.querySelector('.gridScroll');
  if (sheet?.classList.contains('phone')) return;            // 휴대폰 무대는 스타일이 알아서 채운다
  const target = sheet || grid;
  if (sheet) sheet.style.zoom = '';
  if (grid) { grid.querySelector('.dae').style.removeProperty('--cw'); grid.style.touchAction = ''; }
  if (!isTouchLayout() || boardMenu) return;
  const style = getComputedStyle(view);
  let room = view.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  for (const n of col.children) {
    if (n === target || !n.offsetHeight) continue;
    const s = getComputedStyle(n);
    room -= n.offsetHeight + (n.classList.contains('stepset') ? 8 : parseFloat(s.marginTop) + parseFloat(s.marginBottom));   // 아래 고정 칸의 자동 여백은 빼지 않는다
  }
  if (sheet) {
    if (sheet.offsetHeight > room) sheet.style.zoom = Math.max(.5, room / sheet.offsetHeight);
  } else {
    const cw = ((room - 58) / cur().rows - 20) / 1.333;       // 58 = 칸 번호 줄과 여백
    grid.querySelector('.dae').style.setProperty('--cw', Math.floor(Math.max(20, Math.min(62, cw))) + 'px');
    if (grid.scrollHeight > grid.clientHeight + 1) grid.style.touchAction = 'pan-x pan-y pinch-zoom';   // 줄이 아주 많을 때만
  }
}
addEventListener('resize', fitBoard);

function render() {
  const view = $('#view');
  const grid = $('.gridScroll');
  if (grid?.offsetParent) gridPos = [grid.scrollLeft, grid.scrollTop];
  const y = pageScroller().scrollTop;
  const logOpen = $('#logbox')?.open;
  const poolTop = $('.pool .items')?.scrollTop;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  view.className = tab === 'dan' || tab === 'dae' ? 'fit' + (boardMenu ? ' menu' : '') : 'plain';
  view.replaceChildren(...(tab === 'people' ? peopleView() : tab === 'saved' ? savedView() : tab === 'settings' ? settingsView() : boardView()));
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
  if (!sel || (tab !== 'dan' && tab !== 'dae')) { bar.hidden = true; return; }
  const id = sel.pid || getAt(sel.ref);
  if (!person(id)) { sel = null; bar.hidden = true; return; }
  bar.hidden = false;
  bar.replaceChildren(el('span', {}, el('b', { textContent: pname(id) }), sel.ref ? ' 바꿀 자리를 누르세요' : ' 놓을 자리를 누르세요'),
    sel.ref ? btn('다른 사람', () => { const r = sel.ref; sel = null; render(); picker(r); }) : null,
    sel.ref ? btn('빼기', () => { const r = sel.ref; sel = null; removeFrom(r); }) : null,
    btn('취소', () => { sel = null; render(); }));
}

/* ── 배치 탭 ── */
function boardView() {
  const l = cur();
  const date = el('input', { type: 'date', value: l.date });
  date.onchange = () => date.value && change(tab, `날짜 변경 ${date.value}`, () => cur().date = date.value);
  const name = el('input', { value: l.name, placeholder: '모임명', maxLength: 40, style: 'width:150px' });
  name.setAttribute('list', 'meetings');
  name.onchange = () => change(tab, `모임명 변경 ${name.value}`, () => cur().name = name.value.trim());
  const find = el('input', { type: 'search', placeholder: '이름 찾기', value: search });
  find.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) findName(find.value.trim()); };
  const u = btn('↶ 취소', undo), r = btn('↷ 다시', redo);
  u.disabled = !past.length; r.disabled = !future.length;
  u.title = '실행 취소 (Ctrl+Z)'; r.title = '다시 실행 (Ctrl+Y)';

  const top = el('div', { className: 'toolbar topbar' }, date, name, meetingList(), btn('저장', saveNow, 'primary'),
    btn('지난 배치 복사', () => go('saved'), 'extra'), el('span', { className: 'grow extra' }), find, btn('찾기', () => findName(find.value.trim()), 'extra'), u, r,
    btn(boardMenu ? '✕ 닫기' : '☰ 메뉴', () => { boardMenu = !boardMenu; render(); }, 'touchOnly' + (boardMenu ? ' on' : '')));
  find.classList.add('extra');
  const out = el('div', { className: 'toolbar extra' }, btn('인쇄', () => window.print()), btn('PNG 저장', () => savePng()), tab === 'dae' ? btn('보이는 구역 PNG', () => { if (boardMenu) { boardMenu = false; render(); } savePng(true); }) : null, btn('PDF 저장', savePdf));

  const main = el('div', { className: 'boardCol' }, top);
  if (tab === 'dan') {
    main.append(out, counts(), danSheet(l, true), stepSettings());
  } else {
    const sizeInput = (value, max) => el('input', { type: 'number', min: 1, max, value, style: 'width:70px' });
    const cols = sizeInput(l.cols, 60), rows = sizeInput(l.rows, 12);
    cols.onchange = rows.onchange = () => resize(Number(cols.value), Number(rows.value));
    const div = el('input', { value: l.dividers.join(', '), placeholder: '14, 24', style: 'width:100px' });
    div.onchange = () => change('dae', '구분선 변경', () => cur().dividers = [...new Set(div.value.split(/[^0-9]+/).map(Number).filter(n => n > 0 && n < cur().cols))].sort((a, b) => a - b));
    out.append(el('span', { className: 'grow' }), el('details', { className: 'gridset' }, el('summary', { textContent: '격자 설정' }), el('div', { className: 'toolbar' }, '칸', cols, '줄', rows, '구분선(칸 뒤)', div)));
    const toggle = btn('구역 색칠', () => { paint = paint ? null : 'T'; boardMenu = false; paintAnchor = null; sel = null; render(); }, paint ? 'on' : '');
    const ins = btn('끼워넣기', () => { insertMode = !insertMode; boardMenu = false; toast(insertMode ? '사람이 있는 칸에 놓으면 옆으로 밀고 끼워 넣습니다' : '놓으면 서로 자리를 바꿉니다'); render(); }, insertMode ? 'on' : '');
    const bar = el('div', { className: 'paintbar' + (paint || insertMode ? '' : ' extra') }, toggle, ins);
    if (paint) {
      for (const [k, [zname, color]] of [...Object.entries(ZONES), ['none', ['지우기', '#fff']]]) {
        const b = btn('', () => { paint = k; paintAnchor = null; render(); }, paint === k ? 'on' : '');
        b.append(el('i', { style: `background:${color}` }), zname);
        bar.append(b);
      }
      bar.append(el('span', { className: 'muted', textContent: '끌어서 선택(휴대폰은 길게 눌러 끌거나 양끝 두 번 누르기)' }));
    }
    main.append(out, bar, counts(), el('div', { className: 'gridScroll' }, daeGrid(l, true)), zoneLegend(l));
  }
  main.append(logBox());
  return [el('div', { className: 'work' }, poolPanel(), main)];
}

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
    title.textContent = `미배치 인원 ${hits.length}명`;
    items.replaceChildren(...hits.map(p => personItem(p, () => tapPool(p.id), true)));
    if (!hits.length) items.append(el('p', { className: 'muted', textContent: '미배치 인원이 없습니다. 자리의 사람을 여기로 끌면 빠집니다.' }));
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
  const unplaced = state.people.filter(p => inTeam(p, tab) && p.active).length - placed.filter(p => p.active && inTeam(p, tab)).length;
  const items = tab === 'dae'
    ? Object.entries(DAE_PARTS).map(([k, n]) => el('span', {}, el('i', { style: `background:${ZONES[k][1]};border:1px solid #0003` }), `${n} ${placed.filter(p => p.daePart === k).length}명`))
    : [['M', '남'], ['F', '여']].map(([k, n]) => el('span', {}, el('i', { style: `background:${GENDER_COLOR[k]}` }), `${n} ${placed.filter(p => p.gender === k).length}명`));
  return el('div', { className: 'counts' }, items, el('b', { textContent: `배치 ${placed.length}명 · 미배치 ${Math.max(0, unplaced)}명` }));
}

function logBox() {
  const rows = state.log.filter(x => x.tab === tab).slice(0, 100);
  return el('details', { className: 'card extra', id: 'logbox' }, el('summary', { textContent: `변경 내역 (${rows.length})` }),
    el('ul', { className: 'log' }, rows.map(x => el('li', {},
      el('time', { textContent: new Date(x.t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) }), String(x.text)))));
}

function findName(q) {
  search = q;
  boardMenu = false;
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
  if (lost && !confirm(`${lost}명이 격자를 벗어나 미배치가 됩니다. 계속할까요?`)) return render();
  change('dae', `격자 ${cols}칸 × ${rows}줄`, () => {
    const l = cur(); l.cols = cols; l.rows = rows;
    for (const key of ['cells', 'zones']) Object.keys(l[key]).filter(outside).forEach(k => delete l[key][k]);
    l.dividers = l.dividers.filter(d => d < cols);
  });
}

/* ── 저장된 배치 ── */
const sameEntry = (type, l) => state.saved.find(s => s.type === type && s.layout.date === l.date && s.layout.name === l.name);
function store(type, layout) {
  const found = sameEntry(type, layout);
  const copy = structuredClone(layout);
  if (found) Object.assign(found, { layout: copy, updated: Date.now() });
  else state.saved.push({ id: uid(), type, layout: copy, updated: Date.now() });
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
  store(tab, l);
  log(tab, `저장: ${layoutTitle(l)}`);
  save(); render(); toast(`저장했습니다: ${layoutTitle(l)}`);
}
function savedView() {
  const q = el('input', { type: 'search', placeholder: '날짜(12/27, 2026-12) 또는 모임명 검색', value: savedQuery, style: 'width:min(320px,100%)' });
  const list = el('div');
  const draw = () => {
    const hits = state.saved.filter(s => !savedQuery || [s.layout.date, shortDate(s.layout.date), s.layout.name].some(t => t.includes(savedQuery)))
      .sort((a, b) => b.layout.date.localeCompare(a.layout.date) || a.layout.name.localeCompare(b.layout.name, 'ko') || a.type.localeCompare(b.type));
    const dates = [...new Set(hits.map(s => s.layout.date))];
    list.replaceChildren(...dates.map(d => el('section', { className: 'card group' },
      el('h3', { textContent: `${d} (${'일월화수목금토'[new Date(d + 'T00:00').getDay()]})` }),
      hits.filter(s => s.layout.date === d).map(entryRow))));
    if (!dates.length) list.append(el('p', { className: 'muted', textContent: state.saved.length ? '검색 결과가 없습니다.' : '저장한 배치가 없습니다. 배치 화면의 [저장]을 눌러 주세요.' }));
  };
  q.oninput = () => { savedQuery = q.value.trim(); draw(); };
  draw();
  return [el('div', { className: 'toolbar' }, q), list];
}
function entryRow(s) {
  const use = (layout, text) => { tab = s.type; sel = null; gridPos = null; change(s.type, text, () => state.current[s.type] = layout); render(); };
  return el('div', { className: 'entry' },
    el('span', { className: `tag ${s.type}`, textContent: s.type === 'dan' ? '찬양단' : '찬양대' }),
    el('b', { textContent: s.layout.name }),
    btn('불러오기', () => use(structuredClone(s.layout), `불러오기: ${layoutTitle(s.layout)}`)),
    btn('복사해서 새로 만들기', () => metaDialog('지난 배치를 복사해서 새로 만들기', { date: nextSunday(), name: s.layout.name }, (date, name) => {
      const next = { ...structuredClone(s.layout), date, name };
      if (sameEntry(s.type, next) && !confirm('같은 날짜·모임명의 배치가 있습니다. 덮어쓸까요?')) return;
      store(s.type, next); closeDlg();
      use(next, `복사: ${layoutTitle(s.layout)} → ${layoutTitle(next)}`);
      save(); toast('복사했습니다. 고친 뒤 [저장]을 누르세요.');
    }), 'primary'),
    btn('삭제', () => {
      if (!confirm(`${s.layout.date} ${s.layout.name} 배치를 삭제할까요?`)) return;
      state.saved = state.saved.filter(x => x !== s); save(); render();
    }, 'danger'));
}

/* ── 인원 관리 ── */
function peopleView() {
  const q = el('input', { type: 'search', placeholder: '이름 · 초성 검색', value: filters.q });
  const list = el('div', { className: 'plist' });
  const total = el('span', { className: 'muted' });
  const draw = () => {
    const hits = state.people.filter(p => nameHit(p.name, filters.q)
      && (!filters.gender || p.gender === filters.gender)
      && inGroup(p, filters.group)
      && (!filters.team || inTeam(p, filters.team))
      && (!filters.part || p.daePart === filters.part || p.danPart === filters.part))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    total.textContent = `${hits.length} / ${state.people.length}명`;
    list.replaceChildren(...hits.map(p => el('button', { type: 'button', className: 'card pcard' + (p.active ? '' : ' inactive'), style: `--c:${GENDER_COLOR[p.gender]}`, onclick: () => editPerson(p) },
      p.photo ? el('img', { className: 'ph', src: p.photo, alt: '' }) : el('span', { className: 'ph', textContent: '사진 없음' }),
      el('b', { textContent: p.name }),
      el('span', { className: 'muted', textContent: [p.age && `${p.age}세`, ...(p.groups || []), GENDER_NAME[p.gender], { dan: '찬양단', dae: '찬양대', both: '둘 다' }[p.team], p.team !== 'dan' && DAE_PARTS[p.daePart], p.team !== 'dae' && p.danPart].filter(Boolean).join(' · ') }))));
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
    el('div', { className: 'toolbar' }, btn('＋ 인원 등록', () => editPerson(null), 'primary'), btn('엑셀·CSV 불러오기', () => sheet.click()), btn('사진 여러 장 넣기', () => photos.click()),
      el('span', { className: 'grow' }), btn('전체 백업(JSON)', exportBackup), btn('백업 복원', () => restore.click()), sheet, photos, restore),
    el('div', { className: 'toolbar' }, q,
      filter('group', [['', '팀 전체'], ...Object.entries(GROUPS)]),
      filter('team', [['', '소속 전체'], ['dan', '찬양단'], ['dae', '찬양대']]),
      filter('part', [['', '파트 전체'], ...Object.entries(DAE_PARTS), ...parts.map(p => [p, p])]),
      filter('gender', [['', '성별 전체'], ['M', '남'], ['F', '여'], ['U', '성별 미정']]), total),
    list];
}

function editPerson(p) {
  const d = p || { name: '', gender: 'F', team: 'dan', danPart: '보컬', daePart: 'S', photo: '', memo: '', active: true };
  let photo = d.photo;
  const name = el('input', { value: d.name, maxLength: 20 });
  const gender = select([['F', '여'], ['M', '남'], ['U', '미정']], d.gender);
  const team = select([['dan', '찬양단'], ['dae', '찬양대'], ['both', '둘 다']], d.team);
  const daePart = select(Object.entries(DAE_PARTS), d.daePart || 'S');
  const preset = ['리더', '보컬'].includes(d.danPart) || !d.danPart;
  const danPart = select([['리더', '리더'], ['보컬', '보컬'], ['', '직접 입력']], preset ? d.danPart || '보컬' : '');
  const custom = el('input', { value: preset ? '' : d.danPart, placeholder: '예) 건반', maxLength: 20 });
  const rDae = field('찬양대', daePart), rDan = field('찬양단', danPart), rCustom = field('직접 입력', custom);
  const sync = () => { rDae.hidden = team.value === 'dan'; rDan.hidden = team.value === 'dae'; rCustom.hidden = team.value === 'dae' || danPart.value !== ''; };
  team.onchange = danPart.onchange = sync; sync();
  const memo = el('textarea', { value: d.memo, rows: 2 });
  const age = el('input', { type: 'number', min: 1, max: 120, value: d.age || '' });
  const groupBoxes = Object.entries(GROUPS).map(([value, text]) => [el('input', { type: 'checkbox', value, checked: !!d.groups?.includes(value) }), text]);
  const groups = el('div', { style: 'display:flex;flex-wrap:wrap;gap:10px;flex:1' }, groupBoxes.map(([box, text]) => el('label', {}, box, ' ' + text)));
  const active = el('input', { type: 'checkbox', checked: d.active });
  const file = el('input', { type: 'file', accept: 'image/*' });
  const preview = el('img', { style: 'width:45px;height:60px;border-radius:6px;object-fit:cover', src: photo, hidden: !photo, alt: '' });

  const form = [el('h2', { textContent: p ? '인원 수정' : '인원 등록' }),
  field('이름', name), field('나이', age), field('팀', groups), field('성별', gender), field('소속', team), rDae, rDan, rCustom,
  field('증명사진', el('div', { style: 'display:flex;gap:8px;align-items:center;flex:1;min-width:0' }, preview, file)),
  field('메모', memo), field('활동 중', active)];
  // 자르기 화면은 같은 창 안에서 보여 주고 끝나면 입력하던 내용을 그대로 되돌린다
  file.onchange = async () => {
    if (!file.files[0]) return;
    try {
      const result = await cropPhoto(file.files[0]);
      if (result) { photo = result; preview.src = result; preview.hidden = false; }
    } catch { alert('이 사진은 읽을 수 없습니다. JPG나 PNG로 바꿔 주세요.'); }
    file.value = '';
    openDlg(...form);
  };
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
        age: age.value, groups: groupBoxes.filter(([box]) => box.checked).map(([box]) => box.value)
      };
      if (p) Object.assign(p, data); else state.people.push({ id: uid(), ...data });
      save(); closeDlg(); render();
    }, 'primary')));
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
      const team = /둘|모두/.test(teamText) || (teamText.includes('단') && teamText.includes('대')) ? 'both'
        : teamText.includes('대') ? 'dae' : teamText.includes('단') ? 'dan' : dae ? 'dae' : 'dan';
      const g = get('성별');
      const gender = /^(남|m)/i.test(g) ? 'M' : /^(여|f)/i.test(g) ? 'F' : null;
      const found = state.people.find(p => p.name === name);
      if (found) {
        if (gender) found.gender = gender;
        if (dae) found.daePart = dae; else if (part) found.danPart = part;
        if (found.team !== team && (teamText || part)) found.team = teamText ? team : 'both';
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
  return [form, el('div', { className: 'card settings' }, el('h2', { textContent: '계정' }),
    el('p', { textContent: user?.email || '인터넷에 연결되면 표시됩니다' }),
    el('p', { className: 'muted', textContent: '로그아웃하기 전까지 이 기기에서는 로그인이 유지됩니다.' }),
    el('div', { className: 'actions' }, btn('로그아웃', logout, 'danger')))];
}

/* ── 시작 ── */
function go(name) { tab = name; boardMenu = false; sel = null; paint = null; paintAnchor = null; search = ''; gridPos = null; closeDlg(); render(); pageScroller().scrollTop = 0; }
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => go(b.dataset.tab));
dlg.addEventListener('click', e => { if (e.target === dlg) closeDlg(); });
document.addEventListener('keydown', e => {
  if (document.body.classList.contains('locked') || dlg.open || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || (tab !== 'dan' && tab !== 'dae')) return;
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
