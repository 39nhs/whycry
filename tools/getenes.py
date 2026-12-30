# OSF 공개 zip에서 필요한 부분만 받는다: python -I getenes.py csv | wav
import sys, io, os, re, struct, zipfile, zlib, socket, time, urllib.request as u
from concurrent.futures import ThreadPoolExecutor
HOST = 'idvyorynw6xy.compat.objectstorage.eu-frankfurt-1.oraclecloud.com'; IPS = ['134.70.44.1', '134.70.48.1', '134.70.40.1']
o = socket.getaddrinfo; n = [0]
def gai(h, *a, **k):
    try: return o(h, *a, **k)
    except socket.gaierror:      # 이 주소를 못 찾는 DNS가 있어서 그때만 직접 적은 주소를 쓴다
        if h != HOST: raise
        n[0] += 1; return o(IPS[n[0] % 3], *a, **k)
socket.getaddrinfo = gai
ROOT = os.environ.get('CRY_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data')
mode = sys.argv[1]; url = 'https://osf.io/download/%s/' % {'csv': 'usr8d', 'wav': '7m5qd'}[mode]
final = [None, 0]
def direct():
    if time.time() - final[1] > 40:      # 서명된 주소는 금방 만료되므로 새로 받는다
        class NoRedir(u.HTTPRedirectHandler):
            def redirect_request(s, req, fp, code, msg, h, new): final[0] = new; return super().redirect_request(req, fp, code, msg, h, new)
        u.build_opener(NoRedir).open(u.Request(url, headers={'Range': 'bytes=0-0'}), timeout=30).read(); final[1] = time.time()
    return final[0]
def rng(a, b):
    for t in range(6):
        try: return u.urlopen(u.Request(direct(), headers={'Range': f'bytes={a}-{b}'}), timeout=60).read()
        except Exception as e: err = e; final[1] = 0; time.sleep(1 + t)
    raise err
size = int(u.urlopen(u.Request(url, headers={'Range': 'bytes=0-0'}), timeout=30).headers['Content-Range'].split('/')[1])
class F(io.RawIOBase):
    p = 0
    def seekable(s): return True
    def readable(s): return True
    def seek(s, x, w=0): s.p = x if w == 0 else s.p + x if w == 1 else size + x; return s.p
    def tell(s): return s.p
    def readinto(s, b):
        k = min(len(b), size - s.p)
        if k <= 0: return 0
        d = rng(s.p, s.p + k - 1); b[:len(d)] = d; s.p += len(d); return len(d)
z = zipfile.ZipFile(io.BufferedReader(F(), 1 << 18))
want = [i for i in z.infolist() if i.filename.endswith('.' + mode)]
out = os.path.join(ROOT, 'enes_' + mode); os.makedirs(out, exist_ok=True)
SEC = 20
def get(i):
    name = os.path.basename(i.filename)
    if not re.fullmatch(r'[\w .()-]+', name): return 0
    p = os.path.join(out, name)
    if os.path.exists(p): return 0
    need = i.file_size if mode == 'csv' else min(i.file_size, 44 + 200 + 48000 * 2 * 2 * SEC)
    comp = i.compress_size if mode == 'csv' else min(i.compress_size, need + 65536)
    head = 30 + len(i.filename.encode()) + 400
    if comp > 3e6:      # 큰 것은 나눠서 동시에
        cut = list(range(i.header_offset, i.header_offset + head + comp, 1 << 21)) + [i.header_offset + head + comp]
        with ThreadPoolExecutor(6) as ex: raw = b''.join(ex.map(lambda ab: rng(ab[0], min(ab[1], size) - 1), zip(cut, cut[1:])))
    else: raw = rng(i.header_offset, min(size, i.header_offset + head + comp) - 1)
    a, b = struct.unpack('<HH', raw[26:30]); d = raw[30 + a + b:][:comp]
    d = zlib.decompressobj(-15).decompress(d, need) if i.compress_type == 8 else d[:need]
    open(p + '.part', 'wb').write(d); os.replace(p + '.part', p); return len(raw)
t = time.time(); tot = 0
with ThreadPoolExecutor(1 if mode == 'csv' else 8) as ex:
    for k, r in enumerate(ex.map(get, want), 1):
        tot += r
        if mode == 'csv' or k % 25 == 0: print(k, len(want), round(tot / 1e6), 'MB', round(tot / 1e6 / (time.time() - t), 2), 'MB/s', flush=True)
print('done')
