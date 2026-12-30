// node test/watch.sim.js [plain|quick|odd|sound|change] [아기 수]  점수 감시가 고정 방식보다 나은지 가상 아기로 본다
const E = require('../www/engine.js'), kind = process.argv[2] || 'odd', R = +process.argv[3] || 12, H = 3600e3, now = Date.UTC(2027, 0, 1), N = 150;
let seed = 77 + kind.length * 13; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.2831853 * rnd());
const sdv = { plain: 0.15, quick: 0.7, odd: 1.6, sound: 0.4, change: 1.4 }[kind], M0 = E.learn([], now), stat = {}, end = {}; let sw = 0, back = 0;
const add = (m, i, ll) => { const s = stat[m] ||= [0, 0, 0], c = i < 30 ? 0 : i < 80 ? 1 : 2; s[c] += ll; };
for (let r = 0; r < R; r++) {
  const mkB = () => E.REASONS.map(() => [sdv * g(), sdv * g(), sdv * g()]); let B = mkB(); const mu = E.REASONS.map(() => Array.from({ length: 33 }, () => (kind === 'sound' ? 0.45 : 0) * g())), cs = [];
  for (let i = 0; i < N; i++) {
    if (kind === 'change' && i === 75) B = mkB();
    const t = now - (N - i) * 5 * H, ctx = E.context([{ type: 'feed', t: t - rnd() * 4.5 * H }, { type: 'wake', t: t - rnd() * 2.5 * H }, { type: 'diaper', t: t - rnd() * 4 * H }], t, 2, []);
    const p0 = E.bets(M0, ctx, null).basic, z = p0.map((p, k) => Math.log(p) + B[k][0] + B[k][1] * (Math.min(2, ctx.feedR) - .8) + B[k][2] * (Math.min(2, ctx.wakeR) - .8)), e = z.map(Math.exp), s = e.reduce((a, b) => a + b, 0);
    let u = rnd() * s, k = 0; while (k < 5 && (u -= e[k]) > 0) k++;
    const label = E.REASONS[rnd() < .1 ? Math.floor(rnd() * 6) : k], features = mu[k].map(v => v + g());
    const M = E.learn(cs, t), b = E.bets(M, ctx, features), y = E.REASONS.indexOf(label);
    for (const m of ['basic', 'slow', 'fast']) add(m, i, Math.log(b[m][y])); add('sound', i, Math.log((b.sound || b.slow)[y])); add('감시', i, Math.log((b[M.watch.now] || b.slow)[y]));
    cs.push({ t, label, ctx, features, bets: b });
  }
  const w = E.watch(cs); sw += w.log.length; end[w.now] = (end[w.now] || 0) + 1;
}
console.log(`[${kind}] 정답에 준 확률(점수) 1~30 / 31~80 / 81~150번   갈아탄 횟수 평균 ${(sw / R).toFixed(1)}, 마지막 방식 ${JSON.stringify(end)}`);
for (const [m, s] of Object.entries(stat)) console.log('  ' + m.padEnd(6), s.map((v, i) => (100 * Math.exp(v / R / [30, 50, 70][i])).toFixed(1)).join('  '));
