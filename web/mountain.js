// 公開 Pulse 林業／底圖資產的按需微縮景物。資料失敗時不以合成資料補足。
import * as THREE from 'three';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { sampleE, S } from './geometry.js';
import { ptInRing } from './shape-utils.js';
import { tmerc } from './gen/geom.js';

const BASE = 'https://data.itsmigu.com/site/';
const ASSETS = { huts: 'forestry/mountain_huts.geojson', signs: 'forestry/mountain_trail_signs.geojson', trig: 'geo/triangulation_points_moi.geojson', roads: 'forestry/forest_roads.pmtiles' };
const LIMITS = { full: { huts: 30, signs: 110, trig: 90, roads: 75 }, low: { huts: 14, signs: 42, trig: 36, roads: 28 } };
const url = key => new URL(ASSETS[key], BASE).href;
const toRad = Math.PI / 180;
const lonToX = (lon, z) => (lon + 180) / 360 * 2 ** z;
const latToY = (lat, z) => (1 - Math.asinh(Math.tan(lat * toRad)) / Math.PI) / 2 * 2 ** z;
const inside = (x, y, half, ring) => Math.abs(x) < half && Math.abs(y) < half && (!ring || ptInRing(x, y, ring));
const ground = (surf, half, x, y) => Math.max(surf.seaLevel ?? -Infinity, sampleE(surf.E, half, surf.N, x, y));
const centreDistance = ([x, y]) => x * x + y * y;

function localPoints(fc, project, half, ring, onlyOfficial = false) {
  const points = [];
  for (const f of fc?.features || []) {
    if (f?.geometry?.type !== 'Point' || !Array.isArray(f.geometry.coordinates)) continue;
    const p = f.properties || {};
    // 山屋只使用公開檔中明確標記為玉山官方來源的 30 筆，不把 OSM 補成官方覆蓋。
    if (onlyOfficial && p.in_yushan_official !== true) continue;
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

// 只讀取畫面所需 z13 圖磚；同一條跨磚要素以 id 合併，避免重複鋪路。
async function readRoads(center, half, project, ring, max) {
  const dy = half * 1.08 / 110574, dx = half * 1.08 / (111320 * Math.cos(center.lat * toRad));
  const [w, s, e, n] = [center.lon - dx, center.lat - dy, center.lon + dx, center.lat + dy];
  const z = 13, size = 2 ** z, pm = new PMTiles(url('roads')), seen = new Set(), out = [];
  const x0 = Math.max(0, Math.floor(lonToX(w, z))), x1 = Math.min(size - 1, Math.floor(lonToX(e, z)));
  const y0 = Math.max(0, Math.floor(latToY(n, z))), y1 = Math.min(size - 1, Math.floor(latToY(s, z)));
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const tile = await pm.getZxy(z, x, y);
    if (!tile?.data) continue;
    const layer = new VectorTile(new Pbf(new Uint8Array(tile.data))).layers.forest_roads;
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i), id = String(feature.id ?? `${x}/${y}/${i}`);
      if (seen.has(id)) continue;
      seen.add(id);
      const geo = feature.toGeoJSON(x, y, z);
      const lines = geo.geometry?.type === 'LineString' ? [geo.geometry.coordinates] : geo.geometry?.coordinates;
      if (!Array.isArray(lines)) continue;
      for (const line of lines) {
        const pts = line.map(c => project.fwd(c[0], c[1])).filter(([px, py]) => inside(px, py, half, ring));
        if (pts.length > 1) out.push({ pts, d: centreDistance(pts[(pts.length / 2) | 0]) });
      }
    }
  }
  return out.sort((a, b) => a.d - b.d).slice(0, max);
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
  const verts = [], indices = [], sampled = [], width = 3.2;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], length = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.ceil(length / 8));
    for (let j = i === 1 ? 0 : 1; j <= steps; j++) sampled.push([ax + (bx - ax) * j / steps, ay + (by - ay) * j / steps]);
  }
  if (sampled.length < 2) return;
  for (let i = 0; i < sampled.length; i++) {
    const a = sampled[Math.max(0, i - 1)], b = sampled[Math.min(sampled.length - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len * width, ny = (b[0] - a[0]) / len * width;
    for (const side of [-1, 1]) { const x = sampled[i][0] + nx * side, y = sampled[i][1] + ny * side; verts.push(x * S, (ground(surf, half, x, y) + .12) * S, -y * S); }
    if (i) indices.push(2*i-2, 2*i-1, 2*i, 2*i-1, 2*i+1, 2*i);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); geometry.setIndex(indices); geometry.computeVertexNormals();
  group.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x75593a, roughness: 1 })));
}

/** 按需讀公開 CDN，回傳樹冠清除區域，供主程式自行套用。 */
export async function mountainLayer({ center, half, clipRing, surf, lowPower }) {
  const group = new THREE.Group(); group.name = '山林景物';
  const clearings = [], counts = { huts: 0, signs: 0, trig: 0, roads: 0 }, failed = [];
  if (!center || !Number.isFinite(center.lon) || !Number.isFinite(center.lat) || !Number.isFinite(half) || !surf) return { group, clearings, status: '山林景物未載入：缺少中心、範圍或地表資料。' };
  const project = tmerc(center.lon, center.lat), caps = lowPower ? LIMITS.low : LIMITS.full;
  const addPoints = async (key, add, label, official = false) => {
    try {
      for (const q of localPoints(await readGeojson(key), project, half, clipRing, official).slice(0, caps[key])) {
        add(group, q.x, q.y, ground(surf, half, q.x, q.y), q.p.name ?? q.p.名稱 ?? q.p.grade);
        clearings.push({ pts: [[q.x, q.y]], width: key === 'huts' ? 10 : 3 }); counts[key]++;
      }
    } catch (err) { failed.push(`${label}（${err?.message || '讀取失敗'}）`); }
  };
  await Promise.all([
    addPoints('huts', addHut, '山屋', true), addPoints('signs', addSign, '路標'), addPoints('trig', addTrig, '三角點'),
    readRoads(center, half, project, clipRing, caps.roads).then(roads => { for (const road of roads) { addRoad(group, road.pts, surf, half); clearings.push({ pts: road.pts, width: 4 }); counts.roads++; } }).catch(err => failed.push(`林道（${err?.message || '讀取失敗'}）`)),
  ]);
  const shown = `山屋 ${counts.huts} · 路標 ${counts.signs} · 三角點 ${counts.trig} · 林道 ${counts.roads}`;
  return { group, clearings, status: failed.length ? `${shown}；未載入：${failed.join('、')}。` : shown };
}
