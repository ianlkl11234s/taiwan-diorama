// Landmarks redrawn from reference photographs and aerial outlines.
import * as T from 'three';
import { frame, place, rect, slab, turn } from './kit.js';

const amber = 0xffdb92, dark = 0x3a3d40, glass = 0x5b7985, white = 0xece6da, red = 0xa33a2c, wood = 0x6b4632, stone = 0xb7ad9a, clay = 0xb5532f;

// Hip roof skirt around a storey: outer w x d at y, inner w2 x d2 at y + rise.
function skirt(f, c, y, w, d, w2, d2, rise, lift = 0) {
  const n = 4, at = (side, t) => {
    const k = 2 * t - 1, up = lift * Math.abs(k) ** 3;
    return side % 2
      ? [[(side === 1 ? w : -w) / 2, y + up, (k * d) / 2], [(side === 1 ? w2 : -w2) / 2, y + rise, (k * d2) / 2]]
      : [[(k * w) / 2, y + up, (side ? d : -d) / 2], [(k * w2) / 2, y + rise, (side ? d2 : -d2) / 2]];
  };
  for (const side of [0, 1, 2, 3]) for (let i = 0; i < n; i++) {
    const [a, b] = at(side, i / n), [p, q] = at(side, (i + 1) / n);
    f.face(c, a, p, q, b);
    f.rod(red, a, p, 0.13);
  }
}
const columns = (f, c, y, h, w, d, nu, nv, r = 0.2) => {
  for (let i = 0; i < nu; i++) for (const q of [-1, 1]) f.cyl(c, (i / (nu - 1) - 0.5) * w, y + h / 2, (q * d) / 2, r, h, 8);
  for (let i = 1; i < nv - 1; i++) for (const q of [-1, 1]) f.cyl(c, (q * w) / 2, y + h / 2, (i / (nv - 1) - 0.5) * d, r, h, 8);
};
const rail = (f, c, y, w, d) => {
  for (const q of [-1, 1]) {
    f.box(c, 0, y + 0.95, (q * d) / 2, w, 0.16, 0.2); f.box(c, (q * w) / 2, y + 0.95, 0, 0.2, 0.16, d);
    for (let u = -w / 2; u <= w / 2 + 0.1; u += w / Math.round(w / 1.6)) f.box(c, u, y + 0.5, (q * d) / 2, 0.24, 1, 0.24);
    for (let v = -d / 2; v <= d / 2 + 0.1; v += d / Math.round(d / 1.6)) f.box(c, (q * w) / 2, y + 0.5, v, 0.24, 1, 0.24);
  }
};

// High-heel church: 25 m long and 17.8 m tall. Toe on the ground, sole arched to the heel.
const shoeAngle = 1.35;
function shoe(s, night) {
  const f = frame(s, 0, 0, shoeAngle), blues = [0x2389a8, 0x1a7494, 0x309dba, 0x16657f];
  const rows = [[-12.6, 0, 2.2, 1.6], [-11.8, 0, 3.8, 3], [-8.6, 0, 5.4, 4.8], [-5, 0, 6.8, 5.5], [-1.5, 0, 8.1, 5.3], [1.4, 0.3, 11.4, 4.8], [4, 3.6, 14.6, 4.3], [7.4, 8.1, 17.7, 3.9], [10.2, 8.6, 17.1, 3.3], [12.4, 10.4, 13.6, 1.7]];
  const ring = ([x, b, t, w]) => [[x, b, -w * 0.8], [x, b, w * 0.8], [x, b + (t - b) * 0.4, w], [x, b + (t - b) * 0.8, w * 0.8], [x, t, w * 0.28], [x, t, -w * 0.28], [x, b + (t - b) * 0.8, -w * 0.8], [x, b + (t - b) * 0.4, -w]];
  rows.slice(1).forEach((row, k) => {
    const a = ring(rows[k]), b = ring(row);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      f.face(blues[(i + k) % 4], a[i], a[j], b[j]);
      f.face(blues[(i + k + 1) % 4], a[i], b[j], b[i]);
      if (i) for (const [p, q] of [[a[i], b[i]], [a[i], b[j]], [b[i], b[j]]]) f.rod(night ? amber : 0xc9d3c4, p, q, 0.06);
    }
  });
  f.face(blues[0], ...ring(rows[0])); f.face(blues[1], ...ring(rows.at(-1)));
  f.cyl(0xb9b4a8, 10.2, 4.4, 0, 2.1, 8.8, 4, 0.75);
  f.box(stone, 0, 0.12, 0, 29, 0.24, 13);
}

// Juguang Tower: granite block, balustraded terrace and a palace hall above.
const pavilionAt = [0.8, 1.5, -2.09];
function pavilion(s, night) {
  const f = frame(s, ...pavilionAt), granite = 0x8d9194, tile = 0x8f8a4c;
  for (const [w, d] of [[27, 21], [21, 27]]) f.box(0xc2bbac, 0, 0.45, 0, w, 0.9, d);
  for (let i = 0; i < 4; i++) f.box(0xc9c3b5, 0, 0.9 - i * 0.11 - 0.4, 13.8 + i * 0.5, 9, 0.8 - i * 0.2, 0.5);
  f.box(granite, 0, 4.9, 0, 15.4, 8, 13.4);
  for (const u of [-7.9, 7.9]) for (const v of [-6.9, 6.9]) f.box(0x7f8386, u, 4.9, v, 1.4, 8, 1.4);
  f.box(0xa3a6a7, 0, 9, 0, 16.6, 0.5, 14.6);
  rail(f, 0xb4b6b5, 9.2, 16.2, 14.2);
  for (const q of [-1, 1]) for (const y of [3.4, 6.6]) for (const u of [-5.4, -3, 3, 5.4]) {
    f.box(night ? amber : dark, u, y, q * 6.75, 0.95, 1.5, 0.1);
    f.box(night ? amber : dark, q * 7.75, y, u, 0.1, 1.5, 0.95);
  }
  f.box(dark, 0, 2.4, 6.78, 2.4, 3, 0.12); f.cyl(dark, 0, 3.9, 6.72, 1.2, 0.12, 20).rotation.x = Math.PI / 2;
  f.box(0x355f6b, 0, 11.3, 0, 9.6, 4, 7.8);
  for (const q of [-1, 1]) for (const u of [-3.4, -1.15, 1.15, 3.4]) f.box(night ? amber : glass, u, 11.2, q * 3.95, 1.5, 2.6, 0.1);
  columns(f, red, 9.2, 3.8, 11.6, 9.8, 5, 4);
  f.box(red, 0, 12.8, 9.8 / 2, 11.8, 0.5, 0.3); f.box(red, 0, 12.8, -9.8 / 2, 11.8, 0.5, 0.3);
  skirt(f, tile, 13, 14.2, 12.4, 9, 7.4, 1.7, 0.9);
  // Upper roof with its gable facing the approach.
  const g = frame(s, ...turn(...pavilionAt)(0, 0), pavilionAt[2] + Math.PI / 2);
  g.roof(tile, 0, 14.5, 0, 8.6, 9.6, 3.6, { sweep: 0.5, wall: 0x5f9a9a });
}

// Neiwan station: concrete stair tower, low waiting room and a sweeping canopy.
const neiwanAt = [0, 0, -1.1];
function neiwan(s, night) {
  const f = frame(s, ...neiwanAt), wall = 0xc3cbbd, mesh = 0x9c9676;
  f.box(0x9b9384, 0, 0.35, 1, 19, 0.7, 14);
  f.box(wall, 1.5, 2.6, 0, 12.5, 3.8, 9);
  f.box(0x59615c, 1.5, 4.7, 0.6, 14, 0.35, 11.4);
  f.box(white, -6.6, 5.5, 0.6, 4.2, 9.8, 7);
  f.box(0x8d8f88, -6.6, 10.5, 0.6, 4.6, 0.3, 7.4);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) f.box(dark, -8 + i * 0.7, 6.4 + j * 0.62, 4.14, 0.32, 0.34, 0.08);
  for (const y of [4, 7.2]) f.box(night ? amber : glass, -4.45, y, 2, 0.1, 1.6, 1.2);
  for (let u = -3.4; u < 7.5; u += 1.9) for (const q of [-1, 1]) f.box(night ? amber : glass, u, 2.7, q * 4.55, 1.5, 2.3, 0.1);
  f.box(0x2d5f9e, -4.2, 3, 5.4, 0.7, 3.6, 0.2);
  const curve = (t) => [-4 + t * 15, 5 + 5.4 * t ** 2.1], half = (t) => 1.6 + 1.9 * Math.sin(Math.PI * Math.min(1, t * 1.1));
  for (let i = 0; i < 9; i++) {
    const [a, y] = curve(i / 9), [b, z] = curve((i + 1) / 9), p = half(i / 9), q = half((i + 1) / 9);
    f.face(i % 2 ? mesh : 0xaaa585, [a, y, 5 - p], [b, z, 5 - q], [b, z, 5 + q], [a, y, 5 + p]);
    f.rod(0x6f6d58, [a, y, 5 + p], [b, z, 5 + q], 0.12); f.rod(0x6f6d58, [a, y, 5 - p], [b, z, 5 - q], 0.12);
    f.rod(0x6f6d58, [a, y, 5 - p], [a, y, 5 + p], 0.07);
  }
  f.rod(0xd9dad3, [10.2, 0.4, 5.6], [9.6, 9.6, 5], 0.26); f.rod(0xd9dad3, [10.1, 5.6, 5.4], [7.4, 7.5, 5], 0.16);
  f.box(0x8b7f6d, 5, 0.9, 8, 11, 1.8, 0.7);
  for (let i = 0; i < 7; i++) f.box(0xaaa598, -3, 0.35 - i * 0.02, 7.4 + i * 0.45, 4.6, 0.7 - i * 0.09, 0.46);
}

// Shengxing station: clapboard hall, grey half-hipped roof and a side lean-to.
const shengxingAt = [0, 0, 1.81];
function shengxing(s, night) {
  const f = frame(s, ...shengxingAt), board = 0xc08d4e, roof = 0x8b8a90;
  f.box(0xa9a090, 0, 0.12, 1.5, 21, 0.24, 15);
  f.box(board, 0, 1.95, 0, 13, 3.5, 7.4);
  for (let y = 0.6; y < 3.6; y += 0.42) f.box(0xa97a40, 0, y, 0, 13.06, 0.06, 7.46);
  // Jerkinhead roof: the ridge ends are clipped by small hips.
  for (const q of [-1, 1]) {
    f.face(roof, [-7.3, 3.5, q * 4.7], [7.3, 3.5, q * 4.7], [7.1, 5.9, q * 1.5], [5.6, 7.1, 0], [-5.6, 7.1, 0], [-7.1, 5.9, q * 1.5]);
    f.face(board, [q * 6.5, 3.7, -3.7], [q * 6.5, 3.7, 3.7], [q * 6.6, 5.8, 1.5], [q * 6.6, 5.8, -1.5]);
    f.face(roof, [q * 7.1, 5.9, -1.5], [q * 7.1, 5.9, 1.5], [q * 5.6, 7.1, 0]);
    for (const u of [-4.6, -2.4, 4.4]) f.box(night ? amber : glass, u, 2, q * 3.76, 1.2, 1.7, 0.1);
  }
  f.box(0x7b5a34, 1.2, 1.5, 3.78, 1.9, 2.7, 0.1);
  f.box(roof, 1.2, 3.2, 4.5, 5, 0.14, 1.9);
  for (let i = 0; i < 4; i++) f.box(0x274a86, -0.6 + i * 1.2, 3.9, 5.2, 0.95, 0.75, 0.1);
  f.face(roof, [6.5, 3.3, -3.6], [6.5, 3.3, 3.6], [10, 2.5, 3.6], [10, 2.5, -3.6]);
  for (const v of [-3.4, 0, 3.4]) f.box(0x7b5a34, 9.8, 1.2, v, 0.18, 2.5, 0.18);
  for (const u of [-6, -1.6, 4.6, 8.6]) {
    f.cyl(0x6d5a48, u, 4.2, 8.6, 0.16, 8.4, 7, 0.26);
    for (let j = 0; j < 5; j++) f.cyl(0x55734f, u, 4.6 + j * 1.05, 8.6, 0.35, 0.7, 9, 1.8 - j * 0.28);
  }
}

// Chihkan Tower: two double-eaved halls on brick terraces, with the stele row in front.
const halls = [[4.2, -17.3, -0.24, 17, 14], [13.5, -34.5, -0.24, 17, 15]];
function chihkan(s, night) {
  for (const [x, z, a, w, d] of halls) {
    const f = frame(s, x, z, a), W = w - 4.5, D = d - 4.5;
    f.box(0x9d5540, 0, 1.6, 0, w, 3.2, d); f.box(stone, 0, 3.25, 0, w + 0.4, 0.2, d + 0.4);
    rail(f, 0xd9cfbd, 3.3, w, d);
    f.box(0xb0703f, 0, 5, 0, W - 3, 3.6, D - 3);
    columns(f, red, 3.3, 3.5, W, D, 5, 4);
    for (const q of [-1, 1]) for (const u of [-2.6, 0, 2.6]) f.box(night ? amber : 0x40566a, u, 4.9, q * ((D - 3) / 2 + 0.05), 1.7, 2.6, 0.1);
    skirt(f, clay, 6.7, W + 2.6, D + 2.6, W - 2.6, D - 2.6, 1.3, 0.9);
    f.box(0x7c3327, 0, 9, 0, W - 3, 2.4, D - 3);
    for (const q of [-1, 1]) {
      f.box(night ? amber : 0x4d6f86, 0, 9.1, q * ((D - 3) / 2 + 0.05), W - 4, 1.3, 0.1);
      f.box(night ? amber : 0x4d6f86, q * ((W - 3) / 2 + 0.05), 9.1, 0, 0.1, 1.3, D - 4);
    }
    rail(f, red, 7.9, W - 1.6, D - 1.6);
    skirt(f, clay, 10.2, W + 1.2, D + 1.2, W - 3.4, 2.6, 2.2, 1);
    f.roof(clay, 0, 12.3, 0, W - 3.2, 2.8, 1.3, { sweep: 0.8, wall: white });
  }
  const f = frame(s, ...halls[0].slice(0, 3));
  for (let i = -4; i <= 4; i++) { f.box(0xb9ab93, i * 1.65, 1.9, 9.2, 0.95, 2.9, 0.28); f.box(0x8f8779, i * 1.65, 0.3, 9.2, 1.2, 0.6, 1.5); }
  f.box(0x87a7a6, 0, 0.08, 12, 17, 0.12, 4);
}

// Fort San Domingo: square red keep with brick corner turrets, lower west court.
const fortAt = [2, -1.4, -0.31];
function fort(s, night) {
  const f = frame(s, ...fortAt), wall = 0x9b392e, brick = 0xb9743f, slab2 = 0x9a917f;
  const K = 6.6;
  f.box(wall, K, 5.4, 0, 15.4, 10.8, 15.4);
  f.box(0x8a7a6c, K, 10.85, 0, 14, 0.12, 14);
  for (const q of [-1, 1]) for (let i = 0; i < 6; i++) {
    f.box(wall, K - 6.4 + i * 2.55, 11.25, q * 7.4, 1.7, 0.9, 0.6); f.box(wall, K + q * 7.4, 11.25, -6.4 + i * 2.55, 0.6, 0.9, 1.7);
  }
  for (const [u, v] of [[-1, 1], [1, -1]]) {
    f.box(brick, K + u * 7.7, 10.8, v * 7.7, 2.5, 3.4, 2.5); f.box(0xcdb99a, K + u * 7.7, 12.6, v * 7.7, 2.8, 0.25, 2.8);
    f.cyl(brick, K + u * 7.7, 8.5, v * 7.7, 1.5, 1.3, 8, 0.6);
  }
  f.cyl(white, K - 5.6, 16.5, 5.6, 0.12, 11, 8);
  f.box(0xc23a33, K - 4.2, 21, 5.6, 2.6, 1.7, 0.06); f.box(0x2f4f9a, K - 4.85, 21.42, 5.6, 1.3, 0.86, 0.09);
  for (const [u, y] of [[-4, 7], [3.4, 7], [-0.4, 3.6]]) for (const q of [-1, 1]) {
    f.box(white, K + u, y, q * 7.72, 1.4, 1.9, 0.08); f.box(night ? amber : dark, K + u, y, q * 7.78, 1.05, 1.55, 0.08);
    f.box(night ? amber : dark, K + q * 7.75, y, u, 0.1, 1.5, 1.05);
  }
  // Brick guardroom and stair on the south face.
  f.box(brick, K + 3.2, 2.7, 9.6, 6.2, 5.4, 3.6); f.box(0x574a44, K + 3.2, 5.6, 9.7, 7, 0.35, 4.4);
  for (const u of [1.2, 3.2, 5.2]) f.box(night ? amber : dark, K + u, 3, 11.45, 1, 1.8, 0.1);
  for (let i = 0; i < 9; i++) f.box(slab2, K - 6.8 + i * 0.75, 0.25 + i * 0.22, 9.1, 0.76, 0.5 + i * 0.44, 2.2);
  // Lower west court with two tiled lean-tos.
  for (const v of [-6.6, 6.6]) f.box(slab2, -7.4, 1.8, v, 12.4, 3.6, 0.7);
  f.box(slab2, -13.4, 1.8, 0, 0.7, 3.6, 13.8);
  for (const v of [-4, 3.6]) { f.box(brick, -8.6, 1.7, v, 8.6, 3.4, 4.2); f.roof(clay, -8.6, 3.4, v, 9.2, 5, 1.2); }
}

// Sun-Shooting Tower: dark louvres around an open atrium slit, glazed top storeys.
function sun(s, night) {
  const bark = 0x4b3f36, r = 11, gap = 0.17;
  s.cyl(white, 0, 1.2, 0, 17.5, 2.4, 40); s.cyl(white, 0, 3.7, 0, 14.6, 2.6, 40);
  s.box(white, 0, 3, 15.6, 8, 6, 4); s.box(dark, 0, 1.9, 17.65, 2.8, 3.8, 0.1);
  for (const q of [-1, 1]) for (let i = 0; i < 10; i++) s.box(0xd9d2c4, q * (4.6 + i * 1.1), 2.5 - i * 0.24, 17.6, 1.12, 5 - i * 0.48, 3);
  const shell = (c, rad, y, h) => s.mesh(new T.CylinderGeometry(rad, rad, h, 56, 1, true, gap, Math.PI * 2 - 2 * gap), c, 0, y, 0);
  shell(0x352d28, r - 0.7, 26.5, 43);
  for (let i = 0; i < 72; i++) {
    const a = gap + ((i + 0.5) / 72) * (Math.PI * 2 - 2 * gap);
    s.box(bark, r * Math.sin(a), 26.5, r * Math.cos(a), 0.34, 43, 0.75).rotation.y = a;
    if (i % 2 === 0) s.box(bark, r * Math.sin(a), 59.6, r * Math.cos(a), 0.4, 4.2, 0.7).rotation.y = a;
  }
  for (let y = 9; y < 48; y += 4.3) shell(0x5d5046, r - 0.2, y, 0.35);
  // Bronze lattice hanging in the slit.
  s.box(night ? amber : glass, 0, 26.5, r - 3, 3.2, 42, 0.1);
  for (let i = 0; i < 16; i++) for (const q of [-1, 1]) s.rod(0x6f5a48, [q * 1.4, 7 + i * 2.5, r - 0.4], [-q * 1.4, 9.5 + i * 2.5, r - 0.4], 0.12);
  s.cyl(white, 0, 48.6, 0, r + 0.2, 1.2, 48); s.cyl(night ? amber : glass, 0, 50.6, 0, r - 0.2, 2.8, 48);
  s.cyl(white, 0, 52.6, 0, r + 0.2, 1.2, 48); s.cyl(night ? amber : glass, 0, 54.6, 0, r - 0.2, 2.8, 48);
  s.cyl(white, 0, 57, 0, r + 0.2, 2, 48);
}

// Yilan governor's residence: tiled timber wings and one white western room.
const wings = [[2.5, 2, 1.07, 24, 7.5], [-10, -1.8, -0.49, 14, 5.6]];
function residence(s, night) {
  const tile = 0x4c4d50;
  for (const [x, z, a, w, d] of wings) {
    const f = frame(s, x, z, a);
    f.box(stone, 0, 0.25, 0, w + 0.8, 0.5, d + 0.8);
    f.box(wood, 0, 2, 0, w, 3, d);
    for (const q of [-1, 1]) {
      for (let u = -w / 2 + 1.2; u < w / 2; u += 1.9) f.box(night ? amber : 0x7f98a0, u, 1.9, q * (d / 2 + 0.05), 1.5, 1.7, 0.1);
      f.box(0x563726, 0, 0.9, q * (d / 2 + 0.55), w, 0.14, 1.1);
    }
    f.roof(tile, 0, 3.5, 0, w + 2.4, d + 2.8, 2.7, { hip: 3 });
    f.box(0x5d5e60, 0, 6.25, 0, w - 4, 0.3, 0.4);
  }
  const f = frame(s, ...turn(...wings[0])(9, -5.4), wings[0][2]);
  f.box(white, 0, 2.2, 0, 6.4, 4.4, 6); f.roof(tile, 0, 4.4, 0, 7.8, 7.4, 2, { hip: 2.6 });
  for (const u of [-1.5, 1.5]) for (const q of [-1, 1]) { f.box(night ? amber : dark, u, 2.4, q * 3.05, 1, 1.9, 0.1); f.box(night ? amber : dark, q * 3.25, 2.4, u, 0.1, 1.9, 1); }
}

const site = (index, center, offset, span, build, outlines) => place({ index, center, offset, span, build, outlines, reach: 3 });
export const revised = {
  sun: site(22, [120.46902, 23.48128], [-4, 3], 230, sun, [rect(0, 0, 30, 30)]),
  shoe: site(24, [120.14878, 23.37781], [2, -2], 100, shoe, [rect(0, 0, 29, 13, shoeAngle)]),
  pavilion: site(40, [118.31904, 24.42499], [4, -2], 110, pavilion, [rect(...pavilionAt.slice(0, 2), 26, 26, pavilionAt[2])]),
  fort: site(5, [121.4329, 25.17539], [2, -1], 132, fort, [rect(...turn(...fortAt)(0.6, 1), 28, 18, fortAt[2])]),
  chihkan: site(26, [120.20253, 22.99732], [9, -24], 210, chihkan, halls.map(([x, z, a, w, d]) => rect(x, z, w, d, a))),
  neiwan: site(10, [121.18254, 24.70533], [0, 0], 100, neiwan, [rect(0, 0, 17, 13, neiwanAt[2])]),
  shengxing: site(13, [120.781971, 24.387972], [0, 0], 98, shengxing, [rect(...shengxingAt.slice(0, 2), 17, 9, shengxingAt[2])]),
  residence: site(33, [121.749538, 24.755331], [-2, 0], 116, residence, wings.map(([x, z, a, w, d]) => rect(x, z, w, d, a))),
};
