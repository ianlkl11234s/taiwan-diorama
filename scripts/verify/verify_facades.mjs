// Facade windows are laid out per wall. Check the wall frames the shader reads,
// and that the faster building lookup still agrees with a plain search.
import assert from 'node:assert/strict';
import { buildingGeometry, BuildingPicker, pointInPoly } from '../../web/geometry.js';
import { wallFrames, WALL, FACADE_GLSL } from '../../web/facades.js';

const box = (x, y, w, d, h, more = {}) => ({ h, rings: [[[x, y], [x + w, y], [x + w, y + d], [x, y + d]]], ...more });
const N = 16, half = 100, surf = { E: new Float32Array((N + 1) ** 2), WL: new Float32Array((N + 1) ** 2).fill(NaN), N, M: N + 1, half, step: (2 * half) / N, seaLevel: null };
const blds = [box(0, 0, 12, 8, 12), box(12, 0, 12, 8, 12), box(-60, -60, 50, 30, 7), box(40, 40, 14, 10, 8, { t: 1 }), box(-60, 40, 60, 20, 12)];
const picker = new BuildingPicker(blds, 40), geometry = buildingGeometry(blds, surf);
wallFrames(geometry, blds, picker);
const { aWall, aBid, normal } = geometry.attributes;
assert.equal(aWall.count, aBid.count);
const walls = blds.map(() => []);
for (let i = 0; i < aWall.count; i++) if (aWall.getY(i) > 0 && aWall.getX(i) > 0) walls[aBid.getX(i)].push({ L: aWall.getY(i) / 10, u: aWall.getX(i) / 10, kind: aWall.getZ(i), nx: normal.getX(i) });
for (const [i, list] of walls.entries()) {
  assert.equal(list.length, 8, `building ${i} has four framed walls`);
  assert(list.every((w) => w.u === w.L), 'positions run from corner to corner');
}
assert(walls[0].every((w) => w.kind === (w.nx > 0.5 ? WALL.party : WALL.plain)), 'only the shared side is blind');
assert(walls[2].every((w) => w.kind === WALL.shed), 'a long low hall is a shed');
assert(walls[3].every((w) => w.kind === WALL.temple));
assert(walls[4].every((w) => w.kind === WALL.plain), 'a four-storey school is not a shed');
let seed = 7;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const town = Array.from({ length: 400 }, () => box((R() - 0.5) * 600, (R() - 0.5) * 600, 6 + R() * 70, 6 + R() * 30, 3 + R() * 40));
const lookup = new BuildingPicker(town, 40);
for (let i = 0; i < 4000; i++) {
  const x = (R() - 0.5) * 700, y = (R() - 0.5) * 700;
  const plain = town.reduce((best, b, id) => (pointInPoly(x, y, b.rings) && (best < 0 || b.h > town[best].h) ? id : best), -1);
  assert.equal(lookup.pick(x, y, 0), plain);
}
// Temple roofs of any proportion stay finite, face outwards and keep to a short overhang.
for (const [L, D, h] of [[14, 10, 8], [44, 22, 11], [60, 14, 6], [9, 8, 4], [26, 25, 20]]) {
  const t = box(-L / 2, -D / 2, L, D, h, { t: 1, rect: { cx: 0, cy: 0, L, W: D, ang: 0 } }), g = buildingGeometry([t], surf).attributes;
  let rise = 0, tiles = 0;
  for (let i = 0; i < g.position.count; i++) {
    const [x, y, z] = [g.position.getX(i) * 1000, g.position.getY(i) * 1000, g.position.getZ(i) * 1000];
    assert(Number.isFinite(x + y + z + g.normal.getX(i) + g.normal.getY(i)));
    assert(Math.abs(x) <= L / 2 + 1.8 && Math.abs(z) <= D / 2 + 1.8, `roof ${L}x${D} overhangs too far`);
    rise = Math.max(rise, y - h); if (Math.abs(g.aColor.getX(i) - 0.43) < 0.001) { tiles++; assert(g.normal.getY(i) > 0.2, 'tiled slopes face up'); }
  }
  assert(rise > 1.5 && rise < 9.5, `roof ${L}x${D} rises ${rise}`);
  assert(tiles > 100);
}
for (const [a, b] of ['()', '{}']) assert.equal(FACADE_GLSL.split(a).length, FACADE_GLSL.split(b).length);
console.log(JSON.stringify({ status: 'pass', walls: walls.flat().length / 2 }));
