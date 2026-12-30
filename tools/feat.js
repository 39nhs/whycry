// node feat.js 묶음 [조각초=5] [조각수=1]  -> 묶음.feat.json (여러 프로세스로)
const fs=require('fs'),cp=require('child_process'),R=(process.env.CRY_DATA||__dirname+'/../data')+'/',[,,s,sec='5',num='1',part]=process.argv,P=8;
const idx=JSON.parse(fs.readFileSync(R+s+'.json'));
if(part===undefined){const t=Date.now();let left=P;for(let p=0;p<P;p++)cp.fork(__filename,[s,sec,num,p]).on('exit',c=>{if(c)console.log('part fail',p);if(!--left){let o=[];for(let q=0;q<P;q++){const f=`${R}${s}.${q}.tmp`;o.push(...JSON.parse(fs.readFileSync(f)));fs.unlinkSync(f);}o.sort((a,b)=>a.k-b.k||a.w-b.w);fs.writeFileSync(`${R}${s}.feat.json`,JSON.stringify(o));console.log(s,o.length,((Date.now()-t)/1000).toFixed(0)+'s');}});}
else{const E=require('../www/engine.js'),fd=fs.openSync(R+s+'.pcm'),o=[];
idx.forEach((m,k)=>{if(k%P!=part)return;const L=sec*16000;for(let w=0;w<+num;w++){const a=w*L,n=Math.min(L,m.n-a);if(n<(w?L*.8:16000))break;const b=Buffer.alloc(n*2);fs.readSync(fd,b,0,n*2,(m.o+a)*2);const x=Float32Array.from({length:n},(_,i)=>b.readInt16LE(i*2)/32768),e=E.embed(x),q=E.analyze(x);o.push({k,w,...m,e,cry:q.isCry,why:q.why,f:q.features||null});}});fs.writeFileSync(`${R}${s}.${part}.tmp`,JSON.stringify(o));}
