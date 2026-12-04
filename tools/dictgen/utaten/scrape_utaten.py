"""UtaTen の歌い手別の曲一覧から曲ページを順に取り、ふりがな表記の (漢字, ふりがな) の対だけを raw_<キー>.json に書く。
歌詞の行や文は保存しない。1 リクエストごとに待つ。
使い方: uv run --with requests python tools/dictgen/utaten/scrape_utaten.py <キー> [最大曲数] [出力フォルダ]
キー: sh / lh / ali / kal / yousei / angela / ayane / garn / frip
"""
import re, sys, json, time, html, requests
from pathlib import Path
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) nandoku-research (word/reading pairs only)'}
ARTISTS={'sh':3568,'lh':8564,'ali':2196,'kal':5086,'yousei':6029,'angela':8875,'ayane':2732,'garn':9671,'frip':6881}
MAXSONGS=int(sys.argv[2]) if len(sys.argv)>2 else 130
key=sys.argv[1]
aid=ARTISTS[key]
outdir=Path(sys.argv[3] if len(sys.argv)>3 else '/tmp/nandoku-utaten'); outdir.mkdir(parents=True,exist_ok=True)
out=outdir/f'raw_{key}.json'
s=requests.Session(); s.headers.update(UA)
def get(u):
    for i in range(3):
        try:
            r=s.get(u,timeout=40)
            if r.status_code==200: return r.text
            time.sleep(2)
        except Exception as e: time.sleep(2)
    return ''
songs=[]
for page in range(1,4):
    u=f'https://utaten.com/artist/lyric/{aid}/' + (f'?page={page}' if page>1 else '')
    t=get(u)
    found=re.findall(r'href="(/lyric/[a-z0-9]+/)"',t)
    new=[x for x in dict.fromkeys(found) if x not in songs]
    if not new: break
    songs+=new
    time.sleep(0.6)
songs=songs[:MAXSONGS]
print(key,'songs',len(songs),flush=True)
data=[]
RB=re.compile(r'<span class="ruby"><span class="rb">(.*?)</span><span class="rt"[^>]*>(.*?)</span></span>')
for i,u in enumerate(songs):
    t=get('https://utaten.com'+u); time.sleep(0.7)
    if not t: continue
    m=re.search(r'<title>(.*?) 歌詞',t)
    title=html.unescape(m.group(1)).strip() if m else ''
    pairs=[(html.unescape(re.sub('<[^>]+>','',a)),html.unescape(re.sub('<[^>]+>','',b))) for a,b in RB.findall(t)]
    data.append({'url':'https://utaten.com'+u,'title':title,'pairs':pairs})
    if i%20==0: print(key,i,len(pairs),title,flush=True)
out.write_text(json.dumps(data,ensure_ascii=False))
print(key,'done',len(data),sum(len(d['pairs']) for d in data),flush=True)
