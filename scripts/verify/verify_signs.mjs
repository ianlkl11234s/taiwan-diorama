// Projecting signs hang on their own wall, over open pavement, never in the carriageway.
import assert from 'node:assert/strict';
import { projectingSigns } from '../../web/signs.js';

const box = (x, y, w, d, h, more = {}) => ({ h, rings: [[[x, y], [x + w, y], [x + w, y + d], [x, y + d]]], ...more });
// Two terraces either side of a street along y = 0, one ring clockwise, and a block behind.
const blds = [...Array.from({ length: 30 }, (_, i) => box(i * 12 - 180, 9, 12, 14, 7 + (i % 5) * 4)), ...Array.from({ length: 30 }, (_, i) => box(i * 12 - 180, -23, 12, 14, 13)), box(-100, 60, 30, 20, 14), box(-60, 60, 10, 10, 4), box(200, 9, 12, 14, 12, { t: 1 })];
blds[3].rings[0].reverse();
const hit = (x, y) => blds.findIndex(({ rings: [r] }) => { const X = r.map((p) => p[0]), Y = r.map((p) => p[1]); return x > Math.min(...X) && x < Math.max(...X) && y > Math.min(...Y) && y < Math.max(...Y); });
const options = { blds, tops: blds.map((b) => b.h + 4), picker: { pick: hit }, nearRoad: (x, y) => ({ c: 'tertiary', distance: Math.abs(y), radius: 5 }), streetClear: (x, y, c) => Math.abs(y) >= 5 + c };
const a = projectingSigns(options), b = projectingSigns(options), mesh = a.group.children[0], e = mesh.instanceMatrix.array;
assert(a.counts.signs > 25 && a.counts.signs < 160, `${a.counts.signs} signs`);
for (let i = 0; i < mesh.count; i++) {
  const x = e[i * 16 + 12] * 1000, y = -e[i * 16 + 14] * 1000, z = e[i * 16 + 13] * 1000;
  assert(hit(x, y) < 0 && Math.abs(y) > 5 && Math.abs(y) < 9, `sign at ${x},${y}`);
  assert(z > 4 + 3.4 && z < 4 + 23, 'signs clear head height and stay below the roof');
}
assert.deepEqual([...e], [...b.group.children[0].instanceMatrix.array]);
assert.equal(projectingSigns({ ...options, lowPower: true }).counts.signs, 0);
assert.equal(projectingSigns({ ...options, nearRoad: () => ({ c: 'motorway', distance: 6, radius: 5 }) }).counts.signs, 0);
assert.equal(projectingSigns({ ...options, blds: blds.map((q) => ({ ...q, poi: 'edu' })) }).counts.signs, 0);
a.update(5); assert.equal(a.group.visible, false); a.update(0.3); assert.equal(a.group.visible, true);
console.log(JSON.stringify({ status: 'pass', signs: a.counts.signs }));
