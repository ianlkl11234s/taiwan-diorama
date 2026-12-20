import { CatmullRomCurve3, Vector3 } from 'three';

// Map taxiway vertices into the selected runway's longitudinal / lateral frame.
// Pick a forward exit on the terminal side. Do not depend on OSM feature order.
export function rollout(field, a, b, speed, extend = false) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]),
    dx = (b[0] - a[0]) / len,
    dz = (b[1] - a[1]) / len;
  const local = ([x, z]) =>
    new Vector3((x - a[0]) * dx + (z - a[1]) * dz, 0, (z - a[1]) * dx - (x - a[0]) * dz);
  const sign = Math.sign(local(field.terminals[0].position).z);
  const exits = [];
  for (const line of field.taxi) {
    const path = line.map(local);
    if (Math.abs(path.at(-1).z) < Math.abs(path[0].z)) path.reverse();
    if (Math.abs(path[0].z) > 3 || path.at(-1).z * sign < 110) continue;
    // Discard portions of the mapped way coincident with the runway.
    while (path.length > 2 && Math.abs(path[1].z) < 3) path.shift();
    if (path[0].x < 1160 || path[0].x > 1650 || path[1].x <= path[0].x || path.at(-1).x - path[0].x < 300)
      continue;
    exits.push(path);
  }
  const path = exits.sort((p, q) => p[0].x - q[0].x)[0];
  if (!path) return null;
  const start = path[0].x - 52;
  path[0].z = 0;
  path.unshift(new Vector3(start, 0, 0));
  if (extend) {
    // Continue through the surveyed connector instead of switching curves mid-turn.
    const end = path.at(-1);
    const branch = field.taxi
      .map((line) => line.map(local))
      .find((line) => line[0].distanceTo(end) < 1 && line.at(-1).x > end.x + 100 && line.at(-1).z > 210);
    if (!branch) throw Error('RCTP high-speed connector missing');
    const next = branch.at(-1);
    const parallel = field.taxi
      .map((line) => line.map(local))
      .find(
        (line) => line[0].x < next.x && line.at(-1).x > next.x + 1100 && Math.abs(line[0].z - next.z) < 3,
      );
    if (!parallel) throw Error('RCTP parallel taxiway missing');
    path.push(...branch.slice(1));
    for (let i = 1; i <= 13; i++) {
      const x = next.x + i * 90;
      path.push(
        parallel[0].clone().lerp(parallel.at(-1), (x - parallel[0].x) / (parallel.at(-1).x - parallel[0].x)),
      );
    }
  }
  const turn = new CatmullRomCurve3(path);
  turn.arcLengthDivisions = 2048;
  const distance = turn.getLength();
  const taxiSpeed = 28,
    duration = (2 * (start - 350)) / (speed + taxiSpeed);
  return (elapsed) => {
    if (elapsed <= duration)
      return { x: 350 + elapsed * (speed - ((speed - taxiSpeed) * elapsed) / (2 * duration)), z: 0, yaw: 0 };
    const t = elapsed - duration;
    // Gradually slow to apron speed after the turn begins.
    const along = 15 * t + 117 * (1 - Math.exp(-t / 9));
    const late = extend ? Math.max(0, t - 24) : 0;
    const u = Math.min(1, (along - 7 * (late - 8 * (1 - Math.exp(-late / 8)))) / distance);
    const { x, z } = turn.getPointAt(u),
      tangent = turn.getTangentAt(u);
    return { x, z, yaw: -Math.atan2(tangent.z, tangent.x) };
  };
}
