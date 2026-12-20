import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function shapes(group, night) {
  const mats = new Map();
  function mesh(g, c, x = 0, y = 0, z = 0) {
    if (!mats.has(c))
      mats.set(
        c,
        new T.MeshStandardMaterial({
          color: c,
          side: T.DoubleSide,
          roughness: 0.84,
          emissive: c === 0xffdb92 && night ? 0xffac42 : 0,
        }),
      );
    const m = new T.Mesh(g, mats.get(c));
    m.position.set(x, y, z);
    group.add(m);
    return m;
  }
  const box = (c, x, y, z, w, h, d) => mesh(new T.BoxGeometry(w, h, d), c, x, y, z);
  const cyl = (c, x, y, z, r, h, n = 20, r2 = r) => mesh(new T.CylinderGeometry(r, r2, h, n), c, x, y, z);
  function rod(c, a, b, r) {
    const v = new T.Vector3(...b).sub(new T.Vector3(...a));
    const m = cyl(c, ...a, r, v.length(), 7);
    m.position.addScaledVector(v, 0.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
    return m;
  }
  function face(c, ...pts) {
    const g = new T.BufferGeometry(),
      v = [];
    for (let i = 2; i < pts.length; i++) v.push(...pts[0], ...pts[i - 1], ...pts[i]);
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    return mesh(g, c);
  }
  return { mesh, box, cyl, rod, face };
}
// Bake static children by material. Keep moving groups separate.
export function bake(group) {
  const batches = new Map();
  for (const m of [...group.children]) {
    if (!m.isMesh) continue;
    m.updateMatrix();
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(m.matrix);
    if (!batches.has(m.material)) batches.set(m.material, []);
    batches.get(m.material).push(g);
    group.remove(m);
    m.geometry.dispose();
  }
  for (const [mat, gs] of batches) {
    const m = new T.Mesh(mergeGeometries(gs), mat);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    gs.forEach((g) => g.dispose());
  }
  return group;
}
