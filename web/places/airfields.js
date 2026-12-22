// Derived from the OSM subset in airfields.json (ODbL, © OpenStreetMap contributors).
import * as T from 'three';
import data from './airfields.json' with { type: 'json' };
import { shapes, bake } from './shapes.js';
import { jet } from './jet.js';
import { peakTraffic } from './peak.js';
import { turboprop } from './turboprop.js';
import { otters } from './local-routes.js';
import { islandHall } from './islands.js';
import { rollout } from './rollout.js';
import { localHalls } from './local-halls.js';
import { regionalDetails } from './regional.js';
import { taoyuanDetails } from './taoyuan.js';

import { palette } from './materials.js';
const { ceramic: ivory, glass: glazing, concrete: stone, light: amber } = palette;
const angle = ([x, z], [xx, zz]) => Math.atan2(zz - z, xx - x);
const dist = ([x, z], [xx, zz]) => Math.hypot(xx - x, zz - z);
const midpoint = ([x, z], [xx, zz]) => [(x + xx) / 2, (z + zz) / 2];
const shape = (p) => new T.Shape(p.map(([x, z]) => new T.Vector2(x, -z)));
function frame(group, x, z, rad) {
  const g = new T.Group();
  g.rotation.y = -rad;
  g.position.set(x, 0, z);
  group.add(g);
  return g;
}
function stripe({ box }, a, b, width, y, color, h = 0.04) {
  const [x, z] = midpoint(a, b),
    length = dist(a, b);
  if (length > 0.1) box(color, x, y, z, length + 0.08, h, width).rotation.y = -angle(a, b);
}
function inside([x, z], p) {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = p[i],
      [c, d] = p[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
}
function corridor(p, a, b, half) {
  const L = dist(a, b),
    u = (b[0] - a[0]) / L,
    v = (b[1] - a[1]) / L;
  return p.some(([x, z]) => {
    x -= a[0];
    z -= a[1];
    return Math.abs(z * u - x * v) < half && x * u + z * v > -half && x * u + z * v < L + half;
  });
}
// Mown margin beside the runway edge. Short island strips have homes right
// behind the fence, so they get a narrow one.
export const turfMargin = (r) => (dist(r.a, r.b) < 1500 ? 20 : 56);
function runway(group, r, night) {
  const { a, b, width } = r,
    L = dist(a, b);
  const g = frame(group, ...midpoint(a, b), angle(a, b));
  const { box } = shapes(g, night);
  box(0x87917b, 0, 0.034, 0, L + 25, 0.06, width + 2 * turfMargin(r));
  box(palette.asphalt, 0, 0.145, 0, L, 0.1, width);
  if (['05L/23R', '05R/23L', '18/36', '09/27'].includes(r.ref) && L > 3000) {
    for (let x = -L / 2 + 22; x < L / 2 - 1; x += 22) box(0x4f5658, x, 0.199, 0, 0.075, 0.006, width - 1);
    for (const side of [-1, 1]) {
      for (const band of [7, 17, 24]) box(0x4b5354, 0, 0.2, side * band, L, 0.006, 0.065);
      for (let i = 0; i < 48; i++) {
        const d = 208 + ((i * 59) % 303);
        for (const end of [-1, 1])
          box(
            i % 3 ? 0x484e51 : 0x50585a,
            end * (L / 2 - d),
            0.205,
            side * (1.8 + ((i * 17) % 29) * 0.12),
            16 + (i % 10) * 3,
            0.006,
            0.078,
          );
      }
    }
  }
  for (let x = -L / 2 + 120; x < L / 2 - 90; x += 60) box(ivory, x, 0.215, 0, 26, 0.025, 1.2);
  for (const side of [-1, 1]) {
    box(ivory, 0, 0.215, side * (width / 2 - 2), L - 12, 0.03, 0.7);
    for (let x = -L / 2 + 15; x < L / 2; x += 60)
      box(amber, x, 0.38, side * width * 0.5, night ? 2.3 : 1.35, 0.43, night ? 1.6 : 0.97);
    for (let x = -L / 2 + 20; x < L / 2; x += 28) {
      const i = (x + L / 2 - 20) / 28;
      if (i % 5 === 0 && turfMargin(r) > 50) box(0x817f65, x, 0.072, side * (width / 2 + 32), 24, 0.012, 33);
    }

    for (let i = -4; i <= 4; i++)
      box(ivory, side * (L / 2 - 34), 0.218, (width * i) / 11, 24, 0.032, width / 23);
    const designation = r.ref.split('/')[side < 0 ? 0 : 1];
    if (designation) {
      const mark = frame(g, side * (L / 2 - 76), 0, side < 0 ? 0 : Math.PI);
      const s = shapes(mark, night);
      for (const [i, digit] of [...designation].entries()) {
        const strokes = [
          '012345',
          '12',
          '01346',
          '01236',
          '1256',
          '02356',
          '023456',
          '012',
          '0123456',
          '012356',
        ];
        for (const k of strokes[digit] || { L: '345', R: '01456' }[digit] || '') {
          const [x, z] = [
            [8, 0],
            [4, 2.8],
            [-4, 2.8],
            [-8, 0],
            [-4, -2.8],
            [4, -2.8],
            [0, 0],
          ][k];
          s.box(
            ivory,
            x,
            0.235,
            z + (i - (designation.length - 1) / 2) * 9,
            z ? 8 : 1.4,
            0.03,
            z ? 1.4 : 6.6,
          );
        }
      }
      bake(mark);
    }
    for (const t of [-1, 1]) {
      box(ivory, side * (L / 2 - Math.min(300, L * 0.19)), 0.22, t * width * 0.255, 33, 0.035, width * 0.105);
      for (let i = 0; i < 4; i++)
        box(0x495056, side * (L / 2 - L * 0.14 + i * 8), 0.212, t * (1.7 + 0.42 * i), L * 0.12, 0.02, 0.34);
    }
  }
  bake(g);
}
function tower(s, x, z, h) {
  const { cyl } = s;
  cyl(ivory, x, h * 0.32, z, h * 0.078, h * 0.64, 16, h * 0.099);
  cyl(stone, x, h * 0.685, z, h * 0.14, h * 0.23, 16, h * 0.078);
  for (let i = 0; i < 3; i++) {
    cyl(glazing, x, h * (0.81 + i * 0.067), z, h * 0.14, h * 0.055, 24);
    cyl(ivory, x, h * (0.84 + i * 0.067), z, h * 0.145, h * 0.014, 24);
  }
  cyl(amber, x, h + 0.8, z, 0.3, 1.7);
}
// Distance from a point to the nearest edge of any ring.
function edgeDistance(p, rings) {
  let best = Infinity;
  for (const ring of rings)
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = [ring[i - 1], ring[i]], u = b[0] - a[0], v = b[1] - a[1];
      const k = T.MathUtils.clamp(((p[0] - a[0]) * u + (p[1] - a[1]) * v) / (u * u + v * v || 1), 0, 1);
      best = Math.min(best, Math.hypot(p[0] - a[0] - k * u, p[1] - a[1] - k * v));
    }
  return best;
}
// The public side of a hall is whichever mapped wall turns away from the apron.
// It gets a glazed lobby, doors and a cantilevered canopy; the roof gets its
// plant and skylights. Proportions are illustrative, positions follow the ring.
function kerbside(s, t, field, h, night) {
  const { ring } = t, { box, rod } = s;
  const area = ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
  // Some fields have no mapped apron; taxiways and runways face the same way.
  const airside = field.aprons.length ? field.aprons : [...field.taxi, ...field.stands, ...field.runways.map((r) => [r.a, r.b])];
  const others = field.terminals.filter((q) => q !== t).map((q) => q.ring);
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i], L = dist(a, b);
    if (L < 9) continue;
    const u = (b[0] - a[0]) / L, v = (b[1] - a[1]) / L, flip = area > 0 ? 1 : -1, n = [v * flip, -u * flip], yaw = -angle(a, b);
    const at = (k, out) => [a[0] + u * k + n[0] * out, a[1] + v * k + n[1] * out];
    const put = (c, k, y, out, w, tall, deep) => { const [x, z] = at(k, out); box(c, x, y, z, w, tall, deep).rotation.y = yaw; };
    if (others.some((q) => inside(at(L / 2, 6), q))) continue;
    const away = edgeDistance(at(L / 2, 25), airside) - edgeDistance(at(L / 2, -Math.min(25, t.depth / 2)), airside);
    const publicSide = away > 8 && !field.aprons.some((q) => inside(at(L / 2, 12), q));
    const bays = Math.max(2, Math.round(L / 6.5)), step = L / bays;
    for (let j = 0; j <= bays; j++) put(ivory, Math.min(L - 0.3, Math.max(0.3, j * step)), h * 0.46, 0.35, 0.45, h * 0.92, 0.7);
    put(0x9aa19c, L / 2, h * 0.47, 0.4, L, 0.35, 0.8);
    if (!publicSide || L < 14) continue;
    const top = Math.min(5.6, h * 0.62);
    put(night ? amber : glazing, L / 2, top * 0.46, 0.28, L - 1, top * 0.84, 0.3);
    for (let j = 0; j < bays * 2; j++) put(0xd9d6cc, ((j + 0.5) * step) / 2, top * 0.46, 0.46, 0.12, top * 0.84, 0.12);
    put(ivory, L / 2, top + 0.3, 3.1, L - 2, 0.42, 6.2);
    put(night ? amber : 0xf3efe3, L / 2, top + 0.05, 3.1, L - 4, 0.08, 4.6);
    for (let j = 0; j <= bays; j++) {
      const k = Math.min(L - 1.4, Math.max(1.4, j * step)), [x, z] = at(k, 5.6), [x0, z0] = at(k, 0.4);
      rod(0x8c9593, [x0, Math.min(h - 0.5, top + 3), z0], [x, top + 0.5, z], 0.1);
    }
    for (let k = 13; k < L - 8; k += 34) {
      put(0x33464d, k, 1.5, 0.62, 5.2, 3, 0.5);
      put(0xdfe5e2, k, 1.5, 0.9, 0.16, 2.9, 0.1);
      put(0x2f6f8f, k, top + 0.95, 6.1, 7, 0.95, 0.22);
    }
  }
  // Rooftop plant on a regular grid, only where the roof outline holds it.
  const g = [Math.cos(t.angle), Math.sin(t.angle)];
  for (let x = -t.width / 2 + 9; x < t.width / 2 - 6; x += 17) for (let z = -t.depth / 2 + 7; z < t.depth / 2 - 5; z += 13) {
    const p = [t.position[0] + x * g[0] - z * g[1], t.position[1] + x * g[1] + z * g[0]];
    if (!inside(p, ring) || edgeDistance(p, [ring]) < 5) continue;
    const k = Math.abs(Math.round(x * 7 + z * 13)) % 5, m = (c, y, w, tall, d) => { box(c, p[0], h + y, p[1], w, tall, d).rotation.y = -t.angle; };
    if (k < 2) { m(0xc9cbc4, 0.7, 11, 1.4, 1.7); m(night ? amber : glazing, 1.46, 10.4, 0.14, 1.2); }
    else if (k === 2) { m(0xb4b9b5, 1.1, 5.2, 2.2, 3.4); m(0x6f7a7a, 2.3, 4, 0.2, 2.4); }
    else if (k === 3) { m(0xa9afab, 0.6, 3, 1.2, 6); }
  }
}
function terminal(group, t, id, night, field) {
  const { name, position, ring, width: w, depth: d } = t;
  const { mesh } = shapes(group, night);
  if (name === '新塔台') {
    tower(shapes(group, night), ...position, 65);
    return;
  }
  const tpe = id === 'RCTP',
    long = tpe && w > 450;
  const h = tpe ? (long ? 14 : 23) : Math.min(18, 8 + w * 0.035);
  const body = mesh(new T.ExtrudeGeometry(shape(ring), { bevelEnabled: false, depth: h }), stone);
  body.rotation.x = -Math.PI / 2;
  const skin = shapes(group, night);
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1],
      b = ring[i];
    if (dist(a, b) < 3) continue;
    stripe(skin, a, b, 0.68, h * 0.65, night ? amber : glazing, h * 0.28);
    stripe(skin, a, b, 1.8, h - 0.4, ivory, 1);
  }
  if (!tpe && w > 45) kerbside(skin, t, field, h, night);
  const g = frame(group, ...position, t.angle),
    { box, face, cyl, rod } = shapes(g, night);
  // Roof sections follow the hall axis in the measured enclosing rectangle.
  function vault(x, z, width, depth, rise, c, mode = 'arc') {
    const point = (u, side) => [
      x + (side * width) / 2,
      h +
        0.65 +
        rise * (mode === 'flare' ? u * u : mode === 'gable' ? 1 - Math.abs(u) : Math.cos((u * Math.PI) / 2)),
      z + (u * depth) / 2,
    ];
    for (let i = -10; i < 10; i++) {
      const a = i / 10,
        b = (i + 1) / 10;
      face(c, point(a, -1), point(a, 1), point(b, 1), point(b, -1));
      for (const s of [-1, 1]) {
        const p = point(a, s),
          q = point(b, s);
        face(c, p, q, [q[0], h, q[2]], [p[0], h, p[2]]);
      }
      if (i % 2 === 0) rod(ivory, point(a, -1), point(a, 1), 0.32);
    }
  }
  if (tpe && !long) {
    const first = name === '第一航廈';
    vault(0, 0, w * 1.05, d * 1.04, first ? 16 : 12, first ? 0xd2dad6 : 0x9caead, first ? 'flare' : 'arc');
    for (let i = -7; i <= 7; i++) {
      const x = (i * w) / 15;
      box(ivory, x, h * 0.5, d * 0.52, 1.45, h, 1.45);
      box(glazing, x, h + 1 + (first ? 0 : 12), 0, 1.8, 1.1, 17);
    }
    box(ivory, 0, 10, d * 0.62, w * 1.13, 1.1, 22);
    for (let i = -6; i <= 6; i++) {
      const x = (w * i) / 13;
      cyl(stone, x, 4.9, d * 0.62, 0.85, 9.8);
      for (const side of [-1, 1]) {
        rod(ivory, [x, 10, side * d * 0.51], [x, first ? 39 : 24, side * d * 0.52], 0.56);
        if (first) rod(ivory, [x, 14, side * d * 0.51], [x, 38, side * d * 0.42], 0.62);
      }
    }
    for (let i = -18; i <= 18; i++) {
      const x = i * 5.4;
      if (i % 4 !== 0)
        box([glazing, ivory, 0xa56349, stone][Math.abs(i) % 4], x, 11.5, d * 0.635, 4, 1.5, 1.85);
    }
  } else if (long) {
    const north = name.includes('北登機');
    for (let i = 0; i < 16; i++) {
      const x = w * ((i + 0.5) / 16 - 0.5);
      if (north) vault(x, 0, w / 16, d, 3 + (i % 3), 0xe1e0d8);
      else box(i % 3 ? 0xc6ccc6 : 0xb6bdbb, x, h + 0.6, 0, w / 16 - 0.6, 1.2, d * 0.93);
      box(glazing, x, h + 1.4, 0, w / 22, 0.7, 4);
    }
  } else if (id === 'RCYU') {
    for (let i = -2; i <= 2; i++) vault((i * w) / 5, 0, w / 5, d, 7, 0xb5babc, 'gable');
  } else if (id === 'RCFN') {
    box(glazing, 0, h, 0, w * 0.52, 8, d * 0.68);
    cyl(ivory, 0, h + 3, d * 0.36, 5, 1, 32).rotation.x = Math.PI / 2;
    cyl(glazing, 0, h + 3, d * 0.36 + 0.6, 4, 0.3, 32).rotation.x = Math.PI / 2;
  } else if (id === 'RCKW') {
    for (const x of [-w * 0.32, w * 0.32]) vault(x, 0, w * 0.27, d, 7, 0xbd694c, 'gable');
    box(glazing, 0, h, 0, w * 0.45, 5, d * 0.5);
  } else if (id === 'RCKU') {
    vault(0, 0, w, d + 3, 5, 0x9d9892, 'gable');
    box(ivory, -w * 0.37, h * 0.62, 0, 10, h * 1.25, 11);
    box(glazing, -w * 0.37, h * 1.18, 0, 11, 2.8, 12);
  } else if (id === 'RCNN') {
    box(0xd39752, 0, h * 0.71, d / 2, w + 4, 0.8, 9);
    tower(shapes(g, night), w * 0.4, -d * 0.3, 24);
  }
  bake(g);
}
function scenery(field, id, night, turn) {
  const root = new T.Group(),
    ground = new T.Group(),
    s = shapes(ground, night);
  root.add(ground);
  for (const r of field.runways) runway(root, r, night);
  for (const ring of field.aprons) {
    const m = s.mesh(new T.ShapeGeometry(shape(ring)), 0xb3aa9a, 0, 0.088, 0);
    m.rotation.x = -Math.PI / 2;
  }
  // Rectangular segments leave a wedge of exposed ground at each bend.
  // Use the pavement material just below the surface, under its markings.
  const joints = new Set();
  for (const [paths, w, c, y] of [
    [field.taxi, field.span < 1800 ? 13 : 23, 0x93968e, 0.115],
    [field.stands, 0.6, 0xe6bf6b, 0.128],
    [field.bridges, 5, ivory, 6],
  ]) {
    for (const line of paths)
      for (let i = 1; i < line.length; i++) {
        stripe(s, line[i - 1], line[i], w, y, c, y > 1 ? 4 : 0.025);
        if (paths === field.taxi) {
          for (const [x,z] of [line[i-1],line[i]]) {
            const key = x + ',' + z;
            if (joints.has(key)) continue;
            joints.add(key);
            const cap = s.mesh(new T.CircleGeometry(w / 2, 16), c, x, y + .006, z);
            cap.rotation.x = -Math.PI / 2;
          }
          stripe(s, line[i - 1], line[i], 0.7, 0.143, 0xe7c67c);
        }
        if (y === 6) {
          s.cyl(glazing, line[i][0], 3, line[i][1], 1.35, 6, 8);
          if (['RCTP', 'RCMQ', 'RCKH'].includes(id)) {
            stripe(s, line[i - 1], line[i], 5.08, 6.33, night ? amber : glazing, 1.42);
            s.cyl(stone, line[i][0], 6, line[i][1], 2.61, 4.24, 12);
          }
        }
        if (turn && y === 0.115) {
          const p = line[i - 1],
            q = line[i],
            n = Math.floor(dist(p, q) / 26);
          for (let j = 0; j < n; j++) {
            const x = T.MathUtils.lerp(p[0], q[0], j / n),
              z = T.MathUtils.lerp(p[1], q[1], j / n);
            const a = angle(p, q);
            for (const side of [-1, 1])
              s.box(
                night ? 0x8bc8fa : 0x4b6571,
                x + side * 11 * Math.sin(a),
                0.25,
                z - side * 11 * Math.cos(a),
                0.43,
                0.29,
                0.43,
              );
          }
        }
      }
  }
  if (turn && id === 'RCTP') {
    // The apron polygons stop just short of the through lane. Fill only the
    // lead-in throats used by this study, under both painted centrelines.
    for (const i of [43, 47, 51, 55]) {
      const line = field.stands[i];
      for (let j = 1; j < line.length; j++) stripe(s, line[j - 1], line[j], 23, 0.069, 0xb3aa9a, 0.016);
    }
  }
  const hall = islandHall(id, field.terminals[0], night);
  if (hall) {
    root.add(hall);
  } else for (const t of field.terminals) terminal(ground, t, id, night, field);
  const occupied = [];
  const small = ['RCGI', 'RCLY', 'RCWA', 'RCCM'].includes(id);
  const prop = small || !['airport', 'RCTP', 'RCKH', 'RCMQ', 'RCNN', 'RCBS', 'RCQC'].includes(id);
  function park(p, rad) {
    const [x, z] = p;
    if (turn && id === 'RCKH' && z < 130) return;
    if (
      turn &&
      ((id === 'RCTP' && x + z < -280 && x > -570 && z > -650) || (id === 'RCKH' && x < -895 && x > -1125))
    )
      return;
    if (
      occupied.some((q) => dist(q, p) < (small ? 23 : 64)) ||
      field.terminals.some((t) => inside(p, t.ring) || t.ring.some((q) => dist(q, p) < (small ? 10 : 22)))
    )
      return;
    if (!field.aprons.some((poly) => inside(p, poly))) return;
    if (field.runways.some((r) => corridor([p], r.a, r.b, r.width / 2 + 20))) return;
    const model = prop
      ? turboprop(small ? 'DHC6' : 'AT76', night, occupied.length)
      : jet(night, occupied.length, true);
    const d = model.userData.dim;
    if (id === 'RCTP' || id === 'RCKH') {
      const service = frame(ground, x, z, rad),
        m = shapes(service, night);
      m.box(stone, 14, 1.3, 6, 6.8, 2.35, 2.5);
      m.box(glazing, 16, 2.1, 6, 1.3, 0.75, 2.55);
      for (let j = 0; j < 3; j++) m.box(0xdbc176, 11 - j * 3.5, 0.91, -6, 2.7, 1.55, 1.6);
      bake(service);
    }
    model.position.set(x, 0.11 + (d ? d.axle + d.radius : 3.36), z);
    model.rotation.y = -rad;
    root.add(model);
    occupied.push(p);
  }
  // Spread aircraft across the piers instead of filling adjacent positions in file order.
  const stands =
    id === 'RCTP' ? field.stands.map((_, i) => field.stands[(i * 37) % field.stands.length]) : field.stands;
  for (const line of turn && !['airport', 'RCTP', 'RCMQ', 'RCKH'].includes(id) ? [] : stands) {
    if (occupied.length >= ({ RCTP: 22, airport: 5 }[id] ?? 3)) break;
    const end = line.at(-1);
    if (!field.terminals.some((t) => dist(t.position, end) < (id === 'RCTP' ? 490 : 360))) continue;
    const a = angle(line.at(-2), end);
    // Songshan's lead-in lines run past the jet-bridge heads to the terminal.
    const back = id === 'airport' ? 30 : 14;
    park([end[0] - back * Math.cos(a), end[1] - back * Math.sin(a)], a);
  }
  if (turn && id === 'RCKH')
    for (const i of [11, 13]) {
      const [a, b] = field.stands[i],
        rad = angle(a, b);
      park([b[0] - 22 * Math.cos(rad), b[1] - 22 * Math.sin(rad)], rad);
    }
  if (id === 'RCMQ')
    for (const i of [36, 40, 23]) {
      const line = field.taxi[i],
        a = angle(line[1], line[0]),
        [x, z] = line[0];
      park([x - 26 * Math.cos(a), z - 26 * Math.sin(a)], a);
    }
  if (!occupied.length && id !== 'RCKW' && !turn) {
    const t = field.terminals[0];
    for (const ring of field.aprons) {
      const p = [0, 1].map((k) => ring.reduce((a, v) => a + v[k], 0) / ring.length);
      if (t && dist(p, t.position) > 420) continue;
      park(p, t ? angle(p, t.position) : 0);
      if (occupied.length) break;
    }
  }
  bake(ground);
  regionalDetails(root, field, id, night);
  if (!['RCTP', 'RCMQ', 'RCKH'].includes(id)) localHalls(root, field, id, night);
  if (id === 'RCTP') root.userData.taoyuanServiceSeek = taoyuanDetails(root, field, night);
  return root;
}
export function airfield(id) {
  const field = data[id],
    first = field.terminals[0];
  const focus = [first.position[0], 0, first.position[1]];
  const r = field.runways[0];
  return {
    ...field,
    focus,
    viewAngle: -angle(r.a, r.b) + 0.13,
    omit: (p) =>
      field.runways.some((r) => corridor(p, r.a, r.b, r.width / 2 + 8)) ||
      field.taxi.some((line) => line.some((q, i) => i && corridor(p, line[i - 1], q, 12))) ||
      field.aprons.some((poly) => p.every((q) => inside(q, poly))) ||
      field.terminals.some((t) => p.some((q) => inside(q, t.ring)) || inside(t.position, p)),
    create({ night = false, departure = false, event, peak = false, operations } = {}) {
      const turn = !event && operations;
      const group = scenery(field, id, night, turn);
      const seek = turn
        ? turn(group, field, id, night)
        : peak && !event && id === 'RCTP'
          ? peakTraffic(group, field, night)
          : movement(group, field, id, night, departure, event);
      seek(0);
      return { group, seek };
    },
  };
}

// Absolute time in seconds. A sample constrains the sense of travel, never a specific runway assignment.
function movement(group, field, id, night, departure, event) {
  if (id === 'RCKW') return () => {};
  if (event) departure = event.operation === 'departure';
  let { a, b } = field.runways[0];
  const heading = angle(a, b) + Math.PI / 2;
  if (Number.isFinite(event?.heading_deg) && Math.cos((event.heading_deg * Math.PI) / 180 - heading) < 0)
    [a, b] = [b, a];
  const axis = frame(group, ...a, angle(a, b)),
    L = dist(a, b);
  const small = otters.has(id),
    prop =
      L < 1700 ||
      (event ? event.aircraft_class === 'turboprop' : !['RCTP', 'RCKH', 'RCMQ', 'RCNN'].includes(id));
  const plane = prop ? turboprop(small ? 'DHC6' : 'AT76', night) : jet(night);
  const { main, axle, radius } = plane.userData.dim || { main: 2, axle: 2.9, radius: 0.46 };
  plane.name = 'movement';
  axis.add(plane);

  const gear = plane.getObjectByName('gear'),
    mats = new Set();
  plane.traverse((m) => {
    if (m.isMesh) mats.add(m.material);
  });
  const nominal = small ? 36 : prop ? 51 : 71;
  const v = event?.ground_speed_mps
      ? T.MathUtils.clamp(event.ground_speed_mps, nominal * 0.85, nominal * 1.12)
      : nominal,
    rotate = small ? 13 : prop ? 17 : 22;
  const exit = id === 'RCTP' && !departure ? rollout(field, a, b, v) : null;
  const smooth = (u) => T.MathUtils.smoothstep(u, 0, 1);
  return (seconds) => {
    const t = T.MathUtils.euclideanModulo(seconds, 48);
    const u = t - (departure ? rotate : 16);
    const pitch = departure
      ? 0.126 * smooth((u + 2) / 2.8)
      : (0.022 + 0.047 * smooth((u + 3) / 3)) * (1 - smooth(u / 2.2));
    const air = Math.max(0, u),
      d = Math.max(0, -u * v),
      flare = v * 2.5;
    const altitude = departure
      ? air < 3
        ? air * air * v * 0.017
        : (air - 1.5) * v * 0.102
      : 0.053 * (d < flare ? (d * d) / (2 * flare) : d - flare / 2);
    const brake = Math.min(30, (1.45 * L) / v),
      roll = Math.min(brake, air);
    const x = departure
      ? 50 + v * (Math.min(t, rotate) ** 2 / (2 * rotate) + air)
      : Math.min(350, L * 0.16) - d + v * (roll - roll ** 2 / (2 * brake));
    const taxi = exit && u >= 0 ? exit(u) : null;
    plane.rotation.set(0, taxi?.yaw ?? 0, pitch, 'YXZ');
    const ground = taxi?.z
      ? T.MathUtils.lerp(0.195, 0.128, T.MathUtils.smoothstep(Math.abs(taxi.z), 29, 31))
      : 0.195;
    plane.position.set(
      taxi?.x ?? x,
      ground + altitude + radius + axle * Math.cos(pitch) + main * Math.sin(pitch),
      taxi?.z ?? 0,
    );
    plane.userData.groundY = ground;
    plane.userData.spoil?.(departure ? 0 : smooth(u / 0.72) * (1 - smooth((u - 14) / 5)));
    gear.scale.y = departure && !small ? 1 - 0.98 * smooth((u - 2) / 3) : 1;
    for (const rotor of plane.userData.rotors) rotor.rotation.x = 16 * t;
    const opacity = smooth(t / 2) * smooth((48 - t) / 2);
    plane.visible = opacity > 0;
    for (const m of mats) {
      m.transparent = true;
      m.opacity = opacity;
    }
    group.userData.taoyuanServiceSeek?.(t);
  };
}
