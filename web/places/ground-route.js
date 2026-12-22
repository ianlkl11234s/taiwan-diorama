// Metres, +Z south. Fixed OSM way indices refer to the checked-in airfields.json.
// Smooth each corner locally so a long straight cannot bend a short connector.
import { localRoutes, otters, pathsFor } from './local-routes.js';
import { Vector2, MathUtils } from 'three';
const vec = (p) => new Vector2(...p);
const dir = (a, b) => b.clone().sub(a).normalize();
const shift = (p, v, s) => p.clone().addScaledVector(v, s);
function pavement(points, limit, start = 0, end = 0, local = false) {
  const path = [points[0]];
  function line(b) {
    const a = path.at(-1),
      n = Math.ceil(a.distanceTo(b));
    for (let i = 1; i <= n; i++) path.push(a.clone().lerp(b, i / n));
  }
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1];
    const r = Math.min(local ? 26 : 56, 0.47 * a.distanceTo(b), 0.47 * c.distanceTo(b));
    const u = shift(b, dir(b, a), r),
      v = shift(b, dir(b, c), r);
    line(u);
    const n = Math.ceil(2 * r);
    for (let j = 1; j <= n; j++) {
      const k = j / n;
      path.push(u.clone().lerp(b, k).lerp(b.clone().lerp(v, k), k));
    }
  }
  line(points.at(-1));
  const last = path.length - 1,
    angle = path.map((_, i) => {
      const range = local ? Math.max(1, Math.min(9, i, last - i)) : 16;
      const d = dir(path[Math.max(0, i - range)], path[Math.min(last, i + range)]);
      return Math.atan2(d.y, d.x);
    });
  const speed = path.map((p, i) => {
    const a = Math.max(0, i - 4),
      b = Math.min(last, i + 4);
    const turn = Math.abs(Math.sin(angle[b] - angle[a]));
    return Math.min(
      limit,
      (0.113 * path[a].distanceTo(path[b])) / Math.max(0.0001, turn),
      Math.sqrt((1.05 * path[a].distanceTo(path[b])) / Math.max(0.0001, turn)),
    );
  });
  speed[0] = start;
  speed[last] = end;
  // Bound acceleration and braking, including before a bend.
  const cap = (i, j) =>
    (speed[i] = Math.min(speed[i], Math.sqrt(speed[j] ** 2 + 1.55 * path[i].distanceTo(path[j]))));
  for (let i = 1; i <= last; i++) cap(i, i - 1);
  for (let i = last - 1; i >= 0; i--) cap(i, i + 1);
  const times = [0];
  for (let i = 1; i <= last; i++)
    times.push(times[i - 1] + (2 * path[i].distanceTo(path[i - 1])) / (speed[i] + speed[i - 1]));
  return {
    duration: times[last],
    start: speed[0],
    at(t) {
      let i = 0,
        j = last;
      while (j > i + 1) {
        const k = (i + j) >> 1;
        if (times[k] <= t) i = k;
        else j = k;
      }
      const u = MathUtils.clamp((t - times[i]) / (times[j] - times[i]), 0, 1);
      return {
        p: path[i].clone().lerp(path[j], u),
        a: angle[i] + Math.atan2(Math.sin(angle[j] - angle[i]), Math.cos(angle[j] - angle[i])) * u,
      };
    },
  };
}
export const schedules = {
  ...Object.fromEntries(
    Object.keys(localRoutes).map((id) => [
      id,
      [[id === 'airport' ? 'B738' : otters.has(id) ? 'DHC6' : 'AT76', 0]],
    ]),
  ),
  RCTP: [
    ['B77W', 55],
    ['B789', 51],
    ['A333', 47],
    ['B738', 43],
  ],
  RCMQ: [['B738', 27]],
  RCKH: [['A333', 1]],
};
export function route(f, id, stand, dim) {
  if (localRoutes[id]) {
    const r = pathsFor(f, id),
      { arrival, back, out, self } = r;
    // Hold clear of the runway on the last straight before the entry bend.
    const split = {
      airport: 9,
      RCNN: 2,
      RCKU: 5,
      RCYU: 1,
      RCFN: 1,
      RCBS: 2,
      RCQC: 1,
      RCFG: 0,
      RCMT: 0,
      RCKW: 0,
      RCCM: 0,
      RCWA: 0,
      RCGI: 0,
      RCLY: 0,
    }[id];
    const hold = out[split].clone().lerp(out[split + 1], 0.5);
    const terrainSpeed = self ? 5 : 10;
    return {
      ...r,
      taxi: pavement(arrival, terrainSpeed, self ? 4 : 8, 0, true),
      push: pavement(back, self ? 3 : 2.1, 0, 0, true),
      leave: pavement([...out.slice(0, split + 1), hold], terrainSpeed, 0, 0, true),
      lineup: pavement([hold, ...out.slice(split + 1)], self ? 4 : 6, 0, 0, true),
    };
  }

  const { taxi: t, runways: r } = f;
  const tp = id === 'RCTP',
    mq = id === 'RCMQ';
  const threshold = vec(mq ? r[0].b : r[0].a),
    axis = dir(threshold, vec(mq ? r[0].a : r[0].b));
  const project = (p, o = threshold) => shift(o, axis, p.clone().sub(o).dot(axis));
  const outOrigin = tp ? vec(r[1].a) : threshold;
  const heading = tp ? dir(outOrigin, vec(r[1].b)) : axis;
  const join = (p, v, q, w) => shift(p, v, q.clone().sub(p).cross(w) / v.cross(w));
  const rev = (i) => [...t[i]].reverse();
  let inbound, outbound, back, gate, exit, entry, bridge;
  if (tp) {
    const s = f.stands[stand],
      nose = vec(s.at(-1)),
      face = dir(vec(s.at(-2)), nose);
    const lane = dir(vec([59, -633]), vec([-706, 33]));
    const corner = join(nose, face, vec([59, -633]), lane);
    gate = shift(nose, face, -dim.nose - 10);
    const clear = shift(corner, lane, -76);
    exit = shift(project(vec(t[14][0])), axis, -65);
    inbound = [...t[14], ...t[26], [14, -735], ...t[32].slice(1), ...t[198].slice(1), [59, -633]].map(vec);
    inbound.push(corner, gate);
    back = [gate, corner, clear];
    outbound = [
      clear,
      ...[
        [-706, 33],
        [-1264, 515],
        ...t[155].slice(1),
        ...rev(163).slice(1),
        ...rev(164).slice(1),
        ...rev(152).slice(1),
        ...t[225],
        [-868, 1198],
        [-850, 1219],
        ...t[153],
        [-1058, 1492],
        [-1051, 1544],
        ...t[120].slice(1),
        ...t[4].slice(1),
        ...t[127].slice(1),
      ].map(vec),
    ];
    bridge = vec(
      f.bridges.flat().reduce((a, b) => (nose.distanceTo(vec(a)) < nose.distanceTo(vec(b)) ? a : b)),
    );
  } else if (mq) {
    // No stand IDs. The two opposite turns onto the lead-in are ways 28 and 27.
    const nose = vec(t[27][0]),
      face = dir(vec(t[27][1]), nose);
    gate = shift(nose, face, -dim.nose - 10);
    bridge = vec(f.bridges[1].at(-1));
    exit = shift(project(vec(t[5].at(-1))), axis, -75);
    inbound = [
      exit.clone().addScaledVector(axis, 63),
      ...rev(5).slice(1).map(vec),
      ...rev(43).slice(1, 3).map(vec),
      ...t[28].map(vec),
      gate,
    ];
    back = [gate, ...t[27].slice(1).map(vec), vec([-1035, 1213])];
    outbound = [
      back.at(-1),
      vec([-896, 915]),
      ...t[1].map(vec),
      ...rev(7).slice(1, -1).map(vec),
      vec([1044, 796]),
    ];
  } else {
    gate = vec([-1046, 191]);
    bridge = vec(f.bridges[1].at(-1));
    exit = shift(project(vec(t[6][0])), axis, -72);
    inbound = [
      project(vec(t[6][0])).toArray(),
      ...t[6].slice(1),
      ...t[36].slice(1),
      [-860, -74],
      ...rev(8).slice(1),
      ...t[31].slice(1, 4),
      ...t[15],
      [-999, 191],
      [-1046, 191],
    ].map(vec);
    back = [gate, vec([-999, 191]), vec([-1001, 266])];
    outbound = [
      back.at(-1),
      ...rev(4).slice(1).map(vec),
      vec([-1346, 86]),
      ...t[34].slice(1).map(vec),
      ...t[35].slice(1).map(vec),
    ];
  }
  outbound.splice(1, 0, shift(back.at(-1), dir(back.at(-1), back.at(-2)), 18));
  const last = outbound.at(-1);
  entry = shift(outOrigin, heading, last.clone().sub(outOrigin).dot(heading) + 76);
  if (mq) outbound[outbound.length - 1] = shift(entry, heading, -76);
  const hold = outbound.length - (tp ? 8 : mq ? 2 : 9);
  const stop = outbound[hold].clone().lerp(outbound[hold + 1], mq ? 0.72 : 0.5);
  inbound.unshift(shift(exit, axis, 18));
  outbound.push(shift(entry, heading, -23));
  const taxi = pavement([exit, ...inbound], tp ? 13 : 15, tp ? 20 : 9);
  const push = pavement(back, 2.45);
  const leave = pavement([...outbound.slice(0, hold + 1), stop], 14);
  const lineup = pavement([stop, ...outbound.slice(hold + 1), entry], 7);
  return { threshold, axis, heading, entry, exit, gate, bridge, taxi, push, leave, lineup };
}
