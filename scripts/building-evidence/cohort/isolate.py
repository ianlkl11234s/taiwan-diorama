"""Diagnose occlusion on one roof and its host only. Never use this as approval."""
import argparse
from copy import deepcopy
import hashlib
import json
import subprocess

from playwright.sync_api import sync_playwright
import capture
from capture import HERE, WORK, inputs, digest, start, session, serve, open_lab, frame

# Remove neighbours from a throwaway copy for diagnosis only. Keep the measured
# terrain, equipment, original host ID and attachments. Never write back to __last.
FILTER="""([name,index,parent])=>{
  const load=labAPI.load;
  labAPI.load=async site=>{
    const ms=await load(site);
    if(site.name===name){
      const w=document.querySelector('#lab').contentWindow,p=w.__last;
      if(p.buildings[index].on!==parent) throw Error('Attachment drift');
      const tanks=p.features.tanks.filter(t=>t[4]===index).map(t=>t.with(4,1));
      w.__dioramaPacks.v={...p,buildings:[p.buildings[parent],{...p.buildings[index],on:0}],
        features:{...p.features,tanks},roads:[],pois:[]};
    }
    return ms;
  };
}"""


def selected(jobs):
    for key in jobs:
        path=WORK/'cohort'/key/'checkpoint.json'
        if not path.exists():
            continue
        c=json.loads(path.read_text())
        for i,v in c['shots'].items():
            if v['top']['changed']<10 or ('detail' in v and v['detail']['changed']<64):
                yield key+'-'+i


def diagnose(keys,jobs):
    with sync_playwright() as pw:
        browser=session(pw)
        page,errors=open_lab(browser)
        page.route('**/assets/*',original_assets)
        page.route('**/web/viewer.html?*',original_assets)
        page.evaluate('window.originalLabLoad=labAPI.load')
        for n,key in enumerate(keys):
            name,idx=key.split('-')
            bundle,current,site,pending,tag=jobs[name]
            if int(idx) not in pending:
                raise ValueError('Not pending '+key)
            edit=deepcopy(next(e for e in bundle['edits'] if e['index']==int(idx)))
            page.evaluate('labAPI.load=window.originalLabLoad')
            page.evaluate(FILTER,[name,edit['index'],edit['parent']])
            edit.update(index=1,parent=0)
            for tank in edit['tanks']:
                tank[4]=1
            tag=hashlib.sha256((tag+key+digest(HERE/'isolate.py')).encode()).hexdigest()
            capture.ROOT=WORK/'isolated'/key
            frame(page,errors,({**bundle,'edits':[edit]},current,site,[1],tag),n==0)
        browser.close()


def original_assets(route):
    folder=capture.ROOT
    try:
        capture.ROOT=WORK/'cohort'
        serve(route)
    finally:
        capture.ROOT=folder


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--running',action='store_true')
    p.add_argument('keys',nargs='*')
    args=p.parse_args()
    jobs=inputs()
    keys=args.keys or list(selected(jobs))
    print('Isolate',keys,flush=True)
    if keys:
        if not (WORK/'cohort/viewer/web/viewer.html').is_file():
            subprocess.run(['node',HERE/'build.mjs'],check=True)
        server=None if args.running else start()
        try:
            diagnose(keys,jobs)
        finally:
            if server:
                server.terminate()
                server.wait()
