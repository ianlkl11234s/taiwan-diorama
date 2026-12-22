// Bridge decks carry a road surface; merging ramps lose the parapet inside the other lane, opposing decks keep it.
import assert from 'node:assert/strict';
import { buildingGeometry } from '../../web/geometry.js';

const surf = { half: 200, N: 32, E: new Float32Array(33 * 33).fill(5) };
const deck = (y, dir, more = {}) => ({ c: 'trunk', w: 10, foot: 0, pts: Array.from({ length: 21 }, (_, i) => [dir * (i * 8 - 80), y, 9]), ...more });
const read = (elevated) => {
  const g = buildingGeometry([], surf, { elevated, tanks: [], bridges: [] }), P = g.attributes.position.array.map((v) => v * 1000), H = g.attributes.aH.array;
  let road = 0; const rails = new Set();
  for (let i = 0; i < H.length; i++) {
    if (Math.abs(H[i] + 0.5) < 0.01) { road++; assert([14, 23].some((z) => Math.abs(P[i * 3 + 1] - z) < 0.02), 'road surface sits on the deck'); }
    if (Math.abs(P[i * 3 + 1] - 14.95) < 0.02) rails.add(Math.round(-P[i * 3 + 2]));
  }
  return { road, rails: [...rails].sort((a, b) => a - b) };
};
const alone = read([deck(0, 1)]), merge = read([deck(0, 1), deck(6, 1)]), oppose = read([deck(0, 1), deck(6, -1)]), above = read([deck(0, 1), deck(6, 1, { pts: deck(6, 1).pts.map(([x, y]) => [x, y, 18]) })]);
assert(alone.road > 0 && alone.rails.length >= 2, JSON.stringify(alone));
const inner = (r) => r.rails.filter((y) => y > -3 && y < 9).length;
assert.equal(inner(merge), 0, 'no parapet across merged lanes');
assert(inner(oppose) > 0, 'opposing carriageways stay divided');
assert(inner(above) > 0, 'a deck passing over leaves the lower parapet');
assert.equal(read([deck(0, 1, { foot: 1, w: 3 })]).road, 0, 'footbridges are not asphalt');
console.log(JSON.stringify({ status: 'pass', road: alone.road }));
