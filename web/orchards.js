// 果園與設施農業近景：已裁切地塊內的規則行列，不補畫到孔洞、道路、水面或建築。
import { coverAt } from './gen/worldcover.js';
import * as THREE from 'three';
import { S, sampleE } from './geometry.js';
import { minRect, polyArea, inPoly, distRings } from './gen/geom.js';

const crowns = {
  mango: [2.9, 2.15, 0x47753d],
  citrus: [2.05, 1.9, 0x699139],
  guava: [1.9, 1.6, 0x749743],
  pear: [2.65, 1.35, 0x81984c],
  apple: [2, 2.25, 0x649343],
  persimmon: [2.35, 2.15, 0x809444],
};
const MAX_FEATURES = 48;
const CROPS = new Set([
  'tea',
  'betel',
  'banana',
  'pineapple',
  'grape',
  'citrus',
  'mango',
  'persimmon',
  'pear',
  'apple',
  'papaya',
  'guava',
]);
const UP = new THREE.Vector3(0, 1, 0);

function hash(value) {
  let n = 2166136261;
  for (const c of String(value)) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  n ^= n >>> 16;
  n = Math.imul(n, 0x7feb352d);
  n ^= n >>> 15;
  n = Math.imul(n, 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function clearPoint(x, y, rings, margin, blocked) {
  return inPoly(x, y, rings) && !blocked(x, y, margin) && distRings(x, y, rings) >= margin;
}
function plotScale(rect, margin) {
  // 窄小地塊仍須留下邊界淨空；縮小植株和行距，而不是放寬避障或把植株裁到地塊外。
  return Math.min(1, Math.max(0.48, Math.min(rect.L, rect.W) / (margin * 2 + 1)));
}
export function orchardFrame(f, surf) {
  const rect = minRect(f.rings);
  // 坡地的果樹與茶樹都讓長列貼著局部等高線；藤架等設施仍遵從地塊外框。
  if (f.crop !== 'tea' && f.kind !== 'orchard') return rect;
  const slope = slopeAt(surf, rect.cx, rect.cy);
  // 平地或極緩坡沒有可靠的坡向，保留地塊主軸而非 atan2(0, 0) 的固定方向。
  if (Math.hypot(slope.x, slope.y) < 0.015) return rect;
  const ang = Math.atan2(slope.y, slope.x) + Math.PI / 2;
  const c = Math.abs(Math.cos(ang - rect.ang)),
    s = Math.abs(Math.sin(ang - rect.ang));
  return { ...rect, ang, L: c * rect.L + s * rect.W, W: c * rect.W + s * rect.L };
}
function slopeAt(surf, x, y) {
  const d = Math.max(1, (2 * surf.half) / surf.N);
  const dx = sampleE(surf.E, surf.half, surf.N, x + d, y) - sampleE(surf.E, surf.half, surf.N, x - d, y);
  const dy = sampleE(surf.E, surf.half, surf.N, x, y + d) - sampleE(surf.E, surf.half, surf.N, x, y - d);
  return { x: dx / (2 * d), y: dy / (2 * d) };
}

function lattice(rect, spacing, margin, cap, key, fn, stagger = 0) {
  // 薄化會略過六分之一格點，故先保留足夠候選點讓大地塊仍能覆蓋兩端。
  const candidateCap = Math.ceil((cap * 6) / 5);
  while (
    Math.max(1, Math.floor((rect.L - margin * 2) / spacing) + 1) *
      Math.max(1, Math.floor((rect.W - margin * 2) / spacing) + 1) >
    candidateCap
  )
    spacing += 3.5;

  const c = Math.cos(rect.ang),
    s = Math.sin(rect.ang),
    cols = Math.max(1, Math.floor((rect.L - margin * 2) / spacing) + 1),
    rows = Math.max(1, Math.floor((rect.W - margin * 2) / spacing) + 1),
    phase = Math.floor(hash(key) * 3);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      // 3×2 規律薄化：保持等距行列，避免大地塊成為過密點雲。
      if ((i + 2 * j + phase) % 6 === 5) continue;
      // 奇偶列只沿等高線方向交錯，不破壞坡地排水與視覺上的層次。
      const u = (i - (cols - 1) / 2) * spacing + (j & 1 ? stagger : 0),
        v = (j - (rows - 1) / 2) * spacing;
      if (fn(rect.cx + u * c - v * s, rect.cy + u * s + v * c) === false) return;
    }
}

function radialLeaves(arms, rise) {
  const positions = [],
    indices = [];
  for (let i = 0; i < arms; i++) {
    const a = (i * Math.PI * 2) / arms,
      c = Math.cos(a),
      s = Math.sin(a),
      side = 0.22,
      base = positions.length / 3;
    positions.push(0, 0, 0, -s * side, rise * 0.38, c * side, c, rise, s, s * side, rise * 0.38, -c * side);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
function makeBatch(group, name, geometry, material, rows) {
  if (!rows.length) return;
  const mesh = new THREE.InstancedMesh(geometry, material, rows.length),
    matrix = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    p = new THREE.Vector3(),
    scale = new THREE.Vector3();
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = false;
  rows.forEach((row, i) => {
    q.setFromAxisAngle(UP, row.angle || 0);
    matrix.compose(p.set(row.x * S, row.z * S, -row.y * S), q, scale.set(row.sx * S, row.sy * S, row.sz * S));
    mesh.setMatrixAt(i, matrix);
    if (row.tint) mesh.setColorAt(i, new THREE.Color(row.tint));
  });
  mesh.instanceMatrix.needsUpdate = true;
  group.add(mesh);
}

export function createOrchards({ features, surf, cover, lowPower = false, blocked = () => false } = {}) {
  const group = new THREE.Group();
  group.name = 'orchards';
  const counts = {
      features: 0,
      tea: 0,
      trees: 0,
      betel: 0,
      banana: 0,
      pineapple: 0,
      grape: 0,
      nursery: 0,
      greenhouse: 0,
    },
    sites = [];
  if (!surf?.E || !Number.isFinite(surf.half) || !Number.isFinite(surf.N) || !Array.isArray(features)) {
    group.userData = { counts, sites };
    return group;
  }
  const tea = [],
    trees = [],
    trunks = [],
    betelLeaf = [],
    betelTrunk = [],
    bananaLeaf = [],
    bananaTrunk = [],
    pineapple = [],
    grapePost = [],
    grapeRoof = [],
    nursery = [],
    greenhouseFrame = [],
    greenhouseRoof = [];
  const rowsFor = (type, rows, cap, f, rect, spacing, margin, angle, mutate, stagger = 0, adapt = true) => {
    let n = 0;
    const scale = adapt ? plotScale(rect, margin) : 1;
    const clear = margin * scale;
    lattice(rect, spacing * scale, clear, cap, `${f.id || f.name || type}:${type}`, (x, y) => {
      if (n >= cap) return false;
      if (!clearPoint(x, y, f.rings, clear, blocked)) return;
      const z = sampleE(surf.E, surf.half, surf.N, x, y);
      if (!Number.isFinite(z)) return;
      const row = { x, y, z, angle, sx: 1, sy: 1, sz: 1 };
      mutate(row, z, x, y, scale);
      if (row.reject) return;
      if (type==='tree' || type==='tea') {
        const evidence=coverAt(cover,x,y);
        const factor = evidence===10 ? 1.12 : [60,50,80].includes(evidence) ? .84 : 1;
        if(factor!==1)row.sx=Math.min(Math.max(row.sx,clear),row.sx*factor);
        if(factor!==1)row.sz=Math.min(Math.max(row.sz,clear),row.sz*factor);
      }
      rows.push(row);
      sites.push({ x, y, z, type, clear, feature: f.id || f.name || type, angle });
      n++;
    }, stagger);
    return n;
  };
  const ordered = features
    .filter(
      (f) =>
        f?.rings?.[0]?.length >= 3 &&
        ['orchard', 'vineyard', 'plant_nursery', 'greenhouse_horticulture', 'greenhouse'].includes(f.kind),
    )
    .slice()
    .sort((a, b) => hash(a.id || a.name || '') - hash(b.id || b.name || ''))
    .slice(0, lowPower ? 24 : MAX_FEATURES);
  for (const f of ordered) {
    if (polyArea(f.rings) < 36) continue;
    const rect = orchardFrame(f, surf);
    if (!(rect.L >= 4 && rect.W >= 4)) continue;
    counts.features++;
    const crop = CROPS.has(f.crop) ? f.crop : '',
      greenhouse = f.kind === 'greenhouse' || f.kind === 'greenhouse_horticulture',
      nurseryFeature = f.kind === 'plant_nursery',
      grape = (!f.conflict && f.kind === 'vineyard') || crop === 'grape';
    if (greenhouse) {
      // 中心點以半個最大尺寸保留實際整棟淨空；不是只用一個任意的小 buffer。
      const width = 8,
        depth = 14,
        margin = depth / 2 + 0.8,
        cap = lowPower ? 2 : 6;
      counts.greenhouse += rowsFor(
        'greenhouse',
        greenhouseFrame,
        cap,
        f,
        rect,
        Math.max(width, depth) + 2,
        margin,
        rect.ang,
        (row, z, x, y) => {
          const c = Math.cos(rect.ang),
            s = Math.sin(rect.ang),
            footprint = [];
          for (let i = -4; i <= 4; i++)
            for (let j = -7; j <= 7; j += 2) footprint.push([x + i * c - j * s, y + i * s + j * c]);
          if (!footprint.every(([px, py]) => clearPoint(px, py, f.rings, 0.8, blocked))) {
            row.reject = true;
            return;
          }
          row.z = z + 1.6;
          row.sx = width;
          row.sy = 3.2;
          row.sz = depth;
          greenhouseRoof.push({ x, y, z: z + 3.2, angle: rect.ang, sx: width * 0.98, sy: 0.18, sz: depth * 0.98 });
        },
        0,
        false,
      );
    } else if (nurseryFeature)
      counts.nursery += rowsFor('nursery', nursery, lowPower ? 18 : 42, f, rect, 4.5, 1.2, rect.ang, (row, z, x, y, scale) => {
        row.z += 0.2 * scale;
        row.sx = 2.5 * scale;
        row.sy = 0.4 * scale;
        row.sz = 1.15 * scale;
      });
    else if (crop === 'tea') {
      const contour = rect.ang;
      counts.tea += rowsFor('tea', tea, lowPower ? 32 : 76, f, { ...rect, ang: contour }, 3.5, 1.05, contour, (row, z, x, y, scale) => {
        row.z += 0.32 * scale;
        // 小幅且固定的大小差異，保留機械式 instancing 的低成本，避免整片茶園像平面圖樣。
        const tier = 0.92 + hash(`${f.id || f.name || 'tea'}:${Math.round(z * 2)}:${x}:${y}`) * 0.16;
        row.sx = row.sz = 1.25 * tier * scale;
        row.sy = 0.64 * tier * scale;
      }, 1.15);
    } else if (grape) {
      const n = rowsFor('grape', grapePost, lowPower ? 32 : 76, f, rect, 7, 1.8, rect.ang, (row, z, x, y, scale) => {
        row.z += 1.05 * scale;
        row.sx = 0.16 * scale;
        row.sy = 2.1 * scale;
        row.sz = 0.16 * scale;
        grapeRoof.push({ ...row, z: row.z + 1.05 * scale, sx: 3.25 * scale, sy: 0.14 * scale, sz: 1.05 * scale });
      });
      counts.grape += n;
    } else if (crop === 'betel') {
      const n = rowsFor('betel', betelLeaf, lowPower ? 32 : 76, f, rect, 6.5, 1.8, rect.ang, (row, z, x, y, scale) => {
        row.z += 4.2 * scale;
        row.sx = 1.7 * scale;
        row.sy = 1.15 * scale;
        row.sz = 1.7 * scale;
        betelTrunk.push({ ...row, z: row.z - 2.1 * scale, sx: 0.17 * scale, sy: 4.2 * scale, sz: 0.17 * scale });
      });
      counts.betel += n;
    } else if (crop === 'banana' || crop === 'papaya') {
      const n = rowsFor('banana', bananaLeaf, lowPower ? 32 : 76, f, rect, 7.5, 2.2, rect.ang, (row, z, x, y, scale) => {
        const h = (crop === 'papaya' ? 4.1 : 3.2) * scale;
        row.z += h;
        row.sx = 2.2 * scale;
        row.sy = 1.25 * scale;
        row.sz = 2.2 * scale;
        bananaTrunk.push({ ...row, z: row.z - h / 2, sx: 0.3 * scale, sy: h, sz: 0.3 * scale });
      });
      counts.banana += n;
    } else if (crop === 'pineapple')
      counts.pineapple += rowsFor('pineapple', pineapple, lowPower ? 32 : 76, f, rect, 3.3, 0.9, rect.ang, (row, z, x, y, scale) => {
        row.sx = 0.78 * scale;
        row.sy = 0.62 * scale;
        row.sz = 0.78 * scale;
      });
    else {
      const n = rowsFor('tree', trees, lowPower ? 32 : 76, f, rect, 8.5, 2.95, rect.ang, (row, z, x, y, scale) => {
        const [w, r, tint] = crowns[crop] || [2.35, 2.35, 0x4c7b31];
        const h = (1.8 + hash(`${row.x}:${row.y}`) * 0.8) * scale;
        trunks.push({ ...row, z: row.z + h / 2, sx: 0.26 * scale, sy: h, sz: 0.26 * scale });
        row.z += h + r * 0.65 * scale;
        const growth = .86 + .14*hash('crown:'+row.x+':'+row.y);
        row.sx = w*growth*scale;
        row.sz = w*(crop==='mango' ? .86 : .95)*growth*scale;
        row.sy = r*growth*scale;
        row.tint = tint;
      }, 2.8);
      counts.trees += n;
    }
  }
  const leaf = new THREE.MeshStandardMaterial({ color: 0x4c7b31, roughness: 1, side: THREE.DoubleSide }),
    teaLeaf = new THREE.MeshStandardMaterial({ color: 0x3f6a2a, roughness: 1 }),
    bark = new THREE.MeshStandardMaterial({ color: 0x75513a, roughness: 1 }),
    frame = new THREE.MeshStandardMaterial({ color: 0x879a91, roughness: 0.7, metalness: 0.3 }),
    glass = new THREE.MeshStandardMaterial({
      color: 0xc7ddd2,
      roughness: 0.28,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
    tray = new THREE.MeshStandardMaterial({ color: 0x536349, roughness: 0.9 });
  makeBatch(
    group,
    'orchard-crowns',
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ roughness: 1 }),
    trees,
  );
  makeBatch(group, 'orchard-trunks', new THREE.CylinderGeometry(1, 1, 1, 5), bark, trunks);
  makeBatch(group, 'tea-bushes', new THREE.SphereGeometry(1, 6, 4), teaLeaf, tea);
  makeBatch(group, 'betel-crowns', radialLeaves(7, 0.75), leaf, betelLeaf);
  makeBatch(group, 'betel-poles', new THREE.CylinderGeometry(1, 1, 1, 5), bark, betelTrunk);
  makeBatch(group, 'banana-leaves', radialLeaves(6, 0.55), leaf, bananaLeaf);
  makeBatch(group, 'banana-trunks', new THREE.CylinderGeometry(1, 1, 1, 6), bark, bananaTrunk);
  makeBatch(group, 'pineapple-rosettes', radialLeaves(8, 0.55), teaLeaf, pineapple);
  makeBatch(group, 'grape-posts', new THREE.BoxGeometry(1, 1, 1), bark, grapePost);
  makeBatch(group, 'grape-canopies', new THREE.BoxGeometry(1, 1, 1), leaf, grapeRoof);
  makeBatch(group, 'nursery-trays', new THREE.BoxGeometry(1, 1, 1), tray, nursery);
  makeBatch(group, 'greenhouse-frames', new THREE.BoxGeometry(1, 1, 1), frame, greenhouseFrame);
  makeBatch(group, 'greenhouse-roofs', new THREE.BoxGeometry(1, 1, 1), glass, greenhouseRoof);
  group.userData = { counts, sites };
  return group;
}
