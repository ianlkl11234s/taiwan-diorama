// Optional procedural refinement *after* the support/link.js proof. No edits to
// a host or equipment. Only shorten a free end between nearly parallel walls.
import pc from 'polygon-clipping';
import {polyArea,ringArea} from '../../../web/gen/geom.js';
import {supported} from '../support/fit.js';

const sub=([x,y],[u,v])=>[x-u,y-v];
const dot=([x,y],[u,v])=>x*u+y*v;
const length=p=>Math.hypot(...p);
const unit=p=>p.map(v=>v/length(p));
const at=(p,dir,d)=>p.map((v,k)=>v+dir[k]*d);
const total=pieces=>pieces.reduce((n,r)=>n+polyArea(r),0);
const cross=([x,y],[u,v])=>x*v-y*u;

function* ends(ring) {
  const sign=Math.sign(ringArea(ring));
  for(let i=0;i<ring.length;i++){
    const [a,b,c,d,...rest]=ring.slice(i).concat(ring.slice(0,i));
    const left=sub(a,b),right=sub(d,c),end=sub(c,b);
    const u=unit(left),v=unit(right);
    if(length(end)>.65 || dot(u,v)<.98 || Math.abs(dot(unit(end),u))>.35) continue;
    // Two convex corners, never close an inward slit or straighten a courtyard.
    if(sign*cross(end,u)<=0 || sign*cross(end,v)<=0) continue;
    const depth=Math.min(length(left),length(right));
    if(depth<1.5) continue;
    const l=at(b,u,depth),r=at(c,v,depth);
    if(length(sub(l,r))>.65) continue;
    const result=[a];
    if(length(left)-depth>1e-6) result.push(l);
    if(length(right)-depth>1e-6) result.push(r);
    result.push(d,...rest);
    if(result.length>=3) yield [result];
  }
}

export function finish(edit) {
  const {base,from,to,tanks,index}=edit;
  if(to.length!==1) return to;
  let current=to;
  try{
    for(let n=0;n<to[0].length;n++){
      const next=[...ends(current[0])].find(r=>{
        const area=polyArea(r);
        if(area<Math.max(8,.65*polyArea(from),.95*polyArea(to)) ||
           area>=polyArea(current)-.01 || !supported(r,tanks,index)) return false;
        const union=pc.union(r);
        return union.length===1 && union[0].length===1 && Math.abs(total(union)-area)<1e-6 &&
          [base,from,current,to].every(other=>total(pc.difference(r,other))<1e-6);
      });
      if(!next) break;
      current=next;
    }
  } catch {
    return to;
  }
  return current;
}
