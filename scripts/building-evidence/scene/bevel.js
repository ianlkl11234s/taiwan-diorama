// An optional bevel for an acute spur next to a new clipping intersection.
// Only a reviewed procedural roof may be passed here.
import pc from 'polygon-clipping';
import {polyArea,ringArea} from '../../../web/gen/geom.js';
import {supported} from '../support/fit.js';

const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
const area=parts=>parts.reduce((n,p)=>n+polyArea(p),0);
const at=(b,a,r)=>b.map((x,k)=>x+(a[k]-x)*r/dist(b,a));

export function bevel(edit,rings){
  if(rings.length!==1) return rings;
  const original=edit.from[0];
  const ring=rings[0],sign=Math.sign(ringArea(ring));
  const fresh=p=>original.every(q=>dist(p,q)>.001);
  let next=rings;
  for(let i=0;i<ring.length;i++){
    const points=next[0],j=points.indexOf(ring[i]);
    if(j<0 || points.length<5) continue;
    const get=k=>points[(j+k+points.length)%points.length];
    const a=get(-1),b=get(0),c=get(1);
    if(sign*turn(a,b,c)<=0) continue;
    const la=dist(a,b),lc=dist(b,c),short=Math.min(la,lc);
    if(short<.1 || short>1.1 || Math.abs(la-lc)<.02) continue;
    const joint=la<lc?a:c;
    if(!fresh(joint) && !fresh(b)) continue;
    const inset=sign*(la<lc?turn(get(-2),a,b):turn(b,c,get(2)))<0;
    if(!inset && !(la<lc?sign*turn(get(-3),get(-2),a)<0:sign*turn(c,get(2),get(3))<0)) continue;
    const cosine=(la*la+lc*lc-dist(a,c)**2)/(2*la*lc);
    if(cosine<.58 || cosine>.995) continue;
    const cut=la<lc?at(b,c,short):at(b,a,short);
    const proposal=[points.with(j,cut)];
    const size=polyArea(proposal);
    if(size<Math.max(8,.65*polyArea(edit.from),.95*polyArea(edit.to),.98*polyArea(rings)) ||
       size>=polyArea(next)-.005 || !supported(proposal,edit.tanks,edit.index)) continue;
    const pieces=pc.union(proposal);
    if(pieces.length!==1 || pieces[0].length!==1 || Math.abs(area(pieces)-size)>1e-7) continue;
    if([edit.base,edit.from,next].some(p=>area(pc.difference(proposal,p))>1e-7)) continue;
    next=proposal;
  }
  return next;
}
