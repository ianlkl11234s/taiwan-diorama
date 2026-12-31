"""Look across a hidden seam in the full viewer and record vertical intersections."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path
import render
from render import (HERE, ROOT, VIEW, digest, inputs, read, write, start, save, sync_playwright, open_lab, session)
from bevel_pass import replace

DEST=ROOT/'orbit'
LEDGER=DEST/'observations.json'
POSES="""
      across:[az+180,46,29,...leak,z],
      left:[az+90,30,24,...leak,z],
      right:[az-90,30,24,...leak,z],
      close:[az,89.9,24,...leak,z],
      seam:[az,87,12,...leak,z],
"""
TRACE="""
    model.updateMatrixWorld(true);
    const ray=new THREE.Raycaster(new THREE.Vector3(leak[0]*.001,5,-leak[1]*.001),new THREE.Vector3(0,-1,0));
    const hits=[];
    for(const obj of model.children){
      if(!obj.visible) continue;
      for(const h of ray.intersectObject(obj,true)){
        let parent=h.object;
        while(parent && parent.visible) parent=parent.parent;
        if(parent) continue;
        const bid=h.object===buildings?bldGeo.attributes.aBid.getX(h.face.a):null;
        hits.push({mesh:h.object.name||obj.name||h.object.type,street:obj===streetParts?.group,
          bid,kind:blds[bid]?.src,z:h.point.y*1000});
        if(hits.length>60) break;
      }
    }
    hits.sort((a,b)=>b.z-a.z);
    const blocking=hits.find(h=>h.bid!=null && blds[h.bid] && h.z>z+.01);
    if(!blocking) throw Error('No blocker');
    const shell=blds[blocking.bid];
    const overlap=list=>cuts.intersection(list[active[i].index].rings,shell.rings).reduce((s,p)=>s+areaOf(p),0);
    const cover={bid:blocking.bid,id:shell.id,src:shell.src,above:blocking.z-z,
      before:overlap(blds),after:overlap(updated.buildings)};
    let tested=pair;
    if(cover.after>1e-7){
      const item=active[i],edit=selection.bundle.edits.find(e=>e.index===item.original);
      const wall=[bounds(bldGeo,blocking.bid)[0],bldGeo.userData.roofZ[blocking.bid]-(shell.low?.low??0)];
      const candidate=resolveConflict(edit,shell,item.range,wall);
      if(candidate.reason==='candidate' && !selection.targets.some(t=>t.original===item.original)){
        const changed=updated.buildings.slice();
        changed[item.index]={...changed[item.index],rings:candidate.rings};
        const final=assemble({...updated,buildings:changed});
        if(String(bounds(final,item.index))!==String(item.range)) throw Error('Shifted attachment');
        cover.repaired=overlap(changed);
        cover.extra=candidate.extra;
        cover.rings=candidate.rings;
        tested=[pair[1],final];
      }
    }
    return {cover,hits:hits.slice(0,8),camera:d.camera(),images:"""


def build():
    shoot=replace((HERE/'shoot.js').read_text(),'const poses={','const poses={'+POSES)
    shoot=replace(shoot,'return {camera:d.camera(),images:',TRACE)
    shoot=replace(shoot,"kind==='section'?conflict.n:undefined","kind==='seam'?blocking.bid:undefined")
    shoot=replace(shoot,'(test?trialPair:pair).map','tested.map')
    code=replace((HERE/'viewer.mjs').read_text(),'scene/viewer','scene/orbit/viewer')
    code=replace(code,"read('shoot.js')",json.dumps(shoot))
    with tempfile.NamedTemporaryFile(mode='w',suffix='.mjs',dir=HERE) as f:
        f.write(code)
        f.flush()
        subprocess.run(['node',f.name],check=True)


def shoot(page,errors,job,i):
    site,args,tag=job
    key=site['name']
    base=read(ROOT/key/'checkpoint.json')
    if base['tag']!=tag:
        raise ValueError('Stale '+key)
    folder=DEST/(key+'-'+str(i))
    folder.mkdir(parents=True,exist_ok=True)
    page.evaluate('s=>labAPI.load(s)',site)
    page.evaluate("a=>{document.querySelector('#lab').contentWindow.__sceneInput=a}",args)
    current=page.evaluate("labAPI.show('after')")
    if current['active']!=base['active'] or current['metrics']!=base['metrics']:
        raise ValueError('Different attachments '+key)
    j=next(j for j,a in enumerate(current['active']) if a['original']==i)
    hashes={}
    shots={}
    for label in ['across','left','right','close','seam']:
        raw=page.evaluate('a=>'+VIEW+'.__sceneShot(...a)',[label,j])
        shots[label]=save(folder,label,raw,hashes)
    if errors:
        raise RuntimeError(errors)
    write(folder/'checkpoint.json',dict(tag=tag,images=hashes,shots=shots,original=i,
                                       runner=digest(Path(__file__))))
    print(key,i,[v['changed'] for v in shots.values()],shots['close']['hits'][:3],flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--keys',nargs='+',required=True)
    parser.add_argument('--running',action='store_true')
    a=parser.parse_args()
    jobs=inputs()
    build()
    server=None if a.running else start()
    try:
        render.ROOT=DEST
        with sync_playwright() as p:
            browser=session(p)
            page,errors=open_lab(browser)
            page.set_viewport_size(dict(width=400,height=358))
            page.route('**/assets/*',render.serve)
            page.route('**/web/viewer.html?*',render.serve)
            for target in a.keys:
                key,i=target.split('-')
                shoot(page,errors,jobs[key],int(i))
            browser.close()
    finally:
        if server:
            server.terminate()
            server.wait()
