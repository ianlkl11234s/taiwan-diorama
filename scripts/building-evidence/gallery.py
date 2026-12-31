"""Contact sheets, pixel differences, and 1:1 links to actual WebGL canvas captures."""
import html, json, sys
from pathlib import Path
from PIL import Image, ImageChops, ImageStat
from sources import WORK

def gallery(kind='all'):
    root=WORK/'runs'/kind
    index=['<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>街廓與屋面比較</title>',
           '<style>body{margin:3%;background:#f3f1eb;color:#283733;font:17px system-ui}section{display:grid;grid-template-columns:1fr 1fr;gap:6px}img{width:100%}h3{font-weight:500}</style>',
           '<h1>臺灣街廓與屋面</h1><p>左為原版，右為候選。選圖可查看原尺寸。畫面只供非商業驗收。</p>']
    for cp in sorted(root.glob('*/checkpoint.json')):
        c=json.loads(cp.read_text())
        if not c['visual']: continue
        p=cp.parent
        site=c['site']
        cached=(p/'sheet.jpg').exists() and (p/'pixels.json').exists() and (p/'sheet.jpg').stat().st_mtime>cp.stat().st_mtime
        index.append(f'<h2>{html.escape(site["title"])} · {site["lon"]}, {site["lat"]} · {site["size_m"]} m</h2>')
        diff={}
        sheet=Image.new('RGB',(970,1074),'#eeeae2')
        for j,(key,title) in enumerate(zip(c['views'],['中距俯視','斜視 45°','遠景'])):
            pair=[]
            index.append(f'<h3>{title}</h3><section>')
            for i,mode in enumerate(['before','after']):
                path=p/f'{key}-{mode}.png'
                relative=path.relative_to(root)
                index.append(f'<a href="{relative}"><img loading="lazy" src="{relative}" alt="{mode}"></a>')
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
        if cached: continue
        sheet.save(p/'sheet.jpg',quality=92)
        (p/'pixels.json').write_text(json.dumps(diff))
    index.append('<p>© OpenStreetMap contributors · Overture Maps · Shi et al. 2023 · GlobalBuildingAtlas (TUM, CC BY-NC 4.0) · 臺中市政府、內政部及各縣市政府 · ESA WorldCover 2021 · 其他資料及授權見 repo README 和 data/SOURCE.md。</p></html>')
    (root/'index.html').write_text('\n'.join(index))

if __name__=='__main__': gallery(*sys.argv[1:])
