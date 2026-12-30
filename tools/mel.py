# 녹음 -> 작은 신경망이 보는 값(16ms마다 28칸의 로그 세기): python mel.py esc|donate|enes|pain|speech|fsd
# engine.js의 창·FFT·칸 나누기와 똑같이 계산한다.
import json,os,sys,re,struct
import numpy as np
from concurrent.futures import ProcessPoolExecutor
R=os.environ.get('CRY_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data')
FS,N,HOP,NB=16000,512,256,28
def bank(lo,hi,count):
    mel=lambda f:2595*np.log10(1+f/700); e=[700*(10**((mel(lo)+(mel(hi)-mel(lo))*i/(count+1))/2595)-1)*N/FS for i in range(count+2)]
    W=np.zeros((N//2+1,count))
    for b in range(count):
        for k in range(int(np.ceil(e[b])),int(np.floor(e[b+2]))+1): W[k,b]=(k-e[b])/(e[b+1]-e[b]) if k<=e[b+1] else (e[b+2]-k)/(e[b+2]-e[b+1])
    return W
W=bank(200,3700,NB); HANN=.5-.5*np.cos(2*np.pi*np.arange(N)/N)
def logmel(x):
    if len(x)<N: return np.zeros((0,NB),np.float32)
    f=np.lib.stride_tricks.sliding_window_view(x,N)[::HOP]*HANN
    return np.log((np.abs(np.fft.rfft(f,axis=1))**2)@W+1e-9).astype(np.float32)
def one(a):
    s,o,n=a; x=np.fromfile(f'{R}/{s}.pcm',np.int16,n,offset=o*2).astype(np.float64)/32768; return logmel(x).astype(np.float16)
if __name__=='__main__':
    s=sys.argv[1]; J=json.load(open(f'{R}/{s}.json')); lim={'enes':30}.get(s,30)*FS
    with ProcessPoolExecutor(8) as ex: M=list(ex.map(one,[(s,m['o'],min(m['n'],lim)) for m in J],chunksize=16))
    p=0
    for m,a in zip(J,M): m['fo'],m['fn']=p,len(a); p+=len(a)
    np.save(f'{R}/{s}.mel.npy',np.concatenate(M)); json.dump(J,open(f'{R}/{s}.mel.json','w')); print(s,len(J),p,'프레임',round(p*HOP/FS/60),'분')
