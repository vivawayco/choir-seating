/* 데이터, 저장, 공통 도우미 */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const DAE_PARTS = { S: '소프라노', A: '알토', T: '테너', B: '베이스' };
const ZONES = { T: ['테너', '#bcdcff'], B: ['베이스', '#c3ebc0'], S: ['소프라노', '#fff3b8'], A: ['알토', '#fde0cc'] };
const GENDER_COLOR = { U: '#8a94a3', M: '#143854', F: '#d9547a' };
const MAX_STEP_SEATS = 20;
const GROUPS = { '유리바다': '유리바다(주일정오)', '천년성': '천년성(수요정오)', '찬양단': '찬양단', '하음성': '하음성',
  '목포': '목포', '여수': '여수', '순천': '순천', '송하': '송하', '광양': '광양', '나주': '나주', '해남': '해남' };
/* 나이는 적어 넣은 해(ageYear)를 기준으로 1월 1일마다 한 살씩 오른다. 해 기록이 없는 예전 값은 2026년 */
const thisYear = () => new Date().getFullYear();
const ageOf = p => p.age ? String(Number(p.age) + thisYear() - (p.ageYear || 2026)) : '';
const GENDER_NAME = { M: '남', F: '여', U: '성별 미정' };
const inGroup = (p, g) => !g || !!p.groups?.includes(g);

/* 파일 이름 "(전공)이름-나이-파트-전공.jpg" 을 읽는다 */
function parseFileName(file) {
  const base = file.replace(/\.[^.]+$/, '').normalize('NFC').trim();
  const notes = [...base.matchAll(/\(([^)]*)\)/g)].map(m => m[1]).filter(n => n !== '전공');
  const [name, age = '', part = ''] = base.replace(/\(.*?\)/g, '').split('-').map(s => s.trim());
  if (base.includes('전공')) notes.unshift('전공');
  return { name, age: /^\d{1,3}$/.test(age) ? age : '', part, memo: notes.join(', ') };
}

/* 사진 파일 목록을 인원에 반영한다. 같은 이름이라도 나이가 다르면 다른 사람. */
function importEntries(entries, renames = {}) {
  for (const p of state.people) if (renames[p.name] && p.team !== 'dan' && !p.groups?.length) p.name = renames[p.name];
  const order = Object.keys(GROUPS);
  let added = 0, updated = 0;
  [...entries].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group)).forEach((e, i) => {
    const info = parseFileName(e.file);
    if (!info.name) return;
    const daePart = Object.keys(DAE_PARTS).find(k => DAE_PARTS[k] === info.part) || '';
    const danPart = daePart ? '' : info.part;
    const team = e.group === '찬양단' ? 'dan' : 'dae';
    const same = p => p.name === info.name && (!daePart || !p.daePart || p.daePart === daePart);
    let p = state.people.find(x => same(x) && x.groups?.includes(e.group) && (!x.age || ageOf(x) === info.age))
      || state.people.find(x => same(x) && info.age && ageOf(x) === info.age)
      || state.people.find(x => x.name === info.name && !x.age && !x.groups?.length && (team === 'dan' || x.team !== 'dan'));   // 예전 기록은 파일의 파트를 따른다
    if (!p) {
      p = { id: uid() + i, name: info.name, gender: daePart ? (daePart === 'T' || daePart === 'B' ? 'M' : 'F') : e.gender || 'U', team, daePart: '', danPart: '', photo: '', memo: '', active: true };
      state.people.push(p); added++;
    } else updated++;
    if (info.age) { p.age = info.age; p.ageYear = thisYear(); } else p.age = p.age || '';
    p.groups = [...new Set([...(p.groups || []), e.group].filter(Boolean))];
    if (p.team !== team && p.team !== 'help') p.team = 'both';
    if (daePart) p.daePart = daePart;
    if (danPart) p.danPart = danPart;
    if (e.photo && (!p.photo || e.group !== '찬양단')) p.photo = e.photo;
    if (info.memo && !(p.memo || '').includes(info.memo)) p.memo = [p.memo, info.memo].filter(Boolean).join(', ');
  });
  return { added, updated };
}

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'data') Object.assign(n.dataset, v);
    else if (k === 'style') n.style.cssText = v;
    else n[k] = v;
  }
  n.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return n;
}
const btn = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });
const field = (label, input) => el('div', { className: 'field' }, el('label', { textContent: label }), input);
function select(options, value) {
  const s = el('select');
  for (const [v, t] of options) s.append(el('option', { value: v, textContent: t }));
  s.value = value;
  return s;
}

const dlg = $('#dlg');
const pageScroller = () => getComputedStyle($('#view')).overflowY === 'auto' ? $('#view') : document.scrollingElement;
/* 창을 열 때 첫 칸에 저절로 초점이 가면 휴대폰에서 목록·키보드가 바로 튀어나오므로, 창 자체에 둔다 */
function openDlg(...nodes) {
  const start = el('span', { tabIndex: -1, className: 'focusStart' });
  start.setAttribute('autofocus', '');
  dlg.replaceChildren(start, ...nodes);
  if (!dlg.open) dlg.showModal();
}
document.addEventListener('touchstart', () => { }, { passive: true });   // 아이폰에서도 누르는 느낌(:active)이 나오게
const closeDlg = () => dlg.close();

/* 시작 화면 걷기 / 오래 걸리는 작업 표시 */
const booted = () => document.body.classList.remove('booting');
function busy(message) {
  const b = $('#busy');
  b.hidden = !message;
  if (message) b.querySelector('span').textContent = message;
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidden = true, 2600);
}

/* ── 날짜·이름 ── */
function isoDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function nextSunday() { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return isoDate(d); }
const shortDate = iso => iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '';
const layoutTitle = l => `${shortDate(l.date)} ${l.name} 배치도`.trim();

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const initials = s => [...s].map(c => { const n = c.charCodeAt(0) - 0xAC00; return n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)] : c; }).join('');
const nameHit = (name, q) => !q || name.includes(q) || initials(name).includes(q);

/* ── 기본 배치 ── */
const slot = (p = null, k = 'seat') => ({ p, k });
function emptyDan() {
  const seats = n => Array.from({ length: n }, () => slot());
  const s3 = seats(8); s3[3].k = 'leader';
  const s2 = seats(9); s2[3].k = s2[4].k = 'gap';
  const s1 = seats(7); s1[4].k = 'gap';
  // start: 반 칸 단위 위치. 1·3단은 짝수(같은 세로줄), 2단은 홀수(엇갈림)
  return {
    date: nextSunday(), name: '주일 낮예배',
    steps: [{ on: true, start: -2, seats: s1 }, { on: true, start: -1, seats: s2 }, { on: true, start: 0, seats: s3 }, { on: false, start: 2, seats: seats(6) }]
  };
}
function emptyDae() {
  const zones = {};
  const fill = (r, from, to, z) => { for (let c = from; c <= to; c++) zones[`${r},${c - 1}`] = z; };
  fill(0, 1, 18, 'T'); fill(0, 19, 37, 'B');
  fill(1, 1, 14, 'T'); fill(1, 15, 23, 'S'); fill(1, 24, 32, 'A'); fill(1, 33, 38, 'B');
  for (let r = 2; r < 5; r++) { fill(r, 1, 22, 'S'); fill(r, 23, 38, 'A'); }
  return { date: nextSunday(), name: '기도회', cols: 38, rows: 5, cells: {}, zones, dividers: [14, 24] };
}

/* 처음 실행할 때의 찬양단 예시 */
function seed() {
  const s = { v: 2, people: [], current: { dan: emptyDan(), dae: emptyDae() }, saved: [], log: [] };
  const rows = [
    '남하나M 남두리M 여하나F 여두리F - 여세나F 여네오F',
    '남세나M 남네오M 여다솜F - - 여여울F 여아라F 남다섯M 남여섯M',
    '남일곱M 여보라F 여초롱F - 여나래F 여새봄F 남여덟M 남아홉M'
  ];
  rows.forEach((line, i) => line.split(' ').forEach((t, j) => {
    if (t === '-') return;
    const p = { id: uid() + i + j, name: t.slice(0, -1), gender: t.slice(-1), team: 'dan', danPart: '보컬', daePart: '', photo: '', memo: '', active: true };
    s.people.push(p);
    s.current.dan.steps[i].seats[j].p = p.id;
  }));
  return s;
}

/* ── 저장 ── */
let state;
const dbReady = new Promise((ok, no) => {
  const r = indexedDB.open('choir-seating', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function dbGet(key) {
  const req = (await dbReady).transaction('kv').objectStore('kv').get(key);
  return new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
}
async function save() {
  state.log = [];                  // 예전에 쌓인 내역도 비운다
  try {
    const tx = (await dbReady).transaction('kv', 'readwrite');
    tx.objectStore('kv').put(state, 'v2');
    tx.onabort = () => alert('저장하지 못했습니다. 기기 저장 공간을 확인해 주세요.');
    window.cloudChanged?.();
  } catch (e) { toast('이 브라우저에서는 저장할 수 없습니다'); }
}
async function load() {
  try {
    const found = await dbGet('v2');
    if (found) { state = found; return; }
    state = seed();
    // 첫 초안에서 등록한 대원이 있으면 그대로 가져온다
    const old = await dbGet('state');
    for (const m of old?.members || []) {
      state.people.push({ id: m.id, name: m.name, gender: 'SA'.includes(m.part) ? 'F' : 'M', team: 'dae', danPart: '', daePart: m.part, photo: m.photo || '', memo: '', active: true });
    }
    await save();
  } catch (e) { console.error(e); state = seed(); }
}

const person = id => state.people.find(p => p.id === id);
const inTeam = (p, tab) => p.team === tab || p.team === 'both' || p.team === 'help';   // 협조인원은 두 배치 모두에 세울 수 있다
function log() { }                 // 변경 내역은 남기지 않는다

/* ── 실행 취소 ── */
const past = [], future = [];
const snapshot = () => JSON.stringify(state.current);
const keyOf = type => { const { date, name } = state.current[type]; return { date, name }; };
const sameKey = (a, b) => a.date === b.date && a.name === b.name;
/* 날짜·모임명을 고친 것은 새 배치가 아니라 이름 바꾸기다. 저장 목록의 항목도 함께 옮긴다 (안 옮기면 복사본이 생긴다) */
function renameEntry(type, from, to) {
  const found = sameEntry(type, from);
  if (found && owns(found) && !sameEntry(type, to)) Object.assign(found.layout, to);
}

/* 배치를 바꾸는 모든 작업은 이 함수를 거친다 */
function change(tab, text, fn, loading = false) {
  const locked = !loading && lockedEntry(tab);             // 남이 저장한 배치는 고치지 않는다
  if (locked) { toast(lockText(locked)); return render(); }
  const before = snapshot(), was = keyOf(tab);
  fn();
  if (snapshot() === before) return;
  const renamed = !loading && !sameKey(was, keyOf(tab));      // loading 은 다른 배치를 여는 것
  if (renamed) renameEntry(tab, was, keyOf(tab));
  past.push({ tab, text, before, renamed });
  if (past.length > 100) past.shift();
  future.length = 0;
  log(tab, text);
  if (!loading) autoSave(tab);
  sel = null;                                              // 무언가 고치면 골랐던 것은 풀린다
  save(); render();
}
function timeTravel(from, to, label) {
  const step = from.pop();
  if (!step) return;
  to.push({ tab: step.tab, text: step.text, before: snapshot(), renamed: step.renamed });
  const was = keyOf(step.tab);
  state.current = JSON.parse(step.before);
  if (step.renamed) renameEntry(step.tab, was, keyOf(step.tab));
  log(step.tab, `${label}: ${step.text}`);
  sel = null;
  autoSave(step.tab);
  save(); render();
}
const undo = () => timeTravel(past, future, '실행 취소');
const redo = () => timeTravel(future, past, '다시 실행');

/* ── 백업 파일 검사: 모르는 값은 버리고 필요한 형태로 맞춘다 ── */
function validLayout(type, l) {
  if (!l || typeof l.date !== 'string' || typeof l.name !== 'string') return false;
  if (type === 'dan') return Array.isArray(l.steps) && l.steps.length === 4 &&
    l.steps.every(s => Number.isInteger(s.start) && Math.abs(s.start) <= 60 && Array.isArray(s.seats) && s.seats.length <= MAX_STEP_SEATS && s.seats.every(x => x && ['seat', 'gap', 'leader'].includes(x.k)));
  return Number.isInteger(l.cols) && l.cols >= 1 && l.cols <= 60 && Number.isInteger(l.rows) && l.rows >= 1 && l.rows <= 12 &&
    typeof l.cells === 'object' && typeof l.zones === 'object' && Array.isArray(l.dividers);
}
function validState(d) {
  return !!d && d.v === 2 && Array.isArray(d.people) && Array.isArray(d.saved) && Array.isArray(d.log) && (!d.tables || (Array.isArray(d.tables) && d.tables.every(t => typeof t.id === 'string' && typeof t.date === 'string' && Array.isArray(t.items)))) &&
    d.people.every(p => typeof p.id === 'string' && typeof p.name === 'string' && ['M', 'F', 'U'].includes(p.gender) && ['dan', 'dae', 'both', 'help'].includes(p.team) && (!p.photo || String(p.photo).startsWith('data:image/'))) &&
    validLayout('dan', d.current?.dan) && validLayout('dae', d.current?.dae) &&
    d.saved.every(s => typeof s.id === 'string' && ['dan', 'dae'].includes(s.type) && validLayout(s.type, s.layout));
}

function download(blob, filename) {
  const a = el('a', { href: URL.createObjectURL(blob), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
