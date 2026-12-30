import json,sys,numpy as np; sys.argv=['x']; sys.path.insert(0,__file__.rsplit('\\',1)[0].rsplit('/',1)[0])
from detect import *
print({g:int((K==g).sum()) for g in set(K)})
def nets(A,Y,G,seeds=3):
    sc=StandardScaler().fit(A); W=w(Y,G); rng=np.random.default_rng(0); i=rng.choice(len(A),size=12000,p=W/W.sum())
    return sc,[MLPClassifier((16,),alpha=2.0,max_iter=35,random_state=q).fit(np.clip(sc.transform(A[i]),-5,5),Y[i]) for q in range(seeds)]
def run(M,Z): return np.mean([m.predict_proba(np.clip(M[0].transform(Z),-5,5))[:,1] for m in M[1]],0)
from joblib import Parallel,delayed
tr=lambda m:nets(*aug(X[m],y[m],K[m]))
ks=[(k,o) for o in (None,'donate','enes') for k in range(5)]
Ms=Parallel(8)(delayed(lambda m:run(tr(m),X))((fold!=k)&(S!=o)) for k,o in ks); full=tr(np.ones(len(y),bool))
P={o:np.zeros(len(y)) for o in (None,'donate','enes')}
for (k,o),p in zip(ks,Ms): P[o][fold==k]=p[fold==k]
neg=K=='생활소리'; p=P[None]
for f in (.03,.05,.08,.12):
    t=np.quantile(p[neg],1-f); print(f'헛알림 {f:.0%} 기준 {t:.2f}:',' '.join(f'{g} {np.mean(p[K==g]>t):.0%}' for g in ('ESC울음','donate','enes')),'| 말소리(안 배운 목소리)를 울음으로',f"{np.mean(p[K=='speech']>t):.0%}",'| 처음 보는 녹음 모음:',' '.join(f'{o} {np.mean(P[o][S==o]>np.quantile(P[o][neg],1-f)):.0%}' for o in ('donate','enes')))
t=float(np.quantile(p[neg],.88)); sc,ms=full; r=lambda a,n=4:np.round(a,n).tolist()
json.dump(dict(t=round(t,3),mean=r(sc.mean_),sd=r(sc.scale_),nets=[dict(a=r(m.coefs_[0].T,3),b=r(m.intercepts_[0],3),c=r(m.coefs_[1][:,0],3),d=round(float(m.intercepts_[1][0]),3)) for m in ms]),open(R+'/model.json','w'))
json.dump([dict(e=X[i].tolist(),p=float(v)) for i,v in zip(range(0,len(y),97),run(full,X[::97]))],open(R+'/parity.json','w'))
