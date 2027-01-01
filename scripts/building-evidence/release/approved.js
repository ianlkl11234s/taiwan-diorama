// Browser adapter. The six isolated experiments and one unresolved conflict
// are intentionally absent. No original polygons are shipped in this ledger.
import manifest from './approved.json' with {type:'json'};
import {plan} from '../support/fit.js';
import {finish} from '../cohort/finish.js';
import {fingerprint} from './identity.js';

export function selectFrame(meta){
  if(meta?.clip || !Number.isFinite(meta?.center?.lon) || !Number.isFinite(meta?.center?.lat)) return;
  return manifest.find(([,lon,lat,size])=>meta?.size_m===size &&
    Math.abs(meta.center?.lon-lon)<1e-9 && Math.abs(meta.center?.lat-lat)<1e-9);
}

export function bindApproved(meta,buildings){
  const frame=selectFrame(meta);
  if(!frame) return freeFrame(meta,buildings);
  if(!globalThis.crypto?.subtle) return null;
  const [key,,,,rows]=frame;
  const ids=new Set(rows.map(r=>r[0]));
  const links=buildings.filter(b=>b.src==='roof_add' && ids.has(buildings[b.on]?.id))
    .map(b=>[b,buildings[b.on]]);
  // Bind before campus and settlement replacement. Resolve immediately before
  // buildingGeometry. Never mutate a Worker pack, not even on partial failure.
  return async (list,features,reserved)=>{
    if(!Array.isArray(features?.tanks) || !Array.isArray(list)) return null;
    const positions=new Map(list.map((b,i)=>[b,i])),parents=new Set(list.map(b=>b.on));
    const changes=new Map(),matched=new Set();
    for(const [roof,host] of links){
      const i=positions.get(roof);
      if(i===undefined || roof.on!==positions.get(host) || !Number.isInteger(roof.on)) continue;
      const tanks=features.tanks.filter(t=>t[4]===i);
      const {edit}=plan({i,roof,host,tanks,children:parents.has(i)},reserved);
      if(!edit) continue;
      for(const [id,hash,tip] of rows){
        if(id!==edit.id) continue;
        const rings=tip?finish(edit):edit.to;
        if(await fingerprint(edit,rings)!==hash) continue;
        if(matched.has(hash) || changes.has(i)) return null;
        matched.add(hash);
        changes.set(i,{...roof,rings});
      }
    }
    if(changes.size!==rows.length) return null;
    return {key,indices:[...changes.keys()],buildings:list.map((v,i)=>changes.get(i)??v)};
  };
}

// Reviewed hashes include frame-local coordinates. Recompute support instead
// of claiming an exact match when the observer moves the frame.
function freeFrame(meta,buildings){
  if(!Number.isFinite(meta?.center?.lon)||!Number.isFinite(meta.center.lat)||
     !Number.isFinite(meta.size_m)||meta.size_m<=0||!Array.isArray(buildings))return null;
  const half=meta.size_m/2;
  const links=[];
  for(const roof of buildings){
    if(roof.src!=='roof_add'||!Number.isInteger(roof.on))continue;
    const host=buildings[roof.on];
    if(!host?.id || host.id===14010084051720 || !host.rings?.length || host.poi ||
        host.rings.some(r=>r.some(([x,y])=>Math.max(Math.abs(x),Math.abs(y))>=half-1)))continue;
    links.push([roof,host]);
  }
  if(!links.length)return null;
  return async(list,features,reserved)=>{
    if(!Array.isArray(features?.tanks))return null;
    const owners=new Map(),positions=new Map(list.map((b,i)=>[b,i])), parents=new Set(list.map(b=>b.on));
    for(const t of features.tanks){
      if(!owners.has(t[4]))owners.set(t[4],[]);
      owners.get(t[4]).push(t);
    }
    const changes=new Map();
    for(const [roof,host] of links){
      const i=positions.get(roof);
      if(i===undefined||roof.on!==positions.get(host)||!owners.has(i))continue;
      const {edit}=plan({i,roof,host,tanks:owners.get(i),children:parents.has(i)},reserved);
      if(edit)changes.set(i,{...roof,rings:edit.to});
    }
    return changes.size?{key:'procedural',indices:[...changes.keys()],buildings:list.map((b,i)=>changes.get(i)??b)}:null;
  };
}
