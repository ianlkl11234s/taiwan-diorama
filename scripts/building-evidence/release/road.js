// Exact linear intervals of a projected centreline inside a polygon, including
// holes. A line touching or following a wall is not counted as an interior run.
import {inPoly,distRings} from '../../../web/gen/geom.js';

function segments([x,y],[u,v],rings){
  const dx=u-x,dy=v-y,length=Math.hypot(dx,dy);
  if(!length)return [];
  const cuts=[0,1];
  for(const ring of rings)for(let i=0;i<ring.length;i++){
    const [a,b]=ring[i],[c,d]=ring[(i+1)%ring.length];
    const ex=c-a,ey=d-b,den=dx*ey-dy*ex;
    if(Math.abs(den)<1e-10)continue;
    const t=((a-x)*ey-(b-y)*ex)/den,s=((a-x)*dy-(b-y)*dx)/den;
    if(t>0 && t<1 && s>=-1e-9 && s<=1+1e-9)cuts.push(t);
  }
  cuts.sort((a,b)=>a-b);
  const parts=[];
  for(let i=1;i<cuts.length;i++){
    const mid=(cuts[i]+cuts[i-1])/2,px=x+mid*dx,py=y+mid*dy;
    if(inPoly(px,py,rings) && distRings(px,py,rings)>1e-6)
      parts.push([cuts[i-1],cuts[i]]);
  }
  return parts;
}

export function interiorMetres(a,b,rings){
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  return segments(a,b,rings).reduce((sum,[l,r])=>sum+(r-l)*length,0);
}

const rounded=x=>Math.round(x*1000)/1000;

// Distances to the nearest polygon edge are 1-Lipschitz. On each interior
// interval a <=10 cm sample grid gives a bound on peak depth, even in bends.
// This is a numerical bound for the mesh, not a survey accuracy estimate.
export function profile(line,rings){
  let offset=0,inside=0,depth=0,upper=0;
  const runs=[];
  const interior=([x,y])=>inPoly(x,y,rings) && distRings(x,y,rings)>1e-6;
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],dx=b[0]-a[0],dy=b[1]-a[1];
    const len=Math.hypot(dx,dy);
    for(const [l,r] of segments(a,b,rings)){
      const start=offset+l*len,end=offset+r*len;
      if(end-start<1e-8)continue;
      const prev=runs.at(-1);
      if(prev && Math.abs(prev[1]-start)<1e-7)prev[1]=end;
      else runs.push([start,end]);
      inside+=end-start;
      const steps=Math.ceil((end-start)/.1);
      let peak=0;
      for(let j=0;j<=steps;j++){
        const t=l+(r-l)*j/steps;
        peak=Math.max(peak,distRings(a[0]+dx*t,a[1]+dy*t,rings));
      }
      depth=Math.max(depth,peak);
      upper=Math.max(upper,peak+(end-start)/(2*steps));
    }
    offset+=len;
  }
  if(!runs.length)return null;
  const ends=Number(interior(line[0]))+Number(interior(line.at(-1)));
  const shape=runs.length>1?'multiple':ends===2?'inside':ends===1?'endpoint':'crossing';
  const band=upper<=.25?'edge':depth>.25?'interior':'borderline';
  return {shape,band,runs:runs.length,ends,length_m:Math.round(inside*100)/100,
    depth_m:rounded(depth),upper_m:Math.ceil(upper*1000)/1000};
}

export function classify(hits){
  if(!hits.length)return 'none';
  if(hits.every(h=>h.band==='edge'))return 'edge';
  const core=hits.filter(h=>h.band==='interior');
  if(!core.length)return 'borderline';
  const types=new Set(core.map(h=>h.shape));
  return types.size===1?core[0].shape:'mixed';
}

export function groundRoad(t){
  return /^(service|living_street|residential|unclassified|primary|secondary|tertiary|motorway|trunk|track)(_link)?$/.test(t.highway)
    && t.area!=='yes' && t.indoor!=='yes' && t.location!=='underground'
    && (!t.bridge || t.bridge==='no') && (!t.tunnel || t.tunnel==='no')
    && Number(t.layer??0)===0;
}
