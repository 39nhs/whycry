# 배운 신경망을 앱이 읽는 www/model.js로: python export.py <이름> <기준 점수 t> [나갈 파일]
# 정규화(BatchNorm)를 가중치에 녹이고, 가중치를 줄마다 8비트 정수로 줄인다. 앱 계산과 견줄 값은 data/parity.json에 적는다.
import sys,os,json,base64
import numpy as np, torch
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import net as N
name,t=sys.argv[1],float(sys.argv[2]); out=(sys.argv+[''])[3] or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','www','model.js')
st=torch.load(f'{N.R}/net/{name}.pt'); n=N.Net(st['a.weight'].shape[0],st['b.weight'].shape[0],st['o.weight'].shape[1]); n.load_state_dict(st); n.eval(); W={}
def put(k,c,bn=None):
    w=c.weight.detach().numpy().astype(float); b=c.bias.detach().numpy().astype(float) if c.bias is not None else np.zeros(len(w))
    if bn: g=(bn.weight/(bn.running_var+bn.eps).sqrt()).detach().numpy(); w=w*g.reshape(-1,*[1]*(w.ndim-1)); b=b*g+(bn.bias-bn.running_mean*torch.from_numpy(g)).detach().numpy()
    r=w.reshape(len(w),-1); s=np.abs(r).max(1)/127+1e-12; q=np.round(r/s[:,None]).astype(np.int8)
    W[k]=dict(q=base64.b64encode(q.tobytes()).decode(),s=[float(f'{v:.5g}') for v in s],b=[float(f'{v:.5g}') for v in b])
put('a',n.a,n.na); put('b',n.b,n.nb); put('c',n.c,n.nc); put('o',n.o); dil=[]
for i,b in enumerate(n.bl): put(f'd{i}',b.a,b.na); put(f'p{i}',b.b,b.nb); dil.append(b.a.dilation[0])
M=dict(t=t,win=N.WIN,top=N.TOP,dil=dil,w=W)
open(out,'w',encoding='utf8',newline='\n').write('''/* 울음인지 가리는 작은 신경망(실시간, 숫자 2만 개쯤). 녹음이 아니라 배운 숫자만 들어 있다.
   이 파일은 MIT가 아니라 CC BY-NC 3.0(비상업)이다. 배운 자료와 조건은 NOTICE.md, 만드는 법은 README.md.
   Contains information from donateacry-corpus, which is made available here under the Open Database License (ODbL). */'''+'\nconst CRY_MODEL = '+json.dumps(M,separators=(',',':'))+';\nif (typeof module !== \'undefined\' && module.exports) module.exports = CRY_MODEL;\n')
P=[]
for s,ids in (('esc',range(0,2000,97)),('donate',range(0,457,37)),('pain',range(0,78,9))):
    A,L=N.load([s])
    for i in ids:
        if i>=len(L): continue
        m=L[i]; x=torch.from_numpy(A[m['fo']:m['fo']+min(m['fn'],622)].astype(np.float32))[None]
        with torch.no_grad(): P.append(dict(s=s,o=m['o'],n=min(m['n'],512+621*256),p=float(N.running(n(N.norm(x))[0].numpy()).max())))
json.dump(P,open(N.R+'/parity.json','w')); print('저장',out,os.path.getsize(out),'바이트')
