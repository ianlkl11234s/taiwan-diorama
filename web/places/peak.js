import * as T from 'three';
import { jet } from './jet.js';
import { rollout } from './rollout.js';

// One illustrative bank, in seconds. Arrival times refer to main-wheel contact,
// departure times to lift-off. Each runway is used in a single direction.
export const bank = [
  { name: 'in1', at: 16, arrival: true, scheme: 0 },
  { name: 'out1', at: 56, arrival: false, scheme: 1 },
  { name: 'in2', at: 106, arrival: true, scheme: 2 },
  { name: 'out2', at: 146, arrival: false, scheme: 3 },
];
const ease = (t, d) => T.MathUtils.smoothstep(t, 0, d);
const mod = (t) => T.MathUtils.euclideanModulo(t, 180);
function axis(field, index) {
  const { a, b } = field.runways[index],
    angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const group = new T.Group();
  group.position.set(a[0], 0, a[1]);
  group.rotation.y = -angle;
  const local = ([x, z]) =>
    new T.Vector3((x - a[0]) * cos + (z - a[1]) * sin, 0, (z - a[1]) * cos - (x - a[0]) * sin);
  return { a, b, group, local };
}
function turn(curve, u) {
  const { x, z } = curve.getPointAt(u),
    dir = curve.getTangentAt(u);
  return { x, z, yaw: -Math.atan2(dir.z, dir.x) };
}
function arrivalRoute(field, { a, b }) {
  const exit = rollout(field, a, b, 70, true);
  return (t) => {
    const d = Math.max(0, -t) * 70;
    const altitude = 0.053 * (d < 175 ? (d * d) / 350 : d - 87.5);
    const pitch = (0.021 + 0.046 * ease(t + 3, 3)) * (1 - ease(t, 2.6));
    const pose = t < 0 ? { x: 350 - d, z: 0, yaw: 0 } : exit(t);
    return { ...pose, altitude, pitch, gear: 0, spoiler: ease(t, 0.72) * (1 - ease(t - 14, 5)) };
  };
}
function departureRoute(field, { local }) {
  // Westbound parallel, curved connector, hold short, then onto 05R.
  const taxi = field.taxi;
  const path = [...taxi[10].slice(-2), ...taxi[122].slice(1), ...taxi[127]].map(local);
  path[0].x = 970;
  const last = path.at(-1);
  last.z = 0;
  path.push(new T.Vector3(last.x + 28, 0, 0));
  const curve = new T.CatmullRomCurve3(path);
  curve.arcLengthDivisions = 2048;
  const length = curve.getLength();
  return (t) => {
    const v = 75,
      run = 25;
    const q = t + run;
    if (q < 0) {
      // Approach the hold line at 9 m/s, wait six seconds, then ease into line-up.
      const back = -q;
      let distance;
      if (back < 24) distance = 144 * (1 - ease(q + 24, 24));
      else if (back < 30) distance = 144;
      else {
        const u = back - 30;
        distance = 144 + (u < 5 ? 0.9 * u * u : 9 * (u - 2.5));
      }
      return {
        ...turn(curve, Math.max(0, 1 - distance / length)),
        altitude: 0,
        pitch: 0,
        gear: 0,
        spoiler: 0,
      };
    }
    const air = Math.max(0, t);
    return {
      x: last.x + 28 + v * (Math.min(run, q) ** 2 / (2 * run) + air),
      z: 0,
      yaw: 0,
      altitude: air < 3 ? air * air * 1.31 : 7.86 * (air - 1.5),
      pitch: 0.146 * ease(t + 2.5, 3.6),
      gear: ease(t - 2, 4),
      spoiler: 0,
    };
  };
}
export function peakTraffic(root, field, night) {
  const north = axis(field, 0),
    south = axis(field, 1);
  root.add(north.group, south.group);
  const arrival = arrivalRoute(field, north),
    departure = departureRoute(field, south);
  const movements = bank.map(({ name, at, arrival: incoming, scheme }) => {
    const plane = jet(night, scheme);
    plane.name = name;
    const haze = new T.Group();
    if (incoming) {
      north.group.add(haze);
      // A brief wisp behind each main wheel at initial contact.
      for (const side of [-1, 1])
        for (let i = 0; i < 4; i++) {
          const puff = new T.Mesh(
            new T.IcosahedronGeometry(1, 1),
            new T.MeshBasicMaterial({ color: 0xe4e3db, transparent: true, depthWrite: false }),
          );
          puff.userData.keepColor = true;
          puff.position.set(i * 3, 0.65, side * 2.84);
          haze.add(puff);
        }
    }
    (incoming ? north : south).group.add(plane);
    const gear = plane.getObjectByName('gear'),
      materials = new Set();
    plane.traverse((m) => {
      if (m.isMesh) materials.add(m.material);
    });
    return (seconds) => {
      const start = incoming ? -52 : -101;
      const t = mod(seconds - at - start) + start;
      const pose = incoming ? arrival(t) : departure(t);
      const { x, z, yaw, pitch, gear: retract, altitude, spoiler } = pose;
      const surface = 0.195 - 0.067 * ease(Math.abs(z) - 29, 2);
      plane.rotation.set(0, yaw, pitch, 'YXZ');
      plane.position.set(x, surface + altitude + 0.46 + 2.9 * Math.cos(pitch) + 2 * Math.sin(pitch), z);
      gear.scale.y = 1 - 0.98 * retract;
      gear.visible = retract < 0.99;
      plane.userData.spoil(spoiler);
      if (incoming) {
        haze.visible = t >= 0 && t < 1.55;
        const age = T.MathUtils.clamp(t, 0, 1.55);
        haze.position.set(348 + age * 6, 0.15 + age * 0.64, age * 0.92);
        haze.children.forEach((m, i) => {
          m.scale.set(1.7 + age * 2.8, 0.33 + age * 0.71, 0.53 + age * 0.94);
          m.material.opacity = 0.24 * ease(age - (i % 4) * 0.04, 0.1) * (1 - ease(age, 1.55));
        });
      }
      const alpha = incoming ? ease(t - start, 3) * ease(128 - t, 5) : ease(t - start, 5) * ease(79 - t, 4);
      plane.visible = alpha > 0 && x < 5000;
      for (const m of materials) {
        m.transparent = true;
        m.opacity = alpha;
      }
    };
  });
  return (t) => {
    for (const seek of movements) seek(t);
    root.userData.taoyuanServiceSeek?.((mod(t) * 48 * 4) / 180);
  };
}
