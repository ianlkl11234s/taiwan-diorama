"""Rebuild incomplete frames with the expanded optional-pitch fallback.

Use separate viewer assets and a separate capture signature. Never relabel the
original images as having been rendered with the new guard.
"""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path
from urllib.parse import urlparse

import capture
from capture import ROOT, HERE, inputs, valid, digest, start


def upgraded(job):
    tag=hashlib.sha256((job[-1]+digest(HERE/'pitch.js')+digest(Path(__file__))).encode()).hexdigest()
    return (*job[:-1],tag)


def actual(folder,job):
    cp=folder/'checkpoint.json'
    if cp.exists() and json.loads(cp.read_text()).get('tag')==upgraded(job)[-1]:
        return upgraded(job)
    return job


def assets(route):
    root=ROOT/'retry-viewer'
    path=(root/urlparse(route.request.url).path.lstrip('/')).resolve()
    if path.is_relative_to(root) and path.is_file():
        route.fulfill(path=path)
    else:
        route.continue_()


def build():
    # Reuse the exact original entry and its source anchors. Resolve module
    # URLs from repo root for the stdin module, without writing any source file.
    code=(HERE/'build.mjs').read_text()
    for old,new in [
        ('../../../vite.config.js','./vite.config.js'),
        ('new URL(name,import.meta.url)',"new URL(name,new URL('./scripts/building-evidence/cohort/',import.meta.url))"),
        ('work/evidence/cohort/viewer','work/evidence/cohort/retry-viewer'),
        ('./support/guard.js','./cohort/pitch.js')]:
        if code.count(old)!=1:
            raise ValueError('Check build anchor '+old)
        code=code.replace(old,new)
    subprocess.run(['node','--input-type=module'],input=code,text=True,check=True)


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--running',action='store_true')
    p.add_argument('--frames')
    p.add_argument('--resume',action='store_true')
    args=p.parse_args()
    jobs=inputs()
    todo=[]
    for name in args.frames.split(',') if args.frames else jobs:
        folder=ROOT/name
        if not args.resume or not valid(folder,actual(folder,jobs[name])[-1]):
            todo.append(upgraded(jobs[name]))
    print('Retry frames',len(todo),flush=True)
    if todo:
        build()
        capture.serve=assets
        server=None if args.running else start()
        try:
            failed=capture.run(todo)
            if failed:
                raise RuntimeError(failed)
        finally:
            if server:
                server.terminate()
                server.wait()
