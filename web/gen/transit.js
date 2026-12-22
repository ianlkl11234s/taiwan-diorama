// Physical tracks are individual OSM ways. Never infer a viaduct from the route-colour overlay.
import { clipLine } from './geom.js';
import { clipLineToRing, ptInRing, distToRing } from '../shape-utils.js';
import { sampleE } from '../geometry.js';

// Specific v4 building footprints verified against the local station and track centreline.
// Keep their array indices (roof/tank references) and never alter an unrelated host.
const checked = [
  [13993719014572,120.2842225,22.6184985, '駁二大義',.32,0],
  [13993719014514,120.2842225,22.6184985, '駁二大義',.32,0],
  [14051033047592,121.5435546,25.0333294,'大安',11.6,5.8],
  [14010084073478,120.6492346,24.1620975,'市政府',15.65,8],
];
export function stationFootprints(blds,feats,P) {
  const ids=new Set();
  for (const [id,lon,lat,name,height,bottom] of checked) {
    const i=blds.findIndex(b=>b.id===id && b.poi==='transit' && b.pn?.includes(name));
    if (i<0) continue;
    const b=blds[i], [x,y]=P.fwd(lon,lat);
    if (b.lm || b.on!==undefined || !b.rings[0].every(([u,v])=>Math.hypot(u-x,v-y)<139)) continue;
    b.h=height;
    b.min_h=bottom;
    ids.add(i);
  }
  if (ids.size) feats.tanks=feats.tanks?.filter(t=>!ids.has(t[4])) || [];
}

export function transitData(features, P, surf, ring) {
  const { E, half, N } = surf;
  const inside = (x,y,m=0) => Math.max(Math.abs(x),Math.abs(y)) <= half-m &&
    (!ring || (ptInRing(x,y,ring) && (!m || distToRing(x,y,ring) >= m)));
  const ground = (x,y) => sampleE(E,half,N,x,y);
  const points = [], stops = [], lines = [], ways = [], ends = new Map();
  const below = [];
  let tunnels = 0, unknown = 0;
  for (const [f] of features.values()) {
    const p = f.properties, g = f.geometry;
    if (g.type === 'Point') {
      const [x,y] = P.fwd(...g.coordinates);
      if (inside(x,y,1)) (p.kind==='station' ? stops : points).push({...p,x,y});
      continue;
    }
    if (g.type !== 'LineString') continue;
    const ll = g.coordinates;
    const pts = ll.map(v=>P.fwd(...v));
    const parts = ring ? clipLineToRing(pts,ring) : clipLine(pts,half-2.5);
    if (!parts.length) continue;
    if (p.mode==='tunnel') {
      tunnels++;
      for (const part of parts) for (let i=1;i<part.length;i++) {
        const [ax,ay]=part[i-1], [bx,by]=part[i], n=Math.ceil(Math.hypot(bx-ax,by-ay)/12);
        for (let j=0;j<n;j++) below.push([ax+(bx-ax)*j/n,ay+(by-ay)*j/n]);
      }
      continue;
    }
    const w = {...p, parts, pts, keys:[ll[0].join(),ll.at(-1).join()]};
    ways.push(w);
    for (const key of w.keys) {
      if (!ends.has(key)) ends.set(key,[]);
      ends.get(key).push(w);
    }
  }
  // Resolve only short missing links bounded by confirmed structures at both ends.
  const neighbours = w => w.keys.map(k=>ends.get(k).filter(v=>v!==w && v.sys===w.sys));
  for (const w of ways) {
    const adjacent = neighbours(w);
    if (w.mode==='unknown' && w.pts.reduce((n,p,i)=>i?n+Math.hypot(p[0]-w.pts[i-1][0],p[1]-w.pts[i-1][1]):0,0)<250 && adjacent.every(list=>list.some(v=>v.mode==='bridge'))) {
      w.mode='bridge';
      w.layer=adjacent[0].find(v=>v.mode==='bridge').layer;
    }
    w.lift = w.sys==='CABLE' ? 26 : w.mode==='bridge' ?
      (w.sys==='THSR'? 12 : w.sys==='WENHU'? 13 : w.sys==='MRT'? 11 : 7) + Math.min(3,Math.max(0,w.layer-1))*3 : 0;
  }
  for (const w of ways) {
    if (w.mode==='unknown') { unknown++; continue; }
    const connected = neighbours(w).map(list=>Math.max(w.lift,...list.map(v=>v.lift)));
    for (const part of w.parts) {
      const endHeights=[0,-1].map((idx,k)=>Math.hypot(part.at(idx)[0]-w.pts.at(idx)[0],part.at(idx)[1]-w.pts.at(idx)[1])<.01?connected[k]:w.lift);
      const distances = [0];
      for (let i=1;i<part.length;i++) distances.push(distances[i-1]+Math.hypot(part[i][0]-part[i-1][0],part[i][1]-part[i-1][1]));
      const total = distances.at(-1);
      if (total<.2) continue;
      const pts = [];
      for (let i=1;i<part.length;i++) {
        const [ax,ay] = part[i-1], [bx,by] = part[i];
        const gap = distances[i]-distances[i-1], n = Math.max(1,Math.ceil(gap/9));
        // On a cross slope the uphill edge of the bed must still clear the ground.
        const ex = gap ? (ay-by)/gap*2 : 0, ey = gap ? (bx-ax)/gap*2 : 0;
        const bed = w.mode==='surface' ? (x,y)=>Math.max(ground(x,y),ground(x+ex,y+ey),ground(x-ex,y-ey)) : ground;
        for (let j=i===1?0:1;j<=n;j++) {
          const t=j/n, x=ax+(bx-ax)*t, y=ay+(by-ay)*t;
          const d=distances[i-1]*(1-t)+distances[i]*t;
          const height = Math.max(w.lift,endHeights[0]-d*.09,endHeights[1]-(total-d)*.09);
          pts.push([x,y,bed(x,y)+height+.23]);
        }
      }
      const grassy=w.sys==='LRT' && w.mode==='surface' && w.name.includes('高雄');
      lines.push({pts,grassy,sys:w.sys,name:w.name,elevated:w.lift>0,electrified:!!w.wire,service:w.service,length:total});
    }
  }
  const stations = [];
  for (const stop of stops) {
    const candidates = [];
    for (const line of lines) {
      if (line.sys!==stop.sys) continue;
      let nearest;
      for (let i=1;i<line.pts.length;i++) {
        const [x,y,z]=line.pts[i-1], [u,v,h]=line.pts[i], dx=u-x, dy=v-y;
        const l2=dx*dx+dy*dy;
        if (l2<.01) continue;
        const t=Math.max(0,Math.min(1,((stop.x-x)*dx+(stop.y-y)*dy)/l2));
        const px=x+t*dx, py=y+t*dy, d=Math.hypot(px-stop.x,py-stop.y);
        if (d<30 && (!nearest || d<nearest.d)) nearest={x:px,y:py,z:z+t*(h-z),angle:Math.atan2(dy,dx),d,elevated:line.elevated};
      }
      if (nearest) candidates.push(nearest);
    }
    candidates.sort((a,b)=>a.d-b.d);
    const a=candidates[0];
    if (!a || a.d>22 || stations.some(s=>Math.hypot(s.x-stop.x,s.y-stop.y)<24)) continue;
    const {angle}=a, nx=-Math.sin(angle), ny=Math.cos(angle);
    const offsets = candidates.filter(c=>Math.abs(Math.sin(c.angle-angle))<.22 && Math.abs(c.z-a.z)<3 &&
      Math.abs((c.x-a.x)*ny-(c.y-a.y)*nx)<5).map(c=>(c.x-a.x)*nx+(c.y-a.y)*ny);
    const low=Math.min(...offsets), high=Math.max(...offsets), mid=(low+high)/2;
    const sys=stop.sys;
    let x=a.x+nx*mid, y=a.y+ny*mid;
    // Some station nodes mark the end of the hall. Project the surveyed footprint centre onto the axis.
    const [lon,lat]=P.inv(x,y);
    const site=[
      ['市政府',120.6492346,24.1620975,-29,-44,123],
      ['劍潭',121.5249806,25.0842913,1,-23,158],
      ['大安',121.5435546,25.0333294,5,-49,81],
      ['駁二大義',120.2842225,22.6184985,-10,6,36],
    ].find(([name,lo,la])=>stop.name===name && Math.hypot(lon-lo,lat-la)<.00035);
    if (site) {
      const shift=-ny*site[3]+nx*site[4];
      x-=ny*shift; y+=nx*shift;
    }
    let length=site?.[5] ?? ({THSR:245,MRT:108,WENHU:78,LRT:38,TRA:135,CABLE:22})[sys];
    const span=(high-low)/2, width=span+(sys==='LRT'?4.3:6);
    while (length>=16 && ![-1,0,1].every(k=>inside(x-ny*k*length/2,y+nx*k*length/2,width+1))) length-=6;
    if (length>=16) stations.push({...stop,x,y,z:a.z,angle,length,span,width,site:site?.[0],elevated:a.elevated});
  }
  gradeViaducts(lines,stations,ground);
  return {lines,stations,points,below,inside,tunnels,unknown};
}

// Fit the deck along the mapped centreline, independent of the short DEM undulations
// under each pier. Distances are in metres, not vertex counts (OSM spacing varies).
function gradeViaducts(lines,stations,ground) {
  const joins=new Map(), profiles=[];
  const platforms=stations.filter(s=>s.elevated && s.sys!=='CABLE');
  for (const s of platforms) { s.sum=0; s.weight=0; }
  for (const line of lines) {
    if (!line.elevated || line.sys==='CABLE') continue;
    const {pts,sys}=line, d=[0];
    for(let i=1;i<pts.length;i++) d.push(d[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
    const radius=sys==='THSR'?240:130;
    const weights=d.map((v,i)=>((d[i+1]??v)-(d[i-1]??v))/2);
    const locks=pts.map(([x,y,z],i)=>{
      for(const s of platforms) {
        if(s.sys!==sys || Math.abs(z-s.z)>5) continue;
        const dx=x-s.x, dy=y-s.y, c=Math.cos(s.angle), b=Math.sin(s.angle);
        if(Math.abs(dx*c+dy*b)>s.length/2+9 || Math.abs(dy*c-dx*b)>s.width+2) continue;
        s.sum+=z*weights[i]; s.weight+=weights[i];
        return s;
      }
    });
    const ends=[0,pts.length-1].map(i=>{
      const [x,y]=pts[i], key=sys+':'+x.toFixed(3)+','+y.toFixed(3);
      if(!joins.has(key)) joins.set(key,{sum:0,weight:0});
      const joint=joins.get(key);
      if(locks[i]) joint.station=locks[i];
      return joint;
    });
    // Compact, smooth kernel. Endpoints on consecutive ways share the same estimate.
    const heights=d.map((v,i)=>{
      let sum=0,weight=0;
      for(let j=i;j>=0 && v-d[j]<radius;j--) add(j);
      for(let j=i+1;j<d.length && d[j]-v<radius;j++) add(j);
      function add(j) {
        const w=weights[j]*(1-((d[j]-v)/radius)**2)**3;
        sum+=w*pts[j][2]; weight+=w;
      }
      if(i===0 || i===d.length-1) {
        const end=ends[i===0?0:1];
        end.sum+=sum; end.weight+=weight;
      }
      return sum/weight;
    });
    profiles.push({pts,d,locks,ends,heights,radius});
  }
  for(const s of platforms) {
    if(s.weight) s.z=s.sum/s.weight;
    delete s.sum; delete s.weight;
  }
  // Bring a connecting surface ramp to exactly the same height as the bridge.
  for(const line of lines) {
    if(line.elevated) continue;
    const {pts,sys}=line;
    for(const i of [0,pts.length-1]) {
      const [x,y]=pts[i], joint=joins.get(sys+':'+x.toFixed(3)+','+y.toFixed(3));
      if(joint) joint.ramp=pts[i][2];
    }
  }
  for(const {pts,d,locks,ends,heights,radius} of profiles) {
    const anchors=locks.map(s=>s?.z);
    for(const [k,end] of ends.entries()) {
      anchors[k===0?0:d.length-1]=end.station?.z ?? end.ramp ?? end.sum/end.weight;
    }
    let left=0;
    for(let right=1;right<d.length;right++) {
      if(anchors[right]===undefined) continue;
      const span=d[right]-d[left];
      const blend=t=>t*t*(3-2*t);
      for(let i=left;i<=right;i++) {
        const a=d[i]-d[left], b=d[right]-d[i];
        const chord=anchors[left]+(anchors[right]-anchors[left])*blend(span?a/span:0);
        const w=blend(Math.min(1,a/radius,b/radius));
        const z=chord+w*(heights[i]-chord);
        pts[i][2]=Math.max(z,ground(pts[i][0],pts[i][1])+1.6);
      }
      left=right;
    }
  }
}
