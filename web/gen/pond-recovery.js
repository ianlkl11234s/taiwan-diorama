// Satellite detections are often whole clusters. Fit small separate illustrative
// basins only inside the supported gaps. These are never equipment sites.
import pc from 'polygon-clipping';
import { centroid, minRect, polyArea, simplifyRing, fnv1a, Grid } from './geom.js';

export function eligibleWater(p) {
  return p?.nlsc_code === '0102' && (p.solar_symbiotic === false || p.solar_symbiotic === 0) &&
    !p.solar_suspect && !p.overlaps_solar && !p.overlaps_lake && !p.mountain_fp;
}

// Mixed detection polygons span entire districts. Require independent local
// support below, never use this flag as a panel footprint or a single pond.
export function mixedWater(p) {
  return (p?.solar_symbiotic === true || p?.solar_symbiotic === 1) &&
    (p.in_osm === true || p.in_osm === 1) && p.area_ha >= 5 &&
    !p.solar_suspect && !p.overlaps_solar && !p.overlaps_lake && !p.mountain_fp;
}

function districtAngle(roads, basins, local=false) {
  let dx=0,dy=0;
  function vote(angle,w){ dx+=w*Math.cos(4*angle); dy+=w*Math.sin(4*angle); }
  for(const r of basins){
    const {L,W,ang}=minRect(r);
    if(W>=12 && L<=220 && L>W*1.15)vote(ang,L);
  }
  for(const pts of roads)for(let i=1;i<pts.length;i++){
    const x=pts[i][0]-pts[i-1][0], y=pts[i][1]-pts[i-1][1], l=Math.hypot(x,y);
    if(l>10)vote(Math.atan2(y,x),local ? l*l/100 : Math.min(l,100));
  }
  return Math.atan2(dy,dx)/4;
}

// Learn only from compact mapped ponds, never from generated neighbours.
// Fourfold angles treat parallel and perpendicular dikes as a single axis.
export function pondContext(basins) {
  const grid=new Grid(250);
  for(const rings of basins){
    const area=polyArea(rings);
    if(area<900 || area>20000 || rings.length>1)continue;
    const {cx,cy,L,W,ang}=minRect(rings);
    if(W<18 || L>220 || area<L*W*.65)continue;
    grid.insert([cx,cy,cx,cy],{cx,cy,area,ang,elongated:L>1.25*W});
  }
  return (x,y)=>{
    const areas=[];
    let u=0,v=0,votes=0;
    for(const p of grid.query([x-300,y-300,x+300,y+300])){
      if((x-p.cx)**2+(y-p.cy)**2>300**2)continue;
      areas.push(p.area);
      if(!p.elongated)continue;
      u+=Math.cos(4*p.ang);v+=Math.sin(4*p.ang);votes++;
    }
    if(areas.length<4)return null;
    areas.sort((a,b)=>a-b);
    const median=areas[areas.length>>1];
    return {target:Math.max(4400,Math.min(14500,median*1.45)),
      axis:votes>=4 && Math.hypot(u,v)>.65*votes ? Math.atan2(v,u)/4 : null};
  };
}

// Merge identical scanline runs before tracing water blocks. Roads, holes and
// canals are already cut from this grid. No rectangle may bridge a dry cell.
export function divideBlocks(cells,n,xy,cap=360,context=null) {
  // Smooth the 20 m evidence staircase inward only. Thin spurs and narrow
  // necks cannot carry a pond. Never grow into an excluded cell.
  const interior=new Uint8Array(cells.length);
  for(let y=3;y<n-3;y++)for(let x=3;x<n-3;x++){
    const i=y*n+x;
    if(!cells[i])continue;
    let count=0;
    for(let j=-3;j<=3;j++)for(let k=-3;k<=3;k++) count+=cells[i+j*n+k];
    if(count>=32)interior[i]=1;
  }
  cells=interior;
  const strips=[];
  let prev=new Map();
  for(let y=0;y<n;y++){
    const next=new Map();
    for(let x=0;x<n;){
      if(!cells[y*n+x]){x++;continue}
      const left=x;
      while(x<n && cells[y*n+x])x++;
      const key=left*(n+1)+x;
      let strip=prev.get(key);
      if(strip)strip[3]=y+1;
      else {
        strip=[left,y,x,y+1];
        strips.push(strip);
        if(strips.length>6000)return [];
      }
      next.set(key,strip);
    }
    prev=next;
  }
  if(!strips.length)return [];
  const blocks=pc.union(...strips.map(([x,y,u,v])=>[[[x,y],[u,y],[u,v],[x,v],[x,y]]]));
  const out=[];
  function split(rings,level){
    if(out.length>=cap || level>14)return;
    const area=polyArea(rings);
    if(area<2200)return;
    const {cx,cy,L,W,ang}=minRect(rings);
    if(W<26)return;
    const seed=fnv1a(Math.round(cx)+','+Math.round(cy));
    const local=context?.(cx,cy);
    const limit=local ? local.target*(.87+(seed%261)/1000) : 9000+seed%6200;
    // Only split a viable pond when the smaller child can still meet the
    // minimum area. Otherwise the cut would delete an entire end of the pond.
    const keepWhole=area*.375<2200 && L<4.5*W && area>.65*L*W;
    if((keepWhole || area<limit) && L<195){
      if(L<4.5*W && area>.44*L*W)out.push(rings);
      return;
    }
    // Subdivide along this block's own long axis. Each cut is shared by
    // both banks. Slightly skew secondary dikes to avoid a repeating grid.
    const offset=local?.axis==null ? 0 : Math.atan2(Math.sin(4*(local.axis-ang)),Math.cos(4*(local.axis-ang)))/4;
    const aligned=Math.abs(offset)<.32 ? ang+.75*offset : ang;
    const a=aligned+((seed%101)/100-.5)*(local?.axis!=null ? .08 : .19);
    const c=Math.cos(a),s=Math.sin(a);
    const d=((seed>>>10)%101/100-.5)*.25*L;
    const point=(u,v)=>[cx+(u+d)*c-v*s,cy+(u+d)*s+v*c];
    for(const side of [-1,1]){
      const w=side*2*L;
      const clip=[point(0,-L),point(w,-L),point(w,L),point(0,L),point(0,-L)];
      for(const part of pc.intersection(rings,[clip]))
        split(part.map(r=>r.slice(0,-1)),level+1);
    }
  }
  for(const block of blocks.sort((a,b)=>polyArea(b)-polyArea(a))){
    if(polyArea(block)<138 || out.length>=cap)break;
    // A simplified chord can cut across an inlet or a building hole.
    // Intersect again before projection so simplification only removes water.
    const smooth=block.map(r=>simplifyRing(r,2.2) || r);
    for(const piece of pc.intersection(block,smooth)){
      if(polyArea(piece)<138)continue;
      split(piece.map(r=>r.slice(0,-1).map(([x,y])=>xy(x,y))),0);
    }
  }
  return out;
}

// Bound the visible width in metres. A fixed five-metre bank consumes
// an excessive fraction of a narrow pond. Keep shared edges visible at LOD.
export function bankWidth(rings,pixelsPerMetre,continuous=false){
  // A cut inside continuous water is an illustrative divider. Keep at
  // least 1.5 texture pixels even at the lowest supported resolution.
  // Shared cuts use one stroke width on both sides and one canvas pass.
  if(continuous)return Math.min(5,Math.max(2,1.5/pixelsPerMetre));
  const {W}=minRect(rings);
  return Math.min(5,Math.max(3,Math.round(W*.065),1.5/pixelsPerMetre));
}

// A lone patch of dark pixels may be shade or seasonally wet ground.
// Accept groups of three or more, or a gap beside an existing basin.
export function clusteredBasins(proposals, basins, reach=85) {
  if (!proposals.length) return [];
  const mapped = basins.map(centroid);
  const centers = proposals.map(centroid);
  const near = ([x,y],[u,v]) => (x-u)**2+(y-v)**2 <= reach**2;
  const keep = new Set(), seen = new Set();
  for (let i=0; i<centers.length; i++) {
    if (seen.has(i)) continue;
    const group = [i];
    seen.add(i);
    for (const a of group) {
      for (let b=0; b<centers.length; b++) {
        if (seen.has(b) || !near(centers[a],centers[b])) continue;
        seen.add(b);
        group.push(b);
      }
    }
    if (group.length>=3 || group.some(j=>mapped.some(c=>near(c,centers[j]))))
      for (const j of group) keep.add(j);
  }
  return proposals.filter((_,i)=>keep.has(i));
}

export function recoverBasins(farm,basins,opts,half,clipRing) {
  const {cover,terrain,roads,roadWidths}=opts;
  if((!farm.candidates.length && !farm.mixed?.length) || !cover || !terrain || !cover.cells.includes(80))return [];
  // Prefer long local access roads over regional highways and village streets.
  const axes=roads.filter((pts,i)=>roadWidths[i]<=6 &&
    Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])>480);
  const angle=districtAngle(axes.length ? axes : roads,basins,axes.length>0), c=Math.cos(angle), s=Math.sin(angle);
  const n=Math.ceil(half*Math.SQRT2/2), mid=n/2;
  const ctx=new OffscreenCanvas(n,n).getContext('2d',{willReadFrequently:true});
  if(!ctx)return [];
  ctx.setTransform(c/4,-s/4,s/4,c/4,mid,mid);
  function path(rings,closed=true){
    ctx.beginPath();
    for(const ring of rings){
      ctx.moveTo(...ring[0]);
      for(let i=1;i<ring.length;i++)ctx.lineTo(...ring[i]);
      if(closed)ctx.closePath();
    }
  }
  path([clipRing || [[-half,-half],[half,-half],[half,half],[-half,half]]]);
  ctx.clip('evenodd');
  ctx.fillStyle='#ff0000';
  for(const rings of farm.mixed || []){path(rings);ctx.fill('evenodd')}
  ctx.fillStyle='#fff';
  for(const rings of farm.candidates){path(rings);ctx.fill('evenodd')}
  ctx.fillStyle=ctx.strokeStyle='#000';
  ctx.lineWidth=7;
  ctx.lineJoin=ctx.lineCap='round';
  for(const rings of [...opts.buildings,...opts.water,...(opts.marine||[]),...opts.cropland,...farm.fields.map(f=>f.rings),...farm.ponds.map(f=>f.rings)]){
    path(rings);ctx.fill('evenodd');ctx.stroke();
  }
  for(const [i,line] of roads.entries()){path([line],false);ctx.lineWidth=(roadWidths[i]||4)+5;ctx.stroke()}
  ctx.lineWidth=8;
  path([...farm.canals,...farm.farmRoads],false);ctx.stroke();
  const pixels=ctx.getImageData(0,0,n,n).data;
  const cells=new Uint8Array(n*n);
  const xy=(i,j)=>[4*((i-mid)*c-(j-mid)*s),4*((i-mid)*s+(j-mid)*c)];
  for(let i=0;i<cells.length;i++){
    if(pixels[i*4]!==255 || pixels[i*4+3]!==255)continue;
    const [x,y]=xy(i%n+.5,Math.floor(i/n)+.5);
    if(Math.max(Math.abs(x),Math.abs(y))>=half)continue;
    const idx=Math.floor((half-y)/cover.step)*cover.n+Math.floor((x+half)/cover.step);
    if(cover.cells[idx]!==80 || (!pixels[i*4+1] && cover.samples?.[idx]!==80))continue;
    const h=terrain.data[Math.round((terrain.ext-y)/terrain.res)*terrain.n+Math.round((terrain.ext+x)/terrain.res)];
    if(h>0 && h<(pixels[i*4+1] ? 100 : 10))cells[i]=1;
  }
  // Detection type controls evidence eligibility above, never the layout
  // of other blocks in the same viewport.
  try {
    const proposals=divideBlocks(cells,n,xy,360,pondContext(basins));
    return clusteredBasins(proposals,basins,132);
  } catch {
    return [];
  }
}
