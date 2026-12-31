"""Select the next frames from the frozen 400-frame audit and bind review notes."""
import argparse
import csv
import json
from pathlib import Path
import sys

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'relief'))
from report import DOC, OUT, inspect, results, row, sheets
from compare import WORK, digest, read, tag, valid, write

BASE=read(DOC/'relief-results.json')
LOCK={k:BASE[k] for k in ('data','generator','rule')}
QUEUE=DOC/'relief-priority.csv'


def checked(key):
    folder=OUT/key
    cp=read(folder/'checkpoint.json')
    if cp['site']['name']!=key or not valid(folder,tag(cp['site'],LOCK)):
        raise ValueError('Stale frame '+key)
    if cp['landmark'] or cp['seed']!=20261211:
        raise ValueError('Not an ordinary frame')
    names={'top','angle','far','detail'}|{'wall-'+str(w['bid']) for w in cp['walls']}
    if names!=set(cp['shots']) or any(b>a for e in cp['edits'] for a,b in e['checks']):
        raise ValueError('Missing shot or worse samples '+key)
    return cp,inspect(cp)


def extra(key):
    folder=WORK/'wall-review'/key
    if not (folder/'checkpoint.json').is_file():
        return {}
    cp=read(folder/'checkpoint.json')
    if cp['parent']!=digest(OUT/key/'checkpoint.json') or not all(
            digest(folder/name)==sha for name,sha in cp['images'].items()):
        raise ValueError('Stale additional views '+key)
    return cp


def queue():
    with QUEUE.open() as f:
        ranked=list(csv.DictReader(f))
    done=set()
    for file in sorted(DOC.glob('hills-*.jsonl')):
        if not file.stem.removeprefix('hills-').isdigit():
            continue
        for r in map(json.loads,file.read_text().splitlines()):
            key=r['site']['name']
            if key in done or r['tag']!=tag(r['site'],LOCK) or not r['review']['note']:
                raise ValueError('Duplicate or stale review '+key)
            done.add(key)
    return [r['frame'] for r in ranked if r['stage']=='review' and r['frame'] not in done]


def record(batch,notes):
    # An explicit per-frame note is required. A future run cannot silently
    # transfer an old decision onto newly generated screenshots.
    path=DOC/f'hills-{batch}.jsonl'
    if path.exists() or not notes or list(notes)!=queue()[:len(notes)]:
        raise ValueError('Expected the next unrecorded frames in priority order')
    rows,cps=[],[]
    for key,note in notes.items():
        cp,proof=checked(key)
        if not note.strip():
            raise ValueError('Missing visual review '+key)
        supplement=extra(key)
        review=dict(note=note,proof=proof,images=cp['images'],supplement=supplement)
        retries={k:v["retry"] for k,v in cp["shots"].items() if "retry" in v}
        if retries:
            review["retry"]=retries
        rows.append(row(cp,review))
        cps.append(cp)
    stats=results(cps)
    stats['additionalImages']=sum(len(r['review']['supplement'].get('images',{})) for r in rows)
    stats['pending']=len(queue())-len(rows)
    write(DOC/f'hills-{batch}.json',dict(**LOCK,**stats))
    path.write_text(''.join(json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n' for r in rows))
    print(json.dumps(stats,ensure_ascii=False))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--limit',type=int,default=12)
    parser.add_argument('--record',type=Path,help='explicit ordered JSON dictionary of human notes')
    parser.add_argument('--batch',type=int)
    parser.add_argument('--sheets',action='store_true')
    args=parser.parse_args()
    if args.limit<1:
        parser.error('Positive limit required')
    if args.record:
        if not args.batch:
            parser.error('Supply a new batch number')
        record(args.batch,read(args.record))
    else:
        keys=queue()[:args.limit]
        print(','.join(keys))
        if args.sheets:
            for key in keys:
                sheets(OUT/key,checked(key)[0])
