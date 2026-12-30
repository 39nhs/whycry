// node test/engine.test.js [wav ...]   wav를 주면 그 파일의 분석값도 찍는다
const E = require('../www/engine.js'), assert = require('assert'), fs = require('fs');
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const ok = (n, v) => { console.log((v ? 'ok   ' : 'FAIL ') + n); if (!v) process.exitCode = 1; };

function synth({ f0 = 430, fs = 48000, sec = 8, on = 1.0, off = 0.5, noise = 0.003, amp = 0.3, breath = 0.05 }) {
  const x = new Float32Array(fs * sec); let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = (i / fs) % (on + off), g = t < on ? Math.sin(Math.PI * t / on) ** 0.4 : 0;
    ph += 2 * Math.PI * f0 * (1 + 0.12 * Math.sin(Math.PI * Math.min(1, t / on))) / fs;
    let s = 0; for (let h = 1; h <= 10; h++) s += Math.sin(h * ph) / h * (h === 3 ? 2 : 1);
    x[i] = amp * g * (s / 2 + breath * gauss()) + noise * gauss();
  }
  return E.analyze(E.resample(x, fs), null);
}
for (const f of [300, 430, 600, 900]) { const a = synth({ f0: f }); const r = a.f0 / f; ok(`음높이 ${f}Hz -> ${a.f0.toFixed(0)}, 울음 ${a.isCry}, ${a.bursts}번`, a.isCry && r > 0.99 && r < 1.14); }
{ const a = synth({ off: 0.02, sec: 6 }); ok('쉬지 않고 우는 소리', a.isCry); }
{ const a = synth({ fs: 44100 }); ok('44.1kHz', a.isCry && Math.abs(a.bursts - 6) <= 1); }
{ const a = synth({ f0: 140 }); ok('어른 낮은 목소리 거름: ' + a.why, !a.isCry && a.why === 'adult'); }
{ const x = Float32Array.from({ length: 16000 * 6 }, () => 0.1 * gauss()); const a = E.analyze(x, null); ok('바람·물소리 거름: ' + a.why, !a.isCry); }
{ const a = E.analyze(new Float32Array(16000 * 6)); ok('무음: ' + a.why, a.why === 'quiet'); }
{ const x = new Float32Array(48000); for (let i = 0; i < x.length; i++) x[i] = Math.sin(2 * Math.PI * 15000 * i / 48000); const y = E.resample(x, 48000); ok('접힘 소리 막기 ' + E.rmsDb(y.subarray(500, 8000)).toFixed(0) + 'dB', E.rmsDb(y.subarray(500, 8000)) < -45); }

const H = 3600e3, now = Date.UTC(2027, 0, 1), top = (ev, age, s) => E.predict(E.learn([], now), E.context(ev, now, age, s), null);
const show = r => r.slice(0, 3).map(x => x.reason + ' ' + Math.round(x.p * 100)).join(', ');
const cases = [
  ['먹은 지 3시간, 깬 지 30분', [{ type: 'feed', t: now - 3.2 * H }, { type: 'wake', t: now - .5 * H }, { type: 'diaper', t: now - .5 * H }], 2, [], 'hungry'],
  ['먹은 지 1시간, 깬 지 2시간', [{ type: 'feed', t: now - 1 * H }, { type: 'wake', t: now - 2 * H }, { type: 'diaper', t: now - 1 * H }], 2, [], 'sleepy'],
  ['막 먹고 다리 오므림', [{ type: 'feed', t: now - .3 * H }, { type: 'wake', t: now - .5 * H }, { type: 'diaper', t: now - .5 * H }], 1, ['legs'], 'gas'],
  ['기록 없음 + 하품', [], 4, ['yawn'], 'sleepy'],
];
for (const [n, ev, a, s, want] of cases) { const r = top(ev, a, s); ok(`${n}: ${show(r)}`, r[0].reason === want && Math.abs(r.reduce((q, x) => q + x.p, 0) - 1) < 1e-9); }
console.log('기록 전혀 없음:', show(top([], null, [])));

{ // 하루 중 시각: 새벽엔 배고픔, 저녁엔 안아줘 쪽으로 조금. 시각이 없는 예전 기록도 그대로 센다
  const at = h => { const d = new Date(now); d.setHours(h, 0, 0, 0); const r = E.predict(E.learn([], now), E.context([], +d, 2, []), null), o = {}; r.forEach(x => o[x.reason] = x.p); return o; }, a = at(4), b = at(19);
  ok(`새벽 4시 배고픔 ${Math.round(a.hungry * 100)} 안아줘 ${Math.round(a.cuddle * 100)}, 저녁 7시 ${Math.round(b.hungry * 100)} ${Math.round(b.cuddle * 100)}`, a.hungry > b.hungry && b.cuddle > a.cuddle && b.cuddle > b.hungry && a.hungry - b.hungry < .2);
  const c = E.context([], now, 2, []); delete c.hour; ok('시각 없는 예전 기록', E.learn([{ t: now, label: 'sleepy', features: null, ctx: c }], now).W.slow.flat().every(w => [...(w.length ? w : [w])].every(Number.isFinite)));
}
{ // 덜 흔들리기: 기록 하나에 조금, 스무 번이면 확실히
  const mk = t => [{ type: 'feed', t: t - 2 * H }, { type: 'wake', t: t - 1.2 * H }, { type: 'diaper', t: t - H }], c = E.context(mk(now), now, 2, []);
  const P = n => E.predict(E.learn([...Array(n)].map((_, i) => { const t = now - (n - i) * 5 * H; return { t, label: 'sleepy', features: null, ctx: E.context(mk(t), t, 2, []) }; }), now), c, null).find(x => x.reason === 'sleepy').p * 100;
  const v = [0, 1, 5, 20].map(P); console.log('재우니까 0/1/5/20번:', v.map(x => x.toFixed(0) + '%').join(' '));
  ok('첫 기록에 10%p 안쪽', v[1] - v[0] > 0 && v[1] - v[0] < 10); ok('쌓이면 배움', v[3] > 65);
  const x = E.predict(E.learn([], now), E.context([{ type: 'feed', t: now - 3 * H }], now, 2, ['x_hungry']), null); ok('먹여봐도 울면 배고픔이 내려감: ' + show(x), x[0].reason !== 'hungry');
  const old = { t: now, label: 'gas', ctx: c, guess: x, features: null }; ok('예전 판 기록도 셈', E.score([old]).n === 1);
}

{ // 소리를 조금씩 넣어도 한꺼번에 넣은 것과 같은가, 따라올 만큼 빠른가
  for (const fs of [48000, 44100]) {
    const x = Float32Array.from({ length: fs * 10 }, (_, i) => .2 * Math.sin(i * 2 * Math.PI * (500 + 200 * Math.sin(i / fs)) / fs) + .02 * gauss()), whole = E.resample(x, fs), one = new E.Listener(16000).push(whole);
    const L = new E.Listener(fs), T = []; for (let i = 0; i < x.length; i += 1024) { const t = performance.now(); L.push(x.subarray(i, i + 1024), i + 1024 >= x.length); T.push(performance.now() - t); }
    const all = T.reduce((a, v) => a + v, 0); T.sort((a, b) => a - b);
    ok(`${fs}Hz를 조금씩: 소리와 점수가 같음`, L.n === whole.length && whole.every((v, i) => v === L.x[i]) && L.best === one.best);
    ok(`실시간의 ${(100 * all / 10000).toFixed(1)}%만 씀 (21ms 소리에 ${T[T.length >> 1].toFixed(2)}ms)`, all < 2000);
  }
}
{ // 울음 가리기 모델: 파이썬에서 배운 것과 같은 값이 나오나 (자료가 있을 때만)
  const D = process.env.CRY_DATA || __dirname + '/../data', p = D + '/parity.json';
  if (fs.existsSync(p)) {
    const read = r => { const f = fs.openSync(`${D}/${r.s}.pcm`), b = Buffer.alloc(r.n * 2); fs.readSync(f, b, 0, r.n * 2, r.o * 2); fs.closeSync(f); return Float32Array.from(new Int16Array(b.buffer, b.byteOffset, r.n), v => v / 32768); };
    const d = Math.max(...JSON.parse(fs.readFileSync(p)).map(r => Math.abs(new E.Listener(16000).push(read(r)).best - r.p))); ok('모델 값 일치, 최대 차이 ' + d.toFixed(3), d < 0.15);
  }
}
{ // 점수 감시: 앞서는 방식으로 갈아타고, 뒤집히면 되돌아온다. 점수가 비슷하면 가만히 있는다.
  const P = (k, v) => E.REASONS.map((_, i) => i === k ? v : (1 - v) / 5), rec = (i, s, f) => ({ t: now + i * H, label: 'hungry', bets: { basic: P(0, .2), slow: P(0, s), fast: P(0, f) } });
  const j = () => (rnd() - .5) * .06, up = [...Array(20)].map((_, i) => rec(i, .3 + j(), .5 + j())), down = [...Array(40)].map((_, i) => rec(20 + i, .5 + j(), .25 + j()));
  ok('앞서는 방식으로', E.watch(up).now === 'fast'); ok('11번까지는 안 바꿈', E.watch(up.slice(0, 11)).now === 'slow'); ok('뒤집히면 되돌아옴', E.watch([...up, ...down]).now === 'slow');
  const flat = [...Array(40)].map((_, i) => { const v = .3 + j(); return rec(i, v, v + j() * .2); }); ok('비슷하면 그대로', E.watch(flat).log.length <= 1);
  ok('이유 모르는 울음은 안 셈', E.watch(up.map(c => ({ ...c, label: 'unknown' }))).n === 0);
  const M = E.learn([], now), b = E.bets(M, E.context([], now, 2, []), null); ok('답의 합은 1', Object.values(b).every(p => Math.abs(p.reduce((a, x) => a + x, 0) - 1) < 1e-3) && !b.sound);
}

for (const p of process.argv.slice(2)) {
  const b = fs.readFileSync(p); let o = 12, fmt, data;
  while (o < b.length - 8) { const id = b.toString('latin1', o, o + 4), n = b.readUInt32LE(o + 4); if (id === 'fmt ') fmt = { t: b.readUInt16LE(o + 8), ch: b.readUInt16LE(o + 10), fs: b.readUInt32LE(o + 12), bit: b.readUInt16LE(o + 22) }; if (id === 'data') data = b.subarray(o + 8, o + 8 + n); o += 8 + n + (n & 1); }
  const by = fmt.bit / 8, m = Math.min(fmt.fs * 12, Math.floor(data.length / by / fmt.ch)), x = new Float32Array(m);
  for (let i = 0; i < m; i++) { const q = i * by * fmt.ch; x[i] = by === 2 ? data.readInt16LE(q) / 32768 : by === 3 ? data.readIntLE(q, 3) / 8388608 : fmt.t === 3 ? data.readFloatLE(q) : data.readInt32LE(q) / 2147483648; }
  const a = E.analyze(E.resample(x, fmt.fs)); console.log(p.split('/').pop(), JSON.stringify({ isCry: a.isCry, why: a.why, f0: a.f0 | 0, voiced: +(a.voicedSec || 0).toFixed(1), bursts: a.bursts }));
}
