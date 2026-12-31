import pc from 'polygon-clipping';
import {Grid,bbox,centroid,polyArea,tmerc,distSeg,round} from '../../web/gen/geom.js';
import {HeightGrid} from '../../web/geometry.js';
import {fitRect} from '../../web/lowroof.js';
import {restore,trimAddition,zones} from './refine.js';

const suggestions = {
  seam:'核對跨磚原始完整輪廓與同 ID 鄰磚',
  needle:'核對門牌分棟、塔樓位置和樓層清冊',
  permit:'核對建照基地與裙樓範圍',
  address:'比對門牌偏移和其他輪廓',
  duplicate:'比對 ID、垂直範圍與資料版本',
  overlap:'檢查是否為部件、地下層或異期輪廓',
  road:'核對道路層級、路幅、隧道與建築入口',
  missing:'以同期獨立輪廓查核 POI 是否為建物',
  campus:'查校界及校舍清冊，排除操場與入口點',
  factory:'比對工業用地、切塊與廠房跨度',
  roof:'將程序加蓋限制在母棟屋面內',
  void:'恢復臺中官方輪廓的內環',
  spacing:'核對同排分戶線與防火巷',
  topology:'核對自交或共線輪廓後重算交集',
  slope:'用高解析地形與樓層入口核對基座',
};
const expand=([x,y,u,v],d)=>[x-d,y-d,u+d,v+d];
const intersects=(a,b)=>a[0]<b[2] && a[1]<b[3] && a[2]>b[0] && a[3]>b[1];
const clippedArea=(a,b)=>pc.intersection(a,b).reduce((sum,p)=>sum+polyArea(p),0);
// Worker rings are already rounded to decimetres. Retry failed *diagnostics*
// in integer units. Do not snap or change any geometry used to build the model.
export function pairArea(a,b,intersect=clippedArea) {
  try { return {area:intersect(a,b)}; }
  catch (e) {
    const dm=rings=>rings.map(r=>r.map(p=>p.map(v=>Math.round(10*v))));
    try { return {area:intersect(dm(a),dm(b))/100,retry:'integer-dm'}; }
    catch { return {area:null,reason:e.message}; }
  }
}
const edge=(v)=>Math.abs(v-Math.round(v));
function seam(ring,P) {
  const xy=ring.map(p=>P.inv(...p)).map(([x,y])=>[(x+180)/360*16384,(1-Math.asinh(Math.tan(y*Math.PI/180))/Math.PI)*8192]);
  return xy.some((p,i)=>[0,1].some(k=>{
    const q=xy[(i+1)%xy.length];
    return edge(p[k])<.0002 && edge(q[k])<.0002 && Math.abs(p[1-k]-q[1-k])>.002;
  }));
}
export function audit(pack) {
  const {buildings:list, roads=[],pois=[],meta}=pack, half=meta.size_m/2;
  const P=tmerc(meta.center.lon,meta.center.lat), grid=new Grid(30), lines=new Grid(40);
  const dem=new HeightGrid(meta,pack.height), zonesAt=zones(pack.landscape,pack.landuse);
  const issues=[], overlays=[], retries=[], occupied=new Set((pack.features?.tanks||[]).map(t=>t[4]));
  const records=list.map((b,i)=>{
    const a=polyArea(b.rings), c=centroid(b.rings), bb=bbox(b.rings);
    if(b.on!==undefined) occupied.add(b.on);
    return {b,i,a,c,bb,r:fitRect(b.rings[0])};
  });
  for(const o of records) if(o.b.on===undefined) grid.insert(o.bb,o);
  for(const road of roads) {
    if(road.b || road.tunnel || !['primary','secondary','tertiary','residential','unclassified','trunk','motorway'].includes(road.c)) continue;
    road.pts.slice(1).forEach((q,i)=>{
      const p=road.pts[i]; lines.insert(bbox([[p,q]]),{p,q,road});
    });
  }
  function add(o,type,evidence,confidence='probable',patch=null){
    const {b,c,a,i}=o;
    const at=P.inv(...c).map(x=>round(x,7));
    const id=b.id??list[b.on]?.id??null;
    const before=b.rings?{area:round(a),h:b.h,f:b.f}:null;
    const after=patch?{...before,area:round(polyArea(patch))}:null;
    issues.push({frame:meta.name,place:meta.title,at,id,index:i,type,src:b.src,sourceDate:null,sourceVersion:b.src==='poi'?'poi-v2':'buildings-v7 (2026-12-24)',confidence,evidence,suggestion:suggestions[type],before,after});
    if(patch) overlays.push({id,index:i,type,at,src:b.src,from:b.rings,to:patch});
  }
  for(const o of records){
    const {b,i,c,bb,a,r}=o;
    if(!r || a<1 || bb.some(v=>Math.abs(v)>half-1)) continue;
    if(b.on!==undefined){
      const base=list[b.on];
      if(!base || a-clippedArea(base.rings,b.rings)>.25) {
        const copy={...b};
        const ok=!occupied.has(i) && trimAddition(copy,base);
        add(o,'roof',{parent:b.on,host:base?.src,excess:base?round(a-clippedArea(base.rings,b.rings)):null},'confirmed',ok?copy.rings:null);
      }
      continue;
    }
    if(b.voids?.length && !occupied.has(i)){
      const copy={...b};
      const holes=restore(copy,h=>[...grid.query(bbox([h]))].some(n=>n!==o && clippedArea(n.b.rings,[h])>0));
      if(holes.length) add(o,'void',{removed:holes.length,layer:'tc114'},'confirmed',copy.rings);
    }
    if(b.lm || b.split || b.min_h>0 || b.t) continue;
    if(seam(b.rings[0],P)) add(o,'seam',{zoom:14,edgeToleranceM:.45},'unknown');
    const addr=/^v4_(addr|voro)/.test(b.src);
    if(b.h>=30 && (a<160 || r.W<5 || b.h>r.W*10)) add(o,'needle',{width:round(r.W),aspect:round(b.h/r.W)});
    if(b.src==='v4_permit' && b.h>45 && a>2500) add(o,'permit',{footprint:round(a)},'unknown');
    if(addr && b.h>23 && a<160) add(o,'address',{floor:b.f,area:round(a)});
    const near=expand(bb,4), neighbours=[...grid.query(near)].filter(n=>n!==o && intersects(near,n.bb));
    const z=b.rings[0].map(p=>dem.bicubic(...p)), dz=Math.max(...z)-Math.min(...z);
    if(dz>Math.max(3,b.h*.6)) add(o,'slope',{dz:round(dz),source:meta.height.source},'unknown');
    if(zonesAt(...c).has('industrial') && (addr && a<130 && neighbours.length>5 || a>1600 && b.h>30)) add(o,'factory',{industrial:true,neighbours:neighbours.length},'unknown');
    for(const {p,q,road} of lines.query(bb)){
      if(distSeg(...c,...p,...q)>Math.min(2,road.w*.25)) continue;
      const L=Math.hypot(p[0]-q[0],p[1]-q[1]);
      if(L<2) continue;
      const dx=(q[1]-p[1])/L, dy=(p[0]-q[0])/L;
      const strip=[[p[0]+dx,p[1]+dy],[p[0]-dx,p[1]-dy],[q[0]-dx,q[1]-dy],[q[0]+dx,q[1]+dy]];
      const overlap=clippedArea(b.rings,[strip]);
      if(overlap>5){add(o,'road',{name:road.name,kind:road.c,centralStripM2:round(overlap)});break;}
    }
    let gap=null;
    for(const n of neighbours){
      if(n.i<=i || n.b.min_h>0 || n.b.split || n.b.lm || !n.r) continue;
      if(intersects(bb,n.bb)){
        const pair=pairArea(b.rings,n.b.rings);
        if(pair.retry) retries.push({id:b.id,other:n.b.id,...pair});
        if(pair.area===null){
          add(o,'topology',{other:n.b.id,reason:pair.reason},'unknown');
          continue;
        }
        const A=pair.area;
        if(A>5 && A>.35*Math.min(a,n.a)){
          const ratio=A/Math.max(a,n.a);
          add(o,ratio>.96 && Math.abs(b.h-n.b.h)<.6?'duplicate':'overlap',{other:n.b.id,otherIndex:n.i,intersection:round(A),ratio:round(ratio,3)});
          continue;
        }
      }
      if(!addr || neighbours.length<5 || r.W>9 || r.L<8 || n.r.W>9 || !/^v4_/.test(n.b.src)) continue;
      const dx=n.r.cx-r.cx,dy=n.r.cy-r.cy;
      const d=Math.abs(dx*r.s-dy*r.c)-(r.W+n.r.W)/2;
      if(d>1.6 && d<3.8 && Math.abs(dx*r.c+dy*r.s)<2 && Math.abs(r.s*n.r.c-r.c*n.r.s)<.06) gap={gapM:round(d),other:n.b.id};
    }
    if(gap) add(o,'spacing',gap,'unknown');
  }
  for(const {x,y,name,cat,underground} of pois){
    if(!name || underground || !['edu','med','civic','temple','safety'].includes(cat) || Math.max(Math.abs(x),Math.abs(y))>half-40) continue;
    const box=[x-28,y-28,x+28,y+28];
    if(![...grid.query(box)].some(n=>intersects(box,n.bb))) add({b:{src:'poi'},c:[x,y],i:null},cat==='edu'?'campus':'missing',{name,cat,radius:28},'unknown');
  }
  return {issues,overlays,retries,count:records.filter(o=>o.b.on===undefined).length,sources:meta.buildings.by_src,terrain:meta.height.source};
}
