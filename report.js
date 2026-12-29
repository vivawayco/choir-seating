/* 보고용 이미지: 증명사진의 배경을 지우고 사람이 선 모습으로 배치도를 그린다.
   배경 지우기는 이 기기 안에서 한다 (사진을 밖으로 보내지 않고, 도구만 처음 한 번 내려받는다). */
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
let segmenting = null;
const cutouts = new Map();      // 사진 → 배경을 지운 그림

function getSegmenter() {
  segmenting ||= (async () => {
    const vision = await import(MP + '/vision_bundle.mjs');
    const files = await vision.FilesetResolver.forVisionTasks(MP + '/wasm');
    return vision.ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: MP_MODEL }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false
    });
  })();
  segmenting.catch(() => segmenting = null);      // 실패하면 다음에 다시 시도
  return segmenting;
}
const loadImage = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

async function cutout(src) {
  if (cutouts.has(src)) return cutouts.get(src);
  const [segmenter, img] = await Promise.all([getSegmenter(), loadImage(src)]);
  const result = segmenter.segment(img);
  const mask = result.confidenceMasks[0];                 // 0번 = 배경일 가능성
  const back = mask.getAsFloat32Array();
  const alpha = el('canvas', { width: mask.width, height: mask.height });
  const pixels = new ImageData(mask.width, mask.height);
  for (let i = 0; i < back.length; i++) pixels.data[i * 4 + 3] = Math.max(0, Math.min(1, (1 - back[i] - .5) * 2.2 + .5)) * 255;
  alpha.getContext('2d').putImageData(pixels, 0, 0);
  result.close();
  const out = el('canvas', { width: img.naturalWidth, height: img.naturalHeight });
  const g = out.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(alpha, 0, 0, out.width, out.height);
  cutouts.set(src, out);
  return out;
}

/* 무대와 같은 자리 계산: 칸 하나 = 반 자리. 위 줄부터 4단 → 1단 → 박수천사 */
function reportRows(l) {
  const used = l.steps.some(s => s.on) ? l.steps.filter(s => s.on) : l.steps;
  const min = Math.min(...used.map(s => s.start));
  const end = Math.max(...used.map(s => s.start + s.seats.reduce((sum, seat) => sum + 2 + (seat.sp || 0), 0)));
  const span = Math.max(end - min, 18);
  const pad = (span - (end - min)) / 2;
  const rows = [3, 2, 1, 0].map(s => {
    const st = l.steps[s];
    let x = st.start - min + pad;
    const people = [];
    if (st.on) for (const seat of st.seats) {
      x += seat.sp || 0;
      const p = seat.p && person(seat.p);
      if (p) people.push({ p, at: x + 1, lead: seat.k === 'leader' });
      x += 2;
    }
    return { label: `${s + 1}단`, people };
  }).filter(r => r.people.length);
  const clap = (l.clap || []).map((id, i) => ({ p: id && person(id), at: span * (i ? .75 : .25) })).filter(x => x.p);
  if (clap.length) rows.push({ label: '박수천사', people: clap });
  return { span, rows };
}

function drawCrown(g, cx, y) {               // y = 왕관 아래쪽
  g.beginPath();
  g.moveTo(cx - 30, y); g.lineTo(cx - 36, y - 34); g.lineTo(cx - 16, y - 18); g.lineTo(cx, y - 44);
  g.lineTo(cx + 16, y - 18); g.lineTo(cx + 36, y - 34); g.lineTo(cx + 30, y); g.closePath();
  g.fillStyle = '#ffc62b'; g.fill(); g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = '#b57f00'; g.stroke();
  for (const [dx, dy] of [[-36, -34], [0, -44], [36, -34]]) { g.beginPath(); g.arc(cx + dx, y + dy, 5, 0, Math.PI * 2); g.fill(); g.stroke(); }
}
function drawMic(g, x, cy) {                 // x = 마이크 왼쪽
  g.save();
  g.translate(x + 11, cy);
  g.fillStyle = '#e09b00'; g.strokeStyle = '#e09b00'; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.arc(0, -11, 7, Math.PI, 0); g.arc(0, -2, 7, 0, Math.PI); g.closePath(); g.fill();
  g.beginPath(); g.arc(0, -2, 11.5, .1, Math.PI - .1); g.stroke();
  g.beginPath(); g.moveTo(0, 10); g.lineTo(0, 15); g.moveTo(-7, 15); g.lineTo(7, 15); g.stroke();
  g.restore();
}

async function reportCanvas(l) {
  const { span, rows } = reportRows(l);
  if (!rows.length) throw new Error('배치된 사람이 없습니다');
  const images = new Map();
  let failed = false;
  for (const { p } of rows.flatMap(r => r.people)) {
    if (!p.photo || images.has(p.id)) continue;
    try { images.set(p.id, await cutout(p.photo)); }
    catch (e) { console.error(e); failed = true; break; }
  }
  if (failed) throw new Error('사진 배경을 지우는 도구를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.');

  const UNIT = 90, PW = 165, PH = 220, SIDE = 60, font = size => `700 ${size}px Pretendard, sans-serif`;
  const width = span * UNIT + SIDE * 2;
  // 사진이 한 장도 없는 줄은 이름 높이만 쓴다
  const heights = rows.map(r => (r.people.some(x => images.has(x.p.id)) ? PH : 0) + 70 + (r.people.some(x => x.lead) ? 56 : 14));
  const note = (l.note || '').split('\n').filter(Boolean);
  const top = 150 + (l.sides?.length ? 50 : 0);
  const height = top + heights.reduce((a, b) => a + b + 18, 0) + (note.length ? note.length * 38 + 30 : 0) + 40;
  const scale = Math.min(1, Math.sqrt(12e6 / (width * height)));     // 휴대폰에서도 만들 수 있는 크기
  const canvas = el('canvas', { width: Math.round(width * scale), height: Math.round(height * scale) });
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  g.imageSmoothingQuality = 'high';
  g.fillStyle = '#fff'; g.fillRect(0, 0, width, height);
  const text = (t, x, y, size, color = '#17212b') => { g.font = font(size); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y); };
  await document.fonts.load(font(32)).catch(() => { });
  text(layoutTitle(l), width / 2, 60, 46, '#143854');
  text(`${l.date} · 찬양단`, width / 2, 112, 24, '#6a7787');
  if (l.sides?.length) l.sides.forEach((t, i) => text(t, width * (l.sides.length > 1 ? .25 + .5 * i : .5), 165, 34, '#143854'));

  let y = top;
  rows.forEach((row, r) => {
    const h = heights[r], base = y + h - 62;                       // base = 사진 아래쪽
    g.fillStyle = '#e4ecf4'; g.fillRect(20, base, width - 40, 6);
    if (row.label !== '박수천사') { g.font = font(20); g.fillStyle = '#8a9bb0'; g.textAlign = 'left'; g.fillText(row.label, 22, base + 30); }
    else text(row.label, width / 2, base - 24, 26, '#6a7787');
    for (const x of row.people) {
      const cx = SIDE + x.at * UNIT, img = images.get(x.p.id);
      const mic = l.mic?.includes(x.p.id);
      if (img) g.drawImage(img, cx - PW / 2, base - PH, PW, PH);
      const nameY = base + 34;
      let size = 32;
      g.font = font(size);
      while (size > 18 && g.measureText(x.p.name).width + (mic ? 30 : 0) > PW + 8) g.font = font(--size);
      const w = g.measureText(x.p.name).width;
      text(x.p.name, cx - (mic ? 15 : 0), nameY, size);
      if (mic) drawMic(g, cx - 15 + w / 2 + 6, nameY);
      if (x.lead) drawCrown(g, cx, img ? base - PH + 2 : nameY - 24);
    }
    y += h + 18;
  });
  note.forEach((line, i) => { g.font = font(24); g.fillStyle = '#3b4756'; g.textAlign = 'left'; g.fillText(line, SIDE, y + 30 + i * 38, width - SIDE * 2); });
  return canvas;
}

let reporting = false;
async function saveReport() {
  if (reporting) return;
  reporting = true;
  try {
    busy('사진 배경을 지우는 중… 처음에는 조금 걸립니다');
    const l = structuredClone(cur());
    const name = `${l.date}_${l.name}_보고용`.replace(/[\\/:*?"<>|]/g, '-') + '.jpg';
    await deliver(await reportCanvas(l), name);
  } catch (e) { alert('보고용 이미지를 만들지 못했습니다: ' + e.message); }
  finally { reporting = false; busy(); }
}
