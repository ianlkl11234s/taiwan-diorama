"""Jointly replay both passes in fresh Worker packs. Resume by artifact fingerprint."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright
from extract import OUT, HERE, WORK, version, open_lab, session, digest, start, write

HERE_SUPPORT = HERE/'support'
SCRIPT = OUT/'verify.js'


def tasks(current):
    index=json.loads((OUT/'index.json').read_text())
    if any(current[k]!=v for k,v in index['version'].items()):
        raise ValueError('Rerun extract.py and summary.mjs')
    for path in sorted((WORK/'runs/all').glob('f[0-9]*/checkpoint.json')):
        cp=json.loads(path.read_text())
        if cp.get('partial'):
            continue
        site=cp['site']
        key=site['name']
        base=json.loads((path.parent/'overlay.json').read_text())
        issues=json.loads((path.parent/'issues.json').read_text())
        pending=sum(i['type']=='roof' and not i['after'] for i in issues)
        if not pending and not base:
            continue
        if not cp['audit'] or any(cp.get(k)!=v for k,v in index['version'].items()):
            raise ValueError(f'Checkpoint drift {key}')
        if bool(pending)!=(key in index['frames']):
            raise ValueError(f'Extract missing or outdated {key}')
        extra=(json.loads((OUT/'edits'/f'{key}.json').read_text()) if pending
               else dict(**current,frame=key,edits=[]))
        baseline=dict(**index['version'],frame=key,edits=base)
        yield site,[current,baseline,extra],pending-len(extra['edits'])


def run(batch):
    seed=digest(SCRIPT)+digest(Path(__file__))
    results=[]
    with sync_playwright() as p:
        browser=session(p)
        page,errors=open_lab(browser)
        page.add_script_tag(path=SCRIPT)
        for site,args,held in batch:
            key=site['name']
            path=OUT/'replay'/f'{key}.json'
            tag=hashlib.sha256((seed+json.dumps([site,args,held])).encode()).hexdigest()
            row=json.loads(path.read_text()) if path.exists() else {}
            if row.get('tag')!=tag:
                page.evaluate('s=>labAPI.load(s)',site)
                row=page.evaluate('args=>twSupport.verify(...args)',args)
                if errors or row['remainingRoofs']!=held or row['remainingEdits']:
                    raise ValueError((errors,key,held,row))
                row['tag']=tag
                write(path,row)
                print(key,row['baseline'],row['extra'],held,flush=True)
            results.append(row)
        browser.close()
    return results


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--jobs',type=int,choices=range(1,5),default=1)
    parser.add_argument('--running',action='store_true')
    options=parser.parse_args()
    current=dict(**version(),support=digest(HERE_SUPPORT/'fit.js')[:16])
    pending=list(tasks(current))
    if not pending:
        raise ValueError('No audited frames')
    subprocess.run(['node','node_modules/rolldown/bin/cli.mjs',HERE_SUPPORT/'verify.js',
                    '--format','iife','--name','twSupport','--file',SCRIPT],check=True)
    server=None if options.running else start()
    try:
        with ThreadPoolExecutor(max_workers=options.jobs) as pool:
            batches=pool.map(run,[pending[n::options.jobs] for n in range(options.jobs)])
            rows=[r for group in batches for r in group]
        summary=dict(**current,frames=len(rows),
            **{k:sum(r[k] for r in rows) for k in ['baseline','extra','remainingRoofs','remainingEdits']})
        print(summary)
        write(OUT/'verified.json',summary)
    finally:
        if server:
            server.terminate()
            server.wait()
