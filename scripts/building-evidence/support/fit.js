// A second, opt-in pass on procedural additions only. Coordinates in local metres.
import pc from 'polygon-clipping';
import {distRings, inPoly, polyArea, centroid} from '../../../web/gen/geom.js';
import {trimAddition} from '../refine.js';

const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const area = parts => parts.reduce((sum,p)=>sum+polyArea(p),0);
const locked = b => b.manual || b.review || b.lm || b.hip || b.low || b.refinement ||
  b.school || b.src==='campus' || b.wall || b.tone || b.rawH || b.t || b.split || b.special || b.min_h>0;

// web/geometry.js uses a decagon or a square rotated by 0.3 radians.
// Circumscribed disks include every corner regardless of orientation.
export function supported(rings, tanks, index) {
  return tanks.length>0 && tanks.every(t=>{
    const [x,y,r,h,owner,square]=t;
    if (owner!==index || ![x,y,r,h].every(Number.isFinite) || r<=0 || h<=0 ||
        ![0,1].includes(square)) return false;
    const clearance=Math.max(1.2,r*(square?Math.SQRT2:1)+.05);
    return inPoly(x,y,rings) && distRings(x,y,rings)>=clearance;
  });
}

export function plan({i,roof,host,tanks,children}, reserved=()=>false) {
  if (!host) return {reason:'missing-parent'};
  if (!host.id || roof.src!=='roof_add' || !Number.isInteger(roof.on) ||
      roof.on<0 || roof.on>=i || host.on!==undefined) return {reason:'identity'};
  if (locked(host) || locked(roof)) return {reason:'protected'};
  if (children) return {reason:'nested'};
  if ([host,roof].some(b=>b.rings.flat().some(p=>reserved(...p)) ||
      reserved(...centroid(b.rings)))) return {reason:'reserved'};
  try {
    const from=roof.rings, before=polyArea(from);
    const cut=pc.intersection(from,host.rings), after=area(cut);
    if (cut.length!==1 || cut[0].length!==1 || from.length!==1) return {reason:'topology'};
    if (after<8 || after<before*.65) return {reason:'area'};
    if (!(before-after>.25)) return {reason:'within-tolerance'};
    if (!tanks?.length) return {reason:'no-equipment'};
    if (!supported(from,tanks,i)) return {reason:'original-clearance'};
    const copy={...roof};
    if (!trimAddition(copy,host)) return {reason:'trim-rejected'};
    const to=copy.rings;
    if (!supported(to,tanks,i)) return {reason:'new-clearance'};
    if (area(pc.difference(to,host.rings))>1e-6 || area(pc.difference(to,from))>1e-6)
      return {reason:'containment'};
    return {reason:'fit', edit:structuredClone({index:i,id:host.id,parent:roof.on,source:host.src,
      h:roof.h,hostH:host.h,base:host.rings,tanks,from,to}),removed:before-after};
  } catch {
    return {reason:'topology'};
  }
}

// Derive the candidate again from current dependencies. Reject the entire bundle
// if the viewer remapped, replaced, protected or moved any participating object.
export function replaySupported(pack, bundle, current, reserved=()=>false) {
  for (const k of ['data','generator','quality','support']) {
    if (!current?.[k] || current[k]!==bundle[k]) throw Error('Stale '+k);
  }
  if (!pack.meta.name || pack.meta.name!==bundle.frame) throw Error('Wrong frame');
  const buildings=pack.buildings, parents=new Set(buildings.map(b=>b.on));
  const replacements=new Map();
  for (const e of bundle.edits) {
    const i=e.index, roof=buildings[i], host=buildings[roof?.on];
    if (!Number.isInteger(i) || !roof || replacements.has(i)) throw Error('Bad index '+i);
    const tanks=pack.features.tanks.filter(t=>t[4]===i);
    const {edit,reason}=plan({i,roof,host,tanks,children:parents.has(i)},reserved);
    if (!edit || !same(edit,e)) throw Error('Unverified correction '+i+' '+reason);
    replacements.set(i,{...roof,rings:edit.to});
  }
  return {...pack,buildings:buildings.map((b,i)=>replacements.get(i)??b)};
}
