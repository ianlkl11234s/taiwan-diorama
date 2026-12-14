// 公開 Pulse 林業／底圖資產的按需微縮景物。資料失敗時不以合成資料補足。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import pc from 'polygon-clipping';
import { surfaceHeight, S } from './geometry.js';
import { ptInRing, clipLineToRing } from './shape-utils.js';
import { tmerc, clipLine, minRect } from './gen/geom.js';

const BASE = 'https://data.itsmigu.com/site/';
const ASSETS = { huts: 'forestry/mountain_huts.geojson', signs: 'forestry/mountain_trail_signs.geojson', trig: 'geo/triangulation_points_moi.geojson', roads: 'forestry/forest_roads.pmtiles' };
const LIMITS = { full: { huts: 30, signs: 110, trig: 90, roads: 75 }, low: { huts: 14, signs: 42, trig: 36, roads: 28 } };
const url = key => new URL(ASSETS[key], BASE).href;
const toRad = Math.PI / 180;
const lonToX = (lon, z) => (lon + 180) / 360 * 2 ** z;
const latToY = (lat, z) => (1 - Math.asinh(Math.tan(lat * toRad)) / Math.PI) / 2 * 2 ** z;
const inside = (x, y, half, ring) => Math.abs(x) < half && Math.abs(y) < half && (!ring || ptInRing(x, y, ring));
const ground = (surf, half, x, y) => Math.max(surf.seaLevel ?? -Infinity, surfaceHeight(surf, x, y));
const centreDistance = ([x, y]) => x * x + y * y;

function localPoints(fc, project, half, ring, onlyOfficial = false) {
  const points = [];
  for (const f of fc?.features || []) {
    if (f?.geometry?.type !== 'Point' || !Array.isArray(f.geometry.coordinates)) continue;
    const p = f.properties || {};
    // 山屋只使用公開檔中明確標記為玉山官方來源的 30 筆，不把 OSM 補成官方覆蓋。
    if (onlyOfficial && !(p.in_yushan_official === true && p.coord_source === 'yushan_np_shp' && p.source_tier === 1)) continue;
    const [x, y] = project.fwd(...f.geometry.coordinates);
    if (inside(x, y, half, ring)) points.push({ x, y, p });
  }
  return points.sort((a, b) => centreDistance([a.x, a.y]) - centreDistance([b.x, b.y]));
}
async function readGeojson(key) {
  const res = await fetch(url(key));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error('非 FeatureCollection');
  return data;
}

// 保留跨磚的每段路，分段裁切以免把選框外的彎道接成直線。
async function readRoads(center, half, project, ring, max) {
  const dy = half * 1.08 / 110574, dx = half * 1.08 / (111320 * Math.cos(center.lat * toRad));
  const [w, s, e, n] = [center.lon - dx, center.lat - dy, center.lon + dx, center.lat + dy];
  const z = 13, size = 2 ** z, pm = new PMTiles(url('roads')), out = [];
  const x0 = Math.max(0, Math.floor(lonToX(w, z))), x1 = Math.min(size - 1, Math.floor(lonToX(e, z)));
  const y0 = Math.max(0, Math.floor(latToY(n, z))), y1 = Math.min(size - 1, Math.floor(latToY(s, z)));
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const tile = await pm.getZxy(z, x, y);
    if (!tile?.data) continue;
    const layer = new VectorTile(new Pbf(new Uint8Array(tile.data))).layers.forest_roads;
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      const geo = feature.toGeoJSON(x, y, z);
      const lines = geo.geometry?.type === 'LineString' ? [geo.geometry.coordinates] : geo.geometry?.coordinates;
      if (!Array.isArray(lines)) continue;
      for (const line of lines) {
        const xy = line.map(c => project.fwd(c[0], c[1]));
        for (const pts of ring ? clipLineToRing(xy,ring) : clipLine(xy,half-1.6))
          if (pts.length > 1) out.push({ pts, d: centreDistance(pts[(pts.length / 2) | 0]) });
      }
    }
  }
  return out.sort((a, b) => a.d - b.d).slice(0, max);
}

// 山屋點已在建物內時，沿原有屋頂外框分成兩個坡面，避免重複蓋房。
function hutRoof(group, rings, level) {
  const {cx,cy,L,W,ang} = minRect(rings);
  if (W<2 || L>100) return;
  const c=Math.cos(ang), s=Math.sin(ang);
  const xy=(u,v)=>[cx+c*u-s*v,cy+s*u+c*v];
  const rise=Math.min(3,W*0.24);
  for (const side of [-1,1]) {
    const bounds=[xy(-L,0),xy(L,0),xy(L,W*side),xy(-L,W*side)];
    const parts=pc.intersection(rings,[bounds]);
    for (const part of parts) {
      const contours=part.map(r=>r.slice(0,-1).map(([x,y])=>new THREE.Vector2(x,y)));
      const faces=THREE.ShapeUtils.triangulateShape(contours[0],contours.slice(1));
      const vertices=contours.flat().flatMap(({x,y})=>{
        const v=-(x-cx)*s+(y-cy)*c;
        return [x*S,(level+0.18+rise*Math.max(0,1-Math.abs(2*v/W)))*S,-y*S];
      });
      // 封住坡面和原平頂之間的山牆，保持屋脊處的折線。
      const indices=faces.flat();
      let offset=0;
      for (const contour of contours) {
        for (let i=0;i<contour.length;i++) {
          const a=(offset+i)*3, b=(offset+(i+1)%contour.length)*3;
          const n=vertices.length/3;
          vertices.push(...vertices.slice(a,a+3),...vertices.slice(b,b+3),
            vertices[b],level*S,vertices[b+2],vertices[a],level*S,vertices[a+2]);
          indices.push(n,n+1,n+2,n,n+2,n+3);
        }
        offset+=contour.length;
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      g.setIndex(indices);
      g.computeVertexNormals();
      group.add(new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:0x486655})));
    }
  }
}
function addHut(group, x, y, z, name) {
  const root = new THREE.Group(); root.position.set(x * S, z * S, -y * S);
  const wall = new THREE.MeshStandardMaterial({ color: 0x9c7352, roughness: 0.82 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x405246, roughness: 0.72 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xd9c29c, roughness: 0.7 });
  const w = 9 * S, h = 5.4 * S, d = 6.5 * S;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall); body.position.y = h / 2; root.add(body);
  const top = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.76, h * 0.72, 4), roof); top.rotation.y = Math.PI / 4; top.position.y = h + h * 0.28; root.add(top);
  const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.19, h * 0.52, d * 0.012), trim); door.position.set(0, h * 0.28, d * 0.507); root.add(door);
  root.userData.name = name || '山屋'; group.add(root);
}
function addCamp(group,x,y,z) {
  const tent = new THREE.Mesh(new THREE.ConeGeometry(2.7*S,2.1*S,4), new THREE.MeshStandardMaterial({color:0xd98b36}));
  tent.position.set(x*S,(z+0.95)*S,-y*S);
  tent.rotation.y = Math.PI/4;
  group.add(tent);
}
function addSign(group, x, y, z) {
  const root = new THREE.Group(); root.position.set(x * S, z * S, -y * S);
  const wood = new THREE.MeshStandardMaterial({ color: 0x6e4931, roughness: 0.9 }), face = new THREE.MeshStandardMaterial({ color: 0xf0d17b, roughness: 0.65 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(.16 * S, .2 * S, 3.1 * S, 6), wood); post.position.y = 1.55 * S; root.add(post);
  for (const side of [-1, 1]) { const arrow = new THREE.Mesh(new THREE.BoxGeometry(1.7 * S, .54 * S, .13 * S), face); arrow.position.set(side * .48 * S, 2.62 * S, 0); arrow.rotation.y = side > 0 ? 0 : Math.PI; root.add(arrow); }
  group.add(root);
}
function addTrig(group, x, y, z, grade) {
  const root = new THREE.Group(); root.position.set(x * S, z * S, -y * S);
  const stone = new THREE.MeshStandardMaterial({ color: 0xd6d0bb, roughness: 0.95 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.05 * S, 1.18 * S, .3 * S, 6), stone); plinth.position.y = .15 * S;
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(.46 * S, .62 * S, 1.45 * S, 4), stone); pillar.position.y = 1.0 * S;
  root.userData.grade = grade; root.add(plinth, pillar); group.add(root);
}
function addRoad(group, pts, surf, half) {
  const verts = [], indices = [], sampled = [], width = 1.6;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], length = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.ceil(length / 4));
    for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
      const p = [ax + (bx - ax) * j / steps, ay + (by - ay) * j / steps];
      const last = sampled.at(-1);
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.02) sampled.push(p);
    }
  }
  if (sampled.length < 2) return;
  for (let i = 0; i < sampled.length; i++) {
    const p = sampled[i], prev = sampled[Math.max(0, i - 1)], next = sampled[Math.min(sampled.length - 1, i + 1)];
    const inX = p[0] - prev[0], inY = p[1] - prev[1], inLen = Math.hypot(inX, inY) || 1;
    const outX = next[0] - p[0], outY = next[1] - p[1], outLen = Math.hypot(outX, outY) || 1;
    const nx = -inY / inLen, ny = inX / inLen, outNx = -outY / outLen, outNy = outX / outLen;
    let mx, my, scale = width;
    if (i === 0) [mx, my] = [outNx, outNy];
    else if (i === sampled.length - 1) [mx, my] = [nx, ny];
    else {
      const mx0 = nx + outNx, my0 = ny + outNy, mLen = Math.hypot(mx0, my0);
      // 完全折返時保留入彎方向，不能讓兩側頂點塌到中心線。
      [mx, my] = mLen > 1e-4 ? [mx0 / mLen, my0 / mLen] : [nx, ny];
      // 斜接維持林道路幅；髮夾彎限制外側長刺，避免突兀的三角延伸。
      scale = Math.min(width * 1.5, width / Math.max(0.45, Math.abs(mx * nx + my * ny)));
    }
    for (const side of [-1, 1]) { const x = p[0] + mx * scale * side, y = p[1] + my * scale * side; verts.push(x * S, (ground(surf, half, x, y) + .12) * S, -y * S); }
    if (i) indices.push(2*i-2, 2*i, 2*i-1, 2*i-1, 2*i, 2*i+1);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); geometry.setIndex(indices); geometry.computeVertexNormals();
  group.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x75593a, roughness: 1 })));
}

// 合併同色的小景物，繪製次數只隨材質種類增加。
function batchScenery(group) {
  group.updateMatrixWorld(true);
  const batches = new Map();
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    const color = mesh.material.color.getHex();
    if (!batches.has(color)) batches.set(color, []);
    const g = mesh.geometry;
    g.applyMatrix4(mesh.matrixWorld);
    g.deleteAttribute('uv');
    batches.get(color).push(g);
  });
  group.clear();
  for (const [color, geometries] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), new THREE.MeshStandardMaterial({color,roughness:0.86,side:THREE.DoubleSide}));
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}

/** 按需讀公開 CDN，回傳樹冠清除區域，供主程式自行套用。 */
export async function mountainLayer({ center, half, clipRing, surf, lowPower, blds, tops, picker }) {
  const group = new THREE.Group(); group.name = '山林景物';
  const clearings = [], counts = { huts: 0, camps: 0, signs: 0, trig: 0, roads: 0 }, failed = [];
  if (!center || !Number.isFinite(center.lon) || !Number.isFinite(center.lat) || !Number.isFinite(half) || !surf) return { group, clearings, status: '山林景物未載入：缺少中心、範圍或地表資料。' };
  const project = tmerc(center.lon, center.lat), caps = lowPower ? LIMITS.low : LIMITS.full;
  const addPoints = async (key, add, label, official = false) => {
    try {
      for (const q of localPoints(await readGeojson(key), project, half, clipRing, official).slice(0, caps[key])) {
        const camp = official && q.p.facility_type === 'campsite';
        if (official && !camp && !['hut','lodge'].includes(q.p.facility_type)) continue;
        const level = ground(surf,half,q.x,q.y);
        if (surf.seaLevel !== null && level <= surf.seaLevel) continue;
        const bid = official && !camp && picker ? picker.pick(q.x,q.y,0) : -1;
        if (bid>=0) hutRoof(group,blds[bid].rings,tops[bid]);
        else (camp ? addCamp : add)(group, q.x, q.y, level, q.p.name ?? q.p.名稱 ?? q.p.grade);
        clearings.push({ pts: [[q.x, q.y]], width: key === 'huts' ? 14 : 3 }); counts[camp ? 'camps' : key]++;
      }
    } catch (err) { failed.push(`${label}（${err?.message || '讀取失敗'}）`); }
  };
  await Promise.all([
    addPoints('huts', addHut, '山屋', true), addPoints('signs', addSign, '路標'), addPoints('trig', addTrig, '三角點'),
    readRoads(center, half, project, clipRing, caps.roads).then(roads => { for (const road of roads) { addRoad(group, road.pts, surf, half); clearings.push({ pts: road.pts, width: 4 }); counts.roads++; } }).catch(err => failed.push(`林道（${err?.message || '讀取失敗'}）`)),
  ]);
  batchScenery(group);
  const shown = `山屋 ${counts.huts} · 營地 ${counts.camps} · 路標 ${counts.signs} · 三角點 ${counts.trig} · 林道 ${counts.roads}`;
  return { group, clearings, status: failed.length ? `${shown}；未載入：${failed.join('、')}。` : shown };
}
