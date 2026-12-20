import * as T from 'three';
import { shapes, bake } from './shapes.js';
import { route, schedules } from './ground-route.js';
import { jet } from './jet.js';
import { turboprop } from './turboprop.js';
import { localRoutes, songshan } from './local-routes.js';
import { openStand } from './stand.js';
import { widebody } from './widebody.js';
const ease = (x, d) => T.MathUtils.smoothstep(x, 0, d);
const mod = T.MathUtils.euclideanModulo;
const pos = (p, v, d) => p.clone().addScaledVector(v, d);
function tractor(night) {
  const tug = new T.Group(),
    { box, cyl, rod } = shapes(tug, night);
  box(0x38414a, 0, 0.67, 0, 6.6, 0.61, 3.18);
  box(0xdfac4f, 0, 1, 0, 6.25, 0.65, 3.13);
  box(0x264252, 1.35, 1.68, 0, 2.25, 0.88, 2.8);
  box(0xf2ede0, 1.35, 2.18, 0, 2.45, 0.17, 2.95);
  cyl(0xffb843, 0.5, 2.4, 1, 0.15, 0.32);
  for (const z of [-1.48, 1.48]) {
    for (const x of [-2, 2]) {
      cyl(0x24292c, x, 0.51, z, 0.5, 0.44, 18).rotation.x = Math.PI / 2;
      cyl(0x999e9a, x, 0.51, z, 0.29, 0.46, 18).rotation.x = Math.PI / 2;
    }
    for (const x of [0.32, 1.55, 2.38]) box(0xe9e3d7, x, 1.65, z * 0.95, 0.095, 1, 0.09);
    box(0xffdb92, 3.13, 1, z * 0.8, 0.12, 0.23, 0.42);
    rod(0xdec277, [-3, 0.65, z * 0.36], [-7, 0.52, 0], 0.095);
  }
  return bake(tug);
}
function equipment(root, r, dim, night) {
  const tug = tractor(night),
    bridge = new T.Group(),
    mark = new T.Group();
  root.add(tug, bridge, mark);
  const { box, cyl } = shapes(bridge, night),
    s = shapes(mark, night);
  const a = r.taxi.at(r.taxi.duration).a;
  const v = new T.Vector2(Math.cos(a), Math.sin(a)),
    side = new T.Vector2(v.y, -v.x);
  const door = pos(pos(r.gate, v, dim.nose + 2.4), side, dim.main > 3 ? 2.95 : 1.87);
  const diff = door.clone().sub(r.bridge),
    length = diff.length();
  bridge.position.set(r.bridge.x, dim.main > 3 ? 6 : 4.6, r.bridge.y);
  bridge.rotation.y = -Math.atan2(diff.y, diff.x);
  box(0xd8d9d0, length / 2, 0, 0, length, 2.9, 3.1);
  box(0x485f6c, length / 2, 0.14, 0, length, 0.95, 3.15);
  box(0x44515b, length - 0.6, 0, 0, 1.2, 3, 3.3);
  for (let i = 0; i < length - 1; i += 1.7) box(0xe0dfd3, i, 0.2, 0, 0.13, 1.25, 3.18);
  cyl(0xaeb3b1, length * 0.55, -2.2, 0, 0.46, 4.3);
  mark.rotation.y = -a;
  mark.position.set(r.gate.x, 0.16, r.gate.y);
  for (const z of [-1, 1]) {
    for (let i = 0; i < 12; i++) s.box(0xf5f1db, -38 + i * 6, 0.01, 38 * z, 3.7, 0.016, 0.23);
    s.box(0xbb624d, 0, 0, 37 * z, 80, 0.02, 0.33);
    s.box(0xd6bd7b, dim.nose, 0.03, z * 1.6, 0.36, 0.025, 3);
  }
  s.box(0xe0b457, -13, 0.02, 0, dim.nose * 2 + 26, 0.02, 0.29);
  // Concrete joints, stand stop bars, apron equipment kept outside the wing envelope.
  const edge = dim.main > 3 ? 36 : 23;
  for (let i = -4; i <= 4; i++) {
    s.box(0x958f83, i * 9, -0.031, 0, 0.065, 0.008, 72);
    s.box(0x958f83, 0, -0.031, i * 9, 77, 0.008, 0.065);
  }
  for (const z of [-1, 1]) {
    for (let i = 0; i < 7; i++) s.box(0xe2decd, 14 + i * 2.25, 0.023, z * edge, 1.36, 0.022, 0.23);
    for (const x of [-15, 1, 15, 28]) {
      s.cyl(0xd87640, x, 0.31, z * edge, 0.27, 0.64, 8, 0.08);
      s.cyl(0xffeed3, x, 0.33, z * edge, 0.19, 0.13, 8, 0.16);
      s.box(0x40474a, x, 0.04, z * edge, 0.56, 0.1, 0.56);
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = dim.nose - 4 - i * 3.7;
    s.box(0x45535b, x, 0.52, edge + 3, 3.32, 0.36, 1.85);
    s.box(i === 1 ? 0xb4bec1 : 0xd8ba79, x, 1.3, edge + 3, 2.9, 1.27, 1.71);
    for (const dx of [-1, 1])
      for (const dz of [-1, 1])
        s.cyl(0x272f38, x + dx, 0.26, edge + 3 + dz * 0.86, 0.29, 0.19, 10).rotation.x = Math.PI / 2;
  }
  bake(bridge);
  bake(mark);
  return (t, times, pose) => {
    const { dock, push, release } = times;
    const connected = ease(t - dock - 2, 9) * (1 - ease(t - push + 14, 10));
    bridge.scale.x = 0.21 + 0.79 * connected;
    tug.visible = t >= push - 16 && t < release + 15;
    if (!tug.visible) return;
    const clear = 1 - ease(t - push + 16, 13) + ease(t - release, 13);
    const f = new T.Vector2(Math.cos(pose.a), Math.sin(pose.a));
    const spot = pos(
      pos(pose.p, f, dim.nose + 7 + Math.sin((clear * Math.PI) / 2) * 4),
      new T.Vector2(-f.y, f.x),
      clear * clear * 24,
    );
    tug.position.set(spot.x, 0.14, spot.y);
    tug.rotation.y = -pose.a - clear * 1.5;
  };
}
function movement(root, f, id, night, [type, stand], index, period) {
  const narrow = type === 'B738';
  const prop = type === 'AT76' || type === 'DHC6',
    small = type === 'DHC6';
  const plane = prop
    ? turboprop(type, night, id.charCodeAt(3) % 4)
    : narrow
      ? jet(night, index)
      : widebody(type, night, index);
  const dim = plane.userData.dim || { main: 2, axle: 2.9, radius: 0.46, nose: 13.6 };
  const r = route(f, id, stand, dim),
    gear = plane.getObjectByName('gear');
  const service = localRoutes[id]
    ? openStand(root, r, dim, night, id, tractor(night))
    : equipment(root, r, dim, night);
  plane.name = type;
  root.add(plane);
  const touchdown = pos(
      r.threshold,
      r.axis,
      small
        ? 85
        : id === 'RCMT'
          ? 121
          : id === 'RCBS'
            ? 350
            : prop
              ? 175
              : id === 'airport'
                ? 282
                : margin(id),
    ),
    v = small ? 31 : id === 'RCMT' ? 44 : prop ? 50 : narrow ? 67 : 72;
  const roll = (2 * touchdown.distanceTo(r.exit)) / (v + r.taxi.start);
  const dock = roll + r.taxi.duration;
  const push = dock + (id === 'RCTP' ? 64 : 82);
  const release = push + r.push.duration,
    clear = release + (small ? 3 : 16),
    hold = clear + r.leave.duration;
  const line = hold + 10,
    run = line + r.lineup.duration;
  const rotate = small ? 13 : prop ? 19 : narrow ? 28 : 37,
    lift = run + rotate,
    climb = small ? 35 : prop ? 53 : narrow ? 74 : 81;
  if (localRoutes[id]) period = root.userData.period = Math.ceil((lift + 92) / 48) * 48;
  const times = { roll, dock, push, release, clear, hold, line, run, lift };
  const offset = id === 'RCTP' ? 100 + [0, 90, 402, 492][index] : 30;
  plane.userData.times = times;
  plane.userData.offset = offset;
  const haze = new T.Group();
  root.add(haze);
  haze.position.set(touchdown.x, 0.4, touchdown.y);
  haze.rotation.y = -Math.atan2(r.axis.y, r.axis.x);
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const m = new T.Mesh(
        new T.IcosahedronGeometry(1, 1),
        new T.MeshBasicMaterial({ color: 0xece9df, transparent: true, depthWrite: false }),
      );
      m.position.set(-dim.main + i * 2, 0.1, side * (prop ? 1.6 : narrow ? 2.84 : 4.8));
      m.userData.keepColor = true;
      haze.add(m);
    }
  const mats = new Set();
  plane.traverse((o) => {
    if (o.isMesh) mats.add(o.material);
  });
  const angle = (d) => Math.atan2(d.y, d.x);
  return (seconds) => {
    const t = mod(seconds - offset + 44, period) - 44;
    let pose,
      pitch = 0,
      alt = 0,
      ground = id === 'airport' ? 0.16 : 0.13;
    if (t < roll) {
      const d = Math.max(0, -t * v);
      pose = {
        p: pos(touchdown, r.axis, t < 0 ? -d : t * (v - ((v - r.taxi.start) * t) / (2 * roll))),
        a: angle(r.axis),
      };
      pitch = (0.024 + 0.046 * ease(t + 3, 3)) * (1 - ease(t, 3.2));
      alt = 0.0524 * (d < 180 ? (d * d) / 360 : d - 90);
      ground = id === 'airport' ? 0.24 : 0.195;
    } else if (t < push) {
      pose = r.taxi.at(t - roll);
      ground += (id === 'airport' ? 0.08 : 0.065) * (1 - ease(t - roll, 7));
    } else if (t < clear) {
      pose = r.push.at(t - push);
      if (!small) pose.a += Math.PI;
    } else if (t < line) pose = r.leave.at(t - clear);
    else if (t < run) {
      pose = r.lineup.at(t - line);
      ground += (id === 'airport' ? 0.08 : 0.065) * ease(t - run + 8, 6);
    } else {
      const air = Math.max(0, t - lift);
      pose = {
        p: pos(r.entry, r.heading, climb * (Math.min(rotate, t - run) ** 2 / (2 * rotate) + air)),
        a: angle(r.heading),
      };
      pitch = 0.143 * ease(t - lift + 3, 4);
      alt = (air < 4 ? air * air : 8 * (air - 2)) * (small ? 0.46 : prop ? 0.68 : 1);
      ground = id === 'airport' ? 0.24 : 0.195;
    }
    const alpha = ease(t + 44, 4) * (1 - ease(t - lift - 34, 5));
    plane.visible = alpha > 0;
    for (const m of mats) {
      m.transparent = true;
      m.opacity = alpha;
    }
    plane.position.set(
      pose.p.x,
      ground + alt + dim.radius + dim.axle * Math.cos(pitch) + dim.main * Math.sin(pitch),
      pose.p.y,
    );
    plane.userData.groundY = ground;
    plane.rotation.set(0, -pose.a, pitch, 'YXZ');
    plane.userData.spoil(ease(t, 0.7) * (1 - ease(t - roll + 10, 7)));
    gear.scale.y = small ? 1 : 1 - 0.98 * ease(t - lift - 2, 5);
    gear.visible = small || t < lift + 7;
    if (prop) {
      // Analytic integral of a smooth engine coast-down, dwell and restart.
      const ramp = (x) => (x <= 0 ? 0 : x >= 6 ? x - 3 : 6 * ((x / 6) ** 3 - 0.5 * (x / 6) ** 4));
      const theta = 13 * (t - ramp(t - dock) + ramp(t - (small ? push - 11 : release - 9)));
      for (const rotor of plane.userData.rotors) rotor.rotation.x = theta;
    }
    haze.visible = t >= 0 && t < 1.6;
    if (haze.visible)
      haze.children.forEach((m, i) => {
        const age = Math.max(0, t - (i % 4) * 0.04);
        m.scale.set(1.4 + age * 2.9, 0.51 + age * 0.86, 0.62 + age * 1.33);
        m.position.y = 0.13 + age * 0.93;
        m.material.opacity = 0.27 * ease(age, 0.13) * (1 - ease(t, 1.6));
      });
    service(t, times, pose);
  };
}
function margin(id) {
  return id === 'RCMQ' ? 310 : 365;
}
export function operations(root, f, id, night) {
  // The three original airport loops have a fixed dispatch plan. Single-aircraft
  // stations derive their cycle from the complete, uncut taxi path.
  const period = id === 'RCTP' ? 804 : id === 'RCMQ' ? 960 : 720;
  root.userData.period = period;
  const seeks = schedules[id].map((job, i) => movement(root, f || songshan, id, night, job, i, period));
  return (t) => {
    for (const seek of seeks) seek(t);
    root.userData.taoyuanServiceSeek?.((mod(t, period) * 48 * Math.round(period / 48)) / period);
  };
}
