import json,os,sys,zlib
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.metrics import roc_auc_score
R=os.environ.get('CRY_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data')
D=[]
for s in ['esc','donate','enes','speech']:
    p=f'{R}/{s}.feat.json'
    if os.path.exists(p): D+=[r for r in json.load(open(p)) if r['e']]
X=np.clip(np.array([r['e'] for r in D]),-20,20); S=np.array([r['set'] for r in D]); y=np.array([r['set'] in('donate','enes') or r['y']=='crying_baby' for r in D]).astype(int)
fold=np.array([r['fold']-1 if r['set']=='esc' else ({'Heami':0,'Zira':1}.get(r['g']) if r['set']=='speech' else zlib.crc32(r['g'].encode())%5) for r in D]); K=np.where(S=='esc',np.where(y==1,'ESC울음','생활소리'),S); H=np.array([r['cry'] for r in D])
def w(y,k):
    o=np.ones(len(y))
    for g in set(k): o[k==g]=(.35 if g=='speech' else 1)/(k==g).sum()
    pos=y==1; o[pos]/=o[pos].sum(); o[~pos]/=o[~pos].sum(); return o*len(y)/2
def mk(c): return LogisticRegression(C=c,max_iter=3000)
EB=18; MI=np.arange(0,2*EB,2); LOWF=None
def aug(A,Y,G,n=4,seed=0):   # 녹음기마다 다른 음색(기울기·굴곡)을 흉내 내어 섞는다
    r=np.random.default_rng(seed); o=[A]; t=np.linspace(-1,1,EB)
    for _ in range(n):
        B=A.copy(); q=len(A); e=r.normal(0,.9,(q,1))*t+r.normal(0,.6,(q,1))*(t**2-.35)+r.normal(0,.5,(q,1))*np.sin(3*t+r.uniform(0,6,(q,1)))+r.normal(0,.25,(q,EB)); B[:,MI]+=e-e.mean(1,keepdims=True); o.append(B)
    return np.vstack(o),np.tile(Y,n+1),np.tile(G,n+1)
def fit(tr,c=.05):
    A,Y,G=aug(X[tr],y[tr],K[tr]); sc=StandardScaler().fit(A); m=mk(c).fit(np.clip(sc.transform(A),-5,5),Y,sample_weight=w(Y,G)); return lambda A:m.predict_proba(np.clip(sc.transform(A),-5,5))[:,1]
def fit_old(tr,c=.05):
    sc=StandardScaler().fit(X[tr]); m=mk(c).fit(np.clip(sc.transform(X[tr]),-5,5),y[tr],sample_weight=w(y[tr],K[tr])); return lambda A:m.predict_proba(np.clip(sc.transform(A),-5,5))[:,1]
def fitmlp(tr,seeds=3):
    A,Y,G=aug(X[tr],y[tr],K[tr]); sc=StandardScaler().fit(A); W=w(Y,G); rng=np.random.default_rng(0); i=rng.choice(len(A),size=9000,p=W/W.sum())
    ms=[MLPClassifier((24,),alpha=1.0,max_iter=40,early_stopping=False,random_state=q).fit(np.clip(sc.transform(A[i]),-5,5),Y[i]) for q in range(seeds)]
    return lambda A:np.mean([m.predict_proba(np.clip(sc.transform(A),-5,5))[:,1] for m in ms],0)
def rep(name,p,mask=None):
    mask=np.ones(len(y),bool) if mask is None else mask; neg=K=='생활소리'
    for fpr in (.05,.02):
        t=np.quantile(p[neg&mask],1-fpr); print(f'  {name} 헛알림 {fpr:.0%}:',' '.join(f'{g} {np.mean(p[(K==g)&mask]>t):.0%}' for g in sorted(set(K[mask])) if g!='생활소리'))
if __name__=='__main__':
    pass; print({g:int((K==g).sum()) for g in set(K)})
    print('지금 규칙:',{g:f'{H[K==g].mean():.0%}' for g in sorted(set(K))})
    for nm,f in [('로지스틱',fit),('작은 신경망',fitmlp)]:
        p=np.zeros(len(y))
        for k in range(5): p[fold==k]=f(fold!=k)(X[fold==k])
        print(nm,'AUC',round(roc_auc_score(y,p),4)); rep(nm,p)
        fp=[(D[i]['y']) for i in np.argsort(-p) if K[i]=='생활소리'][:40]; print('   헷갈리는 소리',sorted({(fp.count(a),a) for a in fp},reverse=True)[:8])
        for out in sorted(set(S)-{'esc'}):   # 통째로 처음 보는 녹음 모음
            q=np.zeros(len(y))
            for k in range(5):
                te=(fold==k); g=f(~te&(S!=out)); q[te]=g(X[te])
            rep(f'{nm} ({out} 안 배우고)',q,(S==out)|(S=='esc'))
