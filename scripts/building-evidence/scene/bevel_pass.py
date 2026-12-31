"""Optional second comparison, with all accepted geometry on both sides."""
import argparse
import hashlib
import json
import subprocess
import tempfile

import render
from render import HERE, ROOT, inputs, read, digest, start, valid

DEST=ROOT/'bevel'


def jobs():
    base=inputs()
    rows=[a['row'] for s,a,t in base.values()]
    proposals=json.loads(subprocess.check_output(['node',HERE/'scan.mjs'],input=json.dumps(rows).encode()))
    code=[digest(HERE/name) for name in ['bevel.js','bevel-pass.js','scan.mjs','bevel_pass.py']]
    out={}
    for k,props in proposals.items():
        site,args,tag=base[k]
        full=args['row']
        targets={t['original'] for t in props}
        edits=[e for e in full['bundle']['edits'] if e['index'] in targets]
        row=dict(bundle={**full['bundle'],'edits':edits},targets=[])
        extra=dict(current=args['current'],row=row,complete=full,proposals=props,probe=None)
        stamp=hashlib.sha256(json.dumps([code,tag,extra]).encode()).hexdigest()
        out[k]=(site,extra,stamp)
    return out


def replace(text,a,b):
    if text.count(a)!=1:
        raise ValueError('Review anchor '+a)
    return text.replace(a,b)


def build():
    bind=replace((HERE/'bind.js').read_text(),'selection.bundle,sceneVersion,selection.targets',
        'window.parent.__sceneInput.complete.bundle,sceneVersion,window.parent.__sceneInput.complete.targets')
    shoot=replace((HERE/'shoot.js').read_text(),'const pair=[bldGeo,assemble(updated)];',(HERE/'bevel-pass.js').read_text())
    shoot=replace(shoot,'buildings.geometry!==pair[0]','buildings.geometry!==bldGeo')
    shoot="import {bevel} from '../scripts/building-evidence/scene/bevel.js';\n"+shoot
    code=replace((HERE/'viewer.mjs').read_text(),'scene/viewer','scene/bevel/viewer')
    code=replace(replace(code,"read('shoot.js')",json.dumps(shoot)),"read('bind.js')",json.dumps(bind))
    with tempfile.NamedTemporaryFile(mode='w',suffix='.mjs',dir=HERE) as f:
        f.write(code)
        f.flush()
        subprocess.run(['node',f.name],check=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--running',action='store_true')
    parser.add_argument('--frames')
    a=parser.parse_args()
    work=jobs()
    keys=a.frames.split(',') if a.frames else work
    batch=[work[k] for k in keys if not valid(DEST/k,work[k][-1])]
    print('frames',len(batch),flush=True)
    if batch:
        build()
        server=None if a.running else start()
        try:
            render.ROOT=DEST
            failed=render.run(batch)
            if failed:
                raise RuntimeError(failed)
        finally:
            if server:
                server.terminate()
                server.wait()
