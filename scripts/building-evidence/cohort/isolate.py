"""Diagnose occlusion on one roof and its host only. Never use this as approval."""
import argparse
from copy import deepcopy
import hashlib
import json
import subprocess
from urllib.parse import urlparse
from PIL import Image,ImageDraw

from playwright.sync_api import sync_playwright
import capture
from capture import HERE, WORK, inputs, digest, start, session, open_lab, frame

# Remove neighbours from a throwaway copy for diagnosis only. Keep the measured
# terrain, equipment, original host ID and attachments. Never write back to __last.
FILTER="""([name,index,parent])=>{
  const load=labAPI.load;
  labAPI.load=async site=>{
    const ms=await load(site);
    if(site.name===name){
      const w=document.querySelector('#lab').contentWindow,p=w.__last;
      if(p.buildings[index].on!==parent) throw Error('Attachment drift');
      const box=b=>{
        const points=b.rings[0], xs=points.map(q=>q[0]),ys=points.map(q=>q[1]);
        return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
      };
      const [a,b,c,d]=box(p.buildings[index]);
      w.__near=p.buildings.flatMap((obj,i)=>{
        if(i===index||i===parent||!obj.rings?.length) return [];
        const [x,y,u,v]=box(obj);
        return u<a||v<b||x>c||y>d?[]:[{i,id:obj.id,src:obj.src,h:obj.h,rings:obj.rings}];
      });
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
        page.evaluate('()=>{window.originalLabLoad=labAPI.load;}')
        for n,key in enumerate(keys):
            name,idx=key.split('-')
            bundle,current,site,pending,tag=jobs[name]
            if int(idx) not in pending:
                raise ValueError('Not pending '+key)
            edit=deepcopy(next(e for e in bundle['edits'] if e['index']==int(idx)))
            page.evaluate('()=>{labAPI.load=window.originalLabLoad;}')
            page.evaluate(FILTER,[name,edit['index'],edit['parent']])
            edit.update(index=1,parent=0)
            for tank in edit['tanks']:
                tank[4]=1
            tag=hashlib.sha256((tag+key+digest(HERE/'isolate.py')).encode()).hexdigest()
            capture.ROOT=WORK/'isolated'/key
            frame(page,errors,({**bundle,'edits':[edit]},current,site,[1],tag),n==0)
            neighbours=page.evaluate("document.querySelector('#lab').contentWindow.__near")
            capture.write(capture.ROOT/'intersections.json',dict(edit=edit,neighbours=neighbours))
        browser.close()


def original_assets(route):
    root=WORK/'cohort/viewer'
    path=(root/urlparse(route.request.url).path.lstrip('/')).resolve()
    if path.is_relative_to(root) and path.is_file():
        route.fulfill(path=path)
    else:
        route.continue_()


def sheet(keys):
    out=Image.new('RGB',(1680,len(keys)*153),'#163432')
    for row,key in enumerate(keys):
        folder=WORK/'isolated'/key/key.split('-')[0]
        cp=json.loads((folder/'checkpoint.json').read_text())
        ImageDraw.Draw(out).text((5,row*153+8),key,fill='white')
        for col,label in enumerate(['top','detail','angle','far']):
            if label not in cp['shots']['1']:
                continue
            for mode,side in enumerate(['before','after']):
                with Image.open(folder/f'1-{label}-{side}.png') as im:
                    out.paste(im.resize((198,149),Image.Resampling.LANCZOS),(80+400*col+198*mode,row*153))
    out.save(WORK/'isolated/sheet.jpg',quality=95)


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
            sheet(keys)
        finally:
            if server:
                server.terminate()
                server.wait()
