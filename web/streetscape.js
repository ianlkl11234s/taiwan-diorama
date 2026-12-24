// Street furniture from the streetscape tile: car parks, walls, play areas, towers.
// Parked vehicles are illustrative and seeded by position, so a place always looks the same.
// Input is local east/north metres, output is Three units (x, height, -y).
import * as THREE from 'three';
import { S, pointInPoly } from './geometry.js';
import { Grid } from './gen/geom.js';
import { shadowPlane, shadowMaterial, rowRoom } from './car-light.js';

const PAINT = [0xf4f3ee, 0xf4f3ee, 0xc9ced0, 0xaeb4b7, 0x53585c, 0x2f3336, 0x8c3a34, 0x3e5874];
const SCOOTER = [0xe9e6de, 0x34383a, 0xa8433b, 0x4d6f86, 0xc6c8c5, 0x6b7f5a];
const YELLOW = 0xf0b92b;
export const seed = (x, y, k = 0) => {
  let n = Math.imul(Math.round(x * 2), 374761393) ^ Math.imul(Math.round(y * 2), 668265263) ^ Math.imul(k + 1, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

// Several shaded boxes in one geometry, so a whole car is a single instance.
function merged(parts) {
  const p = [], n = [], c = [];
  for (const [x, y, z, sx, sy, sz, shade, taper = 1] of parts) {
    const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed(), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const top = a.getY(i) > 0 ? taper : 1;
      p.push(a.getX(i) * top + x, a.getY(i) + y, a.getZ(i) * (top < 1 ? 0.9 : 1) + z);
      n.push(g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i));
      c.push(shade, shade, shade * 1.02);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}
const carShape = () => merged([[0, 0.62, 0, 4.3, 0.62, 1.74, 1], [-0.15, 1.17, 0, 2.5, 0.52, 1.56, 0.17, 0.76], [-0.15, 1.45, 0, 1.75, 0.06, 1.36, 0.96],
  [1.35, 0.32, 0, 0.62, 0.62, 1.78, 0.09], [-1.35, 0.32, 0, 0.62, 0.62, 1.78, 0.09]]);
const scooterShape = () => merged([[-0.36, 0.56, 0, 0.72, 0.34, 0.34, 1], [0.05, 0.3, 0, 0.6, 0.12, 0.3, 0.7], [0.42, 0.62, 0, 0.14, 0.72, 0.4, 1], [-0.3, 0.77, 0, 0.72, 0.1, 0.3, 0.12],
  [0.36, 1.02, 0, 0.1, 0.09, 0.62, 0.15], [0.6, 0.23, 0, 0.44, 0.44, 0.11, 0.1], [-0.6, 0.23, 0, 0.44, 0.44, 0.11, 0.1]]);

export function streetscape({ objects = [], roads = [], points = [], trees = [], picker, ground, inside, lowPower, streetClear, nearRoad, taken = [], wet = () => false, reserved = () => false }) {
  const group = new THREE.Group();
  group.name = 'streetscape';
  const counts = { parkingBays: 0, parkedCars: 0, scooters: 0, walls: 0, facilities: 0, plantedTrees: 0 }, views = [];
  const boxes = [], small = [], cars = [], scooters = [], roofs = [], rounds = [], planted = [];
  const limit = lowPower ? 0.3 : 1;
  const free = (x, y, r = 0.3) => inside(x, y, r) && !(picker?.pick?.(x, y, 0) >= 0) && !wet(x, y) && !reserved(x, y);
  const busy = new Grid(12);
  const reserve = (x, y, r) => busy.insert([x - r, y - r, x + r, y + r], { x, y, r });
  const clear = (x, y, r) => ![...busy.query([x - r, y - r, x + r, y + r])].some((q) => Math.hypot(q.x - x, q.y - y) < q.r + r);
  for (const q of taken) reserve(q.x, q.y, q.r);
  for (const p of points) if (['bus', 'bike'].includes(p.kind)) reserve(p.x, p.y, 4.2);
  const add = (rows, x, y, z, yaw, su, sz, sv, color, pitch = 0) => rows.push({ x, y, z, yaw, su, sz, sv, color, pitch });
  const near = (a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y);
  const of = (...kinds) => objects.filter((o) => kinds.includes(o.kind)).sort(near);
  const flat = (x, y, r) => { const z = [[0, 0], [r, r], [r, -r], [-r, r], [-r, -r]].map(([a, b]) => ground(x + a, y + b)); return Math.max(...z) - Math.min(...z); };

  function car(x, y, yaw, color) {
    const c = Math.cos(yaw), s = Math.sin(yaw), a = ground(x + c * 1.6, y + s * 1.6), b = ground(x - c * 1.6, y - s * 1.6);
    if (Math.abs(a - b) > 0.6) return false;
    cars.push({ x, y, z: (a + b) / 2 + 0.02, yaw, pitch: Math.atan2(a - b, 3.2), color: color ?? PAINT[Math.floor(seed(x, y, 3) * PAINT.length)] });
    return true;
  }
  const scooter = (x, y, yaw, lift = 0) => scooters.push({ x, y, z: ground(x, y) + lift, yaw: yaw + (seed(x, y, 5) - 0.5) * 0.22, pitch: 0, color: SCOOTER[Math.floor(seed(x, y, 4) * SCOOTER.length)] });

  // Bays follow the longest side of the mapped car park and leave its mapped aisles open.
  for (const { ring } of of('parking')) {
    if (counts.parkingBays >= 1500 * limit) break;
    let best = [0, 0];
    ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length], d = Math.hypot(u - x, v - y); if (d > best[0]) best = [d, Math.atan2(v - y, u - x)]; });
    const a = best[1], c = Math.cos(a), s = Math.sin(a), uv = ring.map(([x, y]) => [x * c + y * s, y * c - x * s]);
    const u0 = Math.min(...uv.map((p) => p[0])), u1 = Math.max(...uv.map((p) => p[0])), v0 = Math.min(...uv.map((p) => p[1])), v1 = Math.max(...uv.map((p) => p[1]));
    if (u1 - u0 > 420 || v1 - v0 > 420 || v1 - v0 < 4) continue;
    const at = (u, v) => [u * c - v * s, u * s + v * c], poly = [ring];
    // 大停車場平常停不滿，車會一群一群靠在一起；小停車場維持六成。
    const area = Math.abs(ring.reduce((n, [x, y], i) => { const [p, q] = ring[(i + 1) % ring.length]; return n + x * q - p * y; }, 0)) / 2, full = 0.6 * Math.min(1, Math.sqrt(4000 / Math.max(1, area)));
    const rows = [];
    if (v1 - v0 < 10.5) rows.push([v0 + 2.6, 1]);
    else for (let v = v0 + 0.3; v + 5 <= v1 + 0.1; v += 16) { rows.push([v + 2.5, 1]); if (v + 16 <= v1 + 0.3) rows.push([v + 13.5, -1]); }
    for (const [v, face] of rows) for (let u = u0 + 1.4; u < u1 - 1.2; u += 2.5) {
      if (![[0, 0], [-1.15, -2.3], [1.15, -2.3], [-1.15, 2.3], [1.15, 2.3]].every(([p, q]) => { const [x, y] = at(u + p, v + q); return pointInPoly(x, y, poly) && free(x, y) && streetClear(x, y, 0.1); })) continue;
      const [x, y] = at(u, v);
      if (!clear(x, y, 1.2)) continue;
      counts.parkingBays++;
      for (const p of [-1.25, 1.25]) { const [lx, ly] = at(u + p, v); add(small, lx, ly, ground(lx, ly) + 0.05, a + Math.PI / 2, 4.7, 0.03, 0.1, 0xf1efe6); }
      if (seed(x, y, 1) < (full > 0.59 ? full : full * (0.25 + 1.5 * seed(Math.floor(u / 20), Math.floor(v / 17), 9))) && cars.length < 700 * limit) car(x, y, a + (face * Math.PI) / 2);
    }
  }
  for (const o of of('scooters').slice(0, 30)) {
    const a = o.angle ?? nearRoad(o.x, o.y)?.yaw ?? 0, half = Math.min(9, Math.max(2, (o.size || 5) / 2));
    for (let u = -half; u <= half; u += 0.78) {
      const x = o.x + Math.cos(a) * u, y = o.y + Math.sin(a) * u;
      if (free(x, y) && streetClear(x, y, 0.3) && clear(x, y, 0.3)) scooter(x, y, a + Math.PI / 2);
    }
  }
  for (const o of of('taxi').slice(0, 8)) {
    const road = nearRoad(o.x, o.y);
    if (!road || road.distance > 25) continue;
    const c = Math.cos(road.yaw), s = Math.sin(road.yaw), side = (o.x - road.x) * -s + (o.y - road.y) * c < 0 ? -1 : 1, off = road.radius - 1.15;
    let n = 0;
    for (let i = -3; i <= 3 && n < 5; i++) {
      const x = road.x + c * i * 5.6 - s * side * off, y = road.y + s * i * 5.6 + c * side * off;
      if (free(x, y, 1) && clear(x, y, 1.5) && car(x, y, road.yaw, YELLOW)) { reserve(x, y, 2.2); n++; }
    }
    add(boxes, o.x, o.y, ground(o.x, o.y) + 1.35, road.yaw, 0.1, 2.7, 0.1, 0x555c60);
    add(boxes, o.x, o.y, ground(o.x, o.y) + 2.5, road.yaw, 0.7, 0.5, 0.1, YELLOW);
    if (n) { counts.facilities++; views.push({ label: '計程車候車處', x: o.x, y: o.y, z: ground(o.x, o.y) + 1, angle: road.yaw, dist: 0.034 }); }
  }

  // Kerbside parking beside buildings on local streets: scooters mostly, some cars.
  const local = { residential: 1, living_street: 1, unclassified: 1, tertiary: 1, secondary: 0.6 };
  const streets = roads.filter((r) => local[r.c] && !r.b && r.w >= 4 && r.pts?.length > 1).map((r) => ({ r, x: r.pts[0][0], y: r.pts[0][1] })).sort(near);
  for (const { r } of streets) {
    if (scooters.length > 1500 * limit) break;
    // Lanes too narrow for the moving cars are parked along their own edge.
    const lane = r.w < 5.4, first = r.pts[0], last = r.pts.at(-1);
    let run = 0;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], L = Math.hypot(bx - ax, by - ay);
      if (L < 0.5) continue;
      const c = (bx - ax) / L, s = (by - ay) / L, yaw = Math.atan2(s, c);
      for (const side of [-1, 1]) for (let d = 3 - (run % 3); d < L; d += 0.8) {
        if (d < 0) continue;
        const mark = Math.floor((run + d) / 11), k = seed(ax + mark * 7, ay + mark * 3, side + 7) / local[r.c];
        const spot = (off) => [ax + c * d - s * side * off, ay + s * d + c * side * off];
        if (lane) {
          const [x, y] = spot(r.w / 2 - 0.6), [fx, fy] = spot(r.w / 2 + 3);
          if (k > 0.34 || Math.min(Math.hypot(x - first[0], y - first[1]), Math.hypot(x - last[0], y - last[1])) < 7) continue;
          if (!free(x, y, 0.5) || !clear(x, y, 0.35) || !(picker?.pick?.(fx, fy, 1) >= 0)) continue;
          if (seed(x, y, 9) < 0.82) scooter(x, y, yaw + (side * Math.PI) / 2.6);
        } else if (k < 0.42) {
          const [x, y] = spot(r.w / 2 + 0.95);
          if (!free(x, y, 0.6) || !streetClear(x, y, 0.35) || !clear(x, y, 0.35)) continue;
          const [fx, fy] = spot(r.w / 2 + 6);
          if (!(picker?.pick?.(fx, fy, 1.5) >= 0) || !free(...spot(r.w / 2 + 1.75), 0.3)) continue;
          if (seed(x, y, 9) < 0.82) scooter(x, y, yaw + Math.PI / 2, r.w >= 8 ? 0.1 : 0);
        } else if (k < 0.54 && (Math.round((run + d) / 0.8) % 7) === 0 && r.w >= 5.5) {
          const [x, y] = spot(r.w / 2 + 1.1);
          if (![5, 8].some((q) => picker?.pick?.(...spot(r.w / 2 + q), 1.5) >= 0)) continue;
          if ([-2.1, 0, 2.1].every((q) => { const px = x + c * q, py = y + s * q; return free(px, py, 1) && streetClear(px, py, 0.4) && !(picker?.pick?.(px - s * side, py + c * side, 0) >= 0); }) && clear(x, y, 2.1) && cars.length < 900 * limit) { if (car(x, y, side > 0 ? yaw + Math.PI : yaw)) reserve(x, y, 2.2); }
        }
      }
      run += L;
    }
  }

  // Walls and fences keep to their mapped line and open where any path passes.
  const paths = new Grid(24), built = new Grid(12);
  for (const r of roads) if (r.pts) for (let i = 1; i < r.pts.length; i++) {
    const [a, b] = [r.pts[i - 1], r.pts[i]], w = r.w / 2 + 1.1;
    paths.insert([Math.min(a[0], b[0]) - w, Math.min(a[1], b[1]) - w, Math.max(a[0], b[0]) + w, Math.max(a[1], b[1]) + w], { a, b, w });
  }
  const crossed = (x, y) => [...paths.query([x, y, x, y])].some(({ a, b, w }) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < w;
  });
  const wallLimit = 5200 * limit;
  function barrier(pts, kind, h, inferred) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / 3.2)), yaw = Math.atan2(by - ay, bx - ax);
      if (L < 0.4) continue;
      for (let k = 0; k < n; k++) {
        if (boxes.length > wallLimit) return;
        const t = (k + 0.5) / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, step = L / n;
        if (!free(x, y, 0.4) || crossed(x, y) || !clear(x, y, 0.3)) continue;
        if (inferred && ([...built.query([x - 6, y - 6, x + 6, y + 6])].length || picker?.pick?.(x, y, 1.6) >= 0)) continue;
        const z0 = ground(x - (Math.cos(yaw) * step) / 2, y - (Math.sin(yaw) * step) / 2), z1 = ground(x + (Math.cos(yaw) * step) / 2, y + (Math.sin(yaw) * step) / 2);
        if (Math.abs(z1 - z0) > step * 0.7) continue;
        const z = (z0 + z1) / 2, pitch = Math.atan2(z1 - z0, step), len = Math.hypot(step, z1 - z0) + 0.04;
        if (!inferred) built.insert([x, y, x, y], 1);
        counts.walls++;
        if (kind === 'hedge') add(boxes, x, y, z + h / 2 - 0.1, yaw, len, h + 0.2, 0.8, 0x5d7f47, pitch);
        else if (kind === 'fence' || kind === 'guard_rail') {
          for (const u of kind === 'fence' ? [h, h * 0.52] : [0.72]) add(boxes, x, y, z + u, yaw, len, kind === 'fence' ? 0.07 : 0.3, 0.06, 0x8f989a, pitch);
          add(small, x, y, z + h / 2, yaw, 0.08, h, 0.08, 0x7c8587);
        } else {
          const low = inferred ? 0.75 : h;
          add(boxes, x, y, z + low / 2 - 0.15, yaw, len, low + 0.3, 0.24, kind === 'retaining_wall' ? 0xa9a59b : inferred ? 0xd8cdb8 : 0xcac4b8, pitch);
          if (inferred) { add(boxes, x, y, z + 1.55, yaw, len, 0.07, 0.07, 0x6f7f78, pitch); for (const q of [-1, 0, 1]) add(small, x + Math.cos(yaw) * q, y + Math.sin(yaw) * q, z + 1.15, yaw, 0.06, 0.85, 0.06, 0x6f7f78); }
        }
      }
    }
  }
  const heights = { wall: 2, retaining_wall: 1.2, fence: 1.6, hedge: 1.1, guard_rail: 0.8 };
  for (const o of of(...Object.keys(heights))) barrier(o.pts, o.kind, Math.min(4, o.h || heights[o.kind]), false);
  // Schools without a mapped boundary get a low illustrative one.
  for (const o of of('campus')) barrier(o.pts, 'wall', 1.6, true);

  const facility = (o, label, z, dist, angle = 0) => { counts.facilities++; reserve(o.x, o.y, Math.min(4, (o.size || 3) / 2)); if (label) views.push({ label, x: o.x, y: o.y, z, angle, dist }); };
  for (const o of of('playground').slice(0, 24)) {
    if ((o.size || 9) < 6 || !free(o.x, o.y, 4) || flat(o.x, o.y, 4) > 1.2 || !clear(o.x, o.y, 3)) continue;
    const a = o.angle || 0, c = Math.cos(a), s = Math.sin(a), k = Math.floor(seed(o.x, o.y) * 3), bright = [0xd9573f, 0x3d86a8, 0xe5b33a], z = ground(o.x, o.y);
    const p = (u, v) => [o.x + c * u - s * v, o.y + s * u + c * v];
    if (![[-4, -3], [4, -3], [4, 3], [-4, 3]].every(([u, v]) => free(...p(u, v)))) continue;
    if (flat(o.x, o.y, 4) < 0.35) add(boxes, o.x, o.y, z + 0.02, a, 9.5, 0.16, 7.5, [0xb98d6a, 0x7fa08c, 0xa98a78][k]);
    for (const u of [-3, -1.6]) for (const v of [-0.7, 0.7]) add(boxes, ...p(u, v), z + 1.35, a, 0.12, 2.7, 0.12, bright[k]);
    add(boxes, ...p(-2.3, 0), z + 1.3, a, 1.5, 0.12, 1.5, 0xc9bda5); add(boxes, ...p(-2.3, 0), z + 2.75, a, 1.8, 0.12, 1.8, bright[(k + 1) % 3]);
    add(boxes, ...p(-0.35, 0), z + 0.72, a, 2.7, 0.08, 0.7, bright[(k + 2) % 3], -0.48);
    for (const u of [1.4, 4.2]) for (const v of [-0.7, 0.7]) add(boxes, ...p(u, v * 0.6), z + 1.1, a, 0.1, 2.25, 0.1, bright[(k + 1) % 3]);
    add(boxes, ...p(2.8, 0), z + 2.2, a, 3, 0.1, 0.1, bright[(k + 1) % 3]);
    for (const u of [2.2, 3.4]) { add(boxes, ...p(u, 0), z + 0.55, a, 0.5, 0.06, 0.25, 0x303436); for (const q of [-0.22, 0.22]) add(small, ...p(u + q, 0), z + 1.38, a, 0.03, 1.6, 0.03, 0x757c7e); }
    facility(o, '兒童遊戲場', z + 1.2, 0.026, a);
  }
  for (const o of of('pavilion').slice(0, 40)) {
    const w = Math.min(8, Math.max(3.2, o.size || 4)), a = o.angle || 0, z = ground(o.x, o.y), c = Math.cos(a), s = Math.sin(a);
    if (!free(o.x, o.y, w / 2) || !streetClear(o.x, o.y, w / 2) || flat(o.x, o.y, w / 2) > 1 || !clear(o.x, o.y, w / 2)) continue;
    for (const u of [-1, 1]) for (const v of [-1, 1]) add(boxes, o.x + (c * u - s * v) * w * 0.4, o.y + (s * u + c * v) * w * 0.4, z + 1.3, a, 0.2, 2.8, 0.2, 0x8a5a40);
    add(boxes, o.x, o.y, z + 0.08, a, w, 0.3, w, 0xbfb8aa);
    roofs.push({ x: o.x, y: o.y, z: z + 3.3, yaw: a + Math.PI / 4, su: w * 0.8, sz: 1.3, sv: w * 0.8, color: 0x9c4f38 });
    facility(o, '涼亭', z + 1.6, 0.024, a);
  }
  for (const o of of('bench').slice(0, 160)) {
    if (!free(o.x, o.y) || !streetClear(o.x, o.y, 0.4) || !clear(o.x, o.y, 0.3)) continue;
    const a = nearRoad(o.x, o.y)?.yaw ?? 0, z = ground(o.x, o.y);
    add(small, o.x, o.y, z + 0.44, a, 1.6, 0.08, 0.42, 0x9a7048);
    for (const u of [-0.6, 0.6]) add(small, o.x + Math.cos(a) * u, o.y + Math.sin(a) * u, z + 0.2, a, 0.1, 0.42, 0.36, 0x5a6062);
    counts.facilities++;
  }
  for (const o of of('mirror').slice(0, 60)) {
    if (!free(o.x, o.y)) continue;
    const road = nearRoad(o.x, o.y), z = ground(o.x, o.y);
    let { x, y } = o;
    if (road && road.distance < road.radius + 0.4) { const k = (road.radius + 0.6) / Math.max(0.1, road.distance); x = road.x + (x - road.x) * k; y = road.y + (y - road.y) * k; if (!free(x, y)) continue; }
    add(small, x, y, z + 1.4, 0, 0.1, 2.8, 0.1, 0xd9782d);
    rounds.push({ x, y, z: z + 2.75, yaw: road?.yaw ?? 0, pitch: Math.PI / 2, su: 0.85, sz: 0.1, sv: 0.85, color: 0xd9782d });
    counts.facilities++;
  }
  for (const o of of('gate', 'lift_gate', 'toll_booth').slice(0, 70)) {
    const road = nearRoad(o.x, o.y);
    if (!road || road.distance > 3 || !inside(o.x, o.y, 3) || picker?.pick?.(o.x, o.y, 0) >= 0) continue;
    const a = road.yaw, c = Math.cos(a), s = Math.sin(a), w = Math.min(5, road.radius + 0.5), z = ground(o.x, o.y), p = (u, v) => [road.x + c * u - s * v, road.y + s * u + c * v];
    if (!free(...p(0, w)) || !free(...p(0, -w))) continue;
    if (o.kind === 'gate') for (const v of [-w, w]) { add(boxes, ...p(0, v), z + 1.1, a, 0.6, 2.3, 0.6, 0xc4b69d); add(boxes, ...p(0, v), z + 2.3, a, 0.75, 0.14, 0.75, 0x8d8577); }
    else {
      add(boxes, ...p(0, w), z + 0.55, a, 0.45, 1.1, 0.4, 0xe2b93b);
      // Raised arm, so the moving cars never pass through it.
      const [x, y] = p(0, w - 0.35); add(boxes, x, y, z + 2.2, a + Math.PI / 2, 0.12, 2.9, 0.09, 0xeae6da);
      for (const h of [1.3, 2.1, 2.9]) add(small, x, y, z + h, a + Math.PI / 2, 0.13, 0.34, 0.1, 0xc8412f);
    }
    counts.facilities++;
  }
  for (const o of of('sluice').slice(0, 20)) {
    if (!inside(o.x, o.y, 3) || picker?.pick?.(o.x, o.y, 0) >= 0) continue;
    const a = nearRoad(o.x, o.y)?.yaw ?? 0, z = ground(o.x, o.y), c = Math.cos(a), s = Math.sin(a);
    for (const u of [-1.7, 1.7]) add(boxes, o.x + c * u, o.y + s * u, z + 1.7, a, 0.4, 3.9, 0.5, 0xaeb0a8);
    add(boxes, o.x, o.y, z + 3.5, a, 4.2, 0.35, 0.8, 0xaeb0a8); add(boxes, o.x, o.y, z + 1.3, a, 3, 2, 0.16, 0x3f7f95); add(boxes, o.x, o.y, z + 4, a, 0.5, 0.7, 0.5, 0x4b5a60);
    facility(o, '水閘門', z + 2, 0.026, a);
  }
  // Towers: height from the map when recorded, otherwise a modest illustrative one.
  for (const o of of('atc', 'mast', 'water_tower').slice(0, 16)) {
    if (!inside(o.x, o.y, 5) || reserved(o.x, o.y) || (o.kind !== 'mast' && !clear(o.x, o.y, 2))) continue;
    const z = ground(o.x, o.y), h = o.h || { atc: 28, mast: 24, water_tower: 18 }[o.kind], tube = (at, r, tall, color) => rounds.push({ x: o.x, y: o.y, z: z + at, yaw: 0, pitch: 0, su: r * 2, sz: tall, sv: r * 2, color });
    if (o.kind === 'atc') { tube(h * 0.4, h * 0.075, h * 0.8, 0xdad5c8); tube(h * 0.8, h * 0.13, h * 0.05, 0xcfc9bb); tube(h * 0.89, h * 0.125, h * 0.13, 0x35525c); tube(h * 0.97, h * 0.14, h * 0.035, 0xe3dfd4); tube(h * 1.08, 0.12, h * 0.2, 0xb8483a); facility(o, '塔台', z + h * 0.7, h * 0.0035); }
    else if (o.kind === 'mast') { if (picker?.pick?.(o.x, o.y, 0) >= 0) continue; for (let i = 0; i < 6; i++) tube(h * (i + 0.5) / 6, 0.42 - i * 0.055, h / 6, i % 2 ? 0xe9e5dc : 0xc24a3b); for (const k of [0.8, 0.92]) for (let i = 0; i < 3; i++) add(boxes, o.x + Math.cos(i * 2.1) * 0.8, o.y + Math.sin(i * 2.1) * 0.8, z + h * k, i * 2.1, 0.18, 1.7, 0.4, 0xdedfda); facility(o, null); }
    else { if (picker?.pick?.(o.x, o.y, 0) >= 0) continue; for (let i = 0; i < 6; i++) add(boxes, o.x + Math.cos(i * 1.047) * h * 0.15, o.y + Math.sin(i * 1.047) * h * 0.15, z + h * 0.36, i * 1.047, 0.5, h * 0.74, 0.5, 0xc7c2b6); tube(h * 0.84, h * 0.2, h * 0.24, 0xd3cec2); roofs.push({ x: o.x, y: o.y, z: z + h * 1.01, yaw: 0, su: h * 0.21, sz: h * 0.1, sv: h * 0.21, color: 0x9aa6a4 }); facility(o, '水塔', z + h * 0.6, h * 0.004); }
  }

  // Mapped street trees that the canopy grid missed.
  const old = new Grid(8);
  for (let i = 0; i < trees.length; i += 3) old.insert([trees[i], trees[i + 1], trees[i], trees[i + 1]], 1);
  const plant = (x, y, h) => {
    if (planted.length >= 2700 * limit || !free(x, y, 1) || !streetClear(x, y, 0.35) || picker?.pick?.(x, y, 1) >= 0 || !clear(x, y, 0.6)) return;
    if (old.query([x - 4.5, y - 4.5, x + 4.5, y + 4.5])[Symbol.iterator]().next().value) return;
    old.insert([x, y, x, y], 1);
    planted.push(x, y, h || 5.5 + seed(x, y, 6) * 3);
  };
  for (const o of of('tree')) plant(o.x, o.y, o.h);
  for (const o of of('tree_row')) for (let i = 1; i < o.pts.length; i++) {
    const [a, b] = [o.pts[i - 1], o.pts[i]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7.5));
    for (let k = 0; k < n; k++) plant(a[0] + ((b[0] - a[0]) * (k + 0.5)) / n, a[1] + ((b[1] - a[1]) * (k + 0.5)) / n);
  }
  counts.plantedTrees = planted.length / 3; counts.parkedCars = cars.length; counts.scooters = scooters.length;

  const batch = (rows, geometry, name, vertexColors = false) => {
    if (!rows.length) return;
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.05, vertexColors }), rows.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), k = new THREE.Vector3(), color = new THREE.Color();
    rows.forEach((r, i) => {
      mesh.setMatrixAt(i, m.compose(p.set(r.x * S, r.z * S, -r.y * S), q.setFromEuler(e.set(0, r.yaw || 0, r.pitch || 0, 'YXZ')), k.set((r.su ?? 1) * S, (r.sz ?? 1) * S, (r.sv ?? 1) * S)));
      mesh.setColorAt(i, color.set(r.color));
    });
    mesh.name = name; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  batch(boxes, new THREE.BoxGeometry(), 'street-structures');
  batch(roofs, new THREE.ConeGeometry(1, 1, 4), 'street-roofs');
  batch(rounds, new THREE.CylinderGeometry(0.5, 0.5, 1, 14), 'street-rounds');
  // 停著的車貼著地面的影子。
  const shade = shadowMaterial(true), parked = (rows, shape, name, pitch) => {
    const body = batch(rows, shape, name, true);
    if (!body) return [];
    const mesh = new THREE.InstancedMesh(shadowPlane(shape).setAttribute('aRoom', new THREE.InstancedBufferAttribute(rowRoom(rows, pitch), 2)), shade, rows.length);
    mesh.instanceMatrix = body.instanceMatrix; mesh.name = name + '-shadow'; mesh.frustumCulled = false; mesh.receiveShadow = true;
    group.add(mesh);
    return [body, mesh];
  };
  parked(cars, carShape(), 'parked-cars', 2.5);
  const fine = [...parked(scooters, scooterShape(), 'parked-scooters', 0.78), batch(small, new THREE.BoxGeometry(), 'street-small')].filter(Boolean);
  for (const m of fine) m.castShadow = false;
  // Scooters and bay lines are below a pixel from further away.
  const update = (distance) => { for (const m of fine) m.visible = distance < 1.1; };
  return { group, counts, views, planted, update };
}
