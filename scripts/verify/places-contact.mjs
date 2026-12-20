import { Box3, Vector3 } from 'three';
import assert from 'node:assert/strict';
import { aircraftShadows } from '../../web/places/aircraft-shadow.js';
import { create as createAirport } from '../../web/places/airport.js';
import { airfield } from '../../web/places/airfields.js';
import { operations } from '../../web/places/turnaround.js';
import { localRoutes, songshan } from '../../web/places/local-routes.js';

const ids = ['RCTP', 'RCMQ', 'RCKH', ...Object.keys(localRoutes).filter((id) => id !== 'airport')];
const floor = (id) => (id === 'airport' ? 0.16 : 0.13);
const gearFloor = (plane) => new Box3().setFromObject(plane.getObjectByName('gear')).min.y;

for (const id of [...ids, 'airport']) {
  if (id==='RCKW') {
    const {group}=airfield(id).create();
    assert(!group.getObjectByName('movement'),'Hengchun is static');
    continue;
  }
  const site = id === 'airport' ? { create: createAirport } : airfield(id);
  const { group, seek } = site.create({ operations });
  const planes = group.children.filter((child) => child.userData.times);
  const updateShadows = aircraftShadows(group, new Vector3(0.4, 0.8, -0.3));
  assert(planes.length, `${id}: no turning aircraft`);
  for (const plane of planes) {
    const { offset, times } = plane.userData;
    // Past the arrival transition, the aircraft is level and all three gear
    // wheels must meet the taxi or apron pavement rather than hover or sink.
    seek(offset + times.roll + 12);
    group.updateMatrixWorld(true);
    assert(Math.abs(gearFloor(plane) - floor(id)) < 0.004, `${id}: taxi gear contact`);
    updateShadows(false, 1);
    const shadow = plane.parent.children.find(o=>o.name==='aircraft-shadow' && o.visible &&
      Math.hypot(o.position.x-plane.position.x,o.position.z-plane.position.z)<.001);
    assert(shadow, `${id}: missing local aircraft shadow`);
    assert(Math.abs(shadow.position.y - 0.32) < 0.001, `${id}: taxi shadow carrier`);
    assert(shadow.material.uniforms.contact.value > 0.99, `${id}: taxi shadow contact`);
    seek(offset+times.lift+28);
    updateShadows(false,1);
    assert(!shadow.visible || shadow.material.uniforms.contact.value===0, `${id}: ghost contact after lift`);
    seek(offset+times.dock+2);
    group.updateMatrixWorld(true);
    updateShadows(true,1);
    assert(Math.abs(gearFloor(plane)-floor(id))<.004 && shadow.visible, `${id}: stand at night`);
  }
  console.log('contact', id, planes.length, floor(id));
}

// Parked models use the thin apron surface (or a taxi stripe) and may retain
// up to 2.5 cm visual clearance so their tyres do not z-fight pavement paint.
for (const id of ids) {
  const { group } = airfield(id).create();
  group.updateMatrixWorld(true);
  const updateShadows = aircraftShadows(group, new Vector3(0.4, 0.8, -0.3));
  updateShadows(false, 1);
  const parked = [];
  group.traverse((object) => {
    if (object.userData.spoil && object.getObjectByName('gear') && object.name !== 'movement') parked.push(object);
  });
  for (const plane of parked) {
    const contact = gearFloor(plane);
    assert(contact >= 0.088 - 0.004 && contact <= 0.13 + 0.004, `${id}: parked gear clearance`);
  }
  const shadows = [];
  group.traverse((object) => object.name === 'aircraft-shadow' && shadows.push(object));
  const moving = group.getObjectByName('movement') ? 1 : 0;
  assert.equal(shadows.length, parked.length + moving, `${id}: parked shadow count`);
  const visible = shadows.filter((shadow) => shadow.visible);
  assert.equal(visible.length, parked.length, `${id}: parked shadow visibility`);
  for (const shadow of visible) {
    assert(Math.abs(shadow.position.y - 0.32) < 0.001, `${id}: parked shadow carrier`);
    assert(shadow.material.uniforms.contact.value > 0.99, `${id}: parked shadow contact`);
  }
}

{
  const { group } = createAirport();
  group.updateMatrixWorld(true);
  const updateShadows = aircraftShadows(group, new Vector3(0.4, 0.8, -0.3));
  updateShadows(false, 1);
  const parked = [];
  group.traverse((object) => {
    if (object.userData.spoil && object.getObjectByName('gear') && object.name !== 'movement') parked.push(object);
  });
  assert(parked.length, 'airport: no parked aircraft');
  for (const plane of parked) {
    assert(Math.abs(gearFloor(plane) - 0.1) < 0.004, 'airport: parked gear contact');
  }
  const shadows = [];
  group.traverse((object) => object.name === 'aircraft-shadow' && shadows.push(object));
  assert.equal(shadows.length, parked.length + 1, 'airport: parked shadow count');
  const visible = shadows.filter((shadow) => shadow.visible);
  assert(visible.length >= parked.length, 'airport: parked shadow visibility');
  assert.equal(
    visible.filter((shadow) => shadow.material.uniforms.contact.value > 0.99).length,
    parked.length,
    'airport: parked shadow contact',
  );
}

// The non-turning movement path is the other public animation mode. Its
// runway contact remains at the runway top (0.195 m for OSM airfields).
for (const id of ids) {
  const { group, seek } = airfield(id).create();
  const plane = group.getObjectByName('movement');
  if (!plane) continue; // RCKW intentionally has no moving demonstration.
  seek(25);
  group.updateMatrixWorld(true);
  assert(Math.abs(gearFloor(plane) - 0.195) < 0.004, `${id}: runway gear contact`);
}

// Airport's standalone movement has a 0.24 m runway and then a 0.16 m taxiway.
for (const departure of [false, true]) {
  const { group, seek } = createAirport({ departure });
  const plane = group.getObjectByName('movement');
  for (const [time, expected] of departure ? [[8, 0.24]] : [[18, 0.24], [36, 0.16]]) {
    seek(time);
    group.updateMatrixWorld(true);
    assert(Math.abs(gearFloor(plane) - expected) < 0.004, `airport ${departure ? 'departure' : 'arrival'} ${time}`);
  }
}

console.log('places contact OK', ids.length + 1, songshan.name);
