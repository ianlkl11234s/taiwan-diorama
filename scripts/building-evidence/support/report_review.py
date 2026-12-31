"""Check human reviews against fresh captures before packaging local artifacts."""
import argparse
import html
import json
from PIL import Image, ImageDraw
from statistics import median
from collections import Counter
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
    archive=DOC/'support-review.json'
    historical=read(archive) if archive.exists() else {}
    for cp in sorted((OUT/'visual').glob('*/checkpoint.json')):
        folder=cp.parent
        row=read(cp)
        perf=read(folder/'perf.json')
        hashes={v+'-'+m+'.png':digest(folder/(v+'-'+m+'.png')) for v in VIEWS for m in MODES}
        edits=read(OUT/'edits'/(row['site']['name']+'.json'))['edits']
        # Previously inspected images may be packaged as historical evidence.
        # Only an exact checkpoint AND all six original PNGs qualify.
        archived=historical.get(folder.name,{}).get('checkpoint')==digest(cp)
        files={'viewer':'viewer.mjs','link':'link.js','capture':'visual.py','guard':'guard.js'}
        if (row['images']!=hashes or row['edit'] not in edits or
            any(row[key]!=summary[key] for key in ('data','generator','quality','support')) or
            (not archived and any(row.get(key)!=digest(SCRIPTS/path) for key,path in files.items())) or
            any(perf['before'][v]['camera']!=perf['after'][v]['camera'] for v in VIEWS) or
            any(perf['before'][k]!=perf['after'][k] for k in ['localIndex','objects','gpu'])):
            raise ValueError(f'Invalid capture {folder}')
        sheet(folder)
        cases[folder.name]=dict(name=row['site']['title'],id=row['edit']['id'],
            viewerIndex=perf['after']['localIndex'],capture=capture_id(folder),
            checkpoint=digest(cp),viewer=row['viewer'][:16],pitchSkips=perf['after'].get('pitchSkips',[]),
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


def screening():
    """Join both preflights by frame, original index and host. Never modify the raw bundles."""
    def load_rows(name):
        return [json.loads(line) for line in (OUT/name).read_text().splitlines()]

    def key(frame,edit):
        return frame,edit['index'],edit['id']

    campus={key(r['frame'],r):r['status'] for r in load_rows('campus.jsonl')}
    streets={key(r['frame'],r):r['reason'] for r in load_rows('streets.jsonl')}
    bundles=load_rows('overlays.jsonl')
    expected={key(b['frame'],e) for b in bundles for e in b['edits']}
    if (not expected or expected!=set(campus) or expected!=set(streets) or
        len(expected)!=read(OUT/'verified.json')['extra'] or
        Counter(streets.values())!=read(OUT/'streets.json')['counts'] or
        Counter(campus.values())!=read(OUT/'campus.json')['counts']):
        raise ValueError('Incomplete preflight or changed candidates')
    selected=[]
    ledger=[]
    for b in bundles:
        edits=[e for e in b['edits'] if campus[key(b['frame'],e)] in ('unchanged','host-tint-only')
               and streets[key(b['frame'],e)]=='unchanged']
        if edits:
            selected.append(dict(b,edits=edits))
        ledger.append(dict(frame=b['frame'],screened=len(edits),
                           campus=Counter(campus[key(b['frame'],e)] for e in b['edits']),
                           streets=Counter(streets[key(b['frame'],e)] for e in b['edits'])))
    (OUT/'screened-progress.jsonl').write_text(''.join(json.dumps(r,separators=(',',':'))+'\n' for r in ledger))
    (OUT/'screened.jsonl').write_text(''.join(json.dumps(b,separators=(',',':'))+'\n' for b in selected))
    return dict(frames=len(selected),edits=sum(len(b['edits']) for b in selected))


def results(cases):
    screened=screening()
    print('Screened candidates',screened)
    profile=read(OUT/'profile.json')
    runs=profile['runs']
    key=f"{profile['frame']}-{profile['index']}"
    verified=read(OUT/'verified.json')
    if (key not in cases or [r['mode'] for r in runs]!=['after','before','before','after']
        or any(profile[k]!=verified[k] for k in ['data','generator','quality','support'])
        or any(r['camera']!=runs[0]['camera'] or len(r['framesMs'])!=5 for r in runs)):
        raise ValueError('Run profile.py with a reviewed target first')
    isolated={'case':key}
    for mode in MODES:
        group=[r for r in runs if r['mode']==mode]
        isolated[mode]=dict(heapMiB=round(median(r['heapMiB'] for r in group),2),
            medianMs=round(median(t for r in group for t in r['framesMs']),1),
            calls=[r['calls'] for r in group])
    return dict(qa=read(OUT/'summary.json'),replay=verified,campus=read(OUT/'campus.json'),
                streets=read(OUT/'streets.json'),screened=screened,
                visual=read(OUT/'measurements.json'),isolated=isolated)


def package(cases):
    reviews=read(DOC/'support-review.json')
    if (read(OUT/'results.json')!=read(DOC/'support-results.json') or
        digest(OUT/'screened-progress.jsonl')!=digest(DOC/'screened-progress.jsonl')):
        raise ValueError('Review and update support-results.json first')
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
        if case['capture']!=r['capture'] or case['checkpoint']!=r['checkpoint'] or not all(r.get(v) for v in VIEWS):
            raise ValueError(f'Review needed: {key}')
        page.append(f"<h2>{html.escape(case['name'])} · {key}</h2><small>母棟 {case['id']}</small>")
        for view in VIEWS:
            page.append('<p>'+html.escape(view.upper()+'　'+r[view])+'</p><section>')
            for mode in MODES:
                src=f'visual/{key}/{view}-{mode}.png'
                page.append(f'<a href="{src}"><img src="{src}" alt="{key} {view} {mode}"></a>')
            page.append('</section>')
        page.append('<small>'+html.escape(r.get('notes',''))+'</small>')
    page.append('<footer>見 SOURCE.md、SOURCES.md 及 SUPPORT.md 所列來源與授權條件。</footer></html>')
    (OUT/'index.html').write_text('\n'.join(page))
    with ZipFile(WORK/'support.zip','w',ZIP_DEFLATED,compresslevel=3) as z:
        for name in ('index.html','summary.json','verified.json','progress.jsonl','decisions.jsonl',
                     'overlays.jsonl','measurements.json','index.json','campus.json','campus.jsonl',
                     'streets.json','streets.jsonl','screened.jsonl','screened-progress.jsonl','profile.json'):
            z.write(OUT/name,name)
        for key in cases:
            for p in (OUT/'visual'/key).iterdir():
                if p.name in ('perf.json','checkpoint.json','sheet.jpg') or p.suffix=='.png':
                    z.write(p,p.relative_to(OUT))
        for name in ('support-review.json','support-results.json','SOURCES.md','SUPPORT.md','tiles.json'):
            z.write(DOC/name,name)
        z.write('data/SOURCE.md','SOURCE.md')
    with ZipFile(WORK/'support.zip') as z:
        if z.testzip() or len([n for n in z.namelist() if n.endswith('.png')])!=6*len(cases):
            raise ValueError('Incomplete ZIP')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--results',action='store_true')
    parser.add_argument('--package',action='store_true')
    options=parser.parse_args()
    cases=collect()
    if not cases:
        raise ValueError('Run visual.py first')
    result=dict(cases=cases,performance=aggregate(cases))
    write(OUT/'measurements.json',result)
    print(json.dumps(result,ensure_ascii=False,indent=2))
    if options.results or options.package:
        write(OUT/'results.json',results(cases))
    if options.package:
        package(cases)
