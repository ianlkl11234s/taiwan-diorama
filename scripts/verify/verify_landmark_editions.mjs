// Optional positional argument: local packs produced by scripts/landmark-studio/pack.py
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { previewAt } from '../../web/places/landmark-studio/edition.js';
import { previewIds } from '../../web/places/landmark-studio/reviewed.js';
import { editionArgs } from '../../web/places/landmark-studio/compare.js';
import { rooftops } from '../../web/rooftops.js';
import { launchCloud } from '../art/cloud.mjs';
import sites from '../../web/places/landmark-studio/sites.json' with {type:'json'};
import cards from '../../public/landmarks/index.json' with {type:'json'};
import catalogue from '../../docs/landmark-studio/catalog.json' with {type:'json'};
import report from '../../docs/landmark-studio/geo-report.json' with {type:'json'};

// Removing a small building must not reroll the neighbours' equipment.
// Matrix comparison includes positions, orientation and the current roof Z.
{
  const blocks=Array.from({length:12},(_,i)=>{
    const x=i*50, w=i===0?10:42;
    return {h:10+i%4,rings:[[[x,0],[x+w,0],[x+w,40],[x,40]]]};
  });
  blocks[0].t=true;
  const seeds=new WeakMap(blocks.map((b,i)=>[b,i]));
  function inspect(blds,roofSeeds) {
    const {group}=rooftops({blds,roofSeeds,tops:blds.map(b=>b.h)});
    return group.children.map(mesh=>[mesh.name,...mesh.instanceMatrix.array]);
  }
  const before=inspect(blocks);
  assert(before.length>0);
  assert.notDeepEqual(inspect(blocks.slice(1)),before);
  assert.deepEqual(inspect(blocks.slice(1),seeds),before);
}

async function exercise([id,raw]) {
  const {admit}=await import('/web/places/landmark-studio/admission.js');
  const {preparePlaces,dropBuried}=await import('/web/places-adapter.js');
  const {tmerc}=await import('/web/gen/geom.js');
  const {fitRoads,fitDecks,clearStreets}=await import('/web/road-widths.js');
  const {HeightGrid,buildSurface,sampleE}=await import('/web/geometry.js');
  const check=(condition,message)=>{if(!condition)throw Error(id+' '+message)};
  const pack = JSON.parse(raw, (_,v) => {
    if (!v?.binary) return v;
    const buffer = Uint8Array.from(atob(v.binary),c=>c.charCodeAt(0)).buffer;
    return v.type === 'ArrayBuffer' ? buffer : new globalThis[v.type](buffer);
  });
  const {meta,buildings:blds,features:feats,water,roads} = pack;
  const galleryReview = await admit(id,pack);
  if (id==='fragrant') check(!galleryReview,'pending post-trim outline');
  else check(galleryReview?.id===id,'unexpected rejection');
  for (const change of [{clip:{}},{args:{seed:1}},{generator:'other'},{missing:['trees']},{satellite:false}]) {
    check(!await admit(id,{...pack,meta:{...meta,...change}}),'metadata');
  }
  check(!await admit(id,{...pack,roads:[...roads,{}]}),'altered roads');
  check(!await admit('all',pack),'invalid key');
  const project=tmerc(meta.center.lon,meta.center.lat).fwd;
  const half=meta.size_m/2, grid=new HeightGrid(meta,pack.height), base=meta.base_m||0;
  for(let i=0;i<grid.data.length;i++) grid.data[i]-=base;
  for(const w of water) if(w.level!==undefined){w.level-=base;w.bottom-=base}
  const surf=buildSurface(grid,half,512,water,meta.sea?(meta.sea.level_m||0)-base:null,
    !base&&pack.cover?.water,roads,blds,pack.marine);
  fitRoads(roads,blds,(x,y)=>sampleE(surf.E,half,surf.N,x,y));
  fitDecks(feats.elevated||[],roads);
  clearStreets(blds,roads,feats.tanks);
  await dropBuried(blds,feats,{project,half});
  if (id==='fragrant') {
    const rule=pack.buildings.find(b=>b.id===14022365028040);
    const source=JSON.parse(raw).buildings.find(b=>b.id===rule.id);
    check(JSON.stringify(rule.rings)!==JSON.stringify(source.rings),'reassess preserved outline');
    return null;
  }
  const original=blds.slice();
  const host=original.find(b=>b.pn===galleryReview.name);
  check(host,'host missing');
  const before=JSON.stringify([blds,feats,water,roads,meta]);
  const protectedLayers=JSON.stringify([water,roads,feats.elevated,feats.bridges]);
  const levels=surf.WL.slice(),elevations=surf.E.slice();
  const parents=new Map(blds.filter(b=>b.on!==undefined).map(b=>[b,blds[b.on]]));
  const tanks=feats.tanks.map(t=>blds[t[4]]).filter(owner=>owner!==host);
  const opts={project,half,surf,blds,feats,meta};
  check(!await preparePlaces(opts),'legacy place conflict');
  let failed=false;
  try{
    await preparePlaces({...opts,galleryReview:{...galleryReview,
      load:async()=>{throw Error('unavailable model')}}});
  }catch(error){failed=error.message==='unavailable model'}
  check(failed,'missing model');
  for (const extra of [{...host,id:-1},{...host,id:host.id},{on:blds.indexOf(host)}]) {
    check(!await preparePlaces({...opts,blds:[...blds,extra],galleryReview}),'unexpected replacement');
  }
  check(JSON.stringify([blds,feats,water,roads,meta])===before,'mutated before approval');
  const layer=await preparePlaces({...opts,galleryReview});
  check(layer,'model failed');
  check(!blds.includes(host)&&original.length===blds.length+1,'wrong removal');
  check(original.every((b,i)=>b===host||layer.roofSeeds.get(b)===i),'rooftop seeds');
  check(blds.every(b=>!parents.has(b)||blds[b.on]===parents.get(b)),'orphan roof');
  check(tanks.length===feats.tanks.length,'tank count');
  check(tanks.every((owner,i)=>blds[feats.tanks[i][4]]===owner),'tank owner');
  layer.grade(new Float32Array(pack.trees));
  check(JSON.stringify([water,roads,feats.elevated,feats.bridges])===protectedLayers,'streets or water');
  check(levels.every((v,i)=>Object.is(v,surf.WL[i])&&(!Number.isFinite(v)||elevations[i]===surf.E[i])),'water grading');
  return host.id;
}
for (const id of previewIds) {
  assert.match(id,/^[a-z0-9-]+$/);
  const {lon,lat}=cards.find(card=>card.id===id);
  assert.equal(catalogue.find(row=>row.id===id).visual,'pass');
  assert.equal(report[id].waterM2,0);
  assert.deepEqual(report[id].otherIntersectionsM2,[]);
  assert.deepEqual(report[id].roadEnvelope,[]);
  const pack={local:true,center:{lon,lat},size_m:800,landmark:id};
  assert.equal(editionArgs(pack),'&landmark='+id);
  assert.equal(editionArgs({...pack,original:true}),'&landmark='+id+'&original=1');
  for(const override of [{size_m:1400},{clip:{}},{shape:{}},{local:false},{center:{}},
    {center:{lon:lon+1e-7,lat}},{landmark:'all'},{landmark:'constructor'}]){
    assert.equal(editionArgs({...pack,...override}),'');
  }

}
for(const [id,site] of Object.entries(sites)){
  const [lon,lat]=site.center;
  assert.equal(Boolean(previewAt(id,{center:{lon,lat},size_m:800})),previewIds.has(id));
}
console.log('PASS gallery scope',previewIds.size,'enabled of',Object.keys(sites).length);
if (process.argv[2]) {
  const browser=await launchCloud();
  try {
    const p=await browser.newPage();
    await p.goto(new URL('web/gen/test.html',process.env.LAB_URL||'http://127.0.0.1:4391/').href);
    for (const id of [...previewIds,'fragrant']) {
      const raw=fs.readFileSync(process.argv[2]+'/'+id+'.json','utf8');
      const host=await p.evaluate(exercise,[id,raw]);
      console.log(host===null?'PASS retained after road clearance':'PASS exact replacement',id,host);
    }
  } finally { await browser.close() }
}
