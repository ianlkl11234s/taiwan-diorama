import * as T from 'three';
import { bake, shapes } from './shapes.js';

// Local x is east and local z is south.  Each angle is measured east -> south;
// Three.js uses the opposite sign around +Y, hence the rotation below.
const colors = {
  wall: 0xe8e2d2,
  concrete: 0xb9b4aa,
  glass: 0x45677a,
  trim: 0x526166,
  roof: 0xa84c3d,
  amber: 0xffdb92,
  stone: 0x8b8477,
};

function windowBand({ box }, night, w, z, h = 3.3) {
  box(night ? colors.amber : colors.glass, 0, h, z, w, h * 1.45, 0.22);
  for (let x = -w / 2 + 2.4; x < w / 2; x += 4.8) box(colors.trim, x, h, z - 0.13, 0.16, h * 1.55, 0.18);
}

function tower({ box, cyl }, x, z, h = 13, round = false, night = false) {
  if (round) {
    cyl(colors.wall, x, h / 2, z, 3.4, h, 10);
    cyl(night ? colors.amber : colors.glass, x, h + 1.25, z, 3.75, 2.5, 10);
    cyl(colors.trim, x, h + 2.62, z, 3.85, 0.24, 10);
  } else {
    box(colors.wall, x, h / 2, z, 5.2, h, 5.2);
    box(night ? colors.amber : colors.glass, x, h + 0.9, z, 6.05, 2.25, 6.05);
    box(colors.trim, x, h + 2.1, z, 6.25, 0.18, 6.25);
  }
}

function lowTerminal(s, night, variant) {
  const { box, face, cyl, rod } = s;
  const { width: w, depth: d } = variant;
  box(colors.concrete, 0, 0.18, 0, w + 4, 0.36, d + 3);
  box(colors.wall, 0, 3.2, 0, w, 6.2, d);
  windowBand(s, night, w * 0.78, -d / 2 - 0.02);
  box(colors.trim, 0, 6.45, 0, w + 0.7, 0.35, d + 0.7);
  if (['RCWA', 'RCGI', 'RCCM', 'RCQC'].includes(variant.id)) {
    box(colors.concrete, 0, 6.8, 0, w + 1, 0.48, d + 1);
    if (variant.id === 'RCQC') {
      for (let i = -9; i <= 9; i++) box(colors.wall, (i * w) / 20, 8, 0, 1, 2, d);
      box(colors.glass, 0, 7.32, 0, w * 0.72, 0.7, d * 0.23);
    }
  } else {
    // Slightly pitched roof catches the low island light without inventing a facade.
    face(colors.roof, [-w / 2, 6.65, -d / 2], [w / 2, 6.65, -d / 2], [w / 2, 8.4, 0], [-w / 2, 8.4, 0]);
    face(colors.roof, [-w / 2, 8.4, 0], [w / 2, 8.4, 0], [w / 2, 6.65, d / 2], [-w / 2, 6.65, d / 2]);
    for (let x = -w / 2 + 5; x < w / 2; x += 9) rod(colors.trim, [x, 6.6, -d / 2], [x, 8.4, 0], 0.11);
  }
  if (variant.canopy) {
    box(colors.wall, 0, 5.5, -d / 2 - 3.2, w * 0.58, 0.35, 6.4);
    for (let x = -w * 0.25; x <= w * 0.25; x += 6)
      rod(colors.trim, [x, 0.3, -d / 2 - 5.8], [x, 5.3, -d / 2 - 5.8], 0.14);
  }
  if (variant.roundTower) tower(s, w / 2 - 6, d / 2 + 4, variant.towerHeight, true, night);
  if (variant.squareTower) tower(s, -w / 2 + 6, d / 2 + 3, variant.towerHeight, false, night);
  if (variant.aircon)
    for (let x = -w / 2 + 7; x < w / 2; x += 11) cyl(colors.trim, x, 7.2, 1.5, 0.8, 0.55, 10);
}

function nangan(s, night, v) {
  lowTerminal(s, night, { ...v, canopy: true, squareTower: true, towerHeight: 11 });
  const { box } = s;
  // 2023 second terminal: lower linked red-roofed volume, not a duplicated tower.
  box(colors.wall, 33, 2.5, 14, 31, 4.8, 25);
  box(colors.roof, 33, 5.15, 14, 33, 0.45, 27);
  windowBand(s, night, 22, 0.9, 2.5);
}

function beigan(s, night, v) {
  lowTerminal(s, night, { ...v, canopy: true, squareTower: true, towerHeight: 10 });
  const { box } = s;
  box(colors.roof, 0, 5, -v.depth / 2 - 0.24, v.width, 1.2, 0.38);
  for (let x = -22; x <= 22; x += 5)
    box(colors.roof, x, 3, -v.depth / 2 - 0.28, 0.94, 0.94, 0.18).rotation.z = Math.PI / 4;
  // Adjacent former office / meteorological block; tower is deliberately at the north edge.
  box(colors.stone, -27, 3.1, 10, 16, 6, 15);
  box(colors.trim, -27, 6.3, 10, 17, 0.3, 16);
}

function kinmen(s, night, v) {
  lowTerminal(s, night, { ...v, canopy: true, roundTower: true, towerHeight: 16, aircon: true });
  const { box, rod } = s;
  // Broad public-side wing and restrained repeated piers from the large modern terminal.
  box(colors.wall, -48, 3.5, -8, 61, 6.8, 46);
  windowBand(s, night, 49, -31.2, 3.2);
  for (let x = -73; x < -22; x += 7) rod(colors.trim, [x, 0.3, -34], [x, 6.3, -34], 0.17);
}

function penghu(s, night, v) {
  lowTerminal(s, night, { ...v, canopy: true, squareTower: true, towerHeight: 15, aircon: true });
  const { box, rod } = s;
  // Long glazed arrival frontage; low white fins keep the Ma-kung building legible at distance.
  box(colors.wall, -42, 3.1, 4, 55, 5.8, 48);
  windowBand(s, night, 46, -28.2, 3.1);
  for (let x = -65; x < -18; x += 5) rod(colors.trim, [x, 0.3, -30], [x, 6.2, -30], 0.14);
}

function lanyu(s, night, v) {
  const { box, face, rod } = s;
  const w = v.width,
    d = v.depth;
  box(colors.concrete, 0, 0.18, 0, w + 3, 0.36, d + 3);
  box(colors.wall, 0, 4.1, 0, w, 8, d);
  for (const sign of [-1, 1]) {
    const tip = sign * (w / 2 + 2);
    face(
      colors.wall,
      [(sign * w) / 3, 4, -d / 2 - 0.3],
      [tip, 4, -d / 2 - 0.3],
      [tip, 13, -d / 2 - 0.3],
      [(sign * w) / 2, 8, -d / 2 - 0.3],
    );
    box(colors.roof, 0, 4, -sign * (d / 2 + 0.42), w + 4, 1.4, 0.45);
    for (let x = -14; x <= 14; x += 5)
      box(colors.roof, x, 2, -sign * (d / 2 + 0.42), 1, 1, 0.32).rotation.z = 0.785;
  }
  // The terminal is a four-level building: tower above, with the Yami plank-boat silhouette.
  box(night ? colors.amber : colors.glass, 0, 4, -d / 2 - 0.05, w * 0.75, 5.5, 0.2);
  face(
    colors.roof,
    [-w / 2, 8.2, -d / 2],
    [w / 2, 8.2, -d / 2],
    [w * 0.34, 10.2, d / 2],
    [-w * 0.34, 10.2, d / 2],
  );
  face(colors.roof, [-w / 2, 8.2, -d / 2], [-w * 0.34, 10.2, d / 2], [-w / 2, 8.2, d / 2]);
  face(colors.roof, [w / 2, 8.2, -d / 2], [w / 2, 8.2, d / 2], [w * 0.34, 10.2, d / 2]);
  for (let x = -w * 0.32; x <= w * 0.32; x += 5)
    rod(colors.trim, [x, 1.1, -d / 2 - 0.25], [x, 6.5, -d / 2 - 0.25], 0.13);
  tower(s, 0, 2, 12.2, false, night);
}

function tiny(s, night, v) {
  lowTerminal(s, night, { ...v, canopy: true, roundTower: v.id === 'RCGI', towerHeight: 8.5 });
  const { box } = s;
  if (v.id === 'RCGI') box(0x6d877e, -v.width / 2 - 7, 2.3, 2, 11, 4.4, 14); // fire/rescue annex
  if (v.id === 'RCCM') box(0x9ca5a1, 0, 7.1, 0, v.width + 2, 0.26, v.depth + 2);
  if (v.id === 'RCWA') tower(s, -4, 2, 8, false, night);
}

const variants = {
  RCFG: nangan,
  RCMT: beigan,
  RCBS: kinmen,
  RCQC: penghu,
  RCLY: lanyu,
  RCGI: tiny,
  RCCM: tiny,
  RCWA: tiny,
};
export function islandHall(id, t, night) {
  if (!variants[id]) return null;
  const group = new T.Group();
  variants[id](shapes(group, night), night, { ...t, id });
  group.rotation.y = -t.angle;
  group.position.set(t.position[0], 0, t.position[1]);
  return bake(group);
}
