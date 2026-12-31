// Only change the connectivity of the display mesh. Keep every elevation intact.
import {sampleE,surfaceHeight} from '../../../web/geometry.js';
import {bbox} from '../../../web/gen/geom.js';

export function eligible(b) {
  return !!b.id && b.on===undefined && b.rings?.length===1 && b.rings[0].length>=3 &&
    b.h>0 && !b.min_h && !b.lm && !b.manual && !b.special && !b.t && !b.split &&
    !b.arcade && !b.wall && !b.hip && !b.review && !b.rawH && !b.tone && !b.school &&
    !b.refinement && /^(tc114(_est)?|ov_\w+|v4_\w+|ours2|osm|gba)$/.test(b.src);
}

// RTIN edges lie on integer u,v,u+v or u-v isolines. Heights are linear
// between consecutive crossings, so the extrema include long wall interiors.
export function trace(s,ring) {
  const {half,step}=s;
  const points=[];
  ring.forEach(([x,y],i)=>{
    const [a,b]=ring[(i+1)%ring.length];
    const u=(x+half)/step,v=(half-y)/step,du=(a-x)/step,dv=(y-b)/step;
    const ts=new Set([0]);
    for(const [p,d] of [[u,du],[v,dv],[u+v,du+dv],[u-v,du-dv]]){
      for(let k=Math.floor(Math.min(p,p+d))+1;k<Math.max(p,p+d);k++) ts.add((k-p)/d);
    }
    for(const t of ts){
      const ex=x+t*(a-x),ny=y+t*(b-y);
      points.push([ex,ny,surfaceHeight(s,ex,ny)]);
    }
  });
  return points;
}

const col=(k,m)=>k%m, row=(k,m)=>Math.floor(k/m);
function footprintMask(s,list,reserved){
  const {M,N,step,half}=s, mask=new Uint8Array(M*M);
  // 1: neighbourhood, 2: exclusion. A protected footprint always wins.
  const mark=([w,so,e,n],pad,value)=>{
    const l=Math.max(0,Math.floor((w+half)/step)-pad),r=Math.min(N,Math.ceil((e+half)/step)+pad);
    const t=Math.max(0,Math.floor((half-n)/step)-pad),b=Math.min(N,Math.ceil((half-so)/step)+pad);
    for(let i=t;i<=b;i++) for(let j=l;j<=r;j++) mask[i*M+j]|=value;
  };
  for(const b of list){
    if(b.on!==undefined || !b.rings?.length) continue;
    const box=bbox(b.rings);
    if(eligible(b)) mark(box,2,1);
    else mark(box,1,2);
  }
  for(let k=0;k<mask.length;k++){
    if(Number.isFinite(s.WL[k]) || s.gradeVerts?.[k] || s.tidalMargin?.cells[k] ||
      (s.seaLevel!=null && s.E[k]<s.seaLevel+3) || reserved(col(k,M)*step-half,half-row(k,M)*step)) mask[k]|=2;
  }
  return mask;
}

// Bisect both incident leaf triangles or neither. No transition cracks,
// no changes across protected ground and no new height measurements.
export function densify(s,index,grid,mask) {
  const {M,N,step,E,half}=s;
  if(!s.splits || index.length%3 || !index.every(i=>i<M*M)) throw Error('Expected unclipped RTIN');
  const pending=new Map(), selected=new Map(), edits=[];
  const splits=s.splits.slice();
  for(let i=0;i<index.length;i+=3){
    let a=index[i],b=index[i+1],c=index[i+2];
    // The longest edge has a right angle opposite it.
    const d=(p,q)=>(col(p,M)-col(q,M))**2+(row(p,M)-row(q,M))**2;
    if(d(b,c)>d(a,b)) [a,b,c]=[b,c,a];
    if(d(c,a)>d(a,b)) [a,b,c]=[c,a,b];
    if(d(a,b)<=2) continue;
    const m=(a+b)/2;
    if(!Number.isInteger(m) || mask[m]!==1 || splits[m]) continue;
    const z=(E[a]+E[b])/2;
    if(Math.abs(z-E[m])<.12) continue;
    const other=pending.get(m);
    if(!other){pending.set(m,{a,b,c,i});continue;}
    if(a!==other.b||b!==other.a) throw Error('Inconsistent RTIN edge');
    const ids=[a,b,c,other.c],xs=ids.map(k=>col(k,M)),ys=ids.map(k=>row(k,M));
    const l=Math.min(...xs)-1,r=Math.max(...xs)+1,t=Math.min(...ys)-1,h=Math.max(...ys)+1;
    if(l<0||t<0||r>N||h>N) continue;
    let blocked=false;
    for(let y=t;y<=h&&!blocked;y++) for(let x=l;x<=r;x++) if(mask[y*M+x]&2){blocked=true;break;}
    if(blocked) continue;
    const x=col(m,M)*step-half,y=half-row(m,M)*step,ref=grid.bicubic(x,y);
    if(!Number.isFinite(ref)||Math.abs(z-ref)-Math.abs(E[m]-ref)<.08) continue;
    // A better midpoint alone can worsen the surface on either side.
    // Screen all four child centroids, then log off-centre residuals
    // separately. The latter never influence the choice of splits.
    const samples=[a,b].flatMap(u=>[c,other.c].map(v=>{
      const px=(col(u,M)+col(v,M)+col(m,M))*step/3-half;
      const py=half-(row(u,M)+row(v,M)+row(m,M))*step/3;
      const ref=grid.bicubic(px,py);
      return [Math.abs((E[u]+E[v]+z)/3-ref),Math.abs((E[u]+E[v]+E[m])/3-ref)];
    }));
    if(samples.some(([old,next])=>!Number.isFinite(next)||next>old)) continue;
    const checks=[a,b].flatMap(u=>[c,other.c].map(v=>{
      const px=(col(u,M)+col(v,M)+2*col(m,M))*step/4-half;
      const py=half-(row(u,M)+row(v,M)+2*row(m,M))*step/4;
      const alt=grid.bicubic(px,py);
      return [Math.abs((E[u]+E[v]+2*z)/4-alt),Math.abs((E[u]+E[v]+2*E[m])/4-alt)];
    }));
    selected.set(i,[a,b,c,m]);selected.set(other.i,[b,a,other.c,m]);
    splits[m]=1;
    edits.push({m,x,y,ref,before:z,after:E[m],samples,checks});
  }
  const out=new Uint32Array(index.length+selected.size*3);
  for(let i=0,j=0;i<index.length;i+=3){
    const part=selected.get(i);
    if(!part){out[j++]=index[i];out[j++]=index[i+1];out[j++]=index[i+2];continue;}
    const [a,b,c,m]=part;
    out.set([a,m,c,m,b,c],j);j+=6;
  }
  const surface={...s,splits};
  for(const {x,y,before,after} of edits){
    if(Math.abs(surfaceHeight(s,x,y)-before)>1e-4 || Math.abs(surfaceHeight(surface,x,y)-after)>1e-4)
      throw Error('Index/height disagreement');
  }
  return {surface,index:out,edits};
}

export function groundPlan(s,index,grid,list,reserved=()=>false) {
  const {M,N,E,half,step}=s;
  const mask=footprintMask(s,list,reserved);
  const terrain=densify(s,index,grid,mask);
  const walls=[],hold=[];
  let inspected=0;
  for(const [bid,b] of list.entries()){
    if(!eligible(b)) continue;
    const ring=b.rings[0];
    if(ring.some(([x,y])=>Math.max(Math.abs(x),Math.abs(y))>=half-step*2)) continue;
    const base=Math.min(...ring.map(([x,y])=>sampleE(E,half,N,x,y)))-.6;
    const lowest=pts=>pts.reduce((a,p)=>p[2]<a[2]?p:a);
    const before=lowest(trace(s,ring)),points=trace(terrain.surface,ring),after=lowest(points);
    inspected++;
    if(Math.max(base-before[2],base-after[2])<.001) continue;
    const blocked=points.some(([x,y])=>{
      const k=Math.round((half-y)/step)*M+Math.round((x+half)/step);
      return mask[k]&2;
    });
    const item={bid,id:b.id,src:b.src,base,before,after};
    if(blocked || base-after[2]>4){
      hold.push({...item,reason:blocked?'protected':'deep'});
      continue;
    }
    if(base>after[2]) walls.push({...item,bottom:after[2]-.1});
  }
  return {terrain,walls,hold,inspected};
}
