"""Bind side-view notes and ray hits to the original scene and all files."""
import argparse
import json
from render import digest, read, write, HERE, inputs
from orbit import DEST, LEDGER

LABELS={'across':'接縫正面','left':'接縫左側','right':'接縫右側','close':'接縫俯視','seam':'診斷 · 隱藏遮蔽外殼'}


def inspect(key,job):
    path=DEST/key/'checkpoint.json'
    cp=read(path)
    name,i=key.split('-')
    if (job[0]['name']!=name or cp['tag']!=job[-1] or int(i)!=cp['original']
        or cp['runner']!=digest(HERE/'orbit.py') or cp['shots'].keys()!=LABELS.keys()):
        raise ValueError('Stale orbit '+key)
    names={f'{v}-{s}.png' for v in LABELS for s in ('before','after')}
    if cp['images'].keys()!=names or any(digest(path.parent/n)!=cp['images'][n] for n in names):
        raise ValueError('Incomplete orbit '+key)
    cover=cp['shots']['close']['cover']
    if not all(v['cover']==cover and len(v['images'])==2 for v in cp['shots'].values()):
        raise ValueError('Inconsistent cover '+key)
    return dict(cover=cover,stamp=digest(path),pixels={l:s['changed'] for l,s in cp['shots'].items()})


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--notes',type=json.loads,required=True)
    a=p.parse_args()
    jobs=inputs()
    notes=read(LEDGER) if LEDGER.is_file() else {}
    for key,comment in a.notes.items():
        if not comment.strip():
            raise ValueError('Empty comment')
        notes[key]=dict(comment=comment,**inspect(key,jobs[key.split('-')[0]]))
    write(LEDGER,notes)
