# 소리 말고 시간으로 이유를 얼마나 맞히나: python context.py   (EnesBabyCries 녹음 이름의 날짜·시각과 엄마가 적은 이유, 처음 보는 아기로 시험)
import json,os,re,datetime as dt,collections as C,warnings
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from joblib import Parallel,delayed
warnings.filterwarnings('ignore')
R=os.environ.get('CRY_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data')
MAP={'F':0,'S':1,'J':1,'I':2,'IF':2,'IS':2,'D':2,'DI':2}; NAME=['배고픔','안아줘','불편함']
def rows(sj=False):
    S=C.defaultdict(list); bad=0
    for k,m in enumerate(json.load(open(R+'/enes.json'))):
        t=re.sub(r'\D','',m['name'].split('_')[-1])
        if not 1<=len(t)<=4: bad+=1; continue
        t=int(t); h,mi=t//100,t%100
        if h>23 or mi>59: bad+=1; continue
        S[m['g'],m['age']].append((dt.datetime(int(m['day'][4:]),int(m['day'][2:4]),int(m['day'][:2]),h,mi),m['y'],k))
    out=[]
    for (g,age),v in S.items():
        v.sort(); lastF=prev=None; n=C.Counter()
        for t,y,k in v:
            hr=lambda a:(t-a).total_seconds()/3600
            c=MAP.get(y); 
            if c is not None and (sj or y!='J'): out.append(dict(g=g,age=age,y=c,k=k,h=t.hour+t.minute/60,f=hr(lastF) if lastF else None,p=(hr(prev[0]),prev[1]) if prev else None))
            if y=='F': lastF=t
            prev=(t,c)
    return out,bad
D,bad=rows(); Y=np.array([r['y'] for r in D]); G=np.array([r['g'] for r in D])
if __name__=='__main__':
    print('울음',len(D),'시각 못 읽음',bad,C.Counter(NAME[y] for y in Y)); print('시각별 비율'); 
    for a in range(0,24,3):
        q=Y[[a<=r['h']<a+3 for r in D]]; print(f'  {a:02d}~{a+3:02d}시 {len(q):3d}',' '.join(f'{NAME[c]} {np.mean(q==c):.0%}' for c in range(3)))
    print('마지막 배고픈 울음에서 지난 시간')
    for a,b in((0,1.5),(1.5,2.5),(2.5,3.5),(3.5,5),(5,8),(8,14),(14,99)):
        q=Y[[r['f'] is not None and a<=r['f']<b for r in D]]; print(f'  {a}~{b}시간 {len(q):3d}',' '.join(f'{NAME[c]} {np.mean(q==c):.0%}' for c in range(3)) if len(q) else '')
    print('개월 수'); [print(' ',a,sum(r['age']==a for r in D),' '.join(f"{NAME[c]} {np.mean(Y[[r['age']==a for r in D]]==c):.0%}" for c in range(3))) for a in (1,2,3,4)]
    print('바로 전 이유(6시간 안)'); 
    for p in range(3): q=Y[[r['p'] is not None and r['p'][0]<6 and r['p'][1]==p for r in D]]; print(' ',NAME[p],len(q),' '.join(f'{NAME[c]} {np.mean(q==c):.0%}' for c in range(3)))
    def feat(which):
        X=[]
        for r in D:
            v=[]
            if 'h' in which: v+=[f(2*np.pi*r['h']*k/24) for k in(1,2) for f in(np.sin,np.cos)]
            if 'f' in which: f=r['f']; v+=[f is None,min(f if f is not None else 4,8),0<(f or 0)<1.5,(f or 0)>2.5]
            if 'p' in which: p=r['p'] if r['p'] and r['p'][0]<8 else None; v+=[p is not None and p[1]==c for c in range(3)]
            if 'a' in which: v+=[r['age']]
            X.append(v or [0])
        return np.array(X,float)
    mk={'로지스틱':lambda:make_pipeline(StandardScaler(),LogisticRegression(C=.1,max_iter=300)),'나무':lambda:ExtraTreesClassifier(200,min_samples_leaf=12,random_state=0)}
    def loo(X,m,y):
        P=np.zeros((len(y),3))
        for g in sorted(set(G)): tr=G!=g; P[~tr]=mk[m]().fit(X[tr],y[tr]).predict_proba(X[~tr])
        return P
    def sc(P,y=Y): o=np.argsort(-P,1); a=o[:,0]==y; return a.mean(),np.mean([a[y==c].mean() for c in range(3)]),(o[:,:2]==y[:,None]).any(1).mean(),-np.log(np.maximum(P[range(len(y)),y],1e-3)).mean()
    base=loo(feat(''),'로지스틱',Y); print('늘 제일 흔한 답: 맞힘 {:.1%}, 고르게 본 평균 {:.1%}, 둘까지 {:.1%}, 손실 {:.3f}'.format(*sc(base)))
    def perm(X,s):
        r=np.random.default_rng(s); y=Y.copy()
        for g in set(G): i=np.nonzero(G==g)[0]; y[i]=y[r.permutation(i)]
        return sc(loo(X,'로지스틱',y),y)
    jobs=[(w,m) for w in('h','f','p','hf','hfa','hfpa') for m in mk]; Q=Parallel(6)(delayed(lambda w,m:sc(loo(feat(w),m,Y)))(w,m) for w,m in jobs)
    for (w,m),q in zip(jobs,Q): print(f'{w:5s}{m}: '+'맞힘 {:.1%}, 평균 {:.1%}, 둘까지 {:.1%}, 손실 {:.3f}'.format(*q))
    Z=np.array(Parallel(6)(delayed(perm)(feat('hf'),s) for s in range(40))); print('이유를 섞었을 때(hf) 평균',Z.mean(0).round(3),'제일 좋은 것',Z[:,:3].max(0).round(3),Z[:,3].min().round(3))
