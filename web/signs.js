import { attachCircuits, shopAt, switchSigns } from './shop-lighting.js';
// Projecting vertical shop signs, the most recognisable part of a Taiwanese street.
// Illustrative: placed by road class and building number, with unreadable strokes
// instead of lettering, so no real shop is named.
import * as THREE from 'three';
import { S } from './geometry.js';

const seed = (a, b, c = 0) => { const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return v - Math.floor(v); };
const PAINT = [[0xb5291f, 0xf5ead2], [0xf2efe6, 0xb5291f], [0xe2b23a, 0x7c1f18], [0x1f6f5a, 0xf5ead2], [0x1f4f86, 0xf2efe6], [0xf2efe6, 0x24508a], [0xd8661f, 0xfaf3e0]];
const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a / 2); };
// Schools, hospitals, offices of state and very large blocks carry no shop signs.
const shops = (b) => (!b.poi || b.poi === 'comm' || b.poi === 'life') && area(b.rings[0]) < 3000;
const SHOPS = { primary: 0.58, secondary: 0.62, tertiary: 0.56, unclassified: 0.2, residential: 0.14 };

export function projectingSigns({ signClock, blds = [], tops = [], picker, nearRoad, streetClear, inside = () => true, reserved = () => false, claimed = new Set(), lowPower = false }) {
  const group = new THREE.Group(), rows = [], counts = { signs: 0 };
  group.name = 'shop-signs';
  const none = { group, counts, update() {}, updateNight() {} };
  if (lowPower || !picker?.pick || !nearRoad) return none;
  const order = blds.map((b, i) => ({ b, i })).filter(({ b, i }) => !b.lm && !b.t && b.on === undefined && !(b.min_h > 0) && b.h >= 6.5 && Number.isFinite(tops[i]) && !claimed.has(i) && shops(b))
    .sort((p, q) => Math.hypot(...p.b.rings[0][0]) - Math.hypot(...q.b.rings[0][0]));
  for (const { b, i } of order) {
    if (counts.signs >= 900) break;
    const ring = b.rings[0], base = tops[i] - b.h;
    let turn = 0;
    ring.forEach(([x, y], k) => { const [u, v] = ring[(k + 1) % ring.length]; turn += x * v - u * y; });
    ring.forEach(([ax, ay], k) => {
      const [bx, by] = ring[(k + 1) % ring.length], L = Math.hypot(bx - ax, by - ay);
      if (L < 3.6 || L > 70) return;
      const dx = (bx - ax) / L, dy = (by - ay) / L, nx = turn > 0 ? dy : -dy, ny = turn > 0 ? -dx : dx;
      const road = nearRoad((ax + bx) / 2 + nx, (ay + by) / 2 + ny), chance = SHOPS[road?.road?.c ?? road?.c];
      if (!chance || road.distance - road.radius > 9) return;
      const bays = Math.max(1, Math.round(L / 4.4));
      for (let n = 0; n < bays; n++) {
        const key = Math.round(ax * 3 + n * 11), key2 = Math.round(ay * 3 + k);
        if (seed(key, key2, 1) > chance) continue;
        const along = Math.min(L - 0.5, Math.max(0.5, ((n + (seed(key, key2, 2) > 0.5 ? 0.92 : 0.08)) * L) / bays));
        const wide = 0.75 + seed(key, key2, 3) * 0.45, low = 3.7 + seed(key, key2, 4) * 0.8, tall = Math.min(1.7 + seed(key, key2, 5) * 3.6, b.h - low - 0.6);
        if (tall < 1.3) continue;
        const out = 0.22 + wide / 2, x = ax + dx * along + nx * out, y = ay + dy * along + ny * out, edge = out + wide / 2 + 0.2;
        const tx = ax + dx * along + nx * edge, ty = ay + dy * along + ny * edge;
        // Must face open air, stay off the carriageway and hang on this very wall.
        if (!inside(tx, ty, 0.6) || reserved(x, y) || !streetClear(tx, ty, -0.6) || picker.pick(tx, ty, 0) >= 0 || picker.pick(x, y, 0) >= 0 || picker.pick(ax + dx * along - nx * 0.3, ay + dy * along - ny * 0.3, 0) !== i) continue;
        const [board, ink] = PAINT[Math.floor(seed(key, key2, 6) * PAINT.length)], yaw = Math.atan2(ny, nx), z = base + low + tall / 2;
        const circuit=shopAt(b,x,y);
        rows.push({ circuit, x, y, z, yaw, w: wide, h: tall, d: 0.2, color: board, glow: 1 });
        const marks = Math.min(5, Math.max(2, Math.round(tall / 0.85))), step = tall / (marks + 0.4);
        for (let m = 0; m < marks; m++) rows.push({ circuit, x, y, z: base + low + tall - step * (m + 0.7), yaw, w: Math.min(wide * 0.56, step * 0.72), h: step * (0.42 + 0.24 * seed(key, m, 7)), d: 0.23, color: ink, glow: 0.6 });
        counts.signs++;
      }
    });
  }
  if (!rows.length) return none;
  const night = { value: 0 }, material = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSignNight = night;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSignNight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * uSignNight;');
    switchSigns(shader,signClock);
  };
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, rows.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), k = new THREE.Vector3(), color = new THREE.Color();
  rows.forEach((r, i) => {
    mesh.setMatrixAt(i, m.compose(p.set(r.x * S, r.z * S, -r.y * S), q.setFromAxisAngle(up, r.yaw), k.set(r.w * S, r.h * S, r.d * S)));
    mesh.setColorAt(i, color.set(r.color));
  });
  if(signClock)attachCircuits(mesh.geometry,Uint16Array.from(rows,r=>r.circuit));
  mesh.name = 'shop-sign-boards'; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
  group.add(mesh);
  return { group, counts, update: (distance) => { group.visible = distance < 1.1; }, updateNight: (value) => { night.value = Number(value) * 0.95; } };
}
