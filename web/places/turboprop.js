// ATR 72-600 and DHC-6-400 studies, metres. +X points to the nose; y=0 is the fuselage centre.
// Dimensions and the visual references used for the proportions are documented in docs/places-turboprop.md.
import * as T from 'three';
import { shapes, bake } from './shapes.js';

const ivory = 0xf5f3ea,
  alloy = 0xa4afb2,
  tyre = 0x202830,
  glass = 0x18354a,
  dark = 0x40515a;
const paints = [
  [0x0b5b74, 0x49b3a4],
  [0x234a7c, 0xe2ac45],
  [0x9e3d35, 0xe1c273],
  [0x275d52, 0xaaca57],
];
const types = {
  AT76: {
    length: 27.17,
    span: 27.05,
    height: 7.65,
    radius: 1.29,
    wingX: -0.15,
    wingY: 1.26,
    main: 2.2,
    axle: 2.14,
    wheel: 0.4,
    nose: 10.75,
    blades: 6,
    fixed: false,
  },
  DHC6: {
    length: 15.77,
    span: 19.8,
    height: 5.94,
    radius: 1.04,
    wingX: -0.45,
    wingY: 1.02,
    main: 1.85,
    axle: 1.76,
    wheel: 0.34,
    nose: 6.1,
    blades: 3,
    fixed: true,
  },
};

function fuselage(length, r, short) {
  const n = length / 2;
  const rows = [
    [-n, 0.025, 0.82],
    [-n + 0.8, 0.32, 0.69],
    [-n + 1.9, 0.59, 0.48],
    [-n + (short ? 3 : 4.1), 0.91, 0.1],
    [-n + (short ? 3.5 : 5.2), 1, 0],
    [n - 3.2, 1, 0],
    [n - 2.1, 0.97, -0.04],
    [n - 1.4, 0.84, -0.17],
    [n - 0.95, 0.67, -0.29],
    [n - 0.5, 0.49, -0.37],
    [n - 0.18, 0.31, -0.38],
    [n, 0.02, -0.38],
  ];
  const v = [],
    idx = [];
  rows.forEach(([x, k, y], j) => {
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      v.push(x, y + r * k * Math.sin(a), r * k * Math.cos(a));
      if (!j) continue;
      const q = j * 32 + i,
        w = j * 32 + ((i + 1) % 32);
      idx.push(q - 32, q, w, w, w - 32, q - 32);
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function wheel(s, x, y, z, r, width) {
  const t = s.cyl(tyre, x, y, z, r, width, 14);
  t.rotation.x = Math.PI / 2;
  const hub = s.cyl(alloy, x, y, z, r * 0.45, width + 0.018, 12);
  hub.rotation.x = Math.PI / 2;
}
function wing(s, p, side, paint) {
  const z = side * (p.span / 2 - 0.48);
  const root = [
    [p.wingX + 2.15, p.wingY + 0.08],
    [p.wingX - 2.6, p.wingY + 0.03],
  ];
  const tip = [
    [p.wingX + 0.38, p.wingY + 0.72],
    [p.wingX - 1.74, p.wingY + 0.62],
  ];
  // Upper and lower skins, then a closed leading edge: a visibly high wing rather than a flat card.
  s.face(
    ivory,
    [root[0][0], root[0][1], 0],
    [tip[0][0], tip[0][1], z],
    [tip[1][0], tip[1][1], z],
    [root[1][0], root[1][1], 0],
  );
  s.face(
    alloy,
    [root[0][0], root[0][1] - 0.19, 0],
    [root[1][0], root[1][1] - 0.19, 0],
    [tip[1][0], tip[1][1] - 0.14, z],
    [tip[0][0], tip[0][1] - 0.14, z],
  );
  s.face(
    alloy,
    [root[0][0], root[0][1], 0],
    [root[0][0], root[0][1] - 0.19, 0],
    [tip[0][0], tip[0][1] - 0.14, z],
    [tip[0][0], tip[0][1], z],
  );
  s.face(
    paint,
    [tip[0][0], tip[0][1], z],
    [tip[0][0] - 0.25, tip[0][1] + 0.12, z + side * 0.48],
    [tip[1][0] - 0.28, tip[1][1] + 0.1, z + side * 0.48],
    [tip[1][0], tip[1][1], z],
  );
  // Aileron and flap separation lines remain legible at the diorama camera scale.
  s.rod(
    dark,
    [p.wingX - 1.56, p.wingY + 0.03, side * 1.5],
    [p.wingX - 1.42, p.wingY + 0.57, side * (p.span / 2 - 0.8)],
    0.025,
  );
}
function rotor(plane, p, x, y, z, night, paint) {
  const group = new T.Group();
  group.position.set(x, y, z);
  const s = shapes(group, night);
  // The group axis is X, matching the animation contract; blade geometry lies in Y/Z.
  s.cyl(dark, 0, 0, 0, p.fixed ? 0.31 : 0.35, 0.34, 18).rotation.z = Math.PI / 2;
  s.cyl(alloy, 0.19, 0, 0, 0.18, 0.12, 14).rotation.z = Math.PI / 2;
  for (let i = 0; i < p.blades; i++) {
    const a = (i * Math.PI * 2) / p.blades;
    const blade = new T.Group();
    blade.rotation.x = a;
    const b = shapes(blade, night);
    b.box(paint, 0.27, p.fixed ? 0.93 : 1.05, 0, 0.075, p.fixed ? 1.36 : 1.62, 0.16);
    b.box(alloy, 0.27, p.fixed ? 1.5 : 1.75, 0, 0.082, 0.18, 0.17);
    group.add(bake(blade));
  }
  plane.add(bake(group));
  return group;
}

/** Build a measured regional turboprop. type is AT76 or DHC6. */
export function turboprop(type, night = false, scheme = 0) {
  const p = types[type] || types.AT76;
  const [paint, trim] = paints[scheme % paints.length];
  const plane = new T.Group(),
    s = shapes(plane, night);
  const gear = new T.Group(),
    wheels = shapes(gear, night);
  const half = p.length / 2;
  const rotors = [];
  gear.name = 'gear';
  s.mesh(fuselage(p.length, p.radius, p.fixed), ivory);

  for (const side of [-1, 1]) {
    const at = (x, y, z) => [x, y, side * z];
    // Faceted cockpit glazing and a long row of separate cabin windows.
    const cockpit = [
      [2.82, 0.93, 0.075],
      [2.26, 0.94, 0.055],
      [1.74, 0.89, 0.02],
      [1.25, 0.74, -0.04],
      [0.88, 0.54, -0.1],
    ];
    for (let i = 1; i < cockpit.length; i++) {
      const point = ([d, q, y], upper) =>
        at(half - d - upper * 0.24, y + 0.45 * upper, p.radius * (q + 0.065 - 0.02 * upper));
      const a = cockpit[i - 1],
        b = cockpit[i];
      s.face(glass, point(a, 0), point(b, 0), point(b, 1), point(a, 1));
      s.rod(ivory, point(b, 0), point(b, 1), 0.029);
    }
    const windowCount = p.fixed ? 9 : 23;
    const x0 = p.fixed ? -3.11 : -8.03,
      x1 = p.fixed ? 3.94 : 9.74;
    for (let i = 0; i < windowCount; i++) {
      const x = x0 + ((x1 - x0) * i) / (windowCount - 1);
      const m = s.mesh(
        new T.SphereGeometry(1, 8, 6),
        night && i % 4 ? 0xffdb92 : glass,
        x,
        0.34,
        side * (p.radius * 0.982),
      );
      m.scale.set(p.fixed ? 0.25 : 0.16, p.fixed ? 0.25 : 0.21, 0.035);
    }
    // Service/passenger door outlines and the characteristic low fuselage stripe.
    const doorX = side < 0 ? (p.fixed ? -3.7 : -8.9) : p.fixed ? 4.62 : 7.3;
    s.box(alloy, doorX, -0.05, side * (p.radius + 0.018), p.fixed ? 0.74 : 0.82, 1.58, 0.035);
    s.box(ivory, doorX, -0.05, side * (p.radius + 0.039), p.fixed ? 0.64 : 0.72, 1.46, 0.036);
    const band = p.fixed ? 8 : 16.3;
    s.box(paint, 0.54, -0.53, side * p.radius * 0.934, band, 0.19, 0.03);
    s.box(trim, 0.54, -0.68, side * p.radius * 0.87, band, 0.07, 0.035);
    wing(s, p, side, paint);
    const ez = side * (p.fixed ? 4.7 : 5.05);
    const hubX = p.fixed ? 1.97 : 2.91,
      hubY = p.wingY - 0.34;
    const body = s.mesh(
      new T.LatheGeometry(
        [
          [-2.4, 0.08],
          [-1.72, 0.38],
          [0.45, 0.59],
          [hubX - 0.45, 0.57],
          [hubX, 0.38],
        ].map(([x, r]) => new T.Vector2(r * (p.fixed ? 0.8 : 1), x)),
        20,
      ),
      paint,
      0,
      hubY,
      ez,
    );
    body.rotation.z = -Math.PI / 2;
    s.cyl(alloy, hubX - 0.1, hubY, ez, p.fixed ? 0.35 : 0.438, 0.16, 18).rotation.z = Math.PI / 2;
    s.cyl(dark, hubX - 0.24, hubY - 0.32, ez, 0.21, 0.39, 16).rotation.z = Math.PI / 2;
    s.rod(alloy, [-1, hubY, ez], [-1.8, hubY - 0.15, ez + side * 0.49], 0.155);
    rotors.push(rotor(plane, p, hubX, hubY, ez, night, paint));
    if (p.fixed) s.rod(alloy, [-0.64, -0.76, side * 0.6], [-0.68, p.wingY + 0.23, side * 5.98], 0.079);
    else
      s.mesh(new T.SphereGeometry(1, 16, 8), ivory, -p.main, -1.03, side * 0.93).scale.set(2.22, 0.59, 0.71);
    // Struts on Twin Otter only: fixed, rugged tricycle gear is intentionally exposed.
    const mainZ = side * (p.fixed ? 1.42 : 1.55);
    wheels.rod(alloy, at(-p.main + 0.48, -0.78, 0.63), at(-p.main, -p.axle, Math.abs(mainZ)), 0.11);
    wheels.rod(dark, at(-p.main - 0.45, -0.62, 0.75), at(-p.main, -p.axle, Math.abs(mainZ)), 0.065);
    wheel(wheels, -p.main, -p.axle, mainZ, p.wheel, p.fixed ? 0.31 : 0.36);
    if (!p.fixed) wheel(wheels, -p.main, -p.axle, mainZ - side * 0.4, p.wheel, 0.33);
    if (p.fixed) {
      wheels.rod(alloy, at(p.nose - 0.38, -0.72, 0.21), at(p.nose, -p.axle - p.wheel * 0.24, 0.21), 0.085);
      wheel(wheels, p.nose, -p.axle - p.wheel * 0.24, side * 0.21, p.wheel * 0.76, 0.2);
    }
  }
  if (!p.fixed) {
    // ATR's retractable main gear and twin nose wheels; doors cover the top of each leg.
    for (const side of [-1, 1]) {
      wheels.rod(
        alloy,
        [p.nose - 0.42, -0.72, side * 0.18],
        [p.nose, -p.axle - p.wheel * 0.28, side * 0.18],
        0.085,
      );
      wheel(wheels, p.nose, -p.axle - p.wheel * 0.28, side * 0.18, p.wheel * 0.72, 0.19);
    }
    s.box(alloy, -p.main, -1.13, 0, 1.5, 0.62, 2.05);
  }
  // Tailplane and tail: ATR is T-tail; DHC6 keeps its familiar cruciform high tail.
  const top = p.height - p.axle - p.wheel - 0.04;
  for (const side of [-1, 1]) {
    const fin = (x, y, k = 0) => [-half + x, y, side * (0.15 - 0.019 * y + k)];
    s.face(paint, fin(p.fixed ? 4.1 : 5.75, 0.66), fin(1.83, top), fin(0.16, top), fin(1.12, 0.64));
    s.face(
      trim,
      fin(3.58, 1, 0.03),
      fin(1.62, top - 0.46, 0.03),
      fin(0.64, top - 0.34, 0.03),
      fin(1.69, 1.3, 0.03),
    );
    s.face(ivory, fin(2.75, 1.32, 0.055), fin(1.18, top - 0.81, 0.055), fin(1.58, 1.44, 0.055));
    const y = p.fixed ? 1.21 : top - 0.12,
      z = side * (p.fixed ? 3.27 : 3.72);
    s.face(
      ivory,
      [-half + 2.88, y, 0],
      [-half + 1.91, y + 0.09, z],
      [-half + 0.42, y + 0.11, z],
      [-half + 0.33, y, 0],
    );
    s.rod(alloy, [-half + 2.88, y, 0], [-half + 1.91, y + 0.09, z], 0.065);
  }
  plane.add(bake(gear));
  bake(plane);
  plane.userData.dim = { main: p.main, axle: p.axle, radius: p.wheel, nose: p.nose };
  plane.userData.rotors = rotors;
  plane.userData.spoil = () => {};
  plane.userData.size = { length: p.length, span: p.span, height: p.height };
  return plane;
}
