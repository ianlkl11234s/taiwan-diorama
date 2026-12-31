"""Replay a deterministic Worker pack and compare two meshes in one WebGL scene."""
import argparse
import datetime
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time
from types import SimpleNamespace
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/'scene'))
from render import WORK, VIEW, digest, open_lab, read, save, session, start, valid as images_valid, write
from run import frame, generator_version, prepare, select

OUT = WORK/'relief'
HILLS = ['f098','f167','f259','f156','f239','f358','f372','f379','f223']
SPECIAL = ['presidential-office','cks-memorial','taipei-dome','taoyuan-arena','sys-memorial']


def sites(keys):
    catalog = {b['id']: b for b in read(Path('web/landmarks.json'))['landmarks']}
    queue = {s['name']:s for s in select(SimpleNamespace(point=None,frames=None,place=None,
                                                        all=True,batch=None,region=None))}
    for key in dict.fromkeys(keys):
        if key in SPECIAL:
            lm = catalog[key]
            yield frame(key,lm['name'],lm['where'],*lm['at'],1000)
        else:
            yield queue[key]


def serve(route):
    root = OUT/'review-viewer'
    path = (root/urlparse(route.request.url).path.lstrip('/')).resolve()
    if path.is_relative_to(root) and path.is_file():
        route.fulfill(path=path)
    else:
        route.continue_()


def tag(site,current):
    return hashlib.sha256(json.dumps([site,current],sort_keys=True).encode()).hexdigest()


def version():
    files = sorted(p for p in HERE.iterdir() if p.suffix in {'.js','.mjs','.json'}) + [
        Path(__file__), HERE.parent/'scene/render.py']
    rule = hashlib.sha256(''.join(digest(f) for f in files).encode()).hexdigest()
    return dict(data=prepare(),generator=generator_version(),rule=rule)


def valid(folder,expected):
    if not images_valid(folder,expected):
        return False
    cp=read(folder/'checkpoint.json')
    try:
        return bool(cp.get('elevation')) and all(Path(name).name==name and
            digest(WORK/'terrain'/name)==sha for name,sha in cp['elevation'].items())
    except OSError:
        return False


def capture(browser,site,current):
    key=site['name']
    folder=OUT/key
    folder.mkdir(parents=True,exist_ok=True)
    page,errors=open_lab(browser)
    dem=set()
    def request(req):
        path=urlparse(req.url).path
        if path.startswith('/dem/') and path.endswith('.png'):
            dem.add(path[5:].replace('/','-'))
    page.context.on('request',request)
    page.set_viewport_size(dict(width=400,height=358))
    page.route('**/assets/*',serve)
    page.route('**/web/viewer.html?*',serve)
    page.on('pageerror',lambda e:print('PAGE',e,flush=True))
    try:
        t=time.monotonic()
        pack=page.evaluate('s=>labAPI.load(s)',site)
        page.evaluate("s=>{document.querySelector('#lab').contentWindow.__reliefSite=s}",site)
        elevation={name:digest(WORK/'terrain'/name) for name in sorted(dem)}
        if not elevation:
            raise ValueError('No project elevation tiles')
        result=page.evaluate("()=>labAPI.show('before')")
        load=round((time.monotonic()-t)*1000)
        if key in SPECIAL and not result['landmark']:
            raise ValueError('No verified landmark '+key)
        shots,hashes={},{}
        for label in ['top','angle','far','detail']+[f"wall-{w['bid']}" for w in result['walls']]:
            view=page.evaluate('kind=>'+VIEW+'.__reliefShot(kind)',label)
            shots[label]=save(folder,label,view,hashes)
        if errors:
            raise RuntimeError(errors)
        write(folder/'checkpoint.json',dict(site=site,tag=tag(site,current),date=str(datetime.date.today()),
              **current,elevation=elevation,seed=20261211,packMs=pack,loadMs=load,**result,shots=shots,images=hashes))
        print(key,site['title'],load,len(result['edits']),len(result['walls']),len(result['hold']),
              [v['changed'] for v in shots.values()],flush=True)
    finally:
        page.context.close()


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--frames',default=','.join(HILLS+SPECIAL))
    parser.add_argument('--running',action='store_true')
    parser.add_argument('--resume',action='store_true')
    parser.add_argument('--jobs',type=int,choices=[1,2,3],default=1)
    args=parser.parse_args()
    current=version()
    anchors=subprocess.check_output(['node',HERE/'anchors.mjs'])
    if json.loads(anchors)!=read(HERE/'anchors.json'):
        raise ValueError('Anchor mismatch')
    todo=[s for s in sites(args.frames.split(',')) if not args.resume or not valid(OUT/s['name'],tag(s,current))]
    print('frames',len(todo),flush=True)
    if not todo:
        return
    subprocess.run(['node',HERE/'viewer.mjs'],check=True)
    server=None if args.running else start()
    def run(batch):
        with sync_playwright() as p:
            browser=session(p)
            for site in batch:
                capture(browser,site,current)
            browser.close()
    try:
        with ThreadPoolExecutor(args.jobs) as pool:
            list(pool.map(run,[todo[i::args.jobs] for i in range(min(len(todo),args.jobs))]))
    finally:
        if server:
            server.terminate()
            server.wait()


if __name__=='__main__':
    main()
