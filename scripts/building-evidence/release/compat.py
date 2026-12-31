"""Replay the PR's locked packs with the specified target branch viewer."""
import argparse
import hashlib
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'scene'))
import render

def replace(file,anchor,part):
    text=file.read_text()
    if text.count(anchor)!=1:
        raise ValueError('Check '+str(file)+' '+anchor)
    file.write_text(text.replace(anchor,part))


def stage(rev):
    dest=render.WORK/'integration'/rev
    dest.mkdir(parents=True,exist_ok=True)
    archive=dest/'source.tar'
    subprocess.run(['git','archive',rev,'web','data/landscape-tints.json','vite.config.js','package.json','-o',str(archive)],check=True)
    subprocess.run(['tar','-xf',archive,'-C',dest],check=True)
    root=dest/'scripts/building-evidence'
    shutil.copytree(HERE.parent,root,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__'))
    scene=root/'scene'
    replace(scene/'bind.js','const rawScene=',"""import {bindApproved} from '../scripts/building-evidence/release/approved.js';
const checkApproved=bindApproved(meta,blds);
const rawScene=""")
    replace(scene/'shoot.js','summary:()=>','summary:async()=>')
    replace(scene/'shoot.js','const updated=stitch(live,reserved);',"""const reference=stitch(live,reserved);
  const release=await checkApproved?.(blds,feats,reserved);
  if((release?.indices.length??0)!==selection.bundle.edits.length) throw Error('Approval count');
  const updated={...live,buildings:release?.buildings??blds};
  for(const i of release?.indices??[]){
    if(JSON.stringify(updated.buildings[i].rings)!==JSON.stringify(reference.buildings[i].rings))
      throw Error('Approval mismatch '+i);
  }""")
    replace(scene/'shoot.js','wallFrames(g,list,picker);','''wallFrames(g,list,picker);
    if(study) arcadeFrames(g,streetPlan,P_PROJ,list);
    paintDistrict(g,list,districtPaint);
    for(const key of Object.keys(bldGeo.attributes)){
      const a=bldGeo.attributes[key],b=g.attributes[key];
      if(!b || b.itemSize!==a.itemSize || a.normalized!==b.normalized)
        throw Error('Missing district attribute '+key);
    }''')
    subprocess.run(['node','scripts/building-evidence/scene/viewer.mjs'],cwd=dest,check=True)
    return (dest/'work/evidence/scene').resolve()


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--rev',required=True)
    p.add_argument('--frames')
    p.add_argument('--jobs',type=int,default=1,choices=[1,2])
    p.add_argument('--running',action='store_true')
    p.add_argument('--resume',action='store_true')
    args=p.parse_args()
    rev=subprocess.check_output(['git','rev-parse','--verify',args.rev+'^{commit}'],text=True).strip()
    jobs=render.inputs()
    render.ROOT=stage(rev)
    code=''.join(render.digest(path) for path in [HERE/k for k in ('approved.json','approved.js','identity.js','compat.py')])
    ready=[]
    for k in dict.fromkeys(args.frames.split(',') if args.frames else jobs):
        site,data,tag=jobs[k]
        tag=hashlib.sha256((rev+code+tag).encode()).hexdigest()
        if not args.resume or not render.valid(render.ROOT/k,tag):
            ready.append((site,data,tag))
    print('pending',len(ready),rev,flush=True)
    server=None if args.running else render.start()
    try:
        with ThreadPoolExecutor(args.jobs) as pool:
            failures=sum(pool.map(render.run,[ready[i::args.jobs] for i in range(min(len(ready),args.jobs))]),[])
            if failures:
                raise RuntimeError(failures)
    finally:
        if server:
            server.terminate()
            server.wait()

if __name__=='__main__':
    main()
