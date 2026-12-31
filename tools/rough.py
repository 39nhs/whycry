# 집에서 생길 만한 나쁜 조건을 소리에 입혀서 시험: python rough.py <이름> <통째로 뺀 모음 donate|enes|-> [...]   (이름과 모음을 짝으로 여러 개, 이름@20이면 TOP=20, 이름+이름이면 평균)
import sys,os,json,zlib
import numpy as np, torch
from scipy.signal import butter,sosfilt,fftconvolve
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import net as N, mel
FS=16000
def pcm(s,m,sec=10): return np.fromfile(f'{N.R}/{s}.pcm',np.int16,min(m['n'],FS*sec),offset=m['o']*2).astype(float)/32768
def lvl(x): f=x[:len(x)//400*400].reshape(-1,400); return np.sqrt(np.quantile((f**2).mean(1),.95))+1e-6
def cond(x,c,r,bg):
    n=len(x); w=r.standard_normal(n)
    if c=='그대로': return x
    if c=='먹먹함': return sosfilt(butter(2,1100,fs=FS,output='sos'),x)
    if c=='울림(먼 방)': t=np.arange(int(.7*FS))/FS; h=r.standard_normal(len(t))*np.exp(-6.9*t/.7); h[:80]=0; h/=np.sqrt((h**2).sum()); h[0]=.5; return fftconvolve(x,h)[:n]
    if c=='작은 소리': y=x/lvl(x)*.004; return np.round((y+w*.0006)*32768)/32768
    if c=='웅웅 소음': b=np.cumsum(w); b=sosfilt(butter(2,80,'high',fs=FS,output='sos'),b); return x+b/lvl(b)*lvl(x)*.4
    if c=='TV·음악': b=np.resize(bg[r.integers(len(bg))],n); return x+b/lvl(b)*lvl(x)*.45
    if c=='드문드문': k=int(1.2*FS); q=np.r_[0,np.cumsum(x**2)]; e=(q[k:]-q[:-k])[::1600] if n>k else [0]; a=int(np.argmax(e))*1600; y=w*lvl(x)*.01; y[a:a+k]+=x[a:a+k]; return y
C=['그대로','먹먹함','울림(먼 방)','작은 소리','웅웅 소음','TV·음악','드문드문']
def main():
    torch.set_num_threads(2); J={s:json.load(open(f'{N.R}/{s}.json')) for s in('donate','enes','pain','fsd','esc')}; _,F=N.load(['fsd']); neg=[m for m in F if m['f']==0 and m['c']==0]; r=np.random.default_rng(3)
    bg=[pcm('fsd',m) for m in neg if m['k'] in('Music','Speech') and m['n']>FS*3][:40]; bgid={m['i'] for m in neg if m['k'] in('Music','Speech') and m['n']>FS*3}; neg=[m for m in neg if m['i'] not in bgid]; neg=[neg[i] for i in r.permutation(len(neg))[:200]]
    A=sys.argv[1:]; cache={}
    for name,hold in zip(A[::2],A[1::2]):
        nets=[]
        for q in name.split('+'):
            q,_,t=q.partition('@'); w=torch.load(f'{N.R}/net/{q}.pt'); n=N.Net(w['a.weight'].shape[0],w['b.weight'].shape[0],w['o.weight'].shape[1]); n.load_state_dict(w); n.eval(); nets.append((n,int(t or 31)))
        def score(a):
            v=[]
            for n,t in nets: N.TOP=t; v.append(N.running(n(N.norm(torch.from_numpy(a)[None]))[0].detach().numpy()))
            return np.mean(v,0).max()
        pos=[(s,m) for s in(([hold] if hold!='-' else [])+['pain']) for m in (J[s][::max(1,len(J[s])//90)])]; T=[('n',m) for m in neg]+pos; out=[]
        for c in C:
            p=[]
            for s,m in T:
                key=(c,s,m['o'])
                if key not in cache: x=pcm('fsd' if s=='n' else s,m); cache[key]=mel.logmel(cond(x,c,np.random.default_rng(zlib.crc32(repr(key).encode())),bg))
                a=cache[key]; p.append(score(a) if len(a)>8 else -8)
            p=np.array(p); L=np.array([s for s,_ in T]); th=np.quantile(p[L=='n'],.95) if c=='그대로' else th; out.append((c,*[np.mean(p[L==s]>th) for s in dict.fromkeys(L)]))
        print(name,'| 착각 /',' / '.join([hold]*(hold!='-')+['pain']),'알아챔 (괄호: 그대로 상태에서 착각을 5%로 맞춘 기준)')
        for o in out: print(f'   {o[0]:9s}',' '.join(f'{v:5.0%}' for v in o[1:]),flush=True)
if __name__=='__main__': main()
