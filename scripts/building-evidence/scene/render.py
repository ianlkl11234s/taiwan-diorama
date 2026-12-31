"""Capture complete, live city scenes for the reviewed roof overlay."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import datetime
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time
from urllib.parse import urlparse

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'cohort'))
from capture import DOC, ROOT as COHORT, WORK, OUT, version, digest, start, write, session, open_lab, VIEW, valid

ROOT=WORK/'scene'


def read(path):
    return json.loads(path.read_text())


def inputs():
    current=dict(**version(),support=digest(HERE.parent/'support/fit.js')[:16])
    code=[digest(HERE/k) for k in ['bind.js','conflict.js','shoot.js','viewer.mjs','render.py',
        '../cohort/finish.js','../cohort/overlay.js','../cohort/pitch.js','../support/link.js','../support/guard.js']]
    holds={k.split('-')[0]:(int(k.split('-')[1]),v['others'][0]) for k,v in
           read(DOC/'cohort-diagnostics.json')['isolated'].items()}
    # A clean checkout may reconstruct only the approved dependencies in
    # a separate directory. Never mix the two sources in one run.
    source=ROOT/'restored'
    restored=not (COHORT/'overlay.jsonl').is_file()
    overlay=(source if restored else COHORT)/'overlay.jsonl'
    screened=(source if restored else OUT)/'screened.jsonl'
    accepted={r['bundle']['frame']:r for r in map(json.loads,overlay.read_text().splitlines())}
    fingerprints=read(DOC/'scene-inputs.json')
    if len(accepted)!=len(overlay.read_text().splitlines()):
        raise ValueError('Duplicate approval')
    jobs={}
    for bundle in map(json.loads,screened.read_text().splitlines()):
        key=bundle['frame']
        cp=read(source/(key+'.json') if restored else WORK/'runs/all'/key/'checkpoint.json')
        if cp.get('partial') or any(bundle[k]!=v or cp.get(k,v)!=v for k,v in current.items()):
            raise ValueError('Stale '+key)
        row=accepted.get(key,dict(bundle={**bundle,'edits':[]},targets=[]))
        probe=None
        edits=list(row['bundle']['edits'])
        if key in holds:
            index,other=holds[key]
            probe=dict(edit=next(e for e in bundle['edits'] if e['index']==index),other=other)
            edits.append(probe['edit'])
        if sorted(edits,key=lambda e:e['index'])!=sorted(bundle['edits'],key=lambda e:e['index']):
            raise ValueError('Mismatched selection '+key)
        args=dict(row=row,current=current,probe=probe)
        if key in jobs or fingerprints[key]!=hashlib.sha256(json.dumps([args,cp['site']],sort_keys=True).encode()).hexdigest():
            raise ValueError('Changed review inputs '+key)
        tag=hashlib.sha256(json.dumps([args,code,cp['site']]).encode()).hexdigest()
        jobs[key]=(cp['site'],args,tag)
    if jobs.keys()!=fingerprints.keys() or not accepted.keys()<=jobs.keys() or not holds.keys()<=jobs.keys():
        raise ValueError('Missing frames')
    return {k:jobs[k] for k in sorted(jobs,key=lambda k:(k not in holds,k))}


def serve(route):
    root=ROOT/'viewer'
    path=(root/urlparse(route.request.url).path.lstrip('/')).resolve()
    if path.is_relative_to(root) and path.is_file():
        route.fulfill(path=path)
    else:
        route.continue_()


def save(folder,label,view,hashes):
    pair=[]
    for mode,obj in zip(('before','after'),view['images'],strict=True):
        path=folder/f'{label}-{mode}.png'
        path.write_bytes(base64.b64decode(obj.pop('image').split(',')[1]))
        hashes[path.name]=digest(path)
        im=Image.open(path).convert('RGB')
        if im.size!=(400,300) or sum(n>0 for n in im.convert('L').histogram())<12:
            raise ValueError('Blank or wrong size '+str(path))
        pair.append(im)
    diff=ImageChops.difference(*pair)
    view.update(changed=sum(1 for p in getattr(diff,'get_flattened_data',diff.getdata)() if max(p)>0),bounds=diff.getbbox())
    return view


def frame(page,errors,job):
    site,args,tag=job
    key=site['name']
    folder=ROOT/key
    folder.mkdir(exist_ok=True,parents=True)
    t=time.monotonic()
    ms=page.evaluate('s=>labAPI.load(s)',site)
    page.evaluate("a=>{document.querySelector('#lab').contentWindow.__sceneInput=a}",args)
    result=page.evaluate("""async()=>{
      const v=document.querySelector('#lab').contentWindow.document.querySelector('#v');
      const previous=v.contentDocument;
      let timer;
      try{
        return await Promise.race([labAPI.show('after'),new Promise((_,reject)=>{
          timer=setInterval(()=>{
            if(v.contentDocument===previous) return;
            const error=v.contentWindow?.__diorama?.failed;
            if(error) reject(Error(error));
          },200);
        })]);
      }finally{ clearInterval(timer); }
    }""")
    load=round((time.monotonic()-t)*1000)
    hashes={}
    shots={}
    def shot(kind,i=0,label=None):
        label=label or kind
        view=page.evaluate('a=>'+VIEW+'.__sceneShot(...a)',[kind,i])
        shots[label]=save(folder,label,view,hashes)
    if args['probe']:
        for kind in ['trialTop','trialAngle','section']:
            shot(kind)
    if result['active']:
        for i,a in enumerate(result['active']):
            label=str(a['original'])
            shot('roof',i,label)
            if shots[label]['changed']<64:
                shot('detail',i,label+'-detail')
        shot('angle')
        if shots['angle']['changed']<4:
            shot('reverse')
        shot('far')
    if set(a['original'] for a in result['active'])!={e['index'] for e in args['row']['bundle']['edits']}:
        raise ValueError('Incomplete '+key)
    if errors:
        raise RuntimeError(errors)
    elapsed=round(time.monotonic()-t,1)
    write(folder/'checkpoint.json',dict(site=site,tag=tag,date=str(datetime.date.today()),**args['current'],
          seed=20261211,packMs=ms,loadMs=load,seconds=elapsed,**result,shots=shots,images=hashes))
    print(key,site['title'],elapsed,load,len(hashes),[v['changed'] for v in shots.values()],flush=True)


def run(batch):
    with sync_playwright() as p:
        browser=session(p)
        page=None
        failed=[]
        for n,job in enumerate(batch):
            if n%16==0 and page:
                page.context.close()
                page=None
            try:
                if page is None:
                    page,errors=open_lab(browser)
                    page.set_viewport_size(dict(width=400,height=358))
                    page.on('pageerror',lambda e:print('PAGE',e,flush=True))
                    page.route('**/assets/*',serve)
                    page.route('**/web/viewer.html?*',serve)
                frame(page,errors,job)
            except Exception as exc:
                key=job[0]['name']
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
    parser.add_argument('--jobs',type=int,choices=range(1,4),default=2)
    parser.add_argument('--frames')
    parser.add_argument('--limit',type=int)
    args=parser.parse_args()
    jobs=inputs()
    keys=args.frames.split(',') if args.frames else jobs
    todo=[jobs[k] for k in dict.fromkeys(keys) if not args.resume or not valid(ROOT/k,jobs[k][-1])][:args.limit]
    print('frames',len(todo),flush=True)
    if todo:
        subprocess.run(['node',HERE/'viewer.mjs'],check=True)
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
