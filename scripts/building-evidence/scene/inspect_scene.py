"""Bind explicit contact-sheet observations to the reviewed capture."""
import argparse
from pathlib import Path
import hashlib
import json
import math
from render import ROOT, digest, read, write

NOTES=ROOT/'observations.json'
NEAR={'角':'角部或端頭縮回','邊':'直邊或長條收窄','凹':'內凹缺口更清楚','微':'局部微變',
      '遮':'前景遮擋，無法判讀','同':'無法分辨前後','疑':'待複核'}
ANGLE={'街':'街廓連續','樓':'高樓或前棟遮蔽','界':'鄰近取景邊界','疏':'低密度或開闊前景','疑':'待複核'}
FAR={'密':'密集街廓','疏':'稀疏或留白','混':'疏密並置','坡':'地勢起伏','疑':'待複核'}


def verify(cp,folder,job=None):
    key=cp['site']['name']
    labels={str(a['original']) for a in cp['active']}
    if len(labels)!=len(cp['active']):
        raise ValueError('Repeated target '+key)
    if job:
        site,args,tag=job
        expected={e['index']:e['id'] for e in args['row']['bundle']['edits']}
        actual={a['original']:a['id'] for a in cp['active']}
        probe=args['probe']
        if site!=cp['site'] or cp['tag']!=tag or expected!=actual or bool(probe)!=bool(cp.get('conflict')):
            raise ValueError('Stale '+key)
        if probe and (probe['other']['id']!=cp['conflict']['otherId'] or
                probe['edit']['index']!=cp['conflict']['original'] or probe['edit']['id']!=cp['conflict']['id']):
            raise ValueError('Wrong probe '+key)
    shots=cp['shots']
    required=set()
    if labels:
        required=labels|{'angle','far'}
        required.update(k+'-detail' for k in labels if shots[k]['changed']<64)
        if shots['angle']['changed']<4:
            required.add('reverse')
    if cp.get('conflict'):
        required.update(['trialTop','trialAngle','section'])
    names={k+'-'+s+'.png' for k in required for s in ['before','after']}
    if not names or required!=shots.keys() or names!=cp['images'].keys():
        raise ValueError('Incomplete capture '+key)
    for shot in shots.values():
        if len(shot['camera'])!=6 or not all(math.isfinite(x) for x in shot['camera']) or len(shot['images'])!=2:
            raise ValueError('Invalid pair '+key)
        if any(i['calls']<1 or i['triangles']<1 for i in shot['images']):
            raise ValueError('Empty render '+key)
    if any(digest(folder/n)!=v for n,v in cp['images'].items()):
        raise ValueError('Changed image '+key)
    return hashlib.sha256(json.dumps(cp,sort_keys=True).encode()).hexdigest()


def reverse(folder,tag):
    path=folder/'checkpoint.json'
    if not path.exists():
        return None
    cp=read(path)
    names={'reverse-before.png','reverse-after.png'}
    if (cp['tag']!=tag or cp['runner']!=digest(Path(__file__).with_name('reverse.py'))
        or cp['images'].keys()!=names or any(digest(folder/n)!=cp['images'][n] for n in names)
        or len(cp['pair']['images'])!=2 or len(cp['pair']['camera'])!=6):
        raise ValueError('Stale supplementary comparison '+folder.name)
    return digest(path)


def observe(keys,blocks,roofs,comments,probes):
    if len(set(keys))!=len(keys) or len(keys)!=len(blocks) or len(keys)!=len(roofs):
        raise ValueError('One assessment per frame')
    if (comments.keys()|probes.keys())-set(keys):
        raise ValueError('Unexpected comments')
    notes=read(NOTES) if NOTES.exists() else {}
    for key,block,near in zip(keys,blocks,roofs,strict=True):
        folder=ROOT/key
        cp=read(folder/'checkpoint.json')
        stamp=verify(cp,folder)
        if key!=cp['site']['name'] or bool(cp.get('conflict'))!=bool(probes.get(key)):
            raise ValueError('Missing or unexpected conflict decision '+key)
        if cp['active']:
            if len(block)!=2 or block[0] not in ANGLE or block[1] not in FAR or len(near)!=len(cp['active']) or any(s not in NEAR for s in near):
                raise ValueError('Incomplete assessment '+key+' '+str(len(cp['active'])))
        elif (block,near)!=('-','-'):
            raise ValueError('No approved roofs here '+key)
        if '疑' in block+near and not comments.get(key):
            raise ValueError('Explain concern '+key)
        extra=reverse(ROOT/'reverse'/key,cp['tag'])
        if extra and not comments.get(key):
            raise ValueError('Record supplemental observation '+key)
        notes[key]=dict(stamp=stamp,extra=extra,block=block,roofs={str(a['original']):n for a,n in zip(cp['active'],near)},
                        comment=comments.get(key,''),probe=probes.get(key))
    write(NOTES,dict(sorted(notes.items())))
    print('Observed',len(notes))


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--frames',required=True)
    p.add_argument('--blocks',nargs='+',required=True)
    p.add_argument('--roofs',nargs='+',required=True)
    p.add_argument('--comments',type=json.loads,default={})
    p.add_argument('--probes',type=json.loads,default={})
    args=p.parse_args()
    observe(args.frames.split(','),args.blocks,args.roofs,args.comments,args.probes)
