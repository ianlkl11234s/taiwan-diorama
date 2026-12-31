"""Generate a review index. Never set the original backlog's completion flag."""
import csv, hashlib, json, statistics
from collections import Counter
from sources import WORK, ROOT, digest

DOC=ROOT/'docs/building-evidence'
read=lambda path:json.loads(path.read_text())

def dump(path,data):
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')

def inventory():
    with (ROOT/'docs/coverage-queue.csv').open(encoding='utf-8-sig') as f:
        queue={s['id']:s for s in csv.DictReader(f)}
    sites=read(ROOT/'scripts/campus/sites.json')
    index={s['id'] for s in read(ROOT/'web/campuses/index.json')}
    assert index==set(sites)
    existing=[]
    for key,site in sites.items():
        d=read(ROOT/f'web/campuses/{key}.json')
        group='queue' if key in queue else 'school' if 'school' in site else 'station'
        existing.append((group,len(d['houses']),sum(h[1] for h in d['houses']),len(d['edits']),len(d['trees'])//3))
    done={k for k,r in queue.items() if r['status']=='完成'}
    assert done==index.intersection(queue)
    aggregates={}
    for k in ['queue','school','station']:
        rows=[row for row in existing if row[0]==k]
        aggregates[k]=dict(frames=len(rows),**dict(zip(('houses','withFloors','edits','trees'),map(sum,list(zip(*rows))[1:]))))
    return queue,dict(frames=len(queue),batches=len({s['batch'] for s in queue.values()}),
                      status=Counter(r['status'] for r in queue.values()),existing=aggregates)

def capture_id(folder):
    names=[folder/(v+'-'+m+'.png') for v in ('top','angle','far') for m in ('before','after')]
    return hashlib.sha256(''.join(digest(p) for p in names).encode()).hexdigest()

def benchmark(perf,ids):
    result={}
    for mode in ('before','after'):
        rows=[r for r in perf if r['id'] in ids and r['mode']==mode]
        if not rows: continue
        fields=[k for k,v in rows[0].items() if isinstance(v,(int,float)) and k!='changedPct']
        result[mode]={k:round(statistics.median(r[k] for r in rows),2) for k in fields}
        result[mode]['samples']=len(rows)
    return result

def report():
    queue,base=inventory()
    reviews=read(DOC/'visual-review.json') if (DOC/'visual-review.json').exists() else {}
    rows=[]
    review_index={}
    targets=read(ROOT/'scripts/building-evidence/frames.json')
    total=Counter()
    checks=Counter()
    confidence=Counter()
    patches=Counter()
    changes=Counter()
    ids=set()
    perf=[]
    picked=[]
    root=WORK/'report'
    root.mkdir(exist_ok=True)
    official=[]
    proceduralHosts=set()
    confirmedHosts=set()
    partial={}
    versions=set()
    refs=WORK/'references.json'
    if refs.exists():
        facts=read(refs)
        dump(root/'satellite.json',facts['satellite'])
        base['schoolRecords']=dict(total=len(facts['school']),matched=sum(b['unique'] for b in facts['school']),
            differences=sum(b['raw']!=[b['floors']] for b in facts['school']),existingEdits=sum(b['applied'] for b in facts['school']))
    with (WORK/'candidates.jsonl').open('w') as candidates,(WORK/'corrections.jsonl').open('w') as corrections:
        for cp in sorted((WORK/'runs/all').glob('*/checkpoint.json')):
            d=read(cp)
            if d.get('incomplete'): continue
            folder=cp.parent
            s=d['site']
            key=s['name']
            assert key==folder.name
            audit=read(folder/'audit.json') if d['audit'] else {}
            issues=read(folder/'issues.json') if d['audit'] else []
            edits=read(folder/'overlay.json') if d['audit'] else []
            conf=Counter(i['confidence'] for i in issues)
            types=Counter(i['type'] for i in issues)
            status='unseen'
            actions=Counter()
            for issue in issues:
                candidates.write(json.dumps(issue,ensure_ascii=False)+'\n')
            for edit in edits:
                assert any(i['index']==edit['index'] and i['confidence']=='confirmed' and i['after'] for i in issues)
                corrections.write(json.dumps(dict(frame=key,**edit),ensure_ascii=False)+'\n')
            if key in queue and d.get('partial'):
                partial[key]=dict(reason=d['partial'],**read(folder/'raw.json'))
            if key in queue and d['audit']:
                versions.add((d['data'],d['generator'],d.get('quality')))
                official_edits=[e for e in edits if e['type']=='void' and e['src'] in ('tc114','tc114_est')]
                if official_edits:
                    official.append(dict(frame=key,site=s,data=d['data'],generator=d['generator'],quality=d.get('quality'),edits=official_edits))
                total.update(frames=1,records=audit.get('count',0),issues=len(issues),overlays=len(edits))
                confidence.update(conf)
                checks.update(types)
                patches.update(e['type'] for e in edits)
                ids.update(e['id'] for e in edits if e['id'])
                # Small review sample, with the full mixed-source datasets kept local.
                if issues:
                    item=max(issues,key=lambda i:(i['type']=='void',i['type']=='permit',i['type']=='needle',(i['before'] or {}).get('h',0)))
                    picked.append([key,s['title'],item['type'],item['id'],*item['at'],item['src'],item['confidence']])
            if d['visual']:
                status='captured'
                review=reviews.get(key,{})
                review_index[key]=dict(site=s,generator=d['generator'],data=d['data'],capture=capture_id(folder))
                if all(review.get(k)==v for k,v in review_index[key].items()):
                    status=review['status']
                altered=read(folder/'after-changes.json')
                actions=Counter(a['type'] for a in altered)
                m=read(folder/'perf.json')
                delta=read(folder/'pixels.json') if (folder/'pixels.json').exists() else {}
                if key in {t[0] for t in targets[:12]}:
                    changes.update(actions)
                    for item in altered:
                        hosts=proceduralHosts if item['basis']=='procedural' else confirmedHosts
                        hosts.add((key,item['id']))
                for mode in ['before','after']:
                    a=m[mode]
                    for view in d['views']:
                        v=a[view]
                        assert m['before'][view]['camera']==m['after'][view]['camera']
                        perf.append(dict(id=key,mode=mode,view=view,packMs=m['packMs'],loadMs=round(a['loadMs'],1),
                            overlayMs=round(a['evidenceMs'],2),objects=a['objects'],vertices=a['vertices'],bytes=a['bytes'],
                            calls=v['calls'],triangles=v['triangles'],geometries=v['geometries'],gpuMiB=v['gpuMB']['total'],
                            heapMiB=round(v['heap']/1048576,1),frameMs=round(statistics.median(v['frames']),1),
                            changedPct=delta.get(view,{}).get('above12')))
            replay=WORK/'replay'/(key+'.json')
            verified=0
            if replay.exists() and edits and (WORK/'replay/roundtrip.js').exists():
                tag=hashlib.sha256((digest(WORK/'replay/roundtrip.js')+digest(cp)+digest(folder/'overlay.json')).encode()).hexdigest()
                record=read(replay)
                if record['tag']==tag and not record['residual']:
                    verified=record['applied']
            rows.append(dict(id=key,title=s['title'],region=s['region'],bbox=s['bbox'],center=[s['lon'],s['lat']],size=s['size_m'],
                             batch=s['batch'],originalStatus=queue.get(key,{}).get('status'),lastCheck=d['date'],data=d['data'],generator=d['generator'],quality=d.get('quality'),audit=d['audit'],partial=d.get('partial'),
                             confirmed=conf['confirmed'],overlay=len(edits),verifiedInReplay=verified,remainingConfirmed=conf['confirmed']-verified,probable=conf['probable'],unknown=conf['unknown'],
                             fixedInPreview=actions['void']+actions['roof-fit'],procedural=sum(actions.values())-actions['void']-actions['roof-fit'],
                             types=types,renderChanges=actions,visual=status,results=str(folder.relative_to(ROOT)),
                             next='acquire terrain and independent footprints' if d.get('partial') else 'review '+','.join(k for k,_ in types.most_common(3)) if issues else 'check independent footprints'))
    summary=dict(**base,qa=total,partial=partial,qaVersions=sorted(versions,key=str),
                 preview12ProceduralHosts=len(proceduralHosts),preview12CorrectedHosts=len(confirmedHosts),issueTypes=checks,confidence=confidence,patches=patches,uniquePatchHosts=len(ids),preview12=changes)
    summary['verifiedInReplay']=sum(r['verifiedInReplay'] for r in rows if r['batch'])
    print(json.dumps(summary,ensure_ascii=False,indent=2))
    dump(root/'summary.json',summary)
    dump(root/'benchmark.json',{label:benchmark(perf,{t[0] for t in group})
           for label,group in [('main',targets[:12]),('holdout',targets[12:])]})
    dump(root/'review-index.json',review_index)
    dump(root/'tc114.json',dict(credit='臺中市政府 臺中市建物GIS圖資 114 年版，政府資料開放授權條款第 1 版。由專案 v7 轉為局部公尺並恢復內環。',source='https://data.gov.tw/dataset/158889',frames=official))
    with (root/'progress.jsonl').open('w') as f:
        for r in rows: f.write(json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n')
    with (root/'performance.csv').open('w') as f:
        if perf:
            csvwriter=csv.DictWriter(f,perf[0].keys(),lineterminator='\n')
            csvwriter.writeheader()
            csvwriter.writerows(perf)
    with (root/'review-sample.csv').open('w') as f:
        writer=csv.writer(f,lineterminator='\n')
        writer.writerow('frame place type hostId lon lat src confidence'.split())
        writer.writerows(picked)
    return summary

if __name__=='__main__': report()
