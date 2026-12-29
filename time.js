/* 타임테이블: 걸리는 분만 넣으면 시각이 이어지고, 리허설·예배는 시각을 고정한다 */
let openTableId = null;

/* 이름, 기본 분, 고정 여부 */
const TIME_PRESETS = [['집결', 5], ['기도', 5], ['환복', 15], ['동작 연습', 10], ['이동', 10], ['리허설', 25, true], ['사진 촬영', 5], ['개인 정비', 10], ['예배', 60, true]];
const isKeyName = label => /리허설|예배|본\s*행사/.test(label);
const toMin = t => { const [h, m] = String(t || '').split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null; };
const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/* 순서대로 시각 계산. gap > 0 여유, gap < 0 겹침 */
function schedule(table) {
  let now = toMin(table.start) ?? 0;
  return table.items.map((item, i) => {
    if (item.sep) return { item };
    let at = toMin(item.at);
    if (at !== null && at < now - 720) at += 1440;          // 자정을 넘긴 경우
    const from = at ?? now;
    const gap = i && at !== null ? from - now : 0;
    now = from + (Number(item.dur) || 0);
    return { item, from, to: now, gap };
  });
}

const allTables = () => state.tables || [];
const tableById = id => allTables().find(t => t.id === id && !t.deleted);
function touch(table) { table.updated = Date.now(); save(); }
function addTable(data) {
  const table = { id: uid(), date: isoDate(), title: '', place: '', target: '', gather: '', start: '21:00', note: '', items: [], ...data, updated: Date.now() };
  if (myId()) Object.assign(table, { owner: myId(), by: myLabel() });
  state.tables = [...allTables(), table];
  save(); openTableId = table.id; render(); pageScroller().scrollTop = 0;
}

/* 단체방에 올리던 글을 그대로 붙여 넣으면 시간표로 */
function parseTimetable(text) {
  const t = { title: '', place: '', target: '', gather: '', start: '', date: isoDate(), note: '', items: [] };
  const notes = [];
  let end = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let m;
    if ((m = line.match(/^(\d{1,2}):(\d{2})\s*[~\-–—]\s*(\d{1,2}):(\d{2})\s*(.*)$/))) {
      const from = +m[1] * 60 + +m[2];
      let to = +m[3] * 60 + +m[4];
      if (to < from) to += 1440;
      const label = m[5].trim();
      const key = isKeyName(label);
      if (!t.start) t.start = hhmm(from);
      t.items.push({ id: uid(), label, dur: to - from, at: key || (end !== null && from !== end % 1440) ? hhmm(from) : '', key });
      end = to;
    } else if ((m = line.match(/^[-—–=]{2,}\s*(.*?)\s*[-—–=]{2,}$/))) {
      if (m[1]) t.items.push({ id: uid(), sep: true, label: m[1] });
    } else if ((m = line.match(/^<(.+)>$/))) t.title = m[1].trim();
    else if ((m = line.match(/^\*?\s*(일시|대상|장소)\s*[:：]\s*(.*)$/))) {
      if (m[1] === '대상') t.target = m[2];
      else if (m[1] === '장소') t.place = m[2];
      else {
        const day = m[2].match(/(\d{1,2})월\s*(\d{1,2})일/);
        const time = m[2].match(/(\d{1,2})(?:시\s*(\d{1,2})?분?|:(\d{2}))/);
        if (day) {
          const date = new Date(thisYear(), day[1] - 1, +day[2]);
          if (Date.now() - date > 180 * 86400000) date.setFullYear(thisYear() + 1);
          t.date = isoDate(date);
        }
        if (time) t.gather = hhmm(+time[1] * 60 + +(time[2] || time[3] || 0));
      }
    } else notes.push(line.replace(/^\*\s*/, ''));
  }
  t.note = notes.join('\n');
  t.start ||= t.gather || '21:00';
  return t;
}

const dateWords = t => `${Number(t.date.slice(5, 7))}월 ${Number(t.date.slice(8, 10))}일 (${'일월화수목금토'[new Date(t.date + 'T00:00').getDay()]})`;
const gatherWords = t => { const m = toMin(t.gather); return m === null ? '' : ` ${Math.floor(m / 60)}시${m % 60 ? ` ${m % 60}분` : ''} 집결`; };

/* 단체방에 붙여 넣을 글 */
function timetableText(t) {
  const head = [`<${t.title || '타임테이블'}>`, '', `*일시: ${dateWords(t)}${gatherWords(t)}`, t.target && `*대상: ${t.target}`, t.place && `*장소: ${t.place}`, ''];
  const body = schedule(t).map(r => r.item.sep ? `---- ${r.item.label} ----` : `${hhmm(r.from)} ~ ${hhmm(r.to)} ${r.item.label}`);
  return [...head.filter(x => x !== false && x !== ''), '', ...body, ...(t.note ? ['', t.note] : [])].join('\n');
}

/* 시간표 (화면·이미지 공통). on 이 있으면 눌러서 고친다 */
const gapWords = gap => gap > 0 ? `앞 순서와 ${gap}분 비어 있음` : gap < 0 ? `앞 순서와 ${-gap}분 겹침` : '';
const tappable = (node, fn) => {
  Object.assign(node, { tabIndex: 0, onclick: fn, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } } });
  node.setAttribute('role', 'button');
  node.classList.add('tap');
  return node;
};
function timeSheet(t, on) {
  const info = [['일시', dateWords(t) + gatherWords(t)], ['대상', t.target], ['장소', t.place]].filter(x => x[1]);
  const head = el('div', { className: 'head' }, el('h3', { textContent: t.title || (on ? '제목을 눌러 입력' : '타임테이블') }),
    el('dl', {}, info.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })])));
  const rows = schedule(t).map((r, i) => {
    const row = r.item.sep ? el('li', { className: 'sep' }, el('span', { textContent: r.item.label }))
      : el('li', { className: r.item.key ? 'key' : '' }, el('time', {}, el('strong', { textContent: hhmm(r.from) }), el('span', { textContent: `~ ${hhmm(r.to)}` })),
        el('b', { textContent: r.item.label }), el('small', { textContent: `${r.item.at && on ? '📌 ' : ''}${r.item.dur}분` }),
        on && r.gap ? el('em', { className: r.gap < 0 ? 'over' : '', textContent: gapWords(r.gap) }) : null);
    return on ? tappable(row, () => on.row(i)) : row;
  });
  const note = t.note ? el('p', { textContent: t.note }) : on?.canEdit ? el('p', { className: 'blank', textContent: '＋ 안내 글 넣기' }) : null;
  if (on) { tappable(head, on.head); if (note) tappable(note, on.note); }
  return el('div', { className: 'timeSheet' }, head, el('ol', {}, rows), note);
}

async function saveTimeImage(t) {
  if (!window.html2canvas) return alert('인터넷 연결이 필요합니다');
  busy('이미지를 만드는 중…');
  const box = el('div', { className: 'exportRoot timeExport' }, timeSheet(t));
  document.body.append(box);
  try {
    await document.fonts.ready;
    const canvas = await html2canvas(box, { scale: 2.5, backgroundColor: '#ffffff' });
    await deliver(canvas, `${t.date}_${t.title || '타임테이블'}.jpg`.replace(/[\\/:*?"<>|]/g, '-'));
  } catch (e) { alert('이미지를 만들지 못했습니다: ' + e.message); }
  finally { box.remove(); busy(); }
}
async function copyTimeText(t) {
  const text = timetableText(t);
  try { await navigator.clipboard.writeText(text); toast('복사했습니다. 단체방에 붙여 넣으세요.'); }
  catch {
    const area = el('textarea', { value: text, rows: 14, readOnly: true, style: 'width:100%' });
    openDlg(el('h2', { textContent: '글 복사' }), area, el('div', { className: 'actions' }, btn('닫기', closeDlg)));
    area.select();
  }
}

function pasteDialog() {
  const area = el('textarea', { rows: 12, style: 'width:100%', placeholder: '<송구영신 예배 타임테이블>\n*일시: 12월 31일 21시 30분 집결\n21:25 ~ 21:30 집결\n21:30 ~ 21:35 기도' });
  openDlg(el('h2', { textContent: '글 붙여넣어 만들기' }), el('p', { className: 'muted', textContent: '단체방에 올리던 타임테이블 글을 그대로 붙여 넣으세요.' }), area,
    el('div', { className: 'actions' }, btn('취소', closeDlg), btn('만들기', () => {
      const data = parseTimetable(area.value);
      if (!data.items.some(x => !x.sep)) return toast('"21:25 ~ 21:30 집결" 같은 줄이 필요합니다');
      closeDlg(); addTable(data);
    }, 'primary')));
}

/* ── 화면 ── */
function timeListView() {
  const now = Date.now();
  if (allTables().some(t => t.deleted && now - t.deleted > TRASH_MS)) { state.tables = allTables().filter(t => !(t.deleted && now - t.deleted > TRASH_MS)); save(); }
  const live = allTables().filter(t => !t.deleted).sort((a, b) => b.date.localeCompare(a.date) || b.updated - a.updated);
  const gone = allTables().filter(t => t.deleted && owns(t));
  return [el('div', { className: 'listView' },
    el('div', { className: 'listHead' }, el('h2', { textContent: '타임테이블' }), btn('＋ 새로 만들기', () => addTable({}), 'primary')),
    el('div', { className: 'excelTools' }, btn('글 붙여넣어 만들기', pasteDialog)),
    live.map(t => el('div', { className: 'card listItem' },
      el('button', { type: 'button', className: 'open', onclick: () => { openTableId = t.id; render(); pageScroller().scrollTop = 0; } },
        el('b', {}, listTitle(t.date, t.title || '제목 없음')),
        el('small', { className: 'byline', textContent: `${byText(t)} · ${t.items.filter(x => !x.sep).length}개 순서` })),
      el('div', { className: 'side' },
        btn('복사', () => addTable({ ...structuredClone(t), id: uid(), owner: undefined, by: undefined, title: t.title + ' (복사)' })),
        owns(t) ? btn('삭제', () => {
          if (!confirm(`${t.title || '타임테이블'}을 삭제할까요?\n휴지통에 3일 동안 보관됩니다.`)) return;
          t.deleted = Date.now(); touch(t); render();
        }, 'danger') : null))),
    live.length ? null : el('p', { className: 'muted', textContent: syncing ? '불러오는 중…' : '아직 타임테이블이 없습니다. 새로 만들거나 기존 글을 붙여 넣으세요.' }),
    gone.length ? el('details', { className: 'card trash' }, el('summary', { textContent: `휴지통 (${gone.length})` }),
      gone.map(t => el('div', { className: 'entry' }, el('b', {}, listTitle(t.date, t.title || '제목 없음')),
        btn('복원', () => { delete t.deleted; touch(t); render(); })))) : null)];
}

function timeEditor(t) {
  const mine = owns(t);
  const paper = el('div', { className: 'card sheetCard' });
  const draw = () => paper.replaceChildren(timeSheet(t, mine ? { canEdit: true, row: editRow, head: editInfo, note: editInfo } : null),
    ...(t.items.length ? [] : [el('p', { className: 'muted', textContent: '아래 버튼을 눌러 순서를 넣으세요.' })]));
  const changed = () => { touch(t); draw(); };
  const done = () => el('div', { className: 'actions' }, btn('완료', closeDlg, 'primary'));

  /* 순서 하나 고치기: 바꾸는 즉시 뒤의 시간표에 반영된다 */
  function editRow(index) {
    let i = index;
    const item = t.items[i];
    const when = el('h2'), warn = el('p', { className: 'timeWarn' });
    const refresh = () => {
      const r = schedule(t)[i];
      when.textContent = item.sep ? '구분선' : `${hhmm(r.from)} – ${hhmm(r.to)}`;
      warn.textContent = item.sep ? '' : gapWords(r.gap);
      warn.classList.toggle('over', !item.sep && r.gap < 0);
    };
    const update = () => { changed(); refresh(); };
    const label = el('input', { value: item.label, maxLength: 60 });
    label.oninput = () => { item.label = label.value; update(); };
    const parts = [field(item.sep ? '글' : '이름', label)];
    if (!item.sep) {
      const dur = el('input', { type: 'number', inputMode: 'numeric', min: 0, max: 600, value: item.dur });
      const set = v => { item.dur = Math.max(0, Math.min(600, Math.round(Number(v) || 0))); update(); };
      dur.oninput = () => set(dur.value);
      const step = d => { set((Number(item.dur) || 0) + d); dur.value = item.dur; };
      const at = el('input', { type: 'time', value: item.at || '' });
      const pinned = el('input', { type: 'checkbox', checked: !!item.at });
      const atRow = field('시작 시각', at);
      atRow.hidden = !item.at;
      pinned.onchange = () => {
        item.at = pinned.checked ? hhmm(schedule(t)[i].from) : '';
        at.value = item.at; atRow.hidden = !item.at; update();
      };
      at.oninput = () => { if (at.value) { item.at = at.value; update(); } };
      const key = el('input', { type: 'checkbox', checked: !!item.key });
      key.onchange = () => { item.key = key.checked; update(); };
      parts.push(el('div', { className: 'field' }, el('label', { textContent: '걸리는 분' }),
        el('div', { className: 'durStep' }, btn('−5', () => step(-5)), dur, btn('＋5', () => step(5)))),
        el('label', { className: 'chk' }, pinned, ' 시각 고정 (앞 순서가 바뀌어도 그대로)'), atRow,
        el('label', { className: 'chk' }, key, ' 진하게 표시 (리허설·예배)'));
    }
    const move = d => {
      const j = i + d;
      if (j < 0 || j >= t.items.length) return;
      [t.items[i], t.items[j]] = [t.items[j], t.items[i]]; i = j; update();
    };
    refresh();
    openDlg(when, warn, ...parts,
      el('div', { className: 'actions timeActions' },
        btn('삭제', () => { if (confirm(`'${item.label}'을(를) 뺄까요?`)) { t.items.splice(i, 1); changed(); closeDlg(); } }, 'danger'),
        btn('↑ 위로', () => move(-1)), btn('↓ 아래로', () => move(1)), el('span', { className: 'grow' }), btn('완료', closeDlg, 'primary')));
  }

  function editInfo() {
    const bind = (key, props) => {
      const input = el(props.rows ? 'textarea' : 'input', { ...props, value: t[key] });
      input.oninput = () => { t[key] = input.value; changed(); };
      return input;
    };
    openDlg(el('h2', { textContent: '기본 정보' }),
      field('제목', bind('title', { placeholder: '예) 송구영신 예배 타임테이블', maxLength: 80 })),
      field('날짜', bind('date', { type: 'date' })), field('집결', bind('gather', { type: 'time' })), field('첫 순서', bind('start', { type: 'time' })),
      field('대상', bind('target', { maxLength: 80 })), field('장소', bind('place', { maxLength: 80 })),
      field('안내', bind('note', { rows: 3, maxLength: 1000, placeholder: '예) 미리 도착해 헤어·메이크업 부탁드립니다' })), done());
  }

  /* 추가하면 바로 시간표에 써지고, 방금 넣은 줄이 잠깐 빛난다 */
  const flash = () => {
    const row = paper.querySelectorAll('.timeSheet li')[t.items.length - 1];
    row?.classList.add('new');
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const add = (label, dur, key = isKeyName(label)) => {
    const last = [...schedule(t)].reverse().find(r => !r.item.sep);
    t.items.push({ id: uid(), label, dur, key, at: key ? hhmm(last ? last.to : toMin(t.start) ?? 0) : '' });
    changed(); flash();
  };
  const quick = el('input', { placeholder: '직접 입력  예) 발성 연습 15', maxLength: 60 });
  quick.setAttribute('aria-label', '직접 입력: 이름과 분');
  const addQuick = () => {
    const m = quick.value.trim().match(/^(.*?)\s*(\d{1,3})?\s*분?$/);
    if (!m?.[1]) return quick.focus();
    add(m[1], m[2] ? +m[2] : 10); quick.value = '';
  };
  quick.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) addQuick(); };
  draw();
  return [el('div', { className: 'timeEdit' },
    el('div', { className: 'boardHead' }, btn('‹ 목록', () => { openTableId = null; render(); }),
      el('span', { className: 'grow' }), btn('글 복사', () => copyTimeText(t)), btn('이미지 저장', () => saveTimeImage(t), 'primary')),
    mine ? el('p', { className: 'muted timeHint', textContent: '고치려면 해당 줄을 누르세요.' })
      : el('div', { className: 'lockNote' }, el('span', { textContent: `🔒 ${ownerName(t)} 님이 만든 타임테이블이라 보기만 할 수 있습니다` })),
    paper,
    mine ? el('div', { className: 'card timeAdd' },
      el('div', { className: 'chips' }, TIME_PRESETS.map(([label, dur, key]) => btn(`${label} ${dur}분`, () => add(label, dur, !!key))),
        btn('— 구분선', () => { t.items.push({ id: uid(), sep: true, label: '4층 이동' }); changed(); flash(); })),
      el('div', { className: 'quick' }, quick, btn('추가', addQuick, 'primary'))) : null)];
}

function timeView() {
  const t = openTableId && tableById(openTableId);
  return t ? timeEditor(t) : timeListView();
}
