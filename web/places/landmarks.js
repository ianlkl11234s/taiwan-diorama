import * as T from 'three';
import { bake, shapes } from './shapes.js';
import { heritage } from './heritage.js';
const white = 0xf2e6c9,
  brick = 0x984939,
  slate = 0x384958,
  glass = 0x6494a6,
  amber = 0xffdb92;
function site(index, center, offset, span, radius, angle, build) {
  return {
    index,
    center,
    offset,
    span,
    radius,
    omit: (p) => p.some(([x, z]) => Math.hypot(x, z) < radius),
    create({ night = false } = {}) {
      const group = new T.Group();
      build(shapes(group, night), night);
      group.rotation.y = angle;
      return { group: bake(group), seek() {} };
    },
  };
}
// Low, deliberately neutral plinths make the landmark meet the local terrain
// without pretending to be a surveyed replacement footprint.
function plinth({ box }, w, d, color = 0xb5aa97) {
  box(color, 0, 0.035, 0, w, 0.07, d);
}
function luce({ face, rod, box }, night) {
  plinth({ box }, 29, 23, 0xc7bda9);
  for (const end of [-1, 1])
    for (const side of [-1, 1]) {
      const point = (u, v) => [
        side * (0.46 + (1 - v) ** 2 * (12 - 4 * u) + 2.3 * (1 - v)),
        (16 + 4 * u) * v,
        end * (0.55 + u * (10.4 + 3 * v)),
      ];
      for (let i = 0; i < 10; i++)
        for (let j = 0; j < 16; j++) {
          const a = i / 10,
            b = j / 16,
            c = a + 0.1,
            d = b + 1 / 16;
          face((i + j) % 4 ? 0xd49446 : 0xe4ab5b, point(a, b), point(c, b), point(c, d), point(a, d));
          if (j === 15) rod(white, point(a, d), point(c, d), 0.17);
          if (i === 9) {
            const l = point(c, b),
              h = point(c, d);
            face(night ? amber : slate, l, h, [0, h[1], h[2]], [0, l[1], l[2]]);
            rod(white, l, h, 0.24);
            rod(slate, l, [0, l[1], l[2]], 0.095);
          }
        }
    }
  box(slate, 0, 20.7, 13.95, 0.18, 3, 0.18);
  box(slate, 0, 21.4, 13.95, 1.7, 0.18, 0.18);
  for (let i = 0; i < 4; i++) {
    box(white, 0, 0.08 + i * 0.13, 13.1 - i * 0.52, 7, 0.16 + i * 0.26, 0.63);
  }
  for (const x of [-3, -1, 1, 3]) {
    rod(0x8d9795, [x, 0.5, 11.11], [x, 9.55, 12.54], 0.075);
  }
  // The low glazed narthex and paired stairs keep the chapel from floating.
  box(night ? amber : glass, 0, 1.8, -10.5, 8, 3.1, 0.18);
  box(white, 0, 3.45, -10.65, 9.2, 0.22, 0.35);
  for (const x of [-3, 0, 3]) rod(white, [x, 0.25, -12.1], [x, 3.4, -10.7], 0.16);
}
function depot({ box, cyl, face, rod }) {
  cyl(0xb3aa9b, 0, 0.04, 0, 40, 0.08, 64);
  cyl(slate, 0, 0.1, 0, 11.6, 0.2, 48);
  cyl(0xbcb7a9, 0, 0.24, 0, 10.8, 0.1, 48);
  box(brick, 0, 0.58, 0, 3, 0.7, 22);
  for (const s of [-1, 1]) rod(slate, [0.65 * s, 1, -11], [0.65 * s, 1, 11], 0.12);
  // Approach track meets the rotating bridge at the pit rim.
  for (const x of [-0.65, 0.65]) rod(slate, [x, 0.19, 11.65], [x, 0.19, 69], 0.105);
  for (let z = 12; z < 69; z += 1.8) box(0x837365, 0, 0.105, z, 2.25, 0.19, 0.33);
  for (let i = 0; i < 12; i++) {
    const theta = ((i - 5.5) * 8.25 * Math.PI) / 180;
    const pt = (r, h, d = 0) => [r * Math.sin(theta + d), h, -r * Math.cos(theta + d)];
    const w = (4.125 * Math.PI) / 180;
    for (const [r, y, R, Y] of [
      [39, 0, 39, 8],
      [39, 8, 54, 10],
      [54, 10, 69, 8],
      [69, 8, 69, 0],
    ]) {
      face(
        r === 39 ? slate : r === 69 ? brick : 0x839293,
        pt(r, y, -w),
        pt(r, y, w),
        pt(R, Y, w),
        pt(R, Y, -w),
      );
    }
    for (const s of [-1, 1]) {
      rod(white, pt(39, 0, s * w), pt(39, 10.6, s * w), 0.48);
      rod(slate, pt(39, 8.2, s * w), pt(54, 10.2, s * w), 0.16);
      rod(slate, pt(11.5, 0.19, s * 0.055), pt(39, 0.19, s * 0.016), 0.115);
      if ((i === 0 && s < 0) || (i === 11 && s > 0))
        face(
          brick,
          pt(39, 0, s * w),
          pt(39, 8, s * w),
          pt(54, 10, s * w),
          pt(69, 8, s * w),
          pt(69, 0, s * w),
        );
    }
    rod(white, pt(39, 7.6, -w), pt(39, 7.6, w), 0.5);
    for (const r of [43, 51, 60]) rod(0x52595b, pt(r, 0.36, -w * 0.7), pt(r, 0.36, w * 0.7), 0.08);
    if (i % 3 === 1) {
      const body = i === 4 ? 0xb8613b : 0x425056;
      for (const [color, r, y, w, h, d] of [
        [slate, 36, 0.61, 3.1, 0.9, 11.4],
        [body, 36, 1.75, 2.96, 1.8, 10.9],
        [body, 32, 2.95, 3.1, 1.6, 2.85],
        [glass, 30.51, 3.05, 2.48, 0.86, 0.16],
        [0xc8c3b5, 32, 3.87, 3.3, 0.3, 3.07],
        [white, 30.44, 1.9, 3, 0.29, 0.17],
        [slate, 36, 2.93, 1.2, 0.78, 1.6],
      ]) {
        box(color, ...pt(r, y), w, h, d).rotation.y = -theta;
      }
    }
    // Door mullions and ridge vents make each radial bay legible at street scale.
    for (const d of [-0.55, 0, 0.55]) rod(0xddd2bd, pt(38.83, 4, d * w), pt(38.83, 7.8, d * w), 0.12);
    if (i % 2 === 0) cyl(0x657073, ...pt(58, 10.4), 0.28, 1.1, 8);
  }
}
function lanyang({ face, rod, box }, night) {
  // Two stone masses separated by a glazed cut. The end face leans back 20 degrees.
  plinth({ box }, 104, 92, 0x9a9b91);
  const slope = Math.tan(Math.PI / 9);
  const p = (x, z, y) => [x - y * slope, y, z];
  for (const [a, b, c, len] of [
    [-43, -10, 0x858982, 79],
    [-10, 5, night ? amber : glass, 75],
    [5, 42, 0x777875, 99],
  ]) {
    const h = (len * slope) / (1 + slope * slope),
      x = len - 46;
    face(c, p(-46, a, 0), p(-46, b, 0), p(x, b, h), p(x, a, h));
    face(c, p(x, a, 0), p(x, b, 0), p(x, b, h), p(x, a, h));
    for (const z of [a, b]) face(z === 42 ? glass : c, p(-46, z, 0), p(x, z, 0), p(x, z, h));
    if (b === 42)
      for (let i = 1; i < 16; i++) {
        const t = i / 16;
        rod(slate, p(x, b, h * t), p(-46 + len * t, b, h * t), 0.11);
        rod(slate, p(-46 + len * t, b, 0), p(-46 + len * t, b, h * t), 0.11);
      }
    for (let i = 0; i < 12; i++) {
      const z = a + ((b - a) * i) / 12;
      rod(slate, p(x, z, 0), p(x, z, h), 0.18);
      rod(slate, p(-46, z, 0), p(x, z, h), 0.13);
    }
    for (let i = 1; i < 9; i++) {
      const y = (h * i) / 9;
      rod(slate, p(x, a, y), p(x, b, y), 0.17);
    }
  }
  // Staggered stone courses follow the inclined end face.
  for (let j = 0; j < 12; j++)
    for (let k = 0; k < 7; k++) {
      const h = (99 * slope) / (1 + slope * slope),
        a = 5 + (j * 37) / 12,
        b = 5 + ((j + 1) * 37) / 12;
      const panel = (y, z) => p(53.04, z, (h * y) / 7);
      face(
        [0x787974, 0x99988c, 0x666c69, 0x868981][(j * 7 + k * 3 + j * k) % 4],
        panel(k, a),
        panel(k, b),
        panel(k + 1, b),
        panel(k + 1, a),
      );
    }
  // Shore-side landing, deep entrance reveal, and a deliberately sparse screen.
  box(0x747b77, -15, 0.7, -46, 43, 1.4, 10);
  box(night ? amber : glass, -16, 4.1, -43.1, 17, 6.4, 0.24);
  for (let x = -23; x < -8; x += 3) rod(slate, [x, 1.4, -43.35], [x, 7, -43.35], 0.12);
}
export const sites = {
  luce: site(14, [120.600546, 24.178893], [0, 1], 120, 19, 1.72, luce),
  depot: site(16, [120.54017, 24.08544], [434, -113], 330, 71, 0.07, depot),
  lanyang: site(32, [121.832633, 24.868688], [-4, -2], 365, 78, 0.04, lanyang),
};
function wheel({ box, mesh, rod }, night) {
  plinth({ box }, 162, 104, 0x9e9c93);
  box(white, 0, 13, 0, 154, 26, 95);
  box(slate, 0, 18, 0, 155, 6, 96);
  for (let x = -72; x <= 72; x += 12) box(white, x, 13, 0, 2, 26, 97);
  for (const z of [-4, 4]) {
    mesh(new T.TorusGeometry(35, 0.65, 6, 96), night ? amber : white, 26, 64, z + 34);
    for (const x of [-20, 20]) rod(white, [x + 26, 26, z + 34], [26, 64, z + 34], 1.4);
    for (let i = 0; i < 48; i++) {
      const a = (i * Math.PI) / 24,
        x = 35 * Math.cos(a),
        y = 64 + 35 * Math.sin(a);
      rod(night ? amber : slate, [26, 64, z + 34], [x + 26, y, z + 34], 0.18);
      if (z > 0) box(night ? amber : 0x397478, x + 26, y - 1, 34, 2.4, 2.7, 4);
    }
  }
  box(night ? amber : glass, 26, 7, 48.2, 42, 11, 0.3);
  for (let x = 8; x < 45; x += 6) box(white, x, 7, 48.5, 0.34, 12, 0.45);
}
function sun({ cyl, rod, mesh }, night) {
  cyl(white, 0, 2, 0, 14, 4, 36);
  for (let i = 0; i <= 24; i++) {
    const a = 0.38 + (i * (2 * Math.PI - 0.76)) / 24;
    rod(0x643e2e, [11 * Math.sin(a), 4, 11 * Math.cos(a)], [11 * Math.sin(a), 54, 11 * Math.cos(a)], 0.87);
  }
  for (let i = 0; i < 11; i++)
    mesh(new T.TorusGeometry(11, 0.38, 5, 40, 5.52), 0x704735, 0, 5 + i * 4.7, 0).rotation.set(
      Math.PI / 2,
      0,
      -1.19,
    );
  for (let i = 0; i < 3; i++) {
    cyl(white, 0, 51 + i * 4, 0, 11.6, 1, 36);
    cyl(night ? amber : glass, 0, 53 + i * 4, 0, 11.2, 3, 36);
  }
  cyl(white, 0, 61.6, 0, 11.6, 0.8, 36);
  cyl(slate, 0, 63.4, 0, 1.1, 2.8, 16);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    rod(white, [10 * Math.sin(a), 62, 10 * Math.cos(a)], [12 * Math.sin(a), 62, 12 * Math.cos(a)], 0.1);
  }
}
function shoe({ face, rod, cyl }, night) {
  const slices = [
    [-12, 0.1, 2, 2],
    [-9, 0, 5, 5],
    [-3, 0, 6, 5.4],
    [2, 2, 9, 4.5],
    [6, 7, 15, 4],
    [10, 8, 17, 3],
    [12, 9, 15, 1.5],
  ];
  const ring = ([x, b, t, w]) => [
    [x, b, -w * 0.7],
    [x, b, w * 0.7],
    [x, b + 1, w],
    [x, t - 1, w],
    [x, t, w * 0.5],
    [x, t, -w * 0.5],
    [x, t - 1, -w],
    [x, b + 1, -w],
  ];
  let prev;
  for (const row of slices) {
    const next = ring(row);
    if (prev)
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        face(i % 2 ? 0x226399 : 0x389aca, prev[i], prev[j], next[j], next[i]);
        for (const end of [next[i], next[j], prev[j]]) rod(night ? amber : 0x8dceda, prev[i], end, 0.073);
      }
    else face(glass, ...next);
    prev = next;
  }
  face(glass, ...prev);
  cyl(0xcea871, 9, 4.5, 0, 1.8, 9, 8, 0.45);
  cyl(0xcea871, 9, 0.85, 0, 2.8, 1.1, 8);
  for (const x of [-10, -6, -2, 2, 6]) rod(night ? amber : white, [x, 0.3, -3.8], [x + 2, 3.4, -3.8], 0.11);
}
function pavilion({ box, face, rod }, night) {
  plinth({ box }, 19, 17, 0xb7ad9a);
  box(0xa59c88, 0, 4, 0, 14, 8, 12);
  box(white, 0, 8, 0, 15, 0.8, 13);
  for (let i = -2; i <= 2; i++) {
    box(slate, i * 2.6, 4.7, 0, 1, 1.6, 12.1);
    box(brick, i * 2.7, 10, 0, 0.52, 4, 10);
  }
  box(slate, 0, 1.7, 6, 2.6, 3.4, 0.2);
  box(night ? amber : slate, 0, 10, 0, 10, 3.6, 9.6);
  for (const s of [-1, 1]) {
    for (let i = -8; i < 8; i++) {
      const e = (x) => [x, 11.7 + 0.017 * x * x, 7 * s];
      face(0x286f67, e(i), e(i + 1), [0.6 * (i + 1), 16, 0], [0.6 * i, 16, 0]);
      rod(brick, e(i), e(i + 1), 0.2);
    }
    face(0x286f67, [8 * s, 12.8, 7], [8 * s, 12.8, -7], [4.8 * s, 16, 0]);
  }
}
function fort({ box }, night) {
  plinth({ box }, 29, 22, 0xa99983);
  box(brick, 0, 5, 0, 25, 10, 17);
  for (let i = -3; i <= 3; i++) box(night ? amber : slate, i * 3, 5, 0, 1.1, 2.2, 17.1);
  for (const s of [-1, 1]) {
    box(brick, 0, 10.5, 8 * s, 25, 1, 1);
    box(brick, 12 * s, 10.5, 0, 1, 1, 17);
    for (let i = -4; i <= 4; i++) box(brick, i * 2.9, 11.4, 8 * s, 1.8, 0.8, 1);
  }
  box(brick, 0, 3, 10, 6, 6, 4);
  box(slate, 0, 2, 12, 2, 4, 0.3);
  for (const x of [-9, -3, 3, 9]) box(night ? amber : slate, x, 5.4, 8.58, 1.5, 2.3, 0.18);
}
function redhouse({ box, cyl, face }, night) {
  box(0xb2a594, -30, 0.04, 0, 68, 0.08, 14);
  box(brick, -28, 4, 0, 55, 8, 11);
  box(brick, -35, 4, 0, 9, 8, 44);
  box(slate, -28, 8, 0, 55, 0.7, 12);
  box(slate, -35, 8, 0, 10, 0.7, 44);
  cyl(brick, 0, 6, 0, 12, 12, 8).rotation.y = Math.PI / 8;
  cyl(slate, 0, 13.6, 0, 3, 3.4, 8, 12).rotation.y = Math.PI / 8;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const p = (r, y, d = 0) => [r * Math.sin(a) + d * Math.cos(a), y, r * Math.cos(a) - d * Math.sin(a)];
    for (const d of [-3, 0, 3]) box(night ? amber : slate, ...p(11.1, 8, d), 1.3, 4, 0.25).rotation.y = a;
    for (const h of [5, 11.6]) box(white, ...p(11.2, h), 9.3, 0.42, 0.35).rotation.y = a;
    face(brick, p(11.2, 12, -3), p(11.2, 12, 3), p(11.2, 15));
  }
  box(night ? amber : glass, -15, 3.2, 5.65, 7, 4.4, 0.22);
}
function bridge(type, L) {
  return ({ rod, box, face }, night) => {
    const bay = type === 'bay',
      arch = type === 'arches',
      daxi = type === 'daxi',
      susp = type === 'ladder';
    const w = bay ? 15 : daxi ? 4 : 2.5,
      h = bay ? 17 : arch ? 4 : susp ? 2 : 10;
    const y = (x) => h + (arch ? 8 * Math.abs(Math.sin(8 * Math.PI * (x / L + 0.5))) : 0);
    const n = arch ? 96 : daxi ? 14 : 32;
    for (let i = 0; i < n; i++) {
      const x = L * (i / n - 0.5),
        q = x + L / n;
      face(arch ? 0xbb673c : slate, [x, y(x), -w], [x, y(x), w], [q, y(q), w], [q, y(q), -w]);
      for (const s of [-1, 1]) {
        rod(white, [x, y(x), w * s], [q, y(q), w * s], bay ? 1.2 : 0.6);
        rod(night ? amber : white, [x, y(x) + 1.5, w * s], [q, y(q) + 1.5, w * s], 0.24);
        rod(white, [x, y(x), w * s], [x, y(x) + 1.5, w * s], 0.18);
        if (susp || daxi) {
          const f = (t) => h + 3 + (daxi ? 13 : 23) * ((t * 2) / L) ** 2;
          rod(slate, [x, f(x), s * w], [q, f(q), s * w], 0.38);
          rod(slate, [x, f(x), s * w], [x, h, s * w], 0.18);
        }
      }
      if ((arch && i % 12 === 0) || (daxi && i > 0) || (bay && i % 6 === 0 && Math.abs(x) > 45))
        box(0x91887a, x, h / 2, 0, 3, h, w * 1.6);
    }
    // Separate deck edge, abutments, and an identity-specific lower structure.
    for (const x of [-L / 2 + 2, L / 2 - 2])
      box(0x928879, x, Math.max(1, h / 2), 0, 7, Math.max(2, h), w * 2.25);
    if (arch) {
      for (let i = 0; i < n; i++) {
        const x = L * (i / n - 0.5),
          q = x + L / n;
        for (const sign of [-1, 1])
          rod(0x8e4934, [x, y(x) - 0.65, sign * w], [q, y(q) - 0.65, sign * w], 0.46);
      }
    }
    if (daxi || susp)
      for (const s of [-1, 1]) {
        for (const t of [-1, 1]) box(white, (s * L) / 2, h + (susp ? 13 : 8), w * t, 2, susp ? 26 : 16, 2);
        box(white, (s * L) / 2, h + (susp ? 25 : 14), 0, 2, 3, 2 * w + 2);
      }
    if (type === 'lover' || bay) {
      const x = bay ? -58 : -35,
        top = bay ? 71 : 48;
      for (const s of [-1, 1]) rod(white, [x, h, s * w], [x - 18, top, 0], bay ? 3 : 1.65);
      for (let i = 0; i < 11; i++)
        rod(
          night ? amber : glass,
          [x - 18 + i * 0.56, top - i * 1.5, 0],
          [x + 23 + i * (bay ? 10 : 7), h, 0],
          0.37,
        );
    }
  };
}
Object.assign(sites, {
  wheel: site(2, [121.55746, 25.0833], [30, 1], 405, 92, 0, wheel),
  daxi: site(6, [121.28269, 24.88501], [-122, -22], 490, 0, -0.262, bridge('daxi', 344)),
  sun: site(22, [120.46902, 23.48128], [-4, 3], 230, 17, 0, sun),
  shoe: site(24, [120.14878, 23.37781], [2, -2], 100, 15, 1.35, shoe),
  bay: site(30, [120.4548, 22.4492], [0, 0], 525, 0, -0.8, bridge('bay', 406)),
  arches: site(36, [121.41274, 23.12363], [174, -52], 490, 0, 0.25, bridge('arches', 344)),
  pavilion: site(40, [118.31904, 24.42499], [4, -2], 110, 12, -0.48, pavilion),
  redhouse: site(3, [121.50683, 25.04201], [-10, 6], 214, 13, -0.26, redhouse),
  fort: site(5, [121.4329, 25.17539], [-4, 5], 132, 19, -0.26, fort),
  ladder: site(25, [120.59784, 23.55914], [-310, 63], 410, 0, -1.7, bridge('ladder', 281)),
});
function station(kind, L) {
  return ({ box, face, rod, cyl }, night) => {
    const classic = kind === 'taichung',
      modern = kind === 'neiwan';
    const wall = classic ? brick : modern ? white : kind === 'beimen' ? 0x80917c : 0xb07b51;
    const h = classic ? 8 : 4.5,
      w = classic ? 7 : 5;
    plinth({ box }, L + 11, 2 * w + 12, 0xb2a895);
    box(wall, 0, h / 2, 0, L, h, 2 * w);
    for (let i = -L / 2 + 2; i < L / 2; i += 3) {
      box(night ? amber : slate, i, h * 0.48, 0, 1.6, h * 0.7, 2 * w + 0.1);
      box(white, i - 1.32, h / 2, 0, 0.22, h, 2 * w + 0.3);
    }
    for (const s of [-1, 1]) {
      if (!modern) face(wall, [(s * L) / 2, h, -w], [(s * L) / 2, h, w], [(s * L) / 2, h + 3, 0]);
      face(
        slate,
        [-L / 2 - 1, h, s * (w + 1)],
        [L / 2 + 1, h, s * (w + 1)],
        [L / 2 + 1, h + (modern ? 0.35 : 3), 0],
        [-L / 2 - 1, h + (modern ? 0.35 : 3), 0],
      );
      box(white, 0, h - 0.14, s * (w + 1), L + 2, 0.3, 0.24);
    }
    if (classic) {
      for (const x of [-22, 0, 22]) {
        box(brick, x, 5, 0, 11, 10, 17);
        for (let i = -1; i <= 1; i++) box(night ? amber : slate, x + i * 3, 4, 0, 2, 7, 17.1);
        for (const s of [-1, 1]) {
          face(brick, [x - 6, 10, s * 8.5], [x + 6, 10, s * 8.5], [x, 14, s * 8.5]);
          for (const t of [-1, 1]) rod(white, [x + t * 6, 10, s * 8.5], [x, 14, s * 8.5], 0.35);
        }
      }
      box(white, 0, 14, 0, 4, 7, 4);
      cyl(slate, 0, 19, 0, 0.3, 4, 4, 4);
      for (const x of [-22, 0, 22])
        for (const sign of [-1, 1]) {
          face(slate, [x, 14, 8.8], [x, 14, -8.8], [x + 6 * sign, 10, -8.8], [x + 6 * sign, 10, 8.8]);
          box(white, x + sign * 5, 5, 8.6, 0.61, 10, 0.43);
        }
    } else if (modern) {
      box(white, -6, 6, 0, 4, 12, 9);
      for (let i = 0; i < 3; i++) box(glass, -7 + i, 8, 0, 0.45, 6, 9.2);
      box(slate, 0, 0.55, -7.4, L + 8, 0.26, 2.2);
    } else if (kind === 'beimen') {
      box(slate, 0, 3.4, 6, L + 1, 0.28, 3);
      for (let x = -L / 2; x <= L / 2; x += L / 5) box(0x594138, x, 1.7, 7, 0.17, 3.4, 0.17);
      for (let x = -L / 2 + 2; x < L / 2; x += 4) rod(white, [x, 3.6, 6.9], [x + 2, 5.5, 6.9], 0.09);
    } else {
      box(wall, 0, 3, 5, 7, 6, 3);
      face(wall, [-4, 6, 6.5], [4, 6, 6.5], [0, 8, 6.5]);
      box(slate, 0, 1.8, 6.5, 3, 3.6, 0.2);
      box(0x8e775d, -L * 0.25, 1.5, -w - 1.7, 8, 3, 2.4);
    }
  };
}
function xiangshan({ face, box, rod }) {
  plinth({ box }, 116, 138, 0xb9b8aa);
  for (const s of [-1, 1]) {
    const pt = (u, t, h) => [s * (18 + u * 40 + t * 20), h, -45 + u * 106 + t * 18];
    for (let i = 0; i < 24; i++) {
      const a = i / 24,
        b = (i + 1) / 24,
        H = (u) => 12 * (1 - u * u);
      face(0xd2d2c3, pt(a, 0, H(a)), pt(a, 1, H(a)), pt(b, 1, H(b)), pt(b, 0, H(b)));
      for (const t of [0, 1])
        face(t ? white : glass, pt(a, t, 0.1), pt(a, t, H(a)), pt(b, t, H(b)), pt(b, t, 0.1));
      rod(white, pt(a, 0, H(a)), pt(b, 0, H(b)), 0.52);
    }
    box(0xc5c7ba, s * 34, 5, -43, 52, 10, 25);
    box(slate, s * 34, 4, -30, 46, 6, 1);
  }
  for (const z of [-65, 30]) box(0x767a72, 0, 0.5, z, 85, 0.22, 1.4);
}
function chihkan({ box, face, rod }, night) {
  plinth({ box }, 31, 70, 0xb3a089);
  box(0x985038, 0, 3, 0, 23, 6, 61);
  for (const z of [-17, 17]) {
    for (const k of [0, 1]) {
      const h = 6 + k * 5,
        w = 10 - k * 2;
      box(night ? amber : 0x7b3928, 0, h + 2, z, w * 1.4, 4, 10);
      for (let i = -2; i <= 2; i++) box(brick, i * 3, h + 2, z, 0.6, 4.2, 12);
      for (const s of [-1, 1]) {
        for (let i = -w; i < w; i++) {
          const edge = (x) => [x, h + 4 + 1.5 * (x / w) ** 4, z + 8 * s];
          face(0xac5334, edge(i), edge(i + 1), [(i + 1) * 0.62, h + 7, z], [i * 0.62, h + 7, z]);
          rod(white, edge(i), edge(i + 1), 0.2);
        }
        face(brick, [w * s, h + 5.5, z - 8], [w * s, h + 5.5, z + 8], [w * s * 0.62, h + 7, z]);
      }
    }
  }
  for (const z of [-17, 17]) {
    box(0x7c4330, 0, 1.35, z + 10, 8, 2.7, 0.25);
    for (const x of [-7, 7]) box(0xb88d57, x, 5.6, z + 8.4, 0.35, 1.3, 0.35);
    for (let i = 0; i < 9; i++) box(0xba9477, 0, 3 - i * 0.32, z + 6 + i * 0.56, 7, 6 - i * 0.64, 0.61);
  }
}
Object.assign(sites, {
  lover: site(4, [121.4108, 25.18304], [-68, 39], 310, 0, -1.735, bridge('lover', 161)),
  neiwan: site(10, [121.18254, 24.70533], [4, 10], 100, 11, -1.12, station('neiwan', 16)),
  xiangshan: site(18, [120.90212, 23.8515], [0, -40], 382, 90, -0.24, xiangshan),
  chihkan: site(26, [120.20253, 22.99732], [11, -11], 210, 33, -0.26, chihkan),
  shengxing: site(13, [120.78206, 24.38827], [-4, -4], 98, 11, 0.13, station('shengxing', 22)),
  taichung: site(15, [120.685266, 24.136915], [26, -15], 182, 30, 0.42, station('taichung', 57)),
  beimen: site(23, [120.45467, 23.48762], [-2, 8], 98, 12, 0.42, station('beimen', 22)),
});
function beacon(h, n, r, kind) {
  return ({ box, cyl, rod }, night) => {
    const shell = 0xf6f4e8,
      base = h - 4.2;
    plinth({ box }, r * 4.3, r * 4.3, 0xb5aa96);
    cyl(shell, 0, base / 2, 0, r, base, n, r * 1.22);
    cyl(shell, 0, base, 0, r + 1, 0.45, 28);
    for (let i = 0; i < 18; i++) {
      const x = (r + 0.86) * Math.sin((i * Math.PI) / 9),
        z = (r + 0.86) * Math.cos((i * Math.PI) / 9);
      rod(slate, [x, base, z], [x, base + 1.1, z], 0.04);
    }
    for (let i = 0; i < 18; i++) {
      const pt = (j) => [
        (r + 0.86) * Math.sin((j * Math.PI) / 9),
        base + 1.1,
        (r + 0.86) * Math.cos((j * Math.PI) / 9),
      ];
      rod(slate, pt(i), pt(i + 1), 0.065);
    }
    cyl(shell, 0, base + 0.62, 0, r * 0.82, 1.25);
    cyl(night ? amber : glass, 0, base + 2, 0, r * 0.81, 1.7, 16);
    for (let i = 0; i < 8; i++)
      box(
        slate,
        r * 0.82 * Math.sin((i * Math.PI) / 4),
        base + 2,
        r * 0.82 * Math.cos((i * Math.PI) / 4),
        0.09,
        1.8,
        0.09,
      );
    cyl(slate, 0, h - 1, 0, 0.35, 1.2, 16, r * 0.98);
    cyl(slate, 0, h - 0.3, 0, 0.11, 0.6);
    box(slate, 0, 1.35, r * 1.16, 1.45, 2.7, 0.25);
    for (let i = 0; i < 3; i++)
      box(night ? amber : slate, (i - 1) * r * 0.72, base * 0.48, r * 1.02, r * 0.34, 1.35, 0.08);
    if (kind === 'qijin') {
      box(shell, 0, 2.6, -3, 23, 5.2, 10);
      box(shell, 0, 5.4, -3, 24, 0.5, 11);
      for (const x of [-9, -6, 6, 9]) box(slate, x, 2.7, 2, 1.4, 3, 0.18);
    }
    if (kind === 'dongyin') {
      for (let i = 0; i < 10; i++) box(shell, 0, 0.1 * (10 - i), r + 1 + i * 0.45, 2.2, 0.2 * (10 - i), 0.46);
      for (const x of [-1.5, 1.5]) box(shell, x, 1, r + 3, 1, 2, 6);
    }
    if (kind === 'dongju') box(shell, -12, 0.72, 0, 19, 1.44, 0.65);
  };
}
function hsinchu({ box, cyl, face }, night) {
  const stone = 0xd6bb8b;
  plinth({ box }, 146, 24, 0xb5a089);
  box(stone, 0, 4, 0, 137, 8, 15);
  for (let x = -65; x <= 65; x += 5) {
    box(night ? amber : slate, x, 4, 0, 2.4, 4, 15.2);
    box(white, x + 2, 4, 0, 0.6, 8, 15.4);
  }
  box(slate, 0, 4.4, 9, 133, 0.46, 5);
  box(stone, 0, 6.5, 0, 36, 13, 17);
  box(slate, 0, 4, 8.6, 7, 8, 0.5);
  for (const x of [-15, -9, -5, 5, 9, 15]) box(white, x, 5.8, 8.75, 1, 11.6, 0.65);
  for (const s of [-1, 1]) face(0x709481, [-19, 13, 9 * s], [19, 13, 9 * s], [12, 17, 0], [-12, 17, 0]);
  box(stone, 0, 18, 0, 5, 7, 5);
  cyl(white, 0, 19, 2.6, 1.6, 0.3).rotation.x = Math.PI / 2;
  box(slate, 0.4, 19, 2.8, 1, 0.17, 0.15);
  box(slate, 0, 19.5, 2.8, 0.16, 1, 0.15);
  cyl(0x42695e, 0, 23, 0, 0.17, 4, 8, 4);
}
function compound(kind, w, L, rows) {
  return ({ box, rod, face }, night) => {
    const gate = kind === 'gate',
      school = kind === 'school',
      gold = kind === 'wenwu';
    const tiles = gold ? 0xeaa03f : school || gate ? 0xc45938 : 0x6c6052;
    const base = gate ? 6 : 1;
    plinth({ box }, w + 8, L + 8, 0xb7a994);
    if (gate) {
      for (const s of [-1, 1]) box(0xac9784, s * 4, 3, 0, 4, 6, 11);
      box(white, 0, 5.6, 0, 13, 1.5, 12);
      for (let i = 0; i < 16; i++) {
        const pt = (j) => [2 * Math.cos((j * Math.PI) / 16), 3 + 2 * Math.sin((j * Math.PI) / 16)];
        for (const s of [-1, 1]) {
          const [x, y] = pt(i),
            [X, Y] = pt(i + 1);
          face(0xac9784, [x, y, 5.5 * s], [X, Y, 5.5 * s], [X, 5, 5.5 * s], [x, 5, 5.5 * s]);
        }
      }
    } else {
      box(0xb7a594, 0, 0.45, 0, w, 0.9, L);
      for (const s of [-1, 1]) {
        box(brick, s * (w / 2 - 2), 3, 0, 4, 5, L);
        box(tiles, s * (w / 2 - 2), 5.7, 0, 5, 0.7, L);
      }
    }
    for (let k = 0; k < rows; k++) {
      const z = rows === 1 ? 0 : (k / (rows - 1) - 0.5) * (L - 15);
      const W = gate ? 6 : w * (k === 1 ? 0.5 : 0.43),
        d = gate ? 5 : 7,
        h = base + (gate ? 4 : school ? 4.5 : 7 + (k === 1 ? 2 : 0));
      box(brick, 0, (h + base) / 2, z, 1.6 * W, h - base, d * 1.4);
      for (let i = -2; i <= 2; i++) {
        box(night ? amber : slate, i * W * 0.27, (h + base) / 2, z, W * 0.18, (h - base) * 0.79, 1.42 * d);
        for (const s of [-1, 1])
          box(brick, (i + 0.5) * W * 0.27, (h + base) / 2, z + s * d * 0.81, 0.47, h - base, 0.47);
      }
      for (const s of [-1, 1])
        for (let i = -8; i < 8; i++) {
          const edge = (t, u) => [
            ((t * W) / 8) * (1 - 0.16 * u),
            h + Math.pow(t / 8, 4) * (school ? 1 : 2) + u * u * 3.5,
            z + s * d * (1 - u),
          ];
          for (let j = 0; j < 4; j++)
            face(tiles, edge(i, j / 4), edge(i + 1, j / 4), edge(i + 1, (j + 1) / 4), edge(i, (j + 1) / 4));
          rod(white, edge(i, 0), edge(i + 1, 0), 0.16);
          if (s > 0) rod(gold ? brick : 0xd8a451, edge(i, 1), edge(i + 1, 1), 0.35);
        }
    }
    if (gold) {
      for (const x of [-w * 0.35, 0, w * 0.35]) rod(0xc88b38, [x, 10, L * 0.34], [x, 14, L * 0.34], 0.14);
    } else if (school) {
      box(0x8c765e, 0, 1.45, -L * 0.43, w * 0.54, 2.9, 1.1);
    } else if (kind === 'chaotian') {
      for (const x of [-w * 0.32, w * 0.32]) box(0xc9a152, x, 5.5, L * 0.37, 1.1, 6, 1.1);
    }
  };
}
Object.assign(sites, {
  hsinchu: site(8, [120.971641, 24.801596], [318, -14], 316, 70, 0.565, hsinchu),
  chaotian: site(20, [120.304675, 23.568081], [-9, 1], 218, 41, -0.112, compound('chaotian', 48, 82, 4)),
  dongyin: site(42, [120.510345, 26.365758], [-15, 0], 79, 6, 0, beacon(14.2, 28, 2.6, 'dongyin')),
  keelung: site(1, [121.747629, 25.155317], [1, -4], 78, 32, 0, beacon(11, 28, 1.85)),
  gate: site(9, [120.970256, 24.804211], [204, -1], 87, 9, 0, compound('gate', 12, 12, 1)),
  lukang: site(17, [120.431415, 24.059333], [-9, 4], 211, 38, 1.11, compound('lukang', 23, 86, 3)),
  wenwu: site(19, [120.927657, 23.86995], [11, 0], 217, 40, 0.58, compound('wenwu', 48, 75, 3)),
  qijin: site(29, [120.264972, 22.615167], [27, 39], 98, 14, 0, beacon(15.2, 8, 2, 'qijin')),
  school: site(31, [120.492813, 22.678875], [-4, -5], 177, 33, -0.3, compound('school', 34, 64, 2)),
  qilai: site(35, [121.643847, 24.01596], [0, 0], 68, 5, 0, beacon(13.4, 5, 2.3)),
  xiyu: site(39, [119.469083, 23.562555], [3, -1], 73, 5, 0, beacon(11, 24, 1.7)),
  dongju: site(43, [119.985753, 25.96769], [0, 0], 104, 6, 0, beacon(19.5, 32, 3, 'dongju')),
});
function rainbow({ box }, night) {
  const hues = [0xc67b56, 0x68a2ac, 0xf1c066, 0xc47078, 0x87b994, 0xe9a377, 0x97769d];
  plinth({ box }, 94, 18, 0xb2aa9c);
  for (let i = 0; i < 16; i++) {
    const x = (i - 7.5) * 5.35 + (i > 9 ? 2 : 0),
      h = [10, 13, 9, 8, 11, 12, 8][i % 7];
    box(hues[i % 7], x, h / 2, 0, 5.3, h, 11);
    box(white, x, h, 0.3, 5.35, 0.4, 11.9);
    for (let y = 2; y < h - 1; y += 3.2)
      for (const s of [-1, 1])
        box(night && i % 3 === 1 ? amber : slate, x + s * 1.14, y, 0, 1.55, 1.65, 11.15);
  }
  box(0x546060, 0, 0.45, -6.2, 91, 0.3, 1.4);
}
function residence({ box, face }, night) {
  plinth({ box }, 29, 20, 0xb3aa99);
  for (const [x, z, w, d] of [
    [0, 0, 20, 11],
    [-5, 8, 9, 8],
    [8, -6, 8, 7],
  ]) {
    box(0x735242, x, 1.8, z, w, 3.6, d);
    for (let i = 1; i < w; i += 2) box(night ? amber : glass, x - w / 2 + i, 2, z, 1.6, 2, d + 0.12);
    for (const s of [-1, 1]) {
      face(
        slate,
        [x - w / 2 - 1, 3.6, z + s * (d / 2 + 1)],
        [x + w / 2 + 1, 3.6, z + s * (d / 2 + 1)],
        [x + w / 2 - 3, 6, z],
        [x - w / 2 + 3, 6, z],
      );
      face(
        slate,
        [x + s * (w / 2 + 1), 3.6, z - d / 2 - 1],
        [x + s * (w / 2 + 1), 3.6, z + d / 2 + 1],
        [x + s * (w / 2 - 3), 6, z],
      );
    }
  }
}
function bulowan({ box, rod }) {
  box(0x915c37, 0, 0, 0, 196, 0.8, 2.5);
  for (const s of [-1, 1]) {
    rod(0xbbbcb1, [-98, 0, 5 * s], [-98, 25, 1.6 * s], 0.85);
    const pt = (i) => [-98 + i * 7, 2 + 23 * ((i - 18) / 18) ** 2, 1.6 * s];
    for (let i = 0; i < 28; i++) {
      rod(slate, pt(i), pt(i + 1), 0.19);
      rod(white, pt(i), [pt(i)[0], 0, 1.25 * s], 0.12);
    }
    rod(slate, [98, 0, 1.6 * s], pt(28), 0.6);
  }
  for (const h of [15, 22]) box(white, -98, h, 0, 1, 1, 6);
  for (const x of [-96, 96]) box(0x8d8172, x, 1.4, 0, 6, 2.8, 8);
}
function penghu({ rod, box }) {
  const path = [
    [-706, 1006],
    [-466, 624],
    [107, -168],
    [757, -970],
  ];
  for (let k = 1; k < path.length; k++) {
    const [x, z] = path[k - 1],
      [X, Z] = path[k],
      l = Math.hypot(X - x, Z - z),
      a = -Math.atan2(Z - z, X - x);
    box(0xb6aaa0, (x + X) / 2, 10, (z + Z) / 2, l + 2, 3, 13).rotation.y = a;
    for (let j = 0; j < l; j += 42)
      box(0x817b75, x + (j * (X - x)) / l, 5, z + (j * (Z - z)) / l, 4, 10, 9).rotation.y = a;
    for (const s of [-1, 1])
      rod(
        white,
        [x + 6 * s * Math.sin(a), 12, z + 6 * s * Math.cos(a)],
        [X + 6 * s * Math.sin(a), 12, Z + 6 * s * Math.cos(a)],
        0.5,
      );
    for (let j = 20; j < l; j += 84) {
      const u = j / l;
      box(0x6d7575, x + u * (X - x), 12.5, z + u * (Z - z), 0.35, 1.1, 0.35).rotation.y = a;
    }
  }
  for (const [x, z] of [path[0], path[3]]) {
    box(0xb6aaa0, x, 5.5, z, 33, 11, 10).rotation.y = -0.588;
    const pt = (i) => [
      x + 12 * Math.cos((i * Math.PI) / 24),
      11 + 12 * Math.sin((i * Math.PI) / 24),
      z + 8 * Math.cos((i * Math.PI) / 24),
    ];
    for (let i = 0; i < 24; i++) rod(white, pt(i), pt(i + 1), 1.25);
  }
}
Object.assign(sites, {
  rainbow: site(0, [121.76872, 25.15255], [-39, -15], 190, 44, -0.43, rainbow),
  bulowan: site(34, [121.569704, 24.17364], [-26, -73], 328, 0, 1.98, bulowan),
  penghu: site(38, [119.546977, 23.648894], [60, -65], 3100, 0, 0, penghu),
  residence: site(33, [121.749538, 24.755331], [-11, -2], 116, 15, 0.96, residence),
  guanshan: site(37, [121.1647, 23.04668], [-2, 2], 131, 18, 1.27, station('guanshan', 34)),
});
Object.assign(sites, heritage);
