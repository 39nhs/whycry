# FSD50K에서 CC0 녹음만 골라 받는다(약 2.7GB): python getfsd.py pick -> python -I getfsd.py   (끊겨도 이어 받음)
import csv,json,os,re,sys,time,random,urllib.request,collections as C
from concurrent.futures import ThreadPoolExecutor
R=(os.environ.get('CRY_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data'))+'/fsd'
H='https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/'; B=H+'clips/'; UA={'User-Agent':'python'}; op=lambda u:urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=90)
WANT={'Crying_and_sobbing':400,'Laughter':400,'Giggle':200,'Chuckle_and_chortle':150,'Cat':300,'Meow':200,'Purr':60,'Child_speech_and_kid_speaking':250,'Female_speech_and_woman_speaking':200,'Male_speech_and_man_speaking':150,'Conversation':100,'Singing':200,'Female_singing':80,'Screaming':150,'Yell':100,'Shout':100,'Bird':150,'Chicken_and_rooster':120,'Fowl':80,'Dog':150,'Bark':80,'Growling':50,'Livestock_and_farm_animals_and_working_animals':80,'Siren':100,'Alarm':100,'Telephone':80,'Ringtone':60,'Squeak':150,'Door':100,'Music':150,'Water_tap_and_faucet':80,'Sigh':60,'Cough':80,'Sneeze':50,'Breathing':80,'Whispering':60,'Vehicle_horn_and_car_horn_and_honking':50,'Bicycle_bell':20,'Rattle':60,'Television':50,'Microwave_oven':40,'Domestic_sounds_and_home_sounds':150,'Bowed_string_instrument':60,'Wind_instrument_and_woodwind_instrument':60,'Harmonica':30,'Accordion':20,'Cheering':50,'Crowd':50,'Chatter':60}   # 종류마다 많아야 이만큼. 울음과 헷갈리는 소리를 많이
def pick():
    os.makedirs(R,exist_ok=True); rnd=random.Random(1); out={}
    for sp,f in (('eval',.55),('dev',.82)):
        for a,b in ((f'labels/{sp}.csv',f'{sp}.csv'),(f'metadata/{sp}_clips_info_FSD50K.json',f'{sp}info.json')):
            if not os.path.exists(f'{R}/{b}'): open(f'{R}/{b}','wb').write(op(H+a).read())
        info=json.load(open(f'{R}/{sp}info.json',encoding='utf8')); size={}; u=f'https://huggingface.co/api/datasets/Fhrozen/FSD50k/tree/main/clips/{sp}?limit=1000'
        while u:
            r=op(u); size.update({x['path']:x['size'] for x in json.load(r)}); m=re.search(r'<([^>]+)>; rel="next"',r.headers.get('Link') or ''); u=m and m[1]
        rows=[r for r in csv.DictReader(open(f'{R}/{sp}.csv')) if 'publicdomain/zero' in info[r['fname']]['license']]; rnd.shuffle(rows); n=C.Counter()
        for r in rows:
            L=set(r['labels'].split(',')); s=size.get(f"clips/{sp}/{r['fname']}.wav")
            if s and s<=26e5 and any(n[c]<WANT.get(c,0)*f for c in L): out[f"{sp}/{r['fname']}"]=(sorted(L),s); n.update(L)
    json.dump(out,open(R+'/pick.json','w')); print(len(out),'개',round(sum(s for _,s in out.values())/1e9,2),'GB')
def get(k):
    o=f"{R}/wav/{k.replace('/','_')}.wav"
    if os.path.exists(o) and os.path.getsize(o)==P[k][1]: return 1
    for t in range(6):
        try:
            b=urllib.request.urlopen(urllib.request.Request(B+k+'.wav',headers={'User-Agent':'python'}),timeout=60).read()
            if len(b)==P[k][1]: open(o,'wb').write(b); return 1
        except Exception as e: err=e
        time.sleep(3*2**t)
    print(k,'fail',flush=True); return 0
if sys.argv[1:]==['pick']: pick(); sys.exit()
P=json.load(open(R+'/pick.json')); os.makedirs(R+'/wav',exist_ok=True)
with ThreadPoolExecutor(12) as ex: print('받음',sum(ex.map(get,P)),'/',len(P))
