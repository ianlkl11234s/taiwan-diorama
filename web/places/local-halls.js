// Local terminal accents for the 13 regional / island airports.  The base
// footprint remains in airfields.js or islands.js; this file deliberately
// stays above it and on the land-side of the OSM apron.
import * as T from 'three';
import { bake, shapes } from './shapes.js';

const color = {
  wall: 0xe8e2d2,
  glass: 0x456b7a,
  trim: 0x53636a,
  roof: 0x9fa9a7,
  red: 0xa94e3d,
  amber: 0xffdb92,
  concrete: 0xb9b4aa,
  green: 0x62806b,
};

function local(root, terminal) {
  const group = new T.Group();
  group.position.set(terminal.position[0], 0, terminal.position[1]);
  group.rotation.y = -terminal.angle;
  root.add(group);
  return group;
}

// The apron centroid provides a conservative way to put public-side items on
// the opposite side even where the individual OSM building has no entrance tag.
function landSide(field, terminal) {
  const points = field.aprons
    .flat()
    .filter(([x, z]) => Math.hypot(x - terminal.position[0], z - terminal.position[1]) < 320);
  if (!points.length) return 1;
  const [x, z] = terminal.position;
  const a = terminal.angle;
  const mean =
    points.reduce((sum, p) => sum - Math.sin(a) * (p[0] - x) + Math.cos(a) * (p[1] - z), 0) / points.length;
  return mean >= 0 ? -1 : 1;
}

function roofHeight(id, width) {
  if (['RCFG', 'RCMT', 'RCCM', 'RCWA', 'RCGI'].includes(id)) return 7.2;
  if (id === 'RCLY') return 10.5;
  return Math.min(18, 8 + width * 0.035);
}

function canopy(s, side, width, depth, height, z, night) {
  const { box, rod } = s;
  box(0xe6e1d5, 0, height, z, width, 0.46, depth);
  for (let x = -width * 0.42; x <= width * 0.42; x += Math.max(6, width / 5))
    rod(color.trim, [x, 0.35, z + side * depth * 0.34], [x, height - 0.2, z + side * depth * 0.34], 0.16);
  box(night ? color.amber : color.glass, 0, height - 0.34, z + side * depth * 0.51, width * 0.66, 0.34, 0.18);
}

function flags(s, side, z, spread, count = 3) {
  const { rod, box } = s;
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * spread;
    rod(0x737b7b, [x, 0.2, z], [x, 12 + (i % 2), z], 0.11);
    box(i === 1 ? 0xc63e37 : 0xd9ddd7, x + 0.75, 10.7 + (i % 2), z, 1.45, 0.72, 0.05);
  }
}

function ribs(s, width, y, depth, roof = color.roof) {
  const { box, rod } = s;
  box(roof, 0, y, 0, width + 1, 0.42, depth + 1);
  for (let x = -width / 2 + 5; x < width / 2; x += 10)
    rod(0xe5e1d8, [x, y - 0.15, -depth / 2], [x, y - 0.15, depth / 2], 0.14);
}

function decorate(id, s, terminal, field, night) {
  const { box, cyl, rod, face } = s;
  const w = terminal.width;
  const d = terminal.depth;
  const side = landSide(field, terminal);
  const front = side * (d / 2 + 5);
  const h = roofHeight(id, w);

  if (id === 'RCNN') {
    // Tainan: long low civil hall, ochre entry band and separate glazed tower.
    ribs(s, w * 0.88, h + 1.1, d * 0.72, 0xc7b28d);
    canopy(s, side, w * 0.62, 9, 7.1, front, night);
    flags(s, side, front + side * 8, 12);
    box(0xbe8751, -w * 0.34, h * 0.72, front - side * 1.2, 16, 0.75, 1.2);
  } else if (id === 'RCKU') {
    // Chiayi's older civic terminal reads as a low gold-brown roof and curb canopy.
    ribs(s, w * 0.86, h + 0.8, d * 0.78, 0xb09a72);
    box(night ? color.amber : color.glass, 0, h + 1.4, 0, w * 0.42, 1.1, d * 0.34);
    canopy(s, side, w * 0.7, 8, 6.6, front, night);
    for (const x of [-w * 0.37, w * 0.37]) cyl(color.green, x, 1.5, front + side * 6, 1.45, 2.8, 10);
  } else if (id === 'RCYU') {
    // Hualien: repeated folded roofline, transparent frontage and forecourt palms.
    for (let x = -w * 0.43; x < w * 0.44; x += 19) {
      face(0xa9b5b3, [x, h, -d * 0.36], [x + 16, h, -d * 0.36], [x + 12, h + 4.4, 0], [x + 4, h + 4.4, 0]);
      face(0xc7d0ca, [x + 4, h + 4.4, 0], [x + 12, h + 4.4, 0], [x + 16, h, d * 0.36], [x, h, d * 0.36]);
    }
    canopy(s, side, w * 0.56, 11, 8.2, front, night);
    flags(s, side, front + side * 10, 14);
    for (const x of [-w * 0.39, w * 0.39]) {
      cyl(0x806c4b, x, 3.3, front + side * 9, 0.32, 6.2, 8);
      cyl(color.green, x, 6.5, front + side * 9, 2.1, 1.2, 8);
    }
  } else if (id === 'RCFN') {
    // Taitung: central round entry marker and a light, broad white roof.
    ribs(s, w * 0.94, h + 0.9, d * 0.76, 0xe3e2d9);
    cyl(night ? color.amber : color.glass, 0, h + 1.5, front - side * 1.1, 5.5, 0.5, 24).rotation.x =
      Math.PI / 2;
    canopy(s, side, w * 0.67, 8, 7, front, night);
    flags(s, side, front + side * 8, 9);
  } else if (id === 'RCKW') {
    // Hengchun's photographed red twin gables remain visible above the base hall.
    for (const x of [-w * 0.26, w * 0.26]) {
      face(color.red, [x - 14, h, -d * 0.45], [x + 14, h, -d * 0.45], [x, h + 6, 0], [x - 14, h, d * 0.45]);
      face(color.red, [x, h + 6, 0], [x + 14, h, -d * 0.45], [x + 14, h, d * 0.45], [x, h + 6, 0]);
    }
    canopy(s, side, w * 0.58, 7, 6.3, front, night);
    rod(0x737b7b, [0, h, 0], [0, h + 12, 0], 0.15);
  } else if (id === 'RCBS') {
    // Kinmen: long modern terminal with a low public wing and rooftop light wells.
    ribs(s, w * 0.92, h + 0.85, d * 0.78, 0xc2cbc8);
    for (let x = -w * 0.36; x <= w * 0.36; x += 24)
      box(night ? color.amber : color.glass, x, h + 1.22, 0, 10, 0.5, d * 0.38);
    canopy(s, side, w * 0.78, 12, 9, front, night);
    for (const x of [-w * 0.43, w * 0.43]) box(color.concrete, x, 2, front + side * 9, 13, 3.6, 5);
  } else if (id === 'RCQC') {
    // Magong: a wide white hall with a shallow repeated clerestory.
    for (let x = -w * 0.42; x < w * 0.42; x += 17) {
      box(Math.round(x / 17) % 2 ? 0xc7cfcb : 0xb5c2bf, x + 8, h + 1.2, 0, 15.4, 0.7, d * 0.74);
      box(night ? color.amber : color.glass, x + 8, h + 1.65, -d * 0.22, 11, 0.48, 3.2);
    }
    canopy(s, side, w * 0.68, 12, 8, front, night);
    flags(s, side, front + side * 10, 15);
  } else if (id === 'RCFG') {
    // Nangan: compact linked hall; leave the existing tower unobscured.
    ribs(s, w * 0.9, h + 1.1, d * 0.72, color.red);
    canopy(s, side, w * 0.5, 7, 5.8, front, night);
    box(color.concrete, w * 0.38, 2.2, front + side * 7, 13, 4, 8);
  } else if (id === 'RCMT') {
    ribs(s, w * 0.88, h + 0.9, d * 0.78, color.red);
    canopy(s, side, w * 0.6, 6, 5.5, front, night);
    box(color.concrete, -w * 0.42, 2.1, front + side * 6, 10, 3.8, 7);
  } else if (id === 'RCLY') {
    // Lanyu keeps the boat-like roof created by islands.js; only a ridge light and small forecourt are added.
    for (let x = -w * 0.3; x <= w * 0.3; x += 5)
      box(night ? color.amber : color.trim, x, h + 1.1, 0, 0.6, 0.42, d * 0.34);
    canopy(s, side, w * 0.54, 6, 6.2, front, night);
  } else {
    // Qimei, Wang'an and Green Island: compact public canopy, rooftop vents and rescue-side marker.
    ribs(s, w * 0.86, h + 0.68, d * 0.7, id === 'RCWA' ? 0xd7ddd7 : color.roof);
    canopy(s, side, Math.max(9, w * 0.58), 5, 5.2, front, night);
    for (let x = -w * 0.23; x <= w * 0.23; x += 8) cyl(color.trim, x, h + 1.25, 0, 0.58, 0.45, 10);
    if (id === 'RCGI') box(0x71877f, -w * 0.54, 2.1, front + side * 5, 9, 3.8, 8);
  }
}

const ids = new Set('RCNN RCKU RCYU RCFN RCKW RCQC RCBS RCFG RCMT RCCM RCWA RCGI RCLY'.split(' '));

export function localHalls(root, field, id, night) {
  if (!ids.has(id) || !field?.terminals?.length) return null;
  const group = local(root, field.terminals[0]);
  decorate(id, shapes(group, night), field.terminals[0], field, night);
  return bake(group);
}
