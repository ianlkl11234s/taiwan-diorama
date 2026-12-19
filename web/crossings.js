// Deliberately sparse, signal-protected pedestrian crossings. This is not a
// population model: each planned batch is a short film beat on an OSM-marked
// zebra crossing checked against the complete rendered fleet.
import * as THREE from 'three';
import { S } from './geometry.js';
import { wrap, LOOP_SECONDS } from './city-motion.js';

function batchStart(candidate, index) {
  // signalColor() turns red at phase 7. Keep half a second before the first
  // walker steps off the kerb, then spread batches across the three phases.
  return wrap(7.5 - candidate.signalOffset + 16 * (index % 3), LOOP_SECONDS);
}

export function crossingPlan(candidates = [], clear = () => false, lowPower = false) {
  if (lowPower) return [];
  return candidates.slice()
    .sort((a, b) => a.length - b.length || Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))
    .filter(c=>c.duration+2.1<=9 && clear(c,batchStart(c,0)))
    .slice(0, 1)
    .map((candidate, index) => {
      const people = 2;
      return {
        ...candidate,
        start: batchStart(candidate, index),
        people,
        // Consumers can use these local-metre coordinates for a fixed shot.
        center: { x: candidate.x, y: candidate.y, h: (candidate.from.h + candidate.to.h) / 2 },
      };
    });
}

export function pedestrianCrossings({ candidates = [], clear, lowPower = false } = {}) {
  const plan = crossingPlan(candidates, clear, lowPower);
  const group = new THREE.Group();
  group.name = 'pedestrian-crossings';
  const total = plan.reduce((sum, batch) => sum + batch.people, 0);
  if (!total) return { group, plan, update: () => {} };

  const body = new THREE.InstancedMesh(new THREE.CylinderGeometry(.29, .2, 1.25, 6), new THREE.MeshLambertMaterial(), total);
  const head = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.22), new THREE.MeshLambertMaterial({ color: 0x493c36 }), total);
  const palette = [0x455469, 0xf1e5ce, 0xb36a43, 0x526a60, 0xc99644];
  const matrix = new THREE.Matrix4(), hidden = new THREE.Matrix4().makeTranslation(0, -999, 0);
  body.frustumCulled = head.frustumCulled = false;
  for (let i = 0; i < total; i++) body.setColorAt(i, new THREE.Color(palette[i % palette.length]));
  body.material.transparent=head.material.transparent=true;
  group.add(body, head);

  function update(seconds) {
    let instance = 0;
    for (const batch of plan) {
      const elapsed = wrap(seconds - batch.start + 1.2, LOOP_SECONDS)-1.2;
      for (let person = 0; person < batch.people; person++, instance++) {
        // A small offset avoids a synchronized line while retaining clearance.
        const offset = person * .45;
        const active = elapsed <= batch.duration + offset + .9;
        if (!active) {
          body.setMatrixAt(instance, hidden);
          head.setMatrixAt(instance, hidden);
          continue;
        }
        const forward = person % 2 === 0;
        const f = THREE.MathUtils.clamp((elapsed - offset) / batch.duration,0,1);
        const a = forward ? batch.from : batch.to, b = forward ? batch.to : batch.from;
        const side=forward?.44:-.44;
        const x = THREE.MathUtils.lerp(a.x,b.x,f)+Math.cos(batch.angle)*side;
        const y = THREE.MathUtils.lerp(a.y,b.y,f)+Math.sin(batch.angle)*side;
        const h = THREE.MathUtils.lerp(a.h,b.h,f)+.08+(f>0 && f<1?.04*Math.sin(f*batch.length*10):0);
        body.setMatrixAt(instance, matrix.makeScale(S, S, S).setPosition(x * S, (h + .625) * S, -y * S));
        head.setMatrixAt(instance, matrix.makeScale(S, S, S).setPosition(x * S, (h + 1.36) * S, -y * S));
      }
    }
    body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { group, plan, update };
}
