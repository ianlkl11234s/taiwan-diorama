import * as T from 'three';
import { bake, shapes } from './shapes.js';

// Separate illustrative centreline and stand equipment. Do not modify the GIS snapshot.
export function openStand(root, r, dim, night, id, tug) {
  const stand = new T.Group(),
    markers = new T.Group(),
    stairs = new T.Group();
  root.add(stand, markers, stairs);
  const { box, cyl } = shapes(stand, night),
    paint = shapes(markers, night);
  const small = r.self;
  const angle = r.taxi.at(r.taxi.duration).a;
  const edge = small ? 12 : 17;
  stand.position.set(r.gate.x, 0.145, r.gate.y);
  stand.rotation.y = -angle;
  for (const side of [-1, 1]) {
    box(0xffdc83, dim.nose, 0.024, side * 1.15, 0.24, 0.018, 2.3);
    for (const x of [-6, 0, 6]) {
      cyl(0xd97339, x, 0.225, side * edge, 0.22, 0.47, 8, 0.05);
      cyl(0xf5f0cd, x, 0.23, side * edge, 0.146, 0.09, 8, 0.13);
      box(0x494647, x, 0.03, side * edge, 0.43, 0.06, 0.43);
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = i * 2.9 - 4;
    box(0x626866, x, 0.48, edge + 1.6, 2.47, 0.32, 1.45);
    box(i === 2 ? 0xd2b574 : 0xa9bec4, x, 1.06, edge + 1.6, 2.3, 0.91, 1.38);
    for (const k of [-1, 1])
      for (const z of [-0.68, 0.68])
        cyl(0x34343a, x + k * 0.76, 0.235, edge + 1.6 + z, 0.245, 0.19, 10).rotation.x = Math.PI / 2;
  }
  // The small aircraft use their own stairs. ATR door is aft, apron buses stay off the route.
  const st = shapes(stairs, night);
  const door = small ? -3.7 : -8.9,
    steps = small ? 5 : 8;
  for (let i = 0; i < steps; i++)
    st.box(0xc0c5c0, door, (steps - i) * 0.235, -(small ? 1 : 1.3) - i * 0.29, 1.02, 0.16, 0.32);
  for (const side of [-0.54, 0.54])
    st.rod(
      0xf7f0de,
      [door + side, steps * 0.235 + 0.82, -1.31],
      [door + side, 1, -1.3 - steps * 0.29],
      0.042,
    );
  stairs.position.copy(stand.position);
  stairs.rotation.y = -angle;
  if (!small) root.add(tug);
  // A short apron link is estimated where no centreline is tagged.
  const inferred = ['RCWA', 'RCGI', 'RCKU'].includes(id);
  const links = (root.userData.apronLinks = []);
  for (const line of [r.arrival, r.out]) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i];
      const mid = a.clone().lerp(b, 0.5),
        l = a.distanceTo(b),
        axis = b.clone().sub(a);
      const off = Math.abs(mid.clone().sub(r.threshold).cross(r.axis));
      if (off < 8) continue;
      const yaw = -Math.atan2(axis.y, axis.x);
      const apronJoin = ['airport', 'RCQC', 'RCYU'].includes(id) && line === r.arrival && i === line.length - 1;
      if (apronJoin || inferred) {
        const width = small ? 12 : 20;
        paint.box(0x99988c, mid.x, 0.056, mid.y, l + 3, 0.05, width).rotation.y = yaw;
        links.push({ a: a.toArray(), b: b.toArray(), width });
      }
      for (let k = 3; k < l; k += 7) {
        const p = a.clone().lerp(b, k / l);
        paint.box(0xe4b955, p.x, 0.175, p.y, 2.7, 0.012, 0.28).rotation.y = yaw;
      }
    }
  }
  if (id === 'RCKU') {
    // Include this inferred pad in terrain grading, not in the source GIS.
    box(0xb3aa9a, -18, -0.116, 0, 87, 0.092, 61);
    root.userData.standPad = [[-61.5,-30.5],[25.5,-30.5],[25.5,30.5],[-61.5,30.5]].map(([x,z])=>[
      r.gate.x+x*Math.cos(angle)-z*Math.sin(angle),
      r.gate.y+x*Math.sin(angle)+z*Math.cos(angle),
    ]);
  }
  bake(stand);
  bake(stairs);
  bake(markers);
  return (t, h, pose) => {
    const deployed =
      T.MathUtils.smoothstep(t - h.dock, 4, 9) * (1 - T.MathUtils.smoothstep(t - h.push, -20, -15));
    stairs.visible = deployed > 0;
    stairs.scale.y = deployed;
    if (small) return;
    tug.visible = t > h.push - 13 && t < h.release + 11;
    if (!tug.visible) return;
    const clear =
      1 - T.MathUtils.smoothstep(t - h.push, -13, -3) + T.MathUtils.smoothstep(t - h.release, 1, 11);
    const forward = dim.nose + 7 + Math.sin(clear * Math.PI * 0.5) * 2,
      offset = clear * clear * 13;
    tug.position.set(
      pose.p.x + forward * Math.cos(pose.a) - offset * Math.sin(pose.a),
      0.14,
      pose.p.y + forward * Math.sin(pose.a) + offset * Math.cos(pose.a),
    );
    tug.rotation.y = -pose.a - clear * 1.45;
  };
}
