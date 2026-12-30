// 1.3.0까지 울음 가리기에 쓰던 요약값 64개. 지금은 아픔 시험(pain2.py)에만 쓴다
const { bank, powerSpectrum, pitch, quant, avg, sd, N, HOP } = require('../www/engine.js'), EB = 18, lowBank = bank(200, 3700, EB);
/* 요약값. 소리 크기에는 영향을 받지 않는다. */
function embed(x) {
  const fr = [];
  for (let i = 0; i + N <= x.length; i += HOP) {
    const f = x.subarray(i, i + N), ps = powerSpectrum(f);
    const m = lowBank.map(w => { let v = 1e-9; for (const [k, g] of w) v += ps[k] * g; return v; });
    fr.push({ i, db: 10 * Math.log10(m.reduce((p, q) => p + q, 0)), m: m.map(Math.log) });
  }
  const top = quant(fr.map(f => f.db), 0.95), all = fr.map(f => f.db - top), thr = Math.max(-25, quant(all, 0.05) + 3), on = fr.filter((f, i) => all[i] > thr);
  if (on.length < 4) return null;
  for (const f of on) { const c = avg(f.m); f.c = f.m.map(v => v - c); }
  const v = [], pit = on.filter((_, i) => i % 2 === 0).map(f => pitch(x.subarray(f.i, f.i + N))), vo = pit.filter(p => p.clarity > 0.55), lf = vo.map(p => Math.log2(p.f0));
  for (let b = 0; b < EB; b++) { const c = on.map(f => f.c[b]); v.push(avg(c), sd(c)); }
  for (let b = 0; b < EB; b++) { let d = 0, n = 0; for (let i = 1; i < on.length; i++) if (on[i].i - on[i - 1].i === HOP) { d += Math.abs(on[i].c[b] - on[i - 1].c[b]); n++; } v.push(n ? d / n : 0); }
  let runs = 1; for (let i = 1; i < on.length; i++) if (on[i].i - on[i - 1].i > HOP * 4) runs++;
  v.push(vo.length / pit.length, avg(pit.map(p => p.clarity)), lf.length ? quant(lf, 0.5) : 8, quant(lf, 0.75) - quant(lf, 0.25), vo.filter(p => p.f0 > 250 && p.f0 < 750).length / pit.length, vo.filter(p => p.f0 >= 750).length / pit.length,
    on.length / fr.length, sd(on.map(f => f.db)), Math.log(on.length / runs), Math.log(runs));
  return v.map(n => Number.isFinite(n) ? n : 0);
}
module.exports = embed;
