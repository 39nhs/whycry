# 신경망 점수를 예전 판(1.3.0)의 판단과 견준다: python cmp.py <이름 앞부분...>   (여러 개면 점수를 평균)
import sys,json,os,glob
import numpy as np
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import net as N
S={}
for a in sys.argv[1:]:
    for f in glob.glob(f'{N.R}/net/{a}[0-4].json'):
        for r in json.load(open(f)): S.setdefault((r['s'],r['i']),[]).append(r)
B={(s,r['i']):r for s in ('esc','donate','pain','speech','fsd','enes') if os.path.exists(f'{N.R}/net/base_{s}.json') for r in json.load(open(f'{N.R}/net/base_{s}.json'))}
L=[dict(v[0],p=float(np.mean([x['p'] for x in v]))) for v in S.values()]
P=lambda s:np.array([r['p'] for r in L if r['s']==s and (r['c']==1 or s=='pain')]); G=np.array([r['p'] for r in L if r['c']==0 and r['s'] in('esc','fsd')]); F=[r for r in L if r['c']==0 and r['s']=='fsd']
b=lambda q:np.mean([B[q(r)]['cry'] for r in F]); base=np.mean([B['fsd',r['i']]['cry'] for r in F])
print('녹음',len(L),'| 지금 앱, 처음 듣는 소리(fsd) 착각',f'{base:.1%}')
for want in (.03,.05,.08,.10,.12,float(base)):
    t=np.quantile([r['p'] for r in F],1-want); row=[f"{s} {np.mean(P(s)>t):.1%}" for s in ('esc','donate','enes','fsd','pain')]; print(f'fsd 착각 {want:.0%} t={t:.2f} | 알아챔',' '.join(row),'| esc 착각',f"{np.mean([r['p']>t for r in L if r['c']==0 and r['s']=='esc']):.1%}",'말소리',sum(r['p']>t for r in L if r['s']=='speech'))
t=np.quantile([r['p'] for r in F],.95); ks=sorted({r['k'] for r in F},key=lambda k:-sum(r['k']==k for r in F))
print('종류별(5%에서) 새것/지금:',', '.join(f"{k} {np.mean([r['p']>t for r in F if r['k']==k]):.0%}/{np.mean([B['fsd',r['i']]['cry'] for r in F if r['k']==k]):.0%}" for k in ks))
print('지금 앱 알아챔:',{s:f"{np.mean([B[s,r['i']]['cry'] for r in L if r['s']==s and (s,r['i']) in B and (r['c']==1 or s=='pain')]):.1%}" for s in ('esc','donate','fsd','pain')})
T=[r['t'] for r in L if r['c']==1 and r['t'] is not None]; print('울음인 걸 처음 아는 때(초, 점수 0 기준): 보통',np.median(T).round(1),'열에 아홉',np.quantile(T,.9).round(1))
