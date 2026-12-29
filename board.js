/* 찬양단·찬양대 배치 화면: 그리기, 끌어 놓기, 두 번 눌러 바꾸기, 출력 */
let tab = 'dan';
let sel = null;                 // {pid} 인원 목록에서 고른 사람 | {ref} 고른 자리
let paint = null;               // 구역 색칠: null 또는 'T'|'B'|'S'|'A'|'none'
let paintAnchor = null;
let insertMode = false;
let search = '';

/* ── 자리 다루기 (두 배치 공통) ── */
const cur = () => state.current[tab];
const CLAP = ['알파 박수천사', '오메가 박수천사'];     // 찬양단 1단 앞의 두 자리: 'c:0', 'c:1'
const isClap = ref => ref.startsWith('c:');
function getAt(ref) {
  if (tab === 'dae') return cur().cells[ref] || null;
  if (isClap(ref)) return cur().clap?.[ref.slice(2)] || null;
  const [s, i] = ref.split(':').map(Number);
  return cur().steps[s].seats[i].p;
}
function setAt(ref, pid) {
  if (tab === 'dae') { if (pid) cur().cells[ref] = pid; else delete cur().cells[ref]; return; }
  if (isClap(ref)) { const clap = [...(cur().clap || [null, null])]; clap[ref.slice(2)] = pid || null; cur().clap = clap; return; }
  const [s, i] = ref.split(':').map(Number);
  cur().steps[s].seats[i].p = pid || null;
}
const slotOf = ref => { const [s, i] = ref.split(':').map(Number); return cur().steps[s].seats[i]; };
const isBlocked = ref => tab === 'dan' && !isClap(ref) && (slotOf(ref).k === 'gap' || !cur().steps[ref.split(':')[0]].on);
function allRefs() {
  if (tab === 'dae') return Object.keys(cur().cells);
  return [...cur().steps.flatMap((st, s) => st.on ? st.seats.map((_, i) => `${s}:${i}`) : []), 'c:0', 'c:1'];
}
const placedIds = () => new Set(allRefs().map(getAt).filter(id => id && person(id)));
function refName(ref) {
  if (tab === 'dae') { const [r, c] = ref.split(',').map(Number); return `${r + 1}번째 줄 ${c + 1}번 칸`; }
  if (isClap(ref)) return CLAP[ref.slice(2)];
  const [s, i] = ref.split(':').map(Number);
  return `${s + 1}단 ${i + 1}번`;
}
const pname = id => person(id)?.name || '빈자리';

/* 같은 줄에서 옆 사람들을 한 칸씩 밀고 끼워 넣는다 */
function insertAt(ref, pid, fromRef) {
  const [r, c] = ref.split(',').map(Number);
  const l = cur();
  if (fromRef) delete l.cells[fromRef];
  const at = i => `${r},${i}`;
  let end = c; while (end < l.cols && l.cells[at(end)]) end++;
  if (end < l.cols) { for (let i = end; i > c; i--) l.cells[at(i)] = l.cells[at(i - 1)]; l.cells[at(c)] = pid; return true; }
  let start = c; while (start >= 0 && l.cells[at(start)]) start--;
  if (start >= 0) { for (let i = start; i < c; i++) l.cells[at(i)] = l.cells[at(i + 1)]; l.cells[at(c)] = pid; return true; }
  return false;
}

/* 사람(pid) 또는 자리(ref)를 목적지 자리에 놓는다 */
function moveTo(src, to) {
  if (isBlocked(to)) { toast('비움 자리입니다. 자리를 눌러 종류를 바꿀 수 있어요.'); return; }
  const pid = src.pid || getAt(src.ref);
  if (!pid || src.ref === to) return;
  const other = getAt(to);
  if (insertMode && tab === 'dae' && other) {
    const before = JSON.stringify(cur().cells);
    change(tab, `${pname(pid)} ${refName(to)}에 끼워넣기`, () => {
      if (!insertAt(to, pid, src.ref)) { cur().cells = JSON.parse(before); toast('이 줄에는 빈칸이 없습니다'); }
    });
    return;
  }
  const text = other ? (src.ref ? `${pname(pid)} ↔ ${pname(other)} 교체` : `${pname(other)} → ${pname(pid)}(으)로 교체`)
    : `${pname(pid)} ${refName(to)}(으)로 ${src.ref ? '이동' : '배치'}`;
  change(tab, text, () => {
    if (src.ref) setAt(src.ref, other);
    setAt(to, pid);
  });
}
function removeFrom(ref) {
  const id = getAt(ref);
  if (id) change(tab, `${pname(id)} 자리에서 빼기`, () => setAt(ref, null));
}

/* 자리를 눌렀을 때 */
function tapSlot(ref) {
  if (paint) return;
  if (sel?.done) { const same = sel.ref === ref; sel = null; if (same) return render(); render(); }
  if (sel) {
    const src = sel;
    if (lockedEntry(tab)) { sel = src.ref !== ref && getAt(ref) && person(getAt(ref)) ? { ref } : null; return render(); }
    if (src.ref === ref) { sel = null; return render(); }
    if (isBlocked(ref)) return toast('비움 자리입니다');
    sel = null; moveTo(src, ref); render();
  } else if (getAt(ref) && person(getAt(ref))) { sel = { ref }; render(); }
  else picker(ref);
}
function tapPool(pid) {
  if (lockedEntry(tab)) return toast(lockText(lockedEntry(tab)));
  if (sel?.ref && !sel.done && getAt(sel.ref)) { const to = sel.ref; sel = null; moveTo({ pid }, to); }
  else sel = sel?.pid === pid ? null : { pid };
  render();
}

/* 빈 자리를 눌렀을 때: 검색해서 고르기 + 자리 종류 바꾸기 */
function picker(ref) {
  if (lockedEntry(tab)) return toast(lockText(lockedEntry(tab)));
  const placed = placedIds();
  const q = el('input', { type: 'search', placeholder: '이름 · 초성 검색', style: 'width:100%' });
  const list = el('div', { className: 'picklist' });
  const found = () => state.people.filter(p => inTeam(p, tab) && inGroup(p, poolFilter.group) && p.active && !placed.has(p.id) && nameHit(p.name, q.value.trim()))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const choose = p => { closeDlg(); moveTo({ pid: p.id }, ref); };
  const draw = () => list.replaceChildren(...found().map(p => personItem(p, () => choose(p))),
    ...(found().length ? [] : [el('p', { className: 'muted', textContent: '고를 수 있는 사람이 없습니다.' })]));
  q.oninput = draw;
  const group = select([['', '팀 전체'], ...Object.entries(GROUPS)], poolFilter.group);
  group.style.cssText = 'width:100%;margin-bottom:6px';
  group.onchange = () => { poolFilter.group = group.value; draw(); };
  q.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && found()[0]) choose(found()[0]); };
  draw();
  const kinds = tab === 'dan' && !isClap(ref) ? [['seat', '일반 자리'], ['leader', '리더 자리'], ['gap', '비움 자리']]
    .filter(([k]) => k !== slotOf(ref).k)
    .map(([k, t]) => btn(t + '로', () => { closeDlg(); change(tab, `${refName(ref)} ${t}로 변경`, () => { slotOf(ref).k = k; if (k === 'gap') slotOf(ref).p = null; }); })) : [];
  const gap = tab === 'dan' && !isClap(ref) && slotOf(ref).k === 'gap';
  openDlg(el('h2', { textContent: refName(ref) }), gap ? el('p', { textContent: '비움 자리입니다.' }) : el('div', {}, group, q, list),
    el('div', { className: 'actions' }, kinds, btn('닫기', closeDlg)));
}

/* ── 사람 표시 ── */
const thumb = (p, cls = 'ph') => p.photo ? el('img', { className: cls, src: p.photo, alt: '' }) : el('span', { className: cls });
const partText = (p, t = tab) => t === 'dae' ? (DAE_PARTS[p.daePart] || '') : (p.danPart || '');
function personItem(p, onclick, drag = false) {
  return el('button', { type: 'button', className: 'person' + (sel?.pid === p.id ? ' sel' : ''), onclick, style: `--c:${GENDER_COLOR[p.gender]}`, data: drag ? { drag: '1', pid: p.id } : {} },
    thumb(p), el('b', { textContent: p.name }), el('small', { textContent: [ageOf(p), partText(p)].filter(Boolean).join(' · ') }));
}

/* ── 찬양단 무대 ── */
/* 계단의 윗면(사다리꼴). 사진 저장에도 그대로 나오도록 SVG에 색을 직접 적는다 */
function tread(ratio, color) {
  const inset = Math.max(0, (1 - ratio) * 50);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), shape = document.createElementNS(ns, 'polygon');
  svg.setAttribute('class', 'tread'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none');
  shape.setAttribute('points', `${inset},0 ${100 - inset},0 100,100 0,100`);
  shape.setAttribute('style', `fill:${color};stroke:none`);
  svg.append(shape);
  return svg;
}
/* 이 자리 왼쪽의 여백 (반 칸 단위) */
function spaceSeat(ref, d) {
  const sp = Math.max(0, Math.min(6, (slotOf(ref).sp || 0) + d));
  if (sp === (slotOf(ref).sp || 0)) return;
  const kept = sel?.ref;
  change('dan', `${Number(ref.split(':')[0]) + 1}단 간격 ${d > 0 ? '넓힘' : '좁힘'}`, () => slotOf(ref).sp = sp);
  // 간격은 여러 번 누르므로 조절판은 남기되, 다른 자리를 누르면 바꾸지 않고 새로 고른다
  if (kept) { sel = { ref: kept, done: true }; render(); }
}

const SEAT_GAP = .3;   // 자리 폭에서 사람 사이로 비워 두는 비율 (한 사람만 더 띄우려면 이름을 눌러 조절)
function danSheet(l, live) {
  const phone = live && isTouchLayout();   // 휴대폰: 같은 모양, 단을 누르면 아래 조절판의 대상이 바뀐다
  const sheet = el('div', { className: phone ? 'sheet mini' : 'sheet' });
  if (!live) sheet.classList.add('report');
  const wrap = el('div', { className: 'stageWrap' });
  const used = l.steps.some(s => s.on) ? l.steps.filter(s => s.on) : l.steps;   // 비운 단은 가운데 계산에서 뺀다
  const min = Math.min(...used.map(s => s.start));
  const end = Math.max(...used.map(s => s.start + s.seats.reduce((sum, seat) => sum + 2 + (seat.sp || 0), 0)));
  const span = Math.max(end - min, 18);
  const pad = (span - (end - min)) / 2;
  // 이름 세 글자가 이름표 안에 들어가는 글자 크기
  wrap.append(el('div', { className: 'screen', textContent: '무대 · 스크린' }));
  if (l.sides?.length) wrap.append(el('div', { className: 'sides' }, l.sides.map(t => el('span', { textContent: t }))));
  // 앞에서 본 계단: 위(4단)로 갈수록 좁아지고, 단끼리 붙어 있다
  const stairs = el('div', { className: 'stairs' });
  const widths = phone ? [100, 97, 94, 91] : [100, 94, 88, 82];
  const [from, band] = phone ? [5, 90] : [10, 80];   // 모든 단이 같은 가로 좌표를 써야 세로줄이 맞는다
  // 이름표 폭(무대 폭의 %)과, 이름 세 글자가 그 안에 들어가는 글자 크기
  const pillWidth = band * 2 / span * (1 - SEAT_GAP);
  wrap.style.setProperty('--fs', Math.min(phone ? 3.8 : 1.7, pillWidth / 2.95).toFixed(2) + 'cqw');
  for (let s = 3; s >= 0; s--) {
    const st = l.steps[s];
    const focus = phone && s === stepSel;
    const width = widths[s];
    const left = x => ((from + band * x / span) - (100 - width) / 2) / width * 100;
    const step = el('div', { className: `step s${s + 1}` + (st.on ? '' : ' off') + (focus ? ' focus' : ''), style: `width:${width}%` },
      tread((widths[s + 1] ?? width * .94) / width, !st.on ? '#f1f4f7' : focus ? '#cfdefd' : ['#f1f5f9', '#e9f0f6', '#e1eaf3', '#dae5f0'][s]),
      el('div', { className: 'riser', textContent: `${s + 1}단` + (st.on ? '' : ' · 비움') }));
    if (phone) step.onclick = e => { if (!e.target.closest('.pill')) { stepSel = s; sel = null; render(); } };
    let x = st.start - min + pad;
    if (st.on) st.seats.forEach((seat, i) => {
      const ref = `${s}:${i}`;
      const p = seat.p && person(seat.p);
      const lead = seat.k === 'leader';
      x += seat.sp || 0;
      const at = x;
      x += 2;
      const gap = seat.k === 'gap';
      const node = el(live ? 'button' : 'div', {
        className: 'pill ' + (gap ? 'gap' : p || lead ? 'filled' : 'empty') + (p && l.mic?.includes(p.id) ? ' mic' : '') + (live && sel?.ref === ref ? ' sel' : ''),
        textContent: gap ? (live ? '비움' : '') : p ? p.name : lead ? '리더' : '',
        style: `left:${left(at) + (band * 2 / span - pillWidth) / 2 / width * 100}%;width:${pillWidth / width * 100}%;` + (lead ? '--c:var(--lead)' : p ? '--c:var(--male)' : '') + (!live && gap ? ';visibility:hidden' : '')
      });
      if (live) {
        node.dataset.slot = ref;
        if (p) { node.dataset.drag = '1'; if (nameHit(p.name, search) && search) node.classList.add('flash'); }
        node.onclick = () => tapSlot(ref);
      }
      step.append(node);
    });
    stairs.append(step);
  }
  wrap.append(stairs);
  // 박수천사: 1단 앞, 알파 쪽 가운데와 오메가 쪽 가운데
  if (live || l.clap?.some(id => id && person(id))) wrap.append(el('div', { className: 'claps' }, el('small', { textContent: '박수천사' }), CLAP.map((title, i) => {
    const ref = `c:${i}`;
    const p = l.clap?.[i] && person(l.clap[i]);
    const node = el(live ? 'button' : 'div', {
      className: 'pill ' + (p ? 'filled' : 'empty') + (live && sel?.ref === ref ? ' sel' : ''),
      textContent: p ? p.name : '',
      style: `left:${25 + 50 * i - pillWidth / 2}%;width:${pillWidth}%;` + (p ? '--c:var(--male)' : live ? '' : 'visibility:hidden')
    });
    if (live) {
      node.setAttribute('aria-label', p ? `${title} ${p.name}` : title);
      node.dataset.slot = ref;
      if (p) { node.dataset.drag = '1'; if (nameHit(p.name, search) && search) node.classList.add('flash'); }
      node.onclick = () => tapSlot(ref);
    }
    return node;
  })));
  const dot = (c, t) => el('span', {}, el('i', { style: `background:${c};width:22px` }), t);
  wrap.append(el('div', { className: 'legend' }, dot('var(--male)', '찬양단'), dot('var(--lead)', '리더'), l.mic?.length ? dot('var(--mic)', '마이크싱어') : null),
    el('div', { className: 'audience', textContent: '▼ 관객석(정면) ▼' }));
  sheet.append(wrap);
  return sheet;
}

function stepSettings() {
  return el('div', { className: 'stepset' }, cur().steps.map((st, s) => {
    const name = `${s + 1}단`;
    const on = el('input', { type: 'checkbox', checked: st.on });
    on.onchange = () => change('dan', `${name} ${on.checked ? '사용' : '비움'}`, () => {
      const x = cur().steps[s]; x.on = on.checked;
      if (!x.on) x.seats.forEach(seat => seat.p = null);
    });
    const count = d => change('dan', `${name} 인원수 ${d > 0 ? '늘림' : '줄임'}`, () => {
      const seats = cur().steps[s].seats;
      if (d > 0 && seats.length < MAX_STEP_SEATS) seats.push(slot());
      if (d < 0 && seats.length > 1) seats.pop();
    });
    const nudge = d => change('dan', `${name} 위치 이동`, () => { const x = cur().steps[s]; x.start = Math.max(-20, Math.min(20, x.start + d)); });
    return el('div', {}, el('label', {}, on, ` ${name}`), btn('−', () => count(-1)), `${st.seats.filter(x => x.k !== 'gap').length}명`, btn('＋', () => count(1)),
      btn('◀', () => nudge(-1)), btn('▶', () => nudge(1)));
  }));
}

/* ── 찬양대 격자 ── */
const midCol = l => Math.floor(l.cols / 2);                       // 이 칸부터 오른쪽
const fromMid = (l, c) => c < midCol(l) ? midCol(l) - c : c - midCol(l) + 1;

function daeGrid(l, live, view) {
  const { r0, r1, c0, c1 } = view || { r0: 0, r1: l.rows - 1, c0: 0, c1: l.cols - 1 };   // view: 일부만 그릴 때
  const g = el('div', { className: 'dae', style: `grid-template-columns:${live ? 'auto ' : ''}repeat(${c1 - c0 + 1},var(--cw))` });
  const edge = c => (c === c0 ? ' first' : '') + (l.dividers.includes(c + 1) ? ' div' : '') + (c + 1 === midCol(l) ? ' mid' : '');
  for (let r = r0; r <= r1; r++) {
    if (live) g.append(el('div', { className: 'rowtool' }, btn('◀', () => shiftRow(r, -1)), btn('▶', () => shiftRow(r, 1))));
    for (let c = c0; c <= c1; c++) {
      const ref = `${r},${c}`;
      const p = l.cells[ref] && person(l.cells[ref]);
      const node = el('div', { className: 'cell' + edge(c) + (r === r0 ? ' top' : '') + (live && sel?.ref === ref ? ' sel' : ''), style: l.zones[ref] ? `background:${ZONES[l.zones[ref]]?.[1] || '#fff'}` : '' });
      if (p) {
        node.append(p.photo ? el('img', { className: 'ph', src: p.photo, alt: '' })
          : el('span', { className: 'ph', textContent: p.name.slice(-2), style: `background:${GENDER_COLOR[p.gender]}` }),
          el('span', { className: 'nm', textContent: p.name }));
      }
      if (live) {
        node.dataset.slot = ref;
        node.tabIndex = 0;
        if (paint) node.dataset.drag = '1';
        else if (p) node.dataset.drag = '1';
        if (p && search && nameHit(p.name, search)) node.classList.add('flash');
        node.onclick = () => paint ? paintTap(ref) : tapSlot(ref);
        node.onkeydown = e => { if (e.key === 'Enter') node.click(); };
      }
      g.append(node);
    }
  }
  if (live) g.append(el('div', { className: 'rowtool' }));
  for (let c = c0; c <= c1; c++) g.append(el('div', { className: 'colno' + edge(c), textContent: fromMid(l, c) }));
  return g;
}

function shiftRow(r, d) {
  const l = cur();
  const cols = Object.keys(l.cells).filter(k => k.startsWith(r + ',')).map(k => Number(k.split(',')[1]));
  if (!cols.length) return toast('이 줄에는 사람이 없습니다');
  if (cols.some(c => c + d < 0 || c + d >= l.cols)) return toast('더 밀 수 없습니다');
  sel = null;
  change('dae', `${r + 1}번째 줄 ${d < 0 ? '왼쪽' : '오른쪽'}으로 밀기`, () => {
    const moved = cols.map(c => [c, cur().cells[`${r},${c}`]]);
    cols.forEach(c => delete cur().cells[`${r},${c}`]);
    moved.forEach(([c, id]) => cur().cells[`${r},${c + d}`] = id);
  });
}

/* 구역 색칠 */
function rect(a, b) {
  const [r1, c1] = a.split(',').map(Number), [r2, c2] = b.split(',').map(Number);
  const out = [];
  for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++)
    for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) out.push(`${r},${c}`);
  return out;
}
const preview = refs => document.querySelectorAll('.cell[data-slot]').forEach(n => n.classList.toggle('painting', refs.includes(n.dataset.slot)));
function applyPaint(refs) {
  paintAnchor = null;
  const name = paint === 'none' ? '지움' : ZONES[paint][0];
  change('dae', `구역 색 ${name} (${refs.length}칸)`, () => refs.forEach(k => { if (paint === 'none') delete cur().zones[k]; else cur().zones[k] = paint; }));
  preview([]);
}
function paintTap(ref) {
  if (paintAnchor) return applyPaint(rect(paintAnchor, ref));
  paintAnchor = ref; preview([ref]);
  toast('반대쪽 끝 칸을 누르세요 (같은 칸을 다시 누르면 한 칸만)');
}

/* ── 끌어 놓기: 마우스는 바로, 손가락은 길게 눌러서 (짧게 밀면 화면 스크롤) ── */
let drag = null, swallowClick = false;
function startDrag() {
  drag.active = true;
  if (!drag.paint) {
    const id = drag.src.pid || getAt(drag.src.ref);
    drag.ghost = el('div', { className: 'ghost', textContent: pname(id) });
    document.body.append(drag.ghost);
  }
  if (drag.touch) navigator.vibrate?.(30);
  moveDrag(drag.x, drag.y);
}
function targetAt(x, y) {
  const hit = document.elementFromPoint(x, y);
  return { slot: hit?.closest('[data-slot]'), pool: hit?.closest('.pool') };
}
function moveDrag(x, y) {
  const { slot, pool } = targetAt(x, y);
  if (drag.paint) { if (slot) { drag.to = slot.dataset.slot; preview(rect(drag.src.ref, drag.to)); } }
  else {
    drag.ghost.style.left = x + 'px'; drag.ghost.style.top = y + 'px';
    document.querySelectorAll('.drop').forEach(n => n.classList.remove('drop'));
    (slot || (drag.src.ref && pool))?.classList.add('drop');
  }
}
/* 화면이나 격자 가장자리로 끌고 가면 자동으로 스크롤 */
setInterval(() => {
  if (!drag?.active) return;
  const { x, y } = drag;
  if (targetAt(x, y).pool) return;
  const grid = $('.gridScroll');
  if (grid) {
    const b = grid.getBoundingClientRect();
    if (y > b.top && y < b.bottom) grid.scrollLeft += x > b.right - 40 ? 14 : x < b.left + 60 ? -14 : 0;
    grid.scrollTop += y > b.bottom - 30 && y < b.bottom ? 10 : y < b.top + 30 && y > b.top ? -10 : 0;
  }
  if (y < 110) pageScroller().scrollTop -= 10; else if (y > innerHeight - 40) pageScroller().scrollTop += 10;
  moveDrag(x, y);
}, 30);
function endDrag(commit) {
  if (!drag) return;
  const d = drag; drag = null;
  clearTimeout(d.timer);
  d.ghost?.remove();
  document.querySelectorAll('.drop').forEach(n => n.classList.remove('drop'));
  if (!d.active) return;
  swallowClick = true; setTimeout(() => swallowClick = false, 80);
  if (d.paint) { if (commit && d.to && d.to !== d.src.ref) applyPaint(rect(d.src.ref, d.to)); else preview([]); return; }
  if (!commit) return;
  const { slot, pool } = targetAt(d.x, d.y);
  sel = null;
  if (slot) moveTo(d.src, slot.dataset.slot);
  else if (pool && d.src.ref) removeFrom(d.src.ref);
  render();
}
document.addEventListener('pointerdown', e => {
  const node = e.target.closest('[data-drag]');
  if (!node || e.button > 0 || lockedEntry(tab)) return;
  const src = node.dataset.pid ? { pid: node.dataset.pid } : { ref: node.dataset.slot };
  drag = { src, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, touch: e.pointerType !== 'mouse', id: e.pointerId, paint: !!paint && !!node.dataset.slot };
  if (drag.touch) drag.timer = setTimeout(startDrag, 260);
});
document.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  drag.x = e.clientX; drag.y = e.clientY;
  if (drag.active) return moveDrag(e.clientX, e.clientY);
  const far = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
  if (drag.touch) { if (far > 10) endDrag(false); }      // 스크롤하려는 손짓
  else if (far > 5) startDrag();
});
document.addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) endDrag(true); });
document.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) endDrag(false); });
document.addEventListener('touchmove', e => { if (drag?.active) e.preventDefault(); }, { passive: false });
/* 자리·조절판이 아닌 곳을 누르면 선택을 푼다. 화면은 다시 그리지 않는다 (입력 중인 칸이 유지되게) */
function deselect() {
  sel = null;
  $('#selbar').hidden = true;
  const panel = $('.phone > .panel');
  if (panel) panel.style.visibility = '';
  document.querySelectorAll('.sel').forEach(n => n.classList.remove('sel'));
}
document.addEventListener('click', e => {
  if (sel && !e.target.closest('[data-slot], [data-pid], #selbar, #dlg')) deselect();
}, true);
document.addEventListener('contextmenu', e => { if (e.target.closest('[data-drag]')) e.preventDefault(); });
document.addEventListener('dragstart', e => e.preventDefault());
document.addEventListener('click', e => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); swallowClick = false; } }, true);

/* ── 출력 ── */
/* 지금 격자 화면에 보이는 칸의 범위 (칸의 가운데가 보이면 포함) */
function visibleRange() {
  const scroller = $('.gridScroll');
  if (!scroller) return null;
  const box = scroller.getBoundingClientRect();
  const left = box.left + (scroller.querySelector('.rowtool')?.offsetWidth || 0);   // 왼쪽 화살표 칸에 가린 곳은 제외
  const seen = [...scroller.querySelectorAll('.cell[data-slot]')].filter(n => {
    const b = n.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    return x > left && x < box.right && y > box.top && y < box.bottom;
  }).map(n => n.dataset.slot.split(',').map(Number));
  if (!seen.length) return null;
  const rows = seen.map(s => s[0]), cols = seen.map(s => s[1]);
  return { r0: Math.min(...rows), r1: Math.max(...rows), c0: Math.min(...cols), c1: Math.max(...cols) };
}
const sideText = (l, v) => `왼쪽 ${Math.max(0, midCol(l) - v.c0)}줄 · 오른쪽 ${Math.max(0, v.c1 + 1 - midCol(l))}줄`;
function printable(view) {
  const l = cur();
  const box = el('div', {}, el('h1', { textContent: `${layoutTitle(l)}` }),
    el('p', { textContent: `${l.date} · ${tab === 'dan' ? '찬양단' : '찬양대'}` + (view ? ` · 가운데에서 ${sideText(l, view)}` : ''), style: 'text-align:center;margin:-8px 0 12px;color:#6a7787' }));
  if (tab === 'dan') box.append(danSheet(l, false));
  else box.append(daeGrid(l, false, view), zoneLegend(l));
  if (l.note) box.append(el('p', { className: 'noteOut', textContent: l.note }));
  return box;
}
async function capture(view) {
  if (!window.html2canvas) throw new Error('인터넷 연결이 필요합니다');
  const box = printable(view); box.className = 'exportRoot' + (view ? ' part' : '');
  document.body.append(box);
  try {
    await document.fonts.ready;
    await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => { })));
    // 휴대폰(특히 아이폰)은 그림이 너무 크면 만들지 못하므로 넓이를 제한
    const scale = Math.min(view ? 3 : 1.5, Math.sqrt(12e6 / (box.scrollWidth * box.scrollHeight)));
    return await html2canvas(box, { scale, backgroundColor: '#ffffff', windowWidth: Math.max(1600, box.scrollWidth) });   // 일부만이면 더 크게 뽑는다
  } finally { box.remove(); }
}
const fileBase = () => `${cur().date}_${cur().name}_${tab === 'dan' ? '찬양단' : '찬양대'}`.replace(/[\\/:*?"<>|]/g, '-');
/* 휴대폰은 갤러리에 넣을 수 있는 창, 컴퓨터는 다운로드 */
async function deliver(canvas, name) {
  const blob = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', .92));
  if (!blob) throw new Error('이미지가 너무 큽니다');
  if (matchMedia('(pointer: coarse)').matches) photoDialog(blob, name, canvas.toDataURL('image/jpeg', .92)); else download(blob, name);
}
async function saveImage(part) {
  const phone = matchMedia('(pointer: coarse)').matches;
  try {
    busy('이미지를 만드는 중…');
    await new Promise(ok => setTimeout(ok, 30));      // 표시가 먼저 그려지게
    const view = part ? visibleRange() : null;
    if (part && !view) return toast('배치도가 화면에 보이게 한 뒤 눌러 주세요');
    const name = fileBase() + (view ? `_${sideText(cur(), view)}` : '') + '.jpg';
    await deliver(await capture(view), name);
  } catch (e) { alert('이미지를 만들지 못했습니다: ' + e.message); }
  finally { busy(); }
}

/* 휴대폰: 웹은 사진 앱에 몰래 넣을 수 없어서, 공유 창의 '이미지 저장'을 거친다.
   공유 창은 버튼을 누른 직후에만 열리므로 이미지를 먼저 만들고 버튼을 보여 준다. */
function photoDialog(blob, name, src) {
  const file = new File([blob], name, { type: 'image/jpeg' });
  const url = src;                          // data 주소라야 길게 눌러 저장이 잘 된다
  const inApp = /KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(inapp| Line\//i.test(navigator.userAgent);
  const kakao = /KAKAOTALK/i.test(navigator.userAgent);
  const canShare = !!navigator.canShare?.({ files: [file] });
  const share = async () => {
    try { await navigator.share({ files: [file] }); closeDlg(); }
    catch (e) { if (e.name !== 'AbortError') toast('공유 창을 열지 못했습니다. 그림을 길게 눌러 저장해 주세요.'); }
  };
  openDlg(...[el('h2', { textContent: '이미지 저장' }),
    el('img', { src: url, alt: '배치도 이미지', className: 'shot' }),
    el('p', { className: 'muted', textContent: canShare
      ? "[사진 앱에 저장]을 누른 뒤 '이미지 저장'이나 갤러리를 고르세요. 그림을 길게 눌러도 저장할 수 있습니다."
      : '그림을 길게 눌러 저장해 주세요.' }),
    inApp ? el('p', { className: 'muted', textContent: '카카오톡 등 앱 안의 화면에서는 저장이 막힐 수 있습니다. 크롬이나 사파리에서 열어 주세요.' }) : null,
    el('div', { className: 'actions' }, btn('닫기', closeDlg),
      kakao ? btn('크롬·사파리로 열기', () => location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href)) : null, btn('파일로 내려받기', () => download(blob, name)),
      canShare ? btn('사진 앱에 저장', share, 'primary') : null)].filter(Boolean));
}
async function savePdf() {
  try {
    if (!window.jspdf) throw new Error('인터넷 연결이 필요합니다');
    busy('PDF를 만드는 중…');
    const c = await capture();
    const pdf = new jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const k = Math.min(281 / c.width, 194 / c.height);
    pdf.addImage(c.toDataURL('image/jpeg', .93), 'JPEG', (297 - c.width * k) / 2, (210 - c.height * k) / 2, c.width * k, c.height * k);
    pdf.save(fileBase() + '.pdf');
  } catch (e) { alert('PDF를 만들지 못했습니다: ' + e.message); }
  finally { busy(); }
}
function fillPrintArea() {
  if (tab !== 'dan' && tab !== 'dae') return;
  const area = $('#printArea');
  const box = printable();
  area.replaceChildren(box);
  area.style.cssText = 'display:block;position:fixed;left:-20000px;top:0;width:max-content;zoom:1';
  const zoom = Math.min(1, 1040 / box.scrollWidth, 700 / box.scrollHeight);
  area.style.cssText = `zoom:${zoom}`;
}
window.addEventListener('beforeprint', fillPrintArea);

function zoneLegend(l) {
  const used = new Set(Object.values(l.zones));
  return el('div', { className: 'legend' }, Object.entries(ZONES).filter(([k]) => used.has(k)).map(([, [name, color]]) => el('span', {}, el('i', { style: `background:${color};width:22px` }), name)));
}
