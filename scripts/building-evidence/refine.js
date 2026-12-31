import pc from 'polygon-clipping';
import { ShapeUtils, Vector2 } from 'three';
import { polyArea, centroid, inPoly, bbox, Grid, round } from '../../web/gen/geom.js';
import { fitRect } from '../../web/lowroof.js';
import { seed, TYPE } from '../../web/vernacular.js';

export const types = ['row','walkup','addition','tower','arcade','factory','farm','courtyard','market','school','hill'];
const area = mp => mp.reduce((sum,p)=>sum+polyArea(p),0);
const open = r => r.length>1 && r[0][0]===r.at(-1)[0] && r[0][1]===r.at(-1)[1] ? r.slice(0,-1) : r;
const local = (r,u,v)=>[r.cx+u*r.c-v*r.s,r.cy+u*r.s+v*r.c];
const rect = (r,l,w,u=0,v=0)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>local(r,u+x*l/2,v+y*w/2));
const protectedBuilding = b => b.lm || b.t || b.hip || b.split || b.min_h>0 || b.special || b.manual ||
  b.src==='campus' || b.school || b.tone || b.rawH || b.wall || b.review;

// Restore only a documented void suppressed by the existing small-hole rule.
// The evidence is a tile-to-model difference, not a claim about today's site.
export function restore(b, blocked=()=>false) {
  if (!b.voids?.length || !['tc114','tc114_est'].includes(b.src) || protectedBuilding(b)) return [];
  const restored=[];
  for (const hole of b.voids) {
    const a=polyArea([hole]), r=fitRect(hole);
    if(!r || a<45 || r.W<5 || r.fill<.92 || a>polyArea(b.rings)*.45 || blocked(hole)) continue;
    if(!hole.every(p=>inPoly(...p,b.rings)) || area(pc.difference([hole],b.rings))>.001) continue;
    b.rings=[...b.rings,hole]; restored.push(hole);
  }
  return restored;
}

export function trimAddition(b, host) {
  if(!host || protectedBuilding(host) || b.src!=='roof_add') return false;
  const a=polyArea(b.rings);
  const cut=pc.intersection(b.rings,host.rings);
  if(cut.length!==1 || cut[0].length!==1 || a-area(cut)<.25 || area(cut)<Math.max(8,a*.65)) return false;
  b.rings=cut[0].map(open);
  return true;
}

// Roof triangles use the viewer's existing indexed hip format, in local metres.
// Clip each pitch against the actual roof, keeping inner courtyards open.
function mesh() {
  const V=[],T=[];
  function face(rings,z) {
    const contours=rings.map(r=>open(r).map(p=>new Vector2(...p)));
    const faces=ShapeUtils.triangulateShape(contours[0],contours.slice(1));
    const offset=V.length;
    for(const {x,y} of contours.flat()) V.push([x,y,z(x,y)]);
    for(const f of faces) T.push(...f.map(i=>offset+i));
  }
  return {V,T,face};
}
export function ridge(rings,r,rise,count=1) {
  const m=mesh(), width=r.W/count;
  for(let i=0;i<count;i++) for(const side of [-1,1]) {
    const mid=-r.W/2+(i+.5)*width;
    const strip=rect(r,r.L+.02,width/2,0,mid+side*width/4);
    const z=(x,y)=>Math.max(0,rise*(1-2*Math.abs((y-r.cy)*r.c-(x-r.cx)*r.s-mid)/width));
    for(const p of pc.intersection(rings,[strip])) {
      m.face(p,z);
      // Close the gables on the perimeter only, never between pitches.
      for(const loop of p) for(let j=1;j<loop.length;j++){
        const a=loop[j-1], b=loop[j], h=z(...a), k=z(...b);
        if(Math.max(h,k)<1e-6 || Math.min(h,k)>rise-1e-6) continue;
        const n=m.V.length;
        m.V.push([...a,0],[...b,0],[...b,k],[...a,h]);
        if(k>1e-6) m.T.push(n,n+1,n+2);
        if(h>1e-6) m.T.push(n,n+2,n+3);
      }
    }
  }
  return {V:m.V,T:m.T};
}

function setback(rings,foot,height) {
  if(!foot.every(p=>inPoly(...p,rings)) || pc.difference([foot],rings).length) return null;
  const m=mesh();
  m.face([...rings,foot],()=>0);
  m.face([foot],()=>height);
  foot.forEach((a,i)=>{
    const b=foot[(i+1)%4], n=m.V.length;
    m.V.push([...a,0],[...b,0],[...b,height],[...a,height]);
    m.T.push(n,n+1,n+2,n,n+2,n+3);
  });
  return {V:m.V,T:m.T};
}

export function zones(landscape=[],landuse=[]) {
  const grid=new Grid(80);
  for(const f of [...landscape,...landuse]) if(f.rings) grid.insert(bbox(f.rings),f);
  return (x,y)=>new Set([...grid.query([x,y,x,y])].filter(f=>inPoly(x,y,f.rings)).map(f=>f.kind||f.k));
}
export function classify(b,r,street,zone,dz) {
  const a=polyArea(b.rings), h=b.h;
  if (b.on!==undefined) return b.src==='roof_add'?'addition':null;
  if (b.poi==='edu' || b.school) return 'school';
  if (zone.has('marketplace') || /市場|市集/.test(b.pn||'')) return 'market';
  if (zone.has('industrial') || /工廠|廠房|倉庫/.test(b.pn||'')) return 'factory';
  if (b.poi && b.poi!=='comm' && b.poi!=='life') return null;
  if (h>=30 && a>=320) return 'tower';
  if (h<=12 && dz>=2 && a<450) return 'hill';
  if (h<=10 && a<500 && (zone.has('farmland') || zone.has('orchard') || b.kind==='farm')) return 'farm';
  if (street?.type===TYPE.row) return street.arcade?'arcade':'row';
  if (street?.type===TYPE.walkup) return 'walkup';
  return null;
}

// Explicit three-wing evidence is required. Never hollow out a rectangular home.
export function courtyard(wings) {
  if(wings.length!==3) throw Error('Three surveyed wings required');
  return wings.map(rings=>ridge(rings,fitRect(rings[0]),1.5));
}

export function refine(blds,{info=[],ground=()=>0,half=Infinity,tanks=[],landscape,landuse,
  only='',reserved=()=>false,project,detail=true}={}) {
  const zoneAt=zones(landscape,landuse), changes=[], grid=new Grid(32);
  const occupied=new Set(tanks.map(t=>t[4]));
  for(const b of blds) {
    if(b.on!==undefined) occupied.add(b.on);
    else grid.insert(bbox(b.rings),b);
  }
  for(const [i,b] of blds.entries()) {
    const ring=b.rings[0], r=fitRect(ring);
    if(!r || r.fill<.2 || r.W<2 || protectedBuilding(b) || b.low ||
       ring.some(([x,y])=>Math.max(Math.abs(x),Math.abs(y))>half-2 || reserved(x,y)) || reserved(r.cx,r.cy)) continue;
    const heights=ring.map(p=>ground(...p)), dz=Math.max(...heights)-Math.min(...heights);
    const s=info?.[i], kind=classify(b,r,s,zoneAt(r.cx,r.cy),dz);
    if(only && only!==kind) continue;
    const pt=project?.inv(r.cx,r.cy)??[r.cx,r.cy];
    const record=(type,basis,from,to)=>changes.push({id:b.id??blds[b.on]?.id??('local-'+i),at:pt.map(v=>round(v,7)),src:b.src,type,basis,from,to});
    const a=polyArea(b.rings);
    if(!occupied.has(i) && b.voids?.length) {
      const holes=restore(b,h=>[...grid.query(bbox([h]))].some(n=>n!==b && pc.intersection(n.rings,[h]).length));
      if(holes.length) {record('void','tc114',round(a),round(polyArea(b.rings))); continue;}
    }
    if(kind==='addition'){
      if(!occupied.has(i) && trimAddition(b,blds[b.on])) record('roof-fit','geometry',round(a),round(polyArea(b.rings)));
      continue;
    }
    if(!kind || occupied.has(i) || r.W<3.6 || r.L>240 || b.rings.length>1 || b.h<3) continue;
    const k=seed(pt[0]*10000,pt[1]*10000,73);
    let plan;
    if(['factory','market'].includes(kind) && a>=350 && r.fill>.78 && b.h<=18 && r.W>12){
      const n=Math.min(5,Math.max(1,Math.round(r.W/(kind==='market'?14:23))));
      plan=ridge(b.rings,r,Math.min(3.2,r.W/n*.12),n);
    } else if(['farm','hill'].includes(kind) && r.fill>.78 && r.W<18 && dz<b.h*.75) {
      plan=ridge(b.rings,r,Math.min(kind==='hill'?2:1.6,r.W*.17));
    } else if(kind==='tower' && ['v4_voro','v4_addr_h','ov_est'].includes(b.src) && a>600 && r.fill>.94 && !b.poi && dz<1) {
      const base=Math.min(12,b.h*.3);
      plan=setback(b.rings,rect(r,r.L*.72,r.W*.71),b.h-base);
      if(plan) b.h=base;
    } else if(kind==='school' && b.h<=22 && r.L>30 && r.W>=9 && r.fill>.86) {
      plan=setback(b.rings,rect(r,Math.min(12,r.L*.2),r.W*.48,r.L*.25),2.7);
    } else if(detail && k<.58 && (kind==='row'||kind==='arcade'||kind==='walkup') && s.sure>=.5 && b.h<23 && r.fill>.82 && dz<1.3 && r.L>7) {
      // Align rear service volumes with the street. Leave a continuous clear frontage.
      const face=s.face, sign=(face.nx*r.c+face.ny*r.s)>0?-1:1;
      const old=kind==='walkup';
      const u=old?0:sign*r.L*.21;
      plan=setback(b.rings,rect(r,Math.min(old?7:6,r.L*(old?.32:.37)),r.W*(old?.38:.65),u),old?2.7:1.6+k*.65);
    }
    if(plan?.T.length) {
      b.hip=plan;
      b.refinement={kind,basis:'procedural'};
      record(kind,'procedural','flat',plan.T.length/3);
    }
  }
  return changes;
}
