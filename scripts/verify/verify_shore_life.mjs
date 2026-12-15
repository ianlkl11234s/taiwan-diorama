#!/usr/bin/env node
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createShoreLife } from '../../web/shore-life.js';
import { sampleE } from '../../web/geometry.js';

const surf = { half: 100, N: 2, seaLevel: 0, E: new Float32Array([2, 2, 2, 2, 2, -3, 2, -3, -3]) };
const square = (kind, x0, y0, x1, y1) => ({
  kind,
  rings: [
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
  ],
});
const blocked = (x, y, _margin, allowWater) => (!allowWater && x > 50) || (allowWater && x < 50);

const group = createShoreLife({
  surf,
  blocked,
  clipRing: [
    [-90, -90],
    [90, -90],
    [90, 90],
    [-90, 90],
  ],
  features: [
    square('beach', -90, 5, 5, 90),
    square('beach_resort', -80, 10, -5, 80),
    square('beach_resort', 20, 10, 80, 80), // 不與 beach 相交，不能生成人群或陽傘
    square('pier', -30, 5, -5, 30),
    {
      kind: 'breakwater',
      pts: [
        [-60, -60],
        [-10, -60],
        [10, -40],
      ],
    },
    square('harbour', 25, -90, 90, -5),
    square('marina', -90, -90, -30, -5), // allowWater 遮罩會拒絕，不能生船
  ],
});
assert.ok(group.isGroup);
assert.equal(group.name, 'shore-life');
assert.ok(group.getObjectByName('shore-pier-surface'));
assert.ok(group.getObjectByName('shore-structure-lines'));
assert.ok(group.userData.counts.umbrellas > 0);
assert.ok(group.userData.counts.people > 0);
assert.ok(group.userData.counts.boats > 0, '港區明確水面才可有漁船');
assert.ok(
  group.userData.counts.umbrellas <= 8 && group.userData.counts.people <= 24 && group.userData.counts.boats <= 8,
);

// x=東、y=北 必須輸出成世界 x=東、z=南（-y），且平面正面朝上而非穿進地表。
const pier = group.getObjectByName('shore-pier-surface');
const pierPos = pier.geometry.getAttribute('position');
const pierNormal = pier.geometry.getAttribute('normal');
assert.ok(
  [...Array(pierPos.count).keys()].some(
    (i) => Math.abs(pierPos.getX(i) + 0.03) < 1e-6 && Math.abs(pierPos.getZ(i) + 0.005) < 1e-6,
  ),
);
assert.ok([...Array(pierNormal.count).keys()].every((i) => pierNormal.getY(i) > 0.99));

// 線的 local Y 要保留每段實際公尺長；不得因 normalize 後誤成 1 km 長。
const linework = group.getObjectByName('shore-structure-lines');
const instance = new THREE.Matrix4();
const lineLengths = [];
for (let i = 0; i < linework.count; i++) {
  linework.getMatrixAt(i, instance);
  lineLengths.push(new THREE.Vector3().setFromMatrixColumn(instance, 1).length() / 0.001);
}
const segmentLength = ([x0, y0], [x1, y1]) => {
  const height = (x, y) => Math.max(sampleE(surf.E, surf.half, surf.N, x, y), surf.seaLevel) + 1.55;
  return Math.hypot(x1 - x0, y1 - y0, height(x1, y1) - height(x0, y0));
};
const expectedLineLengths = [
  segmentLength([-60, -60], [-35, -60]),
  segmentLength([-35, -60], [-10, -60]),
  segmentLength([-10, -60], [10, -40]),
];
lineLengths.forEach((length, i) =>
  assert.ok(Math.abs(length - expectedLineLengths[i]) < 1e-3, '矩陣須保留該段實際公尺長'),
);
assert.ok(
  lineLengths.every((length) => length < 40),
  '分批線段不得穿越為 1 km 假長度',
);

// 人與傘都來自不同的候選格，位置不可重疊。
const pole = group.getObjectByName('shore-umbrella-poles');
const people = group.getObjectByName('shore-beach-people');
const poleMatrix = new THREE.Matrix4(),
  personMatrix = new THREE.Matrix4(),
  polePoint = new THREE.Vector3(),
  personPoint = new THREE.Vector3();
for (let i = 0; i < pole.count; i++)
  for (let j = 0; j < people.count; j++) {
    pole.getMatrixAt(i, poleMatrix);
    people.getMatrixAt(j, personMatrix);
    polePoint.setFromMatrixPosition(poleMatrix);
    personPoint.setFromMatrixPosition(personMatrix);
    assert.ok(polePoint.distanceTo(personPoint) / 0.001 > 5, '人與傘不可重疊');
  }

const noEvidence = createShoreLife({ surf, blocked: () => false, features: [square('beach_resort', -80, 5, -5, 80)] });
assert.equal(noEvidence.userData.counts.umbrellas, 0);
assert.equal(noEvidence.userData.counts.people, 0);
assert.equal(noEvidence.userData.counts.boats, 0);

const low = createShoreLife({
  surf,
  lowPower: true,
  blocked: () => false,
  features: [
    square('beach', -90, 5, 5, 90),
    square('beach_resort', -80, 10, -5, 80),
    square('harbour', 5, -90, 90, -5),
  ],
});
assert.ok(low.userData.counts.umbrellas <= 4 && low.userData.counts.people <= 10 && low.userData.counts.boats <= 4);
for (const object of low.children)
  if (object.isInstancedMesh) assert.ok(object.instanceMatrix.array.every(Number.isFinite));
console.log('verify_shore_life: ok', group.userData.counts, low.userData.counts);
