"""Check human reviews against fresh captures before packaging local artifacts."""
import argparse
import html
import json
from PIL import Image, ImageDraw
from statistics import median
from zipfile import ZipFile, ZIP_DEFLATED

from extract import OUT, HERE, WORK, digest, write
from report import capture_id, DOC

SCRIPTS=HERE/'support'
VIEWS=('top','angle','far')
MODES=('before','after')


def read(path):
    return json.loads(path.read_text())


def sheet(folder):
    # Preserve the WebGL canvas aspect ratio independently of the page viewport.
    with Image.open(folder/'top-before.png') as source:
        width=548
        height=round(width*source.height/source.width)
    out=Image.new('RGB',(2*width+6,3*(height+25)),'#f4f1e9')
    draw=ImageDraw.Draw(out)
    for j,v in enumerate(VIEWS):
        for k,m in enumerate(MODES):
            x,y=k*(width+6),j*(height+25)
            draw.text((x+5,y+5),f'{folder.name}    {v.upper()}    {m.upper()}',fill='#20362f')
            with Image.open(folder/(v+'-'+m+'.png')) as im:
                out.paste(im.convert('RGB').resize((width,height),Image.Resampling.LANCZOS),(x,y+25))
    out.save(folder/'sheet.jpg',quality=96)


def collect():
    summary=read(OUT/'summary.json')
    verified=read(OUT/'verified.json')
    if (any(summary[key]!=verified[key] for key in ('data','generator','quality','support'))
        or summary['reasons']['fit']!=verified['extra']
        or summary['reviewed']!=verified['extra']+verified['remainingRoofs']
        or verified['remainingEdits'] or digest(SCRIPTS/'fit.js')[:16]!=summary['support']):
        raise ValueError('Rerun extraction, summary and verification')
    cases={}
    for cp in sorted((OUT/'visual').glob('*/checkpoint.json')):
        folder=cp.parent
        row=read(cp)
        perf=read(folder/'perf.json')
        hashes={v+'-'+m+'.png':digest(folder/(v+'-'+m+'.png')) for v in VIEWS for m in MODES}
        edits=read(OUT/'edits'/(row['site']['name']+'.json'))['edits']
        if (row['images']!=hashes or row['edit'] not in edits or
            any(row[key]!=summary[key] for key in ('data','generator','quality','support')) or
            any(row[key]!=digest(SCRIPTS/path) for key,path in
                [('viewer','viewer.mjs'),('link','link.js'),('capture','visual.py')]) or
            any(perf['before'][v]['camera']!=perf['after'][v]['camera'] for v in VIEWS) or
            any(perf['before'][k]!=perf['after'][k] for k in ['localIndex','objects','gpu'])):
            raise ValueError(f'Invalid capture {folder}')
        sheet(folder)
        cases[folder.name]=dict(name=row['site']['title'],id=row['edit']['id'],
            viewerIndex=perf['after']['localIndex'],capture=capture_id(folder),
            pixels={v:perf['after'][v]['changedPixels'] for v in VIEWS})
    return cases


def aggregate(cases):
    stats=[read(OUT/'visual'/key/'perf.json') for key in cases]
    result={}
    for m in MODES:
        rows=[s[m] for s in stats]
        views=[row[v] for row in rows for v in VIEWS]
        result[m]=dict(loadMs=round(median(r['loadMs'] for r in rows),1),
            vertices=sum(r['vertices'] for r in rows),bytes=sum(r['bytes'] for r in rows),
            draws=sum(v['calls'] for v in views),triangles=sum(v['triangles'] for v in views),
            gpuMB=median(v['gpuMB']['total'] for v in views),
            heapMB=round(median(v['heap'] for v in views)/1e6,1),
            frameMs=round(median(v['frames'][0] for v in views),1))
    return result


def package(cases):
    reviews=read(DOC/'support-review.json')
    if not cases or set(reviews)!=set(cases):
        raise ValueError('Missing review or footage')
    page=['''<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>屋頂加蓋與設備支撐</title>
    <style>body{margin:4%;color:#173931;background:#f8f6ee;font:17px/1.7 system-ui}
    section{display:grid;grid-template-columns:1fr 1fr;gap:6px}img{width:100%}h2{margin-top:3em}
    a{color:inherit}small{display:block}</style><h1>屋頂加蓋與設備支撐</h1>
    左側為第一輪候選，右側只裁切指定加蓋。點圖開原尺寸。限模型驗收，未核實現況。''']
    for key,case in cases.items():
        r=reviews[key]
        if case['capture']!=r['capture'] or not all(r.get(v) for v in VIEWS):
            raise ValueError(f'Review needed: {key}')
        page.append(f"<h2>{html.escape(case['name'])} · {key}</h2><small>母棟 {case['id']}</small>")
        for view in VIEWS:
            page.append('<p>'+html.escape(r[view])+'</p><section>')
            for mode in MODES:
                src=f'visual/{key}/{view}-{mode}.png'
                page.append(f'<a href="{src}"><img src="{src}" alt="{key} {view} {mode}"></a>')
            page.append('</section>')
    page.append('<footer>見 SOURCE.md、SOURCES.md 及 SUPPORT.md 所列來源與授權條件。</footer></html>')
    (OUT/'index.html').write_text('\n'.join(page))
    with ZipFile(WORK/'support.zip','w',ZIP_DEFLATED,compresslevel=3) as z:
        for name in ('index.html','summary.json','verified.json','progress.jsonl','decisions.jsonl',
                     'overlays.jsonl','measurements.json','index.json','campus.json','campus.jsonl'):
            z.write(OUT/name,name)
        for key in cases:
            for p in (OUT/'visual'/key).iterdir():
                if p.name in ('perf.json','checkpoint.json','sheet.jpg') or p.suffix=='.png':
                    z.write(p,p.relative_to(OUT))
        for name in ('support-review.json','SOURCES.md','SUPPORT.md','tiles.json'):
            z.write(DOC/name,name)
        z.write('data/SOURCE.md','SOURCE.md')
    with ZipFile(WORK/'support.zip') as z:
        if z.testzip() or len([n for n in z.namelist() if n.endswith('.png')])!=6*len(cases):
            raise ValueError('Incomplete ZIP')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package',action='store_true')
    options=parser.parse_args()
    cases=collect()
    if not cases:
        raise ValueError('Run visual.py first')
    result=dict(cases=cases,performance=aggregate(cases))
    write(OUT/'measurements.json',result)
    print(json.dumps(result,ensure_ascii=False,indent=2))
    if options.package:
        package(cases)
