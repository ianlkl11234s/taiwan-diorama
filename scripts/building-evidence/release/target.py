"""Run a real Worker against a target commit, with the proposed patch in work/."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
from run import session,WORK,digest

PATCH=Path('docs/building-evidence/approved-roofs.patch').resolve()
HOST='http://127.0.0.1:4379'


def stage(rev):
    dest=WORK/'target'/rev
    dest.mkdir(parents=True,exist_ok=True)
    archive=dest/'source.tar'
    subprocess.run(['git','archive',rev,'web','data/landscape-tints.json','package.json','-o',archive],check=True)
    subprocess.run(['tar','-xf',archive,'-C',dest],check=True)
    shutil.copytree(HERE.parent,dest/'scripts/building-evidence',dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__'))
    subprocess.run(['patch','--batch','-p1','-i',PATCH],cwd=dest,check=True)
    subprocess.run(['node','scripts/building-evidence/release/target.mjs'],cwd=dest,check=True)
    return dest


def check(browser,dest,frames,viewer,resume):
    root=(dest/'check').resolve()
    def serve(route):
        path=(root/urlparse(route.request.url).path.lstrip('/')).resolve()
        if path.is_relative_to(root) and path.is_file():
            route.fulfill(path=path)
        else:
            route.continue_()
    page=browser.new_page(viewport=dict(width=800,height=600))
    page.set_default_timeout(90000)
    page.on('pageerror',lambda err:print('ERROR',str(err)[:250],flush=True))
    for prefix in ('/web/','/scripts/','/assets/'):
        page.route(HOST+prefix+'**',serve)
    page.goto(HOST+'/web/gen/test.html')
    page.wait_for_function('!!window.__gen')
    page.evaluate("""()=>{const f=document.createElement('iframe'); f.id='verify';
      f.src='/scripts/building-evidence/release/worker-check.html';document.body.appendChild(f)}""")
    page.wait_for_function('!!document.querySelector("#verify").contentWindow.check')
    path=dest/('viewer.json' if viewer else 'worker.json')
    codes=sorted(p for p in root.rglob('*') if p.is_file())
    tag=hashlib.sha256(''.join(map(digest,codes)).encode()).hexdigest()
    previous=json.loads(path.read_text()) if resume and path.exists() else {}
    completed={r['frame']:r for r in previous.get('frames',[]) if tag==previous.get('tag')
               and r.get('applied',r['matched'])==r['expected']}
    results=list(completed.values())
    for key,lon,lat,size,rows in frames:
        if key in completed:
            continue
        result=page.evaluate("""async params=>{
          const r=await __gen.run(params);
          if(r.error)throw Error(r.message);
          return document.querySelector('#verify').contentWindow.check(params.name)
        }""",dict(name=key,lon=lon,lat=lat,size_m=size,seed=20261211))
        result['expected']=len(rows)
        if viewer:
            page.evaluate("""()=>{
              window.__dioramaPacks={v:__last};
              const f=document.querySelector('#v');f.style.display='block';
              window.prev=f.contentDocument;
              f.src='../viewer.html?gen=v&approvedRoofs=1&style=city&time=0.37&dof=off&lab=compose:0'
            }""")
            page.wait_for_function("""()=>{const f=document.querySelector('#v');
              return f.contentDocument!==prev && f.contentWindow.__diorama?.settled}""")
            result['applied']=page.evaluate("document.querySelector('#v').contentWindow.__approval?.length")
            page.screenshot(path=dest/(key+'.png'))
        print(result,flush=True)
        results.append(result)
        temp=path.with_suffix('.tmp')
        temp.write_text(json.dumps(dict(tag=tag,revision=dest.name,ledger=digest(HERE/'approved.json'),
            patch=digest(PATCH),frames=results),indent=2))
        temp.replace(path)
    page.close()
    if any(r.get('applied',r['matched'])!=r['expected'] for r in results):
        raise ValueError('Keep non-matching scenes disabled')


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--rev',required=True)
    p.add_argument('--frames')
    p.add_argument('--resume',action='store_true')
    p.add_argument('--viewer',action='store_true')
    args=p.parse_args()
    rev=subprocess.check_output(['git','rev-parse','--verify',args.rev+'^{commit}'],text=True).strip()
    frames=json.loads((HERE/'approved.json').read_text())
    if args.frames:
        requested=set(args.frames.split(','))
        frames=[r for r in frames if r[0] in requested]
        if len(frames)!=len(requested):
            p.error('Unapproved frame')
    dest=stage(rev)
    with sync_playwright() as pw:
        browser=session(pw)
        check(browser,dest,frames,args.viewer,args.resume)
        browser.close()
