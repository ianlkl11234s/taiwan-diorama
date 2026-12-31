"""Replay just the procedural tips with the same camera, Worker and lab context."""
import argparse
import hashlib
import json
import subprocess

import capture
from capture import HERE, WORK, inputs, valid, digest, start


def jobs():
    initial=inputs()
    results={}
    for key,targets in json.loads((WORK/'finish/targets.json').read_text()).items():
        bundle,current,site,_,tag=initial[key]
        indices=[t['original'] for t in targets]
        files=[digest(HERE/f) for f in ['finish.js','recheck.mjs','recheck.py']]
        version=hashlib.sha256(json.dumps([tag,files,targets]).encode()).hexdigest()
        results[key]=({**bundle,'targets':targets},current,site,indices,version)
    return results


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--running',action='store_true')
    parser.add_argument('--resume',action='store_true')
    args=parser.parse_args()
    capture.ROOT=WORK/'finish'
    subprocess.run(['node',HERE/'recheck.mjs'],check=True)
    todo=[job for key,job in jobs().items() if not args.resume or not valid(capture.ROOT/key,job[-1])]
    if todo:
        server=None if args.running else start()
        try:
            failed=capture.run(todo)
            if failed:
                raise RuntimeError(failed)
        finally:
            if server:
                server.terminate()
                server.wait()
