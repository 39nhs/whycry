/* 소리 분석과 추측. 화면과 무관한 순수 계산만 있어서 브라우저와 Node 양쪽에서 돈다. */
(function (root) {
'use strict';

const FS = 16000, N = 512, HOP = 256, F0_MIN = 130, F0_MAX = 1600;
const FEATURE_VERSION = 1;
const MODEL = typeof module !== 'undefined' && module.exports ? require('./model.js') : root.CRY_MODEL || (typeof CRY_MODEL !== 'undefined' ? CRY_MODEL : null);

/* ---------- 소리 ---------- */

/* 저역 통과(창 씌운 sinc) 뒤 다시 뽑기. 높은 소리가 접혀 내려오는 것을 막는다.
   소리가 들어오는 대로 조금씩 바꿀 수 있고, 곱할 값은 한 번만 계산해 두고 다시 쓴다. */
class Resampler {
  constructor(from) { this.from = from; this.ratio = from / FS; this.half = Math.ceil(12 * Math.max(1, this.ratio)); this.cut = Math.min(1, FS / from) * 0.94; this.ker = new Map(); this.buf = new Float32Array(0); this.base = 0; this.i = 0; }
  kernel(c, a) {      // 자리(소수 부분)가 같으면 곱할 값도 같다
    const k = Math.round((c - a) * 1e6); let w = this.ker.get(k);
    if (!w) {
      w = new Float64Array(2 * this.half + 1);
      for (let j = 0; j < w.length; j++) { const d = a + j - c, p = Math.PI * d * this.cut; w[j] = Math.abs(d) > this.half + 1e-9 ? 0 : (Math.abs(p) < 1e-9 ? 1 : Math.sin(p) / p) * (0.5 + 0.5 * Math.cos(Math.PI * d / (this.half + 1))); }
      if (this.ker.size < 2000) this.ker.set(k, w);
    }
    return w;
  }
  push(x, last) {
    if (this.from === FS) return Float32Array.from(x);
    const b = new Float32Array(this.buf.length + x.length); b.set(this.buf); b.set(x, this.buf.length);
    const end = this.base + b.length, out = [], total = Math.floor(end / this.ratio);
    for (;; this.i++) {
      const c = this.i * this.ratio, a = Math.ceil(c - this.half - 1e-9);
      if (last ? this.i >= total : a + 2 * this.half >= end) break;
      const w = this.kernel(c, a); let v = 0, n = 0;
      for (let j = 0; j < w.length; j++) { const q = a + j - this.base; if (q >= 0 && q < b.length) { v += b[q] * w[j]; n += w[j]; } }
      out.push(n ? v / n : 0);
    }
    const keep = Math.min(b.length, Math.max(0, Math.ceil(this.i * this.ratio - this.half - 1) - this.base)); this.buf = b.slice(keep); this.base += keep;
    return Float32Array.from(out);
  }
}
const resample = (x, from) => new Resampler(from).push(x, true);

const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
const cosT = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N));
const sinT = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin(2 * Math.PI * i / N));

function powerSpectrum(frame) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) {
    re[j] = frame[i] * hann[i];
    let m = N >> 1;
    while (m >= 1 && (j & m)) { j ^= m; m >>= 1; }
    j |= m;
  }
  for (let len = 2; len <= N; len <<= 1) {
    const h = len >> 1, step = N / len;
    for (let i = 0; i < N; i += len) for (let k = 0; k < h; k++) {
      const c = cosT[k * step], s = -sinT[k * step], a = i + k, b = a + h;
      const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
  const p = new Float64Array(N / 2 + 1);
  for (let i = 0; i <= N / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i];
  return p;
}

const mel = f => 2595 * Math.log10(1 + f / 700), imel = m => 700 * (10 ** (m / 2595) - 1);
const BANDS = 24, CEPS = 12;
const bank = (from, to, count) => {
  const lo = mel(from), hi = mel(to), e = Array.from({ length: count + 2 }, (_, i) => imel(lo + (hi - lo) * i / (count + 1)) * N / FS);
  return Array.from({ length: count }, (_, b) => {
    const w = [];
    for (let k = Math.ceil(e[b]); k <= Math.floor(e[b + 2]); k++)
      w.push([k, k <= e[b + 1] ? (k - e[b]) / (e[b + 1] - e[b]) : (e[b + 2] - k) / (e[b + 2] - e[b + 1])]);
    return w;
  });
};
const melBank = bank(100, 7800, BANDS);
// 인식 모델은 3.7kHz 아래만 본다. 녹음기마다 다른 높은 쪽을 보면 울음이 아니라 녹음기를 외운다.
const NB = 28, netBank = bank(200, 3700, NB);

/* 음높이: 정규화 자기상관. 한 옥타브 낮게 잡는 실수를 막으려고 충분히 높은 첫 봉우리를 고른다. */
function pitch(frame) {
  const lo = Math.floor(FS / F0_MAX), hi = Math.ceil(FS / F0_MIN), r = new Float64Array(hi + 2), x = new Float64Array(N), sq = new Float64Array(N + 1);
  let mean = 0;
  for (let i = 0; i < N; i++) mean += frame[i];
  mean /= N;
  for (let i = 0; i < N; i++) { x[i] = frame[i] - mean; sq[i + 1] = sq[i] + x[i] * x[i]; }
  for (let lag = lo - 1; lag <= hi + 1; lag++) {
    let s = 0; const a = sq[N - lag], b = sq[N] - sq[lag];
    for (let i = 0; i + lag < N; i++) s += x[i] * x[i + lag];
    r[lag] = a > 0 && b > 0 ? s / Math.sqrt(a * b) : 0;
  }
  const peaks = [];
  for (let l = lo; l <= hi; l++) if (r[l] > r[l - 1] && r[l] >= r[l + 1] && r[l] > 0.3) peaks.push(l);
  if (!peaks.length) return { f0: 0, clarity: 0 };
  const top = Math.max(...peaks.map(l => r[l])), l = peaks.find(p => r[p] >= 0.88 * top);
  const d = r[l - 1] - 2 * r[l] + r[l + 1], shift = d ? 0.5 * (r[l - 1] - r[l + 1]) / d : 0;
  return { f0: FS / (l + shift), clarity: Math.min(1, r[l]) };
}

const rmsDb = f => { let s = 0; for (const v of f) s += v * v; return 10 * Math.log10(s / f.length + 1e-10); };
const quant = (a, q) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), p = (s.length - 1) * q, i = Math.floor(p); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (p - i); };
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const sd = a => { const m = avg(a); return Math.sqrt(avg(a.map(v => (v - m) ** 2))); };

/* ---------- 울음 가리기: 소리가 들어오는 대로 도는 작은 신경망 ---------- */
/* 숫자 풀기: 정수로 줄여 둔 값 × 줄마다의 배율 */
function unpack(M) {
  if (M.L) return M.L;
  const L = {};
  for (const [k, v] of Object.entries(M.w)) {
    const raw = typeof atob === 'function' ? atob(v.q) : Buffer.from(v.q, 'base64').toString('latin1'), n = v.s.length, row = raw.length / n, w = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) w[i] = (raw.charCodeAt(i) << 24 >> 24) * v.s[Math.floor(i / row)];
    L[k] = { w, b: Float32Array.from(v.b), row };
  }
  Object.defineProperty(M, 'L', { value: L }); return L;
}
/* 16ms마다 한 칸씩 넣고, 32ms마다 울음 점수를 하나 낸다. 앞에 나온 소리만 보므로 기다릴 것이 없다. */
class CryNet {
  constructor(M) {
    this.L = unpack(M); this.c1 = this.L.a.b.length; this.c2 = this.L.b.b.length; this.c = this.L.c.b.length; this.dil = M.dil; this.n = 0; this.ref = -Infinity;
    this.x = Array.from({ length: 5 }, () => new Float32Array(NB + 4)); this.a = Array.from({ length: 3 }, () => new Float32Array(this.c1 * 16)); this.h = this.dil.map(d => Array.from({ length: 4 * d + 1 }, () => new Float32Array(this.c)));
    this.top = M.top; this.win = new Float32Array(M.win).fill(-8); this.k = 0; this.score = -8;
  }
  push(m) {           // m: 로그 세기 28칸. 점수가 새로 나오면 true
    let e = 0; for (const v of m) e += Math.exp(v); e = Math.log(e);
    this.ref = Math.max(e, this.ref - 0.01); const t = this.n++, x = this.x[t % 5];
    for (let b = 0; b < NB; b++) x[b + 2] = (Math.max(-10, Math.min(0, m[b] - this.ref)) + 5) / 3;
    if (t % 2) return false;
    const u = t / 2, { a: A, b: B, c: C, o: O } = this.L, { c1, c2, c } = this, y = this.a[u % 3];
    for (let q = 0; q < c1; q++) for (let f = 0; f < 14; f++) { let v = A.b[q]; for (let i = 0; i < 5; i++) { const r = this.x[(t + 1 + i) % 5], w = q * 25 + i * 5, g = 2 * f; v += A.w[w] * r[g] + A.w[w + 1] * r[g + 1] + A.w[w + 2] * r[g + 2] + A.w[w + 3] * r[g + 3] + A.w[w + 4] * r[g + 4]; } y[q * 16 + f + 1] = v > 0 ? v : 0; }
    const z = new Float32Array(c2 * 7);
    for (let q = 0; q < c2; q++) for (let f = 0; f < 7; f++) { let v = B.b[q]; for (let p = 0; p < c1; p++) for (let i = 0; i < 3; i++) { const r = this.a[(u + 1 + i) % 3], w = (q * c1 + p) * 9 + i * 3, g = p * 16 + 2 * f; v += B.w[w] * r[g] + B.w[w + 1] * r[g + 1] + B.w[w + 2] * r[g + 2]; } z[q * 7 + f] = v > 0 ? v : 0; }
    let v = new Float32Array(c); const lin = (P, i, o, relu) => { for (let q = 0; q < o.length; q++) { let s = P.b[q]; const w = q * i.length; for (let p = 0; p < i.length; p++) s += P.w[w + p] * i[p]; o[q] = relu && s < 0 ? 0 : s; } };
    lin(C, z, v, true);
    this.dil.forEach((d, j) => {
      const H = this.h[j], n = H.length, D = this.L['d' + j], P = this.L['p' + j], g = new Float32Array(c), o = new Float32Array(c); H[u % n].set(v);
      for (let q = 0; q < c; q++) { let s = D.b[q]; for (let i = 0; i < 5; i++) s += D.w[q * 5 + i] * H[(u + n - (4 - i) * d) % n][q]; g[q] = s > 0 ? s : 0; }
      lin(P, g, o, false); for (let q = 0; q < c; q++) o[q] += v[q]; v = o;
    });
    let s = O.b[0]; for (let q = 0; q < c; q++) if (v[q] > 0) s += O.w[q] * v[q];
    this.win[u % this.win.length] = this.last = Math.max(-8, Math.min(8, s));
    if (u % 4 === 0) { const w = Float32Array.from(this.win).sort(); let r = 0; for (let i = w.length - this.top; i < w.length; i++) r += w[i]; this.score = r / this.top; }
    return true;
  }
}
/* 마이크 소리를 조금씩 받아 16kHz로 바꾸면서 바로 듣는다. best: 지금까지 가장 울음 같았던 점수, at: 울음이라고 처음 안 때(초) */
class Listener {
  constructor(from, M = MODEL, max = 12) { this.M = M; this.r = new Resampler(from); this.x = new Float32Array(max * FS); this.n = 0; this.i = 0; this.net = M && new CryNet(M); this.best = -8; this.at = null; }
  get sound() { return this.x.subarray(0, this.n); }
  get seconds() { return this.n / FS; }
  push(chunk, last) {
    let y = this.r.push(chunk, last); y = y.subarray(0, this.x.length - this.n); this.x.set(y, this.n); this.n += y.length;
    if (this.net) for (; this.i + N <= this.n; this.i += HOP) if (this.net.push(netMel(this.x.subarray(this.i, this.i + N))) && this.net.score > this.best) { this.best = this.net.score; if (this.at === null && this.best > this.M.t) this.at = (this.i + N) / FS; }
    return this;
  }
}
function netMel(f) { const ps = powerSpectrum(f), m = new Float32Array(NB); for (let b = 0; b < NB; b++) { let v = 1e-9; for (const [k, g] of netBank[b]) v += ps[k] * g; m[b] = Math.log(v); } return m; }

/* 녹음 하나 -> 특징값. x는 16kHz 단일 채널. M이 없으면 울음인지는 간단한 규칙으로만 본다. best는 듣는 동안 이미 잰 점수. */
function analyze(x, M = MODEL, best) {
  const frames = [];
  for (let i = 0; i + N <= x.length; i += HOP) {
    const f = x.subarray(i, i + N);
    frames.push({ i, db: rmsDb(f) });
  }
  const none = why => ({ isCry: false, why, version: FEATURE_VERSION, seconds: x.length / FS });
  if (frames.length < 30) return none('short');
  const dbs = frames.map(f => f.db), peak = quant(dbs, 0.98), floor = quant(dbs, 0.05);
  if (peak < -52) return none('quiet');
  // 숨 고르는 틈이 거의 없이 계속 울면 바닥값도 울음이므로 문턱을 바닥값에만 걸지 않는다.
  const thr = Math.min(Math.max(floor + 8, peak - 28), peak - 12);
  for (const f of frames) {
    f.on = f.db > thr;
    if (!f.on) continue;
    const s = x.subarray(f.i, f.i + N), p = pitch(s);
    f.voiced = p.clarity > 0.55; f.f0 = p.f0; f.cl = p.clarity;
    const ps = powerSpectrum(s);
    let e = 0, c = 0;
    for (let k = 3; k < ps.length; k++) { e += ps[k]; c += ps[k] * k; }
    f.cent = Math.log2(Math.max(80, c / (e || 1) * FS / N));
    const lm = melBank.map(w => { let v = 1e-9; for (const [k, g] of w) v += ps[k] * g; return Math.log(v); });
    f.cep = Array.from({ length: CEPS }, (_, q) => { let v = 0; for (let b = 0; b < BANDS; b++) v += lm[b] * Math.cos(Math.PI * (q + 1) * (b + 0.5) / BANDS); return v / BANDS; });
  }
  // 울음 한 번 한 번(숨 사이)으로 나누기
  const sec = HOP / FS, bursts = [];
  let cur = null;
  frames.forEach((f, i) => {
    if (!f.on) return;
    if (cur && (i - cur.b) * sec <= 0.09) cur.b = i; else bursts.push(cur = { a: i, b: i });
  });
  const cry = bursts.filter(b => (b.b - b.a + 1) * sec >= 0.13);
  const on = frames.filter(f => f.on), v = on.filter(f => f.voiced);
  const f0s = v.map(f => Math.log2(f.f0)), f0med = quant(f0s, 0.5);
  const voicedSec = v.length * sec, share = v.length / Math.max(1, on.length);
  const base = { version: FEATURE_VERSION, seconds: x.length / FS, f0: v.length ? 2 ** f0med : 0, voicedSec };
  if (M) { base.cryScore = +(best ?? new Listener(FS, M, base.seconds + 1).push(x).best).toFixed(3); if (base.cryScore <= M.t) return { ...base, isCry: false, why: 'other' }; }
  if (voicedSec < (M ? 0.3 : 0.6) || (!M && share < 0.3)) return { ...base, isCry: false, why: 'noise' };
  if (2 ** f0med < 240) return { ...base, isCry: false, why: 'adult' };

  const dur = cry.map(b => (b.b - b.a + 1) * sec);
  const gaps = cry.slice(1).map((b, i) => (b.a - cry[i].b) * sec);
  const slopes = [], onset = [], body = [];
  for (const b of cry) {
    const fs = frames.slice(b.a, b.b + 1).filter(f => f.on), vv = fs.filter(f => f.voiced);
    onset.push(...fs.slice(0, 12)); body.push(...fs.slice(12));
    if (vv.length >= 8) {
      const h = vv.length >> 1;
      slopes.push(avg(vv.slice(h).map(f => Math.log2(f.f0))) - avg(vv.slice(0, h).map(f => Math.log2(f.f0))));
    }
  }
  const total = frames.length * sec, C = q => on.map(f => f.cep[q]);
  const features = [
    f0med, quant(f0s, 0.9), quant(f0s, 0.75) - quant(f0s, 0.25), avg(slopes),
    v.filter(f => f.f0 > 800).length / v.length,
    avg(v.map(f => f.cl)), 1 - share,
    Math.log(quant(dur, 0.5) || 0.13), Math.log(gaps.length ? quant(gaps, 0.5) : 1), cry.length / total,
    on.length / frames.length, sd(on.map(f => f.db)),
    avg(on.map(f => f.cent)), sd(on.map(f => f.cent)),
    body.length ? avg(onset.map(f => f.cent)) - avg(body.map(f => f.cent)) : 0,
    ...Array.from({ length: CEPS }, (_, q) => avg(C(q))),
    ...Array.from({ length: 6 }, (_, q) => sd(C(q))),
  ].map(n => Number.isFinite(n) ? +n.toFixed(5) : 0);
  return { ...base, isCry: true, features, bursts: cry.length, burstSec: quant(dur, 0.5) };
}

/* ---------- 이유 추측 ---------- */

const REASONS = ['hungry', 'sleepy', 'gas', 'diaper', 'cuddle', 'hurt'];
const H = 3600e3, DAY = 24 * H;

/* 몸짓·입 모양. 소리보다 믿을 만하지만 정답은 아니라서 정해진 만큼만 더한다. */
const SIGNS = {
  root: { hungry: 1.6 }, hand: { hungry: 0.8 }, yawn: { sleepy: 1.7 }, eyes: { sleepy: 1.3 },
  legs: { gas: 1.4 }, arch: { gas: 0.7, hurt: 0.4 }, look: { cuddle: 1.0 }, sharp: { hurt: 1.5 },
  // 해봤는데 계속 우는 것: 그 이유는 아닐 가능성이 크다.
  x_hungry: { hungry: -2.2 }, x_sleepy: { sleepy: -1.5 }, x_gas: { gas: -1.5 }, x_diaper: { diaper: -2.5 }, x_cuddle: { cuddle: -2 },
  // 던스턴 방식의 울기 직전 소리: 근거가 약해서 작게만 더한다.
  d_neh: { hungry: 0.4 }, d_owh: { sleepy: 0.4 }, d_eh: { gas: 0.4 }, d_eairh: { gas: 0.4 }, d_heh: { diaper: 0.2, hurt: 0.2 },
};

const sig = x => 1 / (1 + Math.exp(-x));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function table(age, rows) { for (const [m, v] of rows) if (age < m) return v; return rows[rows.length - 1][1]; }
const usualFeed = age => table(age, [[1, 2.5], [3, 3], [6, 3.5], [12, 4], [99, 4.5]]);
const usualWake = age => table(age, [[1, 0.9], [3, 1.4], [5, 1.9], [7, 2.5], [10, 3.2], [14, 4], [99, 5.5]]);

/* 최근 기록에서 이 아기의 간격을 구한다. 기록이 적으면 월령 평균 쪽에 머문다. */
function rhythm(events, now, ageMonths) {
  const age = ageMonths == null ? 2.5 : ageMonths;
  const ev = events.filter(e => e.t <= now && e.t > now - 7 * DAY).sort((a, b) => a.t - b.t);
  const feeds = ev.filter(e => e.type === 'feed').map(e => e.t), wakes = [];
  const fg = feeds.slice(1).map((t, i) => (t - feeds[i]) / H).filter(g => g > 0.75 && g < 8).slice(-20);
  let woke = null;
  for (const e of ev) {
    if (e.type === 'wake') woke = e.t;
    if (e.type === 'sleep') { if (woke) { const g = (e.t - woke) / H; if (g > 0.25 && g < 10) wakes.push(g); } woke = null; }
  }
  const mix = (prior, a) => (prior * 6 + quant(a, 0.5) * a.length) / (6 + a.length);
  return { feed: mix(usualFeed(age), fg), wake: mix(usualWake(age), wakes.slice(-20)), feedN: fg.length, wakeN: wakes.length };
}

function context(events, now, ageMonths, signs) {
  const last = t => { let m = null; for (const e of events) if (e.type === t && e.t <= now && (m === null || e.t > m)) m = e.t; return m; };
  const since = t => { const m = last(t); return m === null || now - m > 18 * H ? null : (now - m) / H; };
  const r = rhythm(events, now, ageMonths), feed = since('feed'), diaper = since('diaper');
  const s = last('sleep'), w = last('wake');
  // 잠든 기록이 더 나중이면 방금 깬 것으로 본다.
  const awake = s !== null && (w === null || s > w) ? (now - s < 18 * H ? 0 : null) : since('wake');
  return { feed, diaper, awake, feedR: feed === null ? null : feed / r.feed, wakeR: awake === null ? null : awake / r.wake,
    diaperR: diaper === null ? null : diaper / 3, age: ageMonths, hour: hourOf(now), signs: signs || [] };
}

/* 하루 중 시각마다 이유가 흔한 정도. 집에서 녹음한 아기 24명(1~4개월)의 울음 604개로 배웠다(tools/ctxapp.py).
   [늘, 새벽 6시쯤에 크고 저녁 6시쯤에 작음, 자정에 크고 낮 12시에 작음] */
const HOUR = { hungry: [0.11, 0.18, 0.12], cuddle: [0.19, -0.34, 0.07], other: [-0.3, 0.15, -0.18], feed: 0.7 };   // feed: 먹은 시간을 믿는 세기. 1이면 너무 자신했다
const hourOf = t => { const d = new Date(t); return d.getHours() + d.getMinutes() / 60; };
const wave = h => h == null ? [0, 0] : [Math.sin(h * Math.PI / 12), Math.cos(h * Math.PI / 12)];
function priorLogits(c) {
  const old = c.age != null && c.age >= 6;
  const z = {
    hungry: c.feedR === null ? 0.2 : 0.2 + HOUR.feed * (-1.5 + 2.8 * sig((c.feedR - 0.75) * 7)),
    sleepy: c.wakeR === null ? 0 : -1.4 + 2.8 * sig((c.wakeR - 0.85) * 7),
    gas: (c.feed === null ? -0.5 : c.feed < 0.75 ? 0.9 : -0.9) - (old ? 0.8 : 0),
    diaper: c.diaperR === null ? -0.6 : -1.4 + 1.6 * sig((c.diaperR - 0.9) * 6),
    cuddle: 0, hurt: -1.2,   // 집에서 녹음한 2023년 연구에서 외로움이 배고픔만큼 흔했다
  };
  if (c.hour != null) { const [a, b] = wave(c.hour); for (const k of REASONS) { const w = k === 'sleepy' ? null : HOUR[k] || HOUR.other; if (w) z[k] += (w[0] + w[1] * a + w[2] * b) * (old ? 0.5 : 1); } }
  for (const s of c.signs) for (const [k, v] of Object.entries(SIGNS[s] || {})) z[k] += v;
  return REASONS.map(k => z[k]);
}

const LEARN_SIGNS = ['root', 'hand', 'yawn', 'eyes', 'legs', 'arch', 'look', 'sharp'];   // 이 아기에게 이 모습이 정말 그 뜻인지도 배운다
const ctxVec = c => [1, c.feedR === null ? 0 : clamp(c.feedR, 0, 2) - 0.8, c.wakeR === null ? 0 : clamp(c.wakeR, 0, 2) - 0.8,
  c.diaperR === null ? 0 : clamp(c.diaperR, 0, 2) - 0.8, c.feed !== null && c.feed < 0.75 ? 1 : 0,
  ...LEARN_SIGNS.map(k => c.signs.includes(k) ? 1 : 0)];

function softmax(z) { const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s); }

/* 월령 상식을 출발점으로 두고 이 아기의 기록만큼만 옮겨 가는 다항 로지스틱 회귀 */
function trainContext(rows, PULL) {
  const K = REASONS.length, D = 5 + LEARN_SIGNS.length, W = Array.from({ length: K }, () => new Float64Array(D));
  if (!rows.length) return W;
  // PULL이 클수록 천천히 배운다. 3이면 첫 기록 하나에 평균 4%p쯤 움직인다.
  const total = rows.reduce((s, r) => s + r.w, 0), lr = 1 / (0.5 * total * 3 + PULL);
  for (let it = 0; it < 250; it++) {
    const G = W.map(w => w.map((v, d) => v * PULL));
    for (const r of rows) {
      const p = softmax(r.off.map((o, k) => o + dot(W[k], r.x)));
      for (let k = 0; k < K; k++) { const g = r.w * (p[k] - (k === r.y ? 1 : 0)); for (let d = 0; d < D; d++) G[k][d] += g * r.x[d]; }
    }
    for (let k = 0; k < K; k++) for (let d = 0; d < D; d++) W[k][d] -= lr * G[k][d];
  }
  return W;
}
function dot(a, b) { let s = 0; for (let i = 0; i < b.length; i++) s += a[i] * b[i]; return s; }

/* 소리: 이유별 평균에서 얼마나 떨어졌나. 표본이 적은 이유는 전체 평균으로 당겨 둔다. */
const MIN_PER = 5;
function trainSound(rows) {
  const s = rows.filter(r => r.f);
  if (s.length < 10) return null;
  const D = s[0].f.length, W = s.reduce((a, r) => a + r.w, 0), mean = new Float64Array(D);
  for (const r of s) for (let d = 0; d < D; d++) mean[d] += r.w * r.f[d] / W;
  const cls = REASONS.map((_, k) => {
    const m = s.filter(r => r.y === k), w = m.reduce((a, r) => a + r.w, 0), mu = Float64Array.from(mean);
    if (m.length >= MIN_PER) for (let d = 0; d < D; d++) mu[d] = (mean[d] * 4 + m.reduce((a, r) => a + r.w * r.f[d], 0)) / (4 + w);
    return { n: m.length, mu };
  });
  if (cls.filter(c => c.n >= MIN_PER).length < 2) return null;
  const v = new Float64Array(D);
  for (const r of s) for (let d = 0; d < D; d++) v[d] += r.w * (r.f[d] - cls[r.y].mu[d]) ** 2 / W;
  const all = new Float64Array(D);
  for (const r of s) for (let d = 0; d < D; d++) all[d] += r.w * (r.f[d] - mean[d]) ** 2 / W;
  for (let d = 0; d < D; d++) v[d] = 0.8 * v[d] + 0.2 * all[d] + 1e-6;
  return { mean, v, cls };
}
function soundLogits(m, f) {
  if (!m || !f || f.length !== m.mean.length) return REASONS.map(() => 0);
  return m.cls.map(c => { let s = 0; for (let d = 0; d < f.length; d++) { const z = clamp((f[d] - m.mean[d]) / Math.sqrt(m.v[d]), -4, 4), u = (c.mu[d] - m.mean[d]) / Math.sqrt(m.v[d]); s += z * u - 0.5 * u * u; } return s; });
}

const mixP = p => p.map(v => 0.94 * v + 0.06 / p.length);   // 아무리 확실해 보여도 단정하지 않는다
function run(W, sound, r, lam) {
  const s = lam ? soundLogits(sound, r.f) : null;
  return mixP(softmax(r.off.map((o, k) => o + dot(W[k], r.x) + (s ? lam * s[k] : 0))));
}

/* 배우는 방식 여러 개가 울 때마다 따로 답을 내고, 이유가 적히면 채점받는다. */
const METHODS = ['basic', 'slow', 'fast', 'sound'];
const START = 'slow', LAM = 0.3;
function learn(cries, now) {
  const rows = cries.filter(c => REASONS.includes(c.label)).sort((a, b) => a.t - b.t).map(c => ({
    y: REASONS.indexOf(c.label), x: ctxVec(c.ctx), off: priorLogits({ ...c.ctx, hour: c.ctx.hour ?? hourOf(c.t) }),   // 1.4.0까지의 기록에는 시각이 없다
    f: c.features || null,
    w: 0.5 ** ((now - c.t) / (45 * DAY)),       // 아기는 금방 크므로 오래된 기록은 덜 센다
  }));
  return { n: rows.length, nSound: rows.filter(r => r.f).length, W: { basic: trainContext([], 3), slow: trainContext(rows, 3), fast: trainContext(rows, 1) }, sound: trainSound(rows), watch: watch(cries) };
}
/* 방식마다의 답. 순서는 REASONS와 같다. 소리 방식은 소리를 배운 뒤, 울음이 녹음됐을 때만 답한다. */
function bets(M, ctx, features) {
  const r = { x: ctxVec(ctx), off: priorLogits(ctx), f: features || null }, b = {};
  for (const m of METHODS) {
    if (m !== 'sound') b[m] = run(M.W[m], null, r, 0); else if (M.sound && r.f) b[m] = run(M.W.slow, M.sound, r, LAM);
  }
  return b;
}
function predict(M, ctx, features) {
  const b = bets(M, ctx, features), p = b[M.watch.now] || b.slow;
  return REASONS.map((k, i) => ({ reason: k, p: p[i] })).sort((a, b) => b.p - a.p);
}

/* 점수 감시: 이유를 알기 전에 저장해 둔 답만 채점한다. 최근 것일수록 크게 치고(20번마다 절반),
   다른 방식이 우연으로 보기 어려울 만큼 앞설 때만 갈아타고, 뒤집히면 같은 규칙으로 되돌아간다. */
const WATCH_MIN = 12, HALF = 20, SURE = 1.3;
function watch(cries) {
  const d = cries.filter(c => REASONS.includes(c.label) && c.bets && c.bets.slow).sort((a, b) => a.t - b.t);
  let now = START; const log = [], S = [];
  for (const c of d) {
    const y = REASONS.indexOf(c.label), l = {};
    for (const m of METHODS) if (c.bets[m]) l[m] = Math.log(Math.max(0.005, c.bets[m][y]));
    S.push({ t: c.t, l, hit: Object.fromEntries(Object.entries(c.bets).map(([m, p]) => [m, p.indexOf(Math.max(...p)) === y])) });
    let best = null, lead = 0;
    for (const m of METHODS) {
      if (m === now) continue;
      const both = S.filter(s => s.l[m] !== undefined && (s.l[now] ?? s.l.slow) !== undefined);
      if (both.length < WATCH_MIN) continue;
      let W = 0, W2 = 0, mu = 0; const g = both.map((s, i) => { const w = 0.5 ** ((both.length - 1 - i) / HALF), v = s.l[m] - (s.l[now] ?? s.l.slow); W += w; W2 += w * w; mu += w * v; return [w, v]; });
      mu /= W; const va = g.reduce((a, [w, v]) => a + w * (v - mu) ** 2, 0) / W, se = Math.sqrt(va * W2) / W;
      if (mu > 0.01 && mu > SURE * se && mu > lead) { best = m; lead = mu; }
    }
    if (best) { log.push({ t: c.t, from: now, to: best }); now = best; }
  }
  // 화면에 보일 점수: 정답에 준 확률의 기하평균(0~100). 찍으면 17.
  const table = METHODS.map(m => { const v = S.filter(s => s.l[m] !== undefined).slice(-40); return { method: m, n: v.length, points: v.length ? Math.round(100 * Math.exp(avg(v.map(s => s.l[m])))) : null, hit: v.filter(s => s.hit[m]).length }; });
  return { now, log, table, n: S.length };
}

/* 이유를 알기 전에 했던 추측만 세는 성적표 */
function score(cries) {
  const first = c => c.first || c.guess;      // "해봤는데 계속 울어"를 누르기 전의 추측만 센다
  const d = cries.filter(c => REASONS.includes(c.label) && first(c) && first(c).length).sort((a, b) => a.t - b.t);
  const cnt = {}; let hit = 0, hit2 = 0, common = 0;
  for (const c of d) {
    if (first(c)[0].reason === c.label) hit++;
    if (first(c).slice(0, 2).some(g => g.reason === c.label)) hit2++;
    const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    if (top === c.label) common++;
    cnt[c.label] = (cnt[c.label] || 0) + 1;
  }
  return { n: d.length, hit, hit2, common, counts: cnt };
}

const api = { FS, REASONS, SIGNS, FEATURE_VERSION, resample, Resampler, Listener, CryNet, netMel, analyze, MODEL, pitch, rmsDb, rhythm, context, learn, bets, predict, watch, METHODS, score, HOUR, N, HOP, bank, powerSpectrum, quant, avg, sd };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
