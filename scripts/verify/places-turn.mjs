import { Box3, Vector3 } from 'three';
import { widebody, widebodyDimensions } from '../../web/places/widebody.js';
import { localRoutes, pathsFor, otters, songshan } from '../../web/places/local-routes.js';
import { turboprop } from '../../web/places/turboprop.js';
import { create as createSongshan } from '../../web/places/airport.js';
import { airfield } from '../../web/places/airfields.js';
import { operations } from '../../web/places/turnaround.js';
import assert from 'node:assert/strict';
for (const [type, { length, span, height }] of Object.entries(widebodyDimensions)) {
  const p = widebody(type),
    d = p.userData.dim,
    b = new Box3().setFromObject(p, true);
  const measured = b.getSize(new Vector3());
  assert(measured.distanceTo(new Vector3(length, height, span)) < 0.05, type);
  assert(Math.abs(b.min.y + d.axle + d.radius) < 0.02, type);
}
for (const type of ['AT76', 'DHC6']) {
  const plane = turboprop(type),
    box = new Box3().setFromObject(plane, true);
  const { length, span, height } = plane.userData.size;
  assert(box.getSize(new Vector3()).distanceTo(new Vector3(length, height, span)) < 0.06);
  const { radius, axle } = plane.userData.dim;
  assert(Math.abs(box.min.y + axle + radius) < 0.01);
  assert.equal(plane.userData.rotors.length, 2);
}
function paved(id, site, { x, z }, links) {
  function near([a, b], [c, d], limit) {
    const t = Math.max(
      0,
      Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1)),
    );
    return Math.hypot(x - a - t * (c - a), z - b - t * (d - b)) <= limit;
  }
  if (
    id === 'airport' &&
    ((Math.abs(x) < 1245 && Math.abs(z - 153) < 14) ||
      (x >= -646 && x <= 164 && z >= 166.5 && z <= 569) ||
      [-1230, 870].some((k) => near([k - 18, 30], [k + 10, 153], 15)))
  )
    return true;
  if (links?.some((l) => near(l.a, l.b, l.width / 2))) return true;
  if (site.runways.some((r) => near(r.a, r.b, r.width / 2))) return true;
  if (
    site.aprons.some((l) =>
      l.reduce((inside, [a, c], j) => {
        const [d, e] = l[(j + 1) % l.length];
        return c > z != e > z && x < a + ((d - a) * (z - c)) / (e - c) ? !inside : inside;
      }, false),
    )
  )
    return true;
  const paths = id === 'RCTP' ? [...site.taxi, ...[43, 47, 51, 55].map((i) => site.stands[i])] : site.taxi;
  return paths.some((l) => l.some((p, i) => i > 0 && near(l[i - 1], p, 11.6)));
}
for (const id of ['RCTP', 'RCMQ', 'RCKH', ...Object.keys(localRoutes)]) {
  const site = id === 'airport' ? { ...songshan, create: createSongshan } : airfield(id);
  const { group, seek } = site.create({ operations });
  assert(group.userData.period > 0);
  let inferred = 0;
  const local = localRoutes[id] && pathsFor(site, id);
  const planes = group.children.filter((p) => p.userData.times);
  const snap = () => planes.map((p) => [...p.position.toArray(), ...p.quaternion.toArray(), p.visible]);
  const parked = group.children.filter((p) => !p.name && p.children.some((o) => o.name === 'gear'));
  let closestStatic = Infinity;
  const first = snap(),
    period = group.userData.period;
  let prev = [],
    min = Infinity,
    maxAngle = 0,
    maxSpeed = 0,
    near,
    turn,
    jump;
  for (let i = 0; i <= 24 * period; i++) {
    const t = i / 24;
    seek(t);
    const now = planes.map((p) => ({ q: p.quaternion.clone(), p: p.position.clone(), v: p.visible }));
    for (const [k, { q, p, v }] of now.entries()) {
      assert([...q.toArray(), ...p.toArray()].every(Number.isFinite));
      if (!v) continue;
      const { offset, times: h } = planes[k].userData;
      const seconds = (t - offset + period) % period;
      if (i % 6 === 0 && seconds >= h.roll && seconds < h.run)
        if (!paved(id, site, p)) {
          assert(paved(id, site, p, group.userData.apronLinks), id + ' off pavement ' + [t, k, p.x, p.z]);
          inferred++;
        }
      for (const other of parked) closestStatic = Math.min(closestStatic, p.distanceTo(other.position));
      for (const o of now.slice(k + 1))
        if (o.v && p.distanceTo(o.p) < min) {
          min = p.distanceTo(o.p);
          near = [t, k, p.x, p.z];
        }
      if (!prev[k]?.v) continue;
      const a = q.angleTo(prev[k].q),
        s = p.distanceTo(prev[k].p) * 24;
      if (a > maxAngle) {
        maxAngle = a;
        turn = [t, k, p.x, p.z];
      }
      if (s > maxSpeed) {
        maxSpeed = s;
        jump = [t, k];
      }
    }
    prev = now;
  }
  console.log('motion', id, maxAngle, maxSpeed, closestStatic);
  assert(closestStatic > 60 && min > 75 && maxSpeed < 83 && maxAngle < 0.02);
  for (const p of planes) {
    const { offset, times: h } = p.userData;
    assert(h.lift + 39 < period - 44);
    seek(offset + h.dock + 1);
    const gate = p.position.clone();
    seek(offset + h.push);
    assert(p.position.distanceTo(gate) < 0.001);
    seek(offset + h.push + 6);
    assert(
      (otters.has(id) ? -1 : 1) *
        p.position
          .clone()
          .sub(gate)
          .dot(new Vector3(1, 0, 0).applyQuaternion(p.quaternion)) <
        -2,
    );
    seek(offset + h.lift + 8);
    assert.equal(p.getObjectByName('gear').visible, otters.has(id));
    if (local) {
      const { a, b } = site.runways[id === 'RCNN' ? 1 : 0];
      const remaining = Math.max(
        ...[a, b].map(
          ([x, z]) => (x - local.entry.x) * local.heading.x + (z - local.entry.y) * local.heading.y,
        ),
      );
      seek(offset + h.lift);
      assert(
        Math.hypot(p.position.x - local.entry.x, p.position.z - local.entry.y) < remaining,
        id + ' lift beyond runway',
      );
    }
  }
  seek(period);
  console.log(
    id,
    period,
    inferred,
    planes.map((p) => [p.name, ...Object.values(p.userData.times).map(Math.round)].join(' ')),
    { min, closestStatic, maxAngle, maxSpeed, near, turn, jump },
  );
  assert.deepEqual(first, snap());
}
