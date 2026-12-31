// Plant on large flat roofs: air handlers, vents, skylight strips and solar arrays.
// Illustrative only: chosen by building number, size and height, not surveyed.
import * as THREE from 'three';
import { S, pointInPoly } from './geometry.js';

const seed = (a, b, c = 0) => { const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return v - Math.floor(v); };
const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a / 2); };

export function rooftops({ roofSeeds, blds = [], tops = [], tanks = [], inside = () => true, reserved = () => false, lowPower = false }) {
  const group = new THREE.Group();
  group.name = 'rooftops';
  const limit = lowPower ? 0.3 : 1, boxes = [], panels = [], counts = { roofs: 0, units: 0, panels: 0 };
  const onTop = new Map();
  const occupy = (id, x0, y0, x1, y1) => { if (!onTop.has(id)) onTop.set(id, []); onTop.get(id).push([x0, y0, x1, y1]); };
  for (const b of blds) if (b.on !== undefined) { const xs = b.rings[0].map((p) => p[0]), ys = b.rings[0].map((p) => p[1]); occupy(b.on, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)); }
  for (const [x, y, r, , host] of tanks) occupy(host, x - r, y - r, x + r, y + r);
  const roofs = [];
  blds.forEach((b, id) => {
    if (b.t || b.lm || b.on !== undefined || !b.rings?.[0]?.length || !Number.isFinite(tops[id])) return;
    const area = ringArea(b.rings[0]);
    if (area >= 320) roofs.push({ b, id, area, d: Math.hypot(...b.rings[0][0]) });
  });
  roofs.sort((p, q) => p.d - q.d);
  for (const { b, id, area } of roofs) {
    if (boxes.length > 2600 * limit) break;
    const ring = b.rings[0];
    let len = 0, yaw = 0;
    ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length], d = Math.hypot(u - x, v - y); if (d > len) { len = d; yaw = Math.atan2(v - y, u - x); } });
    const c = Math.cos(yaw), s = Math.sin(yaw), U = ring.map(([x, y]) => x * c + y * s), V = ring.map(([x, y]) => -x * s + y * c);
    const u0 = Math.min(...U), u1 = Math.max(...U), v0 = Math.min(...V), v1 = Math.max(...V), um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    const z = tops[id], busy = onTop.get(id) || [], placed = [];
    // The lift house that tall blocks already carry sits around the middle.
    const core = b.h >= 24 ? [(u1 - u0) * 0.27, (v1 - v0) * 0.27] : null;
    const free = (u, v, w, d) => {
      if (core && Math.abs(u - um) < core[0] + w / 2 && Math.abs(v - vm) < core[1] + d / 2) return false;
      if (placed.some((p) => Math.abs(p[0] - u) < (p[2] + w) / 2 + 0.5 && Math.abs(p[1] - v) < (p[3] + d) / 2 + 0.5)) return false;
      const a = w / 2 + 1.1, e = d / 2 + 1.1;
      return [[0, 0], [a, e], [a, -e], [-a, e], [-a, -e], [a, 0], [-a, 0], [0, e], [0, -e]].every(([p, q]) => {
        const x = (u + p) * c - (v + q) * s, y = (u + p) * s + (v + q) * c;
        return pointInPoly(x, y, b.rings) && !busy.some((r) => x > r[0] - 0.6 && x < r[2] + 0.6 && y > r[1] - 0.6 && y < r[3] + 0.6) && inside(x, y, 1) && !reserved(x, y);
      });
    };
    const put = (rows, u, v, w, d, h, color, lift = 0, tilt = 0) => {
      if (!free(u, v, w, d)) return false;
      rows.push({ x: u * c - v * s, y: u * s + v * c, z: z + lift + h / 2, yaw, w, d, h, color, tilt });
      placed.push([u, v, w, d]);
      return true;
    };
    const key = roofSeeds?.get(b) ?? id;
    const hall = b.h < 15 && area > 700, pick = seed(key, 3, 1);
    if (hall && pick < 0.12) {
      // Solar arrays in rows with service aisles, on part of the roof.
      const from = seed(key, 5) * 0.25, to = 0.65 + seed(key, 6) * 0.35;
      let n = 0;
      for (let v = v0 + 2.6; v < v1 - 2 && n < 150; v += 3) for (let u = u0 + 4.4; u < u1 - 4 && n < 150; u += Math.floor((u - u0) / 6.3) % 5 === 4 ? 9 : 6.3) {
        const t = (u - u0) / (u1 - u0);
        if (t >= from && t <= to && panels.length < 2600 * limit && put(panels, u, v, 6, 2.1, 0.07, 0x223247, 0.42, 0.16)) n++;
      }
    } else if (hall && pick < 0.72) {
      // Translucent strips and turbine vents along profiled sheeting.
      for (let u = u0 + 6; u < u1 - 5; u += 9) {
        put(boxes, u, vm - (v1 - v0) * 0.24, 1.1, (v1 - v0) * 0.36, 0.09, 0xcfe0df);
        put(boxes, u, vm + (v1 - v0) * 0.24, 1.1, (v1 - v0) * 0.36, 0.09, 0xcfe0df);
        put(boxes, u + 4.5, vm, 0.8, 0.8, 0.9, 0xa9b0b0);
      }
    }
    if (!hall || pick >= 0.72) {
      // Air handlers stand in short rows; larger roofs carry more rows.
      const rows = Math.min(7, Math.max(1, Math.round(area / 420)));
      for (let k = 0; k < rows; k++) {
        const u = u0 + (0.12 + 0.76 * seed(key, k, 7)) * (u1 - u0), v = v0 + (0.12 + 0.76 * seed(key, k, 8)) * (v1 - v0), big = seed(key, k, 9) > 0.55;
        const [w, d, h] = big ? [3.4, 2.1, 1.9] : [1.5, 1, 1.3], many = 2 + Math.floor(seed(key, k, 10) * 3);
        for (let i = 0; i < many; i++) if (put(boxes, u + i * (w + 0.7), v, w, d, h, big ? 0xb9bcb6 : 0xcac9c0, 0.15)) boxes.push({ ...boxes.at(-1), z: z + h + 0.21, w: w * 0.62, d: d * 0.62, h: 0.12, color: 0x5a605f });
        if (big && seed(key, k, 11) > 0.4) put(boxes, u + many * 1.4, v + 2.6, many * 3, 0.55, 0.5, 0xa7aba8, 0.3);
      }
    }
    if (placed.length) counts.roofs++;
  }
  const batch = (rows, name, rough, metal) => {
    if (!rows.length) return;
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal }), rows.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), k = new THREE.Vector3(), color = new THREE.Color();
    rows.forEach((r, i) => {
      mesh.setMatrixAt(i, m.compose(p.set(r.x * S, r.z * S, -r.y * S), q.setFromEuler(e.set(r.tilt || 0, r.yaw, 0, 'YXZ')), k.set(r.w * S, r.h * S, r.d * S)));
      mesh.setColorAt(i, color.set(r.color));
    });
    mesh.name = name; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
    group.add(mesh);
  };
  batch(boxes, 'roof-plant', 0.8, 0.05);
  batch(panels, 'roof-solar', 0.35, 0.2);
  counts.units = boxes.length; counts.panels = panels.length;
  return { group, counts, update: (distance) => { group.visible = distance < 1.6; } };
}
