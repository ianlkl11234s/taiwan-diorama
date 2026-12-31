import { attachCircuits, shopAt, switchSigns } from './shop-lighting.js';
// 都市近景設施：只依 OSM 點位／POI 類別提示，不從鄰近建物猜測用途。
// 輸入為 local 東北公尺；Three 世界為 km（x, height, -y）。
import { urbanDetails } from './places/urban.js';
import * as THREE from 'three';
import { S, surfaceHeight, pointInPoly } from './geometry.js';
import { stationEntrances } from './entrances.js';
import { streetscape } from './streetscape.js';
import { rooftops } from './rooftops.js';
import { projectingSigns } from './signs.js';

const MAX_STATIONS = 72;
const MAX_POI_DETAILS = 54;
const MAX_BIKES = 180;

function hash(n) {
  n = Math.imul((n | 0) ^ ((n | 0) >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function seedOf(value, i = 0) {
  const text = `${value?.name || ''}:${value?.kind || value?.cat || ''}:${Math.round(value?.x || 0)}:${Math.round(value?.y || 0)}:${i}`;
  let h = 2166136261;
  for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 16777619);
  return h;
}

// A pitched tile canopy with an upswept eave at each end. Keep the underside
// closed and give the long edges a little thickness for low-angle views.
function gateCanopy() {
  const geometry=new THREE.BoxGeometry(1,.09,1.48,24,1,8);
  const pos=geometry.attributes.position;
  for(let i=0;i<pos.count;i++) {
    const end=Math.abs(pos.getX(i))*2, run=Math.abs(pos.getZ(i))/.74;
    pos.setY(i,pos.getY(i)+.48*(1-Math.min(1,run))**1.45+.29*end**5);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function batch(name, geometry, material, entries) {
  if (!entries.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const m = new THREE.Matrix4();
  for (let i = 0; i < entries.length; i++) {
    const { x, y, z, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1, color } = entries[i];
    m.compose(
      new THREE.Vector3(x * S, z * S, -y * S),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll,'YXZ')),
      new THREE.Vector3(sx * S, sy * S, sz * S),
    );
    mesh.setMatrixAt(i, m);
    if (color) mesh.setColorAt(i, new THREE.Color(color));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function addBatches(group, rows) {
  for (const [name, geometry, material, entries] of rows) {
    const mesh = batch(name, geometry, material, entries);
    if (mesh) group.add(mesh);
  }
}

function roadIndex(roads, cellSize = 72) {
  const cells = new Map();
  const put = (cx, cy, segment) => {
    const key = `${cx},${cy}`;
    let list = cells.get(key);
    if (!list) cells.set(key, (list = []));
    list.push(segment);
  };
  for (const road of roads || []) {
    if (['footway','path','cycleway','pedestrian','steps'].includes(road?.c)) continue;
    const pts = road?.pts;
    if (!Array.isArray(pts)) continue;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      if (len2 < 1) continue;
      const segment = { c: road.c, ax, ay, dx, dy, len2, yaw: Math.atan2(dy, dx), radius: Math.max(1.8, (road.w || 6) / 2) };
      const pad = segment.radius + 8;
      for (let cx = Math.floor((Math.min(ax, bx) - pad) / cellSize); cx <= Math.floor((Math.max(ax, bx) + pad) / cellSize); cx++)
        for (let cy = Math.floor((Math.min(ay, by) - pad) / cellSize); cy <= Math.floor((Math.max(ay, by) + pad) / cellSize); cy++) put(cx, cy, segment);
    }
  }
  return { cells, cellSize };
}

function closestRoad(index, x, y) {
  let best = null, bestD2 = Infinity;
  const cx = Math.floor(x / index.cellSize), cy = Math.floor(y / index.cellSize), seen = new Set();
  for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
    for (const s of index.cells.get(`${cx + ox},${cy + oy}`) || []) {
      if (seen.has(s)) continue;
      seen.add(s);
      const t = Math.max(0, Math.min(1, ((x - s.ax) * s.dx + (y - s.ay) * s.dy) / s.len2));
      const qx = s.ax + s.dx * t, qy = s.ay + s.dy * t, d2 = (x - qx) ** 2 + (y - qy) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = { ...s, x: qx, y: qy, distance: Math.sqrt(d2) }; }
    }
  }
  return best;
}

function explicitMarket(p) {
  return ['market', 'marketplace'].includes(String(p?.kind || p?.sub || p?.type || '').toLowerCase()) || /市場|market/i.test(p?.name || '');
}
function named(p, pattern) { return typeof p?.name === 'string' && pattern.test(p.name); }

/**
 * 以小型程序化模型增加可辨識的都市服務。沒有通過地面／建物／裁切檢查時直接略過，
 * 所以 counts 是實際繪出的數量，並非輸入資料量。
 */
export function cityDetails({ roofSeeds, signClock, points = [], pois = [], blds = [], roads = [], water = [], below = [], objects = [], trees = [], reserved, picker, surf, tops, feats, lowPower, inside = () => true } = {}) {
  const group = new THREE.Group();
  group.name = 'city-details';
  const views=[];
  const counts = { bikeStations: 0, buses: 0, entrances: 0, bikes: 0, poi: 0, skipped: 0 };
  if (!surf?.E || !Number.isFinite(surf.half) || !Number.isFinite(surf.N)) return { group, counts };

  const ground = (x, y) => surfaceHeight(surf, x, y);
  const streetIndex = roadIndex(roads);
  const streetClear = (x, y, clearance = 0) => {
    const road = closestRoad(streetIndex, x, y);
    return !road || road.distance >= road.radius + clearance;
  };
  const free = (x, y, radius = 0.4) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !inside(x, y, radius) || !streetClear(x, y, Math.min(radius, 1.1))) return false;
    // 每個四角都檢查，避免車架、棚頂跨進建物或裁切邊界。
    for (const [dx, dy] of [[0, 0], [radius, radius], [radius, -radius], [-radius, radius], [-radius, -radius]]) {
      if (!inside(x + dx, y + dy, 0) || picker?.pick?.(x + dx, y + dy, 0) >= 0) return false;
    }
    return Number.isFinite(ground(x, y));
  };
  // POI 點通常位於建物內；僅沿該建物真正外牆找一面相鄰道路且有足夠長度的立面。
  const facadeFor = (p, minLength) => {
    const bid = picker?.pick?.(p.x, p.y, 0);
    const ring = bid >= 0 ? blds?.[bid]?.rings?.[0] : null;
    if (claimed.has(bid) || blds[bid]?.lm || !Array.isArray(ring) || ring.length < 3) return null;
    let choice = null;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      if (length < minLength) continue;
      const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, yaw = Math.atan2(dy, dx);
      for (const sign of [-1, 1]) {
        const nx = (-dy / length) * sign, ny = (dx / length) * sign;
        const frontX = x + nx * 0.72, frontY = y + ny * 0.72;
        const road = closestRoad(streetIndex, frontX, frontY);
        // 外牆裝飾只可落在外側淨空，且不能伸入車道。
        if (!inside(frontX, frontY, 0.5) || picker?.pick?.(frontX, frontY, 0) >= 0 || !streetClear(frontX, frontY, 0.34)) continue;
        const clearEnds = [-Math.min(length * 0.42, minLength * 0.45), Math.min(length * 0.42, minLength * 0.45)].every((u) =>
          free(frontX + Math.cos(yaw) * u, frontY + Math.sin(yaw) * u, 0.34));
        if (!clearEnds) continue;
        if (!road || road.distance>28 || Math.hypot(x-p.x,y-p.y)>48) continue;
        const score = -road.distance - .45*Math.hypot(x-p.x,y-p.y);
        if (!choice || score > choice.score) choice = { bid, x: frontX, y: frontY, z: ground(frontX, frontY), yaw, length, nx, ny, score };
      }
    }
    return choice;
  };

  const blue = new THREE.MeshStandardMaterial({ color: 0xe9aa26, roughness: 0.54, metalness: 0.08 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf0bd32, roughness: 0.68 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x687278, roughness: 0.48, metalness: 0.62 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x263036, roughness: 0.72, metalness: 0.16 });
  const glass = new THREE.MeshLambertMaterial({ color: 0xa9c7d0, transparent: true, opacity: 0.48, depthWrite: false });
  const red = new THREE.MeshStandardMaterial({ color: 0xb94c3e, roughness: 0.72 });
  const green = new THREE.MeshStandardMaterial({ color: 0x477653, roughness: 0.78 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.83 });
  // Kept dark in daylight; these are deliberately small, facade-bound cues rather
  // than point lights, so dense selections do not gain a lighting cost.
  const nightMaterials = [];
  const nightMaterial = (color, emissive = color) => {
    const material = new THREE.MeshStandardMaterial({ color, emissive: 0x000000, roughness: 0.48 });
    nightMaterials.push({ material, emissive });
    return material;
  };
  const windowLight = nightMaterial(0xa9c7d0, 0x7faeba);
  const signLight = nightMaterial(0xf1e4bd, 0xdba94c);
  const beaconLight = nightMaterial(0xb94c3e, 0xe02e1e);

  const docks = [], stationPoles = [], stationPanels = [], rackPosts = [], bikeFrames = [], bikeWheels = [], bikeBaskets = [];
  const shelterPosts = [], shelterRoofs = [], shelterBacks = [], busPoles = [], busSigns = [];
  const marketPosts = [], marketRoofs = [], shopAwnings = [], shopWindows = [], shopSigns = [];
  const templePosts = [], templeRoofs = [], templeRidges = [], schoolPosts = [], schoolSigns = [], schoolBars = [], medCanopies = [], medCrosses = [], medDoors = [], safetyDoors = [], safetyBeacons = [], safetyDividers = [];

  const orderedPoints = (Array.isArray(points) ? points : []).filter((p) => p && ['bike', 'bus'].includes(p.kind) && Number.isFinite(p.x) && Number.isFinite(p.y))
    .slice().sort((a, b) => seedOf(a) - seedOf(b)).slice(0, MAX_STATIONS);
  for (let i = 0; i < orderedPoints.length; i++) {
    const p = orderedPoints[i], yaw = closestRoad(streetIndex, p.x, p.y)?.yaw || 0;
    const isBike = p.kind === 'bike', isBus = p.kind === 'bus';
    const radius = isBike ? .3 : .25;
    if (!free(p.x, p.y, radius)) { counts.skipped++; continue; }
    const z = ground(p.x, p.y);
    if (isBike) {
      // Align the row along the kerb, bikes perpendicular to it. All dimensions are in metres.
      const capacity = Math.max(3, Math.min(12, Number(p.capacity) || 10));
      const dir = yaw + Math.PI/2, ux=Math.cos(dir), uy=Math.sin(dir);
      const rows=[];
      for(let k=0;k<capacity;k++) {
        const offset=(k-(capacity-1)/2)*.78;
        const x=p.x-uy*offset, y=p.y+ux*offset;
        if (![-.94,0,.94].every(t=>free(x+ux*t,y+uy*t,.28))) continue;
        const g=ground(x,y);
        if (Math.abs(g-ground(x+ux*.86,y+uy*.86))>.13) continue;
        rows.push({x,y,g});
      }
      if (rows.length<2) { counts.skipped++; continue; }
      const first=rows[0];
      stationPoles.push({x:first.x+ux*.9,y:first.y+uy*.9,z:first.g+1.09,yaw,sx:.11,sy:2.18,sz:.11});
      stationPanels.push({x:first.x+ux*.9,y:first.y+uy*.9,z:first.g+2.2,yaw,sx:.67,sy:.56,sz:.13});
      for (const [k,{x,y,g}] of rows.entries()) {
        const at=(t,h)=>({x:x+ux*t,y:y+uy*t,z:g+h,yaw:dir});
        docks.push({...at(.8,.44),sx:.17,sy:.88,sz:.17});
        rackPosts.push({...at(.8,.86),sx:.28,sy:.18,sz:.22});
        if (counts.bikes>=MAX_BIKES || (k>0 && hash(seedOf(p)^Math.imul(k,0x9e3779b1))>.68)) continue;
        counts.bikes++;
        for(const t of [-.54,.54]) bikeWheels.push({...at(t,.335),sx:.30,sy:.30,sz:.3});
        const tube=(u,v,r,h,w,color=0xf5eedc)=>bikeFrames.push({...at((u+r)/2,(v+h)/2),roll:Math.atan2(h-v,r-u),sx:Math.hypot(u-r,v-h),sy:w,sz:w,color});
        tube(-.54,.34,-.1,.34,.084);
        tube(-.54,.34,-.23,.72,.08,0xeab122);
        tube(-.1,.34,-.25,.89,.071);
        tube(-.1,.34,.39,.77,.13,0xf2ba30);
        tube(.54,.34,.37,1.03,.066);
        tube(-.33,.9,-.14,.9,.09,0x302e2b);
        bikeFrames.push({...at(.37,1.04),sx:.064,sy:.057,sz:.49,color:0x333334});
        bikeFrames.push({...at(-.53,.54),sx:.56,sy:.22,sz:.09,color:0xf0b51b});
        for (const t of [-.54,.54]) {
          tube(t-.265,.335,t+.265,.335,.018,0x89857e);
          tube(t,.07,t,.60,.018,0x89857e);
        }
        bikeBaskets.push({...at(.61,.86),sx:.33,sy:.24,sz:.36});
      }
      views.push({label:'YouBike',x:p.x,y:p.y,z:z+1,angle:yaw+.46,dist:.019});
      counts.bikeStations++;
    } else if (isBus) {
      const road=closestRoad(streetIndex,p.x,p.y);
      const sign=road && (road.x-p.x)*(-Math.sin(yaw))+(road.y-p.y)*Math.cos(yaw)<0?-1:1;
      const nx = -Math.sin(yaw)*sign, ny = Math.cos(yaw)*sign;
      const sheltered = p.shelter === 'yes' && free(p.x,p.y,2.55);
      const along=sheltered?2.17:0;
      const sx=p.x+Math.cos(yaw)*along, sy=p.y+Math.sin(yaw)*along;
      const signZ=ground(sx,sy);
      busPoles.push({ x: sx, y: sy, z: signZ + 1.45, yaw, sx: 0.12, sy: 2.9, sz: 0.12 });
      busSigns.push({ x: sx, y: sy, z: signZ + 2.62, yaw, sx: .65, sy: .61, sz: .16 });
      busPoles.push({ x:sx, y:sy,z:signZ+1.67,yaw,sx:.52,sy:1.02,sz:.13 });
      for(const side of [-1,1]) {
        const panel=(offset,h,w,t)=>({x:sx+nx*side*offset,y:sy+ny*side*offset,z:signZ+h,yaw,sx:w,sy:t,sz:.028});
        shopSigns.push(panel(.08,1.68,.45,.85));
        for(let k=0;k<6;k++) busPoles.push(panel(.1,1.46+.095*k,.36,.021));
        busPoles.push(panel(.09,2.63,.41,.23));
        shopSigns.push(panel(.105,2.68,.34,.087));
      }
      if (sheltered) {
        for (const along of [-1.55, 1.55]) for (const side of [-0.76, 0.76]) shelterPosts.push({ x: p.x + Math.cos(yaw) * along + nx * side, y: p.y + Math.sin(yaw) * along + ny * side, z: z + 1.25, yaw, sx: 0.11, sy: 2.5, sz: 0.11 });
        shelterRoofs.push({x:p.x-nx*.52,y:p.y-ny*.52,z:z+.5,yaw,sx:2.76,sy:.14,sz:.46});
        for (const u of [-1,1]) shelterPosts.push({x:p.x+Math.cos(yaw)*u-nx*.52,y:p.y+Math.sin(yaw)*u-ny*.52,z:z+.25,yaw,sx:.13,sy:.5,sz:.13});
        shelterRoofs.push({ x: p.x + nx * 0.22, y: p.y + ny * 0.22, z: z + 2.58, yaw, sx: 3.65, sy: 0.16, sz: 1.85 });
        shelterBacks.push({ x: p.x - nx * 0.73, y: p.y - ny * 0.73, z: z + 1.48, yaw, sx: 3.25, sy: 1.78, sz: 0.05 });
      }
      views.push({label:sheltered?'候車亭':'公車站',x:p.x,y:p.y,z:z+1.3,az:Math.atan2(nx,ny)*180/Math.PI+18,dist:.019});
      counts.buses++;
    }
  }

  const nearRoad = (x, y) => closestRoad(streetIndex, x, y);
  const wet = (x, y) => water.some(({ rings }) => pointInPoly(x, y, rings));
  const access = stationEntrances({ points, picker, blds, below, lowPower, ground, inside, streetClear, nearRoad, wet });
  if (access.group.children.length) group.add(access.group);
  views.push(...access.views);
  Object.assign(counts, access.counts);
  const street = streetscape({ objects, roads, points, trees, picker, ground, inside, lowPower, streetClear, nearRoad, wet, reserved, taken: access.taken });
  if (street.group.children.length) group.add(street.group);
  views.push(...street.views);
  const roofs = rooftops({ roofSeeds, blds, tops, tanks: feats?.tanks, inside, reserved, lowPower });
  if (roofs.group.children.length) group.add(roofs.group);
  counts.roofs = roofs.counts;
  counts.street = street.counts;

  // Sports equipment uses the dimensions and orientation of a mapped court.
  const fixtures=[], hoops=[], occupied=[];
  const labels={basketball:'籃球場',soccer:'足球場',tennis:'網球場',running:'田徑跑道',fuel:'加油站'};
  for (const p of points) {
    if (!Object.hasOwn(labels,p.kind) || occupied.length>=36) continue;
    const {x,y,kind}=p, yaw=p.angle ?? closestRoad(streetIndex,x,y)?.yaw;
    if (!Number.isFinite(yaw) || occupied.some(q=>q.kind===kind && Math.hypot(q.x-x,q.y-y)<8)) continue;
    const co=Math.cos(yaw), si=Math.sin(yaw);
    const pos=(u,v)=>[x+co*u-si*v,y+si*u+co*v];
    const z=ground(x,y);
    const fuel=kind==='fuel', L=fuel?Math.min(17,(p.length||20)*.78):p.length, W=fuel?Math.min(10,(p.width||12)*.78):p.width;
    const fits={fuel:[9,20],basketball:[15,35],tennis:[20,42],soccer:[28,125],running:[50,205]}[kind];
    if (L<fits[0] || L>fits[1] || W<6 || !inside(x,y,Math.hypot(L,W)/2+1)) continue;
    if (![-.5,0,.5].every(a=>[-.5,0,.5].every(b=>{
      const [u,v]=pos(a*L,b*W);
      return picker.pick(u,v,0)<0 && Math.abs(ground(u,v)-z)<.8 && (!fuel || streetClear(u,v,.1));
    }))) continue;
    const box=(u,v,h,sx,sy,sz,color=0xe8e6da,angle=yaw)=>{
      const [px,py]=pos(u,v);
      fixtures.push({x:px,y:py,z:ground(px,py)+h,yaw:angle,sx,sy,sz,color});
    };
    if (['basketball','tennis','soccer'].includes(kind)) {
      for(const side of [-1,1]) {
        box(0,side*(W/2-.28),.055,L-.48,.03,.09);
        box(side*(L/2-.28),0,.055,.09,.03,W-.48);
        if(kind==='tennis') box(side*L*.26,0,.055,.09,.03,W*.76);
      }
      if(kind==='tennis') box(0,0,.055,L*.52,.03,.09);
      else box(0,0,.055,.09,.03,W-.48);
    }
    if (fuel) {
      box(0,0,4.46,L,.43,W);
      box(0,0,4.58,L+.05,.19,W+.05,0x387897);
      for (const k of [-1,1]) {
        box(k*L*.28,0,2.18,.44,4.36,.48);
        box(k*L*.28,0,.13,1.3,.26,W*.62,0xbdbeb7);
        for (const j of [-1,1]) {
          box(k*L*.28,j*W*.2,1.04,.74,1.62,.78,0x557883);
          box(k*L*.28,j*W*.2,1.49,.79,.38,.82);
          for (const face of [-1,1]) {
            box(k*L*.28+face*.4,j*W*.2,1.51,.04,.2,.52,0x213538);
            box(k*L*.28+face*.4,j*(W*.2+.33),.96,.056,1.08,.056,0x353a3c);
          }
        }
      }
    } else if (kind==='running') {
      if(W<24 || W>L*.84) continue;
      // Two inset railings trace the bend and straights of the oval.
      for(const side of [-1,1]) for (const inset of [.6,2.1]) {
        const r=W/2-inset, step=Math.PI/28;
        for(let i=0;i<28;i++) {
          const t=(i+.5)*step-Math.PI/2;
          box(side*((L-W)/2+r*Math.cos(t)),side*r*Math.sin(t),.11,r*step+.04,.09,.12,0xe6daca,yaw+t+Math.PI/2);
        }
        for(let j=0;j<16;j++) box((L-W)*((j+.5)/16-.5),side*r,.11,(L-W)/16+.02,.09,.12);
      }
    } else if(kind==='tennis') {
      box(0,0,.53,.05,1.01,W*.84,0x515f63);
      box(0,0,1.06,.08,.08,W*.85);
      for (const j of [-1,1]) box(0,j*W*.42,.56,.12,1.12,.12);
    } else for (const side of [-1,1]) {
      const u=side*(L/2-.55);
      if(kind==='basketball') {
        box(u,0,1.68,.13,3.36,.13,0x335761);
        box(u-side*.38,0,3.18,.86,.12,.16,0x335761);
        box(u-side*.77,0,3.46,.11,1.05,1.76);
        const [px,py]=pos(u-side*1.06,0);
        hoops.push({x:px,y:py,z:ground(px,py)+3.05,pitch:Math.PI/2});
      } else {
        const goal=Math.min(7.32,W*.26);
        for(const j of [-1,1]) box(u,j*goal*.5,1.22,.14,2.44,.14);
        box(u,0,2.44,.14,.14,goal);
      }
    }
    occupied.push(p);
    counts.poi++;
    views.push({x,y,z:z+1.6,label:labels[kind],angle:yaw,dist:L*.0022});
  }

  const claimed = new Set();
  const orderedPois = (Array.isArray(pois) ? pois : []).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && ['temple', 'edu', 'med', 'safety', 'life', 'comm'].includes(p.cat))
    .slice().sort((a, b) => (b.imp || 0) - (a.imp || 0) || seedOf(a) - seedOf(b));
  for (let i = 0; i < orderedPois.length; i++) {
    if (counts.poi >= MAX_POI_DETAILS) break;
    const p = orderedPois[i];
    const isConvenience = p.cat === 'life' && named(p, /7[ -]?eleven|familymart|ok\s*mart|hilife|萊爾富|全家|統一超|便利商店/i);
    const isSchool = p.cat === 'edu' && named(p, /學校|國小|國中|高中|大學|學院|school|university/i);
    const isHospital = p.cat === 'med' && named(p, /醫院|hospital/i);
    const isSafety = p.cat === 'safety' && named(p, /消防|fire|警察|police/i);
    const isTemple = p.cat === 'temple' && named(p, /廟|宮|寺|temple/i);
    const isMarket = p.cat === 'comm' && explicitMarket(p);
    // life 也包含旅館、洗衣店等；沒有名稱佐證時不做任何店面推斷。
    if (!(isConvenience || isSchool || isHospital || isSafety || isTemple || isMarket)) continue;
    const front = facadeFor(p, isMarket ? 9 : isSchool || isHospital || isSafety ? 6 : 4.4);
    if (!front) { counts.skipped++; continue; }
    const { x, y, z, yaw, length } = front;
    const circuit=shopAt(blds[front.bid],x,y);
    const span = Math.min(length - 0.8, isMarket ? 9 : isSchool || isHospital || isSafety ? 6.5 : 4.8);
    if (isMarket || isConvenience) {
      // 一段連續簷棚、玻璃拉門與燈箱，緊貼可信店面外牆而非在空地另造店舖。
      shopAwnings.push({ x, y, z: z + 2.35, yaw, sx: span, sy: 0.18, sz: 0.88 });
      shopWindows.push({ circuit, x, y, z: z + 1.01, yaw, sx: span * 0.96, sy: 1.97, sz: 0.06 });
      for(const u of [-.47,-.17,.17,.47]) marketPosts.push({x:x+Math.cos(yaw)*u*span,y:y+Math.sin(yaw)*u*span,z:z+1.1,yaw,sx:.085,sy:2.2,sz:.12});
      shopAwnings.push({x,y,z:z+.81,yaw,sx:span*.96,sy:.09,sz:.105});
      shopSigns.push({ circuit, x, y, z: z + 2.04, yaw, sx: span * 0.68, sy: 0.35, sz: 0.10 });
      // Mullions make the transparent shop front legible without treating the
      // complete host building as a storefront.
      for (let u = -0.375; u <= 0.375; u += 0.25) marketPosts.push({ x:x + Math.cos(yaw)*u*span, y:y + Math.sin(yaw)*u*span, z:z+1.03, yaw, sx:.055, sy:1.94, sz:.075 });
      if (isMarket) {
        for (const u of [-span * 0.43, span * 0.43]) marketPosts.push({ x: x + Math.cos(yaw) * u, y: y + Math.sin(yaw) * u, z: z + 1.16, yaw, sx: 0.12, sy: 2.32, sz: 0.12 });
        marketRoofs.push({ x, y, z: z + 2.48, yaw, sx: span * 0.94, sy: 0.16, sz: 1.08 });
      }
    } else if (isTemple) {
      for (const u of [-span * 0.32, span * 0.32]) templePosts.push({ x: x + Math.cos(yaw) * u, y: y + Math.sin(yaw) * u, z: z + 1.05, yaw, sx: 0.2, sy: 2.1, sz: 0.2 });
      templeRoofs.push({x,y,z:z+2.13,yaw,sx:span});
      templeRidges.push({x,y,z:z+2.07,yaw,sx:span*.91,sy:.18,sz:.26});
      for(let i=-8;i<=8;i++) {
        const u=i/17, lift=.29*(2*u)**5;
        const px=x+Math.cos(yaw)*u*span, py=y+Math.sin(yaw)*u*span;
        templeRidges.push({x:px,y:py,z:z+2.65+Math.abs(lift),yaw,roll:Math.atan(2.9*(2*u)**4*Math.sign(u)/span),sx:span/16,sy:.105,sz:.14});
        for(const side of [-1,1]) templeRidges.push({x:px+side*Math.sin(yaw)*.74,y:py-side*Math.cos(yaw)*.74,z:z+2.13+Math.abs(lift),yaw,sx:.065,sy:.08,sz:.09});
      }
    } else if (isSchool) {
      for (const u of [-span * 0.38, span * 0.38]) schoolPosts.push({ x: x + Math.cos(yaw) * u, y: y + Math.sin(yaw) * u, z: z + 1.25, yaw, sx: 0.26, sy: 2.5, sz: 0.26 });
      schoolSigns.push({ x, y, z: z + 2.2, yaw, sx: span * 0.62, sy: 0.48, sz: 0.11 });
      for (let u = -.26; u <= .26; u += .13) schoolBars.push({x:x+Math.cos(yaw)*u*span,y:y+Math.sin(yaw)*u*span,z:z+1.08,yaw,sx:.055,sy:2.05,sz:.08});
    } else if (isHospital) {
      medCanopies.push({ x, y, z: z + 2.45, yaw, sx: span * 0.82, sy: 0.16, sz: 1.15 });
      medCrosses.push({ x, y, z: z + 1.65, yaw, sx: 0.18, sy: 1.25, sz: 0.12 });
      medCrosses.push({ x, y, z: z + 1.65, yaw, sx: 0.72, sy: 0.18, sz: 0.12 });
      for (const u of [-.22,.22]) medDoors.push({x:x+Math.cos(yaw)*u*span,y:y+Math.sin(yaw)*u*span,z:z+1.05,yaw,sx:span*.34,sy:2.0,sz:.055});
    } else if (isSafety) {
      // 警消以立面車庫門與單一示警燈辨識，不假定車輛或車種。
      safetyDoors.push({ x, y, z: z + 1.1, yaw, sx: span * 0.8, sy: 2.15, sz: 0.08 });
      safetyBeacons.push({ x, y, z: z + 2.32, yaw, sx: 0.22, sy: 0.22, sz: 0.22 });
      for (const u of [-.2, 0, .2]) safetyDividers.push({x:x+Math.cos(yaw)*u*span,y:y+Math.sin(yaw)*u*span,z:z+1.08,yaw,sx:.055,sy:2.05,sz:.11});
    }
    views.push({label:p.name,x,y,z:z+1.65,az:Math.atan2(front.nx,front.ny)*180/Math.PI,dist:.021});
    claimed.add(front.bid);
    counts.poi++;
  }

  addBatches(group, [
    ['sports-and-fuel',new THREE.BoxGeometry(),white,fixtures],
    ['basketball-rims',new THREE.TorusGeometry(.235,.035,5,14),red,hoops],
    ['youbike-docks', new THREE.BoxGeometry(1, 1, 1), metal, docks],
    ['youbike-locks', new THREE.BoxGeometry(), yellow, rackPosts],
    ['youbike-poles', new THREE.CylinderGeometry(0.5, 0.5, 1, 8), blue, stationPoles],
    ['youbike-panels', new THREE.BoxGeometry(1, 1, 1), blue, stationPanels],
    ['youbike-frames', new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.58, metalness: 0.18 }), bikeFrames],
    ['youbike-wheels', new THREE.TorusGeometry(1, 0.12, 5, 10), dark, bikeWheels],
    ['youbike-baskets', new THREE.BoxGeometry(1, 1, 1), metal, bikeBaskets],
    ['bus-poles', new THREE.CylinderGeometry(0.5, 0.5, 1, 8), metal, busPoles],
    ['bus-signs', new THREE.BoxGeometry(1, 1, 1), yellow, busSigns],
    ['bus-shelter-posts', new THREE.CylinderGeometry(0.5, 0.5, 1, 8), metal, shelterPosts],
    ['bus-shelter-roofs', new THREE.BoxGeometry(1, 1, 1), dark, shelterRoofs],
    ['bus-shelter-backs', new THREE.BoxGeometry(1, 1, 1), glass, shelterBacks],
    ['market-posts', new THREE.CylinderGeometry(0.5, 0.5, 1, 8), metal, marketPosts],
    ['market-roofs', new THREE.BoxGeometry(1, 1, 1), yellow, marketRoofs],
    ['shop-awnings', new THREE.BoxGeometry(1, 1, 1), green, shopAwnings],
    ['shop-windows', new THREE.BoxGeometry(1, 1, 1), windowLight, shopWindows],
    ['shop-signs', new THREE.BoxGeometry(1, 1, 1), signLight, shopSigns],
    ['temple-gate-posts', new THREE.CylinderGeometry(0.5, 0.5, 1, 8), red, templePosts],
    ['temple-gate-roofs', gateCanopy(), red, templeRoofs],
    ['temple-roof-ridges', new THREE.BoxGeometry(1, 1, 1), yellow, templeRidges],
    ['school-gate-posts', new THREE.BoxGeometry(1, 1, 1), yellow, schoolPosts],
    ['school-signs', new THREE.BoxGeometry(1, 1, 1), yellow, schoolSigns],
    ['school-gate-bars', new THREE.BoxGeometry(1, 1, 1), metal, schoolBars],
    ['medical-canopies', new THREE.BoxGeometry(1, 1, 1), white, medCanopies],
    ['medical-crosses', new THREE.BoxGeometry(1, 1, 1), red, medCrosses],
    ['medical-doors', new THREE.BoxGeometry(1, 1, 1), windowLight, medDoors],
    ['safety-garage-doors', new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x3c8b9a, roughness: 0.62 }), safetyDoors],
    ['safety-beacons', new THREE.SphereGeometry(1, 8, 6), beaconLight, safetyBeacons],
    ['safety-garage-dividers', new THREE.BoxGeometry(1, 1, 1), white, safetyDividers],
  ]);
  const district = urbanDetails({ blds, tops, feats, lowPower, inside, picker, claimed, streetClear, ground,
    nearRoad: (x,y) => closestRoad(streetIndex,x,y)?.distance < 26 });
  if (district.rows.length) {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .82 });
    group.add(batch('urban-fittings', new THREE.BoxGeometry(), material, district.rows));
  }
  counts.district = district.stats;
  if(signClock){
    for(const [name,rows] of [['shop-windows',shopWindows],['shop-signs',shopSigns]]){
      const mesh=group.children.find(m=>m.name===name);
      if(!mesh || !rows.length) continue;
      attachCircuits(mesh.geometry,Uint16Array.from(rows,r=>r.circuit||0));
      // Medical doors use the same material as glass shops, without a timer.
      if(name==='shop-windows'){
        mesh.material=windowLight.clone();
        nightMaterials.push({material:mesh.material,emissive:0x7faeba});
      }
      mesh.material.onBeforeCompile=shader=>switchSigns(shader,signClock);
    }
  }
  const signs = projectingSigns({ signClock, blds, tops, picker, inside, reserved, claimed, lowPower, streetClear, nearRoad });
  if (signs.group.children.length) group.add(signs.group);
  counts.signs = signs.counts.signs;
  group.userData.counts = counts;
  group.userData.sourceBuildings = Array.isArray(blds) ? blds.length : 0;
  group.userData.updateNight = (night,signGain=1) => {
    access.updateNight(night);
    signs.updateNight(night*(signClock ? 1 : signGain));
    const intensity = Number(night)*1.25;
    for (const { material, emissive } of nightMaterials) {
      material.emissive.setHex(night ? emissive : 0x000000);
      material.emissiveIntensity = intensity * (material===signLight && !signClock ? signGain : 1);
    }
  };
  return { group, counts, views, clearings: access.clearings, planted: street.planted, update: (distance) => { street.update(distance); roofs.update(distance); signs.update(distance); } };
}
