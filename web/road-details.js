// Source-led road fittings; input coordinates are local east/north metres.
import * as THREE from 'three';
import { snowRule } from './snow.js';
import { laneLayout, roadProfile, signalOffset, signalColor } from './vehicles.js';
import { S, surfaceHeight, pointInPoly } from './geometry.js';
import { Grid } from './gen/geom.js';

const DRIVE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']);
const DETAIL_CAP = 720;
const UP = new THREE.Vector3(0, 1, 0);
const segmentLength = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const pointAt = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function addMesh(group, name, material, rows) {
  if (!rows.length) return null;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, rows.length);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), scale = new THREE.Vector3(), rotation = new THREE.Quaternion();
  rows.forEach((row, i) => {
    rotation.setFromAxisAngle(UP, row.angle || 0);
    if(row.slope) rotation.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),row.slope));
    matrix.compose(position.set(row.x * S, (row.z + row.h / 2) * S, -row.y * S), rotation, scale.set(row.w * S, row.h * S, row.d * S));
    mesh.setMatrixAt(i, matrix);
  });
  mesh.name = name;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  group.add(mesh);
  return mesh;
}

function nearestRoad(index, x, y, limit = 18) {
  let found = null;
  for (const item of index.query([x - limit, y - limit, x + limit, y + limit])) {
    const { a, b } = item, dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    if (!l2) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
    const p = pointAt(a, b, t), d = Math.hypot(x - p[0], y - p[1]);
    if (d <= limit && (!found || d < found.d)) found = { ...item, t, p, d, angle: Math.atan2(dy, dx) };
  }
  return found;
}

// 兩處斑馬線（沿路 3.1 公尺、橫跨路面）的矩形是否相交。
export function overlaps(a, b, long = 1.7) {
  const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], ax = (q) => [[Math.cos(q.angle), Math.sin(q.angle)], [-Math.sin(q.angle), Math.cos(q.angle)]];
  const reach = (q, [x, y]) => { const [u, v] = ax(q); return long * Math.abs(u[0] * x + u[1] * y) + q.half * Math.abs(v[0] * x + v[1] * y); };
  return [...ax(a), ...ax(b)].every((n) => Math.abs(dx * n[0] + dy * n[1]) < reach(a, n) + reach(b, n));
}
export function roadDetails({ roads = [], feats = {}, lightPlan, lowPower, surf, inside=()=>true, picker, points = [], water = [], lines = [] } = {}) {
  const group = new THREE.Group();
  group.name = 'road-details';
  const counts = { lanes: 0, curbs: 0, sidewalks: 0, medians: 0, guardrails: 0, crossings: 0, signals: 0, lamps: 0, railCrossings: 0 };
  if (!surf?.E || !Number.isFinite(surf.half)) return { group, counts, update: () => {} };
  const elevated = (feats.elevated || []).filter(r => DRIVE.has(r?.c) && r.w >= 5 && r.pts?.length > 1).map(r => ({ ...r, b: 1, elevated: true }));
  const usable = [...roads, ...elevated].filter(r => DRIVE.has(r?.c) && r.w >= 5 && r.pts?.length > 1);
  const ground = (x, y) => surfaceHeight(surf,x,y);
  const obstacles=[...lines,...elevated];
  const inWater = (x, y) => water.some(({rings}) => pointInPoly(x, y, rings));
  const valid = (x, y, margin = 1) => (!inside || inside(x, y, margin)) && !(picker?.pick && picker.pick(x, y, margin + 1) >= 0);
  const layerOf=road=>String(road.layer??0);
  const roadIndex = new Grid(36), nodeIndex = new Grid(18), nodes = [];
  for (const road of usable) {
    if (road.elevated) continue;
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1], b = road.pts[i];
      roadIndex.insert([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], { road, a, b });
      // Every vertex is a topological node: side roads often attach to a main
      // road's internal shape point rather than to its endpoint.
      const layer=layerOf(road);
      const aNode = { p: a, away: b, layer }, bNode = { p: b, away: a, layer };
      nodes.push(aNode, bNode);
      nodeIndex.insert([a[0], a[1], a[0], a[1]], aNode);
      nodeIndex.insert([b[0], b[1], b[0], b[1]], bNode);
    }
  }
  const junctionIndex = new Grid(20);
  const NODE_TOLERANCE = 2;
  for (const { p, layer } of nodes) {
    if ([...junctionIndex.query([p[0] - NODE_TOLERANCE, p[1] - NODE_TOLERANCE, p[0] + NODE_TOLERANCE, p[1] + NODE_TOLERANCE])].some(q => q.layer===layer && segmentLength(q.p, p) < NODE_TOLERANCE)) continue;
    const arms = [];
    for (const node of nodeIndex.query([p[0] - NODE_TOLERANCE, p[1] - NODE_TOLERANCE, p[0] + NODE_TOLERANCE, p[1] + NODE_TOLERANCE])) {
      if (node.layer!==layer || segmentLength(node.p, p) >= NODE_TOLERANCE) continue;
      const angle = Math.atan2(node.away[1] - node.p[1], node.away[0] - node.p[0]);
      if (!arms.some(a => Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle))) < .16)) arms.push(angle);
    }
    // Two opposing arms are a continuous road (including separately imported,
    // collinear pieces), not an intersection. Three or more arms are at-grade.
    if (arms.length >= 3) junctionIndex.insert([p[0], p[1], p[0], p[1]], {p,layer});
  }
  const clear = (road, x, y, radius) => ![...junctionIndex.query([x - radius, y - radius, x + radius, y + radius])].some(({p,layer}) => layer===layerOf(road) && Math.hypot(p[0] - x, p[1] - y) < radius);
  // Kerbs and refuges stop where they would lie on another road's carriageway;
  // paint only stops there when that road crosses rather than runs alongside.
  const onOther = (road, x, y, inset, angle) => {
    for (const { road: other, a, b } of roadIndex.query([x - 30, y - 30, x + 30, y + 30])) {
      if (other === road || layerOf(other) !== layerOf(road)) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      if (!l2) continue;
      if (angle !== undefined && Math.abs(Math.sin(Math.atan2(dy, dx) - angle)) < .5) continue;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
      if (Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) < other.w / 2 - inset) return true;
    }
    return false;
  };
  const signals=new Map(), crossingMarks=[], crossed=[], cases=[], lenses=[[],[],[]], lanes = [], centres = [], curbs = [], sidewalks = [], medians = [], guards = [], zebra = [], stops = [], poles = [], arms = [], heads = [], railCrossings = [];

  // Near-view pedestrian fixtures share the existing instanced poles and heads.
  // Never stand a pole inside a carriageway. Preserve the road fittings budget.
  if(lightPlan?.posts) {
    // The head remains over the texel that owns the pool. For a point just
    // inside a road, put only the mast on the verge and cantilever the arm.
    const seen=new Grid(8);
    const budget=lowPower ? 550 : 3200;
    for(const {x,y,h,channel,weight} of lightPlan.posts){
      if(counts.lamps>=budget)break;
      if(weight<.17 || !inside(x,y,.2) || inWater(x,y))continue;
      let px=x,py=y,angle=0,reach=0;
      if(onOther({layer:0},x,y,-.26)){
        const r=nearestRoad(roadIndex,x,y,26);
        if(!r || r.d<.1 || h<4.2)continue;
        reach=r.road.w/2+.65-r.d;
        if(reach<=0 || reach>3.6)continue;
        px+=(x-r.p[0])*reach/r.d;
        py+=(y-r.p[1])*reach/r.d;
        angle=Math.atan2(py-y,px-x);
      }
      if(!valid(px,py,.12) || onOther({layer:0},px,py,-.21) || inWater(px,py))continue;
      if([...seen.query([px-2,py-2,px+2,py+2])].some(([a,b])=>Math.hypot(a-px,b-py)<2))continue;
      seen.insert([px,py,px,py],[px,py]);
      const z=ground(px,py),top=ground(x,y)+h;
      if(top-z<.35) continue;
      poles.push({x:px,y:py,z:z-.1,w:.125,d:.125,h:top-z+.1});
      if(reach)arms.push({x:(px+x)*.5,y:(py+y)*.5,z:top-.03,angle,w:reach,d:.10,h:.10});
      heads.push({x,y,z:top-.10,angle,w:h<2 ? .22 : .47,d:.3,h:.20,channel,weight});
      counts.lamps++;
    }
  } else if (lightPlan && !lowPower) {
    const seen = new Grid(10);
    function post(x,y,h) {
      if (!valid(x,y,.5) || onOther({layer:0},x,y,-.4)) return;
      for (const [a,b] of seen.query([x-7,y-7,x+7,y+7])) if (Math.hypot(x-a,y-b)<7) return;
      const z=ground(x,y);
      seen.insert([x,y,x,y],[x,y]);
      poles.push({x,y,z:z-.14,w:.13,d:.13,h:h+.14});
      poles.push({x,y,z:z-.14,w:.28,d:.28,h:.56});
      heads.push({x,y,z:z+h,w:.48,d:.48,h:.38});
      poles.push({x,y,z:z+h+.38,w:.59,d:.59,h:.12});
      counts.lamps++;
    }
    for (const [x,y] of lightPlan.fills) {
      if (counts.lamps>=180) break;
      post(x,y,3.2);
    }
    for (const [x,y,level] of lightPlan.fixtures) {
      if (counts.lamps>=300) break;
      if (level===0) post(x,y,3);
    }
  }

  // The base bridge generator already supplies guardrails. Draw only deck markings on those spans.
  for (const road of usable) {
    const {one,count,width}=laneLayout(road);
    const pts=roadProfile(road,surf);
    let distance=0;
    for(let i=1;i<pts.length;i++) {
      const a=pts[i-1], b=pts[i], L=segmentLength(a,b);
      if(L<.1) continue;
      const angle=Math.atan2(b[1]-a[1],b[0]-a[0]), nx=-Math.sin(angle), ny=Math.cos(angle);
      const sample=(d,offset)=>{
        const [u,v]=pointAt(a,b,d/L), x=u+nx*offset,y=v+ny*offset;
        return [x,y,road.elevated?a[2]+(b[2]-a[2])*d/L:ground(x,y)];
      };
      const strip=(rows,start,end,offset,depth,height,lift,raise=false)=>{
        if(end-start<.12 || rows.length>=18000) return;
        const left=sample(start,offset), right=sample(end,offset);
        const [x,y]=pointAt(left,right,.5);
        if(!valid(x,y,depth/2) || !inside(left[0],left[1],depth/2) || !inside(right[0],right[1],depth/2)) return;
        // Paving stands on the highest ground under its width, or the verge pokes through it.
        if(raise) for(const [at,p] of [[start,left],[end,right]]) for(const k of [-1,-.5,.5,1]) p[2]=Math.max(p[2],sample(at,offset+k*depth/2)[2]);
        let lifted=0;
        if(raise) for(const t of [.25,.5,.75]) for(const k of [-1,0,1])
          lifted=Math.max(lifted,sample(start+(end-start)*t,offset+k*depth/2)[2]-(left[2]+(right[2]-left[2])*t));
        const rise=right[2]-left[2];
        if(Math.abs(rise)>(end-start)*.35) return;
        rows.push({x,y,z:(right[2]+left[2])/2+lift+Math.min(.5,lifted),angle,slope:Math.atan2(rise,end-start),
          w:Math.hypot(end-start,rise)+.012,d:depth,h:height});
      };
      // Walk in short steps and keep only the runs that are off other carriageways.
      const fitted=(rows,start,end,offset,depth,height,lift,along)=>{
        const n=Math.max(1,Math.ceil((end-start)/1.5)), step=(end-start)/n;
        let from=null;
        for(let k=0;k<=n;k++) {
          const free=k<n && !onOther(road,...sample(start+(k+.5)*step,offset).slice(0,2),.12-depth/2,along);
          if(free && from===null) from=start+k*step;
          if(!free && from!==null) {
            // Slivers left between two junction arms read as rubble.
            if(start+k*step-from>=1.6 || n<2) strip(rows,from,start+k*step,offset,depth,height,lift,true);
            from=null;
          }
        }
      };
      // 轉角處的側線照斜接長度收放：外側補滿開口，內側不互相穿插。
      const turn=(p,q,r)=>{ if(!p||!r) return 0; let t=Math.atan2(r[1]-q[1],r[0]-q[0])-Math.atan2(q[1]-p[1],q[0]-p[0]); t-=Math.PI*2*Math.round(t/(Math.PI*2)); return Math.tan(Math.max(-1.1,Math.min(1.1,t))/2); };
      const bend0=turn(pts[i-2],a,b), bend1=turn(a,b,pts[i+1]);
      const from=(u,offset)=>u===0||offset*bend0>u?offset*bend0:u, upto=(end,offset)=>end===L||L-offset*bend1<end?L-offset*bend1:end;
      const side=(rows,u,end,offset,...rest)=>fitted(rows,from(u,offset),upto(end,offset),offset,...rest);
      const divider=!road.b && road.w>=18 && !one && count>=4 && count%2===0;
      if(road.w>=8 && count>1) for(let j=1;j<count;j++) {
        const lateral=width*(j-count/2);
        if(divider && !lateral) continue;
        // Carry the dash phase across vertices, even where the deck is sampled every 4 m.
        for(let u=-(distance%9);u<L;u+=9) {
          const start=Math.max(0,u), end=Math.min(L,u+3.6);
          if(end<=start) continue;
          const [x,y]=sample((start+end)/2,lateral);
          if(road.elevated || clear(road,x,y,8) && !onOther(road,x,y,0,angle)) strip(!one && !lateral?centres:lanes,start,end,lateral,.14,.022,.055);
        }
      }
      for(let u=0;u<L;u+=6) {
        const end=Math.min(L,u+6), [x,y]=sample((u+end)/2,0);
        if(road.elevated || !clear(road,x,y,Math.max(8,road.w*.46))) continue;
        for(const hand of [-1,1]) {
          if(road.b) { const o=hand*(road.w/2-.12); strip(guards,from(u,o),upto(end,o),o,.14,.7,.05); }
          else {
            side(curbs,u,end,hand*(road.w/2+.18),.23,.75,-.605);
            if(road.w>=8 && road.c!=='motorway' && road.c!=='trunk') {
              side(sidewalks,u,end,hand*(road.w/2+.96),1.34,.7,-.605);
            }
          }
        }
        if(divider) fitted(medians,u,end,0,.64,.29,-.035,angle);
      }
      if(!lightPlan?.posts && !road.b && road.w>=7) for(let u=(66-distance%44)%44;u<L && counts.lamps<DETAIL_CAP;u+=44) {
        const [x,y,z]=sample(u,road.w/2+.8);
        if(!clear(road,x,y,11) || !valid(x,y,1.5) || onOther(road,x,y,-.2)) continue;
        poles.push({x,y,z:z-.13,angle,w:.13,d:.13,h:5.93});
        arms.push({x:x-nx*.65,y:y-ny*.65,z:z+5.63,angle,w:.12,d:1.38,h:.12});
        heads.push({x:x-nx*1.29,y:y-ny*1.29,z:z+5.51,angle,w:.35,d:.62,h:.14});
        counts.lamps++;
      }
      distance+=L;
    }
  }
  Object.assign(counts,{lanes:lanes.length+centres.length,curbs:curbs.length,sidewalks:sidewalks.length,
    guardrails:guards.length,medians:medians.length});
  for (const point of points) {
    if (!['signal','crossing','zebra'].includes(point?.kind) || ['no','unmarked'].includes(point.markings)) continue;
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const hit = nearestRoad(roadIndex, point.x, point.y, 6);
    if (!hit || hit.road.elevated || !valid(hit.p[0], hit.p[1])) continue;
    const { road, p, angle } = hit, nx = -Math.sin(angle), ny = Math.cos(angle), base = ground(...p);
    if (!inside(p[0],p[1],Math.min(road.w*.5,7))) continue;
    if (point.kind === 'zebra') {
      // 分隔車道的大路口，每條路各標一處，疊起來像一團白色網格；和已經畫好的重疊就略過。
      if (crossed.some((o) => overlaps(o, { p, angle, half: road.w / 2 }))) continue;
      crossed.push({ p, angle, half: road.w / 2 });
      const n=Math.max(4,Math.floor((road.w-1)/.83));
      for (let k=0;k<n;k++) {
        const off=(k-(n-1)/2)*.83;
        const x=p[0]+nx*off,y=p[1]+ny*off;
        if(valid(x,y,.3)) zebra.push({x,y,z:ground(x,y)+.06,angle,w:3.1,d:.42,h:.028});
      }
      // The marked road surface, rather than a nearest-light guess, defines
      // the walking endpoints. Broad roads need a separately proven refuge.
      const half = Math.max(0, road.w / 2 + .48);
      const from = { x: p[0] - nx * half, y: p[1] - ny * half };
      const to = { x: p[0] + nx * half, y: p[1] + ny * half };
      const h0 = ground(from.x, from.y), h1 = ground(to.x, to.y);
      if (!road.b && layerOf(road)==='0' && road.w <= 8 && [-1,-.5,0,.5,1].every(k=>{
          const x=p[0]+nx*half*k,y=p[1]+ny*half*k;
          return valid(x,y,.65) && !inWater(x,y);
        })
        && !obstacles.some(r=>r.pts?.some((b,i)=>{
          if (!i) return false;
          const a=r.pts[i-1],dx=b[0]-a[0],dy=b[1]-a[1];
          const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
          return Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t)<half+(r.w||5)/2;
        })) && valid(from.x, from.y, .35) && valid(to.x, to.y, .35)
        && Math.abs(h1 - h0) <= .35) {
        crossingMarks.push({ road, x: p[0], y: p[1], angle, from: { ...from, h: h0 }, to: { ...to, h: h1 }, length: 2 * half });
      }
      counts.crossings++;
    } else if (point.kind === 'crossing') {
      railCrossings.push({ x: p[0], y: p[1], z: base + .06, angle, w: .16, d: Math.min(road.w, 10), h: .04 }); counts.railCrossings++;
    } else if (point.kind === 'signal') {
      const before=poles.length;
      for (const side of [-1, 1]) {
        // A signal mapped at the centre of a junction stands at its corner: back up
        // along the road, then outwards, to the first spot off every carriageway.
        const ux = Math.cos(angle), uy = Math.sin(angle);
        let x, y, free = false;
        for (let out = 0; out < 15 && !free; out += 1.2) for (let back = 0; back < 18 && !free; back += 1.2) for (const way of [side, -side]) {
          const off = side * (road.w / 2 + .45 + out);
          x = p[0] + nx * off + ux * way * back; y = p[1] + ny * off + uy * way * back;
          if ((free = valid(x, y) && !onOther(road, x, y, -.2))) break;
        }
        if (!free) continue;
        const g = ground(x, y);
        poles.push({ x, y, z: g, angle, w: .16, d: .16, h: 4.8 });
        arms.push({ x: x - Math.cos(angle) * .55, y: y - Math.sin(angle) * .55, z: g + 4.45, angle, w: 1.25, d: .14, h: .14 });
        cases.push({x:x-Math.cos(angle)*1.12,y:y-Math.sin(angle)*1.12,z:g+3.89,angle,w:.17,d:.33,h:.98});
        for (let j = 0; j < 3; j++) lenses[j].push({ offset:signalOffset(angle), x: x - Math.cos(angle) * 1.12, y: y - Math.sin(angle) * 1.12, z: g + 3.95 + j * .3, angle, w: .24, d: .24, h: .24 });
      }
      if (poles.length===before) continue;
      if(!signals.has(road)) signals.set(road,[]);
      signals.get(road).push({x:p[0],y:p[1],offset:signalOffset(angle)});
      const sign=String(road.oneway)==='-1'?-1:1;
      const stopP = pointAt(hit.a, hit.b, Math.max(0,Math.min(1,hit.t-sign*3 / segmentLength(hit.a, hit.b))));
      stops.push({ x: stopP[0], y: stopP[1], z: ground(...stopP) + .045, angle, w: .34, d: Math.min(road.w * .9, 12), h: .025 }); counts.signals++;
    }
  }
  // Only signal-protected, short crossings proceed. Red is nine seconds; keep
  // a staggered start and clearance rather than accelerating pedestrians.
  const crossings = crossingMarks.flatMap(mark => {
    const nearby = (signals.get(mark.road) || []).map(signal => ({ signal, d: Math.hypot(signal.x - mark.x, signal.y - mark.y) }))
      .filter(({ d }) => d <= 32).sort((a, b) => a.d - b.d)[0];
    if (!nearby) return [];
    const duration = mark.length / 1.3;
    if (duration + 2.1 > 9) return [];
    return [{ ...mark, signalOffset: nearby.signal.offset, duration }];
  });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f1df, roughness: .72, transparent: true });
  // Opposing traffic is split by yellow paint in Taiwan, same-way lanes by white.
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe3b23c, roughness: .72, transparent: true });
  const grey = new THREE.MeshStandardMaterial({ color: 0xb8b5ab, roughness: .9, transparent: true });
  const side = new THREE.MeshStandardMaterial({ color: 0x99978e, roughness: .95, transparent: true });
  const metal = new THREE.MeshStandardMaterial({ color: 0x72777a, roughness: .55, metalness: .5, transparent: true });
  const light = new THREE.MeshStandardMaterial({ color: 0x30383b, roughness: .6, transparent: true, emissive: 0xffc980, emissiveIntensity: 0 });
  // 標線被車輪磨出來，人行道有人踩過，都不會整片蓋滿。
  for (const [paint, level] of [[white, 0.2], [yellow, 0.2], [side, 0.8]]) snowRule(paint, 'SNOW_LEVEL', level.toFixed(2));
  const meshes = [addMesh(group,'signal-housing',new THREE.MeshStandardMaterial({color:0x262b2c}),cases), addMesh(group, 'road-lanes', white, lanes), addMesh(group, 'road-centre-lines', yellow, centres), addMesh(group, 'road-curbs', grey, curbs), addMesh(group, 'road-sidewalks', side, sidewalks), addMesh(group, 'road-medians', grey, medians), addMesh(group, 'road-guardrails', metal, guards), addMesh(group, 'road-crossings', white, zebra), addMesh(group, 'rail-crossings', metal, railCrossings), addMesh(group, 'road-stop-lines', white, stops), addMesh(group, 'road-poles', metal, poles), addMesh(group, 'road-light-arms', metal, arms), addMesh(group, 'road-light-heads', light, heads)].filter(Boolean);
  if(lightPlan?.posts && heads.length){
    const mesh=group.getObjectByName('road-light-heads');
    const codes=new Float32Array(heads.length*2);
    heads.forEach(({channel,weight},i)=>codes.set([channel,weight],2*i));
    mesh.geometry.setAttribute('aLamp',new THREE.InstancedBufferAttribute(codes,2));
    const shopping={value:1};
    light.userData.shopping=shopping;
    light.onBeforeCompile=shader=>{
      shader.uniforms.uShopping=shopping;
      shader.vertexShader='attribute vec2 aLamp; varying vec2 vLamp;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\n vLamp=aLamp;');
      shader.fragmentShader='varying vec2 vLamp; uniform float uShopping;\n'+shader.fragmentShader
        .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
          vec3 hue=vLamp.x<.5 ? vec3(.94,.89,.78) : vLamp.x<1.5 ? vec3(1.,.75,.52) : vec3(1.,.60,.29);
          totalEmissiveRadiance=emissive.r*hue*vLamp.y*(vLamp.x>2.5 ? .15+.85*uShopping : 1.);
        `);
    };
  }
  const bulbs=[];
  for(const offset of [0,8]) [0x42c277,0xf4ae25,0xeb3928].forEach((color,i)=>{
    const mesh=addMesh(group,'signal-'+offset+'-'+i,new THREE.MeshStandardMaterial({color:0x342e2a,emissive:color}),lenses[i].filter(v=>v.offset===offset));
    if(mesh) { meshes.push(mesh); bulbs.push({mesh,offset,i}); }
  });
  function animate(seconds,night=0,power=1) {
    for(const {mesh,offset,i} of bulbs) {
      mesh.material.emissiveIntensity=signalColor(seconds,offset)===i?(1+night)*power:0;
    }
  }
  animate(0);
  function update(distance = 0, night = 0, shops=1) {
    if(light.userData.shopping) light.userData.shopping.value=shops;
    const close = distance < 1.1, mid = distance < 2.8, opacity = mid ? 1 : Math.max(0, 1 - (distance - 2.8) / 1.2);
    for (const mesh of meshes) {
      mesh.visible=close || (opacity>0 && ['road-lanes','road-centre-lines','road-guardrails','road-crossings','road-stop-lines'].includes(mesh.name));
      mesh.material.opacity=opacity;
      if(mesh.material===light) light.emissiveIntensity=night*1.8;
    }
  }
  update();
  return { group, counts, update, signals, crossings, animate };
}
