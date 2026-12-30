// 진짜 기록(아기마다 시간 순서)을 앱의 추측에 그대로 넣어 본다: node ctxapp.js < {rows, hour: 아기마다 쓸 시각 값} > out.json   (환경 변수 TZ=UTC)
// 배고프다고 적힌 울음 10분 뒤에 먹인 것으로 친다. learn=true면 앞의 울음에서 배우면서 간다.
const E = require('../www/engine.js'), { rows, hour } = JSON.parse(require('fs').readFileSync(0)), H = 3600e3, L = ['hungry', 'cuddle', 'diaper'], out = [], by = {};
for (const r of rows) (by[r.g] ||= []).push(r);
for (const v of Object.values(by)) {
  Object.assign(E.HOUR, hour[v[0].g]); v.sort((a, b) => a.t - b.t); const ev = [], cries = [];
  for (const r of v) {
    const ctx = E.context(ev, r.t, r.age, []), M0 = E.learn([], r.t), M = E.learn(cries, r.t), P = m => { const p = E.predict(m, ctx, null), o = {}; p.forEach(x => o[x.reason] = x.p); return [o.hungry, o.cuddle, o.diaper + o.gas + o.hurt, o.sleepy]; };
    out.push({ k: r.k, basic: P(M0), learn: P(M), n: cries.length });
    if (r.y !== null) cries.push({ t: r.t, label: L[r.y], ctx, features: null, bets: null }); if (r.y === 0) ev.push({ type: 'feed', t: r.t + H / 6 });
  }
}
console.log(JSON.stringify(out));
