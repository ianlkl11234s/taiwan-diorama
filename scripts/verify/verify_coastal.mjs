import assert from 'node:assert/strict';
import { createCoastal } from '../../web/coastal.js';
import { tmerc } from '../../web/gen/geom.js';

function sample(lon, lat, z, half = 1400) {
  const surf = { E: new Float32Array(9).fill(z), N: 2, seaLevel: 0 };
  return createCoastal({half, P:tmerc(lon,lat), surf});
}
const coast = sample(120.5403,24.3105,1);
assert.equal(coast.counts.towers,1);
assert.equal(coast.counts.turbines,18);
assert.equal(coast.group.children.filter(o=>o.isInstancedMesh).length,3);
coast.update(0,0);
const blades = coast.group.children.at(-1);
const phase = blades.instanceMatrix.array.slice();
coast.update(2,1);
assert.notDeepEqual(phase,blades.instanceMatrix.array);
const bay = sample(119.5782,23.5282,-3,400);
assert.ok(bay.counts.cages > 0);
const floatHoops = bay.group.children.find(o => o.userData.coastalFloats);
assert.ok(floatHoops);
const floatMatrix = floatHoops.instanceMatrix.array.slice();
bay.update(1,0);
assert.notDeepEqual(floatMatrix,floatHoops.instanceMatrix.array);
assert.equal(sample(119.5782,23.5282,2,400).counts.cages,0);
console.log('verify_coastal: ok', coast.counts, bay.counts);
