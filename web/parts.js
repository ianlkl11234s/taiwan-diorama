import * as THREE from 'three';

// Small, self-contained roof/facade details.  They deliberately have no UVs:
// the city renderer supplies one vertex-colour material for all part instances.
const COLORS = {
  steel: [0.50, 0.57, 0.59], darkSteel: [0.20, 0.24, 0.25],
  concrete: [0.47, 0.43, 0.37], roof: [0.42, 0.25, 0.17], roofLight: [0.56, 0.34, 0.22],
  rail: [0.18, 0.22, 0.22], window: [0.13, 0.22, 0.25], frame: [0.72, 0.68, 0.60],
  pot: [0.42, 0.20, 0.11], leaf: [0.18, 0.34, 0.17], ac: [0.72, 0.70, 0.64],
};

class PartBuilder {
  constructor() { this.p = []; this.n = []; this.c = []; }
  tri(a, b, c, color) {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    let nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const v of [a, b, c]) { this.p.push(...v); this.n.push(nx, ny, nz); this.c.push(...color); }
  }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  box(x0, y0, z0, x1, y1, z1, color) {
    const a = [x0, y0, z0], b = [x1, y0, z0], c = [x1, y1, z0], d = [x0, y1, z0];
    const e = [x0, y0, z1], f = [x1, y0, z1], g = [x1, y1, z1], h = [x0, y1, z1];
    this.quad(a, d, c, b, color); this.quad(f, g, h, e, color); this.quad(e, h, d, a, color);
    this.quad(b, c, g, f, color); this.quad(d, h, g, c, color); this.quad(e, a, b, f, color);
  }
  frustum(y0, y1, r0, r1, sides, color, cx = 0, cz = 0) {
    for (let i = 0; i < sides; i++) {
      const t0 = i * Math.PI * 2 / sides, t1 = (i + 1) * Math.PI * 2 / sides;
      const a = [cx + Math.cos(t0) * r0, y0, cz + Math.sin(t0) * r0], b = [cx + Math.cos(t1) * r0, y0, cz + Math.sin(t1) * r0];
      const c = [cx + Math.cos(t1) * r1, y1, cz + Math.sin(t1) * r1], d = [cx + Math.cos(t0) * r1, y1, cz + Math.sin(t0) * r1];
      if (!r0) this.tri(a, d, c, color);
      else if (!r1) this.tri(a, d, b, color);
      else this.quad(a, d, c, b, color);
      if (r0) this.tri([cx, y0, cz], a, b, color);
      if (r1) this.tri([cx, y1, cz], d, c, color);
    }
  }
  pipe(a, b, r, sides, color) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1;
    const w = [dx / l, dy / l, dz / l];
    const ref = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const ux = ref[1] * w[2] - ref[2] * w[1], uy = ref[2] * w[0] - ref[0] * w[2], uz = ref[0] * w[1] - ref[1] * w[0];
    const ul = Math.hypot(ux, uy, uz), u = [ux / ul, uy / ul, uz / ul];
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const ring = (p, t) => [p[0] + r * (u[0] * Math.cos(t) + v[0] * Math.sin(t)), p[1] + r * (u[1] * Math.cos(t) + v[1] * Math.sin(t)), p[2] + r * (u[2] * Math.cos(t) + v[2] * Math.sin(t))];
    for (let i = 0; i < sides; i++) { const t0 = i * Math.PI * 2 / sides, t1 = (i + 1) * Math.PI * 2 / sides; this.quad(ring(a, t0), ring(a, t1), ring(b, t1), ring(b, t0), color); this.tri(a, ring(a, t1), ring(a, t0), color); this.tri(b, ring(b, t0), ring(b, t1), color); }
  }
  finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

function tank() {
  const b = new PartBuilder(), S = COLORS.steel, D = COLORS.darkSteel;
  // 1.5 m drum, 2.2 m high including the steel platform; centred over 1.9 m square footprint.
  b.box(-.95, 0, -.95, .95, .07, .95, D); // bearing plate within the 1.9 m footprint
  b.box(-.86, .4, -.86, .86, .50, .86, D);
  b.frustum(0.48, 0.68, 0.45, 0.69, 10, S); b.frustum(0.68, 1.75, 0.69, 0.69, 10, S); b.frustum(1.75, 1.95, 0.69, 0.46, 10, S);
  b.frustum(1.95, 2.08, 0.46, 0.16, 10, S); b.frustum(2.08, 2.14, 0.16, 0, 10, S);
  b.frustum(1.19, 1.25, 0.715, 0.715, 10, D); // welded circumferential seam
  for (const x of [-0.78, 0.78]) for (const z of [-0.78, 0.78]) { b.box(x - .055, 0, z - .055, x + .055, .55, z + .055, D); b.box(x - .13, 0, z - .13, x + .13, .055, z + .13, D); }
  b.pipe([-0.8, .39, -0.8], [.8, .39, -0.8], .055, 6, D); b.pipe([-0.8, .39, .8], [.8, .39, .8], .055, 6, D);
  b.pipe([.31, .56, .30], [.31, .16, .30], .065, 6, S); b.pipe([.31, .16, .30], [.72, .16, .30], .065, 6, S);
  return b.finish();
}

function shed() {
  const b = new PartBuilder(), C = COLORS.concrete, R = COLORS.roof, RL = COLORS.roofLight;
  const backZ = -2, frontZ = 2, low = 2.13, high = 2.69;
  b.box(-3, 0, backZ, 3, high - .02, backZ + .12, C); b.box(-3, 0, frontZ - .12, 3, low, frontZ, C);
  for (const x of [-3, 3]) {
    const side = [[x, 0, backZ], [x, high, backZ], [x, low, frontZ], [x, 0, frontZ]];
    b.quad(...(x < 0 ? side.reverse() : side), C);
  }
  b.box(.75, .02, 2, 1.91, 2.02, 2.025, COLORS.darkSteel);
  b.box(.81, .05, 2.025, 1.86, 1.98, 2.045, COLORS.frame);
  b.box(.9, .98, 2.045, 1.77, 1.88, 2.06, COLORS.window);
  b.box(.95, .84, 2.04, 1.15, .9, 2.10, COLORS.darkSteel);
  b.box(-1.08, .26, 2.015, -1.03, 1.54, 2.04, COLORS.frame);
  // Raised longitudinal ribs catch light like corrugated galvanized sheets.
  b.quad([-3.08, low, frontZ + .08], [3.08, low, frontZ + .08], [3.08, high, backZ - .08], [-3.08, high, backZ - .08], R);
  for (let i = 0; i < 13; i++) { const x = -2.86 + i * .476; b.pipe([x, low + .02, frontZ + .08], [x, high + .02, backZ - .08], .027, 6, i % 2 ? RL : R); }
  b.pipe([-3.08, high + .04, backZ - .08], [3.08, high + .04, backZ - .08], .07, 6, R);
  b.box(-1.6, .25, frontZ - .135, -.25, 1.55, frontZ + .015, COLORS.window); b.box(-1.7, 1.53, frontZ - .16, -.15, 1.67, frontZ + .04, C);
  b.box(-.35, .2, frontZ - .16, -.15, 1.7, frontZ + .04, C); b.box(-1.7, .2, frontZ - .16, -1.5, 1.7, frontZ + .04, C);
  return b.finish();
}

function balcony(variant) {
  const b = new PartBuilder(), C = COLORS.concrete, F = COLORS.frame, R = COLORS.rail;
  // Back wall's bottom centre is the local origin; positive Z faces the street.
  b.box(-2.25, 0, 0, 2.25, 2.9, .16, C); b.box(-2.35, 0, 0, 2.35, .16, 1.35, C); b.box(-2.35, 2.76, 0, 2.35, 2.9, 1.35, C);
  b.box(-1.82, .62, .155, .50, 2.42, .17, COLORS.window);
  b.box(-1.9, .54, .14, .58, .64, .22, F); b.box(-1.9, 2.40, .14, .58, 2.50, .22, F); b.box(-1.9, .54, .14, -1.8, 2.50, .22, F); b.box(.48, .54, .14, .58, 2.50, .22, F); b.box(-.72, .54, .14, -.62, 2.50, .22, F);
  b.box(-2.2, .18, 1.23, 2.2, .29, 1.35, R); b.box(-2.2, 1.10, 1.23, 2.2, 1.22, 1.35, R);
  for (let x = -2.08; x <= 2.08; x += .52) b.box(x - .035, .25, 1.25, x + .035, 1.16, 1.33, R);
  if (variant === 2) {
    // 素模以側板、扶手及門窗凹槽表達深度，保留中間的空隙。
    for (const x of [-2.24, 2.16]) b.box(x, .16, .12, x + .08, 1.22, 1.32, R);
    b.box(.84, .16, .16, 1.94, 2.43, .19, COLORS.window);
    return b.finish();
  }
  // Two heavy, planted ceramic troughs and an outdoor AC unit give the facade its lived-in scale.
  for (const x of (variant ? [-1.45] : [-1.45, -.48])) { b.box(x - .42, .16, .95, x + .42, .72, 1.22, COLORS.pot); b.frustum(.72, 1.10, .28, .10, 6, COLORS.leaf, x - .13, 1.05); b.frustum(.72, 1.02, .24, .08, 6, COLORS.leaf, x + .14, 1.06); }
  if (variant) {
    b.box(-2.18, 2.64, .54, 2.18, 2.69, .60, R);
    b.box(-.45, 1.36, .54, .24, 2.68, .57, [0.15, 0.36, 0.43]);
    b.box(.36, 1.63, .55, .91, 2.68, .58, [0.87, 0.72, 0.49]);
  }
  b.pipe([1.05, .69, .97], [1.05, .69, 1.01], .25, 10, F);
  for (let k = -2; k <= 2; k++) b.box(.83, .68 + k * .075, 1.01, 1.27, .71 + k * .075, 1.02, R);
  b.box(.55, .34, .58, 1.55, 1.05, .93, COLORS.ac); b.box(.61, .40, .935, 1.49, .96, .97, COLORS.darkSteel); b.pipe([.78, .34, .63], [.78, .18, .63], .035, 5, R); b.pipe([1.34, .34, .63], [1.34, .18, .63], .035, 5, R);
  return b.finish();
}

// 六公尺一跨的白模騎樓。深處玻璃面、窗台、柱列與簷板分開製作。
function arcade() {
  const b = new PartBuilder();
  const plaster = [.9, .9, .9], recess = [.30, .30, .30], jamb = [.60, .60, .60];
  b.box(-3, -.16, 0, 3, .05, 2.45, jamb);
  b.box(-3, .05, 0, 3, 3.46, .15, recess);
  b.box(-3, 3.02, .15, 3, 3.52, 2.33, plaster);
  b.box(-3, 3.52, .15, 3, 3.60, 2.42, plaster);
  for (const x of [-2.86, 2.60]) b.box(x, .05, 1.80, x + .26, 3.02, 2.17, plaster);
  for (let j = 0; j < 6; j++) {
    const x = -2.95 + j * 1.16;
    b.box(x, .05, .15, x + .09, 2.98, .32, jamb);
  }
  b.box(-3, .05, .15, .50, .52, .35, jamb);
  b.box(-3, 2.35, .15, 3, 2.46, .32, jamb);
  return b.finish();
}

/** Returns a non-indexed, vertex-coloured detail geometry in metres (Y-up). */
export function makePart(kind, variant = 0) {
  if (kind === 'arcade') return arcade();
  if (kind === 'tank') return tank();
  if (kind === 'shed') return shed();
  if (kind === 'balcony') return balcony(variant);
  throw new RangeError(`Unknown Taiwan diorama part: ${kind}`);
}
