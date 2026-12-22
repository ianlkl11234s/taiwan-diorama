// Street exits read from the shipped transit tile; no network or browser required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { tmerc } from '../../web/gen/geom.js';
import { stationEntrances } from '../../web/entrances.js';
import { BuildingPicker } from '../../web/geometry.js';
import { dropBuried } from '../../web/places-adapter.js';

const bytes = readFileSync(new URL('../../data/transit.pmtiles', import.meta.url));
const tiles = new PMTiles({ getKey: () => 'transit', getBytes: async (a, n) => ({ data: Uint8Array.from(bytes.subarray(a, a + n)).buffer }) });
async function near(lon, lat, r = 260) {
  const P = tmerc(lon, lat), x = Math.floor(((lon + 180) / 360) * 8192), y = Math.floor((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 4096), out = new Map();
  for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) {
    const t = await tiles.getZxy(13, i, j);
    if (!t) continue;
    const layer = new VectorTile(new Pbf(new Uint8Array(t.data))).layers.transit;
    for (let k = 0; k < layer.length; k++) {
      const f = layer.feature(k);
      if (!['entrance', 'lift'].includes(f.properties.kind)) continue;
      const [u, v] = P.fwd(...f.toGeoJSON(i, j, 13).geometry.coordinates);
      if (Math.hypot(u, v) < r) out.set(f.id, { ...f.properties, x: u, y: v });
    }
  }
  return [...out.values()];
}
const world = (blds = [], road = null) => ({ picker: new BuildingPicker(blds), blds, ground: () => 5, inside: (x, y, r) => Math.max(Math.abs(x), Math.abs(y)) + r < 400,
  streetClear: (x, y, c) => !road || Math.abs(y - road.y) > road.w / 2 + c, nearRoad: (x, y) => (road ? { yaw: 0, distance: Math.abs(y - road.y) } : null) });

// Songshan Airport has three numbered street exits, all leading underground.
const airport = await near(121.5516, 25.0633);
assert.deepEqual(airport.filter((p) => p.kind === 'entrance').map((p) => p.ref).sort(), ['1', '2', '3']);
assert.ok(airport.every((p) => p.kind === 'lift' || p.under === 1));
const built = stationEntrances({ points: airport, ...world() });
assert.equal(built.counts.stairs, 3);
assert.equal(built.counts.lifts, 3);
const stairs = built.group.getObjectByName('access-stairs').geometry.attributes.position.array;
let low = Infinity;
for (let i = 1; i < stairs.length; i += 3) low = Math.min(low, stairs[i]);
assert.ok(low < 0.002, 'the stairs go below the 5 m street');
assert.ok(built.group.getObjectByName('access-lid').renderOrder > built.group.getObjectByName('access-stairs').renderOrder);
// Elevated Taichung City Hall: no stairwell may be invented.
const elevated = await near(120.6492, 24.1621, 160);
assert.equal(elevated.filter((p) => p.kind === 'entrance').length, 2);
assert.equal(stationEntrances({ points: elevated, ...world() }).counts.stairs, 0);
// Nothing may stand in the carriageway, in a building or outside the model.
const road = { y: 0, w: 12 }, p = { kind: 'entrance', ref: '1', under: 1, x: 0, y: 8 };
const beside = stationEntrances({ points: [p], ...world([], road) }), m = beside.clearings[0];
assert.equal(beside.counts.stairs, 1);
assert.ok(m.pts.every(([, y]) => Math.abs(y) > 6));
const block = { h: 12, rings: [[[-9, 7], [9, 7], [9, 30], [-9, 30]]] };
const housed = stationEntrances({ points: [{ ...p, y: 12 }], ...world([block], road) });
assert.deepEqual([housed.counts.stairs, housed.counts.doorways + housed.counts.gates], [0, 1]);
assert.equal(stationEntrances({ points: [p], ...world(), inside: () => false }).group.children.length, 0);
// The Songshan station box lies under the road; an ordinary block next to it stays.
const P = tmerc(121.5516, 25.0633), rows = JSON.parse(readFileSync(new URL('../../web/gen/buried.json', import.meta.url)));
const box = rows.map((r) => r.map(([a, b]) => P.fwd(a, b))).find((r) => r.some(([x, y]) => Math.hypot(x, y) < 60));
const list = [{ rings: [box] }, { rings: [[[200, 200], [220, 200], [220, 220], [200, 220]]] }, { on: 0, rings: [[[0, 0], [1, 0], [1, 1]]] }], feats = { tanks: [[0, 0, 1, 1, 1], [0, 0, 1, 1, 0]] };
assert.equal(await dropBuried(list, feats, { project: P.fwd, half: 400 }), 2);
assert.deepEqual([list.length, feats.tanks.length, feats.tanks[0][4]], [1, 1, 0]);
console.log('station access: Songshan 3 stairs + 3 lifts, elevated station has none, obstacles respected');
