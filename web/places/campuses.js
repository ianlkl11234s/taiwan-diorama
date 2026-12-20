import * as T from 'three';
import { shapes, bake } from './shapes.js';
import { palette } from './materials.js';
import data from './halls.json' with { type: 'json' };
import clip from 'polygon-clipping';

// The camera can favour the shore or the lake without relocating the actual halls.
const focus = {
  nccu: [-170, -109, 373],
  ntpu: [60, 90, 370],
  ncnu: [0, -70, 680],
  ntou: [0, 0, 338],
  ntut: [0, 0, 330],
  tku: [0, 0, 320],
  nsysu: [88, -306, 580],
  nthu: [-42, 0, 560],
  ntu: [0, -28, 360],
  ncu: [0, 0, 420],
  npu: [-98, -24, 444],
  nqu: [-32, -30, 520],
  thu: [-56, 40, 456],
};
const brick = new Set(['ntpu', 'nchu', 'ncnu', 'fju', 'cycu', 'ntu', 'ncku', 'nycu', 'nthu']);
function hall(s, h, id, night, foundation = 0) {
  const { box, mesh, rod } = s;
  const { ring, holes, levels, name } = h;
  const path = (p) => p.map(([x, z]) => new T.Vector2(x, -z));
  const footprint = new T.Shape(path(ring));
  footprint.holes = holes.map((r) => new T.Path(path(r)));
  const height = levels * 3.72 + 0.8;
  const wall =
    {
      ntou: 0xdedfd9,
      tmu: 0xe5e6e1,
      ntut: 0xbcbab4,
      niu: 0xbebfba,
      nccu: 0xdacbbc,
      yuntech: 0xc3b09a,
      cycu: 0xc29a72,
      tku: 0xc0c6c5,
      pu: 0xd0af98,
      ntua: name === '圖書館' ? 0xccc9c5 : 0xd7cbb7,
      cyut: 0xd1a69a,
      nkuht: 0xdad1be,
    }[id] ?? (brick.has(id) ? 0xbc8268 : id === 'nqu' ? 0xcead86 : id === 'npu' ? 0xe2ddcf : 0xd7cbb7);
  function slab(y, d, c) {
    const m = mesh(new T.ExtrudeGeometry(footprint, { bevelEnabled: false, depth: d }), c, 0, y, 0);
    m.rotation.x = -Math.PI / 2;
  }
  slab(-foundation, height + foundation, wall);
  slab(
    height,
    0.54,
    id === 'ndhu'
      ? palette.roof
      : id === 'thu'
        ? 0x656766
        : id === 'nqu' || name === '宮燈教室'
          ? 0xad7056
          : 0xb3b5ad,
  );
  for (const r of [ring, ...holes])
    for (let i = 1; i < r.length; i++) {
      const [x, z] = r[i - 1],
        [a, b] = r[i],
        l = Math.hypot(a - x, b - z);
      if (l < 3) continue;
      const along = (u, y, w, d, c, th = 0.22) => {
        box(c, x + (a - x) * u, y, z + (b - z) * u, w, d, th).rotation.y = -Math.atan2(b - z, a - x);
      };
      along(0.5, height + 0.45, l, 0.51, palette.ceramic, 0.55);
      const bays = Math.max(1, Math.floor(l / (id === 'ntust' ? 3.2 : 4.3)));
      for (let floor = 0; floor < levels; floor++) {
        const y = 2.27 + 3.72 * floor;
        if (l > 9)
          along(0.5, y - 1.24, l, 0.21, palette.ceramic, ['fcu', 'ntut', 'niu'].includes(id) ? 1.35 : 0.36);
        for (let j = 0; j < bays; j++) {
          const lit = night && Math.sin(floor * 37 + j * 52 + x * 7 + z) > 0.56;
          along(
            (j + 0.5) / bays,
            y,
            (l / bays) * (brick.has(id) ? 0.52 : 0.72),
            1.95,
            lit ? palette.light : palette.glass,
          );
        }
      }
      if (['ntpu', 'ntut', 'tmu', 'ntou'].includes(id) && l > 20)
        for (let j = 1; j < bays; j++) along(j / bays, height / 2, 0.24, height, palette.ceramic, 1.1);
      if (l > 16)
        for (let i = 0; i <= bays; i += 2) along(i / bays, height / 2, 0.42, height, palette.ceramic, 0.55);
    }
  if (name === '文學院') {
    for (const x of [-5, -3, 3, 5]) s.cyl(palette.ceramic, x, height / 2, -50.5, 0.54, height, 10);
    s.face(wall, [-7, height, -50.4], [7, height, -50.4], [0, height + 4, -50.4]);
    for (const x of [-7, 7]) rod(palette.ceramic, [x, height, -50.4], [0, height + 4, -50.4], 0.34);
  }
  if (name === '東華大學圖書館') {
    const x = -24,
      z = 13;
    box(wall, x, height + 4, z, 9, 12, 9);
    box(palette.glass, x, height + 11, z, 8.5, 3, 8.5);
    box(palette.ceramic, x, height + 13, z, 10, 1, 10);
    s.cyl(palette.roof, x, height + 15, z, 0.2, 4, 4, 7.5).rotation.y = Math.PI / 4;
  }
}
function detail(s, id) {
  const { box, cyl, rod, mesh } = s;
  if (id === 'ntu') {
    // Fu Bell, in front of the College of Liberal Arts.
    for (const x of [-1.4, 1.4]) box(0xc3b9a8, x, 2.9, 0, 0.46, 5.8, 0.64);
    box(0xb7b09e, 0, 5.85, 0, 3.8, 0.55, 0.85);
    cyl(0x6f5a40, 0, 4.6, 0, 0.49, 1.65, 14, 0.94);
    for (let side of [-1, 1])
      for (let i = -9; i <= 9; i++) {
        const x = i * 15,
          z = side * 9 - i * 0.24;
        // Only the E-W stretch clear of the bell.
        if (Math.abs(x) < 15) continue;
        cyl(0x967458, x, 5, z, 0.24, 10, 7, 0.37);
        for (let k = 0; k < 7; k++) {
          const a = (k * Math.PI * 2) / 7 + i;
          const leaf = mesh(
            new T.OctahedronGeometry(1),
            0x607e50,
            x + 1.3 * Math.cos(a),
            10,
            z + 1.3 * Math.sin(a),
          );
          leaf.scale.set(2.1, 0.55, 0.67);
          leaf.rotation.y = -a;
        }
      }
  }
  if (id === 'ncku') {
    for (let i = 0; i < 23; i++) {
      const a = i * 2.4,
        r = Math.sqrt(i) * 3.7,
        x = r * Math.cos(a),
        z = r * Math.sin(a);
      const y = 12 - r * 0.21;
      rod(0x7e6954, [x * 0.48, 0, z * 0.48], [x, y, z], 0.44);
      const leaf = mesh(new T.DodecahedronGeometry(6), [0x607951, 0x78925d, 0x517453][i % 3], x, y, z);
      leaf.scale.y = 0.68;
    }
  }
}
function campus(id, site) {
  const { halls } = site;
  const points = halls.flatMap((h) => h.ring);
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    z0 = Math.min(...zs),
    z1 = Math.max(...zs);
  const blocks = halls.map((h) => [h.ring, ...h.holes]);
  return {
    ...site,
    focus: focus[id] || [(x0 + x1) / 2, (z0 + z1) / 2, Math.max(320, 1.28 * (x1 - x0), 1.4 * (z1 - z0))],
    omit(p) {
      const xs = p.map((q) => q[0]),
        zs = p.map((q) => q[1]);
      if (Math.min(...xs) > x1 || Math.max(...xs) < x0 || Math.min(...zs) > z1 || Math.max(...zs) < z0)
        return false;
      return blocks.some((poly) => clip.intersection([p], poly).length > 0);
    },
    create({ night = false, ground } = {}) {
      const group = new T.Group(),
        s = shapes(group, night);
      // Keep each roof horizontal on hillside campuses. Extend its foot
      // below the low side instead of levelling the entire neighbourhood.
      for (const h of halls) {
        const start = group.children.length;
        const samples = ground ? h.ring.map(([x,z]) => ground(x,z)).sort((a,b)=>a-b) : [0];
        const floor = samples[Math.floor(samples.length / 2)];
        hall(s, h, id, night, ground ? floor - samples[0] + 0.6 : 0);
        for (let i=start; i<group.children.length; i++) group.children[i].position.y += floor;
      }
      detail(s, id);
      return { group: bake(group), seek() {} };
    },
  };
}
export const campuses = Object.fromEntries(Object.entries(data).map(([id, v]) => [id, campus(id, v)]));
