'use strict';
const $ = s => document.querySelector(s), E = Engine, MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const NAME = { hungry: '배고픔', sleepy: '졸림', gas: '트림·가스', diaper: '기저귀', cuddle: '안아줘·심심', hurt: '아픔·불편' };
const SAY = { hungry: '배고픈 것 같아', sleepy: '졸린 것 같아', gas: '속이 불편한 것 같아 (트림·가스)', diaper: '기저귀 같아', cuddle: '안아 달라는 것 같아', hurt: '어디가 아프거나 불편한 것 같아' };
const FIXED = [['hungry', '먹이니까'], ['sleepy', '재우니까'], ['gas', '트림·방귀 하고'], ['diaper', '기저귀 가니까'], ['cuddle', '안거나 놀아주니까'], ['hurt', '아픈·불편한 데 봐주니까']];
const SIGNS = [['root', '입맛 다심·고개 돌려 찾음'], ['hand', '손을 빪'], ['yawn', '하품'], ['eyes', '눈·귀 비빔'], ['legs', '다리를 배로 오므림'], ['arch', '몸을 뒤로 젖힘'], ['look', '눈 맞추면 덜 욺'], ['sharp', '갑자기 날카롭게 욺']];
const SOUNDS = [['d_neh', '"네"'], ['d_owh', '"아우"'], ['d_eh', '"에"'], ['d_eairh', '"에어"'], ['d_heh', '"헤"']];
/* 하나씩 해보기. x_hurt는 해봤다는 표시일 뿐 점수에는 안 들어간다. */
const DO = { hungry: '먹여 봐', sleepy: '재워 봐', gas: '트림시켜 봐', diaper: '기저귀를 확인해 봐', cuddle: '안아서 달래 봐', hurt: '아프거나 불편한 데가 있는지 살펴봐' };
const DID = { hungry: '먹이기', sleepy: '재우기', gas: '트림', diaper: '기저귀', cuddle: '안아주기', hurt: '몸 살펴보기' };
const METHOD = { basic: '개월 수 기준만', slow: '천천히 배우기', fast: '빨리 배우기', sound: '소리도 듣기' };
const EV = { feed: '먹음', sleep: '잠듦', wake: '깸', diaper: '기저귀' };
const LISTEN = 10, ENOUGH = 6;   // 길게는 10초, 울음인 걸 알았으면 6초까지만 듣는다

/* ---------- 저장: 이 기기 안의 IndexedDB만 쓴다 ---------- */
let db, S = { name: '', birth: '', keep: true }, events = [], cries = [], model = null, activeId = null, logDays = 7;
const req = r => new Promise((a, b) => { r.onsuccess = () => a(r.result); r.onerror = () => b(r.error); });
const store = (n, m = 'readwrite') => db.transaction(n, m).objectStore(n);
const put = (n, v) => req(store(n).put(v)), del = (n, k) => req(store(n).delete(k));
async function openDb() {
  const r = indexedDB.open('whycry', 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv', { keyPath: 'k' }); for (const n of ['events', 'cries']) d.createObjectStore(n, { keyPath: 'id' }); d.createObjectStore('audio', { keyPath: 'id' }); };
  db = await req(r);
  const s = await req(store('kv', 'readonly').get('settings')); if (s) S = { ...S, ...s.v };
  events = await req(store('events', 'readonly').getAll()); cries = await req(store('cries', 'readonly').getAll());
}
let lastId = 0; const newId = () => lastId = Math.max(Date.now(), lastId + 1);
const saveSet = () => put('kv', { k: 'settings', v: S });

/* ---------- 도우미 ---------- */
function h(tag, a = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a)) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter(x => x != null && x !== false)); return e;
}
function icon(n) { const N = 'http://www.w3.org/2000/svg', s = document.createElementNS(N, 'svg'), u = document.createElementNS(N, 'use'); s.setAttribute('class', 'ic ' + n); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + n); s.append(u); return s; }
/* 접었다 펴는 칸. 화면을 다시 그려도 펴 둔 것은 펴진 채로 둔다. 내용은 펼 때 만든다. */
const opened = new Set();
function fold(key, title, make, cls) {
  const body = h('div', { class: 'in' }), fill = () => { if (!body.firstChild) body.append(...[make()].flat().filter(Boolean)); };
  if (opened.has(key)) fill();
  const d = h('details', { class: 'fold ' + (cls || ''), open: opened.has(key), ontoggle: () => { if (d.open) { opened.add(key); fill(); } else opened.delete(key); } }, h('summary', {}, title), body); return d;
}
const btn = (t, f, c) => h('button', { type: 'button', class: c, onclick: f }, t);
function span(ms) { const m = Math.max(0, Math.floor(ms / MIN)); return m < 1 ? '방금' : m < 60 ? m + '분' : m < 1440 ? Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : '') : Math.floor(m / 1440) + '일'; }
const hrs = x => span(x * HOUR), clock = t => new Date(t).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
const dayName = (t, w) => new Date(t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', ...(w ? { weekday: 'short' } : {}) });
const when = t => { const d = x => new Date(x).setHours(0, 0, 0, 0), n = Math.round((d(Date.now()) - d(t)) / DAY); return (n === 0 ? '' : n === 1 ? '어제 ' : dayName(t) + ' ') + clock(t); };
const local = t => new Date(t - new Date(t).getTimezoneOffset() * MIN).toISOString().slice(0, 16);
const birthT = () => S.birth ? new Date(S.birth + 'T00:00').getTime() : null;
const ageM = (t = Date.now()) => { const b = birthT(); return b === null ? null : Math.max(0, (t - b) / DAY / 30.44); };
const lastEv = (...ty) => events.filter(e => ty.includes(e.type) && e.t <= Date.now()).sort((a, b) => b.t - a.t)[0];
const relearn = () => { model = E.learn(cries, Date.now()); };

let toastT;
function toast(msg, ...acts) {
  const t = $('#toast'); clearTimeout(toastT);
  t.replaceChildren(h('span', {}, msg), ...acts.map(([l, f]) => btn(l, () => { t.hidden = true; f(); }))); t.hidden = false;
  toastT = setTimeout(() => t.hidden = true, acts.length ? 8000 : 4000);
}
function dialog(...kids) { const d = $('#dlg'); d.replaceChildren(...kids); if (!d.open) d.showModal(); }
$('#dlg').addEventListener('click', e => { const d = $('#dlg'), r = d.getBoundingClientRect(); if (e.target === d && e.clientY && (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right)) closeDlg(); });   // 바깥을 누르면 닫힌다
const closeDlg = () => $('#dlg').open && $('#dlg').close();
function confirmDlg(title, text, yes, f) { dialog(h('h2', {}, title), h('p', {}, text), h('div', { class: 'row', style: 'margin-top:18px' }, btn('취소', closeDlg, 'btn'), btn(yes, () => { closeDlg(); f(); }, 'btn main'))); }

/* ---------- 돌봄 기록 ---------- */
async function addEvent(type, t = Date.now(), quiet) {
  const e = { id: newId(), type, t }; events.push(e); await put('events', e); changed();
  if (!quiet) toast(EV[type] + ' 기록함', ['시간 고치기', () => editEvent(e)], ['취소', () => removeEvent(e)]);
  return e;
}
async function removeEvent(e) { events = events.filter(x => x !== e); await del('events', e.id); changed(); }
function editEvent(e) {
  const inp = h('input', { type: 'datetime-local', value: local(e.t), max: local(Date.now()) });
  const set = async t => { e.t = Math.min(t, Date.now()); await put('events', e); closeDlg(); changed(); };
  dialog(h('h2', {}, EV[e.type] + ' 시간'),
    h('div', { class: 'chips' }, [5, 10, 20, 30, 60, 120].map(m => btn(span(m * MIN) + ' 전', () => set(Date.now() - m * MIN)))),
    h('label', { class: 'f' }, '직접 고르기', inp),
    h('div', { class: 'row', style: 'margin-top:18px' }, btn('지우기', () => { closeDlg(); removeEvent(e); }, 'quiet'), btn('저장', () => { const t = new Date(inp.value).getTime(); if (t) set(t); }, 'btn main')));
}
/* 돌봄 시간을 나중에 고치면 아직 이유를 안 적은 울음의 추측도 다시 한다. 이유를 적은 것은 추측을 그대로 둔다. */
async function reguess(c) {
  c.ctx = E.context(events, c.t, ageM(c.t), c.signs); c.guess = E.predict(model, c.ctx, c.features);
  // 채점용 답은 "해봤는데 계속 울어"를 빼고 남긴다. 이유를 적은 뒤에는 바꾸지 않는다.
  const plain = E.context(events, c.t, ageM(c.t), c.signs.filter(s => !s.startsWith('x_')));
  c.first = E.predict(model, plain, c.features); c.bets = Object.fromEntries(Object.entries(E.bets(model, plain, c.features)).map(([m, p]) => [m, p.map(v => +v.toFixed(4))])); c.usedSound = !!(c.features && model.sound && model.watch.now === 'sound'); await put('cries', c);
}
async function changed() { for (const c of cries) if (!c.label && Date.now() - c.t < DAY) await reguess(c); render(); }

/* ---------- 듣기 ---------- */
let rec = null;
async function startRec() {
  if (rec) return stopRec();
  const r = rec = { pts: [], end: LISTEN }; dock();
  // 마이크를 켜는 사이에 화면을 옮기거나 나갔으면 여기서 멈추고 마이크를 끈다.
  const gone = () => { if (rec === r) return false; r.stream?.getTracks().forEach(t => t.stop()); if (r.ac && r.ac.state !== 'closed') r.ac.close(); return true; };
  try {
    r.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    if (gone()) return;
    const ac = r.ac = new AudioContext(); await ac.audioWorklet.addModule('rec.js'); await ac.resume();
    if (gone()) return;
    const node = new AudioWorkletNode(ac, 'rec'), mute = ac.createGain(); mute.gain.value = 0;
    ac.createMediaStreamSource(r.stream).connect(node).connect(mute).connect(ac.destination);
    let next = .05; r.ear = new E.Listener(ac.sampleRate); r.fs = ac.sampleRate;
    node.port.onmessage = ({ data }) => {
      if (rec !== r || r.done) return;
      // 들어오는 대로 16kHz로 바꾸고 울음인지 바로 가린다. 다 듣고 나서 몰아 하지 않는다.
      const ear = r.ear.push(data), s = ear.seconds;
      if (s >= next) { next = s + .05; const y = ear.sound.subarray(-E.N), p = E.pitch(y), d = E.rmsDb(y); r.pts.push([+(s / LISTEN).toFixed(3), p.clarity > .55 && p.f0 >= 200 && d > -50 ? Math.round(p.f0) : 0, Math.round(d)]); r.loud = Math.max(r.loud ?? -99, d); if (ear.at !== null && r.loud > -50 && !r.sure) { r.sure = true; r.end = Math.min(LISTEN, Math.max(ENOUGH, s + 2)); } live(r, s); }
      if (s >= r.end) stopRec();
    };
  } catch (e) {
    if (gone()) return;
    const denied = e.name === 'NotAllowedError'; cleanRec(); render();
    return dialog(h('h2', {}, '마이크를 못 켰어'), h('p', {}, denied ? '휴대폰 설정 > 앱 > 왜 울어? > 권한에서 마이크를 허용해 줘. 녹음 없이도 추측은 할 수 있어.' : '다른 앱이 마이크를 쓰고 있는지 확인해 줘. (' + e.name + ')'), h('div', { class: 'row', style: 'margin-top:18px' }, btn('닫기', closeDlg, 'btn')));
  }
  activeId = null; page('now'); render(); scrollTo(0, 0);
}
const HEAR = ['울음소리가 들리게 가까이 대줘', '울음인지는 듣는 동안 바로 알려줄게. 길어도 10초야.'];
function live(r, s) {
  const text = `${s < 2 ? '듣는 중' : '그만 듣고 추측'} (${Math.max(0, Math.ceil(r.end - s))}초)`; if ($('#recText').textContent !== text) $('#recText').textContent = text;
  $('#rec').style.setProperty('--p', Math.min(1, s / r.end));
  const c = $('#live'); if (!c) return; trace(c, r.pts);
  const say = r.sure ? ['아기 울음으로 들려', '조금만 더 듣고 추측할게.'] : s < 4 ? HEAR : r.loud < -45 ? ['소리가 너무 작아', '아기 쪽으로 더 가까이 대줘.'] : ['아직 울음으로는 안 들려', '조금 더 들어볼게.'];
  if ($('#hear').textContent !== say[0]) { $('#hear').textContent = say[0]; $('#hear2').textContent = say[1]; $('#hear').classList.toggle('sure', !!r.sure); }
}
function cleanRec() { if (!rec) return; rec.stream?.getTracks().forEach(t => t.stop()); rec.ac?.close(); rec = null; dock(); }
/* 아래 단추: 듣는 중에는 옆 단추가 취소, 결과를 보는 중에는 작게 */
function dock() {
  const on = !!rec, card = !on && cries.some(c => c.id === activeId); $('#recbar').classList.toggle('mini', card); $('#norec').textContent = on ? '취소' : '소리 없이 추측';
  if (!on) $('#rec').style.removeProperty('--p'); if (!on || !rec.fs) $('#recText').textContent = on ? '마이크 켜는 중' : card ? '새로 듣기' : '울음 듣기';
}
async function stopRec() {
  const r = rec; if (!r || r.done || !r.fs) return;
  if (r.ear.seconds < 2) { cleanRec(); render(); return toast('너무 짧아. 2초 넘게 들려줘.'); }
  r.done = true;
  const { pts, ear } = r; ear.push(new Float32Array(0), true); cleanRec();
  const x = ear.sound.slice(), a = E.analyze(x, undefined, ear.best); await newCry(a, pts, x);
}
let making = false;
async function newCry(a, pts, x) {
  if (making) return; making = true;
  try { await addCry(a, pts, x); } finally { making = false; }
}
async function addCry(a, pts, x) {
  const id = newId(), t = Date.now(), c = { id, t, signs: [], label: null, features: a?.isCry ? a.features : null, fv: E.FEATURE_VERSION, heard: a ? (a.isCry ? 'cry' : a.why) : 'none', f0: a ? Math.round(a.f0 || 0) : 0, pts: pts || null };
  // 자는 중에 울었으면 깬 것이다. 안 적으면 깨어 있던 시간이 계속 0으로 남는다.
  let woke = null, full = false;
  if (lastEv('sleep', 'wake')?.type === 'sleep') { woke = { id: newId(), type: 'wake', t }; events.push(woke); await put('events', woke); }
  cries.push(c); await reguess(c);
  if (x && a.isCry && S.keep) { const i16 = new Int16Array(x.length); for (let i = 0; i < x.length; i++) i16[i] = Math.max(-1, Math.min(1, x[i])) * 32767; try { await put('audio', { id, pcm: i16.buffer }); } catch { full = true; } }
  activeId = id; page('now'); render(); scrollTo(0, 0);
  if (woke) toast('자다가 울어서 깬 걸로 적었어', ['취소', () => removeEvent(woke)]);
  else if (full) toast('저장 공간이 모자라서 녹음은 못 남겼어. 기록은 남았어.');
}
/* 울음의 음높이를 점으로 그린다. 위로 갈수록 높은 소리, 클수록 큰 소리. */
function trace(cv, pts) {
  const w = cv.clientWidth, H = cv.clientHeight, k = devicePixelRatio || 1; if (!w) return; cv.width = w * k; cv.height = H * k;
  const g = cv.getContext('2d'), st = getComputedStyle(document.documentElement); g.scale(k, k);
  g.fillStyle = st.getPropertyValue('--line'); g.fillRect(0, H - 1, w, 1); g.fillStyle = st.getPropertyValue('--hot');
  const small = H < 50, top = Math.max(-40, ...pts.map(p => p[2]));
  for (const [x, f, d] of pts) { if (!f) continue; const y = 1 - Math.max(0, Math.min(1, Math.log2(f / 200) / Math.log2(6))), r = (small ? 1 : 2.2) + (small ? .8 : 3) * Math.max(0, 1 + (d - top) / 25); g.beginPath(); g.arc(5 + x * (w - 10), 6 + y * (H - 14), r, 0, 7); g.fill(); }
}

/* ---------- 이유 적기 ---------- */
/* 받침에 맞춰 '로'나 '으로' */
const ro = w => { const k = (w.charCodeAt(w.length - 1) - 0xAC00) % 28; return k && k !== 8 ? '으로' : '로'; };
async function setLabel(c, label) {
  const old = c.label !== label && c.auto && events.find(e => e.id === c.auto);
  if (c.label !== label) c.auto = null;
  c.label = label; c.labeledAt = Date.now(); await put('cries', c);
  if (old) await removeEvent(old);      // 이유를 고치면 그때 같이 적은 돌봄 기록도 거둔다
  const type = { hungry: 'feed', sleepy: 'sleep', diaper: 'diaper' }[label], now = Date.now(); let extra = '';
  if (type && now - c.t < 3 * HOUR) {
    const t = now - c.t < 30 * MIN ? now : c.t + 10 * MIN;
    if (!events.some(e => e.type === type && Math.abs(e.t - t) < 30 * MIN && e.t >= c.t - 5 * MIN)) { c.auto = (await addEvent(type, t, true)).id; await put('cries', c); extra = ` ${EV[type]}도 같이 기록했어.`; }
  }
  const before = model.watch.now; if (activeId === c.id) activeId = null; relearn(); await changed();
  if (model.watch.now !== before) extra += ` 점수를 보고 '${METHOD[model.watch.now]}'${ro(METHOD[model.watch.now])} 바꿨어.`;
  toast((label === 'unknown' ? '모르는 걸로 적었어.' : NAME[label] + ro(NAME[label]) + ' 적었어.') + extra, ['고치기', () => openCry(c)]);
}
const askBtns = (c, after) => h('div', { class: 'ask' }, FIXED.map(([k, l]) => btn(l, () => { after?.(); setLabel(c, k); })), btn('모르겠어', () => { after?.(); setLabel(c, 'unknown'); }, 'full'));

function because(c) {
  const x = c.ctx, a = [];
  a.push(x.feed === null ? '먹은 기록이 없어' : x.feed < 1 / 60 ? '방금 먹었어' : `먹은 지 ${hrs(x.feed)}`);
  a.push(x.awake === null ? '깬 기록이 없어' : x.awake < 1 / 60 ? '방금 깼어' : `깬 지 ${hrs(x.awake)}`);
  if (x.diaper !== null) a.push(x.diaper < 1 / 60 ? '기저귀 방금 갊' : `기저귀 간 지 ${hrs(x.diaper)}`);
  const top = c.guess[0].reason, m = x.hour == null ? '' : x.hour < 7 && top === 'hungry' ? ' 밤과 새벽엔 배고픈 울음이 흔해.' : x.hour >= 18 && x.hour < 23 && top === 'cuddle' ? ' 저녁엔 안아달라는 울음이 흔해.' : '';
  return a.join(', ') + '.' + m;
}
const NOCRY = { short: '녹음이 너무 짧아서', quiet: '소리가 너무 작아서', noise: '울음소리가 잘 안 잡혀서', other: '아기 울음처럼 안 들려서', adult: '아기 울음보다 낮은 소리라서' };
const soundNote = c => c.heard !== 'cry' ? '' : c.usedSound ? '이 아기 울음소리도 같이 봤어.' : '소리는 점수만 재고 추측에는 안 넣었어.';
const known = c => c.ctx.feed !== null || c.ctx.awake !== null || c.signs.some(s => !s.startsWith('x_')) || c.usedSound;
const showHospital = () => dialog(hospital(), h('div', { class: 'row end' }, btn('닫기', closeDlg, 'btn')));
const askDlg = c => dialog(h('h2', {}, '뭐 하니까 그쳤어?'), askBtns(c, closeDlg), h('div', { class: 'row end' }, btn('닫기', closeDlg, 'btn')));
async function mark(c, k) { c.signs = c.signs.includes(k) ? c.signs.filter(s => s !== k) : [...c.signs, k]; await reguess(c); render(); }
/* 하나씩 권하고 "그쳤어"나 "계속 울어"만 누르게 한다. 계속 울면 안 해본 것 가운데 다음을 권한다. */
function tryBox(c, left) {
  const tried = E.REASONS.filter(r => c.signs.includes('x_' + r)), n = left[0]?.reason;
  const again = tried.length ? h('div', { class: 'tried' }, h('span', { class: 'dim' }, '해본 것'), tried.map(r => h('button', { type: 'button', 'aria-label': DID[r] + ' 해본 것에서 빼기', onclick: () => mark(c, 'x_' + r) }, DID[r], h('span', { 'aria-hidden': 'true' }, ' ×')))) : null;
  // 한참 지난 울음은 이제 해볼 수 없으니 이유만 묻는다.
  if (Date.now() - c.t > 3 * HOUR) return h('div', { class: 'try' }, h('p', { class: 'do' }, '뭐 하니까 그쳤어?'), askBtns(c));
  if (!n) return h('div', { class: 'try' }, h('p', { class: 'do' }, '다 해봤는데도 계속 울어'), h('p', { class: 'dim' }, '달래도 몇 시간씩 울거나 평소와 다르게 울면 병원에 물어봐.'), h('div', { class: 'two' }, btn('병원 갈 때인지 보기', showHospital, 'btn main'), btn('이제 그쳤어', () => askDlg(c), 'btn')), again);
  return h('div', { class: 'try' }, h('p', { class: 'do' }, (tried.length ? '이번엔 ' : '먼저 ') + DO[n]),
    h('div', { class: 'two' }, btn('그쳤어', () => setLabel(c, n), 'btn main'), btn('계속 울어', () => mark(c, 'x_' + n), 'btn')),
    n === 'hurt' || c.signs.includes('sharp') ? btn('이럴 땐 바로 병원', showHospital, 'btn wide') : null,
    again, btn('다른 걸 하니까 그쳤어', () => askDlg(c), 'quiet'));
}
function cryCard(c) {
  const left = c.guess.filter(r => !c.signs.includes('x_' + r.reason)), g = left.length ? left : c.guess, sure = g[0].p >= .4, two = g[1] && g[1].p > g[0].p - .08, am = ageM(c.t), k = known(c);
  const chip = ([k, l]) => h('button', { type: 'button', 'aria-pressed': String(c.signs.includes(k)), onclick: () => mark(c, k) }, l);
  const cv = c.pts && h('canvas', { class: 'trace', role: 'img', 'aria-label': '울음의 높낮이' });
  if (cv) requestAnimationFrame(() => trace(cv, c.pts));
  return h('article', { class: 'card' },
    Date.now() - c.t > 5 * MIN ? h('p', { class: 'dim' }, when(c.t) + ' 울음') : null, cv,
    !left.length ? null : h('p', { class: 'answer' }, !k ? '아직은 모르겠어' : !sure ? `잘 모르겠어. 굳이 고르면 ${NAME[g[0].reason]}` : two ? `${NAME[g[0].reason]} 아니면 ${NAME[g[1].reason]}` : SAY[g[0].reason]),
    NOCRY[c.heard] ? h('p', {}, NOCRY[c.heard] + ' 소리는 안 썼어.' + (k ? ' 적어 둔 것만 보고 고른 거야.' : '')) : null,
    h('p', { class: 'dim' }, !k ? '위에서 먹은 시간과 깬 시간을 적으면 추측할 수 있어. 그 전에는 흔한 것부터 권할게.' : because(c)),
    tryBox(c, left),
    h('h3', {}, '이런 모습이 보여?'), h('div', { class: 'chips' }, SIGNS.map(chip)),
    k && left.length ? [h('h3', {}, '다른 가능성까지 보면'), h('ol', { class: 'bars' }, g.slice(0, 4).map(r => h('li', {}, h('span', {}, NAME[r.reason]), h('i', { style: `width:${(r.p * 100).toFixed(1)}%` }), h('b', {}, Math.round(r.p * 100) + '%')))), h('p', { class: 'why' }, ('재서 나온 확률이 아니라 어림한 점수야. ' + soundNote(c)).trim())] : soundNote(c) ? h('p', { class: 'why' }, soundNote(c)) : null,
    am === null || am < 4 ? fold('dunstan', '울기 직전에 들린 소리 고르기', () => [h('div', { class: 'chips' }, SOUNDS.map(chip)), h('p', { class: 'why' }, '던스턴 방식이야. 과학적으로 확인된 적이 없어서 아주 조금만 반영해.')]) : null,
    h('div', { class: 'row foot' }, btn('나중에 적을게', () => { activeId = null; render(); }, 'quiet'), btn('이 기록 지우기', () => dropCry(c), 'quiet')));
}
async function dropCry(c) {
  const au = await req(store('audio', 'readonly').get(c.id)); cries = cries.filter(x => x !== c); await del('cries', c.id); await del('audio', c.id); if (activeId === c.id) activeId = null; relearn(); render();
  toast('지웠어', ['되돌리기', async () => { cries.push(c); await put('cries', c); if (au) await put('audio', au); relearn(); render(); }]);
}
async function openCry(c) {
  const au = await req(store('audio', 'readonly').get(c.id)), kids = [h('h2', {}, when(c.t) + ' 울음')];
  let url;
  if (au) { url = URL.createObjectURL(wav(new Int16Array(au.pcm))); kids.push(h('audio', { controls: true, src: url, style: 'width:100%' })); }
  kids.push(h('p', { class: 'dim', style: 'margin-top:8px' }, `앱 추측: ${NAME[c.guess[0].reason]} ${Math.round(c.guess[0].p * 100)}%. ${because(c)}`));
  if (c.label) kids.push(h('p', {}, '적은 이유: ' + (NAME[c.label] || '모름')));
  kids.push(h('h3', {}, c.label ? '이유 고치기' : '뭐 하니까 그쳤어?'), askBtns(c, closeDlg), h('div', { class: 'row end' }, btn('이 기록 지우기', () => { closeDlg(); dropCry(c); }, 'quiet'), btn('닫기', closeDlg, 'btn')));
  dialog(...kids); if (url) $('#dlg').addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
}
function wav(p) {
  const b = new DataView(new ArrayBuffer(44)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); b.setUint32(4, 36 + p.byteLength, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, E.FS, true); b.setUint32(28, E.FS * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, p.byteLength, true);
  return new Blob([b, p], { type: 'audio/wav' });
}

/* ---------- 화면 ---------- */
let cur = 'now';
function page(p) { cur = p; for (const id of ['now', 'log', 'set']) $('#' + id).hidden = id !== p; document.querySelectorAll('nav button').forEach(b => b.dataset.page === p ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); $('#recbar').hidden = p !== 'now'; }
function render() { if (cur === 'now') drawNow(); if (cur === 'log') drawLog(); if (cur === 'set') drawSet(); }
function drawCare() {
  const now = Date.now(), b = birthT(); $('#title').textContent = S.name ? S.name + ', 왜 울어?' : '왜 울어?';
  if (b !== null) { const d = Math.floor((now - b) / DAY); $('#age').textContent = d < 100 ? `태어난 지 ${d + 1}일` : `${Math.floor(ageM())}개월`; } else $('#age').textContent = '';
  const f = lastEv('feed'), s = lastEv('sleep', 'wake'), d = lastEv('diaper'), ago = e => !e ? '아직 없음' : now - e.t < MIN ? '방금' : span(now - e.t);
  const care = (ic, l, e, act, fn) => h('button', { type: 'button', onclick: fn, 'aria-label': `${l} ${ago(e)}. 누르면 ${act}` }, h('span', {}, icon(ic), l), h('strong', {}, ago(e)), h('em', {}, act));
  const asleep = s?.type === 'sleep';
  $('#care').replaceChildren(care('feed', '먹은 지', f, '지금 먹음', () => addEvent('feed')), care(asleep ? 'sleep' : 'wake', asleep ? '자는 중' : '깬 지', s, asleep ? '지금 깸' : s ? '지금 잠듦' : '방금 깸', () => addEvent(asleep || !s ? 'wake' : 'sleep')), care('diaper', '기저귀 간 지', d, '지금 갊', () => addEvent('diaper')));
}
function drawNow() {
  drawCare(); dock(); const now = Date.now();
  const c = cries.find(x => x.id === activeId), A = $('#active'), wait = cries.filter(x => !x.label && x.id !== activeId && now - x.t < 2 * DAY).sort((a, b) => b.t - a.t);
  if (rec) { if (!$('#live')) A.replaceChildren(h('div', { class: 'card' }, h('p', { class: 'answer', id: 'hear', 'aria-live': 'polite' }, HEAR[0]), h('p', { class: 'dim', id: 'hear2' }, HEAR[1]), h('canvas', { id: 'live', class: 'trace', 'aria-hidden': 'true' }))); }
  else if (c) A.replaceChildren(cryCard(c));
  else {
    const r = E.rhythm(events, now, ageM());
    A.replaceChildren(!S.birth ? h('div', { class: 'card' }, h('p', {}, '생일을 알려주면 개월 수에 맞춰 추측할 수 있어.'), h('label', { class: 'f' }, S.birth ? '태어난 날' : '태어난 날 (눌러서 골라줘)', birthInput()))
      : h('p', { class: 'dim', style: 'margin:14px 2px 0' }, r.feedN >= 4 ? `요즘 ${hrs(Math.round(r.feed * 12) / 12)}쯤마다 먹어.` : '울면 아래 단추를 눌러 10초쯤 들려줘. 먹고 잔 시간을 적어 둘수록 추측할 거리가 늘어.'));
  }
  $('#waiting').replaceChildren(...(wait.length && !rec ? [h('h2', {}, '이유를 안 적은 울음'), h('ul', { class: 'list' }, wait.slice(0, 5).map(c => cryRow(c, true)))] : []));
}
const birthInput = () => h('input', { type: 'date', value: S.birth, max: local(Date.now()).slice(0, 10), onchange: async e => { if (e.target.value && new Date(e.target.value + 'T00:00') > Date.now()) { e.target.value = S.birth; return toast('오늘보다 뒤 날짜는 안 돼.'); } S.birth = e.target.value; await saveSet(); await changed(); } });
/* 지금 화면(open)에서는 누르면 결과 카드를 다시 열고, 기록 화면에서는 창으로 연다. */
function cryRow(c, open) {
  const cv = c.pts ? h('canvas', { 'aria-hidden': 'true' }) : h('span'); if (c.pts) requestAnimationFrame(() => trace(cv, c.pts));
  const text = c.label ? '울음: ' + (NAME[c.label] || '이유 모름') : open ? (known(c) ? NAME[c.guess[0].reason] + ' 같았어' : '이유 적기') : '울음: 이유 안 적음';
  return h('li', {}, h('button', { type: 'button', class: open ? 'wide' : '', onclick: () => { if (!open) return openCry(c); activeId = c.id; render(); scrollTo(0, 0); } }, h('time', {}, open ? when(c.t) : clock(c.t)), icon('cry'), h('span', { class: 'cry' }, text), cv));
}
const eventRow = e => h('li', {}, h('button', { type: 'button', onclick: () => editEvent(e) }, h('time', {}, clock(e.t)), icon(e.type), h('span', {}, EV[e.type])));
function drawLog() {
  const s = E.score(cries), out = [h('header', {}, h('h1', {}, '기록'))], w = model.watch, last = w.log[w.log.length - 1], box = [h('p', { class: 'dim' }, '앱이 처음에 맞힌 울음')];
  if (!s.n) box.push(h('p', {}, '아직 없어. 울음을 듣고 이유를 적으면 앱이 얼마나 맞히는지 여기 나와.'));
  else {
    box.push(h('p', { class: 'score' }, `${s.n}번 중 ${s.hit}번`), h('p', {}, `둘까지 고르면 ${s.hit2}번 맞혔어.`));
    if (s.n >= 30) box.push(h('p', { class: 'why' }, `늘 가장 흔했던 이유만 찍었다면 ${s.common}번. ` + (s.hit - s.common > 1.4 * Math.sqrt(s.n) ? '찍는 것보다 확실히 나아.' : s.hit > s.common ? '아직 우연일 수도 있는 차이야.' : '아직 찍는 것보다 나을 게 없어.')));
    else box.push(h('p', { class: 'why' }, '30번은 넘어야 믿을 만한지 대충 알 수 있어.'));
  }
  box.push(fold('methods', '배우는 방식 점수', () => [
    h('ul', { class: 'methods' }, w.table.map(m => h('li', m.method === w.now ? { class: 'on' } : {}, h('span', {}, METHOD[m.method]), h('b', {}, m.points === null ? '-' : m.points + '점'), h('em', {}, m.method === w.now ? '쓰는 중' : m.n ? `${m.n}번 채점` : '아직')))),
    h('p', { class: 'why' }, '울 때마다 네 방식이 따로 답을 내고, 이유를 적으면 채점해. 최근 기록에서 확실히 앞서는 방식으로 갈아타고, 뒤집히면 되돌아가. 아무거나 찍으면 17점쯤이야.'),
    last ? h('p', { class: 'why' }, `${dayName(last.t)}에 '${METHOD[last.from]}'에서 '${METHOD[last.to]}'${ro(METHOD[last.to])} 바꿨어.`) : null]));
  out.push(h('div', { class: 'card' }, box));
  const items = [...events.map(e => ({ t: e.t, e })), ...cries.map(c => ({ t: c.t, c }))].sort((a, b) => b.t - a.t), lim = new Date().setHours(0, 0, 0, 0) - (logDays - 1) * DAY, days = new Map();
  for (const i of items) if (i.t >= lim) { const k = dayName(i.t, true); if (!days.has(k)) days.set(k, []); days.get(k).push(i); }
  const row = i => i.c ? cryRow(i.c) : eventRow(i.e), today = dayName(Date.now(), true);
  if (!days.has(today)) out.push(h('h2', {}, '오늘'), h('p', { class: 'dim' }, '오늘 적은 기록이 아직 없어.'));
  for (const [k, v] of days) {
    const n = ty => v.filter(i => i.e?.type === ty).length, sum = [['먹음', n('feed')], ['잠', n('sleep')], ['기저귀', n('diaper')], ['울음', v.filter(i => i.c).length]].filter(x => x[1]).map(x => x.join(' ')).join(' · ');
    if (k === today) out.push(h('h2', {}, '오늘'), sum ? h('p', { class: 'dim sum' }, sum) : null, h('ul', { class: 'list' }, v.map(row)));
    else out.push(fold('day' + k, h('span', { class: 'day' }, h('b', {}, k), h('small', {}, sum)), () => h('ul', { class: 'list' }, v.map(row)), 'days'));
  }
  if (items.some(i => i.t < lim)) out.push(btn('더 예전 기록 보기', () => { logDays += 14; drawLog(); }, 'btn wide more'));
  $('#log').replaceChildren(...out.filter(Boolean));
}
const hospital = () => h('div', { class: 'text' }, h('h2', {}, '이럴 땐 앱 말고 병원'), h('ul', {}, ['3개월이 안 됐는데 열이 38도 이상', '축 처지거나 깨워도 잘 안 깸', '숨쉬기 힘들어하거나 입술이 파래짐', '달래도 몇 시간씩 계속 울거나, 평소와 전혀 다르게 날카롭게 욺', '계속 토하거나 잘 못 먹고 소변이 확 줄어듦'].map(t => h('li', {}, t))), h('p', {}, '숨쉬기 힘들어하거나 의식이 흐리면 바로 119.'));
function drawSet() {
  const n = h('input', { type: 'text', value: S.name, maxlength: 12, autocomplete: 'off', onchange: async e => { S.name = e.target.value.trim(); await saveSet(); } });
  $('#set').replaceChildren(h('header', {}, h('h1', {}, '설정')),
    h('div', { class: 'card' }, h('label', { style: 'margin-top:0', class: 'f' }, '아기 이름 (안 적어도 돼)', n), h('label', { class: 'f' }, S.birth ? '태어난 날' : '태어난 날 (눌러서 골라줘)', birthInput()),
      h('label', { class: 'c', style: 'margin-top:10px' }, h('input', { type: 'checkbox', ...(S.keep ? { checked: true } : {}), onchange: async e => { S.keep = e.target.checked; await saveSet(); } }), h('span', {}, '울음 녹음도 남겨서 다시 듣기'))),
    h('div', { class: 'card' }, h('h2', { class: 'top' }, '백업'), h('p', { class: 'dim' }, '기록과 녹음은 이 휴대폰 안에만 있어. 앱을 지우면 같이 지워지니 가끔 백업해 둬. 녹음 소리는 백업에 안 들어가.'),
      h('div', { class: 'two' }, btn('백업 만들기', backup, 'btn'), btn('불러오기', () => $('#file').click(), 'btn'))),
    h('div', { class: 'card hosp' }, hospital()),
    fold('how', '어떻게 추측해?', () => [
      h('p', {}, '울음 번역기가 아니라, 먹고 잔 시간과 보이는 모습으로 어림하는 앱이야. 적어 준 이유가 쌓이면 이 아기에게 맞게 조금씩 바뀌어.'),
      h('p', {}, '배우는 방식 네 가지를 점수로 견줘서 이 아기에게 잘 맞는 쪽을 써. 소리도 그중 하나라 점수가 앞설 때만 쓰는데, 안 쓰게 될 가능성이 커.'),
      h('h3', {}, '근거가 있는 것'),
      h('ul', {}, ['입맛 다시기, 손 빨기, 고개 돌려 찾기는 배고픔 신호 (미국 CDC). 우는 건 배고픔의 늦은 신호야.', '하품, 눈 비비기는 졸림 신호 (클리블랜드 클리닉)', '울음이 맞는지 가리기: 진짜 울음과 생활 소리로 배웠어. 배운 적 없는 녹음 모음에서 울음의 87~96%를 알아들었고, 생활 소리는 5%, 웃음이나 고양이처럼 헷갈리는 소리는 10%쯤 울음으로 착각해. 아이 말소리와 노래를 제일 자주 헷갈려.', '하루 중 시각: 집에서 녹음한 아기 24명의 울음 604개에서 밤과 새벽엔 배고픔이, 저녁엔 안아달라는 울음이 많았어. 이 기록을 앱에 넣고 처음 보는 아기로 재보니, 이유를 적으면서 쓰면 배고픔, 안아줘, 불편함 가운데 첫 추측이 44%, 둘까지 고르면 77% 맞았어. 찍으면 33%, 67%야. 1~4개월 아기 기록이라 더 크면 다를 수 있어.', '먹는 간격은 CDC, 깨어 있는 시간은 클리블랜드 클리닉이 말하는 범위 안에서 골랐어. 아기마다 달라.'].map(t => h('li', {}, t))),
      h('h3', {}, '근거가 약하거나 없는 것'),
      h('ul', {}, ['울음소리로 이유 맞히기: 아기 24명의 울음으로 배고픔·외로움·불편함을 가린 2023년 연구에서 AI 36%, 사람 약 35%였어. 같은 녹음으로 직접 다시 재도 33~36%였어. 찍으면 33%야. 그래서 소리보다 시간을 먼저 봐.', '울음소리로 아픔 알아채기: 평범한 울음 10번 중 1번을 아픔으로 잘못 알리게 해도 아픈 울음의 절반을 놓쳐서 넣지 않았어.', '"네", "아우" 같은 던스턴 방식: 독립된 검증을 찾지 못했어.', '신호마다 몇 점을 줄지, 기저귀 3시간 기준, 다리 오므림을 가스로 보는 것: 자료 없이 어림해서 정했어.'].map(t => h('li', {}, t)))], 'card text'),
    fold('src', '녹음 자료 출처', () => [
      h('p', {}, '울음이 맞는지 가리는 부분은 아래 공개 녹음과 컴퓨터 음성으로 배웠어. 앱에는 녹음이 없고, 녹음을 분석해서 배운 숫자만 들어 있어.'),
      h('ul', {}, [
        ['Donate-a-Cry corpus', 'Donate-a-Cry 캠페인, 정리본 KTH (A. N. Rizal, J. Jan, L. Dürlich, S. Chen). 이용 조건 ODbL 1.0', 'github.com/gveres/donateacry-corpus'],
        ['ESC-50: Dataset for Environmental Sound Classification', 'K. J. Piczak, 2015. 이용 조건 CC BY-NC 3.0 (비상업). 녹음마다의 원작자는 주소 안의 LICENSE에 있어.', 'github.com/karoldvl/ESC-50'],
        ['FSD50K (CC0 녹음만)', 'E. Fonseca, X. Favory, J. Pons, F. Font, X. Serra, 2022. 모음과 분류표 CC BY 4.0, 배운 녹음은 저작권을 푼 CC0. 웃음, 고양이, 비명처럼 헷갈리는 소리를 여기서 배웠어.', 'zenodo.org/records/4060432'],
        ['EnesBabyCries1', 'M. Lockhart-Bouron, A. Anikin, K. Pisanski 외, Communications Psychology, 2023. 저자들이 다시 쓸 수 있게 공개한 자료', 'osf.io/ru7na, doi.org/10.1038/s44271-023-00022-z'],
      ].map(([n, t, u]) => h('li', {}, h('b', {}, n), h('br'), t, h('br'), h('small', {}, u))))], 'card text src'),
    h('div', { class: 'row foot' },
      btn('녹음만 지우기', () => confirmDlg('녹음을 지울까?', '모든 울음 녹음이 지워지고 되돌릴 수 없어. 배운 내용과 기록은 남아.', '녹음 지우기', async () => { await req(store('audio').clear()); toast('녹음을 지웠어'); }), 'quiet'),
      btn('전부 지우기', () => confirmDlg('전부 지울까?', '기록, 녹음, 배운 내용, 설정이 모두 지워지고 되돌릴 수 없어.', '전부 지우기', async () => { for (const s of ['events', 'cries', 'audio', 'kv']) await req(store(s).clear()); location.reload(); }), 'quiet bad')));
}

/* ---------- 백업 ---------- */
function backup() {
  const name = `왜울어_백업_${local(Date.now()).slice(0, 10)}.json`, text = JSON.stringify({ app: 'whycry', v: 1, settings: S, events, cries });
  if (window.Phone) return Phone.save(name, text);
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name }); a.click(); toast('백업 파일을 만들었어. 녹음은 안 들어 있어.');
}
window.onSaved = ok => toast(ok ? '백업했어. 녹음 소리는 안 들어 있어.' : '백업을 저장하지 못했어');
window.onBack = () => { if ($('#dlg').open) { closeDlg(); return true; } if (rec) { cleanRec(); render(); return true; } if (cur !== 'now') { page('now'); render(); return true; } return false; };
window.onHide = () => { if (rec && !rec.done) { cleanRec(); render(); } };
function readBackup(d) {
  const num = Number.isFinite, bad = () => { throw new Error('format'); };
  const list = g => g == null || (Array.isArray(g) && g.length === 6 && g.every(x => NAME[x.reason] && num(x.p)));
  const marks = b => b == null || (typeof b === 'object' && Object.values(b).every(p => Array.isArray(p) && p.length === 6 && p.every(num)));
  if (d?.app !== 'whycry' || !Array.isArray(d.events) || !Array.isArray(d.cries)) bad();
  const ev = d.events.map(e => num(e.id) && num(e.t) && EV[e.type] ? { id: e.id, t: e.t, type: e.type } : bad());
  const cr = d.cries.map(c => num(c.id) && num(c.t) && c.ctx && Array.isArray(c.guess) && c.guess.length === 6 && c.guess.every(g => NAME[g.reason] && num(g.p)) && (c.features === null || (Array.isArray(c.features) && c.features.length === 33 && c.features.every(num))) && (c.label === null || c.label === 'unknown' || NAME[c.label]) && Array.isArray(c.signs) && Array.isArray(c.ctx.signs) && ['feed', 'diaper', 'awake', 'feedR', 'wakeR', 'diaperR'].every(k => c.ctx[k] === null || num(c.ctx[k])) && (c.ctx.hour == null || (num(c.ctx.hour) && c.ctx.hour >= 0 && c.ctx.hour < 24)) && (c.pts == null || (Array.isArray(c.pts) && c.pts.every(p => Array.isArray(p) && p.length === 3 && p.every(num)))) && list(c.first) && marks(c.bets) ? c : bad());
  return { ev, cr, set: { name: String(d.settings?.name || '').slice(0, 12), birth: /^\d{4}-\d\d-\d\d$/.test(d.settings?.birth) ? d.settings.birth : '', keep: d.settings?.keep !== false } };
}
$('#file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = readBackup(JSON.parse(await f.text()));
    confirmDlg('백업을 불러올까?', `돌봄 기록 ${d.ev.length}개, 울음 ${d.cr.length}개. 지금 있는 기록에 합쳐져.`, '불러오기', async () => {
      const m = (a, b) => [...new Map([...a, ...b].map(x => [x.id, x])).values()];
      events = m(d.ev, events); cries = m(d.cr, cries); if (!S.birth) S = d.set; await saveSet(); for (const x of events) await put('events', x); for (const x of cries) await put('cries', x); relearn(); render(); toast('불러왔어');
    });
  } catch { toast('이 앱의 백업 파일이 아니야'); }
};

/* ---------- 시작 ---------- */
$('#rec').onclick = startRec; $('#norec').onclick = () => { if (rec) { cleanRec(); render(); } else newCry(null, null, null); };
document.querySelectorAll('nav button').forEach(b => b.onclick = () => { if (rec) { cleanRec(); } page(b.dataset.page); render(); scrollTo(0, 0); });
document.addEventListener('visibilitychange', () => { if (document.hidden) onHide(); else if (!document.activeElement?.matches('#set input, #now input')) render(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render());
openDb().then(() => { relearn(); render(); $('#dock').inert = false; navigator.storage?.persist?.(); setInterval(() => { if (rec || cur !== 'now') return; if (activeId || $('#now input')) drawCare(); else drawNow(); }, 30e3); }).catch(e => $('#active').replaceChildren(h('div', { class: 'card' }, h('p', {}, '기록을 불러오지 못했어. 앱을 완전히 껐다 켜 줘. 계속 이러면 앱을 지우지 말고 알려줘. (' + (e?.name || e) + ')'))));
