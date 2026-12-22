// Station street access: stairs cut into the pavement, building doorways, lifts.
// Positions and exit numbers come from the transit tile. The descent direction is
// mapped for some exits; elsewhere it follows the kerb and is only illustrative.
// Input is local east/north metres, output is Three units (x, height, -y).
import * as THREE from 'three';
import { S } from './geometry.js';

const MAX = 48;
const RISE = 0.3, TREAD = 0.5; // coarser than a real 17 cm step, so it still reads at model scale
const STONE = 0xcfcac0, STEEL = 0x7c868b, DARK = 0x2b3236, BLUE = 0x1f5f94;

export function stationEntrances({ points = [], picker, blds = [], below = [], lowPower, ground, inside, streetClear, nearRoad, wet = () => false }) {
  const group = new THREE.Group();
  group.name = 'station-access';
  const views = [], taken = [], clearings = [];
  const counts = { entrances: 0, stairs: 0, doorways: 0, gates: 0, lifts: 0 };
  const solids = [], panes = [], signs = [], pit = { p: [], c: [] }, cap = [];

  const open = (x, y, r, street = 0.25) => inside(x, y, r) && streetClear(x, y, street) && !(picker?.pick?.(x, y, 0) >= 0) && !wet(x, y)
    && Number.isFinite(ground(x, y));
  const frame = (x, y, a) => {
    const c = Math.cos(a), s = Math.sin(a);
    return { a, at: (u, v) => [x + c * u - s * v, y + s * u + c * v] };
  };
  // Every metre of the footprint must be clear pavement on nearly level ground.
  const plot = (f, u0, u1, half) => {
    let lo = Infinity, hi = -Infinity;
    const nu = Math.ceil((u1 - u0) / 1.1), nv = Math.max(2, Math.ceil((half * 2) / 1.1));
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const [x, y] = f.at(u0 + ((u1 - u0) * i) / nu, -half + (2 * half * j) / nv);
      if (!open(x, y, 0.3)) return null;
      const g = ground(x, y);
      lo = Math.min(lo, g); hi = Math.max(hi, g);
    }
    const [cx, cy] = f.at((u0 + u1) / 2, 0), r = Math.hypot(u1 - u0, half * 2) / 2;
    if (hi - lo > 1.1 || taken.some((q) => Math.hypot(q.x - cx, q.y - cy) < q.r + r - 0.6)) return null;
    return { lo, hi, x: cx, y: cy, r };
  };
  const box = (rows, f, u, v, z, su, sz, sv, color = STONE, pitch = 0) => {
    const [x, y] = f.at(u, v);
    rows.push({ x, y, z, yaw: f.a, pitch, su, sz, sv, color });
  };
  const vert = (f, u, v, z) => { const [x, y] = f.at(u, v); return [x * S, z * S, -y * S]; };
  const quad = (f, pts, shades, tint) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pit.p.push(...vert(f, ...pts[i]));
      pit.c.push(...tint.map((t) => t * shades[i]));
    }
  };
  const label = (f, u, v, z, w, h, text, back = false) => signs.push({ f, u, v, z, w, h, text, back });

  function stairs(p, f, site, L, half, lifted) {
    const top = site.hi + 0.28, depth = (z) => Math.max(0.12, 1 - (top - z) / 5) ** 1.5;
    const n = Math.floor(L / TREAD), wall = [0.72, 0.71, 0.67], step = [0.8, 0.78, 0.73];
    for (let i = 0; i < n; i++) {
      const u = i * TREAD, z = top - i * RISE, d = z - RISE, s = depth(z), t = depth(d);
      quad(f, [[u, half, z], [u, -half, z], [u, -half, d], [u, half, d]], [s, s, t, t].map((q) => q * 0.42), step);
      quad(f, [[u, half, d], [u, -half, d], [u + TREAD - 0.09, -half, d], [u + TREAD - 0.09, half, d]], [t, t, t, t], step);
      quad(f, [[u + TREAD - 0.09, half, d], [u + TREAD - 0.09, -half, d], [u + TREAD, -half, d], [u + TREAD, half, d]], [t, t, t, t], [0.62, 0.5, 0.2]);
      for (const side of [-1, 1]) {
        const v = side * half;
        quad(f, [[u, v, top], [u + TREAD, v, top], [u + TREAD, v, d], [u, v, d]], [1 - 0.07 * i * TREAD, 1 - 0.07 * (i + 1) * TREAD, t * 0.7, t * 0.7].map((q) => q * (side < 0 ? 0.86 : 0.7)), wall);
      }
    }
    const end = n * TREAD, bottom = top - n * RISE;
    quad(f, [[end, half, top], [end, -half, top], [end, -half, bottom], [end, half, bottom]], [0.34, 0.34, 0.03, 0.03], wall);
    // The lid writes depth only, so the ground behind it never covers the stairwell.
    for (const [u, v] of [[0, half], [0, -half], [end, -half], [0, half], [end, -half], [end, half]]) cap.push(...vert(f, u, v, top));

    const low = site.lo - 0.35, high = top + 0.92;
    for (const side of [-1, 1]) {
      box(solids, f, end / 2, side * (half + 0.13), (low + high) / 2, end + 0.3, high - low, 0.24);
      box(solids, f, end / 2, side * (half + 0.13), high + 0.07, end + 0.34, 0.08, 0.1, STEEL);
      box(solids, f, end / 2 - 0.2, side * (half - 0.12), top + 0.3 - (end * RISE) / TREAD / 2, Math.hypot(end, (end * RISE) / TREAD), 0.07, 0.07, STEEL, -Math.atan2(RISE, TREAD));
    }
    box(solids, f, end + 0.14, 0, (low + high) / 2, 0.24, high - low, half * 2 + 0.5);
    // Flood sill: two low steps up from the pavement.
    box(solids, f, -0.45, 0, (low + top) / 2, 0.9, top - low, half * 2 + 0.5);
    box(solids, f, -1.05, 0, (low + top - 0.14) / 2, 0.4, top - 0.14 - low, half * 2 + 0.2, 0xb9b4aa);
    if (p.form === 'escalator') for (const v of [0, half - 0.35]) for (let i = 1; i < n; i++) {
      const u = i * TREAD, z = top - i * RISE, a = depth(z), b = depth(z - RISE);
      for (const w of [v - 0.07, v + 0.07]) quad(f, [[u, w, z + 0.45], [u + TREAD, w, z - RISE + 0.45], [u + TREAD, w, z - RISE * 2], [u, w, z - RISE]], [a, b, b, a], [0.3, 0.33, 0.35]);
      quad(f, [[u, v + 0.07, z + 0.45], [u, v - 0.07, z + 0.45], [u + TREAD, v - 0.07, z - RISE + 0.45], [u + TREAD, v + 0.07, z - RISE + 0.45]], [a, a, b, b], [0.16, 0.17, 0.18]);
    }
    if (lifted) {
      const roof = top + 3.05;
      for (const side of [-1, 1]) for (const u of [0.1, end / 2, end]) box(solids, f, u, side * (half + 0.13), (top + roof) / 2, 0.13, roof - top, 0.13, STEEL);
      box(panes, f, end / 2 - 0.25, 0, roof + 0.05, end + 1.3, 0.07, half * 2 + 1);
      for (const side of [-1, 1]) {
        box(solids, f, end / 2 - 0.25, side * (half + 0.42), roof, end + 1.3, 0.16, 0.13, STEEL);
        box(panes, f, end * 0.62, side * (half + 0.13), (high + roof) / 2, end * 0.72, roof - high - 0.2, 0.05);
      }
      for (let u = -0.8; u < end + 0.4; u += (end + 1.1) / 4) box(solids, f, u, 0, roof, 0.1, 0.14, half * 2 + 0.9, STEEL);
      box(solids, f, -0.86, 0, roof - 0.12, 0.12, 0.56, half * 2 + 0.9, DARK);
      label(f, -0.93, 0, roof - 0.12, 1.5, 0.5, p.ref);
    }
    const v = -(half + 0.55), base = ground(...f.at(-0.7, v));
    if (open(...f.at(-0.7, v), 0.2)) {
      box(solids, f, -0.7, v, base + 1.6, 0.13, 3.2, 0.13, DARK);
      box(solids, f, -0.7, v, base + 3.1, 0.14, 0.82, 0.96, BLUE);
      label(f, -0.78, v, base + 3.1, 0.9, 0.45, p.ref);
      label(f, -0.62, v, base + 3.1, 0.9, 0.45, p.ref, true);
    }
    counts.stairs++;
    return { z: top + 0.4, dist: 0.026, el: 47 };
  }

  function place(p) {
    const road = nearRoad(p.x, p.y), kerb = road?.yaw ?? 0;
    let angles;
    if (Number.isFinite(p.dir)) angles = [p.dir, p.dir + 0.2, p.dir - 0.2];
    else {
      // Along the pavement first, and of the two ways the one nearer the tunnel.
      let near = null, best = 160;
      for (const [x, y] of below) { const d = Math.hypot(x - p.x, y - p.y); if (d < best && d > 4) { best = d; near = [x - p.x, y - p.y]; } }
      const pull = (a) => (near ? Math.cos(a) * near[0] + Math.sin(a) * near[1] : 0);
      angles = [kerb, kerb + Math.PI].sort((a, b) => pull(b) - pull(a));
      angles.push(...[kerb + Math.PI / 2, kerb - Math.PI / 2].sort((a, b) => pull(b) - pull(a)));
    }
    for (const [L, half] of [[8.5, 1.6], [7, 1.4], [6, 1.15], [5, 0.95]]) for (const a of angles) for (const v of [0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6]) for (const u of [0, -2.5, 2]) {
      const f0 = frame(p.x, p.y, a), f = frame(...f0.at(u, v), a);
      const site = plot(f, -1.3, L + 0.4, half + 0.35);
      if (!site) continue;
      taken.push(site);
      clearings.push({ pts: [f.at(-1.5, 0), f.at(L, 0)], width: half * 2 + 2 });
      return { ...stairs(p, f, site, L, half, true), a, x: f.at(1.5, 0)[0], y: f.at(1.5, 0)[1] };
    }
    return null;
  }

  // Exits inside or against a building: a lit doorway on the wall that faces the street.
  function doorway(p) {
    let hit = null;
    const ids = new Set();
    for (const r of [0, 3, 6, 9]) for (let k = 0; k < (r ? 12 : 1); k++) {
      const id = picker?.pick?.(p.x + r * Math.cos((k * Math.PI) / 6), p.y + r * Math.sin((k * Math.PI) / 6), 0);
      if (id >= 0) ids.add(id);
    }
    for (const id of ids) {
      const ring = blds[id]?.rings?.[0];
      if (!ring || blds[id].min_h > 1 || blds[id].h < 2.6) continue;
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, by - ay);
        if (len < 2.6) continue;
        const w = Math.min(3.4, len - 0.4), t = Math.max(w / 2 / len, Math.min(1 - w / 2 / len, ((p.x - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / len ** 2));
        const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, d = Math.hypot(x - p.x, y - p.y);
        for (const side of [-1, 1]) {
          const nx = (-(by - ay) / len) * side, ny = ((bx - ax) / len) * side;
          if (![-0.45, 0, 0.45].every((k) => open(x + nx * 1.1 + ((bx - ax) / len) * k * w, y + ny * 1.1 + ((by - ay) / len) * k * w, 0.3, 0))) continue;
          const road = nearRoad(x + nx * 2, y + ny * 2), score = d + Math.min(30, road?.distance ?? 30) * 0.35;
          if (d < 14 && (!hit || score < hit.score)) hit = { score, x, y, w, a: Math.atan2(-ny, -nx), h: blds[id].h };
        }
      }
    }
    if (!hit || taken.some((q) => Math.hypot(q.x - hit.x, q.y - hit.y) < q.r + 1.6)) return null;
    taken.push({ x: hit.x, y: hit.y, r: 1.6 });
    const f = frame(hit.x, hit.y, hit.a), z = ground(...f.at(-1.1, 0)), H = Math.min(2.9, hit.h - 0.3), w = hit.w;
    box(solids, f, -0.12, 0, z + H / 2, 0.24, H, w - 0.3, DARK);
    // Treads seen through the opening, fading with depth.
    if (p.under) for (let i = 0; i < 7; i++) {
      const s = 0.72 * 0.7 ** i, zz = z + 0.12 + i * 0.16;
      quad(f, [[-0.27, w / 2 - 0.35, zz + 0.15], [-0.27, -w / 2 + 0.35, zz + 0.15], [-0.27, -w / 2 + 0.35, zz], [-0.27, w / 2 - 0.35, zz]], [s, s, s * 0.6, s * 0.6], [0.9, 0.87, 0.8]);
    }
    for (const side of [-1, 1]) box(solids, f, -0.2, side * (w / 2 - 0.08), z + H / 2, 0.4, H, 0.18, STEEL);
    box(solids, f, -0.55, 0, z + H + 0.02, 1.1, 0.14, w + 0.2, STEEL);
    box(solids, f, -1.06, 0, z + H + 0.3, 0.14, 0.62, w - 0.2, DARK);
    label(f, -1.17, 0, z + H + 0.3, 1.5, 0.54, p.ref);
    counts.doorways++;
    return { x: hit.x, y: hit.y, z: z + 1.5, a: hit.a, dist: 0.019 };
  }

  // Elevated stations and tight pavements: a canopy with its number, no invented stairwell.
  function gate(p) {
    const kerb = nearRoad(p.x, p.y)?.yaw ?? 0;
    for (const a of [p.dir ?? kerb, kerb, kerb + Math.PI / 2]) for (const v of [0, 1.5, -1.5, 3, -3]) {
      const f = frame(...frame(p.x, p.y, a).at(0, v), a), site = plot(f, -1, 1, 1.3);
      if (!site) continue;
      taken.push(site);
      for (const u of [-0.9, 0.9]) for (const s of [-1.2, 1.2]) box(solids, f, u, s, (site.lo + site.hi + 2.7) / 2, 0.13, site.hi + 2.7 - site.lo, 0.13, STEEL);
      box(solids, f, 0, 0, site.hi + 2.75, 2.5, 0.14, 3, STEEL);
      box(solids, f, -1.2, 0, site.hi + 2.5, 0.1, 0.5, 2.9, DARK);
      box(solids, f, 1.2, 0, site.hi + 2.5, 0.1, 0.5, 2.9, DARK);
      label(f, -1.26, 0, site.hi + 2.5, 1.35, 0.45, p.ref);
      label(f, 1.26, 0, site.hi + 2.5, 1.35, 0.45, p.ref, true);
      counts.gates++;
      return { x: site.x, y: site.y, z: site.hi + 1.4, a, dist: 0.019 };
    }
    return null;
  }

  function lift(p) {
    const kerb = nearRoad(p.x, p.y)?.yaw ?? 0;
    for (const r of [0, 1.5, 3]) for (let k = 0; k < (r ? 8 : 1); k++) {
      const f = frame(p.x + r * Math.cos((k * Math.PI) / 4), p.y + r * Math.sin((k * Math.PI) / 4), kerb), site = plot(f, -1.9, 1.2, 1.2);
      if (!site) continue;
      taken.push(site);
      const z = site.hi, h = 3.1;
      box(solids, f, 0, 0, (site.lo - 0.2 + z + 0.15) / 2, 2.4, z + 0.35 - site.lo, 2.4);
      for (const u of [-1.05, 1.05]) for (const v of [-1.05, 1.05]) box(solids, f, u, v, z + h / 2, 0.13, h, 0.13, STEEL);
      box(panes, f, 0.98, 0, z + h / 2, 0.05, h - 0.3, 2);
      for (const v of [-0.98, 0.98]) box(panes, f, 0, v, z + h / 2, 2, h - 0.3, 0.05);
      box(solids, f, 0.1, 0, z + 1.25, 1.5, 2.2, 1.5, 0x9aa3a6);
      box(solids, f, -0.98, 0, z + 1.25, 0.1, 2.2, 1.15, DARK);
      box(solids, f, -0.1, 0, z + h + 0.08, 2.75, 0.17, 2.6, STEEL);
      box(solids, f, -1.05, 0, z + 2.68, 0.1, 0.5, 2.1, BLUE);
      label(f, -1.12, 0, z + 2.68, 1.2, 0.42, 'lift');
      counts.lifts++;
      views.push({ label: '車站電梯', x: site.x, y: site.y, z: z + 1.5, az: facing(kerb), dist: 0.019 });
      return;
    }
  }
  const facing = (a) => (Math.atan2(-Math.cos(a), -Math.sin(a)) * 180) / Math.PI + 24;

  const near = (kind) => points.filter((p) => p?.kind === kind && Number.isFinite(p.x) && Number.isFinite(p.y))
    .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)).slice(0, lowPower ? 12 : MAX);
  // Mapped directions claim their pavement before the estimated ones.
  const underpasses = near('underpass').map((p) => ({ ...p, ref: 'under', under: 1 }));
  for (const p of [...near('entrance'), ...underpasses].sort((a, b) => Number.isFinite(b.dir) - Number.isFinite(a.dir))) {
    const housed = picker?.pick?.(p.x, p.y, 0) >= 0;
    const made = (p.under && !housed && place(p)) || doorway(p) || (p.under && place(p)) || gate(p);
    if (!made) continue;
    counts.entrances++;
    views.push({ label: p.ref === 'under' ? '人行地下道' : p.ref ? `車站出口 ${p.ref}` : '車站出口', x: made.x, y: made.y, z: made.z, az: facing(made.a), dist: made.dist, el: made.el });
  }
  if (!lowPower) near('lift').forEach(lift);

  const place3 = (rows, material, name) => {
    if (!rows.length) return;
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, rows.length), m = new THREE.Matrix4(), color = new THREE.Color();
    rows.forEach((r, i) => {
      m.compose(new THREE.Vector3(r.x * S, r.z * S, -r.y * S), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r.yaw, r.pitch, 'YXZ')),
        new THREE.Vector3(r.su * S, r.sz * S, r.sv * S));
      mesh.setMatrixAt(i, m);
      if (material.transparent !== true) mesh.setColorAt(i, color.set(r.color));
    });
    mesh.name = name; mesh.frustumCulled = false;
    mesh.castShadow = material.transparent !== true; mesh.receiveShadow = true;
    group.add(mesh);
  };
  place3(solids, new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.08 }), 'access-frames');
  place3(panes, new THREE.MeshLambertMaterial({ color: 0xb9d2d6, transparent: true, opacity: 0.3, depthWrite: false }), 'access-glass');
  const mesh = (positions, material, name, order) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const o = new THREE.Mesh(g, material);
    o.name = name; o.renderOrder = order; o.frustumCulled = false;
    group.add(o);
    return o;
  };
  let day, night;
  if (pit.p.length) {
    day = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    night = day.clone();
    const o = mesh(pit.p, day, 'access-stairs', -3);
    o.geometry.setAttribute('color', new THREE.Float32BufferAttribute(pit.c, 3));
    if (cap.length) mesh(cap, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }), 'access-lid', -2);
  }
  const face = signFaces(signs);
  if (face) group.add(face);
  const updateNight = (value) => {
    const o = group.getObjectByName('access-stairs');
    if (o) {
      night.color.copy(day.color).multiply(new THREE.Color(0.62, 0.52, 0.38));
      o.material = value > 0.5 ? night : day;
    }
    if (face) face.material.emissiveIntensity = 0.85 * Number(value);
  };
  return { group, counts, views, clearings, taken, updateNight };
}

// One shared canvas holds every exit number in view.
function signFaces(signs) {
  if (!signs.length || typeof document === 'undefined') return null;
  const texts = [...new Set(signs.map((s) => s.text || ''))].slice(0, 64), canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 512;
  const g = canvas.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const font = (px) => `700 ${px}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`;
  texts.forEach((t, i) => {
    const x = (i % 8) * 128, y = (i >> 3) * 64;
    g.fillStyle = t === 'lift' || t === 'under' ? '#1f5f94' : '#20262a'; g.fillRect(x, y, 128, 64);
    if (t && t !== 'lift' && t !== 'under') {
      g.fillStyle = '#f2c230'; g.fillRect(x + 5, y + 5, 54, 54);
      g.fillStyle = '#15191b'; g.font = font(t.length > 2 ? 24 : t.length > 1 ? 34 : 46); g.fillText(t, x + 32, y + 34);
      g.fillStyle = '#fff'; g.font = font(28); g.fillText('出口', x + 93, y + 34);
    } else { g.fillStyle = '#fff'; g.font = font(38); g.fillText(t === 'under' ? '地下道' : t ? '電梯' : '出口', x + 64, y + 34); }
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const pos = [], uv = [], nor = [];
  for (const { f, u, v, z, w, h, text, back } of signs) {
    const i = texts.indexOf(text || '');
    if (i < 0) continue;
    const s = back ? -1 : 1, x0 = (i % 8) / 8, y1 = 1 - (i >> 3) / 8;
    // Facing the approach, the reader's right is the frame's -v side.
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const [x, y] = f.at(u, v + s * (0.5 - a) * w);
      pos.push(x * S, (z + (b - 0.5) * h) * S, -y * S);
      uv.push(x0 + a / 8, y1 - (1 - b) / 8);
      nor.push(-s * Math.cos(f.a), 0, s * Math.sin(f.a));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const face = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0, roughness: 0.6 }));
  face.name = 'access-signs'; face.frustumCulled = false;
  return face;
}
