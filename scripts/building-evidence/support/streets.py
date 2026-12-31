"""Screen edits after campus replacement and road setback using the original height grid."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
import argparse
import json
import subprocess
import shutil

from playwright.sync_api import sync_playwright
from extract import OUT, version, open_lab, session, digest, start, write
from verify import HERE_SUPPORT, tasks

SCRIPT=OUT/'streets.js'


def screen(batch):
    result=[]
    with sync_playwright() as p:
        browser=session(p)
        page,errors=open_lab(browser)
        page.add_script_tag(url='/support-streets.js')
        for site,args,tag in batch:
            key=site['name']
            path=OUT/'streets'/f'{key}.json'
            rec=json.loads(path.read_text()) if path.exists() else {}
            if rec.get('tag')!=tag:
                page.evaluate('s=>labAPI.load(s)',site)
                rows=page.evaluate('args=>twStreets.screen(...args)',args)
                if errors or len(rows)!=len(args[1]['edits']):
                    raise ValueError((key,errors))
                rec=dict(tag=tag,rows=rows)
                write(path,rec)
                print(key,len(rows),flush=True)
            result.extend(rec['rows'])
        browser.close()
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--running',action='store_true')
    parser.add_argument('--jobs',type=int,choices=range(1,4),default=1)
    opts=parser.parse_args()
    current=dict(**version(),support=digest(HERE_SUPPORT/'fit.js')[:16])
    subprocess.run(['node','node_modules/rolldown/bin/cli.mjs',HERE_SUPPORT/'streets.js',
                    '--format','iife','--name','twStreets','--file',SCRIPT],check=True)
    compiled=digest(SCRIPT)+digest(Path(__file__))
    todo=[]
    for site,(ver,_,extra),_ in tasks(current):
        if not extra['edits']:
            continue
        tag=sha256((compiled+json.dumps([site,ver,extra])).encode()).hexdigest()
        todo.append((site,[ver,extra],tag))
    server=None if opts.running else start()
    try:
        # Serve the large read-only campus registry over the existing loopback
        # preview. Avoid copying it through three Playwright protocol sessions.
        shutil.copyfile(SCRIPT,OUT.parent/'app/support-streets.js')
        with ThreadPoolExecutor(max_workers=opts.jobs) as pool:
            groups=pool.map(screen,[todo[n::opts.jobs] for n in range(opts.jobs)])
            rows=sorted((r for group in groups for r in group),key=lambda r:(r['frame'],r['index']))
        summary=dict(frames=len(todo),rows=len(rows),counts=Counter(r['reason'] for r in rows))
        if len(rows)!=json.loads((OUT/'verified.json').read_text())['extra']:
            raise ValueError('Incomplete preflight')
        (OUT/'streets.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in rows))
        write(OUT/'streets.json',summary)
        print(summary)
    finally:
        if server:
            server.terminate()
            server.wait()
