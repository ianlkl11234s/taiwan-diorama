// Roof plant must sit on its own roof, clear of lift houses and tanks, and be repeatable.
import assert from 'node:assert/strict';
import { rooftops } from '../../web/rooftops.js';

const box = (x, y, w, d, h, more = {}) => ({ h, rings: [[[x, y], [x + w, y], [x + w, y + d], [x, y + d]]], ...more });
const L = { h: 9, rings: [[[-100, -100], [-20, -100], [-20, -60], [-60, -60], [-60, -20], [-100, -20]]] };
const blds = [L, ...Array.from({ length: 24 }, (_, i) => box((i % 6) * 70 - 200, 20 + Math.floor(i / 6) * 60, 40 + i, 30, 6 + i * 2)), ...Array.from({ length: 18 }, (_, i) => box((i % 6) * 70 - 200, 300 + Math.floor(i / 6) * 60, 50, 36, 9)), box(150, -100, 60, 40, 10, { t: 1 }), box(150, -40, 60, 40, 10, { lm: 'x' }), box(-190, -100, 8, 8, 9), box(-90, -90, 8, 8, 3, { on: 0 })];
const tops = blds.map((b) => b.h + 5), made = () => rooftops({ blds, tops, tanks: [[-70, -80, 2, 2, 0, 0]], inside: () => true });
const a = made(), b = made(), rows = [];
for (const mesh of a.group.children) for (let i = 0; i < mesh.count; i++) { const e = mesh.instanceMatrix.array, k = i * 16; rows.push([e[k + 12] * 1000, -e[k + 14] * 1000, e[k + 13] * 1000]); }
assert(a.counts.units > 60 && a.counts.panels > 40 && a.counts.roofs > 20, JSON.stringify(a.counts));
for (const [x, y, z] of rows) {
  assert(Number.isFinite(x + y + z));
  const id = blds.findIndex((q) => q.on === undefined && !q.t && !q.lm && (q === L ? x > -100 && x < -20 && y > -100 && y < -20 && !(x > -60 && y > -60) : x > q.rings[0][0][0] && x < q.rings[0][1][0] && y > q.rings[0][0][1] && y < q.rings[0][2][1]));
  assert(id >= 0, `unit off its roof at ${x},${y}`);
  assert(z > tops[id] && z < tops[id] + 3, 'unit stands on the roof');
  assert(!(x > -90 && x < -82 && y > -90 && y < -82), 'unit inside the stair house');
  assert(Math.hypot(x + 70, y + 80) > 2, 'unit inside the tank');
}
assert.deepEqual(a.group.children.map((m) => [...m.instanceMatrix.array]), b.group.children.map((m) => [...m.instanceMatrix.array]));
const many = Array.from({ length: 900 }, (_, i) => box((i % 30) * 70, Math.floor(i / 30) * 60, 45, 40, 16)), high = many.map((b) => b.h);
const full = rooftops({ blds: many, tops: high }).counts.units, saver = rooftops({ blds: many, tops: high, lowPower: true }).counts.units;
assert(full < 2700 && saver < full * 0.4, `low power keeps ${saver} of ${full}`);
console.log(JSON.stringify({ status: 'pass', ...a.counts }));
