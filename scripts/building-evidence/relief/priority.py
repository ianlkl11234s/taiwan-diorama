"""Rank existing slope alerts without reclassifying them as construction errors."""
import csv
import json
from pathlib import Path
from compare import WORK, HERE, digest, version, read, sites, tag, valid, OUT


def priority():
    current=version()
    queue=Path('docs/coverage-queue.csv')
    keys=[r['id'] for r in csv.DictReader(queue.open(encoding='utf-8-sig'))]
    reviews=Path('docs/building-evidence/relief-progress.jsonl')
    reviewed={d['site']['name']:d for d in map(json.loads,reviews.read_text().splitlines())} if reviews.exists() else {}
    for site in sites(keys):
        key=site['name']
        folder=WORK/'runs/all'/key
        cp=read(folder/'checkpoint.json') if (folder/'checkpoint.json').is_file() else {}
        state='audit-needed'
        rows=[]
        if (cp.get('site')==site and cp.get('audit') and cp.get('data')==current['data'] and
                cp.get('generator')==current['generator'] and cp.get('quality')==digest(HERE.parent/'audit.js')[:16]):
            rows=[r for r in read(folder/'issues.json') if r['type']=='slope']
            state='review' if rows else 'no-alert'
            expected=tag(site,current)
            if reviewed.get(key,{}).get('tag')==expected:
                state='review-recorded'
            elif valid(OUT/key,expected):
                state='images-ready'
        yield dict(frame=key,title=site['title'],region=site['region'],stage=state,
                   alerts=len(rows) if state!='audit-needed' else '',
                   maxDelta_m=max((r['evidence']['dz'] for r in rows),default=''))


if __name__=='__main__':
    rows=sorted(priority(),key=lambda r:(-int(r['alerts'] or 0),r['frame']))
    with Path('docs/building-evidence/relief-priority.csv').open('w',newline='') as f:
        out=csv.DictWriter(f,fieldnames=rows[0],lineterminator='\n')
        out.writeheader()
        out.writerows(rows)
    print(len(rows),'frames,',sum(bool(r['alerts']) for r in rows),'with slope alerts,',
          sum(int(r['alerts'] or 0) for r in rows),'alerts,',
          sum(r['stage']=='audit-needed' for r in rows),'unaudited')
