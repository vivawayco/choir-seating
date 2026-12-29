/* 공용 데이터베이스(Supabase) 동기화. 로그인하기 전에는 이 기기에만 저장된다.
   아래 키는 공개용이며, 데이터는 DB 쪽에서 허용된 계정만 읽고 쓸 수 있게 잠겨 있다. */
const SB_URL = 'https://vgdjeigyyidxaoihwylx.supabase.co';
const SB_KEY = 'sb_publishable_NjF8glYmPC_TOf1fWrtauQ_S9PInPdu';
let sb = window.supabase?.createClient(SB_URL, SB_KEY);
let user = null;
let meta = { version: 0, dirty: false, photos: {} };   // 마지막으로 DB와 맞춘 상태
let edits = 0, pushTimer, queue = Promise.resolve(), status = 'off';
let syncing = false;      // 로그인 뒤 처음 받아 오는 중

const sig = photo => `${photo.length}:${photo.slice(-32)}`;
const check = res => { if (res.error) throw res.error; return res.data; };
async function idbPut(key, value) {
  (await dbReady).transaction('kv', 'readwrite').objectStore('kv').put(value, key);
}
/* 올리기와 받기가 겹치지 않게 한 줄로 세운다 */
function enqueue(job) {
  queue = queue.then(job).catch(e => { console.error(e); setStatus('error'); });
  return queue;
}
function setStatus(s) {
  status = s;
  const b = $('#cloud');
  if (b) b.dataset.s = user ? s : 'wait';
  if (b) b.textContent = !navigator.onLine ? '오프라인' : !user ? 'DB 연결 중…' : { saving: '저장 중…', error: '⚠ DB 저장 대기', off: '☁ DB 연결됨' }[s];
}

/* save()가 불릴 때마다 */
function cloudChanged() {
  edits++;
  meta.dirty = true; idbPut('sync-meta', meta);
  if (!user) return;
  setStatus('saving');
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => enqueue(push), 400);
}

async function push() {
  if (!user || !meta.dirty) return;
  const startEdits = edits;
  const data = structuredClone(state);
  const photos = {};
  // ph = 사진 표시. 받는 쪽은 바뀐 사진만 내려받는다
  data.people.forEach(p => { if (p.photo) { photos[p.id] = p.photo; p.ph = sig(p.photo); } else delete p.ph; p.photo = ''; });

  const changed = Object.entries(photos).filter(([id, ph]) => meta.photos[id] !== sig(ph));
  for (let i = 0; i < changed.length; i += 20)
    check(await sb.from('choir_photos').upsert(changed.slice(i, i + 20).map(([person_id, photo]) => ({ person_id, photo }))));

  if (!meta.version) {
    const res = await sb.from('choir_doc').insert({ id: 1, data, version: 1 });
    if (res.error?.code === '23505') return pull();        // 다른 기기가 먼저 올림
    check(res);
    meta.version = 1;
  } else {
    const res = await sb.from('choir_doc').update({ data, version: meta.version + 1, updated_at: new Date().toISOString() })
      .eq('id', 1).eq('version', meta.version).select('version');
    if (res.error?.message?.includes('choir_owner')) {      // 남의 배치를 바꾼 내용은 버리고 DB 것을 다시 받는다
      meta.version = -1; await pull();
      return toast('다른 사람이 저장한 배치는 바꿀 수 없어 DB 내용으로 되돌렸습니다.');
    }
    const rows = check(res);
    if (!rows.length) return pull();                        // 내가 모르는 새 내용이 있음
    meta.version = rows[0].version;
  }
  const removed = Object.keys(meta.photos).filter(id => !photos[id]);
  if (removed.length) check(await sb.from('choir_photos').delete().in('person_id', removed));
  meta.photos = Object.fromEntries(Object.entries(photos).map(([id, ph]) => [id, sig(ph)]));
  meta.dirty = edits !== startEdits;
  await idbPut('sync-meta', meta);
  setStatus(meta.dirty ? 'saving' : 'off');
  if (meta.dirty) enqueue(push);
}

async function pull() {
  if (!user) return;
  if ($('#dlg').open || drag || tab === 'settings' || (tab === 'time' && document.activeElement?.matches('input, textarea'))) return;                       // 입력 중에는 바꾸지 않고 다음 기회에
  const head = check(await sb.from('choir_doc').select('version').eq('id', 1).maybeSingle());
  if (!head) {
    meta.version = 0; meta.photos = {};
    if (state.saved.length) { meta.dirty = true; return push(); }   // 처음: 이 기기 내용을 올린다
    toast('데이터베이스가 비어 있습니다. 배치를 저장하면 올라갑니다.');
    return setStatus('off');
  }
  if (head.version === meta.version) { if (meta.dirty) return push(); return setStatus('off'); }

  $('#loadbar').hidden = false;
  try { await receive(); } finally { $('#loadbar').hidden = true; }
}

async function receive() {
  const startEdits = edits;
  const row = check(await sb.from('choir_doc').select('data,version').eq('id', 1).single());
  // 이 기기에 같은 사진이 있으면 다시 받지 않는다
  const have = new Map(state.people.filter(p => p.photo).map(p => [p.id, p.photo]));
  const same = p => p.ph && have.has(p.id) && sig(have.get(p.id)) === p.ph;
  const need = row.data.people.filter(p => !same(p)).map(p => p.id);
  const batches = [];
  for (let from = 0; from < need.length; from += 80) batches.push(need.slice(from, from + 80));
  const got = await Promise.all(batches.map(async ids => check(await sb.from('choir_photos').select('person_id,photo').in('person_id', ids))));
  if (edits !== startEdits) return pull();
  const byId = new Map(got.flat().map(x => [x.person_id, x.photo]));
  row.data.people.forEach(p => p.photo = same(p) ? have.get(p.id) : byId.get(p.id) || '');
  if (!validState(row.data)) throw new Error('데이터베이스 내용의 형식이 다릅니다');

  const lost = meta.dirty;
  if (lost || !meta.version) await idbPut('before-cloud', state);   // 만약을 위한 이 기기 사본
  state = row.data;
  past.length = future.length = 0; sel = null;
  meta = { ...meta, version: row.version, dirty: false, photos: Object.fromEntries(state.people.filter(p => p.photo).map(p => [p.id, sig(p.photo)])) };
  await idbPut('v2', state);
  await idbPut('sync-meta', meta);
  render(); setStatus('off');
  toast(lost ? '다른 기기의 최신 내용을 불러왔습니다. 방금 바꾼 것은 다시 해 주세요.' : '최신 배치를 불러왔습니다');
}

/* ── 로그인 화면과 로그인 유지 ── */
function lock(message = '') {
  user = null; sel = null;
  booted();
  if ($('#dlg').open) closeDlg();
  document.body.classList.add('locked');
  $('#loginMsg').textContent = message;
}
function unlock() {
  booted();
  document.body.classList.remove('locked');
  $('#loginForm').reset();
}

async function signedIn(account) {
  if (user?.id === account.id) return;
  const res = await sb.from('choir_allowed').select('user_id').maybeSingle();
  if (!res.error && !res.data) {
    await forget();
    return lock('이 계정은 배치도를 볼 권한이 없습니다.');
  }
  // 인터넷이 잠깐 끊긴 경우: 전에 확인된 계정이면 그대로 들여보낸다
  if (res.error && meta.member !== account.id) return lock('연결하지 못했습니다. 인터넷을 확인하고 다시 로그인해 주세요.');
  user = account;
  meta.profile = { name: account.user_metadata?.name, duty: account.user_metadata?.duty };
  meta.member = account.id; idbPut('sync-meta', meta);
  syncing = !res.error;
  render();
  unlock();
  setStatus(res.error ? 'error' : 'off');
  enqueue(pull).then(() => { syncing = false; if (!$('#dlg').open && !drag && !isBoard()) render(); });
}

/* 이 기기에서만 로그아웃 (같은 계정을 쓰는 다른 기기는 그대로) */
async function forget() {
  meta.member = null; await idbPut('sync-meta', meta);
  await sb?.auth.signOut({ scope: 'local' });
}
async function logout() {
  if (meta.dirty && !confirm('아직 데이터베이스에 저장하지 못한 변경이 있습니다. 그래도 로그아웃할까요?')) return;
  clearTimeout(pushTimer);
  await forget();
  tab = 'dan'; render();
  lock('로그아웃했습니다.');
}

async function saveProfile(name, duty) {
  if (!user || !sb) return '인터넷에 연결된 뒤에 다시 해 주세요.';
  const { data, error } = await sb.auth.updateUser({ data: { name, duty } });
  if (error) return '저장하지 못했습니다: ' + error.message;
  user = data.user; meta.profile = { name, duty }; idbPut('sync-meta', meta);
  const mine = state.saved.filter(s => s.owner === user.id);   // 내가 저장한 배치의 표시도 새 이름으로
  mine.forEach(s => s.by = myLabel());
  if (mine.length) save();
  return '저장했습니다.';
}

async function changePassword(current, next) {
  if (!user || !sb) return '인터넷에 연결된 뒤에 다시 해 주세요.';
  const checked = await sb.auth.signInWithPassword({ email: user.email, password: current });
  if (checked.error) return '지금 비밀번호가 맞지 않습니다.';
  const { error } = await sb.auth.updateUser({ password: next });
  if (error) return error.code === 'same_password' ? '지금과 다른 비밀번호를 넣어 주세요.' : '바꾸지 못했습니다: ' + error.message;
  return '바꿨습니다. 다음 로그인부터 새 비밀번호를 쓰세요.';
}

async function login(e) {
  e.preventDefault();
  if (!sb) return $('#loginMsg').textContent = '인터넷에 연결한 뒤 새로고침해 주세요.';
  $('#loginMsg').textContent = '확인 중…';
  const button = $('#loginForm button');
  button.disabled = true; button.classList.add('working');
  const { data, error } = await sb.auth.signInWithPassword({ email: $('#loginEmail').value.trim(), password: $('#loginPassword').value })
    .finally(() => { button.disabled = false; button.classList.remove('working'); });
  if (error) return $('#loginMsg').textContent = '로그인하지 못했습니다. 이메일과 비밀번호를 확인해 주세요.';
  await signedIn(data.user);
}

async function startCloud() {
  meta = (await dbGet('sync-meta')) || meta;
  $('#loginForm').onsubmit = login;
  $('#cloud').onclick = () => { if (tab !== 'settings') go('settings'); };
  // 전에 로그인한 기기는 연결을 기다리지 않고 바로 화면을 연다
  if (meta.member) unlock();
  if (!sb) { if (!meta.member) lock('인터넷에 연결한 뒤 새로고침해 주세요.'); return; }
  // 콜백 안에서 바로 DB를 부르면 멈추므로 한 박자 뒤에 처리한다
  sb.auth.onAuthStateChange((event, session) => setTimeout(() => {
    if (session) signedIn(session.user);
    else if (event === 'SIGNED_OUT') { if (!document.body.classList.contains('locked')) lock('다시 로그인해 주세요.'); }
    else if (event === 'INITIAL_SESSION' && (navigator.onLine || !meta.member)) lock();
  }));
  const refresh = () => {
    if (document.visibilityState !== 'visible') return;
    if (user) enqueue(pull);
    else if (meta.member) sb.auth.getSession().then(({ data }) => data.session && signedIn(data.session.user));
  };
  document.addEventListener('visibilitychange', refresh);
  addEventListener('online', () => { setStatus(status); refresh(); });
  addEventListener('offline', () => setStatus(status));
  setInterval(refresh, 20000);
}
