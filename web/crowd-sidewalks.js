// 稀疏的人行道人流：只取 OSM footway / pedestrian，避開活動核心，和 crowd-flow 的密集群眾分工。
import { pointInPoly } from './geometry.js';
import { period, writeTracks } from './crowd-flow.js';

const CELL=48, WALK_SPEED=1.16, MAX_WALKERS=3500, WATER_CLEARANCE=8.7;
const sq=(n)=>n*n;

function key(x,y) { return `${Math.floor(x/CELL)},${Math.floor(y/CELL)}`; }
function boxOf(rings) {
  let l=Infinity,b=Infinity,r=-Infinity,t=-Infinity;
  for (const ring of rings||[]) for (const [x,y] of ring) { l=Math.min(l,x); b=Math.min(b,y); r=Math.max(r,x); t=Math.max(t,y); }
  return [l,b,r,t];
}
function spatial(shapes) {
  const cells=new Map();
  for (const shape of shapes||[]) {
    const box=boxOf(shape.rings||[]), [l,b,r,t]=box;
    if (!Number.isFinite(l)) continue;
    const entry={shape,box};
    for(let x=Math.floor(l/CELL);x<=Math.floor(r/CELL);x++) for(let y=Math.floor(b/CELL);y<=Math.floor(t/CELL);y++) {
      const k=`${x},${y}`;
      if (!cells.has(k)) cells.set(k,[]);
      cells.get(k).push(entry);
    }
  }
  return (x,y)=>cells.get(key(x,y))||[];
}

function waterEdges(shapes) {
  const cells=new Map();
  for (const shape of shapes||[]) for (const ring of shape.rings||[]) for (let i=0;i<ring.length;i++) {
    const a=ring[i], b=ring[(i+1)%ring.length];
    const edge={a,b,dx:b[0]-a[0],dy:b[1]-a[1]};
    const l=Math.floor((Math.min(a[0],b[0])-WATER_CLEARANCE)/CELL), r=Math.floor((Math.max(a[0],b[0])+WATER_CLEARANCE)/CELL);
    const d=Math.floor((Math.min(a[1],b[1])-WATER_CLEARANCE)/CELL), u=Math.floor((Math.max(a[1],b[1])+WATER_CLEARANCE)/CELL);
    for(let x=l;x<=r;x++) for(let y=d;y<=u;y++) {
      const k=`${x},${y}`;
      if(!cells.has(k)) cells.set(k,[]);
      cells.get(k).push(edge);
    }
  }
  return (x,y)=>{
    let distance=Infinity;
    for(const {a,dx,dy} of cells.get(key(x,y))||[]) {
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));
      distance=Math.min(distance,Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy));
    }
    return distance;
  };
}

function addOccupied(index,x,y) {
  const k=Math.floor(x/2)*4096+Math.floor(y/2);
  if (!index.has(k)) index.set(k,[]);
  index.get(k).push([x,y]);
}
function occupied(index,x,y,reach=1.08) {
  const cx=Math.floor(x/2),cy=Math.floor(y/2);
  for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) for(const p of index.get((cx+a)*4096+cy+b)||[])
    if (sq(p[0]-x)+sq(p[1]-y)<sq(reach)) return true;
  return false;
}

export function createSidewalks({roads=[],blds=[],water=[],ground,elevation=ground,field,near=()=>false,period:clockPeriod=period}) {
  if (typeof ground!=='function' || !field?.density) return {count:0,tracks:[],write(){}};
  const solids=spatial([...blds,...water]);
  const buildings=spatial(blds);
  const waterDistance=waterEdges(water);
  const occupiedPoints=new Map(), tracks=[];
  let count=0;

  const blocked=(x,y)=>solids(x,y).some(({shape,box:[l,d,r,u]})=>x>=l && x<=r && y>=d && y<=u && pointInPoly(x,y,shape.rings));
  // 至少有數棟鄰近建築才視為市區人行環境，阻止平緩的山徑被誤選。
  const neighborhoods=new Map();
  const urban=(x,y)=>{
    const cell=Math.floor(x/8)*4096+Math.floor(y/8);
    if(neighborhoods.has(cell)) return neighborhoods.get(cell);
    x=Math.floor(x/8)*8+4;
    y=Math.floor(y/8)*8+4;
    const found=new Set();
    for(let a=-2;a<=2;a++) for(let b=-2;b<=2;b++) {
      for(const {box:[l,d,r,u],shape} of buildings((Math.floor(x/CELL)+a+.5)*CELL,(Math.floor(y/CELL)+b+.5)*CELL)) {
        if (x>=l-78 && x<=r+78 && y>=d-78 && y<=u+78 && found.add(shape).size>=4) { neighborhoods.set(cell,true); return true; }
      }
    }
    neighborhoods.set(cell,false);
    return false;
  };
  const pass=(x,y,dx,dy)=>{
    if (field.density(x,y)>0 || near(x,y) || blocked(x,y) || waterDistance(x,y)<WATER_CLEARANCE) return false;
    const g=ground(x,y);
    if (!Number.isFinite(g)) return false;
    // 以原始地形估算坡度，避開車道下切造成的假陡坡。9% 為此場景的篩選值。
    const slope=Math.hypot(elevation(x+dx*3,y+dy*3)-elevation(x-dx*3,y-dy*3),elevation(x-dy*3,y+dx*3)-elevation(x+dy*3,y-dx*3))/6;
    return Number.isFinite(slope) && slope<.09;
  };
  function commit(line,seed) {
    if (count>=MAX_WALKERS || line.length<12) return;
    const route=[];
    const append=(x,y)=>{
      const last=route.at(-1), h=ground(x,y);
      const t=last ? last.t+Math.hypot(x-last.x,y-last.y)/WALK_SPEED : 0;
      route.push({x,y,h,t});
    };
    // 相隔 0.7 m 的往返步行帶；端點的小半圓令折返不瞬移。
    for(const p of line) append(p.x-p.dy*.36,p.y+p.dx*.36);
    const end=line.at(-1);
    for(let a=Math.PI/6;a<Math.PI;a+=Math.PI/6) append(end.x-end.dy*.36*Math.cos(a)+end.dx*.36*Math.sin(a),end.y+end.dx*.36*Math.cos(a)+end.dy*.36*Math.sin(a));
    for(let i=line.length-1;i>=0;i--) { const p=line[i]; append(p.x+p.dy*.36,p.y-p.dx*.36); }
    const start=line[0];
    for(let a=Math.PI/6;a<Math.PI;a+=Math.PI/6) append(start.x+start.dy*.36*Math.cos(a)-start.dx*.36*Math.sin(a),start.y-start.dx*.36*Math.cos(a)-start.dy*.36*Math.sin(a));
    // 補上首點，讓 clock 在週期邊界仍沿最後一小段連續插值，而非跳回起點。
    append(route[0].x,route[0].y);
    // 中線可通行不代表兩側人行帶可通行；圓弧也要避開遮罩、障礙與既有人流。
    if (route.some(p=>!pass(p.x,p.y,1,0) || !urban(p.x,p.y) || occupied(occupiedPoints,p.x,p.y,.82))) return;
    if (route.length<4 || route.at(-1).t<13) return;
    const sections=Math.max(1,Math.round(route.at(-1).t/clockPeriod));
    const offsets=route.at(-1).t>55 && seed%3===0 ? [.11,.61] : [.23];
    const adds=sections*offsets.length;
    if (count+adds>MAX_WALKERS) return;
    for(const p of route) addOccupied(occupiedPoints,p.x,p.y);
    tracks.push({route,sections,spacing:route.at(-1).t/sections,offsets,phase:(seed*.61803398875)%1});
    count+=adds;
  }
  let seed=1;
  for(const road of roads) {
    if (count>=MAX_WALKERS || road.b || !['footway','pedestrian'].includes(road.c) || !Array.isArray(road.pts)) continue;
    for(let n=1;n<road.pts.length;n++) {
      const [ax,ay]=road.pts[n-1], [bx,by]=road.pts[n];
      const len=Math.hypot(bx-ax,by-ay);
      if (len<12) continue;
      const dx=(bx-ax)/len,dy=(by-ay)/len, line=[];
      for(let d=0;d<=len;d+=1.4) {
        const x=ax+dx*Math.min(d,len),y=ay+dy*Math.min(d,len);
        // 每個片段均檢查，讓建物、水面、坡面和活動核心形成真實缺口。
        if (pass(x,y,dx,dy) && urban(x,y) && !occupied(occupiedPoints,x,y)) line.push({x,y,dx,dy});
        else { commit(line,seed++); line.length=0; }
      }
      commit(line,seed++);
    }
  }
  return { count, tracks, write:(t,buffer)=>writeTracks(tracks,t,buffer,clockPeriod) };
}
