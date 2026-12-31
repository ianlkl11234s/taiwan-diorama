import {tmerc} from '../../../web/gen/geom.js';
import {HeightGrid,buildSurface,sampleE} from '../../../web/geometry.js';
import {dropBuried,preparePlaces} from '../../../web/places-adapter.js';
import {planPlaces} from '../../../web/places/spatial.js';
import {selections} from '../../../web/places/landmark-studio/registry.js';
import rules from '../../../docs/landmark-studio/viewer-allowlist.json';
import {uniqueHost} from './contract.mjs';
import {Group} from 'three';

function check(condition,message) {
  if (!condition) throw Error(message);
}

export async function inspect({key,raw,fail=false}) {
  const pack=JSON.parse(raw,(k,v)=>{
    if(typeof v?.binary!=='string')return v;
    const buffer=Uint8Array.from(atob(v.binary),ch=>ch.charCodeAt(0)).buffer;
    return v.type==='ArrayBuffer'?buffer:new window[v.type](buffer);
  });
  const {meta,roads,features:feats,water,buildings:blds}=pack;
  const project=tmerc(meta.center.lon,meta.center.lat).fwd;
  const half=meta.size_m/2,grid=new HeightGrid(meta,pack.height),base=meta.base_m||0;
  for(let i=0;i<grid.data.length;i++)grid.data[i]-=base;
  for(const w of water)if(w.level!==undefined){w.level-=base;w.bottom-=base}
  const surf=buildSurface(grid,half,512,water,meta.sea?(meta.sea.level_m||0)-base:null,
    !base&&pack.cover?.water,roads,blds,pack.marine);
  const rawIndices=new Map(blds.map((b,i)=>[b,i]));
  await dropBuried(blds,feats,{project,half});
  const original=blds.slice(), before=JSON.stringify([blds,feats,water,roads,meta]);
  const parent=new Map(blds.filter(b=>b.on!==undefined).map(b=>[b,blds[b.on]]));
  const tanks=feats.tanks.map(t=>[t,blds[t[4]]]);
  const named=blds.filter(b=>b.lm);
  const at=(x,y)=>sampleE(surf.E,half,512,x,y);
  const landmarks=()=>named.map(b=>[b.id,b.lm,b.lm_name,b.h,b.rings.map(r=>r.map(([x,y])=>at(x,y)))]);
  const protectedBefore=JSON.stringify(landmarks());
  const transport=()=>JSON.stringify([roads,feats.elevated,feats.bridges,water]);
  const streets=transport(),beds=surf.WL.slice(),elevation=surf.E.slice();
  const opts={project,half,surf,blds,feats,meta};
  if(fail){
    let failed=false;
    try { await preparePlaces(opts) } catch { failed=true }
    check(failed && before===JSON.stringify([blds,feats,water,roads,meta]),'failed import modified scene');
    check(elevation.every((v,i)=>v===surf.E[i]),'failed import modified terrain');
    return {failed};
  }
  const plan=await planPlaces({project,half});
  const candidate=plan.find(p=>p.id===key && Object.hasOwn(selections,key));
  const hits=candidate?blds.filter(b=>b.on===undefined && candidate.omit(b.rings[0])):[];
  const rule=rules[key];
  const exact=!!candidate && uniqueHost(rule,blds,hits);
  const layer=await preparePlaces(opts);
  const kept=new Set(blds);
  const removed=original.filter(b=>!kept.has(b));
  const expected=new Set(original.filter(b=>b.on===undefined && plan.some(p=>p.omit(b.rings[0]))));
  for(const [b,owner] of parent)if(expected.has(owner))expected.add(b);
  check(expected.size===removed.length && removed.every(b=>expected.has(b)),'unexpected suppression');
  check(named.every(b=>kept.has(b)),'removed registered landmark');
  check(blds.every(b=>!parent.has(b) || blds[b.on]===parent.get(b)),'orphan roof');
  const valid=tanks.filter(([,owner])=>kept.has(owner));
  check(valid.length===feats.tanks.length && valid.every(([t,owner],i)=>
    feats.tanks[i]===t && blds[t[4]]===owner),'tank host changed');
  if(rule && candidate){
    check(exact && plan.length===1 && removed.length===1 && removed[0]===hits[0],'ambiguous host');
    check(candidate.omit(hits[0].rings[0]) && !candidate.omit([[310,310],[311,310],[310,311]]),'outline');
  }
  const trees=new Float32Array(pack.trees);
  const retained=layer?.grade(trees)??trees;
  check(streets===transport(),'transport or water data changed');
  check(beds.every((v,i)=>Object.is(surf.WL[i],v) && (!Number.isFinite(v)||elevation[i]===surf.E[i])),'water grading');
  const model=new Group();
  const mounted=layer?.mount({model,theme:()=>({id:'city',colorLandmarks:true,building:{color:0xeeeeee}}),
    clock:t=>t,attachCityLayer:()=>()=>{}});
  const active=mounted?.state().active??[];
  const groups=[];
  model.traverse(g=>{if(g.userData.placeId)groups.push(g.userData.placeId)});
  check(new Set(groups).size===groups.length && groups.length===plan.length &&
    plan.every(p=>groups.includes(p.id) && active.includes(p.id)),'missing or duplicate model');
  const protectedGrade=protectedBefore===JSON.stringify(landmarks());
  const removedAt=removed.map(b=>rawIndices.get(b));
  const result={groups,removedAt,exact,protectedGrade,named:named.map(b=>b.lm),
    tanksRemoved:tanks.length-valid.length,treesRemoved:(trees.length-retained.length)/3};
  mounted?.dispose();
  check(!model.children.length,'undisposed group');
  return result;
}
