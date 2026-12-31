# 통째로 뺀 모음에서 신경망끼리 견주기: python cmpnet.py <모음> <이름[+이름]> ...   앞의 것과 짝지어 아기 단위로 다시 뽑아 차이의 폭도 낸다
import sys,os,json,numpy as np
R=(os.environ.get('CRY_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data'))
L=lambda n:{(x['s'],x['i']):x for x in json.load(open(f'{R}/net/{n}.json'))}
s=sys.argv[1]; G=[m['g'] for m in json.load(open(f'{R}/{s}.mel.json'))]; base=None; r=np.random.default_rng(1)
for name in sys.argv[2:]:
    X=[L(q) for q in name.split('+')]; K=sorted(X[0]); p=np.mean([[x[k]['p'] for k in K] for x in X],0); c=np.array([X[0][k]['c'] for k in K]); a=np.array([k[0] for k in K]); pos=(a==s)&(c==1); neg=(a=='fsd')&(c==0); pain=a=='pain'
    H={w:p>np.quantile(p[neg],1-w) for w in(.03,.05,.10)}; line=' '.join(f'착각{w:.0%}: {h[pos].mean():.1%}/접종 {h[pain].mean():.0%}' for w,h in H.items()); auc=np.mean(p[pos][:,None]>p[neg][None])
    if base is None: base=H; print(f'{s} {name:20s} {line} AUC {auc:.4f}'); continue
    d=np.mean([H[w][pos].astype(float)-base[w][pos] for w in H],0); g=np.array([G[k[1]] for k in np.array(K,dtype=object)[pos]]); u=np.unique(g); ds=[d[g==q] for q in u]; bs=[np.concatenate([ds[i] for i in r.integers(len(u),size=len(u))]).mean() for _ in range(2000)]
    print(f'{s} {name:20s} {line} AUC {auc:.4f} | 첫째보다 {d.mean():+.1%} (95% {np.quantile(bs,.025):+.1%}~{np.quantile(bs,.975):+.1%})')
