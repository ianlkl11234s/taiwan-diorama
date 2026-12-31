"""Report matched browser captures without putting originals or intermediate imagery in git."""
import argparse,json,math,statistics,zipfile
from html import escape
from pathlib import Path
from PIL import Image,ImageFont,ImageDraw

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--shots',type=Path,default=Path('work/landmark-studio'))
parser.add_argument('--font',default='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')
parser.add_argument('--zip',action='store_true')
args=parser.parse_args()
shots=args.shots
docs=Path('docs/landmark-studio')
models=Path('web/places/landmark-studio')
sites=json.loads((models/'sites.json').read_text())
db={r['id']:r for r in json.loads((docs/'catalog.json').read_text()) if r['id'] in sites}
assert set(sites)==set(db)
types='城市建築 高樓 古蹟 廟宇 近代建築 表演藝術 博物館 車站 教堂 燈塔 橋梁 工業遺產 離島聚落 原住民族建築 公共設施'.split()
def name(k):
    return db[k]['name'].split('（')[0].split('(')[0].replace('ˍ','・')
def load(k,phase):
    path=shots/f'{k}-{phase}.json'
    files.add(path)
    return json.loads(path.read_text())
def img(k,view):
    path=shots/(k+('-before-A' if view=='original' else '-after-'+view)+'.png')
    files.add(path)
    return path
def font(size):
    return ImageFont.truetype(args.font,size,index=3)
def sheet(filename,title,items,columns,w=320):
    h=w*3//4
    rows=math.ceil(len(items)/columns)
    canvas=Image.new('RGB',(columns*(w+16)+48,rows*(h+56)+116),'#f5f1e8')
    draw=ImageDraw.Draw(canvas)
    draw.text((32,15),title,fill='#1c3931',font=font(32))
    draw.text((33,65),'某處　／　TAIWAN DIORAMA　　　　800 m　·　WebGL　·　seed 20261211',font=font(15),fill='#995139')
    for i,(k,view,caption) in enumerate(items):
        x=32+(i%columns)*(w+16)
        y=107+(i//columns)*(h+56)
        with Image.open(img(k,view)) as src:
            canvas.paste(src.convert('RGB').resize((w,h),Image.Resampling.LANCZOS),(x,y))
        draw.text((x,y+h+6),caption,font=font(min(19,(w-5)//max(1,len(caption)))),fill='#1c3931')
    path=shots/(filename+'.jpg')
    canvas.save(path,quality=91,optimize=True,subsampling=0)
    files.add(path)

files=set()
data={}
def values(a):
    return [a['meshes'],a['triangles'],a['geometries'],a['calls'],a['sceneTriangles'],statistics.median(a['samples'])]
views={'original':'原版','A':'主要角度','B':'45°','C':'另一側','D':'俯視','E':'街區'}
for k in sites:
    b=load(k,'before')['A']
    frames=load(k,'after')
    a=frames['A']
    assert b['shot']==a['shot'] and a['meshes']>0 and (b['meshes']>0)==bool(sites[k].get('refine')), k
    assert b.get('transit') and a.get('transit'),k
    assert len({json.dumps(frames[v]['shot'],sort_keys=True) for v in 'ABCDE'})==5,k
    if k in ('ntm','makung','taichung'):
        for v in ('white','jade'):
            assert frames[v]['shot']==frames['B']['shot'],(k,v)
            with Image.open(img(k,v)) as source:
                assert source.size==(480,360)
                source.verify()
    assert k in a['places']['active'],k
    assert len(a['samples'])==len(b['samples'])==3
    for view in views:
        if view!='original':assert frames[view]['meshes']==a['meshes']
        with Image.open(img(k,view)) as source:
            assert source.size==(480,360),(k,source.size)
            source.verify()
    data[k]=[values(b),values(a),a['timing'],a['places']['heights'][k]]
ranking=sorted(db,key=lambda k:db[k].get('order',100))
sheet('overview','台灣地標圖鑑　／　微縮建築',[(k,db[k].get('cover','A'),name(k)) for k in ranking],5)
sheet('neighbourhoods','地標與周圍街區　／　中遠景',[(k,'E',name(k)) for k in ranking],5)
for kind in sorted({r['type'] for r in db.values()}):
    group=[k for k in db if db[k]['type']==kind]
    sheet('type-'+kind,kind+'　'+types[ord(kind)-65],[(k,v,name(k)+' · '+views[v]) for k in group for v in ('original','A','E')],3)
for j in range(0,len(ranking),5):
    sheet(f'angles-{j//5+1}','固定鏡頭　／　原版與五個新視角',[(k,v,name(k)+' · '+cap) for k in ranking[j:j+5] for v,cap in views.items()],6,288)
sheet('themes','同一個高角度　／　三種現有主題',
      [(k,v,name(k)+' · '+label) for k in ('ntm','taichung','makung') for v,label in [('B','city'),('white','white'),('jade','jade')]],3,420)

html=['''<!doctype html><html lang=zh-Hant><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>某處 · 地標驗收</title><style>body{margin:auto;padding:3vw;max-width:1450px;background:#f6f2e9;color:#213c36;font:16px/1.6 system-ui}h2{margin-top:2em}a{color:inherit;text-underline-offset:.25em}section{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,390px),1fr))}img{width:100%;height:auto;display:block}figure{margin:0}nav{position:sticky;top:0;background:#f6f2e9;padding:.7em 0}select{font:inherit;max-width:100%}article{scroll-margin-top:4em}@media(max-width:580px){select{display:block;width:100%}article{scroll-margin-top:6em}}</style>
<h1>台灣地標圖鑑　／　驗收版</h1><p>第一張為原版，第二張為同鏡頭工作室模型。點圖可開啟原尺寸。資料僅供非商業用途。</p>
<nav><select aria-label="地標" onchange="location.hash=this.value"><option value="">跳至地標</option>''']
html.extend(f'<option value="{k}">{escape(name(k))}</option>' for k in ranking)
html.append('</select>　<a href="overview.jpg">總覽</a>　<a href="themes.jpg">主題</a>　<a href="neighbourhoods.jpg">街區</a></nav>')
for k in ranking:
    html.append(f'<article id="{k}"><h2>{escape(name(k))}</h2><p>{escape(db[k]["feature"])}　／　{escape(db[k]["county"])}</p><section>')
    for v,caption in views.items():
        fn=img(k,v).name
        html.append(f'<figure><a href="{fn}"><img width="480" height="360" loading="lazy" src="{fn}" alt="{escape(name(k))}{caption}"></a><figcaption>{caption}</figcaption></figure>')
    html.append('</section></article>')
html.append('<footer>© OpenStreetMap contributors · 內政部 · Overture Maps · GlobalBuildingAtlas · <a href="SOURCE.md">資料與授權</a></footer></html>')
(shots/'index.html').write_text('\n'.join(html))
files.add(shots/'index.html')

stats=['# 隔離場景效能','',
    '每列的箭頭從原版 A 到新版 A。模型幾何為材質合併後的 Mesh 數，每個 Mesh 一份幾何。場景幾何為 renderer.info.memory.geometries，整景呼叫與三角形為最後一次 renderSync 的 WebGL 計數，包含可見性和遮擋變化。基面為 viewer 回報的相對高度（m）。時間為 ms，檔案為模組原始位元組數。','',
    '|ID|模型幾何|模型三角形|整景幾何|繪製呼叫|整景三角形|同步幀|載入|建模|JS B|基面|',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|']
def num(n):
    return str(n) if isinstance(n,int) else f'{n:.2f}'
for k,(b,a,t,base) in data.items():
    size=(models/'models'/(k+'.js')).stat().st_size
    stats.append('|'+k+'|'+'|'.join([num(x)+'→'+num(y) for x,y in zip(b,a)]+[num(t['loadMs']),num(t['buildMs']),str(size),num(base)])+'|')
def med(seq):
    return round(statistics.median(seq),2)
stats+=['','## 說明','',
    '- 25 組視窗個別計算，主題 city、固定 480 × 360、800 m、time=0.39、seed=20261211、地形倍率 1、關閉景深。Chromium 156、Linux、Mesa 軟體 WebGL、Vite 開發模式。每相位 3 次同步繪製，先讀取一像素完成 GPU 同步，再取中位數。Cloud 配額為 4 核、16 GiB，最多三個擷取程序共用。時間是軟體渲染的診斷值，不能換算一般使用者 FPS。交通與街區元件必須就緒，圖層隨地標改變可能重新分批。',
    '- 載入由首次請求單一模型模組到 kit 可用，含本機 Vite 轉譯、解析及匯入，頁面間可能有快取。建模為 create 到材質合併完成，不含街區、地圖請求或 GPU 上傳。開啟 studio 才會載入該視窗的模型。正式首頁不匯入此 registry。',
    f"- 模型三角形合計 {sum(v[1][1] for v in data.values()):,}，中位數 {med(v[1][1] for v in data.values())}。25 組的整景繪製呼叫差中位數 {med(v[1][3]-v[0][3] for v in data.values())}，同步幀差中位數 {med(v[1][5]-v[0][5] for v in data.values())} ms。",
    f"- 首次匯入中位數 {med(v[2]['loadMs'] for v in data.values())} ms，建模中位數 {med(v[2]['buildMs'] for v in data.values())} ms。所有模型模組共 {sum(p.stat().st_size for p in (models/'models').glob('*.js')):,} B，含共用元件與資料、排除預覽入口共 {sum(p.stat().st_size for p in models.rglob('*') if p.is_file() and p.name not in ('index.html','preview.js')):,} B，皆未壓縮。"]
nodeData=json.loads((docs/'generation.json').read_text())
for k,(_,a,*_) in data.items():
    assert a[:2]==[nodeData[k]['after'][field] for field in ('meshes','triangles')], k
outliers=[]
for k,(before,after,*_) in data.items():
    calls=(after[3]-after[0])-(before[3]-before[0])
    triangles=(after[4]-after[1])-(before[4]-before[1])
    if abs(calls)>=3 or abs(triangles)>5000:
        outliers.append(f'{k}（呼叫 {calls:+d}，三角形 {triangles:+d}）')
check='仍超過檢查門檻的地點為 '+'、'.join(outliers)+'。' if outliers else '最後 25 組都在上述檢查門檻內。'
stats+=['','## 核對模型成本','',
    '完整場景兩次開頁可能呈現不同的街景細節和可見物件。第一輪有些街景細節較晚出現。交通層就緒後，若扣除地標的整景呼叫差絕對值達 3 或整景三角形差絕對值超過 5,000，另等 viewer.settled 並鎖定 city frame 0 後成對重拍。這是檢查背景不一致的方法。地標替換本來就會減少一般建築或影響周邊樹木，不能把整景差直接歸給模型。表內的載入與生成保留驗收當次數據。合批前後的圖元與法線逐位元相同，最後程式的生成時間另以 Node 測試。'+check,'',
    f"Node 24 直接呼叫 create，3 次暖機後各測 9 次。新版生成耗時的跨站中位數為 {med(v['after']['medianMs'] for v in nodeData.values())} ms。詳見 generation.json。舊站屋三角形增幅較大，保持單一材質一批。預覽使用依取景範圍載入及材質合批，目前沒有第二套遠景 LOD。若同框密度再上升，優先簡化遠景券洞分段。",'',
    '|精修 ID|幾何數|模型三角形|生成中位數 ms|','|---|---:|---:|---:|']
for k,v in nodeData.items():
    if v['before']:
        stats.append('|'+k+'|'+'|'.join(str(v['before'][field])+'→'+str(v['after'][field]) for field in ('meshes','triangles','medianMs'))+'|')
controls=[k for k in ('theatre','baisha','taichung') if (shots/f'{k}-control.json').exists()]
if controls:
    stats+=['','## 同一 WebGL 場景的切換測試','',
        '在新版 A 的同一頁面中鎖住動畫，保持原本已完成的建築排除、地形、相機及其餘圖層，交替隱藏與顯示單一地標群組，各暖機 2 次後量 8 次。同步讀像素等待 GPU 完成。這項測試隔離繪製增量，隱藏時沒有回填舊建築。真正的原版與新版比較見第一表。','',
        '|ID|呼叫差|三角形差|隱藏 ms|顯示 ms|配對差中位數 ms|','|---|---:|---:|---:|---:|---:|']
    for k in controls:
        run=load(k,'control')
        assert run['shot']==load(k,'after')['A']['shot']
        b,a=([r for r in run['frames'] if r['visible']==flag] for flag in (False,True))
        assert len(b)==len(a)==8
        def delta(field):
            return med(x[field]-y[field] for x,y in zip(a,b))
        assert [delta('calls'),delta('triangles')]==data[k][1][:2], k
        stats.append(f"|{k}|{delta('calls')}|{delta('triangles')}|{med(r['ms'] for r in b)}|{med(r['ms'] for r in a)}|{delta('ms')}|")
    stats+=['','軟體繪製有排程雜訊，負值不代表加速。呼叫數與三角形差可用來核對單件的繪製成本。']
stats+=['','圖鑑靜態 WebP 共 '+format(sum(p.stat().st_size for p in Path('public/landmarks').glob('*.webp')),',')+' B。每張卡初始只指向一張 lazy 主圖，街區與原版在切換或開啟對照時才要求下載。']
(docs/'PERFORMANCE.md').write_text('\n'.join(stats)+'\n')
print('\n'.join(stats[-2:]))
if args.zip:
    target=Path('work/landmarks-review.zip')
    with zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED) as archive:
        for source in sorted(files):archive.write(source,source.name)
        for doc in ['PERFORMANCE.md','generation.json','VISUAL-REVIEW.md','geo-report.json','exclusions.geojson','coverage.md','catalog.json','catalog.csv','STATUS.md','BACKLOG.md','SOURCES.md','SKILL-TESTS.md','HANDOFF.md','INVENTORY.md','ENTRIES.md','integration.patch']:
            archive.write(docs/doc,doc)
        archive.write('data/SOURCE.md','SOURCE.md')
        archive.write(models/'sites.json','sites.json')
    with zipfile.ZipFile(target) as archive:
        assert archive.testzip() is None
        print(target,len(archive.namelist()),target.stat().st_size)
