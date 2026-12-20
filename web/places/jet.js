// 737-800 study, metres. +X points forward. The painted schemes are fictional.
// Reference dimensions https://www.boeing.com/commercial/737ng
import * as T from 'three';
import { shapes, bake } from './shapes.js';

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
// Radius in width and height, with a rising tail cone and a dropped radome.
const body = [
  [-19.75, 0.09, 0.11, 1.02],
  [-18, 0.53, 0.51, 0.91],
  [-16, 0.94, 0.92, 0.68],
  [-13, 1.54, 1.49, 0.33],
  [-11, 1.83, 1.88, 0.08],
  [-9.6, 1.88, 1.99, 0],
  [13.6, 1.88, 1.99, 0],
  [15.5, 1.8, 1.92, -0.02],
  [16.65, 1.62, 1.64, -0.12],
  [17.6, 1.33, 1.17, -0.36],
  [18.5, 0.99, 0.86, -0.48],
  [19.1, 0.7, 0.58, -0.52],
  [19.55, 0.39, 0.32, -0.55],
  [19.75, 0.015, 0.015, -0.56],
];
function section(rows, x) {
  const i = rows.findIndex((r) => r[0] >= x);
  if (i <= 0) return rows[i === 0 ? 0 : rows.length - 1];
  const a = rows[i - 1],
    b = rows[i];
  return a.map((v, k) => T.MathUtils.lerp(v, b[k], (x - a[0]) / (b[0] - a[0])));
}
function shell(rows, n, flatten = false) {
  const vertices = [],
    indices = [];
  for (const [x, r, h, y] of rows)
    for (let i = 0; i < n; i++) {
      const t = (i * Math.PI * 2) / n;
      vertices.push(x, y + h * Math.max(flatten ? -0.78 : -1, Math.cos(t)), r * Math.sin(t));
      if (x === rows.at(-1)[0]) continue;
      const a = vertices.length / 3 - 1,
        b = i === n - 1 ? a - n + 1 : a + 1;
      indices.push(a, b, a + n, b, b + n, a + n);
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
function skin(x, y, side, lift = 0.018) {
  const [, r, h, mid] = section(body, x);
  return [x, y, side * (r * Math.sqrt(Math.max(0, 1 - ((y - mid) / h) ** 2)) + lift)];
}
export function jet(night = false, scheme = 0, parked = false) {
  const plane = new T.Group(),
    s = shapes(plane, night),
    { mesh, box, cyl, face, rod } = s;
  const [paint, trim] = paints[scheme % paints.length];
  const gear = new T.Group(),
    wheels = shapes(gear, night);
  gear.name = 'gear';
  const spoilers = [];
  mesh(shell(body, parked ? 18 : 36), china);
  function panel(side, c, x1, x2, y1, y2, depth = 0.025) {
    face(
      c,
      skin(x1, y1, side, depth),
      skin(x2, y1, side, depth),
      skin(x2, y2, side, depth),
      skin(x1, y2, side, depth),
    );
  }
  for (const side of [-1, 1]) {
    const at = (x, y, z) => [x, y, z * side];
    // Glazing tapers into the forward windscreens, with separate mullions.
    for (const [a, b, c, d] of [
      [15.4, 16.28, 16.17, 15.62],
      [16.35, 17.14, 16.76, 16.26],
      [17.21, 17.96, 17.31, 16.84],
    ])
      face(
        glass,
        skin(a, 0.27, side, 0.06),
        skin(b, 0.24, side, 0.06),
        skin(c, 0.85, side, 0.07),
        skin(d, 0.91, side, 0.06),
      );
    face(
      glass,
      skin(17.97, 0.24, side, 0.07),
      [18.32, 0.29, side * 0.025],
      [17.53, 0.88, side * 0.025],
      skin(17.31, 0.85, side, 0.075),
    );
    for (let i = 0; i < 57; i++) {
      const x = -14 + i * 0.505;
      if (
        Math.abs(x + 13.5) < 0.64 ||
        Math.abs(x - 14.23) < 0.55 ||
        Math.abs(x + 0.74) < 0.23 ||
        Math.abs(x - 0.15) < 0.23
      )
        continue;
      const y = 0.36;
      if (parked) panel(side, glass, x - 0.145, x + 0.145, 0.16, 0.56);
      else {
        const g = new T.SphereGeometry(1, 8, 6),
          m = mesh(g, night && i % 5 !== 0 ? 0xffdb92 : glass, ...skin(x, y, side, 0.023));
        m.scale.set(0.151, 0.214, 0.037);
      }
    }
    for (const x of [-13.5, -0.74, 0.15, 14.23]) {
      const exit = Math.abs(x) < 2,
        w = exit ? 0.33 : 0.43;
      const lower = exit ? -0.37 : -1.04;
      for (let i = 0; i < 7; i++) {
        const a = lower + ((1 - lower) * i) / 7,
          b = lower + ((1 - lower) * (i + 1)) / 7;
        panel(side, 0x67727b, x - w, x + w, a, b, 0.048);
        panel(side, china, x - w + 0.045, x + w - 0.045, i ? a : a + 0.055, i === 6 ? b - 0.055 : b, 0.06);
      }
      panel(side, glass, x - 0.115, x + 0.115, 0.28, 0.57, 0.09);
      panel(side, paint, x - 0.15, x + 0.15, 0.02, 0.085, 0.067);
    }
    for (let i = -18; i < 14; i++) {
      const up = (x) => Math.max(0, -x - 9) ** 2 * 0.017;
      for (const [c, y, h] of [
        [paint, -0.71, 0.29],
        [trim, -0.84, 0.1],
      ]) {
        const a = y + up(i),
          b = y + up(i + 1);
        face(c, skin(i, a, side), skin(i + 1, b, side), skin(i + 1, b + h, side), skin(i, a + h, side));
      }
    }
    // Swept, tapered wing with dihedral. Rows: span, leading / trailing edge, surface height.
    const wing = [
      [1.3, 4.22, -4.9, -0.68],
      [5.15, 2.32, -5.03, -0.55],
      [9.2, 0.35, -5.66, -0.18],
      [15.9, -3.17, -5.47, 0.44],
      [17, -3.89, -5.42, 0.74],
      [17.43, -4.22, -5.41, 1.16],
      [17.9, -5.5, -6.13, 3.14],
    ];
    for (let i = 1; i < wing.length; i++) {
      const [z, a, b, h] = wing[i - 1],
        [Z, A, B, H] = wing[i];
      const c = i > 5 ? paint : 0xd1d8d9;
      const point = (f, drop = 0) => at(a + (b - a) * f, h - drop, z),
        end = (f, drop = 0) => at(A + (B - A) * f, H - drop, Z);
      face(c, point(0), end(0), end(1), point(1));
      face(alloy, point(0, 0.19), end(0, 0.13), end(1), point(1));
      face(alloy, point(0), end(0), end(0, 0.13), point(0, 0.19));
      if (i < 5) {
        face(0x94a0a2, point(0.79, -0.02), end(0.79, -0.02), end(0.97, -0.02), point(0.97, -0.02));
        rod(alloy, point(0.15), end(0.15), 0.035);
        if (!parked && i < 4) {
          const panel = new T.Group(),
            flap = shapes(panel, night);
          panel.position.set(...point(0.73, -0.035));
          const rel = (p) => p.map((v, j) => v - panel.position.getComponent(j));
          flap.face(
            0x84969e,
            [0, 0, 0],
            rel(end(0.73, -0.035)),
            rel(end(0.51, -0.035)),
            rel(point(0.51, -0.035)),
          );
          plane.add(panel);
          spoilers.push(panel);
        }
      } else if (i === 6)
        face(trim, point(0.08, -0.01), end(0.12, -0.01), end(0.32, -0.01), point(0.24, -0.01));
    }
    // Horizontal stabilizer, flap-track canoe fairings, position lights.
    face(0xc6d1d3, at(-13.1, 0.9, 0.65), at(-16.65, 1.49, 7.1), at(-18.18, 1.5, 7.1), at(-17.7, 0.87, 0.45));
    rod(alloy, at(-13.1, 0.9, 0.65), at(-16.65, 1.49, 7.1), 0.085);
    for (const [z, y] of [
      [4, -1],
      [7.1, -0.72],
      [11, -0.34],
    ])
      rod(alloy, at(-3.8, y, z), at(-6.25, y + 0.1, z), 0.18);
    mesh(new T.SphereGeometry(0.104, 6, 4), side > 0 ? 0x49c79b : 0xe44131, ...at(-3.9, 0.83, 17));
    // CFM56 intake with flattened lower lip. Fans and exhaust are separate surfaces.
    const z = side * 5.02;
    box(alloy, 2.42, -0.94, z, 3.15, 0.85, 0.46);
    const nacelle = [
      [-0.25, 0.52, 0.55, -1.69],
      [0.7, 0.75, 0.84, -1.69],
      [1.2, 1.01, 1.04, -1.71],
      [2.92, 1.11, 1.13, -1.7],
      [3.91, 1.09, 1.12, -1.72],
      [4.19, 1.02, 1.055, -1.73],
    ];
    mesh(shell(nacelle, 24, true), paint, 0, 0, z);
    mesh(
      shell(
        [
          [3.98, 1.09, 1.12, -1.72],
          [4.19, 1.04, 1.075, -1.73],
          [4.23, 0.92, 0.94, -1.72],
          [4.02, 0.88, 0.89, -1.72],
        ],
        24,
        true,
      ),
      alloy,
      0,
      0,
      z,
    );
    for (const [x, r, c] of [
      [4.03, 0.895, rubber],
      [4.09, 0.19, alloy],
      [0.12, 0.59, 0x47535c],
      [-0.24, 0.44, rubber],
    ]) {
      cyl(c, x, -1.71, z, r, 0.12, 24).rotation.z = -Math.PI / 2;
    }
    if (!parked)
      for (let i = 0; i < 18; i++) {
        const a = (i * Math.PI) / 9;
        rod(
          0x4e5a61,
          [4.105, -1.71 + 0.2 * Math.cos(a), z + 0.2 * Math.sin(a)],
          [4.105, -1.71 + 0.83 * Math.cos(a + 0.24), z + 0.83 * Math.sin(a + 0.24)],
          0.036,
        );
      }
    // Main axle is the pitch pivot used by the deterministic replay.
    wheels.rod(alloy, at(-1.75, -0.84, 1.86), at(-2, -2.9, 2.84), 0.112);
    wheels.rod(alloy, at(-1, -1, 3.36), at(-2, -2.65, 2.84), 0.07);
    for (const offset of [-0.21, 0.21]) {
      wheels.cyl(rubber, -2, -2.9, side * 2.84 + offset, 0.46, 0.34, 12).rotation.x = Math.PI / 2;
      wheels.cyl(alloy, -2, -2.9, side * 2.84 + offset, 0.22, 0.355, 12).rotation.x = Math.PI / 2;
    }
    wheels.cyl(rubber, 13.6, -3.02, side * 0.17, 0.34, 0.22, 12).rotation.x = Math.PI / 2;
    wheels.cyl(alloy, 13.6, -3.02, side * 0.17, 0.16, 0.24, 12).rotation.x = Math.PI / 2;
  }
  wheels.rod(alloy, [13.4, -1.72, 0], [13.6, -3.02, 0], 0.092);
  // Dorsal fillet, swept fin and two-colour tip.
  for (const sign of [-1, 1]) {
    const p = (x, y) => [x, y, sign * (0.25 - y * 0.021)];
    face(paint, p(-9.4, 1.5), p(-12.85, 2.57), p(-16.42, 9.12), p(-18.68, 9.12), p(-17.5, 0.8));
    const fin = (x, y) => [x, y, sign * (0.285 - y * 0.021)];
    face(trim, fin(-12.4, 2.35), fin(-15.8, 4.18), fin(-17.78, 7.57), fin(-17.07, 4.17), fin(-15.8, 3.05));
    face(china, fin(-13.52, 2.46), fin(-16.27, 3.2), fin(-17.81, 4.57), fin(-16.59, 2.74));
    face(
      trim,
      [-15.9, 8.1, sign * 0.107],
      [-16.42, 9.13, sign * 0.09],
      [-18.68, 9.13, sign * 0.09],
      [-18.5, 8.1, sign * 0.107],
    );
  }
  rod(paint, [-12.85, 2.57, 0], [-16.42, 9.12, 0], 0.12);
  plane.userData.rotors = [];
  plane.add(bake(gear));
  bake(plane);
  plane.userData.spoil = (u) => {
    for (const m of spoilers) m.rotation.z = u * 0.55;
  };
  return plane;
}
