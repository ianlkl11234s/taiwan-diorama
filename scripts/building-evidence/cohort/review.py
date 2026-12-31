"""Bind explicit per-roof observations to photographed checkpoints, then verify."""
import argparse
from collections import Counter
import datetime
import hashlib
import json
from statistics import median
from zipfile import ZipFile, ZIP_DEFLATED

from capture import ROOT, DOC, inputs, digest, valid, write
import contact
from recheck import jobs as finish_jobs
from retry import actual

# Each position describes a different question. Never infer observations from
# change counts. A fresh render can't inherit an old observation by index alone.
TOP={'角':'角部收回','凹':'內凹露出','邊':'直邊縮短','缺':'缺口或切角可辨',
     '尖':'尖端收回','細':'差異細微','遮':'遮蔽或無法判讀'}
ANGLE={'見':'可見局部變化','微':'輪廓差異細微','遮':'前景遮蔽','同':'未辨出變化'}
FAR={'密':'密集街廓穩定','疏':'分散量體穩定','界':'框邊留白','同':'未辨出街廓變化','遮':'遮蔽'}
VIEWS=('top','angle','far')
LEDGER=ROOT/'observations.json'


def read(path):
    return json.loads(path.read_text())


def evidence(cp,idx):
    hashes={k:v for k,v in cp['images'].items() if k.startswith(idx+'-')}
    return hashlib.sha256(json.dumps([cp['tag'],hashes],sort_keys=True).encode()).hexdigest()


def observe(keys,notes,comments):
    entries=read(LEDGER) if LEDGER.exists() else {}
    for key,code in zip(keys,notes,strict=True):
        frame,idx=key.split('-')
        folder=ROOT/frame
        cp=read(folder/'checkpoint.json')
        if idx not in cp['shots'] or not valid(folder,cp['tag']):
            raise ValueError(key)
        top,angle,far=code
        record=dict(date=str(datetime.date.today()),capture=evidence(cp,idx),
                    top=TOP[top],angle=ANGLE[angle],far=FAR[far])
        if key in comments:
            record['note']=comments[key]
        entries[key]=record
    write(LEDGER,entries)


def verify(cp,job,folder):
    bundle,_,site,pending,tag=job
    if cp['site']!=site or cp['pending']!=pending or not valid(folder,tag):
        raise ValueError('Stale '+folder.name)
    identities={e['index']:e['id'] for e in bundle['edits']}
    all_rows=cp['active']+cp['held']
    if len(all_rows)!=len(identities) or {e['original']:e['id'] for e in all_rows}!=identities:
        raise ValueError('Identity drift '+folder.name)
    expected={str(e['original']) for e in cp['active'] if e['original'] in pending}
    if set(cp['shots'])!=expected:
        raise ValueError('Missing shot '+folder.name)
    names=set()
    for idx,views in cp['shots'].items():
        if not set(VIEWS)<=views.keys():
            raise ValueError('Missing angle '+folder.name)
        for label,v in views.items():
            if len(v['images'])!=2 or len(v['camera'])!=6:
                raise ValueError('Incomplete pair')
            names.update(f'{idx}-{label}-{mode}.png' for mode in ['before','after'])
    if names!=set(cp['images']):
        raise ValueError('Incomplete image manifest '+folder.name)


def compare(pairs,field,agg=sum):
    return [round(agg(pair[k][field] for pair in pairs),2) for k in range(2)]


def report(package=False,finish=False):
    jobs=finish_jobs() if finish else inputs()
    entries=read(LEDGER) if LEDGER.exists() else read(DOC/f'{ROOT.name}-review.json')
    cases=[]
    progress=[]
    batches=[]
    angles=[]
    times=[]
    tally=Counter()
    files=[]
    overlays=[]
    for frame,job in jobs.items():
        folder=ROOT/frame
        cp=read(folder/'checkpoint.json')
        if not finish:
            job=actual(folder,job)
        verify(cp,job,folder)
        files.extend(folder/name for name in ['checkpoint.json',*cp['images']])
        batches.append(cp['metrics'])
        times.append(cp['packMs'])
        accepted=[]
        results=[]
        for i in cp['pending']:
            idx=str(i)
            key=frame+'-'+idx
            if idx not in cp['shots']:
                held=next(e for e in cp['held'] if e['original']==i)
                results.append(dict(**held,status='held'))
                tally['held']+=1
                continue
            views=cp['shots'][idx]
            cases.append((frame,idx,views))
            active=next(e for e in cp['active'] if e['original']==i)
            record=entries[key]
            if record['capture']!=evidence(cp,idx) or any(record[k] not in table.values()
                    for k,table in zip(VIEWS,[TOP,ANGLE,FAR])):
                raise ValueError('Review required '+key)
            pixels={v:d['changed'] for v,d in views.items()}
            angles.extend(views[v]['images'] for v in VIEWS)
            status='reviewed'
            if record['top']==TOP['遮'] or not pixels['top']:
                status='unresolved'
            else:
                accepted.append(i)
            tally[status]+=1
            tally['detail']+=int('detail' in views)
            for v in VIEWS:
                tally[v+'Zero']+=int(pixels[v]==0)
            results.append(dict(**active,status=status,pixels=pixels))
        # Previously reviewed neighbours also participated in the paired meshes.
        prior=[] if finish else [e['original'] for e in cp['active'] if e['original'] not in cp['pending']]
        bundle=job[0]
        edits=[e for e in bundle['edits'] if e['index'] in accepted+prior]
        if edits:
            if finish:
                overlays.append(dict(frame=frame,targets=[t for t in bundle['targets'] if t['original'] in accepted]))
            else:
                overlays.append({**bundle,'edits':edits})
        tally['prior']+=len(prior)
        tally['pitchSkips']+=len(cp['pitchSkips'])
        tally['images']+=len(cp['images'])
        progress.append(dict(frame=frame,site=cp['site']['title'],date=cp['date'],tag=cp['tag'],
            prior=prior,results=results,skips=cp['pitchSkips']))
    if set(entries)!={k+'-'+idx for k,idx,_ in cases}:
        raise ValueError('Unexpected observations')
    summary=dict(frames=len(progress),pending=sum(len(j[3]) for j in jobs.values()),counts=dict(tally),
        version=next(iter(jobs.values()))[1],workerMedianMs=median(times),vertices=compare(batches,'vertices'),
        bytes=compare(batches,'bytes'),assemblyMedianMs=compare(batches,'ms',median),
        calls=compare(angles,'calls'),triangles=compare(angles,'triangles'),renderMedianMs=compare(angles,'ms',median))
    write(ROOT/'results.json',summary)
    for name,rows in [('progress',progress),('reviewed',overlays)]:
        (ROOT/f'{name}.jsonl').write_text(''.join(json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n' for r in rows))
    print(summary)
    if package:
        with ZipFile(ROOT.with_suffix('.zip'),'w',ZIP_DEFLATED) as z:
            for f in files+[ROOT/'results.json',ROOT/'progress.jsonl',ROOT/'reviewed.jsonl']:
                z.write(f,f.relative_to(ROOT))
            z.writestr('observations.json',json.dumps(entries,ensure_ascii=False,indent=2))
            for i in range(0,len(cases),10):
                path=ROOT/f'gallery-{i//10:02}.jpg'
                contact.sheet(cases[i:i+10],path,200)
                z.write(path,path.name)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--keys',nargs='+')
    parser.add_argument('--notes',nargs='+')
    parser.add_argument('--comments',type=json.loads,default={})
    parser.add_argument('--package',action='store_true')
    parser.add_argument('--finish',action='store_true')
    args=parser.parse_args()
    if args.finish:
        ROOT=contact.ROOT=contact.WORK/'finish'
        LEDGER=ROOT/'observations.json'
    if args.keys:
        observe(args.keys,args.notes,args.comments)
    else:
        report(args.package,args.finish)
