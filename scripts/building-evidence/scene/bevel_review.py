"""Separate sign-off for the optional bevel. Changes remain in a private layer."""
import argparse, json
from render import read, write
from inspect_scene import verify
from bevel_pass import DEST, jobs

NOTES=DEST/'observations.json'


def summarize():
    work=jobs()
    notes=read(NOTES)
    if work.keys()!=notes.keys():
        raise ValueError('Missing bevel review')
    accepted=[]
    progress={}
    for key,job in work.items():
        folder=DEST/key
        cp=read(folder/'checkpoint.json')
        entry=notes[key]
        if verify(cp,folder,job)!=entry['stamp']:
            raise ValueError('Stale bevel '+key)
        targets=job[1]['proposals']
        decisions=entry['decisions']
        if set(decisions)!={str(t['original']) for t in targets}:
            raise ValueError('Incomplete bevel '+key)
        for target in targets:
            i=str(target['original'])
            status=decisions[i]
            if status not in ['keep','bevel'] or not entry['comment']:
                raise ValueError('Missing decision '+key)
            if status=='bevel':
                if not max(cp['shots'][l]['changed'] for l in (i,i+'-detail') if l in cp['shots']):
                    raise ValueError('Unseen bevel '+key+'-'+i)
                accepted.append(dict(frame=key,tag=cp['tag'],**target))
        progress[key]=dict(**entry,tag=cp['tag'],date=cp['date'],images=len(cp['images']),
            pixels={l:v['changed'] for l,v in cp['shots'].items()},
            proposed=[{k:v for k,v in t.items() if k!='rings'} for t in targets])
    return progress,accepted


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--notes',type=json.loads,required=True)
    a=p.parse_args()
    work=jobs()
    notes=read(NOTES) if NOTES.exists() else {}
    for key,(statuses,comment) in a.notes.items():
        job=work[key]
        folder=DEST/key
        cp=read(folder/'checkpoint.json')
        stamp=verify(cp,folder,job)
        decisions={str(r['original']):{'套':'bevel','留':'keep'}[s]
                   for r,s in zip(cp['active'],statuses,strict=True)}
        if not comment.strip():
            raise ValueError('Explain visual decision '+key)
        notes[key]=dict(stamp=stamp,decisions=decisions,comment=comment)
    write(NOTES,notes)
