"""Check the review ledger offline. --captures additionally needs the local render cache."""
import argparse
import hashlib
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
DOC=ROOT/'docs/building-evidence'
WORK=ROOT/'work/evidence'


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def require(condition,label):
    if not condition:
        raise ValueError('Check '+str(label))


def images(root,hashes):
    for name,expected in hashes.items():
        require(Path(name).name==name and digest(root/name)==expected,root/name)


def verify(captures=False):
    ledger=Path(__file__).with_name('approved.json')
    expected={key:len(rows) for key,_,_,_,rows in json.loads(ledger.read_text())}
    record=json.loads((DOC/'release-regression.json').read_text())
    for label in ['worker','viewer']:
        run=record[label]
        require(run['ledger']==digest(ledger) and run['patch']==digest(DOC/'approved-roofs.patch'),label)
        keys={row['frame'] for row in run['frames']}
        require(len(keys)==len(run['frames']) and keys,label)
        if label=='worker':
            require(keys==set(expected),label)
        else:
            require({k+'.png' for k in keys}==set(run['images']),label)
            if captures:
                images(WORK/'target'/run['revision'],run['images'])
        for row in run['frames']:
            n=expected[row['frame']]
            require(n==row['expected']==row['matched'],row)
            if label=='viewer':
                require(row['applied']==n,row)
    exhibit=ROOT/'public/building-review'
    require({p.name for p in exhibit.glob('*.webp')}==set(record['exhibit']),exhibit)
    images(exhibit,record['exhibit'])
    replay=record['viewerRegression']
    for key,scene in replay['scenes'].items():
        require(scene['approved']==expected[key],key)
        if captures:
            images(WORK/'integration'/replay['revision']/'work/evidence/scene'/key,scene['images'])

    reviewed=set()
    ids=set()
    count=0
    for source in sorted(DOC.glob('hills-*.jsonl')):
        if not source.stem.removeprefix('hills-').isdigit():
            continue
        stats=json.loads(source.with_suffix('.json').read_text())
        rows=list(map(json.loads,source.read_text().splitlines()))
        require(stats['frames']==len(rows) and sum(r['inspected'] for r in rows)==stats['inspected'],source)
        require(sum(len(r['walls']) for r in rows)==stats['walls'],source)
        require(sum(len(r['hold']) for r in rows)==stats['hold'],source)
        main=extra=0
        for row in rows:
            key=row['site']['name']
            proof=row['review']
            require(key not in reviewed and proof['note'].strip() and not row['landmark'],key)
            reviewed.add(key)
            require(row['terrain']['independent']['worse']==0,key)
            ids.update(w['id'] for w in row['walls'])
            shots={'top','angle','detail','far'}|{'wall-'+str(w['bid']) for w in row['walls']}
            require(shots==set(row['captures']),key)
            for folder,group in [('relief',proof),('wall-review',proof['supplement'])]:
                if not group:
                    continue
                names=shots if folder=='relief' else set(group['shots'])
                files={label+'-'+mode+'.png' for label in names for mode in ('before','after')}
                require(names<=shots and files==set(group['images']),key)
                if folder=='relief':
                    main+=len(files)
                else:
                    extra+=len(files)
                if captures:
                    images(WORK/folder/key,group['images'])
            if captures:
                images(WORK/'terrain',row['elevation'])
        require(main==stats['images'] and extra==stats['additionalImages'],source)
        count+=main+extra
    print(len(reviewed),'frames',len(ids),'distinct wall IDs',count,'renders',sum(expected.values()),'roofs')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--captures',action='store_true')
    verify(parser.parse_args().captures)
