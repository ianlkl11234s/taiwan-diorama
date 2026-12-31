"""Verify the whole cohort before exporting any overlay or review archive."""
from collections import Counter
import json
from statistics import median
from zipfile import ZipFile, ZIP_DEFLATED

from render import ROOT, HERE, inputs, read
from bevel_review import summarize, DEST as BEVEL
import orbit_review as orbit
from wide import WIDE, LEDGER, widen
from inspect_scene import NOTES, verify, reverse, NEAR, ANGLE, FAR

LABELS={'angle':'45° 街廓','far':'34° 全景','reverse':'45° 反向',
        'trialTop':'暫緩試切 · 俯視','trialAngle':'暫緩試切 · 斜視','section':'遮蔽診斷 · 隱去鄰棟外殼'}


def package():
    jobs=inputs()
    notes=read(NOTES)
    if notes.keys()!=jobs.keys():
        raise ValueError('Incomplete observations')
    wide=read(LEDGER) if LEDGER.is_file() else {}
    if {p.parent.name for p in WIDE.glob('f*/checkpoint.json')}!=wide.keys() or wide.keys()-jobs.keys():
        raise ValueError('Unreviewed wide captures')
    bevel,beveled=summarize()
    orbits=read(orbit.LEDGER) if orbit.LEDGER.is_file() else {}
    if {p.parent.name for p in orbit.DEST.glob('f*-*/checkpoint.json')}!=orbits.keys():
        raise ValueError('Unreviewed orbit')
    for name,review in orbits.items():
        stamp=orbit.inspect(name,jobs[name.split('-')[0]])
        if stamp!={k:v for k,v in review.items() if k!='comment'} or not review['comment']:
            raise ValueError('Revisit orbit '+name)
    repaired=[]
    gallery=[]
    counts=Counter()
    progress=[]
    conflicts={}
    secondary=[]
    pairs=[]
    approved=[]
    paths=[NOTES]
    hosts=set()
    observations=Counter()
    for k,(site,args,tag) in sorted(jobs.items()):
        folder=ROOT/k
        path=folder/'checkpoint.json'
        cp=read(path)
        note=notes[k]
        if verify(cp,folder,jobs[k])!=note['stamp']:
            raise ValueError('Revisit '+k)
        if '疑' in note['block'] or '疑' in note['roofs'].values():
            raise ValueError('Address concerns '+k)
        labels=dict(LABELS)
        shots=cp['shots']
        row=[]
        for a in cp['active']:
            i=str(a['original'])
            if a['id'] in hosts:
                raise ValueError('Repeated host')
            hosts.add(a['id'])
            observations[note['roofs'][i]]+=1
            labels[i]=i+' · '+NEAR[note['roofs'][i]]
            labels[i+'-detail']=i+' · 補拍特寫'
            row.append([a['original'],a['id'],a['index'],note['roofs'][i],shots[i]['changed']])
            counts.update(attachments=1,tanks=a['tanks'],remapped=int(a['original']!=a['index']),
                          detail=int(i+'-detail' in shots),roofZero=int(not shots[i]['changed']))
        if row:
            approved.append(cp)
            for v in ['angle','far']:
                counts[v+'Zero']+=not shots[v]['changed']
            counts.update(frames=1,reverse=int('reverse' in shots),tips=len(args['row']['targets']))
        if c:=cp.get('conflict'):
            key=k+'-'+str(c['original'])
            decision=note['probe']
            if not decision or decision['status'] not in ('hold','isolated') or not decision['text']:
                raise ValueError('Missing decision '+key)
            if decision['status']=='isolated':
                if c['reason']!='candidate' or c['remaining']>1e-7 or shots['section']['changed']==0:
                    raise ValueError('Unsafe conflict '+key)
                secondary.append(dict(frame=k,version=args['current'],tag=tag,edit=args['probe']['edit'],
                                      neighbour=args['probe']['other'],proof=c))
            conflicts[key]=dict(site=site['title'],**decision,**{n:v for n,v in c.items()
                 if n not in ['rings','x','y','leak','az','radius']},
                 pixels={s:shots[s]['changed'] for s in ['trialTop','trialAngle','section']})
            counts[decision['status']]+=1
        for label,v in shots.items():
            if label not in ['trialTop','trialAngle','section']:
                pairs.append(v['images'])
        paths.extend([path]+[folder/n for n in cp['images']])
        counts.update(images=len(cp['images']),pitchSkips=len(cp['pitchSkips']))
        block=note['block']
        text='' if not row else ANGLE[block[0]]+' · '+FAR[block[1]]
        details=[dict(label=labels[l],file=l,changed=v['changed']) for l,v in shots.items()]
        extra_folder=ROOT/'reverse'/k
        extra=reverse(extra_folder,tag)
        if extra!=note.get('extra'):
            raise ValueError('Revisit reverse '+k)
        if extra:
            supplement=read(extra_folder/'checkpoint.json')
            paths.append(extra_folder/'checkpoint.json')
            paths.extend(extra_folder/n for n in supplement['images'])
            details.append(dict(label='另拍 · 反向 45°',file='reverse',
                changed=supplement['pair']['changed'],opposite=True))
            counts.update(reverseImages=2)
        if k in wide:
            wide_folder=WIDE/k
            wide_cp=read(wide_folder/'checkpoint.json')
            if verify(wide_cp,wide_folder,widen(jobs[k]))!=wide[k]['stamp']:
                raise ValueError('Revisit wide '+k)
            paths.append(wide_folder/'checkpoint.json')
            paths.extend(wide_folder/n for n in wide_cp['images'])
            text+=' · '+wide[k]['comment']
            counts.update(wideImages=len(wide_cp['images']))
            details.extend(dict(label='重拍 · '+labels[l],file=l,changed=v['changed'],wide=True)
                           for l,v in wide_cp['shots'].items())
        if k in bevel:
            bevel_folder=BEVEL/k
            test=read(bevel_folder/'checkpoint.json')
            paths.append(bevel_folder/'checkpoint.json')
            paths.extend(bevel_folder/n for n in test['images'])
            text+=' · 收邊複驗 '+bevel[k]['comment']
            counts.update(bevelImages=len(test['images']))
            for l,v in test['shots'].items():
                label=LABELS.get(l,l.replace('-detail',' 特寫'))
                details.append(dict(label='收邊複驗 · '+label,file=l,changed=v['changed'],bevel=True))
        side={name:v for name,v in orbits.items() if name.startswith(k+'-')}
        for name,review in side.items():
            folder=orbit.DEST/name
            capture=read(folder/'checkpoint.json')
            paths.append(folder/'checkpoint.json')
            paths.extend(folder/n for n in capture['images'])
            text+=' · '+review['comment']
            cover=review['cover']
            if 'rings' in cover:
                if cover.get('repaired',1)>1e-7 or not review['pixels']['seam']:
                    raise ValueError('Unresolved repair '+name)
                repaired.append(dict(key=name,tag=tag,blocking=cover['id'],rings=cover.pop('rings')))
                counts.update(extraRepairs=1)
            counts.update(orbitImages=len(capture['images']))
            for l,v in capture['shots'].items():
                details.append(dict(label=name+(' · 殘邊再驗 · ' if 'repaired' in cover else ' · ')+orbit.LABELS[l],file=l,changed=v['changed'],orbit=name))
        gallery.append(dict(key=k,site=site['title'],hosts=[a[1] for a in row]+([c['id']] if c else []),
            text=text+' '+note['comment'],probe=note['probe'],views=details))
        progress.append(dict(frame=k,title=site['title'],date=cp['date'],tag=tag,proof=note['stamp'],
            block=block,roofs=row,comment=note['comment'],probe=note['probe'] and note['probe']['status'],
            extra=extra,side=side,wide=wide.get(k),images=len(cp['images']),skips=len(cp['pitchSkips']),
            context={v:shots[v]['changed'] for v in ('angle','far','reverse') if v in shots}))
    def metrics(name,op=sum,rows=pairs):
        return [round(op(pair[i][name] for pair in rows),2) for i in (0,1)]
    counts.update(bevelAccepted=len(beveled),bevelTested=sum(len(v['proposed']) for v in bevel.values()))
    context=[c['shots'][k]['images'] for c in approved for k in ('angle','far')]
    summary=dict(contextPairMedianMs=metrics('ms',median,context),
        totalImages=sum(counts[k] for k in ['images','wideImages','bevelImages','reverseImages','orbitImages']),
        version=next(iter(jobs.values()))[1]['current'],framesCaptured=len(jobs),counts=dict(counts),
        observations=dict(observations),pairs=len(pairs),gpu=sorted({c['gpu'] for c in approved}),
        **{k:metrics(k,rows=[c['metrics'] for c in approved]) for k in ['vertices','bytes']},
        **{k:metrics(k) for k in ['calls','triangles']},
        **{k+'Median':metrics(k,median) for k in ['ms','heap','geometries']},
        **{k+'Median':round(median(c[k] for c in approved),2) for k in ['packMs','loadMs','assemblyMs']})
    print(json.dumps(summary,ensure_ascii=False,indent=2))
    for name,value in [('scene-results',summary),('scene-conflicts',conflicts),('scene-bevel',bevel)]:
        (ROOT/(name+'.json')).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
    for name,rows in [('scene-progress',progress),('secondary',secondary),('beveled',beveled),('repaired',repaired)]:
        tmp=ROOT/(name+'.tmp')
        tmp.write_text(''.join(json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n' for r in rows))
        tmp.replace(ROOT/(name+'.jsonl'))
    data=json.dumps(gallery,ensure_ascii=False).replace('<','\\u003c')
    (ROOT/'index.html').write_text((HERE/'gallery.html').read_text().replace('/*DATA*/[]',data))
    if orbits:
        paths.append(orbit.LEDGER)
    if wide:
        paths.append(LEDGER)
    paths.append(ROOT/'scene-bevel.json')
    tmp=ROOT.with_suffix('.tmp')
    with ZipFile(tmp,'w',ZIP_DEFLATED) as z:
        for path in paths+[ROOT/'index.html',ROOT/'scene-results.json',ROOT/'scene-progress.jsonl',ROOT/'scene-conflicts.json']:
            z.write(path,path.relative_to(ROOT))
    tmp.replace(ROOT.with_suffix('.zip'))


if __name__=='__main__':
    package()
