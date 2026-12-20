// Twin-aisle studies in metres. +X points toward the nose; painted schemes are fictional.
// Primary dimensions: Boeing 777 / 787 and Airbus A330 manufacturer data (see docs/places-widebody.md).
import * as T from 'three';
import { bake, shapes } from './shapes.js';

const china = 0xf6f5ed,
  alloy = 0xa4afb2,
  rubber = 0x202b36,
  glass = 0x172f44;
const paints = [
  [0x116579, 0x56c0aa],
  [0x233e71, 0xeab759],
  [0x924036, 0xe29559],
  [0x235e52, 0xaac64a],
];

// length, span and height are manufacturer published overall dimensions, in metres.
export const widebodyDimensions = Object.freeze({
  B77W: Object.freeze({ length: 73.9, span: 64.8, height: 18.5 }),
  B789: Object.freeze({ length: 62.8, span: 60.1, height: 17.0 }),
  A333: Object.freeze({ length: 63.66, span: 60.3, height: 16.79 }),
});

const types = {
  B77W: {
    ...widebodyDimensions.B77W,
    body: 6.19,
    main: 5.4,
    axle: 5.0,
    radius: 0.72,
    nose: 27.1,
    engine: 1.72,
    bogie: 3,
    windows: 86,
    rake: 4.3,
  },
  B789: {
    ...widebodyDimensions.B789,
    body: 5.77,
    main: 4.6,
    axle: 4.72,
    radius: 0.65,
    nose: 22.1,
    engine: 1.45,
    bogie: 2,
    windows: 72,
    rake: 1.05,
    flex: 0.72,
  },
  A333: {
    ...widebodyDimensions.A333,
    body: 5.64,
    main: 4.1,
    axle: 4.64,
    radius: 0.64,
    nose: 22.3,
    engine: 1.37,
    bogie: 2,
    windows: 76,
    rake: 0.42,
    fence: true,
  },
};

function shell(rows, n = 28) {
  const v = [],
    i = [];
  for (let j = 0; j < rows.length; j++) {
    const [x, rz, ry, y] = rows[j];
    for (let k = 0; k < n; k++) {
      const a = (k * Math.PI * 2) / n;
      v.push(x, y + ry * Math.cos(a), rz * Math.sin(a));
      if (j === rows.length - 1) continue;
      const p = j * n + k,
        q = j * n + ((k + 1) % n);
      i.push(p, q, p + n, q, q + n, p + n);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setIndex(i);
  g.computeVertexNormals();
  return g;
}

function wing(s, c, side, p, paint, spoilers, parked) {
  // Retain the physical span after the 0.1 m navigation-light sphere is added at each tip.
  const z0 = p.body * 0.32,
    tip = p.span / 2 - 0.087;
  // B777's long raked tip, the short 787 curved tip, and A330's fence are deliberately distinct.
  const rows = [
    [z0, 8.1, -8.4, -1.22],
    [9, 3.7, -8.6, -0.89],
    [15, -0.55, -9.95, -0.21],
    [22, -5.3, -11.4, p.flex ? 1.04 : 0.62],
    [tip - 3, -10.3, -13.65, p.flex ? 2.55 : 1.47],
    [tip, p.fence ? -12.3 : -14, p.rake > 2 ? -15.23 : -14.94, p.flex ? 4 : 2.1],
  ];
  const at = ([z, lead, trail, y], t, drop = 0) => [lead + (trail - lead) * t, y - drop, side * z];
  for (let j = 1; j < rows.length; j++) {
    const a = rows[j - 1],
      b = rows[j];
    s.face(0xd1d8d9, at(a, 0), at(b, 0), at(b, 1), at(a, 1));
    s.face(alloy, at(a, 0, 0.16), at(b, 0, 0.13), at(b, 1), at(a, 1));
    s.rod(alloy, at(a, 0), at(b, 0), 0.095);
    for (const f of [0.14, 0.78]) s.rod(0x93a2a7, at(a, f), at(b, f), 0.034);
    if (j < 4) {
      const spoiler = new T.Group(),
        q = shapes(spoiler, false),
        hinge = at(a, 0.56, -0.035);
      const rel = (point) => point.map((v, k) => v - hinge[k]);
      const axis = new T.Vector3(...rel(at(b, 0.56, -0.035))).normalize().multiplyScalar(-side);
      spoiler.userData.hinge = axis;
      q.face(
        0x94a5a8,
        [0, 0, 0],
        rel(at(b, 0.56, -0.035)),
        rel(at(b, 0.77, -0.035)),
        rel(at(a, 0.77, -0.035)),
      );
      spoiler.position.set(...hinge);
      c.add(spoiler);
      spoilers.push(spoiler);
      s.rod(alloy, at(b, 0.67, 0.21), at(b, 1.15, 0.19), 0.19);
    }
  }
  if (p.fence) {
    const r = rows.at(-1);
    s.face(paint, at(r, 0.12), at(r, 0.1, -1.25), at(r, 0.3, -1.35), at(r, 0.33));
    s.face(paint, at(r, 0.84), at(r, 0.82, 0.95), at(r, 0.97, 1.05), at(r, 0.98));
  }
  s.mesh(new T.SphereGeometry(0.1, 6, 4), side > 0 ? 0x49c79b : 0xe44131, ...at(rows.at(-1), 0.15, -0.02));
  // High-bypass nacelle, pylon, lip, fan and exhaust remain visually separate at close range.
  const engineZ = Math.min(tip - 5.5, 10.4),
    ex = 4.05,
    ey = -2.86,
    ez = side * engineZ;
  s.rod(alloy, [ex - 0.9, ey + 1.45, side * (engineZ - 0.45)], [ex - 0.15, ey + 0.28, ez], 0.19);
  s.box(alloy, ex - 1.24, ey + 1.29, ez, 4.55, 1.76, 0.5);
  // The intake faces +X, so the bright lip/fan are at the forward (+X) end.
  const nacelle = [
    [-2.35, p.engine * 0.72, p.engine * 0.74, ey],
    [-1.5, p.engine * 0.86, p.engine * 0.9, ey],
    [0.55, p.engine, p.engine, ey],
    [1.5, p.engine * 0.73, p.engine * 0.76, ey],
  ];
  s.mesh(shell(nacelle, 24), paint, ex, 0, ez);
  for (const [x, r, colour] of [
    [1.52, p.engine * 0.74, alloy],
    [1.55, p.engine * 0.55, rubber],
    [1.58, p.engine * 0.16, alloy],
    [-2.35, p.engine * 0.67, 0x46525a],
  ]) {
    const m = s.cyl(colour, ex + x, ey, ez, r, 0.14, 24);
    m.rotation.z = Math.PI / 2;
  }
  if (!parked)
    for (let k = 0; k < 18; k++) {
      const a = (k * Math.PI * 2) / 18;
      s.rod(
        0x4d5960,
        [ex + 1.59, ey, ez],
        [ex + 1.61, ey + Math.cos(a) * p.engine * 0.5, ez + Math.sin(a) * p.engine * 0.5],
        0.025,
      );
    }
  if (p.flex)
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI * 2) / 8,
        b = a + 0.25;
      s.face(
        0x59666b,
        [ex - 2.35, ey + Math.cos(a) * p.engine * 0.57, ez + Math.sin(a) * p.engine * 0.57],
        [ex - 2.72, ey + Math.cos(b) * p.engine * 0.43, ez + Math.sin(b) * p.engine * 0.43],
        [ex - 2.35, ey + Math.cos(b) * p.engine * 0.57, ez + Math.sin(b) * p.engine * 0.57],
      );
    }
}

function landingGear(gear, s, p) {
  const track = p.main * 0.95;
  for (const side of [-1, 1]) {
    const z = side * track;
    s.rod(alloy, [-p.main + 1.1, -1.65, side * (track * 0.45)], [-p.main, -p.axle, z], 0.16);
    s.rod(alloy, [-p.main - 0.65, -1.45, side * (track * 0.6)], [-p.main, -p.axle, z], 0.11);
    for (let a = 0; a < p.bogie; a++)
      for (const dz of [-0.35, 0.35]) {
        const x = -p.main + (a - (p.bogie - 1) / 2) * 1.14;
        const w = s.cyl(rubber, x, -p.axle, z + dz, p.radius, 0.31, 14);
        w.rotation.x = Math.PI / 2;
        const h = s.cyl(alloy, x, -p.axle, z + dz, p.radius * 0.43, 0.325, 14);
        h.rotation.x = Math.PI / 2;
      }
  }
  s.rod(alloy, [p.nose - 0.28, -1.5, 0], [p.nose, -p.axle - 0.24 * p.radius, 0], 0.11);
  for (const z of [-0.22, 0.22]) {
    const w = s.cyl(rubber, p.nose, -p.axle - 0.24 * p.radius, z, p.radius * 0.76, 0.23, 14);
    w.rotation.x = Math.PI / 2;
    const h = s.cyl(alloy, p.nose, -p.axle - 0.24 * p.radius, z, p.radius * 0.31, 0.24, 14);
    h.rotation.x = Math.PI / 2;
  }
  gear.name = 'gear';
}

export function widebody(type, night = false, scheme = 0, parked = false) {
  const p = types[type];
  if (!p) throw new RangeError(`Unknown widebody type: ${type}`);
  const plane = new T.Group(),
    s = shapes(plane, night),
    gear = new T.Group(),
    wheels = shapes(gear, night);
  const [paint, trim] = paints[scheme % paints.length],
    half = p.length / 2,
    r = p.body / 2,
    bodyY = 0;
  const spoilers = [];
  // Tail cone rises above the fuselage centreline; lower belly remains clear of the wheels/ground.
  const body = [
    [-half, 0.04, 0.045, 1.76],
    [-half + 2, 0.74, 0.65, 1.38],
    [-half + 5, r * 0.59, r * 0.54, 0.98],
    [-half + 10, r * 0.9, r * 0.87, 0.36],
    [-half + 14, r, r, 0],
    [half - 8.8, r, r, 0],
    [half - 6, r * 0.97, r * 0.97, -0.07],
    [half - 4.5, r * 0.9, r * 0.87, -0.26],
    [half - 3, r * 0.76, r * 0.66, -0.57],
    [half - 1.6, r * 0.57, r * 0.47, -0.84],
    [half - 0.59, r * 0.35, r * 0.28, -0.92],
    [half - 0.15, r * 0.18, r * 0.13, -0.95],
    [half, 0.02, 0.02, -0.96],
  ];
  function skin(x, y, side) {
    const i = body.findIndex((row) => row[0] >= x);
    const a = body[i - 1],
      b = body[i],
      t = (x - a[0]) / (b[0] - a[0]);
    const [, w, h, cy] = a.map((v, k) => v + t * (b[k] - v));
    return [x, y, side * (0.024 + w * Math.sqrt(Math.max(0, 1 - ((y - cy) / h) ** 2)))];
  }
  s.mesh(shell(body, parked ? 18 : 32), china);
  for (const side of [-1, 1]) {
    const doors = [-half + 11, -half * 0.36, half * 0.35, half - 7];
    for (let k = 0; k < p.windows; k++) {
      const x = -half + 11.9 + k * ((p.length - 20) / (p.windows - 1));
      if (doors.some((d) => Math.abs(d - x) < 0.67)) continue;
      const m = s.mesh(
        new T.SphereGeometry(1, 7, 5),
        night && k % 5 ? 0xffdb92 : glass,
        ...skin(x, 0.38, side),
      );
      m.scale.set(0.17, 0.21, 0.035);
    }
    // Door outlines and handles deliberately project beyond the skin, rather than disappearing into it.
    for (const x of doors) {
      const out = skin(x, 0.18, side)[2];
      s.face(
        0x7b878c,
        [x - 0.46, -0.95, out],
        [x + 0.46, -0.95, out],
        [x + 0.46, 1.13, out],
        [x - 0.46, 1.13, out],
      );
      s.face(
        china,
        [x - 0.4, -0.88, out + side * 0.024],
        [x + 0.4, -0.88, out + side * 0.024],
        [x + 0.4, 1.06, out + side * 0.024],
        [x - 0.4, 1.06, out + side * 0.024],
      );
      s.mesh(new T.SphereGeometry(0.045, 5, 4), trim, x + 0.25, 0.05, out + side * 0.08);
    }
    // Cockpit's multi-pane windscreen is kept distinct from cabin windows.
    for (const [x0, x1] of [
      [6.45, 5.48],
      [5.38, 4.38],
      [4.29, 3.39],
      [3.32, 2.85],
    ]) {
      const pt = (u, v) => {
        const point = skin(half - T.MathUtils.lerp(x0 + 0.24 * v, x1 + 0.34 * v, u), 0.13 + 0.81 * v, side);
        point[2] += 0.026 * side;
        return point;
      };
      for (let a = 0; a < 1; a += 0.25)
        for (let b = 0; b < 1; b += 0.25)
          s.face(glass, pt(a, b), pt(a + 0.25, b), pt(a + 0.25, b + 0.25), pt(a, b + 0.25));
    }
    for (let i = 0; i < 32; i++) {
      const x = -half + 8 + (i * (p.length - 15)) / 32,
        dx = (p.length - 15) / 32;
      const y = -0.98 + 1.8 * Math.exp(-i * 0.32);
      s.face(
        paint,
        skin(x, y, side),
        skin(x + dx, y, side),
        skin(x + dx, y - 0.25, side),
        skin(x, y - 0.25, side),
      );
    }
    wing(s, plane, side, p, paint, spoilers, parked);
    s.face(
      0xc6d1d3,
      [-half + 11, 1.46, side * 1.7],
      [-half + 3.4, 2.75, side * 10.6],
      [-half + 1.5, 2.72, side * 10.6],
      [-half + 4.1, 1.1, side * 0.9],
    );
    const top = p.height - p.axle - p.radius;
    const at = (x, y, d = 0.0) => [-half + x, y, side * (0.26 - 0.014 * y + d)];
    s.face(paint, at(15, 1.92), at(4.55, top), at(0.52, top), at(3.7, 1.4));
    s.face(
      trim,
      at(11.3, 2.55, 0.035),
      at(3.4, top - 0.7, 0.035),
      at(1.47, top - 0.7, 0.035),
      at(7.5, 2.5, 0.035),
    );
    s.face(china, at(9.6, 3.1, 0.06), at(3.2, top - 3, 0.06), at(4.1, 5.1, 0.06));
  }
  landingGear(gear, wheels, p);
  plane.userData.rotors = [];
  plane.add(bake(gear));
  bake(plane);
  plane.userData.spoil = (u) => {
    for (const spoiler of spoilers) spoiler.quaternion.setFromAxisAngle(spoiler.userData.hinge, u * 0.67);
  };
  plane.userData.dim = { main: p.main, axle: p.axle, radius: p.radius, nose: p.nose };
  plane.userData.size = { length: p.length, span: p.span, height: p.height };
  return plane;
}
