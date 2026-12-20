import { newPlaces } from '../../web/places/catalog.js';
import assert from 'node:assert/strict';
import { locations, loadPlaces, resolvePlace } from '../../web/places/index.js';
import { Scene, Box3 } from 'three';
const scene = new Scene();
const empty = await loadPlaces({
  project: () => [3000, 3000],
  inside: () => false,
  accept() {
    throw Error('outside');
  },
});
assert.equal(empty.groups.length, 0);
for (const [id, center] of Object.entries(locations)) {
  const site = newPlaces[id]
    ? await resolvePlace(id)
    : id === 'airport' || id === 'port'
      ? await import('../../web/places/' + id + '.js')
      : (await import('../../web/places/landmarks.js')).sites[id];
  assert.deepEqual(site.center, center);
  const layer = await loadPlaces({
    project: () => [10, 20],
    inside: () => true,
    accept: (n) => n === id,
    base: () => 4,
    night: true,
    monochrome: 0xfafafa,
  });
  assert.equal(layer.groups.length, 1);
  const g = layer.groups[0];
  scene.add(g);
  let meshes = 0,
    faces = 0;
  g.traverse((m) => {
    if (m.isMesh) {
      meshes++;
      faces += (m.geometry.index || m.geometry.attributes.position).count / 3;
    }
  });
  function sample(frame) {
    layer.seek(frame / 24);
    scene.updateMatrixWorld(true);
    const values = [];
    g.traverse((m) => values.push(+m.visible, ...m.matrixWorld.elements));
    assert.ok(values.every(Number.isFinite));
    return values;
  }
  const first = sample(0),
    mid = sample(576);
  if (['airport', 'port'].includes(id) || (id.startsWith('RC') && id !== 'RCKW')) {
    assert.notDeepEqual(first, mid);
    for (let f = 1; f < 1152; f++) sample(f);
  }
  assert.deepEqual(first, sample(1152));
  const b = new Box3().setFromObject(g);
  assert.ok(!b.isEmpty());
  console.log(id, meshes, Math.round(faces));
  layer.dispose();
  assert.equal(scene.children.length, 0);
}

// Verify contact using the actual axle, not the origin at fuselage height.
const { create, trajectory } = await import('../../web/places/airport.js');
for (const departure of [false, true]) {
  const flight = create({ departure });
  const plane = flight.group.getObjectByName('movement');
  const { main, axle, radius } = plane.userData.dim || { main: 2, axle: 2.9, radius: 0.46 };
  const tyreDepth = (x) =>
    plane.position.y + x * Math.sin(plane.rotation.z) - axle * Math.cos(plane.rotation.z) - radius;
  let previous;
  for (let f = 0; f < 1152; f++) {
    const t = f / 24;
    flight.seek(t);
    const p = trajectory(t, departure);
    if (previous) {
      const speed = 24 * Math.hypot(p.x - previous.x, p.z - previous.z);
      assert(speed < 70.01);
      assert(Math.abs(p.yaw - previous.yaw) < 0.009);
    }
    assert(Math.abs(tyreDepth(-main) - p.y) < 1e-6);
    if (!departure) {
      if (f === 336) assert(tyreDepth(14) > 0.95);
      if (f === 384) assert(Math.abs(tyreDepth(14) - 0.24) < 1e-6);
      if (t >= 30) assert(p.z >= 0 && p.z <= 153.001);
    }
    previous = p;
  }
  flight.seek(0);
  const pose = plane.position.clone();
  flight.seek(48);
  assert(plane.position.equals(pose));
}
