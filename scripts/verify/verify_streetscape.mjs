// Street furniture must stay off buildings, water, carriageways and dedicated
// models, open walls where a path passes, and look the same on every visit.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { streetscape } from '../../web/streetscape.js';
import { planPlaces } from '../../web/places/spatial.js';

const roads = [{ c: 'primary', w: 12, pts: [[-100, 0], [100, 0]] }, { c: 'residential', w: 6, pts: [[-100, 60], [100, 60]] }, { c: 'residential', w: 4.5, pts: [[-100, -80], [100, -80]] }];
const block = (x, y) => (y > 65 && y < 80) || (y > -76 && y < -66 && Math.abs(x) < 80);
const toRoad = (x, y) => Math.min(...roads.map((r) => Math.abs(y - r.pts[0][1]) - r.w / 2));
const objects = [
  { kind: 'parking', x: 0, y: 30, ring: [[-30, 15], [30, 15], [30, 45], [-30, 45]] },
  { kind: 'wall', x: 50, y: 0, pts: [[50, -40], [50, 40]] },
  { kind: 'campus', x: -60, y: -30, pts: [[-80, -40], [-40, -40], [-40, -20], [-80, -20], [-80, -40]] },
  { kind: 'playground', x: 70, y: 30, size: 14, angle: 0 }, { kind: 'pavilion', x: 85, y: -30, size: 5 },
  { kind: 'tree_row', x: 0, y: -20, pts: [[-30, -20], [30, -20]] }, { kind: 'bench', x: 60, y: -25 }, { kind: 'mast', x: -90, y: 30, h: 30 },
  { kind: 'bench', x: 0, y: 72 }, { kind: 'pavilion', x: 0, y: 72, size: 5 }, { kind: 'tree', x: 10, y: 0 },
];
const options = { objects, roads, points: [], trees: [0, -20, 6], ground: () => 0, lowPower: false,
  picker: { pick: (x, y, pad = 0) => (block(x, y) || (pad && block(x, y + pad)) || (pad && block(x, y - pad)) ? 1 : -1) },
  inside: (x, y, r = 0) => Math.max(Math.abs(x), Math.abs(y)) + r < 100,
  streetClear: (x, y, r) => toRoad(x, y) > r, reserved: (x, y) => x > 20 && x < 32 && y > 15 && y < 45,
  nearRoad: (x, y) => { const r = roads.reduce((a, b) => (Math.abs(y - a.pts[0][1]) < Math.abs(y - b.pts[0][1]) ? a : b)); return { x, y: r.pts[0][1], yaw: 0, radius: r.w / 2, distance: Math.abs(y - r.pts[0][1]) }; } };
const read = (scene) => Object.fromEntries(scene.group.children.map((m) => [m.name, Array.from({ length: m.count }, (_, i) => {
  const t = new THREE.Matrix4(); m.getMatrixAt(i, t); return [t.elements[12] * 1000, -t.elements[14] * 1000, t.elements[13] * 1000];
})]));

const scene = streetscape(options), rows = read(scene);
assert(scene.counts.parkingBays > 20 && scene.counts.parkedCars > 8, 'the car park is laid out');
assert(scene.counts.scooters > 20, 'buildings on local streets get parked scooters');
for (const [name, list] of Object.entries(rows)) for (const [x, y] of list) {
  assert(!block(x, y), `${name} stands in a building`);
  assert(!(x > 21 && x < 31 && y > 16 && y < 44), `${name} stands in a dedicated model`);
  if (name === 'parked-cars') assert(toRoad(x, y) > 0, 'a parked car blocks the road');
  if (name === 'parked-scooters' && Math.abs(y + 80) > 3) assert(toRoad(x, y) > 0, 'a scooter blocks the road');
}
const wall = rows['street-structures'].filter(([x]) => Math.abs(x - 50) < 0.1);
assert(wall.length > 10 && wall.every(([, y]) => Math.abs(y) > 6), 'walls open where a road passes');
assert(!scene.views.some((v) => v.y === 72), 'nothing is placed inside a building footprint');
assert(scene.planted.length >= 12 && scene.planted.every((v) => Number.isFinite(v)), 'mapped rows are planted');
for (let i = 0; i < scene.planted.length; i += 3) assert(Math.hypot(scene.planted[i], scene.planted[i + 1] + 20) > 4, 'canopy trees are not doubled');
assert.deepEqual(read(streetscape(options)), rows, 'the same place looks the same');
const low = streetscape({ ...options, lowPower: true });
assert(low.counts.parkedCars <= scene.counts.parkedCars);
scene.update(5);
assert(!scene.group.getObjectByName('parked-scooters').visible, 'fine detail stops drawing from afar');
assert.deepEqual(streetscape({ ...options, objects: [], roads: [] }).group.children, [], 'nothing is invented without data');
// The real plan must report a point on Songshan's terminal as taken.
const [lon0, lat0] = [121.551, 25.069], k = 111320 * Math.cos((lat0 * Math.PI) / 180);
const plan = await planPlaces({ project: (lon, lat) => [(lon - lon0) * k, (lat - lat0) * 110574], half: 1500 });
const { coversPoint } = await import('../../web/places/covers.js');
const airfields = (await import('../../web/places/airfields.json', { with: { type: 'json' } })).default;
const hall = airfields.airport.terminals[0].position;
assert(coversPoint(plan, hall[0], -hall[1]), 'the terminal is reserved for its own model');
assert(!coversPoint(plan, 0, -1400), 'a street away from the field is not');
console.log(JSON.stringify({ status: 'pass', ...scene.counts }));
