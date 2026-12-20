import assert from 'node:assert/strict';
import { cityDetails } from '../../web/city-details.js';
import { BuildingPicker } from '../../web/geometry.js';

const surf = { half: 240, N: 48, E: new Float32Array(49 * 49).fill(8) };
const building = (x) => ({ h: 8, rings: [[[x - 5, -4], [x + 5, -4], [x + 5, 4], [x - 5, 4]]] });
const blds = [0, 26, 52, 78, 104, 130].map(building);
const picker = new BuildingPicker(blds);
const roads = [{ c: 'primary', w: 5, pts: [[-20, -8], [156, -8]] }];
const pois = [
  ['temple', '保安宮'], ['edu', '示範國小'], ['med', '市立醫院'],
  ['life', '7-ELEVEN'], ['comm', '中央市場'], ['safety', '消防分隊'],
].map(([cat, name], i) => ({ cat, name, x: i * 26, y: 0, imp: 2 }));
const points = [
  { kind: 'fuel', x: -70, y: 40, length: 18, width: 9, angle: 0 },
  { kind: 'basketball', x: -35, y: 40, length: 28, width: 15, angle: 0 },
  { kind: 'bike', x: -5, y: 40, capacity: 8 },
  { kind: 'bus', x: 25, y: 40, shelter: 'yes' },
];
const city = cityDetails({ points, pois, blds, roads, picker, surf, inside: (x, y, r) => Math.abs(x) + r < 220 && Math.abs(y) + r < 220 });
assert.equal(city.counts.poi, 8, 'six facade details plus fuel and court');
assert.equal(city.counts.bikeStations, 1);
assert.equal(city.counts.buses, 1);
for (const name of ['temple-roof-ridges', 'school-gate-bars', 'medical-doors', 'safety-garage-dividers', 'shop-windows', 'sports-and-fuel', 'bus-shelter-roofs']) {
  assert.ok(city.group.getObjectByName(name), name);
}
city.group.userData.updateNight(true);
for (const name of ['shop-windows', 'shop-signs', 'medical-doors', 'safety-beacons']) {
  const material = city.group.getObjectByName(name).material;
  assert.ok(material.emissiveIntensity > 0, `${name} night light`);
}
city.group.userData.updateNight(false);
city.group.traverse((object) => {
  if (object.instanceMatrix) assert.ok(object.instanceMatrix.array.every(Number.isFinite), object.name);
});
assert.equal(cityDetails({ points, pois, blds, roads, picker, surf, inside: () => false }).group.children.length, 0);
console.log('city details verification passed', city.counts);

// Ordinary fittings must not compete with landmarks, shops or existing roof equipment.
const parcel = [building(0), {...building(26),lm:'custom'}, {...building(52),t:true}];
const fixtures = { blds:parcel, roads, surf, picker:new BuildingPicker(parcel),tops:[16,16,16] };
const base = cityDetails(fixtures);
assert.equal(base.counts.district.roofs,1);
assert.equal(base.counts.district.fronts,1);
assert(base.group.getObjectByName('urban-fittings').instanceMatrix.array.every(Number.isFinite));
const occupied = cityDetails({...fixtures,feats:{tanks:[[0,0,1,2,0]]}});
assert.equal(occupied.counts.district.roofs,0);
assert.equal(cityDetails({...fixtures,inside:()=>false}).counts.district.fronts,0);
assert.equal(cityDetails({...fixtures,roads:[]}).counts.district.fronts,0);
assert(cityDetails({...fixtures,lowPower:true}).group.getObjectByName('urban-fittings').count<=950);
