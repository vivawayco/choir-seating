/* 찬양단 배치도 엑셀 양식 읽기: 시트 하나가 배치도 하나 */
const STAGE_MID = 7;    // 앱 새 배치의 가운데 위치. 칸 하나 = 반 자리

/* "43.12.27", "2026-12-27", "12/27", 엑셀 날짜 숫자를 모두 읽는다 */
function sheetDate(v) {
  if (typeof v === 'number' && v > 20000) { const d = XLSX.SSF.parse_date_code(v); return isoDate(new Date(d.y, d.m - 1, d.d)); }
  const n = String(v ?? '').match(/\d+/g)?.map(Number) || [];
  let [y, m, d] = n.length >= 3 ? n : [thisYear(), ...n];
  if (y < 100) y += y >= 40 ? 1983 : 2000;          // 43 = 2026년
  const date = new Date(y, m - 1, d);
  return m >= 1 && m <= 12 && date.getDate() === d ? isoDate(date) : '';
}
const fillOf = cell => {
  const rgb = cell?.s?.fgColor?.rgb;
  if (!rgb || cell.s.patternType === 'none') return null;
  return rgb.slice(-6).match(/../g).map(h => parseInt(h, 16));
};
/* 노랑·주황 칸 = 마이크싱어, 빨강 칸 = 리더 */
const isYellow = cell => { const c = fillOf(cell); return !!c && c[0] > 200 && c[1] > 140 && c[2] < 180; };
const isRed = cell => { const c = fillOf(cell); return !!c && c[0] > 170 && c[1] < 110 && c[2] < 110; };
const cleanName = v => String(v ?? '').replace(/[★☆*♣\s]/g, '').normalize('NFC');

/* 시트 → {date, name, rows:[[{col,name,mic}] 1~4단], clap, sides, note} . 비어 있으면 null */
function readStageSheet(ws) {
  if (!ws['!ref']) return null;
  const range = XLSX.utils.decode_range(ws['!ref']);
  const at = (r, c) => ws[XLSX.utils.encode_cell({ r, c })];
  const out = { date: '', rawDate: '', name: '', rows: [[], [], [], []], clap: [], sides: [], note: [] };
  let seenStep = false;
  for (let r = range.s.r; r <= range.e.r; r++) {
    const label = String(at(r, 0)?.v ?? '').replace(/\s/g, '');
    const cells = [];
    for (let c = 1; c <= Math.min(range.e.c, 40); c++) {
      const cell = at(r, c);
      const text = String(cell?.v ?? '').trim();
      if (text) cells.push({ col: c - 1, text, value: cell.v, mic: isYellow(cell), lead: isRed(cell) });
    }
    const step = label.match(/^([1-4])(단|층)$/);
    if (label === '날짜') { out.rawDate = cells[0]?.value ?? ''; out.date = sheetDate(out.rawDate); }
    else if (label === '모임명') out.name = (cells[0]?.text || '').slice(0, 40);
    else if (step) {
      seenStep = true;
      out.rows[step[1] - 1] = cells.map(x => ({ col: x.col, name: cleanName(x.text), mic: x.mic, lead: x.lead })).filter(x => x.name);
    } else if (label === '박수천사') {
      out.clap = cells.flatMap(x => x.text.split(/[,\/·]/).map(t => ({ col: x.col, name: cleanName(t), mic: x.mic }))).filter(x => x.name).slice(0, 2);
    } else if (!seenStep) out.sides.push(...cells.map(x => x.text).filter(t => t === '알파' || t === '오메가'));
    else if (label && cells.length) out.note.push(`${String(at(r, 0).v).trim()}: ${cells.map(x => x.text).join(' ')}`);
  }
  return out.rows.some(row => row.length) || out.clap.length ? out : null;
}

/* 같은 이름이 여러 명이면 찬양단 사람을 먼저 */
const findByName = name => {
  const hits = state.people.filter(p => cleanName(p.name) === name);
  return hits.find(p => inTeam(p, 'dan')) || hits.find(p => p.groups?.includes('찬양단')) || hits[0];
};

/* 읽은 시트를 앱의 무대 모양으로. idOf(name)가 빈 값이면 그 자리는 빈자리 */
function stageLayout(sheet, idOf) {
  const layout = emptyDan();
  layout.date = sheet.date;
  layout.name = sheet.name;
  const mic = new Set(), used = new Set();
  // 엑셀에서 어느 쪽에 적었든, 적힌 덩어리 전체의 가운데를 무대 가운데에 둔다 (단끼리의 어긋남은 그대로)
  const cols = sheet.rows.flat().map(x => x.col);
  const middle = cols.length ? Math.round((Math.min(...cols) + Math.max(...cols) + 2) / 2) : 10;
  layout.steps = layout.steps.map((blank, s) => {
    const row = sheet.rows[s];
    if (!row.length) return { ...blank, on: false, seats: blank.seats.map(() => slot()) };
    const seats = [];
    let next = row[0].col;                       // 다음 자리가 붙어서 시작할 위치
    for (const x of row) {
      let space = Math.max(0, x.col - next);
      while (space > 6 && seats.length < MAX_STEP_SEATS) { seats.push(slot(null, 'gap')); space -= 2; }
      if (seats.length >= MAX_STEP_SEATS) break;
      const leader = x.name === '리더';
      const id = leader ? null : idOf(x.name);
      const seat = slot(id && !used.has(id) ? id : null, leader || x.lead ? 'leader' : 'seat');
      if (seat.p) { used.add(seat.p); if (x.mic) mic.add(seat.p); }
      if (space) seat.sp = space;
      seats.push(seat);
      next += space + 2;
    }
    return { on: true, start: row[0].col - middle + STAGE_MID, seats };
  });
  // 박수천사: 두 명이면 왼쪽부터 알파·오메가, 한 명이면 적힌 쪽
  layout.clap = [null, null];
  sheet.clap.forEach((x, i) => {
    const id = idOf(x.name);
    if (!id || used.has(id)) return;
    used.add(id); if (x.mic) mic.add(id);
    layout.clap[sheet.clap.length > 1 ? i : x.col < middle ? 0 : 1] = id;
  });
  layout.mic = [...mic];
  layout.note = sheet.note.join('\n');
  layout.sides = [...new Set(sheet.sides)];
  return layout;
}

async function importStage(file) {
  if (!file) return;
  if (!window.XLSX) return alert('엑셀을 읽으려면 인터넷 연결이 필요합니다.');
  let sheets;
  busy('엑셀을 읽는 중…');
  try {
    const book = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellStyles: true });
    sheets = book.SheetNames.filter(n => !/^(작성|설명)/.test(n))
      .map(n => ({ tab: n, data: readStageSheet(book.Sheets[n]) })).filter(x => x.data);
  } catch (e) { return alert('파일을 읽지 못했습니다: ' + e.message); }
  finally { busy(); }
  if (!sheets.length) return alert('배치도 양식의 내용이 없습니다. [양식 받기]로 받은 파일에 1단~4단 이름을 적어 주세요.');
  const bad = sheets.filter(x => !x.data.date || !x.data.name);
  if (bad.length) return alert(`[${bad.map(x => x.tab).join(', ')}] 시트의 날짜와 모임명을 확인해 주세요.\n날짜 예) 2026-12-27 또는 43.12.27`);
  stagePreview(sheets.map(x => x.data));
}

/* 만들기 전에 무엇이 어떻게 들어가는지 보여 준다 */
function stagePreview(sheets) {
  const names = sheets.flatMap(s => [...s.rows.flat(), ...s.clap].map(x => x.name)).filter(n => n !== '리더');
  const unknown = [...new Set(names.filter(n => !findByName(n)))];
  const register = el('input', { type: 'checkbox', checked: true });
  const lines = sheets.map(s => {
    const row = [...s.rows.flat(), ...s.clap].filter(x => x.name !== '리더');
    const same = sameEntry('dan', s);
    const twice = [...new Set(row.map(x => x.name).filter((n, i, all) => all.indexOf(n) !== i))];
    return el('div', { className: 'importRow' },
      el('b', { textContent: `${dayLabel(s.date)} · ${s.name}` }),
      el('span', { textContent: `${row.length}명 · 마이크 ${row.filter(x => x.mic).length}명 · 리더 ${row.filter(x => x.lead).length}명` }),
      same ? el('em', { textContent: owns(same) ? '같은 날짜·모임명이 있어 덮어씁니다' : `${ownerName(same)} 님이 저장한 배치라 건너뜁니다` }) : null,
      twice.length ? el('em', { textContent: `두 번 적힌 이름은 처음 자리만: ${twice.join(', ')}` }) : null);
  });
  const make = () => {
    const todo = sheets.filter(s => { const same = sameEntry('dan', s); return !same || owns(same); });
    if (!todo.length) return toast('만들 수 있는 배치가 없습니다');
    const added = new Map();
    const idOf = name => {
      const p = findByName(name);
      if (p) return p.id;
      if (!register.checked) return null;
      if (!added.has(name)) {
        const person = { id: uid(), name, gender: 'U', team: 'dan', danPart: '보컬', daePart: '', photo: '', memo: '', active: true };
        state.people.push(person); added.set(name, person.id);
      }
      return added.get(name);
    };
    const layouts = todo.map(s => stageLayout(s, idOf));
    layouts.forEach(l => { store('dan', l); log('dan', `엑셀로 만들기: ${layoutTitle(l)}`); });
    closeDlg();
    state.current.dan = structuredClone(layouts[0]);
    past.length = future.length = 0;
    save(); openEditor('dan');
    toast(layouts.length > 1 ? `배치도 ${layouts.length}개를 저장했습니다` : `저장했습니다: ${layoutTitle(layouts[0])}`);
  };
  openDlg(el('h2', { textContent: '엑셀로 배치도 만들기' }), ...lines,
    unknown.length ? el('div', { className: 'importRow' }, el('em', { textContent: `등록되지 않은 이름 ${unknown.length}명: ${unknown.join(', ')}` }),
      el('label', {}, register, ' 인원 관리에 새로 등록하고 배치')) : null,
    el('div', { className: 'actions' }, btn('취소', closeDlg), btn('배치도 만들기', make, 'primary')));
}

/* 저장 목록 위의 버튼 */
function excelTools() {
  const file = el('input', { type: 'file', accept: '.xlsx', hidden: true });
  file.onchange = () => { importStage(file.files[0]); file.value = ''; };
  return el('div', { className: 'excelTools' },
    btn('엑셀로 만들기', () => file.click()),
    el('a', { href: 'dan-template.xlsx', download: '찬양단_배치도_양식.xlsx', textContent: '양식 받기' }),
    file);
}
