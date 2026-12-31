// Secondary, opt-in overlay only. Run on the settled scene, after bindReviewed.
// Only shrink a procedural attachment. Never alter the adjacent shell.
import pc from 'polygon-clipping';
import {polyArea} from '../../../web/gen/geom.js';
import {supported} from '../support/fit.js';
import {finish} from '../cohort/finish.js';

const area=parts=>parts.reduce((n,p)=>n+polyArea(p),0);
const overlap=(a,b)=>area(pc.intersection(a,b));

export function resolveConflict(edit,other,roofRange,wallRange){
  const {from,to,tanks,index,base}=edit;
  const rings=other.rings;
  const before=overlap(from,rings),initial=overlap(to,rings);
  const vertical=Math.min(roofRange[1],wallRange[1])-Math.max(roofRange[0],wallRange[0]);
  const record={before,initial,vertical};
  const hold=reason=>({...record,reason,rings:to,remaining:initial});
  if(other.src!=='tc114' || !other.id || other.id===edit.id ||
     other.lm || other.manual || other.review || other.on!==undefined || other.min_h>0)
    return hold('uncertain-neighbour');
  if(!(vertical>.25 && before-initial>.25)) return hold('insufficient-overlap');
  if(initial>.05) return hold('large-residual');
  const tip=finish(edit);
  const parts=overlap(tip,rings)>0 ? pc.difference(tip,rings) : [tip];
  if(parts.length!==1 || parts[0].length!==1) return hold('split');
  const [fit]=parts;
  const remaining=overlap(fit,rings);
  if(remaining>1e-7 || polyArea(fit)<Math.max(8,.65*polyArea(from),.95*polyArea(to)) ||
    !supported(fit,tanks,index) || [base,from,to].some(p=>area(pc.difference(fit,p))>1e-6))
    return hold('clearance');
  return {...record,reason:'candidate',rings:fit,remaining,tip:tip!==to,
    removed:polyArea(from)-polyArea(fit),extra:polyArea(to)-polyArea(fit)};
}
