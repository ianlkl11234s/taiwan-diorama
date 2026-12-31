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
  if(!frame || !globalThis.crypto?.subtle) return null;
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
