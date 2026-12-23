// 測光表：依 three r170 的公式，計算各主題受光面與陰影面在畫面上的亮度差（CIE L*）。
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { STYLES } from '../../web/styles.js';
import { lightBalance } from '../../web/light-rig.js';
import { canyonField } from '../../web/canyon.js';

const C = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t, dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const dirOf = (az, el) => { az *= Math.PI / 180; el *= Math.PI / 180; return [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)]; };
// RoomEnvironment 對東、西、上、下、南、北六個方向的平均入射亮度（光線追蹤）。
const ROOM = [0.82, 0.666, 1.575, 0.691, 1.499, 0.601];
const room = (n) => n.reduce((s, v, i) => s + v * v * ROOM[i * 2 + (v > 0 ? 0 : 1)], 0);
function aces(c) {
  const m = (M, v) => [0, 1, 2].map((i) => M[i] * v[0] + M[i + 3] * v[1] + M[i + 6] * v[2]);
  c = m([.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777], c.map((v) => v / 0.6));
  c = c.map((v) => (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .432951) + .238081));
  return m([1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602], c).map((v) => Math.min(1, Math.max(0, v)));
}
const Lstar = (v) => { const Y = dot([.2126, .7152, .0722], v); return Y > .008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
function meter(st, T, on) {
  const d = st.day, s = Math.min(1, T / .8), az = 75 + 210 * s, high = Math.max(1.5, Math.min(62 * Math.sin(Math.PI * s), 36 + 14 * Math.sin(Math.PI * s)));
  const card = st.id === 'card', warm = (1 - sstep(4, 34, high)) * (d.duskWarm ?? .55), el = high * (card ? .68 : st.id === 'ink' ? .44 : 1);
  const b = on ? lightBalance(st.id, high) : { hemi: 1, env: 1, fill: 1, sun: 1, cool: 0 };
  const sun = C(d.sun).map((v, i) => lerp(v, C('#ffad6b')[i], warm)), sunI = (.48 + (d.sunI - .3) * sstep(0, 12, high)) * b.sun;
  const hemi = d.hemiI * (.78 + .22 * (1 - warm * .6)) * b.hemi, fill = (card ? .21 : st.id === 'paper' ? .65 : .72) * sstep(18, 48, high) * b.fill;
  const L = dirOf(az, el), F = dirOf(az + 110, 32);
  const face = (albedo, n, lit) => {
    const h = .5 * n[1] + .5;
    const E = C(d.sky).map((v, i) => lerp(C(d.gnd)[i], v, h) * hemi + d.env * b.env * Math.PI * room(n) + fill * .9 * Math.max(0, dot(n, F)) + (lit ? sun[i] * sunI * Math.max(0, dot(n, L)) : 0));
    return Lstar(aces(E.map((v, i) => v * albedo[i] * d.exposure / Math.PI)));
  };
  const up = [0, 1, 0], ground = C(st.terrain.low), wall = C(st.building.color), side = dirOf(az, 0);
  return { ground: face(ground, up, true) - face(ground, up, false), wall: face(wall, side, true) - face(wall, side.map((v) => -v), false), white: face(wall, up, true) };
}
const table = [];
for (const id of ['white', 'city', 'card', 'paper']) for (const T of [.26, .4, .58, .68, .74]) {
  const st = STYLES.find((s) => s.id === id), a = meter(st, T, false), b = meter(st, T, true);
  table.push({ style: id, T, '地面明暗差 原': +a.ground.toFixed(1), '地面明暗差 新': +b.ground.toFixed(1), '牆面明暗差 原': +a.wall.toFixed(1), '牆面明暗差 新': +b.wall.toFixed(1), '屋頂L* 原': +a.white.toFixed(1), '屋頂L* 新': +b.white.toFixed(1) });
  assert(b.ground > a.ground + 6, `${id} T=${T}: shadows gain separation`);
  assert(b.ground < 40, `${id} T=${T}: shadows are not crushed (${b.ground})`);
  if (T < .7) assert(b.white > a.white - 5, `${id} T=${T}: sunlit roofs stay bright`);
}
console.table(table);
for (const st of STYLES) { const night = lightBalance(st.id, 40, 1); for (const k of ['hemi', 'env', 'fill', 'sun']) assert.equal(night[k], 1, `${st.id}: night lighting unchanged`); }
assert.deepEqual(lightBalance('ink', 30), { hemi: 1, env: 1, fill: 1, sun: 1, cool: 0 });

// 街谷底圖：街屋密集處高、空地為零、總體積守恆（邊界內）。
const box = (x, y, w, d, h) => ({ h, rings: [[[x, y], [x + w, y], [x + w, y + d], [x, y + d]]] });
const blds = []; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) blds.push(box(-200 + i * 26, -200 + j * 26, 18, 18, 15));
const f = canyonField(blds, 300), at = (x, y) => f.data[Math.floor((y + 300) / f.step) * f.n + Math.floor((x + 300) / f.step)];
assert(at(-110, -110) > 5 && at(-110, -110) < 11, `dense block reads ${at(-110, -110)}`);
assert.equal(at(200, 200), 0);
const volume = f.data.reduce((s, v) => s + v, 0) * f.step ** 2;
assert(Math.abs(volume / (64 * 18 * 18 * 15) - 1) < 0.02, `volume kept ${volume}`);
console.log(JSON.stringify({ status: 'pass', canyon_cells: f.n }));
