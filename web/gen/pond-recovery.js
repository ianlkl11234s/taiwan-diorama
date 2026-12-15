// Satellite detections are often whole clusters. Fit small separate illustrative
// basins only inside the supported gaps. These are never equipment sites.
import { centroid, minRect } from './geom.js';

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

// 4 m cells, 4 m shared dikes. Test whole rectangles including their interiors.
// The limited search prevents a single detection becoming an oversized lake.
export function fitBasins(cells,n,cap=180,interior=false){
  const boxes=[];
  // Reserve the broad interiors first. Otherwise the first diagonal edge
  // consumes the budget as a staircase of narrow ponds on one side only.
  for(const minArea of interior ? [270,84] : [84]) {
    for(let y=0;y<=n-7 && boxes.length<cap;y++) for(let x=0;x<=n-7 && boxes.length<cap;x++){
      if(!cells[y*n+x])continue;
      const depth=interior ? 14+Math.floor(y/35)%4 : 20;
      let w=Math.min(interior ? 22 : 26,n-x),best=0,width=0,height=0;
      for(let h=1;h<=Math.min(depth,n-y) && w>=7;h++){
        let j=0;
        while(j<w && cells[(y+h-1)*n+x+j])j++;
        w=j;
        if(h>=7 && w>=7 && w*h>=minArea && w*h>best){
          best=w*h;width=w;height=h;
        }
      }
      if(!best)continue;
      boxes.push([x,y,width,height]);
      for(let i=y;i<y+height;i++)cells.fill(0,i*n+x,i*n+x+width);
      x+=width-1;
    }
  }
  return boxes;
}

// A lone patch of dark pixels may be shade or seasonally wet ground.
// Accept groups of three or more, or a gap beside an existing basin.
export function clusteredBasins(proposals, basins) {
  if (!proposals.length) return [];
  const mapped = basins.map(centroid);
  const centers = proposals.map(centroid);
  const near = ([x,y],[u,v]) => (x-u)**2+(y-v)**2 <= 85**2;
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
  const mixed=!!farm.mixed?.length;
  // Prefer long local access roads over regional highways and village streets.
  const axes=mixed ? roads.filter((pts,i)=>roadWidths[i]<=6 &&
    Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])>half*.6) : [];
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
  for(const rings of [...opts.buildings,...opts.water,...opts.cropland,...farm.fields.map(f=>f.rings),...farm.ponds.map(f=>f.rings)]){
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
  const proposals=fitBasins(cells,n,mixed ? 360 : 180,mixed).map(([x,y,w,h])=>[
    [xy(x+.5,y+.5),xy(x+w-.5,y+.5),xy(x+w-.5,y+h-.5),xy(x+.5,y+h-.5)]
  ]);
  return clusteredBasins(proposals,basins);
}
