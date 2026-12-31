"""Cross-check an apparent gap against the real rendered baseline meshes."""
import argparse
from compare import WORK, OUT, VIEW, session, read, save, open_lab, serve, sync_playwright, digest, write

# Probe the original terrain triangles, not the DEM sampler used to plan walls.
# This is a secondary measurement of a horizontal plinth, not an eligibility rule.
PROBE="""id=>{
  const {THREE,terrain,buildings,blds}=VIEW.__diorama._dbg();
  const bid=blds.findIndex(b=>b.id===id);
  const b=blds[bid];
  if(!b || blds.filter(v=>v.id===id).length!==1 || b.min_h || b.lm || b.arcade ||
     b.manual || b.on!==undefined || b.rings.length!==1)throw Error('Expected one ordinary building');
  const {aBid,position}=buildings.geometry.attributes;
  let bottom=Infinity;
  for(let j=0;j<aBid.count;j++)if(aBid.getX(j)===bid)
    bottom=Math.min(bottom,position.getY(j)*1000);
  if(!Number.isFinite(bottom))throw Error('Missing building mesh');
  const ring=b.rings[0], samples=[];
  for(const [i,[a,c]] of ring.entries()){
    const [u,v]=ring[(i+1)%ring.length];
    const steps=Math.ceil(Math.hypot(a-u,c-v)*4);
    for(let j=0;j<steps;j++){
      const x=a+(u-a)*j/steps,y=c+(v-c)*j/steps;
      const pt=terrain.localToWorld(new THREE.Vector3(x/1000,10,-y/1000));
      const hit=new THREE.Raycaster(pt,new THREE.Vector3(0,-1,0)).intersectObject(terrain,false)[0];
      if(!hit)throw Error('Missing terrain');
      samples.push([x,y,terrain.worldToLocal(hit.point).y*1000]);
    }
  }
  if(!samples.length)throw Error('Degenerate polygon');
  const lowest=samples.reduce((p,q)=>p[2]<q[2]?p:q);
  return {id,bid,src:b.src,bottom,lowest,clearance:bottom-lowest[2],samples:samples.length,
          center:[0,1].map(i=>ring.reduce((sum,p)=>sum+p[i],0)/ring.length)};
}""".replace('VIEW',VIEW)


def inspect(browser,key,source):
    path=OUT/key/'checkpoint.json'
    cp=read(path)
    if cp['site']['name']!=key or cp['landmark']:
        raise ValueError('Incompatible frame')
    page,errors=open_lab(browser)
    page.set_viewport_size(dict(width=400,height=358))
    page.route('**/assets/*',serve)
    page.route('**/web/viewer.html?*',serve)
    page.evaluate('s=>labAPI.load(s)',cp['site'])
    page.evaluate("s=>{document.querySelector('#lab').contentWindow.__reliefSite=s}",cp['site'])
    info=page.evaluate("()=>labAPI.show('before')")
    if info['walls']!=cp['walls'] or info['edits']!=cp['edits']:
        raise ValueError('Scene changed')
    probe=page.evaluate(PROBE,source)
    dest=WORK/'contact'/key/str(source)
    dest.mkdir(exist_ok=True,parents=True)
    hashes,shots={},{}
    for i,az in enumerate((0,90,180,270)):
        pose=[az,24,44,*probe['center'],probe['lowest'][2]+1]
        view=page.evaluate('a=>'+VIEW+'.__reliefShot("detail",a)',pose)
        label='side-'+str(i)
        shots[label]=save(dest,label,view,hashes)
    if errors:
        raise ValueError(errors)
    write(dest/'checkpoint.json',dict(tag=cp['tag'],parent=digest(path),probe=probe,shots=shots,images=hashes))
    print(key,probe,flush=True)
    page.context.close()


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('frame',type=str)
    p.add_argument('source',type=int)
    args=p.parse_args()
    if len(args.frame)!=4 or not args.frame.startswith('f') or not args.frame[1:].isdigit():
        p.error('Expected ordinary frame ID')
    with sync_playwright() as pw:
        browser=session(pw)
        inspect(browser,args.frame,args.source)
        browser.close()
