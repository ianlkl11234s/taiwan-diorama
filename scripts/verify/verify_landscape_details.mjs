import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLandscapeDetails, drawLandscape } from '../../web/landscape-details.js';

const square = (x, y, d = 40) => [
  [x, y],
  [x + d, y],
  [x + d, y + d],
  [x, y + d],
];
const surf = { half: 200, N: 2, E: new Float32Array(9).fill(12) };
const features = [
  { id: 'solar', kind: 'solar', rings: [square(-150, -150, 70)] },
  { id: 'port', kind: 'container_terminal', rings: [square(-60, -60)] },
  { id: 'park', kind: 'park', rings: [square(10, 10)] },
  { id: 'rock', kind: 'bare_rock', rings: [square(70, 70)] },
  { id: 'mangrove', kind: 'mangrove', rings: [square(120, 120)] },
];
const group = createLandscapeDetails({ features, surf, blocked: (x, y, margin, allowWater) => !allowWater && x > 115 });
assert.equal(group.name, 'landscape-details');
assert.ok(group.children.length >= 4);
assert.ok(group.userData.counts.panels > 0 && group.userData.counts.containers > 0);
assert.ok(group.userData.counts.mangroves > 0, '紅樹林可在主場景明確允許的濕地水位上取樣');
for (const child of group.children) assert.ok(child.instanceMatrix.array.every(Number.isFinite));
const panels = group.getObjectByName('landscape-solar-panels');
const stacks = group.getObjectByName('landscape-container-stacks');
const matrix = new THREE.Matrix4(),
  position = new THREE.Vector3(),
  scale = new THREE.Vector3(),
  rotation = new THREE.Quaternion();
panels.getMatrixAt(0, matrix);
matrix.decompose(position, rotation, scale);
assert.ok(
  Math.abs(position.y - 12.08e-3) < 1e-8 && Math.abs(scale.x - 3.8e-3) < 1e-8,
  '面板必須以實際公尺尺度貼齊地形',
);
const stackSites = [];
for (let i = 0; i < stacks.count; i++) {
  stacks.getMatrixAt(i, matrix);
  matrix.decompose(position, rotation, scale);
  stackSites.push(position.clone());
}
for (let i = 0; i < stackSites.length; i++)
  for (let j = 0; j < i; j++) assert.ok(stackSites[i].distanceTo(stackSites[j]) >= 0.0031, '貨櫃中心距離不得重疊');
const sportOnly = createLandscapeDetails({
  features: [
    { id: 'sport', kind: 'pitch', rings: [square(0, 0)] },
    { id: 'track', kind: 'track', rings: [square(60, 0)] },
  ],
  surf,
  blocked: () => false,
});
assert.equal(sportOnly.userData.counts.trees, 0, '球場與跑道不得放置校園／公園樹木');
const low = createLandscapeDetails({ features, surf, lowPower: true, blocked: () => false });
const total = (o) => Object.values(o.userData.counts).reduce((a, b) => a + b, 0);
assert.ok(total(low) <= 28, 'lowPower 的總 instance 數必須受全域上限控制');
const many = createLandscapeDetails({
  features: Array.from({ length: 40 }, (_, i) => ({
    id: `many-${i}`,
    kind: 'solar',
    rings: [square(-180 + (i % 6) * 58, -180 + Math.floor(i / 6) * 48, 42)],
  })),
  surf,
  blocked: () => false,
});
assert.ok(total(many) <= 72, '一般模式的總 instance 數必須受全域上限控制');

const calls = [];
const ctx = new Proxy(
  {
    save() {
      calls.push('save');
    },
    restore() {
      calls.push('restore');
    },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    fill() {
      calls.push('fill');
    },
    stroke() {calls.push('stroke')},
    clip() {
      calls.push('clip');
    },
    setLineDash() {},
  },
  {
    set(o, k, v) {
      o[k] = v;
      return true;
    },
  },
);
drawLandscape(ctx, { kind: 'pitch', sport: 'soccer', rings: [square(0, 0)] });
drawLandscape(ctx, { kind: 'runway', rings: [square(0, 0, 120)] });
assert.equal(ctx.fillStyle,'#646d71');
const prior=calls.length;
drawLandscape(ctx,{kind:'solar',rings:[square(0,0,120),square(0,0,20)]});
assert.ok(calls.slice(prior).includes('clip') && calls.slice(prior).filter(x=>x==='stroke').length>1);
drawLandscape(ctx, { kind: 'not-a-source-kind', rings: [square(0, 0)] });
assert.equal(
  calls.filter((v) => v === 'save').length,
  calls.filter((v) => v === 'restore').length,
  'Canvas state 必須隔離',
);
assert.equal(calls.filter((v) => v === 'fill').length, 3, '光電場、球場與跑道面必須用 fill 繪製');
assert.ok(calls.includes('clip'), '球場與跑道標線必須裁切在原始範圍內');
console.log('verify_landscape_details: ok', group.userData.counts);
