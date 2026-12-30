# 아픔 신호를 앱에서 쓸 수 있나: 평소 울음과의 차이로 점수를 내고, 집에서 녹음한 평범한 울음(enes)에서 헛알림을 센다
import json,os,numpy as np
from sklearn.linear_model import LogisticRegression
R=os.environ.get('CRY_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data')
P=[r for r in json.load(open(R+'/pain.feat.json')) if r['e']]; Q=[r for r in json.load(open(R+'/enes.feat.json')) if r['e'] and r['w']==0 and r['cry']]
S=np.std([r['e'] for r in Q],0)+1e-6; X={}
for r in P: X.setdefault(r['g'],{}).setdefault(r['y'],[]).append(np.clip(np.array(r['e']),-20,20)/S)
pairs={g:np.mean(v['P'],0)-np.mean(v['B'],0) for g,v in X.items() if len(v)==2}; g=list(pairs); Z=np.array([pairs[k] for k in g]); print('짝 지은 아기',len(g))
def fit(Z,c): m=LogisticRegression(C=c,fit_intercept=False,max_iter=500).fit(np.clip(np.vstack([Z,-Z]),-4,4),np.r_[np.ones(len(Z)),np.zeros(len(Z))]); return m.coef_[0]
B={}
for r in sorted(Q,key=lambda r:(r['g'],r['age'],r['day'][4:]+r['day'][2:4]+r['day'][:2],r['name'])): B.setdefault((r['g'],r['age']),[]).append(np.clip(np.array(r['e']),-20,20)/S)
N=np.array([v[i]-np.mean(v[max(0,i-8):i],0) for v in B.values() for i in range(5,len(v))]); print('평범한 울음(앞의 5~8개와 견줌)',len(N))
for c in (.001,.01,.1):
    s=np.array([fit(np.delete(Z,i,0),c)@np.clip(Z[i],-4,4) for i in range(len(Z))]); n=np.clip(N,-4,4)@fit(Z,c)
    k=np.std(n); print(f'C={c} 짝에서 방향 맞음 {np.mean(s>0):.0%}  ',' '.join(f'헛알림 {f:.0%}일 때 아픔 잡음 {np.mean(s>np.quantile(n,1-f)):.0%}' for f in (.05,.1,.2)))
