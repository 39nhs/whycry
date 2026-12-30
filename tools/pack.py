# 모든 녹음을 16kHz 한 채널로 바꿔 한 파일에 모은다: python -I pack.py esc|donate|enes|pain|speech|fsd
import sys,os,io,re,json,zipfile,csv,struct,wave
import numpy as np
from scipy.signal import resample_poly
from math import gcd
from concurrent.futures import ProcessPoolExecutor
R=os.environ.get('CRY_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data'); W=sys.argv[1]
def to16(x,fs):
    if x.ndim>1: x=x.mean(1)
    g=gcd(fs,16000); return np.clip(resample_poly(x,16000//g,fs//g)*32767,-32768,32767).astype(np.int16) if fs!=16000 else np.clip(x*32767,-32768,32767).astype(np.int16)
def rawwav(b):   # 앞부분만 받은 wav는 길이 표시가 맞지 않으므로 직접 읽는다
    o=12; f=None
    while o<len(b)-8:
        i,n=b[o:o+4],struct.unpack('<I',b[o+4:o+8])[0]
        if i==b'fmt ': f=struct.unpack('<HHIIHH',b[o+8:o+24])
        if i==b'data': d=b[o+8:o+8+n]; break
        o+=8+n+(n&1)
    by=f[5]//8; d=d[:len(d)//(by*f[1])*(by*f[1])]
    if by==2: x=np.frombuffer(d,'<i2')/32768
    elif by==3: a=np.frombuffer(d,np.uint8).reshape(-1,3).astype(np.int32); x=((a[:,0]|a[:,1]<<8|a[:,2]<<16)<<8>>8)/8388608
    else: x=np.frombuffer(d,'<f4' if f[0]==3 else '<i4')/(1 if f[0]==3 else 2147483648)
    return to16(x.reshape(-1,f[1]),f[2])
def items():
    if W=='esc':
        z=zipfile.ZipFile(R+'/zip/esc50.zip')
        for r in csv.DictReader(io.TextIOWrapper(z.open('ESC-50-master/meta/esc50.csv'))): yield z.read('ESC-50-master/audio/'+r['filename']),dict(set='esc',y=r['category'],g='esc'+r['src_file'],fold=int(r['fold']))
    if W=='donate':
        z=zipfile.ZipFile(R+'/zip/donate.zip')
        for n in z.namelist():
            if n.endswith('.wav'): yield z.read(n),dict(set='donate',y=n.split('/')[-2],g='don'+n.split('/')[-1][:36].lower())
    if W=='enes':
        for n in sorted(os.listdir(R+'/enes_wav')):
            m=re.match(r'([A-Z]+\d+)_([MW])_(\d)_([A-Za-z]+)_([A-Za-z]+)_(\d{8})',n)
            if m and n.endswith('.wav'): yield open(R+'/enes_wav/'+n,'rb').read(),dict(set='enes',g=m[1],age=int(m[3]),y=m[5],yp=m[4],day=m[6],name=n)
    if W=='pain':
        z=zipfile.ZipFile(R+'/zip/fauchon.zip')
        for n in z.namelist():
            m=re.search(r'BabyCries/(\d+)_(\d*)_([PB])_(C\d+)_(\d+)\.wav$',n)
            if m and '__MACOSX' not in n: yield z.read(n),dict(set='pain',g=m[1],y=m[3],c=m[4],hz=int(m[5]),name=n)
    if W=='fsd':   # 올린 사람(g)이 같으면 같은 묶음으로 본다. id는 Freesound 번호라 ESC-50과 겹치는지 알 수 있다
        P=json.load(open(R+'/fsd/pick.json')); I={sp:json.load(open(R+f'/fsd/{sp}info.json',encoding='utf8')) for sp in ('dev','eval')}
        for k,(L,_) in P.items():
            sp,i=k.split('/'); v=I[sp][i]; f=R+'/fsd/wav/'+k.replace('/','_')+'.wav'
            if os.path.exists(f): yield open(f,'rb').read(),dict(set='fsd',id=i,g=v['uploader'],labels=L,words=(v['title']+' '+' '.join(v['tags'])).lower())
def speech():   # 말소리와 그것을 높인 소리(아기에게 말할 때처럼)
    for n in sorted(os.listdir(R+'/tts')):
        x=rawwav(open(R+'/tts/'+n,'rb').read())/32768
        for k in (100,130,160,200): yield to16(resample_poly(x,100,k),16000),dict(set='speech',y=str(k),g=n.split('_')[0])
out=open(R+f'/{W}.pcm','wb'); idx=[]; o=0; bad=0
def conv(t):
    try: return rawwav(t[0]),t[1]
    except Exception as e: print(t[1],repr(e)[:80]); return None,t[1]
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(8) as ex:
    for x,m in (speech() if W=='speech' else ex.map(conv,items())):
        if x is None or len(x)<8000: bad+=1; continue
        m['o']=o; m['n']=len(x); out.write(x.tobytes()); o+=len(x); idx.append(m)
json.dump(idx,open(R+f'/{W}.json','w')); print(W,len(idx),'bad',bad,round(o/16000/60,1),'min')
