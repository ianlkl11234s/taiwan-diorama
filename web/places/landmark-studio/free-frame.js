// Local metres in the current projection, independent of the anchor and crop.
// Match the surveyed footprint, never a radius or a translated place name alone.
import sites from './sites.json' with {type:'json'};
import { inRing, polyArea, distSeg } from '../../gen/geom.js';
import { planPlaces } from '../spatial.js';

import clipping from 'polygon-clipping';

const area = polys => polys.reduce((sum,p)=>sum+polyArea(p),0);
export function localSites(project,half,clipRing) {
  const result=[];
  for(const [id,row] of Object.entries(sites)){
    const [x,y]=project(...row.center);
    const margin=Math.hypot(...row.size.slice(0,2))*.5+2;
    if(Math.max(Math.abs(x),Math.abs(y))+margin>=half)continue;
    if(clipRing && (!inRing(x,y,clipRing)||clipRing.some(([u,v],i)=>
      distSeg(x,y,u,v,...clipRing[(i+1)%clipRing.length])<margin)))continue;
    const rings=row.outlines.map(r=>r.map(([u,v])=>[x+u,y-v]));
    result.push({id,row,rings,x,y,margin});
  }
  return result;
}
export function hostsFor(site,blds) {
  const {rings,x,y,margin}=site, shapes=rings.map(r=>[r]);
  const hits=new Set();
  let shared=0;
  for(const b of blds){
    const r=b.rings?.[0];
    if(!r || b.on!==undefined || b.min_h>0 || !r.some(([u,v])=>Math.abs(u-x)<margin+8&&Math.abs(v-y)<margin+8) && !inRing(x,y,r))continue;
    const a=area(clipping.intersection(b.rings, shapes));
    if(a<.15)continue;
    if(b.lm || b.lm_name || b.lm_at || a<.78*polyArea(b.rings))return null;
    hits.add(r);shared+=a;
  }
  // A mapped lighthouse may have no building polygon. Never remove a
  // conflicting footprint to make room for a beacon.
  if(site.row.beacon && !hits.size)return hits;
  const coverage=shared/area(shapes);
  return hits.size && coverage>=.76 && coverage<=1.04 ? hits : null;
}

export async function matchLocalSites(sitesInFrame,{blds,project,half,clipRing,plan,dry}) {
  const accepted=new Map();
  for(const site of sitesInFrame){
    const {id,row,rings}=site;
    try{
      if(!dry(site.x,site.y)||!rings.every(r=>r.every(([x,y])=>dry(x,y))))continue;
      const prior=plan.find(p=>p.id===id);
      if(prior && !row.refine)continue;
      if(plan.some(p=>p!==prior && rings.some(r=>p.omit(r))))continue;
      const hosts=hostsFor(site,blds);
      if(!hosts && !prior)continue;
      const {resolveStudio}=await import('./registry.js');
      const model=await resolveStudio(id);
      const [p]=await planPlaces({project,half,clipRing,addition:{id,model}});
      if(!p)continue;
      // Existing authored sites retain their precise replacement domain.
      p.omit=prior ? prior.omit : r=>hosts.has(r);
      if(prior)plan.splice(plan.indexOf(prior),1,p);
      else plan.push(p);
      accepted.set(id,model);
    }catch(error){ console.warn('保留原建築',id,error); }
  }
  return accepted;
}
