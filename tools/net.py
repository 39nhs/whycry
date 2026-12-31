# 실시간 울음 가리기 신경망: python net.py <이름> <시험할 묶음 0~4 | -1=전부 배움> [통째로 빼 둘 모음] [걸음 수]
# 결과는 data/net/<이름>.json(녹음마다 점수)과 .pt. 같은 아기·기기·올린 사람은 배우는 쪽과 시험 쪽에 같이 들어가지 않는다.
import json,os,sys,re,zlib,time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
R=os.environ.get('CRY_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data')
NB,DECAY,TOP,WIN=28,.01,int(os.environ.get('TOP',31)),156
ROUGH=int(os.environ.get('ROUGH',0)); SEED=int(os.environ.get('SEED',7)); WIDE=int(os.environ.get('WIDE',0)); EMA=int(os.environ.get('EMA',0))   # ROUGH=1: 먹먹한 소리·웅웅거림·울림·드문드문 우는 소리도 만들어 배운다
SETS=['esc','donate','enes','speech','fsd']
def load(sets):
    M,D=[],[]; o=0; escf={m['g'][3:]:m['fold']-1 for m in json.load(open(R+'/esc.json'))}
    for s in sets:
        if not os.path.exists(f'{R}/{s}.mel.npy'): continue
        a=np.load(f'{R}/{s}.mel.npy'); 
        for i,m in enumerate(json.load(open(f'{R}/{s}.mel.json'))):
            m['fo']+=o; m['i']=i
            if s=='esc': m['f'],m['c'],m['k']=m['fold']-1,int(m['y']=='crying_baby'),m['y']
            elif s=='speech': m['f'],m['c'],m['k']={'Heami':0,'Zira':1}[m['g']],0,'speech'
            elif s=='fsd':
                cry='Crying_and_sobbing' in m['labels']; w=bool(re.search(r'\b(cry|crying|cries|sob|sobbing|weep|weeping|bab(y|ies)|infant|toddler|newborn)',m['words'])); b=bool(re.search(r'bab(y|ies)|infant|newborn',m['words']))
                m['f']=escf.get(m['id'],zlib.crc32(m['g'].encode())%5); m['c']=1 if cry and b else -1 if cry or w else 0; m['k']=next((k for k in ('Crying_and_sobbing','Laughter','Cat','Child_speech_and_kid_speaking','Screaming','Singing','Yell','Shout','Speech','Dog','Fowl','Bird','Siren','Alarm','Music','Livestock_and_farm_animals_and_working_animals','Squeak') if k in m['labels']),'etc')
            else: m['f'],m['c'],m['k']=zlib.crc32(m['g'].encode())%5,1,s
            if m['fn']>30: D.append(m)
        M.append(a); o+=len(a)
    return np.concatenate(M),D
def norm(m):     # m: (B,T,NB) 로그 세기. 지금까지 가장 컸던 소리(천천히 잊음)를 기준으로 잰다. 앞만 보고 계산한다
    e=torch.logsumexp(m,2); d=DECAY*torch.arange(m.shape[1])[None]; ref=torch.cummax(e+d,1)[0]-d
    return ((m-ref[...,None]).clamp(-10,0)+5)/3
class Block(nn.Module):
    def __init__(s,c,d): super().__init__(); s.p=4*d; s.a=nn.Conv1d(c,c,5,dilation=d,groups=c,bias=False); s.na=nn.BatchNorm1d(c); s.b=nn.Conv1d(c,c,1,bias=False); s.nb=nn.BatchNorm1d(c)
    def forward(s,x): return x+s.nb(s.b(F.relu(s.na(s.a(F.pad(x,(s.p,0)))))))
class Net(nn.Module):
    def __init__(s,c1=12,c2=16,c=32):
        super().__init__(); s.a=nn.Conv2d(1,c1,(5,5),stride=(2,2),padding=(0,2),bias=False); s.na=nn.BatchNorm2d(c1); s.b=nn.Conv2d(c1,c2,(3,3),stride=(1,2),padding=(0,1),bias=False); s.nb=nn.BatchNorm2d(c2)
        s.c=nn.Conv1d(c2*7,c,1,bias=False); s.nc=nn.BatchNorm1d(c); s.bl=nn.ModuleList([Block(c,d) for d in (1,2,4,8)]); s.o=nn.Conv1d(c,1,1); s.dr=nn.Dropout(.15)
    def forward(s,x):          # (B,T,NB) -> (B,T/2)
        x=F.relu(s.na(s.a(F.pad(x[:,None],(0,0,4,0))))); x=F.relu(s.nb(s.b(F.pad(x,(0,0,2,0))))); x=F.relu(s.nc(s.c(s.dr(x.permute(0,1,3,2).flatten(1,2)))))
        for b in s.bl: x=b(x)
        return s.o(F.relu(x))[:,0].clamp(-8,8)
def pool(z): return z.topk(min(TOP,z.shape[1]),1)[0].mean(1)
def running(z):  # 앱에서처럼 최근 5초에서 가장 울음 같은 1초 치 평균을 계속 본다
    z=np.concatenate([np.full(WIN-1,-8.),z]); w=np.lib.stride_tricks.sliding_window_view(z,WIN)[::4]; return np.partition(w,WIN-TOP,axis=1)[:,-TOP:].mean(1)
def main():
    name,fold,out,steps=sys.argv[1],int(sys.argv[2]),(sys.argv+['-']*2)[3],int((sys.argv+['']*3)[4] or 3000); torch.set_num_threads(2); torch.manual_seed(fold+SEED); rng=np.random.default_rng(fold+SEED)
    M,D=load(SETS); tr=[m for m in D if m['c']>=0 and m['f']!=fold and m['set']!=out]
    pos=[m for m in tr if m['c']==1]; neg=[m for m in tr if m['c']==0]; share={'donate':.42,'enes':.3,'esc':.13,'fsd':.15}; ns={'esc':.35,'fsd':.55,'speech':.1}; hard={'Laughter':3,'Cat':3,'Child_speech_and_kid_speaking':3,'Screaming':2.5,'Singing':2,'Fowl':2,'Yell':2,'Shout':1.5,'cat':3,'laughing':3,'hen':2,'siren':2,'crow':1.5,'rooster':1.5}
    def wts(L,sh):
        w=np.array([hard.get(m['k'],1.) if m['c']==0 else 1. for m in L]); s=np.array([m['set'] for m in L])
        for q in set(s): w[s==q]*=sh[q]/w[s==q].sum()
        return w/w.sum()
    wp,wn=wts(pos,share),wts(neg,ns); bg=[m for m in neg if m['k'] not in('Cat','cat','Laughter','laughing','Child_speech_and_kid_speaking','Screaming')]
    def crop(m,T):
        a=M[m['fo']:m['fo']+m['fn']].astype(np.float32); e=a.max(1); pk=np.quantile(e,.97)
        if len(a)<=T: r=np.full((T,NB),max(a.min(),-20.7),np.float32); s=rng.integers(0,T-len(a)+1); r[s:s+len(a)]=a; return r
        for _ in range(4):
            s=rng.integers(0,len(a)-T+1)
            if np.mean(e[s:s+T]>pk-4)>.12: break
        return a[s:s+T]
    net=Net(16,24,48) if WIDE else Net(); avg={k:v.detach().clone() for k,v in net.state_dict().items()}; opt=torch.optim.AdamW(net.parameters(),2e-3,weight_decay=.02); sch=torch.optim.lr_scheduler.OneCycleLR(opt,4e-3,total_steps=steps,pct_start=.15); B=64; GB=torch.distributions.Gamma(3.,3.).sample((60000,NB)).clamp_min(1e-3).log(); t0=time.time(); tt=torch.linspace(-1,1,NB); run=0
    for it in range(steps):
        T=int(rng.integers(125,313)); ip=rng.choice(len(pos),B//2,p=wp); i2=rng.choice(len(neg),B//2,p=wn); ib=rng.integers(0,len(bg),B)
        x=torch.from_numpy(np.stack([crop(pos[i],T) for i in ip]+[crop(neg[i],T) for i in i2])); y=torch.cat([torch.ones(B//2),torch.zeros(B//2)]); b=torch.from_numpy(np.stack([crop(bg[i],T) for i in ib]))
        def eq(v): q=len(v); e=torch.randn(q,1)*.8*tt+torch.randn(q,1)*.5*(tt**2-.35)+torch.randn(q,1)*.4*torch.sin(3*tt+6.28*torch.rand(q,1))+torch.randn(q,NB)*.2; return v+e[:,None]
        if rng.random()<.6:                                 # 높낮이를 한두 칸 옮긴다
            sh=float(rng.uniform(-1.5,1.5)); p=(torch.arange(NB)+sh).clamp(0,NB-1); l=p.floor().long(); h=(l+1).clamp(max=NB-1); x=x[...,l]*(1-(p-l))+x[...,h]*(p-l)
        if ROUGH:
            if rng.random()<.5:                             # 울림: 앞 소리의 꼬리가 천천히 줄며 남는다
                d=(-13.8*.016/torch.empty(B,1,1).uniform_(.25,.9)); q=torch.arange(T)[None,:,None]*d; tail=torch.logcumsumexp(x-q,1)+q; k=(torch.rand(B,1,1)<.6); x=torch.where(k,torch.logaddexp(x,tail-torch.empty(B,1,1).uniform_(1.5,4.)),x)
            f0=torch.empty(B,1).uniform_(3,20); cutoff=-(torch.arange(NB)[None]-f0).clamp_min(0)*torch.empty(B,1).uniform_(.1,.45); x=x+(cutoff*(torch.rand(B,1)<.35))[:,None]      # 먹먹한 소리
            for i in np.nonzero(rng.random(B)<.25)[0]:      # 드문드문: 짧은 토막만 남긴다
                w=int(rng.integers(45,100)); e=x[i].amax(1); c=int(torch.nn.functional.avg_pool1d(e.exp()[None,None],15,1,7)[0,0].argmax()) if rng.random()<.7 else int(rng.integers(T)); o=max(0,min(T-w,c-w//2)); mk=torch.ones(T,dtype=torch.bool); mk[o:o+w]=False; x[i,mk]=x[i].amin()
        x,b=eq(x),eq(b); pk=lambda v:torch.logsumexp(v,2).amax(1)[:,None,None]; snr=torch.rand(B,1,1)*25+torch.where(y>0,0.,-5.)[:,None,None]; use=(torch.rand(B,1,1)<.5)
        x=x-pk(x); b=b-pk(b)-snr*.2303; b=torch.where(use,b,torch.full_like(b,-40)); fl=-(torch.rand(B,1,1)*40+15)*.2303+torch.randn(B,1,1)*.7*tt; fl=(torch.where(torch.rand(B,1,1)<.3,fl-torch.rand(B,1,1)*3*(tt+1)+torch.rand(B,1,1)*3,fl) if ROUGH else fl); g=torch.stack([GB[o:o+T] for o in torch.randint(0,59600,(B,)).tolist()])
        z=net(norm(torch.logsumexp(torch.stack([x,b,fl-3.3+g]),0))); loss=F.binary_cross_entropy_with_logits(pool(z),y*.96+.02); opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(),2.); opt.step(); sch.step()
        if EMA:                                             # 배운 값을 천천히 따라가는 평균을 최종으로 쓴다(덜 흔들림)
            a=min(.998,(it+1)/(it+10)); [avg[k].mul_(a).add_(v,alpha=1-a) if v.is_floating_point() else avg[k].copy_(v) for k,v in net.state_dict().items()]
        run=.98*run+.02*loss.item() if it else loss.item()
        if it%500==499: print(name,it+1,round(run,3),f'{time.time()-t0:.0f}s',flush=True)
    if EMA: net.load_state_dict(avg)
    net.eval(); os.makedirs(R+'/net',exist_ok=True); torch.save(net.state_dict(),f'{R}/net/{name}.pt'); res=[]
    P,Q=load(['pain']); 
    with torch.no_grad():
        for A,L in ((M,[m for m in D if fold==-1 or m['f']==fold or m['set']==out]),(P,Q)):
            for m in L:
                z=net(norm(torch.from_numpy(A[m['fo']:m['fo']+min(m['fn'],622)].astype(np.float32))[None]))[0].numpy(); r=running(z); hit=np.nonzero(r>0)[0]; res.append(dict(s=m['set'],i=m['i'],c=m['c'],k=m['k'],p=float(r.max()),t=float(hit[0]*4*.032) if len(hit) else None))
    json.dump(res,open(f'{R}/net/{name}.json','w'))
if __name__=='__main__': main()
