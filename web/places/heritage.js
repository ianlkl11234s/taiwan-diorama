// Landmarks placed on measured outlines. x is east and z is south, in metres
// from the site centre. Only buildings that overlap an outline are replaced.
import * as T from 'three';
import { bake, shapes } from './shapes.js';

const brick = 0x9a4b38, paleBrick = 0xb0644c, stone = 0xb9ae98, tile = 0x4d4b49, plaster = 0xe6dfd0, dark = 0x3d3a37, amber = 0xffdb92;

const contains = ([x, y], ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside;
  }
  return inside;
};

// Share of a building that lies on the replaced outlines.
export function overlap(ring, outlines) {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const w = Math.min(...xs), n = Math.min(...zs), dx = Math.max(...xs) - w, dz = Math.max(...zs) - n;
  let all = 0, hit = 0;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    const p = [w + (dx * (i + 0.5)) / 9, n + (dz * (j + 0.5)) / 9];
    if (!contains(p, ring)) continue;
    all++;
    if (outlines.some((o) => contains(p, o))) hit++;
  }
  return all ? hit / all : 0;
}

// Rectangle centred at x, z and turned by a (three.js y rotation).
const turn = (x, z, a) => (u, v) => [x + u * Math.cos(a) + v * Math.sin(a), z - u * Math.sin(a) + v * Math.cos(a)];
const rect = (x, z, w, d, a = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => turn(x, z, a)((u * w) / 2, (v * d) / 2));

// The same drawing helpers inside a turned local frame.
function frame(s, x, z, a) {
  const at = turn(x, z, a), p3 = ([u, y, v]) => { const [X, Z] = at(u, v); return [X, y, Z]; };
  const f = {
    box(c, u, y, v, w, h, d) { const [X, Z] = at(u, v), m = s.box(c, X, y, Z, w, h, d); m.rotation.y = a; return m; },
    cyl(c, u, y, v, ...rest) { const [X, Z] = at(u, v), m = s.cyl(c, X, y, Z, ...rest); m.rotation.y = a; return m; },
    rod: (c, p, q, r) => s.rod(c, p3(p), p3(q), r),
    face: (c, ...ps) => s.face(c, ...ps.map(p3)),
    // Pitched roof, ridge along u. `hip` pulls the ridge ends in; `sweep` lifts them.
    roof(c, u, y, v, w, d, rise, { hip = 0, sweep = 0, wall = c } = {}) {
      const n = sweep ? 6 : 1, up = (t) => sweep * Math.abs(2 * t - 1) ** 2.4;
      for (let i = 0; i < n; i++) {
        const [t, q] = [i / n, (i + 1) / n];
        const e = (k, side) => [u + (k - 0.5) * w, y + up(k) * 0.45, v + (side * d) / 2];
        const r = (k) => [u + (k - 0.5) * (w - 2 * hip), y + rise + up(k), v];
        for (const side of [-1, 1]) f.face(c, e(t, side), e(q, side), r(q), r(t));
        if (sweep) f.rod(plaster, r(t), r(q), 0.17);
      }
      for (const k of [0, 1]) f.face(hip ? c : wall, [u + (k - 0.5) * w, y + up(k) * 0.45, v - d / 2], [u + (k - 0.5) * w, y + up(k) * 0.45, v + d / 2], [u + (k - 0.5) * (w - 2 * hip), y + rise + up(k), v]);
    },
  };
  return f;
}

const slab = (s, c, ring, y, h) => {
  const g = new T.ExtrudeGeometry(new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z))), { depth: h, bevelEnabled: false });
  return s.mesh(g.rotateX(-Math.PI / 2), c, 0, y, 0);
};
const edge = (s, c, ring, y, h, t) => ring.forEach(([x, z], i) => {
  const [X, Z] = ring[(i + 1) % ring.length], l = Math.hypot(X - x, Z - z);
  s.box(c, (x + X) / 2, y + h / 2, (z + Z) / 2, l + t, h, t).rotation.y = Math.atan2(z - Z, X - x);
});

function place({ index, center, offset = [0, 0], span, outlines, reach = 2, level = true, share = 0.35, build }) {
  return {
    index, center, offset, span, radius: 0, outlines, reach, level,
    omit: (ring) => overlap(ring, outlines) > share,
    create({ night = false, ground } = {}) {
      const group = new T.Group();
      build(shapes(group, night), night, ground || (() => 0));
      return { group: bake(group), seek() {} };
    },
  };
}

// Deyue Tower, 11.26 m, on its own 3.7 x 4 m outline.
const deyueAt = [-4.9, 2, -0.165];
function deyue(s) {
  const f = frame(s, ...deyueAt), wall = 0xa9958f, trim = 0xe0d6c4, red = 0xb4705c;
  f.box(trim, 0, 0.6, 0, 4.1, 1.2, 4.3);
  f.box(wall, 0, 4.6, 0, 3.75, 6.8, 3.95);
  f.box(trim, 0, 6.2, 0, 3.9, 0.22, 4.1);
  f.box(wall, 0, 8.4, 0, 3.6, 1.2, 3.8);
  for (let i = 0; i < 4; i++) f.box(i % 2 ? wall : trim, 0, 9.05 + i * 0.2, 0, 3.8 + i * 0.32, 0.2, 4 + i * 0.32);
  f.box(dark, 0, 9.95, 0, 4.4, 0.3, 4.6);
  for (const [w, d] of [[4.9, 3.3], [3.1, 5.1]]) f.box(0xb8ad9c, 0, 10.2, 0, w, 0.8, d);
  for (const q of [-1, 1]) for (const k of [-1.2, 0, 1.2]) {
    f.box(trim, q * 2.35, 10.93, k, 0.3, 0.66, 0.62);
    f.box(trim, k, 10.93, q * 2.45, 0.62, 0.66, 0.3);
  }
  for (const y of [3.6, 5.3, 7.5]) for (const q of [-1, 1]) {
    f.box(dark, 0, y, q * 1.99, 0.5, 0.62, 0.06);
    f.box(red, 0, y + 0.5, q * 2, 1.05, 0.16, 0.12);
    f.box(dark, q * 1.89, y, 0, 0.06, 0.62, 0.5);
    f.box(red, q * 1.9, y + 0.5, 0, 0.12, 0.16, 1.05);
  }
}

// Chen Clan Shrine: two halls and paired side wings around paved courts.
const chenAt = [2.5, -17, -0.2];
function chen(s, night) {
  const f = frame(s, ...chenAt);
  f.box(stone, 0, 0.2, 0, 15.6, 0.4, 35);
  f.box(0xa59c8b, 0, 0.1, 24, 13.6, 0.2, 13);
  for (const u of [-6.8, 6.8]) f.box(paleBrick, u, 0.75, 24.5, 0.35, 1.5, 12.5);
  const hall = (v, d, h, rise) => {
    f.box(brick, 0, 0.4 + h / 2, v, 9, h, d - 1.6);
    f.roof(tile, 0, 0.4 + h, v, 9.8, d + 0.6, rise, { sweep: 1.5, wall: plaster });
    for (const q of [-1, 1]) {
      f.box(brick, q * 6, 0.4 + h * 0.42, v, 3, h * 0.84, d - 1.4);
      f.box(stone, q * 6, 0.95, v, 3.08, 1.1, d - 1.3);
      f.roof(tile, q * 6, 0.4 + h * 0.84, v, 3.5, d, rise * 0.8, { sweep: 0.7, wall: plaster });
    }
  };
  hall(14.2, 6, 4.2, 1.9);
  hall(-4.5, 11, 5, 2.7);
  hall(-15, 4, 3.6, 1.3);
  for (const q of [-1, 1]) for (const [v, d] of [[6, 10], [-11.5, 3]]) {
    f.box(brick, q * 5.9, 1.9, v, 3, 3, d);
    f.box(tile, q * 5.9, 3.55, v, 3.7, 0.3, d);
  }
  // Recessed entrance with four stone columns, and barred windows beside it.
  f.box(0x6d3a2c, 0, 2.2, 16.45, 8.4, 3.2, 0.12);
  for (const u of [-2.75, 2.75]) {
    f.box(night ? amber : dark, u, 2.6, 16.53, 1.5, 1.5, 0.06);
    for (let i = -3; i <= 3; i++) f.box(0x7c3327, u + i * 0.22, 2.6, 16.58, 0.07, 1.5, 0.05);
  }
  f.box(0x7c3327, 0, 1.9, 16.53, 1.7, 2.7, 0.08);
  for (const u of [-4, -1.5, 1.5, 4]) f.cyl(stone, u, 2.5, 17.1, 0.2, 4.2, 8);
  for (const q of [-1, 1]) {
    f.box(stone, q * 6, 2.5, 16.5, 1.5, 1.5, 0.1);
    for (let i = -2; i <= 2; i++) f.box(dark, q * 6 + i * 0.26, 2.5, 16.56, 0.1, 1.3, 0.06);
  }
}

// Longteng Bridge. The northern axis follows the aerial photograph. The number
// and shape of surviving piers are indicative, since trees hide most of them.
const ruins = [
  { at: [4, -3, 0.83], piers: [-15, -4, 7, 18], arches: [0, 1, 2], top: 15 },
  { at: [-88, 76, 0.7], piers: [-17, -6, 5, 16], arches: [], top: 13 },
];
function longteng(s, night, ground) {
  for (const { at, piers, arches, top } of ruins) {
    const f = frame(s, ...at), spot = turn(...at);
    const low = piers.map((u) => ground(...spot(u, 0))), crown = Math.max(...low) + top;
    piers.forEach((u, i) => {
      const base = low[i] - 3, lost = arches.length ? 0 : [2.5, 0.5, 1.2, 4][i], h = crown - 4.6 - lost - base;
      f.box(brick, u, base + h / 2, 0, 2.7, h, 5);
      f.box(stone, u, base + h - 0.3, 0, 3.1, 0.6, 5.4);
      for (let y = base + 4; y < base + h - 2; y += 4) f.box(paleBrick, u, y, 0, 2.8, 0.3, 5.1);
      if (arches.length) return;
      // Broken springers on the free-standing southern piers.
      for (const [q, k] of [[-1, 1.5], [1, 0.9]]) for (let j = 0; j < 4; j++)
        f.box(j % 2 ? brick : paleBrick, u + q * (0.7 + j * 0.42), base + h + 0.4 + j * 0.62, 0, 1.6, 0.8 * k, 4.6 - j * 0.35);
    });
    for (const i of arches) {
      const a = piers[i] + 1.35, b = piers[i + 1] - 1.35, r = (b - a) / 2, y = crown - 4.6;
      const p = new T.Shape([new T.Vector2(a - 1.35, y), new T.Vector2(a, y)]);
      for (let k = 1; k < 14; k++) p.lineTo(a + r - r * Math.cos((k * Math.PI) / 14), y + r * 0.97 * Math.sin((k * Math.PI) / 14));
      p.lineTo(b, y); p.lineTo(b + 1.35, y);
      p.lineTo(b + 1.35, crown + (i === 2 ? -2.2 : 0.6)); p.lineTo(a + r, crown + 0.6); p.lineTo(a - 1.35, crown + (i ? 0.6 : -1.4));
      const g = new T.ExtrudeGeometry(p, { depth: 4.6, bevelEnabled: false }).translate(0, 0, -2.3);
      const m = s.mesh(g, brick, at[0], 0, at[1]);
      m.rotation.y = at[2];
    }
  }
}

// Huwei Sugar Factory: parallel mill sheds traced as rows along one bearing.
// [along, across, length, depth, eaves, roof, monitor]
const mill = [
  [-82, -27, 58, 9, 5, 0xc3caa9, 0], [22, -22.5, 150, 19, 13, 0x86a896, 1], [18, -2.5, 140, 20, 17, 0xb9c7a4, 1],
  [12, 16.5, 138, 18, 14, 0xc9cfae, 1], [-3, 34.5, 130, 17, 12, 0xaebf9c, 1], [-28, 51.5, 90, 16, 9, 0xbcc8a6, 0], [-43, 67, 50, 15, 7, 0xd3d5b6, 0],
];
// Outline from OpenStreetMap: low connecting blocks fill what the sheds leave open.
const millRing = [[78.1, -65.1], [88.3, -42.8], [78.6, -37.7], [83.9, -24.6], [92.1, -27.5], [95.4, -17.3], [115.6, -26.3], [120.7, -14.2], [132.8, -19.8], [136.5, -11.3], [123.3, -5.5], [125.4, -0.5], [103.8, 9.4], [108.1, 19.5], [118.9, 14.1], [121.5, 20.7], [112.5, 24.8], [114, 28.4], [103.4, 33.3], [103.2, 30.9], [93.3, 35.9], [88.4, 25.5], [100.8, 20.2], [97.7, 13.9], [91.5, 17], [87.8, 10.1], [76.5, 16.1], [79.9, 24.6], [67.3, 31.8], [76.2, 54.1], [58.3, 61.8], [47.1, 39], [34, 44.3], [44.7, 61], [1.7, 76.6], [5.7, 80.3], [33, 77.9], [34.3, 89], [-0.7, 87.9], [-30.1, 84.9], [-50.8, 80], [-55, 63.7], [-38.3, 56.7], [-41.2, 49.6], [-36.5, 47.2], [-48.6, 21.8], [-41.5, 18.9], [-49.1, 1.4], [-80.6, 16.4], [-75.5, 26.5], [-103.9, 38.2], [-112.8, 20.7], [-81.8, 5.1], [-68.5, -4.1], [52.3, -60.6], [57.2, -50.6], [66.7, -55.1], [65, -59]];
const millAngle = 0.428;
function huwei(s, night) {
  const f = frame(s, 0, 0, millAngle);
  slab(s, 0xc5cbb0, millRing, 0, 6);
  slab(s, 0xcfd2b2, millRing, 6, 0.12);
  millRing.forEach(([x, z], i) => {
    const [X, Z] = millRing[(i + 1) % millRing.length], l = Math.hypot(X - x, Z - z);
    if (l > 7) s.box(night ? amber : dark, (x + X) / 2, 4.3, (z + Z) / 2, l * 0.82, 0.9, 0.2).rotation.y = Math.atan2(z - Z, X - x);
  });
  for (const [u, v, w, d, h, roof, monitor] of mill) {
    f.box(0xc5cbb0, u, h / 2, v, w, h, d);
    f.roof(roof, u, h, v, w + 1, d + 0.8, d * 0.2, { wall: 0xc5cbb0 });
    if (monitor) {
      f.box(0x6f7a6c, u, h + d * 0.2 + 0.3, v, w * 0.72, 1.6, 2.6);
      f.roof(roof, u, h + d * 0.2 + 1.1, v, w * 0.74, 3.6, 0.7);
    }
    for (const q of [-1, 1]) {
      f.box(night ? amber : dark, u, h * 0.72, v + (q * d) / 2, w * 0.94, h * 0.13, 0.12);
      for (let x = -w / 2 + 3; x < w / 2; x += 6) f.box(0x9aa68c, u + x, h / 2, v + (q * d) / 2, 0.35, h, 0.3);
      f.box(0x59635a, u + (q * w) / 2, 2.2, v, 0.14, 4.4, d * 0.42);
    }
  }
  // Juice tanks and pipe racks on the open southern side.
  for (let i = 0; i < 4; i++) f.cyl(0xa65f45, 25 + i * 7, 3.4, 90, 2.7, 6.8, 16);
  f.box(0x8b5a45, 35, 7.4, 90, 30, 0.5, 1.2);
}

// Rainbow Bridge at Zhuwei harbour: twin tied arches 182 m long.
const zhuweiAngle = -0.664;
function zhuwei(s, night) {
  const f = frame(s, 0, 0, zhuweiAngle), red = 0xcf3a44, L = 182, deck = 7, rise = 30;
  f.box(0x77736e, 0, deck - 0.3, 0, L, 0.6, 9.6);
  for (const q of [-1, 1]) {
    f.box(red, 0, deck - 0.5, q * 7.2, L, 1.5, 1);
    f.box(0xc7c0b2, 0, deck + 0.05, q * 5.9, L, 0.3, 2);
    f.box(plaster, 0, deck + 0.8, q * 8.3, L, 0.1, 0.1);
    for (const u of [-54, -18, 18, 54]) {
      f.cyl(0xd4cdbf, u, deck - 0.1, q * 8.6, 4.2, 0.4, 24);
      f.cyl(0xa59f94, u, deck - 1, q * 8.2, 1.4, 1.6, 12, 0.5);
    }
    f.box(0x99938a, q * (L / 2 + 1), deck / 2 - 2, 0, 5, deck + 4, 17);
  }
  const p = (t, q) => { const k = 4 * t * (1 - t); return [(t - 0.5) * L, deck + rise * k, q * (7.2 - 2.9 * k)]; };
  for (const q of [-1, 1]) {
    for (let i = 0; i < 32; i++) f.rod(red, p(i / 32, q), p((i + 1) / 32, q), 0.85);
    for (let i = 3; i < 30; i += 2) for (const lean of [-7, 7]) {
      const a = p(i / 32, q), u = a[0] + lean;
      if (Math.abs(u) < L / 2 - 4) f.rod(plaster, a, [u, deck, q * 7.2], 0.09);
    }
  }
  for (const t of [0.13, 0.22, 0.32, 0.42, 0.5, 0.58, 0.68, 0.78, 0.87]) f.rod(red, p(t, -1), p(t, 1), 0.55);
  for (let u = -80; u <= 80; u += 20) f.box(night ? amber : plaster, u, deck + 1.1, 8.3, 0.25, 0.25, 0.25);
}

// Anping Old Fort: outlines from OpenStreetMap, roofs and trees from the aerial photograph.
const lower = [[1, -8.1], [27.7, -15.2], [35.4, -11], [39.3, 2.5], [53.9, 0.7], [65.1, -4.8], [90.5, -11.4], [82.9, -27.3], [87.2, -28.8], [84.3, -39.5], [56.9, -95.2], [50.9, -97.1], [27.7, -91.7], [29.4, -83.2], [5.5, -76.3], [-6.3, -55.7], [-15.8, -50.7], [-6.1, -24.9]];
const upper = [[12.8, -65.2], [42.5, -77], [70, -35.8], [29.2, -19.7], [22, -41]];
function anping(s, night) {
  const paving = 0xb08a72, leaf = 0x5f9a4c;
  slab(s, brick, lower, -1, 4.2);
  slab(s, paving, lower, 3.2, 0.06);
  edge(s, paleBrick, lower, 3.2, 0.95, 0.5);
  slab(s, brick, upper, 3.2, 3.4);
  slab(s, paving, upper, 6.6, 0.06);
  edge(s, paleBrick, upper, 6.6, 0.95, 0.5);
  // Exhibition hall under a grey hipped roof.
  const h = frame(s, 45, -48, 0.36);
  h.box(plaster, 0, 9, 0, 17, 4.8, 19);
  h.roof(0x77777a, 0, 11.4, 0, 19, 21, 4.6, { hip: 5 });
  for (const q of [-1, 1]) for (let i = -2; i <= 2; i++) {
    h.box(night ? amber : dark, i * 3.1, 9.2, q * 9.55, 1.5, 2.4, 0.1);
    h.box(night ? amber : dark, q * 8.55, 9.2, i * 3.4, 0.1, 2.4, 1.5);
  }
  // Watchtower: tapered white shaft, flared glass cabin, red pyramid roof.
  const t = frame(s, 30, -61, 0.36), r = Math.SQRT1_2;
  const four = (c, y, top, hgt, bottom) => { t.cyl(c, 0, y, 0, top * r, hgt, 4, bottom * r).rotation.y += Math.PI / 4; };
  four(0xf0ece2, 12.3, 4.2, 11.4, 5.4);
  four(0xf0ece2, 18.4, 6.4, 0.9, 4.2);
  four(night ? amber : 0x5b7985, 19.8, 6.6, 2, 6.2);
  for (const u of [-1, 1]) for (const v of [-1, 1]) t.box(0xf0ece2, u * 3.1, 19.8, v * 3.1, 0.35, 2, 0.35);
  four(0xf0ece2, 21, 7.6, 0.4, 7.6);
  four(0xa93f33, 23, 0.1, 3.7, 7.4);
  for (const y of [10, 13.5]) for (const q of [-1, 1]) t.box(dark, 0, y, q * 2.42, 0.7, 1.3, 0.3);
  // West stair between the two terraces.
  const w = frame(s, 15.4, -52.2, 1.94 - Math.PI / 2);
  for (let i = 0; i < 9; i++) w.box(stone, -0.6 - i * 0.55, 3.2 + (3.3 - i * 0.37) / 2, 0, 0.56, 3.3 - i * 0.37, 7);
  for (const [x, z, k] of [[0, -38, 3], [10, -28, 2.6], [18, -84, 3], [38, -88, 3.4], [52, -86, 3.2], [58, -68, 3.6], [66, -58, 3.4], [76, -40, 3.6], [74, -20, 3.4], [48, -6, 3.6], [36, -10, 2.8], [20, -18, 2.6], [-6, -46, 3], [62, -12, 3]]) {
    s.cyl(0x75604a, x, 4.6, z, 0.3, 3, 6);
    s.mesh(new T.IcosahedronGeometry(k, 1), leaf, x, 5.6 + k * 0.7, z).scale.y = 0.75;
  }
  // Remaining length of the seventeenth-century wall.
  const a = [-79, -18.9], b = [-16.2, -44.6], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const o = frame(s, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(a[1] - b[1], b[0] - a[0]));
  [5.2, 6, 5.6, 4.1, 5, 5.8, 3.4, 2.6].forEach((y, i) => o.box(i % 2 ? 0x8a4a3b : brick, (i - 3.5) * (l / 8), y / 2, 0, l / 8, y, 2.4));
}

export const heritage = {
  zhuwei: place({ index: 44, center: [121.248362, 25.118109], span: 260, outlines: [], reach: 0, level: false, build: zhuwei }),
  chen: place({ index: 45, center: [121.07646, 24.82819], offset: [2, -12], span: 80, share: 0.15, outlines: [rect(...chenAt.slice(0, 2), 15.6, 35, chenAt[2]), rect(...turn(...chenAt)(0, 24), 13.6, 13, chenAt[2])], build: chen }),
  longteng: place({ index: 46, center: [120.77385, 24.35842], offset: [-42, 36], span: 210, level: false,
    outlines: ruins.map(({ at }) => rect(...turn(...at)(1, 0), 40, 8, at[2])), build: longteng }),
  huwei: place({ index: 47, center: [120.438277, 23.703871], span: 260, outlines: [millRing], build: huwei }),
  anping: place({ index: 48, center: [120.16054, 23.00114], offset: [38, -50], span: 190, outlines: [lower], build: anping, reach: 82 }),
  deyue: place({ index: 49, center: [118.29847, 24.40968], offset: deyueAt.slice(0, 2), span: 50, outlines: [rect(...deyueAt.slice(0, 2), 4.1, 4.3, deyueAt[2])], build: deyue }),
};
