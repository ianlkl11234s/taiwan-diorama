"""Rephotograph a frame with extra room for high-relief terrain."""
import argparse
import hashlib
from pathlib import Path
import subprocess
import tempfile
import render
from render import ROOT, HERE, digest, inputs, valid, start, read, write
from inspect_scene import verify

WIDE=ROOT/'wide'
LEDGER=ROOT/'wide-review.json'
POSE='145,34,4550,0,0,groundM(0,0)-260'


def widen(job):
    site,args,tag=job
    if not args['row']['bundle']['edits']:
        raise ValueError('No full scene to widen')
    return site,args,hashlib.sha256((tag+digest(Path(__file__))+POSE).encode()).hexdigest()


def build():
    # A sibling temporary entry preserves all the original relative imports.
    # No concurrent write into the normal viewer or its screenshots.
    old="read('shoot.js')"
    narrow='145,34,3730,0,0,groundM(0,0)-125'
    text=(HERE/'viewer.mjs').read_text()
    if text.count(old)!=1 or (HERE/'shoot.js').read_text().count(narrow)!=1 or text.count('scene/viewer')!=1:
        raise ValueError('Viewer changed')
    code=text.replace(old,old+f".replace('{narrow}','{POSE}')").replace('scene/viewer','scene/wide/viewer')
    with tempfile.NamedTemporaryFile(mode='w',suffix='.mjs',dir=HERE) as f:
        f.write(code)
        f.flush()
        subprocess.run(['node',f.name],check=True)


def capture(jobs,running):
    batch=[job for job in jobs if not valid(WIDE/job[0]['name'],job[-1])]
    if not batch:
        print('frames 0')
        return
    build()
    server=None if running else start()
    try:
        render.ROOT=WIDE
        failed=render.run(batch)
        if failed:
            raise RuntimeError(failed)
    finally:
        render.ROOT=ROOT
        if server:
            server.terminate()
            server.wait()


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--frames',required=True)
    parser.add_argument('--running',action='store_true')
    parser.add_argument('--note')
    a=parser.parse_args()
    jobs=inputs()
    keys=a.frames.split(',')
    if a.note:
        key,=keys
        folder=WIDE/key
        cp=read(folder/'checkpoint.json')
        notes=read(LEDGER) if LEDGER.exists() else {}
        notes[key]=dict(stamp=verify(cp,folder,widen(jobs[key])),comment=a.note)
        write(LEDGER,notes)
    else:
        capture([widen(jobs[k]) for k in keys],a.running)
