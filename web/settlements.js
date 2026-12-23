// 山城聚落。建物圖磚在山區常缺漏或只有推估位置，這裡改用逐屋頂判讀的位置、長寬與方向。
// 觀測：屋頂位置、長寬、方向、色系，墓座與水舌範圍。推論：樓層、屋頂形式。示意：石階、燈籠、墓座的細部造型。
// 只取代聚落範圍內沒有測繪依據的房屋；OSM 輪廓、廟宇與地標都保留，範圍外的房子不動。
import * as THREE from 'three';
import { inRing } from './gen/geom.js';
import catalog from './settlements/index.json' with { type: 'json' };

const S = 0.001;
const seed = (x, y, k) => { const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
// 每座山城一行；只有場景碰到它的範圍時才下載。
const files = {
  ruifang: () => import('./settlements/ruifang.json', { with: { type: 'json' } }),
  fenqihu: () => import('./settlements/fenqihu.json', { with: { type: 'json' } }),
  wutai: () => import('./settlements/wutai.json', { with: { type: 'json' } }),
  pingxi: () => import('./settlements/pingxi.json', { with: { type: 'json' } }),
};
export const known = Object.keys(files);
const read = async (id) => (await files[id]()).default;

// 屋頂色系（線性色）。只分七類，再依位置微調，避免整排同色。
const TINT = {
  dark: [[0.085, 0.088, 0.095], [0.19, 0.185, 0.18]], grey: [[0.25, 0.26, 0.26], [0.40, 0.39, 0.365]], pale: [[0.50, 0.485, 0.45], [0.66, 0.64, 0.59]],
  rust: [[0.25, 0.145, 0.10], [0.38, 0.25, 0.18]], red: [[0.42, 0.10, 0.055], [0.52, 0.18, 0.08]], blue: [[0.09, 0.22, 0.36], [0.17, 0.32, 0.44]], green: [[0.085, 0.24, 0.17], [0.17, 0.35, 0.26]],
};
export function tint(tone, x, y) { const [a, b] = TINT[tone], k = seed(x, y, 71); return a.map((v, i) => v + (b[i] - v) * k); }

export const nearby = (project, half) => catalog.filter(({ box: [w, s, e, n] }) => {
  const P = [[w, s], [e, s], [e, n], [w, n]].map(([lo, la]) => project(lo, la)), X = P.map((p) => p[0]), Y = P.map((p) => p[1]);
  return Math.min(...X) < half && Math.max(...X) > -half && Math.min(...Y) < half && Math.max(...Y) > -half;
});

export async function loadSettlements({ project, half }) {
  const list = [];
  for (const row of nearby(project, half)) {
    const doc = await read(row.id), [lon, lat] = doc.center, [kx, ky] = doc.metres, at = (x, y) => project(lon + x / kx, lat + y / ky);
    list.push({ ...row, doc, at });
  }
  return list;
}

// 回傳新的房屋清單。dry(x,y) 為假的位置（水面）與選區外不放房子。
export function settleHouses(sites, blds, { half, inside = () => true, dry = () => true, reserved = () => false }) {
  const drop = new Set(), added = [];
  for (const { doc, at } of sites) {
    const zones = doc.area.map(([w, s, e, n]) => [[w, s], [e, s], [e, n], [w, n]].map(([x, y]) => at(x, y)));
    const kept = [], cells = new Map(), cellOf = (x, y) => `${Math.round(x / 8)},${Math.round(y / 8)}`;
    for (const [x, y, t] of doc.roofs || []) { const p = at(x, y), k = cellOf(...p); (cells.get(k) || cells.set(k, []).get(k)).push([...p, doc.tones[t]]); }
    const roofAt = (x, y) => { let best = 6, hit = null; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [u, v, t] of cells.get(cellOf(x + i * 8, y + j * 8)) || []) { const d = Math.hypot(u - x, v - y); if (d < best) { best = d; hit = t; } } return hit; };
    for (const b of blds) {
      const ring = b.rings?.[0]; if (!ring || b.on !== undefined) continue;
      let x = 0, y = 0; for (const p of ring) { x += p[0] / ring.length; y += p[1] / ring.length; }
      if (!zones.some((z) => inRing(x, y, z))) continue;
      if (b.lm || b.t || /osm/.test(b.src || '')) {
        kept.push(ring);
        // 輪廓沿用圖資，屋頂顏色讀自影像。廟宇與地標保留自己的造型與顏色。
        const c = !b.lm && !b.t && b.src && roofAt(x, y);
        if (c) { b.tone = c; b.tint = tint(c, x, y); }
      }
      else if (!doc.houses.length) kept.push(ring);   // 圖資輪廓已完整：只套屋頂顏色，不換房子
      else if (/^ov_/.test(b.src || '') && !doc.houses.some((o) => { const [u, v] = at(o[0], o[1]); return Math.hypot(u - x, v - y) < 14; })) kept.push(ring);   // 附近沒有判讀結果的影像輪廓照留
      else drop.add(b);
    }
    const box = kept.map((r) => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))]);
    const taken = (x, y) => kept.some((r, i) => x >= box[i][0] && x <= box[i][2] && y >= box[i][1] && y <= box[i][3] && inRing(x, y, r));
    for (const [hx, hy, w, d, deg, floors, tone, fit] of doc.houses) {
      const [x, y] = at(hx, hy);
      if (Math.abs(x) > half - 6 || Math.abs(y) > half - 6 || !inside(x, y) || !dry(x, y) || reserved(x, y)) continue;
      const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), L = Math.max(2.6, w - 0.35), W = Math.max(2.4, d - 0.35);   // 留出防火巷寬的縫
      const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + (u * L * c - v * W * s) / 2, y + (u * L * s + v * W * c) / 2]);
      if (taken(x, y) || ring.filter(([u, v]) => taken(u, v)).length > 1) continue;
      const name = doc.tones[tone];
      added.push({ h: +(3.05 * floors + 0.25 + 0.5 * seed(x, y, 72)).toFixed(2), f: floors, src: fit ? 'sat' : 'sat_fill', rings: [ring], tone: name, tint: tint(name, x, y) });
    }
  }
  return { drop, added };
}

// 樹不長在屋頂上：把落在新房屋裡或緊貼牆邊的樹拿掉。
export function clearHouseTrees(trees, houses, margin = 1.2) {
  if (!houses.length) return trees;
  const cell = 24, grid = new Map(), key = (i, j) => i * 100003 + j;
  for (const b of houses) { const r = b.rings[0], X = r.map((p) => p[0]), Y = r.map((p) => p[1]); for (let i = Math.floor((Math.min(...X) - margin) / cell); i <= Math.floor((Math.max(...X) + margin) / cell); i++) for (let j = Math.floor((Math.min(...Y) - margin) / cell); j <= Math.floor((Math.max(...Y) + margin) / cell); j++) { const k = key(i, j); (grid.get(k) || grid.set(k, []).get(k)).push(r); } }
  const near = (x, y) => (grid.get(key(Math.floor(x / cell), Math.floor(y / cell))) || []).some((r) => {
    const [a, b, , d] = r, L = Math.hypot(b[0] - a[0], b[1] - a[1]), W = Math.hypot(d[0] - a[0], d[1] - a[1]), u = ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / L, v = ((x - a[0]) * (d[0] - a[0]) + (y - a[1]) * (d[1] - a[1])) / W;
    return u > -margin && u < L + margin && v > -margin && v < W + margin;
  });
  let n = 0; for (let i = 0; i < trees.length; i += 3) if (!near(trees[i], trees[i + 1])) { trees.copyWithin(n, i, i + 3); n += 3; }
  return trees.slice(0, n);
}

// 把清單套進建物陣列，保持屋頂加蓋與水塔的索引正確。
export function applyHouses(blds, feats, { drop, added }) {
  if (!drop.size && !added.length) return { removed: 0, added: 0 };
  const ids = new Map(), kept = [];
  blds.forEach((b, i) => { if (drop.has(b) || b.on !== undefined && !ids.has(b.on)) return; ids.set(i, kept.length); kept.push(b); });
  for (const b of kept) if (b.on !== undefined) b.on = ids.get(b.on);
  const removed = blds.length - kept.length;
  blds.length = 0; for (const b of kept) blds.push(b); for (const b of added) blds.push(b);
  feats.tanks = (feats.tanks || []).filter((t) => ids.has(t[4])); for (const t of feats.tanks) t[4] = ids.get(t[4]);
  return { removed, added: added.length };
}

// ---------- 地景零件：石階、墓座、燈籠、水舌、礦水溪 ----------
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
function merge(parts) {
  const P = [], N = [], C = [], I = [];
  for (const [g, color] of parts) { const o = P.length / 3, p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(...color); } if (g.index) for (const i of g.index.array) I.push(i + o); else for (let i = 0; i < p.count; i++) I.push(i + o); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g;
}
// 沿折線等距取點，附方向。
function* walk(pts, step, start = step / 2) {
  let left = start;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], L = Math.hypot(x1 - x0, y1 - y0); let t = left;
    for (; t <= L; t += step) yield [x0 + (x1 - x0) * t / L, y0 + (y1 - y0) * t / L, Math.atan2(y1 - y0, x1 - x0)];
    left = t - L;
  }
}

// 石階：每一階是一塊踏板，頂面取該段兩端較高的地面。任何有「階梯」圖資的坡地都適用。
export function stairRows(roads, { ground, inside, most = 9000, clear = () => 20 }) {
  // 階梯總長很長時把每階放大，保持連續，不抽掉中間的階。
  const rows = [], flights = roads.filter((r) => r.c === 'steps' && !r.b), run = flights.reduce((n, r) => n + r.pts.reduce((m, p, i) => i ? m + Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) : 0, 0), 0), step = Math.max(0.95, run / most);
  for (const r of flights) for (const [x, y, a] of walk(r.pts, step)) {
    if (!inside(x, y) || clear(x, y) < 0.3) continue;              // 碰到車道邊緣就停，不鋪上馬路
    const c = Math.cos(a) * step / 2, s = Math.sin(a) * step / 2, z0 = ground(x - c, y - s), z1 = ground(x + c, y + s);
    if (Math.abs(z1 - z0) < 0.05 * step) continue;                // 平緩處沒有階梯
    const deep = Math.max(0.55, Math.min(2.4, Math.abs(z1 - z0) + 0.3));   // 階身至少蓋住這一階的落差，陡坡上才不會變成一片片散板
    rows.push([x, y, Math.max(z0, z1) + 0.13 - deep, a, Math.max(1.7, Math.min(3.4, r.w * 1.15)), step, deep]);
  }
  return rows;
}

// 點到最近車道邊緣的距離（公尺，負值表示壓在路面上）。步道與階梯不算。
export function roadClearance(roads) {
  const cell = 40, grid = new Map(), skip = new Set(['steps', 'path', 'footway', 'track', 'cycleway', 'bridleway']);
  for (const r of roads) if (!skip.has(r.c)) for (let i = 1; i < r.pts.length; i++) {
    const [a, b] = [r.pts[i - 1], r.pts[i]], w = (r.w || 6) / 2;
    for (let u = Math.floor((Math.min(a[0], b[0]) - 20) / cell); u <= Math.floor((Math.max(a[0], b[0]) + 20) / cell); u++) for (let v = Math.floor((Math.min(a[1], b[1]) - 20) / cell); v <= Math.floor((Math.max(a[1], b[1]) + 20) / cell); v++) { const k = u + ',' + v; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([a, b, w]); }
  }
  return (x, y) => {
    let best = 20;
    for (const [a, b, w] of grid.get(Math.floor(x / cell) + ',' + Math.floor(y / cell)) || []) { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) - w); }
    return best;
  };
}

const SAG = 0.45;
// 一條巷子的燈籠。回傳燈籠 [x, y, z]、燈串 [x, y, z, 方位, 跨距] 與投到地面的光點。wallAlong 回傳往某個方向多遠碰到牆，沒有就是 null。
export function lanternRows(roads, { ground, inside, streetHouses = () => true, wallAlong, step = 5.2, reach = 6 }) {
  const rows = [], ropes = [], glow = [];
  for (const r of roads) for (const [x, y, a] of walk(r.pts, step)) {
    if (!inside(x, y) || !streetHouses(x, y)) continue;
    const n = [-Math.sin(a), Math.cos(a)], [left, right] = [-1, 1].map((k) => wallAlong(x, y, n[0] * k, n[1] * k, reach)), at = (o) => [x + n[0] * o, y + n[1] * o], base = ground(x, y);
    if (left !== null && right !== null) {
      const span = left + right, mid = (right - left) / 2, top = base + 3.9 + 0.3 * seed(x, y, 78);
      ropes.push([...at(mid), top, a + Math.PI / 2, span + 0.3]);
      for (const t of span > 3 ? [-0.25, 0, 0.25] : [-0.18, 0.18]) rows.push([...at(mid + t * span), top - SAG * (1 - 4 * t * t) - 0.40]);
      glow.push(at(mid - span / 4), at(mid + span / 4));
    } else for (const [k, d] of [[-1, left], [1, right]]) if (d !== null) { const p = at(k * (d - 0.55)); rows.push([...p, base + 3.0 + 0.3 * seed(x, y, 79)]); glow.push(p); }
    if (left === null || right === null) glow.push([x, y]);   // 店面本身也亮：沒有掛燈籠的路段仍有光，整條老街連成一線
  }
  return { rows, ropes, glow };
}
// 一公尺寬的垂繩：橫向隨跨距縮放，下垂量固定。
function ropeGeometry(n = 6, w = 0.035) {
  const p = [], at = (k) => { const x = k / n - 0.5; return [x, -SAG * (1 - 4 * x * x)]; }, ring = [[w, 0], [-w * 0.6, w], [-w * 0.6, -w]];
  for (let k = 0; k < n; k++) for (let i = 0; i < 3; i++) {
    const [a, b] = [ring[i], ring[(i + 1) % 3]], [x0, y0] = at(k), [x1, y1] = at(k + 1), v = [[x0, y0 + a[0], a[1]], [x1, y1 + a[0], a[1]], [x1, y1 + b[0], b[1]], [x0, y0 + b[0], b[1]]];
    p.push(...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(p.length).fill(1), 3)); return g;
}
// 墓座的擺法：面向下坡，跟著坡度傾一部分，底板貼著中心的地面。完全水平時下坡側會露出一大截底座，像懸空的抽屜。
// 尺寸收在 3–5.8 公尺，再大的擋土牆在模型上會像平台。
export function tombPose(x, y, w, ground) {
  const s = Math.max(3, Math.min(5.8, w * 0.8)), e = 6, gx = ground(x + e, y) - ground(x - e, y), gy = ground(x, y + e) - ground(x, y - e);
  const edge = Math.min(ground(x - s / 2, y), ground(x + s / 2, y), ground(x, y - s / 2), ground(x, y + s / 2));
  return { s, z: Math.min(ground(x, y) - 0.09 * s, edge + 1.1 * s), a: Math.atan2(-gx, gy) + (seed(x, y, 75) - 0.5) * 0.5, tilt: 0.45 * Math.atan(Math.min(1, Math.hypot(gx, gy) / (2 * e))) };
}
export function townDetails(sites, { roads, ground, inside, dry = () => true, seaLevel = null, half, night, streetHouses = () => true, wallAlong = () => 2.2 }) {
  const group = new THREE.Group(), plain = { value: 0 }, paint = new THREE.Color(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), lean = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(1, 0, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3(), col = new THREE.Color(), stats = {};
  group.name = 'settlement';
  // 素模主題只留形狀；微縮街景才有顏色。
  const material = (glow = 0) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uPlain: plain, uPlainC: { value: paint }, uTownNight: night });
      sh.fragmentShader = 'uniform float uPlain, uTownNight; uniform vec3 uPlainC;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, uPlainC * 0.94, uPlain) * mix(1.0, 0.36, uTownNight * ${glow ? '0.0' : '1.0'});`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += ${glow ? 'mix(diffuseColor.rgb, vec3(1.0, 0.30, 0.10), 0.45) * uTownNight * ' + glow.toFixed(1) : 'diffuseColor.rgb * uTownNight * 0.012'};`);
    };
    m.customProgramCacheKey = () => 'town-v2-' + glow;
    return m;
  };
  const instances = (name, geometry, rows, mat, place) => {
    stats[name] = rows.length; if (!rows.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, mat, rows.length); mesh.name = name;
    rows.forEach((r, i) => { const o = place(r); q.setFromAxisAngle(up, o.a || 0); if (o.tilt) q.multiply(lean.setFromAxisAngle(side, o.tilt)); m4.compose(pos.set(o.x * S, o.z * S, -o.y * S), q, scl.set((o.sx || 1) * S, (o.sy || 1) * S, (o.sz || o.sx || 1) * S)); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col.setRGB(...(o.c || [1, 1, 1]))); });
    mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh); return mesh;
  };
  const white = [1, 1, 1], stone = [0.36, 0.345, 0.31];
  const lit = (r) => sites.some(({ doc }) => (doc.lanterns || []).includes(r.name));
  const offRoad = roadClearance(roads);
  const tread = ([x, y, z, a, w, step, deep]) => ({ x, y, z, a, sx: step, sy: deep, sz: w, c: stone.map((v) => v * (0.82 + 0.4 * seed(x, y, 73))) });
  const kerb = (side) => [box(1.02, 1.45, 0.075).translate(0, 0, side * 0.53), [0.80, 0.78, 0.74]];   // 兩側矮牆
  instances('stairs', merge([[box(1, 1, 1), white], kerb(1), kerb(-1)]), stairRows(roads.filter((r) => !lit(r)), { ground, inside, clear: offRoad }), material(), tread);
  instances('stairs-lit', merge([[box(1, 1, 1), white]]), stairRows(roads.filter(lit), { ground, inside, clear: offRoad }), material(0.42), tread);   // 燈籠街的石階入夜一起亮

  // 墓園小屋：矮牆圍出的小院、紅褐色小屋頂。只畫影像上看得到的位置。
  const tomb = merge([[box(1.02, 1.5, 1.17).translate(0, -1.34, 0), [0.47, 0.455, 0.41]], [box(0.62, 0.42, 0.40).translate(0, 0.14, -0.26), [0.62, 0.50, 0.42]], [box(0.78, 0.09, 0.56).translate(0, 0.54, -0.26), [0.54, 0.29, 0.21]], [box(0.09, 0.26, 1.02).translate(-0.46, 0.1, 0.02), [0.58, 0.40, 0.32]], [box(0.09, 0.26, 1.02).translate(0.46, 0.1, 0.02), [0.58, 0.40, 0.32]]]);
  const graves = sites.flatMap(({ doc, at }) => (doc.tombs || []).map(([x, y, w]) => [...at(x, y), w])).filter(([x, y, w]) => inside(x, y) && dry(x, y) && offRoad(x, y) > Math.min(7.5, w) * 0.55 + 0.6);
  instances('tombs', tomb, graves, material(), ([x, y, w]) => {
    const { s, ...pose } = tombPose(x, y, w, ground), k = 0.86 + 0.3 * seed(x, y, 74);
    return { x, y, ...pose, sx: s, sy: s * 0.95, c: seed(x, y, 80) < 0.28 ? [k * 0.92, k * 1.18, k * 1.34] : [k, k * (0.94 + 0.1 * seed(x, y, 76)), k * 0.96] };   // 約四分之一是水泥灰頂
  });

  // 老街燈籠：兩側都有房子就橫過巷子拉一串，只有一側有就掛在那面牆的屋簷下，入夜發光。
  // 街名取自圖資，燈籠的數量與間距是示意。
  const { rows, ropes, glow } = lanternRows(roads.filter(lit), { ground, inside, streetHouses, wallAlong });
  const cord = instances('lantern-ropes', ropeGeometry(), ropes, material(), ([x, y, z, a, span]) => ({ x, y, z, a, sx: span, sy: 1, sz: 1, c: [0.13, 0.11, 0.10] }));
  if (cord) cord.castShadow = false;
  const lamp = new THREE.SphereGeometry(0.5, 10, 7).scale(1, 0.86, 1);
  const bulbs = instances('lanterns', merge([[lamp, [0.72, 0.075, 0.04]], [new THREE.CylinderGeometry(0.2, 0.2, 0.12, 8).translate(0, 0.44, 0), [0.45, 0.30, 0.10]], [new THREE.CylinderGeometry(0.2, 0.2, 0.12, 8).translate(0, -0.44, 0), [0.45, 0.30, 0.10]]]), rows, material(3.2), ([x, y, z]) => ({ x, y, z, sx: 0.78, sy: 0.78 }));
  if (bulbs) bulbs.castShadow = false;

  // 礦水溪床與海面水舌：範圍照影像描繪，顏色與邊緣為示意。
  const flat = [];
  for (const { doc, at } of sites) {
    for (const s of doc.streams || []) flat.push(ribbon(s.pts.map(([x, y]) => at(x, y)), s.width, ground, inside));
    if (seaLevel !== null) for (const s of doc.plumes || []) flat.push(plume(s, at, seaLevel, half));
  }
  for (const mesh of flat) if (mesh) { mesh.material.userData.night = night; group.add(mesh); stats[mesh.name] = (stats[mesh.name] || 0) + 1; }
  return {
    group, stats, lanterns: glow,
    restyle(style) { const city = style.id === 'city'; plain.value = city ? 0 : 1; paint.set(style.building.color); for (const mesh of flat) if (mesh) mesh.visible = city; },
    dispose() { group.removeFromParent(); group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); if (o.isInstancedMesh) o.dispose(); }); },
  };
}

function dim(material, night) {
  material.onBeforeCompile = (sh) => { sh.uniforms.uTownNight = night; sh.fragmentShader = 'uniform float uTownNight;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(1.0, 0.34, uTownNight);'); };
  material.customProgramCacheKey = () => 'town-flat-v1';
}
function ribbon(pts, width, ground, inside) {
  const P = [], C = [], I = [], across = 6; let n = 0, last = false;
  for (const [x, y, a] of walk(pts, 2.2, 0)) {
    const ok = inside(x, y), w = width * 0.82 * (0.72 + 0.5 * seed(Math.round(x / 9), Math.round(y / 9), 79));
    for (let k = 0; k <= across; k++) {
      const o = (k / across - 0.5) * w, u = x - Math.sin(a) * o, v = y + Math.cos(a) * o, e = 1 - Math.abs(k / across - 0.5) * 2, g = seed(u, v, 80);
      P.push(u * S, (ground(u, v) + 0.16) * S, -v * S);
      const flow = Math.abs(k - across / 2 + 1.6 * Math.sin(n * 0.31)) < 0.8, rock = seed(u * 1.7, v * 1.3, 84);   // 中間一線水，兩側是染色的石頭
      if (flow) C.push(0.17 + 0.05 * g, 0.115 + 0.03 * g, 0.045, 0.94); else if (rock > 0.56) C.push(0.27 + 0.05 * g, 0.215 + 0.04 * g, 0.155 + 0.03 * g, Math.min(0.88, e * 2.0)); else C.push(0.30 + 0.10 * g, 0.165 + 0.06 * g, 0.080 + 0.035 * g, Math.min(0.88, e * 2.0));
    }
    if (n && ok && last) for (let k = 0; k < across; k++) { const b = n * (across + 1) + k, p = b - across - 1; I.push(p, b, p + 1, p + 1, b, b + 1); }
    last = ok; n++;
  }
  if (!I.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.8, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  mesh.receiveShadow = true; mesh.name = 'stream'; return mesh;
}
// 水舌用一張小畫布：外圈淡黃綠、內圈黃褐，沿流向拉出絲狀紋理。
function plume({ outer, inner }, at, level, half) {
  const O = outer.map(([x, y]) => at(x, y)), X = O.map((p) => p[0]), Y = O.map((p) => p[1]), pad = 60, x0 = Math.min(...X) - pad, x1 = Math.max(...X) + pad, y0 = Math.min(...Y) - pad, y1 = Math.max(...Y) + pad;
  if (x1 < -half || x0 > half || y1 < -half || y0 > half) return null;
  const n = 384, k = n / Math.max(x1 - x0, y1 - y0), w = Math.round((x1 - x0) * k), h = Math.round((y1 - y0) * k), canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true }), draw = (rings, blur) => { g.clearRect(0, 0, w, h); g.filter = `blur(${blur}px)`; g.fillStyle = '#fff'; for (const r of rings) { g.beginPath(); r.forEach(([x, y], i) => { const [u, v] = at(x, y); g[i ? 'lineTo' : 'moveTo']((u - x0) * k, (y1 - v) * k); }); g.closePath(); g.fill(); } g.filter = 'none'; return g.getImageData(0, 0, w, h).data; };
  const a = draw([outer], 17), b = draw(inner, 15), out = g.createImageData(w, h);
  const cell = (u, v, s) => { const i = Math.floor(u), j = Math.floor(v), f = u - i, e = v - j, q = (t) => t * t * (3 - 2 * t), A = seed(i, j, s), B = seed(i + 1, j, s), C = seed(i, j + 1, s), D = seed(i + 1, j + 1, s); return (A + (B - A) * q(f)) * (1 - q(e)) + (C + (D - C) * q(f)) * q(e); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, bend = 6 * cell(x / 46, y / 46, 81), t = 0.55 * cell(x / 13 + bend, y / 40, 82) + 0.45 * cell(x / 6 + bend, y / 17, 83), warp = (s) => 34 * (cell(x / 41, y / 41, s) - 0.5) + 13 * (cell(x / 14, y / 14, s + 1) - 0.5);   // 揉散邊緣，海流不會有筆直的色界
    const j = (Math.max(0, Math.min(h - 1, Math.round(y + warp(93)))) * w + Math.max(0, Math.min(w - 1, Math.round(x + warp(91))))) * 4, o = a[j + 3] / 255, c = Math.min(1, b[j + 3] / 255 * (0.58 + 0.75 * t));
    const mix = (p, q) => p + (q - p) * c; out.data[i] = mix(122, 180); out.data[i + 1] = mix(156, 156); out.data[i + 2] = mix(124, 102); out.data[i + 3] = 255 * Math.min(0.82, o * (0.20 + 0.32 * t) + c * 0.44) * Math.min(1, Math.min(x, y, w - 1 - x, h - 1 - y) / 14);
  }
  g.putImageData(out, 0, 0);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  // 選區外的水舌不畫：直接裁切平面，貼圖座標跟著裁。
  const cx0 = Math.max(x0, -half), cx1 = Math.min(x1, half), cy0 = Math.max(y0, -half), cy1 = Math.min(y1, half), geo = new THREE.BufferGeometry(), U = (x) => (x - x0) / (x1 - x0), V = (y) => (y - y0) / (y1 - y0);
  geo.setAttribute('position', new THREE.Float32BufferAttribute([[cx0, cy0], [cx1, cy0], [cx1, cy1], [cx0, cy1]].flatMap(([x, y]) => [x * S, (level + 0.35) * S, -y * S]), 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([[cx0, cy0], [cx1, cy0], [cx1, cy1], [cx0, cy1]].flatMap(([x, y]) => [U(x), V(y)]), 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.55, depthWrite: false }));
  mesh.receiveShadow = true; mesh.renderOrder = 3; mesh.name = 'plume'; return mesh;
}
export function bindNight(layer, night) { layer.group.traverse((o) => { if (o.name === 'plume' || o.name === 'stream') dim(o.material, night); }); }
