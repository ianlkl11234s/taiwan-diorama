// 節慶燈飾：跨街燈串、繞在行道樹上的燈、屋簷燈、一棵大聖誕樹與小市集。全部是示意，不代表當地真的有掛。
// 位置由座標決定，同一個地方每次看到的都一樣。輸入為公尺（x 向東、y 向北、z 高程），輸出為 Three 座標。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Grid } from './gen/geom.js';
import { seed } from './streetscape.js';
import { snowRule } from './snow.js';

const S = 0.001, TAU = Math.PI * 2;
const WARM = [[1, 0.50, 0.15]], ICE = [[0.40, 0.66, 1], [0.86, 0.92, 1]];
const MIXED = [[1, 0.07, 0.04], [1, 0.50, 0.06], [0.05, 0.72, 0.16], [0.08, 0.30, 1], [1, 0.16, 0.46]];
const STREETS = new Set(['residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'pedestrian']);
const near = (a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y);
const palette = (k) => k < 0.62 ? WARM : k < 0.86 ? MIXED : ICE;

// 一條下垂的燈線：兩端固定，中間依拋物線垂下。
export function garland(a, b, sag, gap) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(2, Math.round(L / gap)), out = [];
  for (let i = 0; i <= n; i++) { const t = i / n; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 4 * sag * t * (1 - t)]); }
  return out;
}

// 燈串只掛在兩側都有房子的街上，之字形跨過車道。先挑靠近中心的街，總數有上限。
export function planStrings({ roads, picker, ground, inside, reserved = () => false, limit = 900 }) {
  const spans = [], taken = new Grid(20);
  const streets = roads.filter((r) => STREETS.has(r.c) && !r.b && !r.t && r.w >= 3.5 && r.w <= 24 && r.pts?.length > 1)
    .map((r) => { const m = r.pts[r.pts.length >> 1]; return { r, x: m[0], y: m[1] }; }).sort(near);
  for (const { r, x: mx, y: my } of streets) {
    if (spans.length >= limit) break;
    const pick = seed(mx, my, 31);
    if (pick > 0.70 && Math.hypot(mx, my) > 400) continue;   // 中心附近每條街都掛，外圍挑著掛
    const colors = palette(seed(mx, my, 32));
    let side = 1, run = 6;
    for (let i = 1; i < r.pts.length && spans.length < limit; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], L = Math.hypot(bx - ax, by - ay);
      if (L < 1) continue;
      const c = (bx - ax) / L, s = (by - ay) / L, w = r.w / 2 + 1.2;
      for (; run < L - 5; run += 12) {
        const at = (d, k) => [ax + c * d - s * k * w, ay + s * d + c * k * w];
        const [px, py] = at(run, side), [qx, qy] = at(run + 5, -side), cx = (px + qx) / 2, cy = (py + qy) / 2;
        if (!inside(px, py) || !inside(qx, qy) || reserved(cx, cy)) continue;
        if ([...taken.query([cx - 7, cy - 7, cx + 7, cy + 7])].some((o) => Math.hypot(o[0] - cx, o[1] - cy) < 7)) continue;
        const walls = [1, -1].map((k) => [1.5, 4, 7].some((e) => picker.pick(ax + c * run - s * k * (w + e), ay + s * run + c * k * (w + e), 0) >= 0));
        if (!walls[0] || !walls[1] || picker.pick(cx, cy, 0) >= 0) continue;
        const rise = 6.2 + 1.2 * seed(px, py, 33);
        taken.insert([cx, cy, cx, cy], [cx, cy]);
        spans.push({ a: [px, py, ground(px, py) + rise], b: [qx, qy, ground(qx, qy) + rise], sag: 0.05 * r.w + 0.35, colors, x: cx, y: cy, z: ground(cx, cy) + rise - 0.6 });
        side = -side;
      }
      run -= L; if (run < 5) run = 5;
    }
  }
  return spans;
}

// 找一塊夠大、平坦、沒有房子也不是車道的空地放聖誕樹。地標旁的廣場優先，其次靠近中心。
export function findPlaza({ half, picker, ground, inside, reserved = () => false, dry = () => true, onRoad, crowded = () => 0, anchor = [0, 0] }) {
  let best = null;
  const range = Math.min(half - 25, 520);
  for (let x = -range; x <= range; x += 12) for (let y = -range; y <= range; y += 12) {
    const far = Math.hypot(x - anchor[0], y - anchor[1]);
    if (best && far > best.score) continue;
    let room = 0, low = Infinity, high = -Infinity;
    for (const r of [0, 6, 11, 15]) {
      let ok = true;
      for (let k = 0; k < (r ? 10 : 1) && ok; k++) {
        const u = x + r * Math.cos(k * TAU / 10), v = y + r * Math.sin(k * TAU / 10), z = ground(u, v);
        low = Math.min(low, z); high = Math.max(high, z);
        ok = inside(u, v) && dry(u, v) && !reserved(u, v) && !onRoad(u, v) && !(picker.pick(u, v, 0) >= 0) && high - low < 1.6;
      }
      if (!ok) break;
      room = r;
    }
    if (room < 11) continue;
    const score = far + (room < 15 ? 110 : 0) + 14 * crowded(x, y, room);
    if (!best || score < best.score) best = { x, y, z: low, room, score };
  }
  return best;
}

function painted(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv');
  return g;
}

// 大馬路太寬，燈線不橫跨，改沿兩側人行道掛在細桿上，遠看是兩條光帶。
const AVENUES = new Set(['primary', 'trunk', 'secondary', 'tertiary']);
export function planRows({ roads, picker, ground, inside, onRoad, reserved = () => false, limit = 700 }) {
  const rows = [], taken = new Grid(20);
  const list = roads.filter((r) => AVENUES.has(r.c) && !r.b && !r.t && r.w > 10 && r.pts?.length > 1).map((r) => { const m = r.pts[r.pts.length >> 1]; return { r, x: m[0], y: m[1] }; }).sort(near);
  for (const { r } of list) for (const k of [1, -1]) {
    let run = 3;
    for (let i = 1; i < r.pts.length && rows.length < limit; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], L = Math.hypot(bx - ax, by - ay);
      if (L < 1) continue;
      const c = (bx - ax) / L, s = (by - ay) / L, w = r.w / 2 + 1.6, at = (d) => [ax + c * d - s * k * w, ay + s * d + c * k * w];
      for (; run + 13 < L; run += 13) {
        const p = at(run), q = at(run + 13), m = at(run + 6.5);
        if ([p, q, m].some(([x, y]) => !inside(x, y) || reserved(x, y) || onRoad(x, y) || picker.pick(x, y, 0) >= 0)) continue;
        if ([...taken.query([m[0] - 6, m[1] - 6, m[0] + 6, m[1] + 6])].some((o) => Math.hypot(o[0] - m[0], o[1] - m[1]) < 6)) continue;
        taken.insert([...m, ...m], m);
        rows.push({ a: [...p, ground(...p) + 5.4], b: [...q, ground(...q) + 5.4], sag: 0.7, x: m[0], y: m[1], z: ground(...m) + 4.8 });
      }
      run = Math.max(3, run - L);
    }
  }
  return rows;
}

export function createFestive({ roads = [], trees = [], blds = [], tops, picker, ground, inside, reserved, dry, half, onRoad, anchor, night, lowPower = false }) {
  const group = new THREE.Group(); group.name = 'festive';
  const pos = [], col = [], info = [], wires = [], glow = [];   // info：直徑（公尺）、閃爍相位、閃爍幅度
  const bulb = (x, y, z, color, size = 0.30, twinkle = 0.35) => { pos.push(x * S, z * S, -y * S); col.push(...color); info.push(size, seed(x * 9, y * 9 + z * 7, 41), twinkle); };
  const halo = (x, y, z, color, size) => glow.push([x, y, z, color, size]);

  const spans = planStrings({ roads, picker, ground, inside, reserved, limit: lowPower ? 260 : 900 });
  for (const { a, b, sag, colors, x, y, z } of spans) {
    const line = garland(a, b, sag, 0.85);
    line.forEach((p, i) => {
      bulb(...p, colors[i % colors.length]);
      if (i) wires.push(...[line[i - 1], p].flatMap(([u, v, h]) => [u * S, (h + 0.14) * S, -v * S]));
    });
    halo(x, y, z - 1.5, colors.length > 2 ? [1, 0.55, 0.30] : colors[0], 13);
  }

  const rows = planRows({ roads, picker, ground, inside, onRoad, reserved, limit: lowPower ? 220 : 700 }), feet = new Map();
  for (const { a, b, sag, x, y, z } of rows) {
    const line = garland(a, b, sag, 0.95);
    line.forEach((p, i) => { bulb(...p, WARM[0], 0.28); if (i) wires.push(...[line[i - 1], p].flatMap(([u, v, h]) => [u * S, (h + 0.14) * S, -v * S])); });
    for (const p of [a, b]) feet.set(`${Math.round(p[0])},${Math.round(p[1])}`, p);
    halo(x, y, z - 1.2, WARM[0], 14);
  }
  if (feet.size) {
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.08, 5.6, 6).translate(0, -2.6, 0), snowRule(new THREE.MeshStandardMaterial({ color: '#3b4046', roughness: 0.7 }), 'NO_SNOW'), feet.size), m = new THREE.Matrix4();
    let n = 0; for (const [x, y, z] of feet.values()) poles.setMatrixAt(n++, m.makeScale(S, S, S).setPosition(x * S, z * S, -y * S));
    poles.name = 'festive-poles'; poles.frustumCulled = false; group.add(poles);
  }

  // 行道樹：離車道近的樹，樹冠外圍繞燈。
  const planted = [...trees].sort(near);
  let lit = 0;
  for (const t of planted) {
    if (lit >= (lowPower ? 160 : 620)) break;
    if (!(t.h > 3) || t.h > 16 || !inside(t.x, t.y) || seed(t.x, t.y, 42) > 0.6 || onRoad(t.x, t.y)) continue;
    if (![0, 1, 2, 3, 4, 5, 6, 7].some((k) => onRoad(t.x + 7 * Math.cos(k * 0.785), t.y + 7 * Math.sin(k * 0.785)))) continue;
    lit++;
    const z = t.g + t.trunk, tall = t.h - t.trunk, r = t.radius * 0.94, colors = seed(t.x, t.y, 43) < 0.75 ? WARM : ICE, n = Math.min(60, Math.round(16 + r * 9));
    for (let i = 0; i < n; i++) {
      const v = (i + 0.5) / n, a = i * 2.399963, ring = Math.sqrt(1 - (v * 1.7 - 0.75) ** 2);
      bulb(t.x + r * ring * Math.cos(a), t.y + r * ring * Math.sin(a), z + tall * (0.06 + 0.92 * v), colors[i % colors.length], 0.20, 0.6);
    }
    halo(t.x, t.y, z + tall * 0.5, colors[0], r * 4.2);
  }

  // 屋簷燈：低樓房挑一部分沿屋頂邊緣掛一圈。
  let eaves = 0;
  const homes = blds.map((b, i) => ({ b, i })).filter(({ b }) => b.rings?.[0]?.length > 3 && b.on === undefined && b.h > 4 && b.h < 26 && !b.lm)
    .map((o) => ({ ...o, x: o.b.rings[0][0][0], y: o.b.rings[0][0][1] })).sort(near);
  for (const { b, i, x, y } of homes) {
    if (eaves >= (lowPower ? 90 : 420)) break;
    if (seed(x, y, 44) > 0.20 || !inside(x, y) || b.low) continue;
    const ring = b.rings[0], z = (tops?.[i] ?? ground(x, y) + b.h) - 0.25, colors = palette(seed(x, y, 45));
    const around = ring.reduce((n, p, k) => { const q = ring[(k + 1) % ring.length]; return n + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
    if (around > 150) continue;
    const area = ring.reduce((n, p, k) => { const q = ring[(k + 1) % ring.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0), out = area > 0 ? 0.18 : -0.18;
    let k = 0;
    ring.forEach((p, j) => {
      const q = ring[(j + 1) % ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.8) return;
      const nx = (q[1] - p[1]) / L * out, ny = -(q[0] - p[0]) / L * out;
      for (let d = 0.4; d < L; d += 1.0) bulb(p[0] + (q[0] - p[0]) * d / L + nx, p[1] + (q[1] - p[1]) * d / L + ny, z, colors[k++ % colors.length], 0.22);
    });
    eaves++;
  }

  // 大聖誕樹、禮物與一圈木屋攤位。
  const crowded = (x, y, r) => { let n = 0; for (const t of trees) if (Math.abs(t.x - x) < r && Math.abs(t.y - y) < r) n++; return n; };
  const tree = findPlaza({ half, picker, ground, inside, reserved, dry, onRoad, crowded, anchor });
  if (tree) {
    const { x, y, z, room } = tree, H = room >= 15 ? 24 : 17, R = H * 0.27, parts = [], place = (g, u, v, h, yaw = 0) => g.rotateY(yaw).translate(u, h, -v);
    parts.push(painted(place(new THREE.CylinderGeometry(R * 0.10, R * 0.13, H * 0.14, 8), 0, 0, H * 0.06), '#5b4030'), painted(place(new THREE.CylinderGeometry(R * 0.62, R * 0.70, 0.7, 20), 0, 0, 0.3), '#8f2a22'));
    // 一層層外張的枝葉，邊緣鋸齒交錯，不是光滑的圓錐。
    const tiers = 9;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers, r = R * (1 - t) ** 0.92 + 0.35, tall = Math.max(H * 0.10, r * 1.12), g = new THREE.ConeGeometry(r, tall, 22, 1, true), p = g.attributes.position;
      for (let j = 0; j < p.count; j++) if (p.getY(j) < 0) { const k = j % 23 % 22, m = k % 2 ? 1.06 : 0.84; p.setX(j, p.getX(j) * m); p.setZ(j, p.getZ(j) * m); p.setY(j, p.getY(j) - (k % 2 ? 0.45 : 0)); }
      g.computeVertexNormals();
      parts.push(painted(place(g, 0, 0, H * (0.11 + 0.80 * t) + tall / 2, i * 1.7), i % 2 ? '#1f4a2f' : '#27573a'));
    }
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, r = R * (0.92 + 0.32 * seed(i, 3, 1)), s = 0.7 + 0.8 * seed(i, 5, 2), u = r * Math.cos(a), v = r * Math.sin(a);
      parts.push(painted(place(new THREE.BoxGeometry(s, s * 0.8, s), u, v, s * 0.4, a), ['#b8322a', '#e9dfc8', '#2f6b4a', '#c9973a', '#3d5f8c'][i % 5]));
      parts.push(painted(place(new THREE.BoxGeometry(s * 1.03, s * 0.82, s * 0.18), u, v, s * 0.4, a), '#f1e3b4'));
    }
    const huts = room >= 15 ? 9 : 5, reach = room - 2.6, wood = ['#7a4d31', '#8a5a3a', '#6d4530'], cloth = ['#a8322a', '#2f5f47', '#d9cdb2'];
    for (let i = 0; i < huts; i++) {
      const a = (i + 0.5) * TAU / huts, u = reach * Math.cos(a), v = reach * Math.sin(a), yaw = a + Math.PI / 2, lift = ground(x + u, y + v) - z;
      parts.push(painted(place(new THREE.BoxGeometry(3.4, 2.3, 2.2), u, v, lift + 1.15, yaw), wood[i % 3]));
      const roof = new THREE.CylinderGeometry(0.02, 1.75, 1.25, 4, 1).rotateY(Math.PI / 4).scale(1.62, 1, 1.12);
      parts.push(painted(place(roof, u, v, lift + 2.9, yaw), cloth[i % 3]));
      // 屋簷前後各一排燈，櫃台朝向聖誕樹。
      for (const e of [-1.25, 1.25]) for (let k = -3; k <= 3; k++) bulb(x + u + Math.cos(a) * e - Math.sin(a) * k * 0.62, y + v + Math.sin(a) * e + Math.cos(a) * k * 0.62, z + lift + 2.2, WARM[0], 0.26, 0.15);
      halo(x + u * 0.86, y + v * 0.86, z + lift + 1.5, WARM[0], 6);
      if (i % 2 === 0) garland([x + u * 0.94, y + v * 0.94, z + lift + 3.3], [x + R * 0.5 * Math.cos(a), y + R * 0.5 * Math.sin(a), z + H * 0.55], 1.5, 0.7).forEach((p) => bulb(...p, WARM[0], 0.2));
    }
    // 兩個雪人。
    for (const [a, r] of [[0, reach * 0.86], [TAU * 3 / huts, reach * 0.84]]) {
      const u = r * Math.cos(a), v = r * Math.sin(a);
      for (const [s, h] of [[0.75, 0.6], [0.54, 1.6], [0.38, 2.36]]) parts.push(painted(place(new THREE.IcosahedronGeometry(s, 2), u, v, h), '#eef2f6'));
      parts.push(painted(place(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 10), u, v, 2.86), '#22262b'), painted(place(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 12), u, v, 2.66), '#22262b'), painted(place(new THREE.TorusGeometry(0.40, 0.10, 5, 12).rotateX(Math.PI / 2), u, v, 2.02), '#b8322a'));
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts), snowRule(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), 'SNOW_LEVEL', '0.66'));
    mesh.name = 'christmas-tree'; mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x * S, z * S, -y * S); mesh.scale.setScalar(S); group.add(mesh);
    const n = lowPower ? 320 : 760;
    for (let i = 0; i < n; i++) {
      const v = i / n, r = (R * (1 - v) ** 0.92 + 0.35) * 0.93, a = v * TAU * 13, wide = i % 6 === 0;
      bulb(x + r * Math.cos(a), y + r * Math.sin(a), z + H * (0.13 + 0.80 * v), wide ? MIXED[(i / 6) % MIXED.length] : WARM[0], wide ? 0.55 : 0.26, wide ? 0.25 : 0.7);
    }
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.55 : 1.35; star[i ? 'lineTo' : 'moveTo'](r * Math.cos(a), r * Math.sin(a)); }
    const top = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.35, bevelEnabled: false }).translate(0, 0, -0.17), snowRule(new THREE.MeshStandardMaterial({ color: '#e9b63f', emissive: '#ffc04a', roughness: 0.4 }), 'NO_SNOW'));
    top.name = 'christmas-star'; top.position.set(x * S, (z + H * 1.03) * S, -y * S); top.scale.setScalar(S); group.add(top);
    halo(x, y, z + H * 0.45, WARM[0], H * 1.5); halo(x, y, z + H * 1.03, [1, 0.80, 0.42], 7);
    tree.star = top;
  }

  // 燈泡與光暈共用一個著色器。燈泡小於像素時維持一個像素、改降透明度，遠看是一條柔和的光。
  const uniforms = { uNight: night, uClock: { value: 0 }, uView: { value: 900 }, uPower: { value: 1 } }, size = new THREE.Vector2();
  const points = (p, c, k, soft) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aColor', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(k, 3));
    const mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: soft ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: /* glsl */`
        attribute vec3 aColor, aInfo; uniform float uNight, uClock, uView; varying vec3 vColor; varying float vA, vAway;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          ${soft ? 'mv.xyz *= 1.0 - min(0.3, aInfo.x * 0.00055 / max(0.001, length(mv.xyz)));   // 移到樹冠前面，光暈才不會被葉子擋掉' : ''}
          float px = 0.5 * uView * projectionMatrix[1][1] / max(0.001, -mv.z), want = aInfo.x * 0.001 * px;
          float shine = 1.0 - aInfo.z * (0.5 + 0.5 * sin(uClock * (0.9 + 1.4 * aInfo.y) + aInfo.y * 40.0));
          vColor = aColor * shine;
          // 遠看時一顆顆燈泡小於像素，只會變成白點雜訊：把亮度交給光暈，整條街連成一條光帶。
          float away = 1.0 - smoothstep(1.8, 5.5, px * 0.001 * 900.0 / uView);
          vAway = away;
          ${soft ? 'gl_PointSize = min(want * mix(1.0, 1.9, away), 420.0); vA = uNight * smoothstep(1.0, 4.0, want) * mix(1.0, 5.0, away);'
        : 'float seen = max(want * mix(1.0, 1.7, uNight), mix(1.0, 1.8, uNight) * uView / 900.0); gl_PointSize = min(seen, 46.0); vA = mix(0.75, 1.0, uNight) * clamp(pow(want * 2.4 / seen, 0.7), 0.14, 1.0) * mix(1.0, 0.22, away * uNight);'}
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform float uNight, uPower; varying vec3 vColor; varying float vA, vAway;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;
          ${soft ? 'float a = pow(1.0 - d, 2.2) * 0.17 * vA * uPower; gl_FragColor = vec4(vColor * a, a);'
        : `float core = 1.0 - smoothstep(0.15, 0.55, d), a = (1.0 - smoothstep(0.45, 1.0, d)) * vA;
          vec3 lit = mix(vColor * 1.2, vColor + vec3(0.30, 0.22, 0.14), core * 0.6 * (1.0 - vAway)) * mix(1.0, 1.2, uNight) * mix(0.25, 1.0, uPower);
          gl_FragColor = vec4(lit, a);`}
        }`,
    }));
    mesh.name = soft ? 'festive-glow' : 'festive-bulbs'; mesh.frustumCulled = false; mesh.renderOrder = soft ? 5 : 4;
    mesh.onBeforeRender = (renderer) => { uniforms.uView.value = Math.max(1, renderer.getDrawingBufferSize(size).y); };
    group.add(mesh);
    return mesh;
  };
  if (pos.length) points(pos, col, info, false);
  const haze = glow.length ? points(glow.flatMap(([x, y, z]) => [x * S, z * S, -y * S]), glow.flatMap((g) => g[3]), glow.flatMap((g) => [g[4], 0, 0]), true) : null;
  let cable = null;
  if (wires.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    cable = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#2b2f33', transparent: true, opacity: 0.55 }));
    cable.name = 'festive-wires'; cable.frustumCulled = false; group.add(cable);
  }
  return {
    group, tree: tree && { x: tree.x, y: tree.y, z: tree.z, room: tree.room },
    counts: { bulbs: pos.length / 3, strings: spans.length, rows: rows.length, trees: lit, eaves, plaza: !!tree },
    update(seconds, distance, nightK, power = 1) {
      uniforms.uClock.value = seconds; uniforms.uPower.value = power;
      if (cable) cable.visible = distance < 0.55;
      if (haze) haze.visible = nightK > 0.02;
      if (tree?.star) { tree.star.material.emissiveIntensity = (0.25 + 1.6 * nightK) * power; }
    },
    dispose() { group.removeFromParent(); group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); },
  };
}
