import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 車頭朝 +x，輪底在 y=0，單位公尺。paint 用每台車自己的顏色，trim 帶頂點色，lamp 是車燈。
const RUBBER = 0x2a2b2a, GLASS = 0x26343b;

function tint(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, c = new THREE.Color(color), n = g.attributes.position.count;
  g.deleteAttribute('uv');
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}
// 倒角處的法線依面積平均：圓角有連續反光，大片車身仍然平整。
function roundEdges(g) {
  const p = g.attributes.position, n = g.attributes.normal, faces = [], near = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const key = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e3)).join();
  for (let i = 0; i < p.count; i++) {
    if (i % 3 === 0) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); faces.push(b.clone().cross(c)); }
    const k = key(i); if (!near.has(k)) near.set(k, []); near.get(k).push(faces.at(-1));
  }
  for (let i = 0; i < p.count; i++) {
    const own = faces[Math.floor(i / 3)], sum = new THREE.Vector3();
    for (const f of near.get(key(i))) if (f.dot(own) > .7 * f.length() * own.length()) sum.add(f);
    if (sum.lengthSq() > 0) n.setXYZ(i, ...sum.normalize().toArray());
  }
  return g;
}
const box = (x, y, z, l, h, w) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);

// 側面輪廓往兩側長出厚度，邊緣倒圓。
function slab(points, width, bevel, segments = 2) {
  const shape = points instanceof THREE.Shape ? points : new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: segments, curveSegments: 5 })
    .translate(0, 0, bevel - width / 2);
}
// 上窄下寬的車室。
function cabin(x0, x1, tx0, tx1, y0, y1, w0, w1) {
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0, front = p.getX(i) > 0;
    p.setXYZ(i, top ? (front ? tx1 : tx0) : (front ? x1 : x0), top ? y1 : y0, Math.sign(p.getZ(i)) * (top ? w1 : w0) / 2);
  }
  g.computeVertexNormals();
  return g;
}
// 含輪拱的下半車身。
function hull(L, y0, nose, belt, tail, axles, arch) {
  const s = new THREE.Shape(), a = L / 2;
  s.moveTo(-a, y0);
  for (const x of axles) { s.lineTo(x - arch, y0); s.absarc(x, y0, arch, Math.PI, 0, true); }
  s.lineTo(a, y0); s.lineTo(a, nose); s.lineTo(a - L * .27, belt); s.lineTo(-a + L * .13, belt); s.lineTo(-a, tail); s.closePath();
  return s;
}
function wheels(trim, axles, W, r, width, tyre, hub) {
  for (const x of axles) for (const side of [-1, 1]) {
    trim.push(tint(new THREE.CylinderGeometry(r, r, width, 14).rotateX(Math.PI / 2).translate(x, r, side * (W / 2 - width / 2 + .02)), tyre));
    if (hub != null) trim.push(tint(new THREE.CylinderGeometry(r * .56, r * .56, width, 10).rotateX(Math.PI / 2).translate(x, r, side * (W / 2 - width / 2 + .05)), hub));
  }
}
function lamps(L, W, y, size = 1) {
  return [-1, 1].flatMap(side => [
    tint(box(L / 2, y, side * W * .33, .1, .19 * size, .36 * size), 0xffefba),
    tint(box(-L / 2, y + .06, side * W * .33, .1, .2 * size, .3 * size), 0xe43f26)]);
}

function saloon(o) {
  const { L = 4.4, W = 1.84, roof = 1.46, belt = .92, r = .33, bevel = .1, seg = 2, kind = 'sedan', tyre = RUBBER, hub = 0xb9bdbd, glass = GLASS, wheel = .24, sign } = o;
  const axles = [-L * .3, L * .3], paint = [], trim = [];
  paint.push(slab(hull(L, r * .72, belt * .78, belt, belt * .95, axles, r * 1.2), W, bevel, seg));
  // 後車廂長短決定轎車、掀背、休旅與廂型車。
  const [b0, b1, t0, t1] = { sedan: [-.36, .25, -.2, .08], hatch: [-.47, .25, -.4, .07], suv: [-.48, .24, -.44, .08], van: [-.485, .43, -.47, .27] }[kind].map(k => k * L);
  const top = roof - .1;
  trim.push(tint(cabin(b0, b1, t0, t1, belt - .03, top, W - .16, W - .4), glass));
  paint.push(slab([[t0 - .05, top - .02], [t1 + .05, top - .02], [t1, roof], [t0, roof]], W - .34, .045, 1));
  // 車柱：讓車窗分格，縮小看也讀得出車室。
  const mid = (t0 + t1) / 2 + .04 * L;
  for (const x of kind === 'sedan' ? [mid] : [mid, t0 + L * .1]) for (const side of [-1, 1]) {
    const pillar = new THREE.BoxGeometry(.11, top - belt + .06, .05).rotateX(-side * Math.atan(.12 / (top - belt))).translate(x, (top + belt) / 2, side * (W / 2 - .135));
    paint.push(pillar);
  }
  if (kind === 'van') for (const side of [-1, 1]) paint.push(new THREE.BoxGeometry(L * .3, top - belt + .02, .05).rotateX(-side * Math.atan(.12 / (top - belt))).translate(b0 * .62, (top + belt) / 2, side * (W / 2 - .135)));
  wheels(trim, axles, W, r, wheel, tyre, hub);
  if (sign) trim.push(tint(box(mid - .1, roof + .1, 0, .3, .2, .62), 0xfffbe0));
  return { L, W, paint, trim, lamp: lamps(L, W, belt * .72) };
}
// 小發財：平頭駕駛室、三面欄板的貨斗，有些載貨。
function truck({ L = 4.7, W = 1.72, r = .3, bevel = .07, seg = 2, bed = 0x3f75a6, load = true, tyre = RUBBER, hub = 0xb9bdbd, glass = GLASS }) {
  const axles = [-L * .27, L * .33], paint = [], trim = [], back = -L / 2, cab = L * .16;
  paint.push(slab([[cab, .32], [L / 2, .32], [L / 2, 1.0], [L / 2 - .3, 1.82], [cab, 1.82]], W, bevel, seg));
  trim.push(tint(cabin(cab + .22, L / 2 + .02, cab + .22, L / 2 - .27, 1.04, 1.66, W + .03, W + .03), glass), tint(box((back + cab) / 2, .52, 0, cab - back, .14, W * .86), 0x34383a));
  const mid = (back + cab) / 2, len = cab - back - .06;
  for (const [x, z, l, w] of [[mid, W / 2 - .04, len, .08], [mid, -W / 2 + .04, len, .08], [back + .04, 0, .08, W], [cab - .08, 0, .08, W]]) trim.push(tint(box(x, .84, z, l, .5, w), bed));
  trim.push(tint(box(mid, .63, 0, len, .08, W - .1), 0x6d7473));
  if (load) trim.push(tint(slab([[back + .25, .68], [cab - .3, .68], [cab - .3, 1.22], [back + .25, 1.36]], W - .34, .06, 1), 0xb98a55));
  wheels(trim, axles, W, r, .22, tyre, hub);
  return { L, W, paint, trim, lamp: lamps(L, W, .62) };
}
// 機車與騎士。
function scooter() {
  const paint = [slab([[-.82, .42], [-.2, .34], [.36, .34], [.62, 1.0], [.46, 1.02], [.2, .5], [-.12, .5], [-.2, .8], [-.86, .84]], .36, .05, 1)], trim = [];
  for (const x of [-.6, .62]) trim.push(tint(new THREE.CylinderGeometry(.25, .25, .14, 12).rotateX(Math.PI / 2).translate(x, .25, 0), RUBBER));
  trim.push(tint(box(.5, 1.06, 0, .07, .07, .66), 0x2f3233), tint(slab([[-.5, .82], [-.08, .82], [.06, 1.42], [-.3, 1.46]], .44, .08, 1), 0x56616b),
    tint(box(.02, .84, 0, .5, .15, .36), 0x39424c), tint(box(.22, 1.2, .2, .42, .1, .1), 0x56616b), tint(box(.22, 1.2, -.2, .42, .1, .1), 0x56616b));
  paint.push(new THREE.SphereGeometry(.18, 10, 7).translate(-.08, 1.62, 0));
  return { L: 1.85, W: .7, paint, trim, lamp: [tint(box(.64, .86, 0, .08, .15, .2), 0xffefba), tint(box(-.86, .74, 0, .08, .12, .2), 0xe43f26)] };
}
function coach({ L = 10.6, W = 2.46, bevel = .12, seg = 2, tyre = RUBBER, hub = 0xb9bdbd, glass = GLASS, band = 0xf1efe6, r = .46, panes = true }) {
  const axles = [-L * .27, L * .32], a = L / 2, paint = [slab(hullBus(), W, bevel, seg)], trim = [];
  function hullBus() {
    const s = new THREE.Shape(); s.moveTo(-a, .34);
    for (const x of axles) { s.lineTo(x - r * 1.15, .34); s.absarc(x, .4, r * 1.15, Math.PI, 0, true); }
    s.lineTo(a, .34); s.lineTo(a - .08, 2.95); s.lineTo(-a, 2.95); s.closePath(); return s;
  }
  if (panes) {
    for (let i = 0; i < 6; i++) for (const side of [-1, 1]) trim.push(tint(box(-a + 1.05 + i * (L - 1.5) / 6, 1.94, side * W / 2, (L - 1.5) / 6 - .16, .92, .05), glass));
    trim.push(tint(box(a - .03, 1.82, 0, .08, 1.3, W - .34), glass), tint(box(-a, 2.05, 0, .06, .7, W - .6), glass));
  } else trim.push(tint(box(0, 1.94, 0, L - .5, .8, W + .05), glass));
  trim.push(tint(box(-1.2, 3.03, 0, 3.2, .24, 1.5), band));
  wheels(trim, axles, W, r, .3, tyre, hub);
  return { L, W, paint, trim, lamp: lamps(L, W, .78, 1.25) };
}
// 一塊木頭切出的積木車：沒有玻璃，窗戶是淺淺的深色鑲片。
function block({ L, W, line, windows, r = .42, bevel = .14, wheel = 0x6f4b2f, inlay = 0x7a5a3c, peg = 0xd9b98a, axles = [-L * .29, L * .29], lamp = .72 }) {
  const trim = windows.map(([x, y, l, h]) => tint(box(x, y, 0, l, h, W + .04), inlay));
  wheels(trim, axles, W + .16, r, .26, wheel, peg);
  return { L, W, paint: [slab(line, W, bevel, 3)], trim, lamp: lamps(L, W, lamp, .8) };
}
// 圓滾滾的 Q 版：短車身、大輪子、大倒角。
function bubble({ L = 3.5, W = 1.95, roof = 1.85, kind }) {
  const a = L / 2, paint = [slab([[-a, .3], [a, .3], [a, .98], [a - .3, 1.1], [-a, 1.1]], W, .26, 4)], trim = [];
  const [x0, x1] = kind === 'van' ? [-a + .06, a - .3] : [-a + .2, a - .85];
  trim.push(tint(slab([[x0, .95], [x1, .95], [x1 - .22, roof - .12], [x0 + .1, roof - .12]], W - .16, .16, 3), 0x3b4a52));
  paint.push(slab([[x0 + .06, roof - .3], [x1 - .16, roof - .3], [x1 - .26, roof], [x0 + .16, roof]], W - .14, .13, 3));
  for (const x of [(x0 + x1) / 2]) paint.push(box(x, 1.32, 0, .16, .66, W - .13));
  wheels(trim, [-L * .28, L * .28], W + .08, .43, .34, 0x35383a, 0xf2ece0);
  return { L, W, paint, trim, lamp: lamps(L, W, .78, 1.25) };
}

const scaled = (part, k) => ({ L: part.L * k, W: part.W * k, ...Object.fromEntries(['paint', 'trim', 'lamp'].map(key => [key, part[key].map(g => g.scale(k, k, k))])) });

// mix：依序抽車種與顏色，重複次數就是比例。bus 是公車的顏色。
export const CAR_STYLES = [
  { id: 'wood', name: '木頭積木車', short: '木頭', scale: 1.12, rough: .82,
    models: () => ({
      sedan: block({ L: 4.3, W: 1.85, line: [[-2.15, .32], [2.15, .32], [2.15, .92], [1.2, 1.06], [.62, 1.62], [-1.0, 1.62], [-1.5, 1.08], [-2.15, 1.0]], windows: [[-.62, 1.28, .62, .34], [.2, 1.28, .62, .34]] }),
      van: block({ L: 4.4, W: 1.9, line: [[-2.2, .32], [2.2, .32], [2.2, 1.05], [1.6, 1.95], [-2.2, 1.95]], windows: [[-1.35, 1.5, .7, .4], [-.4, 1.5, .7, .4], [.65, 1.5, .8, .4]] }),
      truck: block({ L: 4.8, W: 1.9, line: [[-2.4, .4], [2.4, .4], [2.4, 1.1], [2.05, 1.8], [.85, 1.8], [.85, .82], [-2.4, .82]], windows: [[1.5, 1.42, .6, .36]], lamp: .56 }),
      bus: block({ L: 10, W: 2.5, line: [[-5, .4], [5, .4], [5, 2.9], [-5, 2.9]], windows: [-3.9, -2.5, -1.1, .3, 1.7, 3.3].map(x => [x, 2.05, .95, .75]), r: .56, bevel: .24 }),
    }),
    mix: [['sedan', 0xd8b384], ['van', 0xc49a6a], ['sedan', 0xb5523c], ['sedan', 0xe3c9a0], ['truck', 0xd8b384], ['sedan', 0x5f7f6b], ['van', 0xe3c9a0], ['sedan', 0x9a6d45], ['sedan', 0x55728a]], taxi: ['sedan', 0xdca63a], bus: 0xc49a6a },
  { id: 'white', name: '建築白模車', short: '白模', scale: 1, rough: .9,
    models: () => { const o = { tyre: 0xb9b7b0, hub: null, glass: 0xc6c6c0, bevel: .05, seg: 1 };
      return { sedan: saloon(o), hatch: saloon({ ...o, kind: 'hatch', L: 3.9, roof: 1.5 }), suv: saloon({ ...o, kind: 'suv', L: 4.5, roof: 1.68, belt: 1.02 }), van: saloon({ ...o, kind: 'van', L: 4.7, roof: 1.95, belt: 1.08 }), bus: coach({ ...o, band: 0xdcdbd5, panes: false }) }; },
    mix: [['sedan', 0xf4f2ec], ['hatch', 0xf4f2ec], ['suv', 0xe6e4dd], ['sedan', 0xf4f2ec], ['van', 0xf4f2ec], ['sedan', 0xd4d2ca], ['suv', 0xf4f2ec]], taxi: ['sedan', 0xe3c36a], bus: 0xefede6 },
  { id: 'diecast', name: '合金小車', short: '合金', scale: 1.12, rough: .2, metal: .3,
    models: () => { const o = { bevel: .13, seg: 3, r: .4, wheel: .32, hub: 0xe2e4e4, glass: 0x172126 };
      return { sedan: saloon(o), hatch: saloon({ ...o, kind: 'hatch', L: 3.8, roof: 1.52 }), suv: saloon({ ...o, kind: 'suv', L: 4.4, roof: 1.72, belt: 1.02 }), van: saloon({ ...o, kind: 'van', L: 4.6, roof: 1.98, belt: 1.08 }), truck: truck({ bevel: .1, seg: 3, bed: 0xd9dcdb, load: false, hub: 0xe2e4e4, glass: 0x172126 }), bus: coach({ bevel: .2, seg: 3, hub: 0xe2e4e4, glass: 0x172126 }) }; },
    mix: [['sedan', 0xc4281f], ['hatch', 0xf0ead8], ['suv', 0x1f5f9e], ['sedan', 0x2f7a4c], ['van', 0xe9e3d2], ['sedan', 0x23282c], ['hatch', 0xe57a24], ['truck', 0x2c79a8], ['suv', 0xb9c0c2], ['sedan', 0x7cb8c9]], taxi: ['sedan', 0xf5b81c], bus: 0x1f7f78 },
  { id: 'street', name: '臺灣街頭', short: '街頭', scale: 1.05, rough: .5,
    models: () => ({ sedan: saloon({}), taxi: saloon({ L: 4.55, sign: true }), hatch: saloon({ kind: 'hatch', L: 3.95, roof: 1.5 }), suv: saloon({ kind: 'suv', L: 4.5, roof: 1.7, belt: 1.02 }), van: saloon({ kind: 'van', L: 4.75, roof: 1.98, belt: 1.08, W: 1.75 }), truck: truck({}), scooter: scooter(), bus: coach({}) }),
    mix: [['suv', 0xf1f0ea], ['scooter', 0xd8d9d6], ['sedan', 0xb4b9bb], ['truck', 0x3f75a6], ['scooter', 0x8e2f2b], ['hatch', 0xf1f0ea], ['suv', 0x33383c], ['scooter', 0x33383c], ['van', 0xe9e8e1], ['sedan', 0x2a2e31], ['scooter', 0x4d7f8c], ['suv', 0x7b8286], ['hatch', 0x7c2f2d]], taxi: ['taxi', 0xf4b51e], bus: 0x3a8a80 },
  { id: 'bubble', name: '圓滾滾 Q 版', short: 'Q 版', scale: 1.15, rough: .55,
    models: () => ({ mini: bubble({}), van: bubble({ kind: 'van', L: 3.8, roof: 2.15 }), bus: coach({ L: 7.6, W: 2.6, bevel: .24, seg: 4, r: .54, hub: 0xf2ece0, glass: 0x3b4a52 }) }),
    mix: [['mini', 0xe58f7b], ['mini', 0xf3ead8], ['van', 0x8fb7ab], ['mini', 0xe9c46a], ['mini', 0x7fa3c0], ['van', 0xf3ead8], ['mini', 0xb7c79a], ['mini', 0xd9a5a0]], taxi: ['mini', 0xf2b632], bus: 0x7fb0a4 },
];

export const DEFAULT_CARS = 'street';
export function carStyle(id) {
  const style = CAR_STYLES.find(s => s.id === id) || CAR_STYLES.find(s => s.id === DEFAULT_CARS), models = {};
  for (const [name, raw] of Object.entries(style.models())) {
    const part = scaled(raw, style.scale), plain = g => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); n.deleteAttribute('color'); return n; };
    models[name] = { L: part.L, W: part.W, paint: roundEdges(mergeGeometries(part.paint.map(plain))), trim: mergeGeometries(part.trim), lamp: mergeGeometries(part.lamp) };
  }
  return { ...style, models };
}
