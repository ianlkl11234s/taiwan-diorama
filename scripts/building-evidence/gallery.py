"""Contact sheets, pixel differences, and 1:1 links to actual WebGL canvas captures."""
import html, json, sys
from PIL import Image, ImageChops, ImageStat
from sources import WORK, ROOT
from report import read, capture_id, DOC

def gallery(kind='all'):
    root=WORK/'runs'/kind
    if not root.is_dir() or root.parent.resolve()!=(WORK/'runs').resolve():
        raise ValueError('Choose an existing run type')
    reviews=read(DOC/'visual-review.json') if (DOC/'visual-review.json').exists() else {}
    order={r[0]:i for i,r in enumerate(read(ROOT/'scripts/building-evidence/frames.json'))}
    index=["""<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>臺灣街廓與屋面比較</title>
<style>
body{margin:4vw auto;max-width:1490px;padding:0 3vw;background:#f6f4ec;color:#1d332d;font:17px/1.6 system-ui}
h1{font:600 clamp(27px,4vw,54px) serif;letter-spacing:.06em;margin:.2em 0}
small,footer{font-size:14px;color:#51605c}h2{margin:0;letter-spacing:.05em}
h3{font-size:16px;font-weight:500;margin:1.7em 0 .4em}
h3 span{margin-left:1em;color:#54615f}p{max-width:64em}a{color:#24554e}article{margin:3em 0;border-top:1px solid #9aa9a0;padding-top:1.7em}
nav{display:flex;gap:.5em 1.2em;flex-wrap:wrap}section{display:grid;grid-template-columns:1fr 1fr;gap:6px}
img{display:block;width:100%;height:auto}div{font-size:14px;background:#22443d;color:white;padding:.25em .7em}
section a{text-decoration:none}section a:last-child div{background:#865232}
summary{cursor:pointer}details{margin:1em 0}
</style><header id="start"><small>TAIWAN DIORAMA　 /　BUILDING REVIEW</small>
<h1>臺灣街廓與屋面</h1><p>左為原版，右為候選。選圖看原尺寸。固定時間、鏡頭、材質與種子，影像取自實際 WebGL 畫布。程序推估僅供非商業驗收。</p></header>"""]
    links=[]
    for cp in sorted(root.glob('*/checkpoint.json'),key=lambda p:(order.get(p.parent.name,999),p.parent.name)):
        c=read(cp)
        if not c['visual'] or c.get('incomplete'): continue
        p=cp.parent
        site=c['site']
        key=p.name if kind=='all' else kind+'/'+p.name
        review=reviews.get(key,{})
        if review and (review.get('capture')!=capture_id(p) or review.get('site')!=site or
                       review.get('data')!=c['data'] or review.get('generator')!=c['generator']):
            review={}
        title=html.escape(review.get('label',site['title']))
        links.append(f'<a href="#{p.name}">{title}</a>')
        altered=read(p/'after-changes.json')
        inferred=sum(t['basis']=='procedural' for t in altered)
        cached=(p/'sheet.jpg').exists() and (p/'pixels.json').exists() and (p/'sheet.jpg').stat().st_mtime>cp.stat().st_mtime
        index.append(f'<article id="{p.name}"><h2>{title}</h2><small>{site["lon"]}, {site["lat"]}　／　{site["size_m"]} m　／　幾何校正 {len(altered)-inferred}　／　程序推估 {inferred}</small>')
        index.append('<p>'+html.escape(review.get('notes','待目視檢查'))+'</p>')
        diff={}
        sheet=Image.new('RGB',(970,1074),'#eeeae2')
        for j,(key,title) in enumerate(zip(c['views'],['中距俯視','斜視 45°','遠景'])):
            pair=[]
            index.append(f'<h3>{title}<span>{html.escape(review.get(key,""))}</span></h3><section>')
            for i,mode in enumerate(['before','after']):
                path=p/f'{key}-{mode}.png'
                relative=path.relative_to(root)
                label=("原版　Before","候選　After")[i]
                index.append(f'<a href="{relative}"><div>{label}</div><img width="768" height="552" loading="lazy" src="{relative}" alt="{mode}"></a>')
                if cached: continue
                im=Image.open(path).convert('RGB')
                pair.append(im)
                im=im.copy()
                im.thumbnail((480,352),Image.Resampling.LANCZOS)
                sheet.paste(im,(485*i,358*j))
            index.append('</section>')
            if cached: continue
            delta=ImageChops.difference(*pair).convert('L')
            diff[key]=dict(mean=round(ImageStat.Stat(delta).mean[0],2),
                           above12=round(100*sum(delta.histogram()[13:])/(delta.width*delta.height),2))
        index.append('<p><a href="#start">回到地點索引</a></p></article>')
        if cached: continue
        sheet.save(p/'sheet.jpg',quality=92)
        (p/'pixels.json').write_text(json.dumps(diff))
    index.insert(1,'<nav>'+''.join(links)+'</nav>')
    index.append('<footer><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · Overture Maps · Shi et al. 2023 · GlobalBuildingAtlas (TUM, CC BY-NC 4.0) · 臺中市政府、內政部及各縣市政府 · ESA WorldCover 2021 · 其他資料及授權見 repo README 和 data/SOURCE.md。</footer></html>')
    (root/'index.html').write_text('\n'.join(index))

if __name__=='__main__': gallery(*sys.argv[1:])
