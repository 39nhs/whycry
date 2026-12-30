import json,sys,os,collections,warnings
import numpy as np
from joblib import Parallel,delayed
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
R=os.environ.get('CRY_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data'); W=sys.argv[1]
D=json.load(open(f'{R}/{W}.feat.json'))
if W=='enes': M={'F':'배고픔','S':'외로움','I':'불편함','IF':'불편함','IS':'불편함'}; D=[r for r in D if r['e'] and r['y'] in M]; Y=np.array([M[r['y']] for r in D]); U=np.array([r['k'] for r in D])
else: D=[r for r in D if r['e']]; Y=np.array([{'P':'아픔(접종)','B':'불편(목욕)'}[r['y']] for r in D]); U=np.array([f"{r['g']}{r['y']}{r['c']}" for r in D])
G=np.array([r['g'] for r in D]); C=sorted(set(Y)); print(W,'조각',len(D),'녹음',len(set(U)),'아기',len(set(G)),collections.Counter(Y))
E=np.clip(np.array([r['e'] for r in D]),-20,20); med=np.median([r['f'] for r in D if r['f']],0); F=np.array([r['f'] or med for r in D]); A=np.hstack([E,F])
def norm(X):
    X=X.copy()
    for g in set(G): X[G==g]-=X[G==g].mean(0)
    return X
mods={'로지스틱':lambda s:make_pipeline(StandardScaler(),LogisticRegression(C=.02,max_iter=300,class_weight='balanced')),'나무 150그루':lambda s:ExtraTreesClassifier(150,min_samples_leaf=3,class_weight='balanced',random_state=s)}
def bacc(p,y=Y,m=None):
    m=np.ones(len(y),bool) if m is None else m; us=np.unique(U[m]); q=[];t=[]
    for u in us: i=(U==u)&m; q.append(C[p[i].mean(0).argmax()]); t.append(y[i][0])
    q=np.array(q);t=np.array(t); return np.mean([np.mean(q[t==c]==c) for c in C if (t==c).any()]),q,t
def loo(X,mk,y,s=0):
    P=np.zeros((len(y),len(C)))
    for g in sorted(set(G)):
        tr=G!=g; m=mk(s).fit(X[tr],y[tr])
        P[np.ix_(~tr,[C.index(c) for c in m.classes_])]=m.predict_proba(X[~tr])
    return P
def shuf(X,mk,s):
    r=np.random.default_rng(s); y=Y.copy()
    for g in set(G):      # 아기 안에서 녹음 단위로 이유를 섞은 것 = 우연
        us=np.unique(U[G==g]); l=np.array([Y[U==u][0] for u in us]); r.shuffle(l)
        for u,v in zip(us,l): y[U==u]=v
    return bacc(loo(X,mk,y,s),y)[0]
jobs=[(n,xn) for n in mods for xn in ('그대로','아기 평균을 뺀 값')]
if len(sys.argv)>2: jobs=[jobs[int(sys.argv[2])]]
XX={'그대로':A,'아기 평균을 뺀 값':norm(A)}
res=Parallel(5)(delayed(loo)(XX[x],mods[n],Y) for n,x in jobs)
for (n,x),P in zip(jobs,res):
    b,q,t=bacc(P); z=Parallel(5)(delayed(shuf)(XX[x],mods[n],s) for s in range(12)); rec=' '.join(f'{c} {np.mean(q[t==c]==c):.0%}' for c in C)
    print(f'  처음 보는 아기, {n}, {x}: {b:.1%} (찍으면 {1/len(C):.0%}, 이유를 섞었을 때 {np.mean(z):.1%}, 최고 {max(z):.1%})  {rec}')
