"""Replay whole frames and photograph each pending addition in the WebGL city pass."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import datetime
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlparse

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'support'))
from extract import OUT, WORK, version, open_lab, session, digest, start, write

ROOT = WORK / 'cohort'
DOC = Path('docs/building-evidence')
VIEW = "document.querySelector('#lab').contentWindow.document.querySelector('#v').contentWindow"


def serve(route):
    root = ROOT/'viewer'
    path = (root/urlparse(route.request.url).path.lstrip('/')).resolve()
    if path.is_relative_to(root) and path.is_file():
        route.fulfill(path=path)
    else:
        route.continue_()


def inputs():
    previous = json.loads((DOC/'support-review.json').read_text())
    current = dict(**version(), support=digest(HERE.parent/'support/fit.js')[:16])
    code = [digest(HERE/name) for name in ['pass.js', 'build.mjs', 'capture.py',
            '../support/link.js', '../support/guard.js']]
    seen = set()
    jobs = {}
    for line in (OUT/'screened.jsonl').read_text().splitlines():
        bundle = json.loads(line)
        key = bundle['frame']
        cp = json.loads((WORK/'runs/all'/key/'checkpoint.json').read_text())
        if any(bundle.get(k)!=v or cp.get(k,v)!=v for k,v in current.items()):
            raise ValueError('Stale '+key)
        pending = []
        for e in bundle['edits']:
            name = f"{key}-{e['index']}"
            if name in seen:
                raise ValueError('Duplicate '+name)
            seen.add(name)
            if name in previous:
                if previous[name]['id'] != e['id']:
                    raise ValueError('Stale review '+name)
            else:
                pending.append(e['index'])
        tag = hashlib.sha256(json.dumps([code,bundle,cp['site'],pending]).encode()).hexdigest()
        if pending:
            jobs[key] = (bundle,current,cp['site'],pending,tag)
    return jobs


def valid(folder, tag):
    try:
        cp = json.loads((folder/'checkpoint.json').read_text())
        return cp['tag']==tag and all(digest(folder/name)==value for name,value in cp['images'].items())
    except (OSError, ValueError, KeyError):
        return False


def save_views(folder, index, shots, hashes):
    for label,view in shots.items():
        pair=[]
        for mode,obj in zip(('before','after'),view['images'],strict=True):
            path = folder/f'{index}-{label}-{mode}.png'
            path.write_bytes(base64.b64decode(obj.pop('image').split(',')[1]))
            hashes[path.name]=digest(path)
            im=Image.open(path).convert('RGB')
            if im.size!=(384,288) or sum(n>0 for n in im.convert('L').histogram())<12:
                raise ValueError('Blank or wrong size '+str(path))
            pair.append(im)
        diff=ImageChops.difference(*pair)
        view.update(changed=sum(diff.convert('L').histogram()[1:]),bounds=diff.getbbox())
    return shots


def frame(page,errors,job,first):
    bundle,current,site,pending,tag=job
    key=site['name']
    folder=ROOT/key
    folder.mkdir(exist_ok=True,parents=True)
    if first:
        # Same initial city settings and lighting for every process.
        init=json.loads((WORK/'runs/all/f221/checkpoint.json').read_text())['site']
        page.evaluate('s=>labAPI.load(s)',init)
        page.evaluate("labAPI.show('after')")
    ms=page.evaluate('s=>labAPI.load(s)',site)
    result=page.evaluate('args=>'+VIEW+'.__prepareFrame(...args)',[bundle,current])
    hashes={}
    active={e['original'] for e in result['active']}
    shots={}
    for index in pending:
        if index not in active:
            continue
        views=save_views(folder,index,page.evaluate('i=>'+VIEW+'.__shot(i)',index),hashes)
        if views['top']['changed']<1000:
            views.update(save_views(folder,index,page.evaluate('i=>'+VIEW+'.__shot(i,true)',index),hashes))
        shots[index]=views
    if errors:
        raise RuntimeError(errors)
    write(folder/'checkpoint.json',dict(site=site,tag=tag,date=str(datetime.date.today()),
          **current,seed=20261211,packMs=ms,pending=pending,**result,shots=shots,images=hashes))
    print(key,site['title'],len(shots),len(hashes),'held',result['held'],
          'ms',round(ms),round(result['prepareMs']),flush=True)


def run(batch):
    with sync_playwright() as p:
        browser=session(p)
        page=None
        failed=[]
        for n,job in enumerate(batch):
            if n%100==0 and page:
                page.context.close()
                page=None
            try:
                first=page is None
                if first:
                    page,errors=open_lab(browser)
                    page.on('pageerror',lambda e:print('PAGE',e,flush=True))
                    page.route('**/assets/*',serve)
                    page.route('**/web/viewer.html?*',serve)
                frame(page,errors,job,first)
            except Exception as exc:
                key=job[2]['name']
                print('ERROR',key,str(exc)[:800],flush=True)
                failed.append(key)
                if page:
                    page.context.close()
                    page=None
                if len(failed)>=3:
                    raise
        browser.close()
        return failed


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--running',action='store_true')
    parser.add_argument('--resume',action='store_true')
    parser.add_argument('--jobs',type=int,choices=range(1,5),default=2)
    parser.add_argument('--frames')
    parser.add_argument('--limit',type=int)
    args=parser.parse_args()
    jobs=inputs()
    keys=args.frames.split(',') if args.frames else jobs
    todo=[jobs[k] for k in keys if not args.resume or not valid(ROOT/k,jobs[k][-1])][:args.limit]
    print('frames',len(todo),'pending',sum(len(j[3]) for j in todo),flush=True)
    if todo:
        subprocess.run(['node',HERE/'build.mjs'],check=True)
        server=None if args.running else start()
        try:
            with ThreadPoolExecutor(args.jobs) as pool:
                failures=sum(pool.map(run,[todo[i::args.jobs] for i in range(min(len(todo),args.jobs))]),[])
            if failures:
                raise RuntimeError(failures)
        finally:
            if server:
                server.terminate()
                server.wait()
