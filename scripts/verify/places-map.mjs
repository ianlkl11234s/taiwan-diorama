import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {locations,loadPlaces} from '../../web/places/index.js';
import {newPlaces} from '../../web/places/catalog.js';
import {spatialSite,planPlaces} from '../../web/places/spatial.js';
import {airportLimit} from '../../web/places/limits.js';
import {tmerc} from '../../web/gen/geom.js';

const file=new URL('../../web/places/extents.json',import.meta.url);
const outlineFile=new URL('../../web/places/outlines.json',import.meta.url);
// Outlines come from the models themselves, so a changed model cannot keep an old one.
const {sites}=await import('../../web/places/landmarks.js');
const {footprint}=await import('../../web/places/outline.js');
const outlines=Object.fromEntries(Object.entries(sites).filter(([,s])=>s.radius>0 && !s.outlines).map(([id,s])=>[id,footprint(s.create().group)]));
const extents={};
for (const id of Object.keys(locations)) {
  const {west,east,south,north}=(await spatialSite(id)).extent;
  const box=[Math.floor(west),Math.ceil(east),Math.floor(south),Math.ceil(north)].map(v=>v+0);
  assert(box.every(Number.isFinite),id);
  extents[id]=box;
}
if (process.argv.includes('--write')) {
  writeFileSync(file,JSON.stringify(extents).replaceAll('],','],\n')+'\n');
  writeFileSync(outlineFile,JSON.stringify(outlines).replaceAll(']],',']],\n')+'\n');
  console.log('Updated extents. Run again without --write to verify.');
  process.exit(0);
}
assert.deepEqual(JSON.parse(readFileSync(outlineFile)),outlines,'Run with --write after changing a landmark model');
assert.deepEqual(JSON.parse(readFileSync(file)),extents,'Run with --write after updating place footprints');
const ids=Object.keys(locations);
for(const id of ids) {
  const project=tmerc(...locations[id]).fwd;
  const half=airportLimit(...locations[id])*500;
  const plan=await planPlaces({project,half});
  assert(plan.some(p=>p.id===id),id);
  assert(plan.every(p=>Number.isFinite(p.weight(0,0))));
  if (newPlaces[id]?.kind==='airfield') {
    const {default:fields}=await import('../../web/places/airfields.json',{with:{type:'json'}});
    for (const r of fields[id].runways) for(const [x,z] of [r.a,r.b]) {
      assert(Math.max(Math.abs(x),Math.abs(z))<=half,id+' runway clipped');
      assert.equal(plan.find(p=>p.id===id).weight(x,-z),1);
    }
  }
  const layer=await loadPlaces({project,accept:k=>k===id,inside:()=>true,base:()=>20,night:true,turnaround:true,terrain:(x,y)=>20+x*.02});
  assert.equal(layer.groups.length,1,id);
  const p=plan.find(p=>p.id===id), data=layer.groups[0].userData;
  p.includePavement?.(data);
  for(const [x,z] of data.standPad||[]) assert.equal(p.weight(x,-z,1),1,id+' stand');
  for(const {a,b} of data.apronLinks||[]) for(let j=0;j<=10;j++) {
    assert.equal(p.weight(a[0]+(b[0]-a[0])*j/10,-a[1]-(b[1]-a[1])*j/10),1,id+' apron link');
  }
  for(const t of [0,48,80]) {
    layer.seek(t);
    layer.groups[0].updateMatrixWorld(true);
    layer.groups[0].traverse(o=>assert(o.matrixWorld.elements.every(Number.isFinite),id));
  }
  layer.dispose();
}
// Homes beside Songshan (x east, z south) stay standing on their own ground.
{
  const plan=(await planPlaces({project:tmerc(...locations.airport).fwd,half:1500})).find(p=>p.id==='airport');
  const block=(x,z)=>[[x-4,-z-4],[x+4,-z-4],[x+4,-z+4],[x-4,-z+4]];
  for(const [x,z] of [[-1167,144],[-1126,113],[-1088,121],[-1057,121],[-1032,122],[-949,123],[-499,465],[-486,528],[-474,466],[-456,521],[-435,498],[-407,477]]) {
    assert(!plan.omit(block(x,z)),`Songshan removes a neighbour at ${x},${z}`);
    assert.equal(plan.weight(x,-z),0,`Songshan levels a neighbour at ${x},${z}`);
  }
  for(const [x,z] of [[250,525],[-85,560]]) assert(plan.omit(block(x,z)),'Songshan terminal is drawn twice');
}
const near=tmerc(121.220,25.072).fwd;
assert((await planPlaces({project:near,half:500})).some(p=>p.id==='RCTP'));
assert.deepEqual(await planPlaces({project:tmerc(121.5648,25.0337).fwd,half:800}),[]);
assert.deepEqual(await planPlaces({project:tmerc(...locations.luce).fwd,half:400,
  clipRing:[[320,320],[380,320],[380,380]]}).then(ps=>ps.filter(p=>p.id==='luce')),[]);
console.log(ids.length,'map sites, runway fit, terrain, clipped selections and disposal passed');
