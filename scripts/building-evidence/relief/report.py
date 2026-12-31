"""Review local contact sheets, then bind human notes to verified WebGL captures."""
import argparse
from html import escape
import hashlib
import json
from pathlib import Path
import statistics as stats
import zipfile

from PIL import Image, ImageDraw

from compare import HILLS, SPECIAL, OUT, read, sites, tag, valid, version, write

DOC = Path('docs/building-evidence')
LABELS = dict(top='俯視',angle='斜視',far='遠景',detail='近照')
NOTES = OUT/'notes.json'
HOLDOUT = ['f296','f035','f090']


def inspect(cp):
    expected = set(LABELS) | {f"wall-{w['bid']}" for w in cp['walls']}
    if expected != set(cp['shots']) or set(cp['images']) != {
            f'{key}-{v}.png' for key in expected for v in ('before','after')}:
        raise ValueError('Incomplete comparison')
    if any(w['bottom'] > w['after'][2] for w in cp['walls']):
        raise ValueError('Unsupported wall')
    for e in cp['edits']:
        if any(b>a for a,b in e['samples']) or abs(e['before']-e['ref']) - abs(e['after']-e['ref']) < .08 or len(e['samples'])!=4:
            raise ValueError('Vertex outside acceptance rule')
    if any(w['before'][2] > w['after'][2]+.001 for w in cp['hold']):
        raise ValueError('Deepened unresolved contact')
    lm=cp.get('landmark')
    if lm and (lm['afterIoU']<.99999 or cp['walls'] or cp['edits']):
        raise ValueError('Failed to isolate landmark')
    if cp['metrics'][1]['terrainTriangles']-cp['metrics'][0]['terrainTriangles']!=2*len(cp['edits']):
        raise ValueError('Triangle count mismatch')
    for name,s in cp['shots'].items():
        if len(s['images'])!=2 or not all(row['calls']>0 for row in s['images']):
            raise ValueError(name+' missing WebGL draw')
    # No generated opinion. The review must be keyed to these specific images.
    return hashlib.sha256(json.dumps([cp['tag'],cp['images'],cp['elevation']],sort_keys=True).encode()).hexdigest()


def sheets(folder,cp):
    names=list(cp['shots'])
    for i in range(0,len(names),4):
        subset=names[i:i+4]
        out=Image.new('RGB',(800,320*len(subset)),'#19323a')
        draw=ImageDraw.Draw(out)
        for j,label in enumerate(subset):
            y=j*320
            draw.text((6,y+3),folder.name+' / '+label+'   BEFORE',fill='white')
            draw.text((408,y+3),'AFTER',fill='white')
            for k,v in enumerate(['before','after']):
                with Image.open(folder/f'{label}-{v}.png') as im:
                    out.paste(im,(400*k,y+20))
        out.save(folder/f'compare-{i//4}.jpg',quality=94)


def errors(edits):
    def summary(rows):
        return dict(count=len(rows),before=stats.mean(a for a,b in rows),
                    after=stats.mean(b for a,b in rows),worse=sum(b>a for a,b in rows)) if rows else None
    return dict(midpoints=summary([(abs(e['before']-e['ref']),abs(e['after']-e['ref'])) for e in edits]),
                centroids=summary([pair for e in edits for pair in e['samples']]),
                independent=summary([pair for e in edits for pair in e['checks']]))


def row(cp,review):
    return dict(site=cp['site'],date=cp['date'],elevation=cp['elevation'],tag=cp['tag'],review=review,
                terrain=errors(cp['edits']),inspected=cp['inspected'],hold=cp['hold'],walls=cp['walls'],
                landmark=cp.get('landmark'),metrics=cp['metrics'],
                captures={k:dict(camera=v['camera'],changed=v['changed']) for k,v in cp['shots'].items()})


def results(cps):
    edits=[e for d in cps for e in d['edits']]
    walls=[w for d in cps for w in d['walls']]
    shots=[s for d in cps for s in d['shots'].values()]
    warm=[s for d in cps for k,s in d['shots'].items() if k in ('angle','far')]
    return dict(**errors(edits),frames=len(cps),images=2*len(shots),
        landmarks=sum(bool(d.get('landmark')) for d in cps),inspected=sum(d['inspected'] for d in cps),
        hold=sum(len(d['hold']) for d in cps),walls=len(walls),ids=len({w['id'] for w in walls}),
        largestGap=max((w['base']-w['before'][2] for w in walls),default=0),
        loadMs=stats.median(d['loadMs'] for d in cps),planningMs=stats.median(d['planningMs'] for d in cps),
        assemblyMs=stats.median(d['assemblyMs'] for d in cps),
        totals=[dict(calls=sum(s['images'][i]['calls'] for s in shots),
            triangles=sum(s['images'][i]['triangles'] for s in shots),
            bytes=sum(d['metrics'][i]['bytes'] for d in cps),
            angleFarMs=stats.median(s['images'][i]['ms'] for s in warm)) for i in (0,1)])


def archive(cps,notes):
    html=['''<!doctype html><html lang="zh-Hant"><meta charset="UTF-8">
<title>臺灣地形與建築校正</title><style>
body{background:#132628;color:#f6f1da;max-width:840px;margin:auto;padding:1rem;font:16px/1.5 sans-serif}
a{color:#b6e4d4} img{width:49.5%;height:auto} h3{font-size:1rem} section{margin-top:4rem}
</style><h1>臺灣地形與建築校正</h1>完整場景實拍 · 左為原版，右為隔離校正<br>
© OpenStreetMap contributors (ODbL) · Overture Maps · Shi et al. 2023 · GlobalBuildingAtlas (CC BY-NC 4.0) ·
內政部 20 m DTM / GEBCO · 臺中市政府 · 臺北市政府 · ESA WorldCover / Copernicus 2021<br>
內部非商業比對，資料與授權詳見隨附 SOURCES.md。<p id="list">''']
    for d in cps:
        html.append(f'<a href="#{d["site"]["name"]}">{escape(d["site"]["title"])}</a>　')
    with zipfile.ZipFile(OUT/'comparison.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
        for d in cps:
            k=d['site']['name']
            html.append(f'<section id="{k}"><a href="#list">回目錄</a><h2>{escape(d["site"]["title"])}</h2>')
            html.append(escape(notes[k]['note']))
            for n in d['shots']:
                html.append(f'<h3>{LABELS.get(n,n)}　原版 ／ 校正</h3>')
                for mode in ('before','after'):
                    name=f'{k}/{n}-{mode}.png'
                    z.write(OUT/name,name)
                    html.append(f'<a href="{name}"><img loading="lazy" alt="{mode}" src="{name}"></a>')
            html.append('</section>')
            z.write(OUT/k/'checkpoint.json',k+'/checkpoint.json')
        (OUT/'index.html').write_text(''.join(html)+'</html>')
        z.write(OUT/'index.html','index.html')
        for name in ['SOURCES.md','relief-progress.jsonl','relief-results.json']:
            z.write(DOC/name,name)
    with zipfile.ZipFile(OUT/'comparison.zip') as z:
        if z.testzip():
            raise ValueError('Corrupt archive')


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--frames',default=','.join(HILLS+HOLDOUT+SPECIAL))
    p.add_argument('--note')
    p.add_argument('--publish-report',action='store_true',help='write local review files, never upload')
    a=p.parse_args()
    keys=a.frames.split(',')
    if a.note and (len(keys)!=1 or not a.note.strip()):
        p.error('Use one frame per note')
    if a.publish_report and keys!=HILLS+HOLDOUT+SPECIAL:
        p.error('Full review set required')
    current=version()
    notes=read(NOTES) if NOTES.exists() else {}
    rows,cps=[],[]
    for site in sites(keys):
        key=site['name']
        folder=OUT/key
        if not valid(folder,tag(site,current)):
            raise ValueError('Rerun '+key)
        cp=read(folder/'checkpoint.json')
        proof=inspect(cp)
        if a.note:
            notes[key]=dict(proof=proof,note=a.note)
            write(NOTES,notes)
        if a.publish_report and notes.get(key,{}).get('proof')!=proof:
            raise ValueError('Missing or outdated review '+key)
        if not a.publish_report:
            sheets(folder,cp)
        rows.append(row(cp,notes.get(key)))
        cps.append(cp)
    report=dict(**current,**results(cps))
    print(json.dumps(report,ensure_ascii=False,indent=2))
    if a.publish_report:
        write(DOC/'relief-results.json',report)
        (DOC/'relief-progress.jsonl').write_text(''.join(json.dumps(r,ensure_ascii=False)+'\n' for r in rows))
        archive(cps,notes)


if __name__=='__main__':
    main()
