// Exact linear intervals of a projected centreline inside a polygon, including
// holes. A line touching or following a wall is not counted as an interior run.
import {inPoly,distRings} from '../../../web/gen/geom.js';

export function interiorMetres([x,y],[u,v],rings){
  const dx=u-x,dy=v-y,length=Math.hypot(dx,dy);
  if(!length)return 0;
  const cuts=[0,1];
  for(const ring of rings)for(let i=0;i<ring.length;i++){
    const [a,b]=ring[i],[c,d]=ring[(i+1)%ring.length];
    const ex=c-a,ey=d-b,den=dx*ey-dy*ex;
    if(Math.abs(den)<1e-10)continue;
    const t=((a-x)*ey-(b-y)*ex)/den,s=((a-x)*dy-(b-y)*dx)/den;
    if(t>0 && t<1 && s>=-1e-9 && s<=1+1e-9)cuts.push(t);
  }
  cuts.sort((a,b)=>a-b);
  let total=0;
  for(let i=1;i<cuts.length;i++){
    const mid=(cuts[i]+cuts[i-1])/2,px=x+mid*dx,py=y+mid*dy;
    if(inPoly(px,py,rings) && distRings(px,py,rings)>1e-6)
      total+=(cuts[i]-cuts[i-1])*length;
  }
  return total;
}

export function groundRoad(t){
  return /^(service|living_street|residential|unclassified|primary|secondary|tertiary|motorway|trunk|track)(_link)?$/.test(t.highway)
    && t.area!=='yes' && t.indoor!=='yes' && t.location!=='underground'
    && (!t.bridge || t.bridge==='no') && (!t.tunnel || t.tunnel==='no')
    && Number(t.layer??0)===0;
}
