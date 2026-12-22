// Shared drawing helpers for landmarks placed on measured outlines.
// x is east and z is south, in metres from the site centre.
import * as T from 'three';
import { overlap } from './outline.js';
import { bake, shapes } from './shapes.js';

const plaster = 0xe6dfd0;

// Rectangle centred at x, z and turned by a (three.js y rotation).
export const turn = (x, z, a) => (u, v) => [x + u * Math.cos(a) + v * Math.sin(a), z - u * Math.sin(a) + v * Math.cos(a)];
export const rect = (x, z, w, d, a = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => turn(x, z, a)((u * w) / 2, (v * d) / 2));

// The same drawing helpers inside a turned local frame.
export function frame(s, x, z, a) {
  const at = turn(x, z, a), p3 = ([u, y, v]) => { const [X, Z] = at(u, v); return [X, y, Z]; };
  const f = {
    box(c, u, y, v, w, h, d) { const [X, Z] = at(u, v), m = s.box(c, X, y, Z, w, h, d); m.rotation.y = a; return m; },
    cyl(c, u, y, v, ...rest) { const [X, Z] = at(u, v), m = s.cyl(c, X, y, Z, ...rest); m.rotation.y = a; return m; },
    rod: (c, p, q, r) => s.rod(c, p3(p), p3(q), r),
    face: (c, ...ps) => s.face(c, ...ps.map(p3)),
    // Pitched roof, ridge along u. `hip` pulls the ridge ends in; `sweep` lifts them.
    roof(c, u, y, v, w, d, rise, { hip = 0, sweep = 0, wall = c } = {}) {
      const n = sweep ? 6 : 1, up = (t) => sweep * Math.abs(2 * t - 1) ** 2.4;
      for (let i = 0; i < n; i++) {
        const [t, q] = [i / n, (i + 1) / n];
        const e = (k, side) => [u + (k - 0.5) * w, y + up(k) * 0.45, v + (side * d) / 2];
        const r = (k) => [u + (k - 0.5) * (w - 2 * hip), y + rise + up(k), v];
        for (const side of [-1, 1]) f.face(c, e(t, side), e(q, side), r(q), r(t));
        if (sweep) f.rod(plaster, r(t), r(q), 0.17);
      }
      for (const k of [0, 1]) f.face(hip ? c : wall, [u + (k - 0.5) * w, y + up(k) * 0.45, v - d / 2], [u + (k - 0.5) * w, y + up(k) * 0.45, v + d / 2], [u + (k - 0.5) * (w - 2 * hip), y + rise + up(k), v]);
    },
  };
  return f;
}

export const slab = (s, c, ring, y, h) => {
  const g = new T.ExtrudeGeometry(new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z))), { depth: h, bevelEnabled: false });
  return s.mesh(g.rotateX(-Math.PI / 2), c, 0, y, 0);
};
export const edge = (s, c, ring, y, h, t) => ring.forEach(([x, z], i) => {
  const [X, Z] = ring[(i + 1) % ring.length], l = Math.hypot(X - x, Z - z);
  s.box(c, (x + X) / 2, y + h / 2, (z + Z) / 2, l + t, h, t).rotation.y = Math.atan2(z - Z, X - x);
});

export function place({ index, center, offset = [0, 0], span, outlines, reach = 2, level = true, share = 0.35, build }) {
  return {
    index, center, offset, span, radius: 0, outlines, reach, level,
    omit: (ring) => overlap(ring, outlines) > share,
    create({ night = false, ground } = {}) {
      const group = new T.Group();
      build(shapes(group, night), night, ground || (() => 0));
      return { group: bake(group), seek() {} };
    },
  };
}
