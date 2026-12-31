"""All-mode, clip boundary, lazy imports, adjacent sites, graded surface and beacon checks."""
import argparse,json,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--cache',type=Path,default=Path('work/landmark-studio/packs'))
parser.add_argument('--port',type=int,default=4391)
args=parser.parse_args()
url=f'http://127.0.0.1:{args.port}/web/gen/test.html?studio=all'
check="""async ([key,raw,markers])=>{
  const {planPlaces}=await import('/web/places/spatial.js');
  const {preparePlaces}=await import('/web/places-adapter.js');
  const {tmerc}=await import('/web/gen/geom.js');
  const {HeightGrid,buildSurface,sampleE}=await import('/web/geometry.js');
  const {selections}=await import('/web/places/landmark-studio/registry.js');
  const {meta,height,buildings,water,roads,features,cover}=JSON.parse(raw,(k,v)=>{
    if(!v?.binary)return v;
    const buf=Uint8Array.from(atob(v.binary),c=>c.charCodeAt(0)).buffer;
    return v.type==='ArrayBuffer'?buf:new window[v.type](buf)
  });
  const half=meta.size_m/2,project=tmerc(meta.center.lon,meta.center.lat).fwd;
  const grid=new HeightGrid(meta,height),base=meta.base_m||0;
  for(let i=0;i<grid.data.length;i++)grid.data[i]-=base;
  for(const w of water)if(w.level!==undefined){w.level-=base;w.bottom-=base}
  const surf=buildSurface(grid,half,512,water,meta.sea?(meta.sea.level_m||0)-base:null,
                          !base&&cover?.water,roads,buildings);
  const plan=await planPlaces({project,half});
  const planned=plan.filter(p=>Object.hasOwn(selections,p.id));
  const before=buildings.slice(),levels=surf.WL.slice(),e=surf.E.slice();
  const transport=JSON.stringify([roads,features.elevated,water]);
  const result=await preparePlaces({project,half,surf,blds:buildings,feats:features,meta});
  result.grade(new Float32Array());
  const kept=new Set(buildings);
  const removed=before.filter(b=>!kept.has(b));
  const unexpected=removed.filter(b=>b.on===undefined&&!planned.some(p=>p.omit(b.rings[0])));
  const beds=levels.every((level,i)=>Object.is(level,surf.WL[i])&&(!Number.isFinite(level)||e[i]===surf.E[i]));
  const beacon=markers.find(m=>m[2]===selections[key].name);
  const joins=beacon?result.beacons.map(([x,y])=>{
    const [u,v]=project(...beacon);return Math.hypot(x-u,y-v)
  }).filter(d=>d<150):[];
  const homes=planned.map(p=>[p.id,result.has(p.id),sampleE(surf.E,half,512,p.x,p.y)]);
  return {homes,beds,transport:transport===JSON.stringify([roads,features.elevated,water]),
          unexpected:unexpected.length,removed:removed.length,joins};
}"""
markers=json.loads(Path('web/gen/coastal-sites.json').read_text())['lighthouses']
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page()
    modules=set()
    def record(req):
        if '/landmark-studio/models/' in req.url:modules.add(Path(req.url.split('?')[0]).stem)
    page.on('request',record)
    page.goto(url)
    assert not modules
    clipped=page.evaluate("""async()=>{
      const {planPlaces}=await import('/web/places/spatial.js');
      const {tmerc}=await import('/web/gen/geom.js');
      const project=tmerc(121.5182033,25.0352844).fwd;
      const clipRing=[[300,300],[390,300],[390,390],[300,390]];
      return (await planPlaces({project,half:400,clipRing})).map(p=>p.id);
    }""")
    assert 'theatre' not in clipped and 'concert' not in clipped and not modules,clipped
    expected=set()
    for k in ('theatre','hayashi','baisha','eluanbi','sandiao'):
        result=page.evaluate(check,[k,(args.cache/(k+'.json')).read_text(),markers])
        print(k,result,flush=True)
        assert result['beds'] and result['transport'] and not result['unexpected']
        ids={id for id,present,h in result['homes'] if present and h is not None}
        assert k in ids
        if k=='theatre':assert 'concert' in ids
        if k in ('baisha','eluanbi','sandiao'):assert len(result['joins'])==1
        expected.update(ids)
        assert modules==expected,(modules,expected)
    browser.close()
