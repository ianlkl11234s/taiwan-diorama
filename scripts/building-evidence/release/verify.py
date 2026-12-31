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
    additions=json.loads((DOC/'hills-exhibit.json').read_text())
    for k,case in additions.items():
        for i,view in enumerate(case['shots'].values()):
            require(view['bounds'] and len(view['images'])==2,k)
            for side,img in zip(('before','after'),view['images']):
                record['exhibit'][f'{k}-{i}-{side}.webp']=img['sha256']
    require({p.name for p in exhibit.glob('*.webp')}==set(record['exhibit']),exhibit)
    images(exhibit,record['exhibit'])
    replay=record['viewerRegression']
    for key,scene in replay['scenes'].items():
        require(scene['approved']==expected[key],key)
        if captures:
            images(WORK/'integration'/replay['revision']/'work/evidence/scene'/key,scene['images'])

    reviewed=set()
    targets=set()
    tags={}
    cameras={}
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
            tags[key]=row['tag']
            cameras[key]={n:s['camera'] for n,s in row['captures'].items()}
            if key in additions:
                case=additions[key]
                wall,=[w for w in row['walls'] if w['id']==case['id'] and w['bid']==case['bid']]
                require(row['tag']==case['tag'] and len(case['shots'])==3 and
                        round(100*(wall['base']-wall['before'][2]),1)==case['gapCm'],key)
                for label,shot in case['shots'].items():
                    require(shot['camera']==row['captures'][label]['camera'],key)
                require((exhibit/'thumbs'/f'{key}.webp').is_file(),key)
            for label,retry in proof.get('retry',{}).items():
                require(label.startswith('wall-') and retry['rejected'] and
                        retry['selected'] not in retry['rejected'],label)
                if captures:
                    cp=json.loads((WORK/'relief'/key/'checkpoint.json').read_text())
                    require(cp['shots'][label]['pose']==retry['selected'],label)
            targets.update((key,w['id'],w['bid']) for w in row['walls'])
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
    require(set(additions)<=reviewed,'Unknown scene')
    blocked=set()
    source_hits={}
    for row in map(json.loads,(DOC/'wall-road-hold.jsonl').read_text().splitlines()):
        key=(row['frame'],row['id'],row['bid'])
        require(key in targets and key not in blocked and row['action']=='hold',key)
        require(row['reason']=='unmatched' or (row['reason']=='centreline' and row['crossings']
            and all(v['length_m']>0 for v in row['crossings'])),key)
        blocked.add(key)
        source_hits[key]=row
    checked=set()
    packs={}
    traces=[]
    for row in map(json.loads,(DOC/'road-review.jsonl').read_text().splitlines()):
        frame=row['frame']
        key=(frame,row['id'],row['bid'])
        require(key in targets and key not in checked and row['frameTag']==tags[frame],key)
        checked.add(key)
        require(row['scope']=='2d-only' and len(row['packHash'])==64,key)
        require(packs.setdefault(frame,row['packHash'])==row['packHash'],key)
        require((key in source_hits)==(row['raw']!='none'),key)
        if key in source_hits:
            expected_hits=source_hits[key]['crossings']
            require([{k:hit[k] for k in ('feature','kind','length_m')} for hit in row['source']]==expected_hits,key)
        raw,model=row['raw'],row['model']
        for field,hits in [(raw,row['source']),(model,row['generated'])]:
            require((field in ('none','unknown'))==(not hits),key)
            for hit in hits:
                require(0<=hit['depth_m']<=hit['upper_m']<=hit['depth_m']+.052,key)
        expected_match=('unknown' if 'unknown' in (raw,model) else
                        'clear' if raw==model=='none' else 'pack-only' if raw=='none' else
                        'source-only' if model=='none' else 'same-class' if raw==model else 'different-class')
        require(row['match']==expected_match and row['action']==(
            'review-only' if expected_match=='clear' else 'hold'),key)
        if expected_match=='pack-only':
            traces.extend((key,row['packHash'],h['kind'],h['length_m']) for h in row['generated'])
        if row['action']=='hold':
            blocked.add(key)
    require(checked==targets,'Missing generated-road review')
    for row in map(json.loads,(DOC/'road-trace.jsonl').read_text().splitlines()):
        key=(row['frame'],row['id'],row['bid'])
        require(row['action']=='hold' and row['candidates']>=0,key)
        if row['candidates']==1:
            require(row['feature'] and row['vertices'][0]>=row['vertices'][1]>=2,key)
            require(len(row['tileFootprint'])==len(row['generatedFootprint'])==3,key)
            length=row['generatedFootprint'][-1]
        else:
            require('feature' not in row and 'generatedFootprint' not in row,key)
            length=row['length_m']
        traces.remove((key,row['packHash'],row['kind'],length))
    require(not traces,'Missing generated-only diagnosis')
    if captures:
        for frame,sha in packs.items():
            require(digest(WORK/'road-pack'/f'{frame}.json')==sha,frame)
    require(not {k for k,i,b in blocked}&{n[:4] for n in record['exhibit']},'Check published wall holds')
    guards=json.loads((DOC/'guard-review.json').read_text())
    require({key for key,_,_ in blocked} <= guards.keys(),'Missing replay, run guard_review.py')
    for key,check in guards.items():
        require(tags[key]==check['tag'] and check['note'].strip(),key)
        require(sorted(check['guard'])==sorted([i,b] for k,i,b in blocked if k==key),key)
        names={'top','angle','detail'}|{'wall-'+str(b) for i,b in check['guard']}
        require(set(check['shots'])==names and set(check['images'])=={
            name+'-'+side+'.png' for name in names for side in ('before','after')},key)
        if check['guard']:
            require(all(check['shots'][n]['camera']==cameras[key][n] for n in names),key)
        if captures:
            require(digest(WORK/'relief'/key/'checkpoint.json')==check['parent'],key)
            images(WORK/'guarded'/key,check['images'])
    for key,check in json.loads((DOC/'contact-review.json').read_text()).items():
        probe=check['probe']
        require(check['tag']==tags[key] and check['note'].strip() and probe['samples']>0,key)
        require(abs(probe['bottom']-probe['lowest'][2]-probe['clearance'])<1e-7,key)
        names={f'side-{i}' for i in range(4)}
        if 'foot-0' in check['shots']:
            require((key,probe['id'],probe['bid']) in targets,key)
            names.update(f'foot-{i}' for i in range(4))
        require(set(check['shots'])==names and set(check['images'])=={
            name+'-'+side+'.png' for name in names for side in ('before','after')},key)
        if captures:
            require(digest(WORK/'relief'/key/'checkpoint.json')==check['parent'],key)
            images(WORK/'contact'/key/str(probe['id']),check['images'])
    print(len(blocked),'wall trials withheld for road checks')
    print(len(reviewed),'frames',len(ids),'distinct wall IDs',count,'renders',sum(expected.values()),'roofs')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--captures',action='store_true')
    verify(parser.parse_args().captures)
