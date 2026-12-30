// 앱에 들어간 판정 그대로 녹음 모음을 돌려 본다: node tools/final.js esc|donate|enes|pain|speech|fsd [몇 개마다] [초]
const fs = require('fs'), { Worker, isMainThread, workerData, parentPort } = require('worker_threads'), E = require('../www/engine.js'), R = process.env.CRY_DATA || __dirname + '/../data';
if (isMainThread) {
  const [s, step = 1, sec = 10] = process.argv.slice(2), J = JSON.parse(fs.readFileSync(`${R}/${s}.json`)), K = 6, out = []; let n = 0;
  for (let w = 0; w < K; w++) new Worker(__filename, { workerData: { s, step: +step, sec: +sec, w, K } }).on('message', r => {
    out.push(...r); if (++n < K) return;
    const by = {}; for (const { i, cry, at } of out) { const m = J[i], k = s === 'esc' ? m.y : s === 'fsd' ? ['Crying_and_sobbing', 'Laughter', 'Cat', 'Child_speech_and_kid_speaking', 'Screaming', 'Singing', 'Yell', 'Speech', 'Dog', 'Fowl', 'Siren', 'Alarm', 'Music'].find(l => m.labels.includes(l)) || 'etc' : s; const b = by[k] ||= { n: 0, cry: 0 }; b.n++; b.cry += cry; }
    const at = out.filter(r => r.cry && r.at !== null).map(r => r.at).sort((a, b) => a - b), q = p => at.length ? at[Math.floor((at.length - 1) * p)].toFixed(1) : '-';
    console.log(s, `${sec}초까지: 울음이라고 함 ${out.filter(r => r.cry).length}/${out.length}, 처음 안 때 보통 ${q(.5)}초, 열에 아홉 ${q(.9)}초`);
    if (Object.keys(by).length > 1) console.log('  ' + Object.entries(by).filter(([, b]) => b.cry).sort((a, b) => b[1].cry - a[1].cry).slice(0, 16).map(([k, b]) => `${k} ${b.cry}/${b.n}`).join(', '));
  });
} else {
  const { s, step, sec, w, K } = workerData, J = JSON.parse(fs.readFileSync(`${R}/${s}.json`)), f = fs.openSync(`${R}/${s}.pcm`), out = [];
  for (let i = w * step; i < J.length; i += K * step) {
    const n = Math.min(J[i].n, 16000 * sec), b = Buffer.alloc(n * 2); fs.readSync(f, b, 0, n * 2, J[i].o * 2);
    const x = Float32Array.from(new Int16Array(b.buffer, b.byteOffset, n), v => v / 32768), L = new E.Listener(16000).push(x); out.push({ i, cry: E.analyze(x, undefined, L.best).isCry, at: L.at });
  }
  parentPort.postMessage(out);
}
