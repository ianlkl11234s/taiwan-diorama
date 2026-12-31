"""Capture the real viewer. Optional --cache reads locally generated Worker packs."""
import argparse,base64,json,shutil,time
from pathlib import Path
from playwright.sync_api import sync_playwright

sites = json.loads(Path('web/places/landmark-studio/sites.json').read_text())
parser = argparse.ArgumentParser()
parser.add_argument('ids', nargs='*')
parser.add_argument('--cache',type=Path)
parser.add_argument('--sources',action='store_true',help='Cache public assets using curl and local data/')
parser.add_argument('--port',type=int,default=4391)
parser.add_argument('--phase',choices=['before','after','both'], default='both')
parser.add_argument('--resume',action='store_true')
parser.add_argument('--control',action='store_true',help='Measure an unchanged viewer with the target group hidden/shown')
parser.add_argument('--output',type=Path,default=Path('work/landmark-studio'))
args=parser.parse_args()
out=args.output
out.mkdir(exist_ok=True,parents=True)
seed="""let seed=20261211;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
if(self!==top){
  const next=requestAnimationFrame.bind(window);
  window.requestAnimationFrame=cb=>next(t=>{if(!window.__diorama?.settled)cb(t)});
}"""
measure="""([index,theme,id])=>{
 const {d,aim}=studio;
 if(theme)d.setStyle(theme);
 const shot=aim(index);
 d.setCityFrame(0);
 const {renderer,model,blds}=d._dbg();
 const gl=renderer.getContext(), px=new Uint8Array(4);
 const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
 d.renderNow();
 sync();
 const image=renderer.domElement.toDataURL('image/png').split(',')[1];
 let meshes=0,triangles=0,timing=null;
 model.traverse(g=>{
   if(g.userData.placeId!==id)return;
   timing=g.userData.studio;
   g.traverse(m=>{
     if(!m.isMesh)return;
     meshes++;
     triangles+=(m.geometry.index||m.geometry.attributes.position).count/3;
   });
 });
 let samples=[];
 if(!index&&!theme)for(let i=0;i<3;i++){
   const t=performance.now();d.renderSync();sync();samples.push(performance.now()-t);
 }
 const {calls,triangles:sceneTriangles}=renderer.info.render;
 return {image,shot,meshes,triangles,timing,buildings:blds.length,calls,sceneTriangles,
   geometries:renderer.info.memory.geometries,places:d.places(),transit:d.transit(),samples};
}"""
control="""id=>{
 const {d,aim}=studio;
 const shot=aim(0);
 d.setCityFrame(0);
 const {renderer,model}=d._dbg();
 const gl=renderer.getContext(),px=new Uint8Array(4);
 const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
 let group;
 model.traverse(o=>{if(o.userData.placeId===id)group=o});
 if(!group)throw Error(id+' not active');
 const frames=[];
 d.renderNow();
 sync();
 // One synchronous browser task prevents layer arrivals between the two arms.
 // Keep both the ground replacement and all other scene layers unchanged.
 try {
   for(let i=0;i<10;i++)for(const visible of i%2?[true,false]:[false,true]){
     group.visible=visible;
     const start=performance.now();
     d.renderSync();sync();
     const ms=performance.now()-start;
     const {calls,triangles}=renderer.info.render;
     if(i>=2) frames.push({visible,ms,calls,triangles});
   }
 } finally {group.visible=true}
 return {shot,frames};
}"""
def capture(browser,key,phase):
    path=out/f'{key}-{phase}.json'
    if args.control:path=out/f'{key}-control.json'
    if args.resume and path.exists() and not args.control:
        checks=json.loads(path.read_text())
        required=['A'] if phase=='before' else list('ABCDE')
        if phase=='after' and key in ['ntm','makung','taichung']:required.extend(['white','jade'])
        if all(k in checks and checks[k].get('transit') is not None and
               (out/f'{key}-{phase}-{k}.png').exists() for k in required):return
    page=browser.new_page()
    errors=[]
    page.on('pageerror',lambda error:(print(str(error)),errors.append(str(error))))
    page.on('console',lambda m:print(m.location,m.text[:300]) if m.type=='error' or '精選地點' in m.text else None)
    page.add_init_script(seed)
    if args.sources:
        from sources import fetch
        page.route('https://*.itsmigu.com/**',fetch)
    if args.cache:
        raw=(args.cache/f'{key}.json').read_text()
        meta=json.loads(raw)['meta']
        x,y=sites[key]['center']
        if meta['center']!={'lon':x,'lat':y} or meta['size_m']!=800:
            raise ValueError('Stale pack, rebuild '+key)
        page.add_init_script("""if(self===top)window.studioPack=JSON.parse(%s,(k,v)=>{
          if(v?.binary==null || typeof v.binary!=='string')return v;
          const b=Uint8Array.from(atob(v.binary),c=>c.charCodeAt(0)).buffer;
          return v.type==='ArrayBuffer'?b:new window[v.type](b)
        })"""%json.dumps(raw))
    start=time.monotonic()
    try:
        url=f'http://127.0.0.1:{args.port}/web/places/landmark-studio/?capture&id='+key
        page.goto(url+('&before' if phase=='before' else ''),wait_until='domcontentloaded')
        page.wait_for_function('!!window.studio',polling=150,timeout=240000)
        # ready only covers the first render. Wait until optional rail and street
        # objects are present on both sides of every pair before freezing a frame.
        page.wait_for_function('studio.d.settled && !!studio.d.transit()',polling=100,timeout=90000)
        print('ready',key,time.monotonic()-start,flush=True)
        if args.control:
            result=page.evaluate(control,key)
            if errors:raise RuntimeError(errors)
            path.write_text(json.dumps(result,indent=2))
            print('control',key,flush=True)
            return
        results={}
        views=[(0,None)] if phase=='before' else [(i,None) for i in range(5)]
        if phase=='after' and key in ['ntm','makung','taichung']:
            views.extend([(1,'white'),(1,'jade')])
        for i,theme in views:
            data=page.evaluate(measure,[i,theme,key])
            suffix=theme or 'ABCDE'[i]
            (out/f'{key}-{phase}-{suffix}.png').write_bytes(base64.b64decode(data.pop('image')))
            results[suffix]=data
        if errors:raise RuntimeError(errors)
        if phase=='after':assert results['A']['meshes'],key
        path.write_text(json.dumps(results,indent=2))
        print(key,phase,round(time.monotonic()-start,1),results['A']['samples'],flush=True)
    finally:
        if errors:print(errors)
        page.close()

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--use-angle=gl-egl','--ignore-gpu-blocklist','--use-gl=angle','--disable-features=Vulkan','--disable-software-rasterizer','--ozone-platform=headless'],env=dict(__import__('os').environ,EGL_PLATFORM='surfaceless',LIBGL_ALWAYS_SOFTWARE='1',LP_NUM_THREADS='3'))
    browser=browser.new_context(viewport={"width":480,"height":360},reduced_motion="reduce")
    for key in args.ids or sites:
        assert key in sites
        for phase in ['after'] if args.control else (['before','after'] if args.phase=='both' else [args.phase]):
            capture(browser,key,phase)
