#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createOrchards, orchardFrame } from '../../web/orchards.js';
import { S, sampleE } from '../../web/geometry.js';

const surf = { half: 100, N: 2, E: new Float32Array([2, 12, 22, 2, 12, 22, 2, 12, 22]) };
const outer = [
  [-70, -70],
  [70, -70],
  [70, 70],
  [-70, 70],
];
const hole = [
  [-12, -12],
  [12, -12],
  [12, 12],
  [-12, 12],
];
const blocked = (x, y, margin) => x > 35 - margin && x < 50 + margin && y > -45 - margin && y < 45 + margin;
const features = [
  { kind: 'orchard', crop: 'tea', id: 'tea', rings: [outer, hole] },
  {
    kind: 'orchard',
    crop: 'banana',
    id: 'banana',
    rings: [
      [
        [15, -65],
        [66, -65],
        [66, -48],
        [15, -48],
      ],
    ],
  },
  {
    kind: 'orchard',
    crop: 'betel',
    id: 'betel',
    rings: [
      [
        [-66, 18],
        [-18, 18],
        [-18, 65],
        [-66, 65],
      ],
    ],
  },
  {
    kind: 'vineyard',
    crop: 'grape',
    id: 'grape',
    rings: [
      [
        [15, 48],
        [66, 48],
        [66, 66],
        [15, 66],
      ],
    ],
  },
  {
    kind: 'orchard',
    crop: 'pineapple',
    id: 'pineapple',
    rings: [
      [
        [-66, -14],
        [-18, -14],
        [-18, 12],
        [-66, 12],
      ],
    ],
  },
  {
    kind: 'plant_nursery',
    crop: '',
    id: 'nursery',
    rings: [
      [
        [-66, -65],
        [-18, -65],
        [-18, -48],
        [-66, -48],
      ],
    ],
  },
  {
    kind: 'greenhouse',
    crop: '',
    id: 'greenhouse',
    rings: [
      [
        [-66, -44],
        [-18, -44],
        [-18, -16],
        [-66, -16],
      ],
    ],
  },
];
const flat = { half: 100, N: 2, E: new Float32Array(9) };
assert.equal(orchardFrame(features[1], flat).ang, 0, '平地果園應保留地塊原方向');
const group = createOrchards({ features, surf, lowPower: false, blocked });
assert.equal(group.name, 'orchards');
assert.ok(group.children.length >= 8, '各種作物應合併成批次');
assert.ok(group.userData.counts.tea > 0 && group.userData.counts.banana > 0 && group.userData.counts.betel > 0);
assert.ok(group.userData.counts.grape > 0 && group.userData.counts.nursery > 0 && group.userData.counts.greenhouse > 0);
assert.ok(group.userData.counts.pineapple > 0);
assert.ok(
  group.userData.sites.every((p) => !(p.x > -12 && p.x < 12 && p.y > -12 && p.y < 12)),
  '孔洞不可落點',
);
assert.ok(
  group.userData.sites.every((p) => !blocked(p.x, p.y, p.clear)),
  'blocked 區不可落點',
);
assert.ok(
  group.userData.sites.every((p) => Math.abs(p.z - sampleE(surf.E, surf.half, surf.N, p.x, p.y)) < 1e-6),
  '每個落點都須取實際地面高度',
);
const tea = group.userData.sites.filter((p) => p.type === 'tea');
const teaRows = new Map();
for (const p of tea) teaRows.set(p.x.toFixed(6), [...(teaRows.get(p.x.toFixed(6)) || []), p]);
assert.ok(
  [...teaRows.values()].some((row) => row.length > 2 && row.every((p) => Math.abs(p.z - row[0].z) < 1e-6)),
  '茶園在 x 向坡地應沿 y 向等高線排列',
);
assert.ok(
  new Set(tea.map((p) => (((p.y % 3.5) + 3.5) % 3.5).toFixed(4))).size > 1,
  '茶園奇偶列應以固定偏移交錯，避免平面格點感',
);
assert.ok(
  tea.every((p) => Math.abs(Math.sin(p.angle) - 1) < 1e-6),
  '茶園列向應與 x 向坡度垂直，順應局部等高線',
);
const orchard = group.userData.sites.filter((p) => p.feature === 'banana');
assert.ok(
  orchard.length && orchard.every((p) => Math.abs(Math.sin(p.angle) - 1) < 1e-6),
  '坡地果園亦應採用與坡度垂直的局部等高線列向',
);
const repeat = createOrchards({ features, surf, lowPower: false, blocked });
assert.deepEqual(repeat.userData.sites, group.userData.sites, '植栽排列須可重現');
const centerY = (mesh) => {
  const m = mesh.instanceMatrix.array;
  return m[13];
};
assert.ok(centerY(group.getObjectByName('nursery-trays')) > -0.01, '苗圃托盤中心不得落在地面下');
assert.ok(centerY(group.getObjectByName('greenhouse-frames')) > 0.001, '溫室框架中心不得懸空或埋入地面');
assert.ok(
  group.getObjectByName('orchard-crowns') === undefined ||
    group.getObjectByName('orchard-crowns').geometry.type === 'IcosahedronGeometry',
);
assert.notEqual(
  group.getObjectByName('banana-leaves').geometry.attributes.position.count,
  group.getObjectByName('pineapple-rosettes').geometry.attributes.position.count,
  '香蕉與鳳梨必須使用不同放射葉型',
);
for (const mesh of group.children) assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
const low = createOrchards({ features, surf, lowPower: true, blocked });
assert.ok(low.userData.sites.length <= group.userData.sites.length, 'lowPower 應降低密度');
const empty = createOrchards({ features: [], surf, blocked });
assert.equal(empty.children.length, 0);
console.log('verify_orchards: ok', JSON.stringify(group.userData.counts));
