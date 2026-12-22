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
