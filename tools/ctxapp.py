# 앱의 추측(ctxapp.js)에 '하루 중 시각'을 더하면 처음 보는 아기에게 더 맞나: python ctxapp.py
import json,os,sys,subprocess,datetime as dt,re
import numpy as np
from scipy.optimize import minimize
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import context as T
J=json.load(open(T.R+'/enes.json')); D=T.D; Y,G=T.Y,T.G
def ms(k):
    m=J[k]; t=int(re.sub(r'\D','',m['name'].split('_')[-1])); return int(dt.datetime(int(m['day'][4:]),int(m['day'][2:4]),int(m['day'][:2]),t//100,t%100,tzinfo=dt.timezone.utc).timestamp()*1000)
inp=[dict(k=r['k'],g=r['g'],age=r['age'],y=int(r['y']),t=ms(r['k'])) for r in D]
def run(hour):   # hour: 아기 -> HOUR 값
    o={o['k']:o for o in json.loads(subprocess.run(['node',os.path.join(os.path.dirname(os.path.abspath(__file__)),'ctxapp.js')],input=json.dumps(dict(rows=inp,hour=hour)).encode(),capture_output=True,check=True,env={**os.environ,'TZ':'UTC'}).stdout)}
    A={w:np.array([o[r['k']][w][:3] for r in D]) for w in('basic','learn')}; return {w:np.log(a/a.sum(1,keepdims=True)) for w,a in A.items()}
ZERO=dict(hungry=[0,0,0],cuddle=[0,0,0],other=[0,0,0],feed=1.); A=run({g:ZERO for g in set(G)})
h=np.array([r['h'] for r in D])*2*np.pi/24; H1=np.c_[np.sin(h),np.cos(h)]; H2=np.c_[H1,np.sin(2*h),np.cos(2*h)]; f=np.array([r['f'] if r['f'] is not None else 9 for r in D])
def soft(z): z=z-z.max(1,keepdims=True); e=np.exp(z); return e/e.sum(1,keepdims=True)
def fit(X,off,y,l2,scale):   # scale: 앱 추측의 세기도 배울지
    d=X.shape[1]
    def loss(v):
        W=v[:3*d].reshape(d,3); s=v[-1] if scale else 1; P=soft(s*off+X@W); g=P.copy(); g[range(len(y)),y]-=1; G_=np.r_[(X.T@g+l2*W).ravel(),[(g*off).sum()+l2*(s-1)] if scale else []]
        return -np.log(P[range(len(y)),y]+1e-12).sum()+l2/2*((W**2).sum()+((s-1)**2 if scale else 0)),G_
    return minimize(loss,np.r_[np.zeros(3*d),[1.] if scale else []],jac=True,method='L-BFGS-B').x
def app(X,off,v,scale): d=X.shape[1]; return soft((v[-1] if scale else 1)*off+X@v[:3*d].reshape(d,3))
def loo(X,off,l2=10,scale=False,y=Y):
    P=np.zeros((len(y),3))
    for g in sorted(set(G)): tr=G!=g; P[~tr]=app(X[~tr],off[~tr],fit(X[tr],off[tr],y[tr],l2,scale),scale)
    return P
def sc(P,y=Y,m=slice(None)): o=np.argsort(-P,1); a=(o[:,0]==y); b=(o[:,:2]==y[:,None]).any(1); l=-np.log(np.maximum(P[range(len(y)),y],1e-3)); return a[m].mean(),np.mean([a[m][y[m]==c].mean() for c in range(3)]),b[m].mean(),l[m].mean()
show=lambda n,P:print(f'{n:42s}'+'첫째 {:.1%}  고른 평균 {:.1%}  둘까지 {:.1%}  손실 {:.3f}'.format(*sc(P)))
def hourval(tr,feed,off,l2=10):   # 이 아기들로 배운 시각 값
    v=fit(np.c_[np.ones(len(Y)),H1][tr],off[tr],Y[tr],l2,False).reshape(3,3); return dict(hungry=v[:,0].round(2).tolist(),cuddle=v[:,1].round(2).tolist(),other=v[:,2].round(2).tolist(),feed=feed)
if __name__=='__main__':
    print('찍으면 33%, 울음',len(Y)); one=np.ones((len(Y),1)); show('늘 제일 흔한 답',loo(one,np.zeros((len(Y),3)))); R={}
    for feed in(1.,.7,.5):
        A0=run({g:{**ZERO,'feed':feed} for g in set(G)}); R[feed,0]=A0; R[feed,1]=run({g:hourval(G!=g,feed,A0['basic']) for g in set(G)})
        for t in(0,1):
            for w in('basic','learn'): show(f"먹은 시간 세기 {feed}, 시각 {'넣음' if t else '없음'}, {'처음 쓸 때' if w=='basic' else '배우면서'}",soft(R[feed,t][w]))
        print('   전체로 배운 값',hourval(np.ones(len(Y),bool),feed,A0['basic']))
    r=np.random.default_rng(0); gs=sorted(set(G)); ix=[np.concatenate([np.nonzero(G==g)[0] for g in r.choice(gs,len(gs))]) for _ in range(3000)]
    def met(P): o=np.argsort(-P,1); return -np.log(np.maximum(P[range(len(Y)),Y],1e-3)),(o[:,0]==Y)*1.,(o[:,:2]==Y[:,None]).any(1)*1.
    for feed in(1.,.7,.5):
        for w in('basic','learn'):
            a,b=met(soft(R[1.,0][w])),met(soft(R[feed,1][w])); print(f'지금 앱과 견줌: 세기 {feed}+시각, {w}:',' / '.join(f"{n} {(y-x).mean():+.3f} [{np.quantile([(y-x)[i].mean() for i in ix],.025):+.3f}, {np.quantile([(y-x)[i].mean() for i in ix],.975):+.3f}]" for n,x,y in zip(('손실','첫째','둘까지'),a,b)))
