// 暮色的測光與連續性（不開瀏覽器）：node scripts/verify/verify_twilight.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { STYLES } from '../../web/styles.js';
import { lightBalance, roofLight, keepRoof } from '../../web/light-rig.js';
import { applyTwilight, keyAmount } from '../../web/twilight.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t, lerpC = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t), luma = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const night = (T) => sstep(.76, .93, T), sun = (T) => { const s = Math.min(1, T / .8); return { az: 75 + 210 * s, el: Math.max(1.5, Math.min(62 * Math.sin(Math.PI * s), 36 + 14 * Math.sin(Math.PI * s))) }; };
// 與 main.js 的 timeLook／applyLook 相同的混色順序。
function look(st, T, amount) {
  const d = st.day, n = st.night, { az, el } = sun(T), nk = night(T), warm = (1 - sstep(4, 34, el)) * (d.duskWarm ?? .55), low = st.id === 'card' ? .68 : 1;
  const p = { bg: lerpC(d.bg, n.bg, nk), fog: lerpC(d.fog || d.bg, n.fog || n.bg, nk), sunAz: mix(az, az + ((n.sunAz - az + 540) % 360) - 180, nk), sunEl: mix(el * low, n.sunEl, nk), dayEl: el * low, sun: lerpC(lerpC(d.sun, '#ffad6b', warm), n.sun, nk), sunI: mix(.48 + (d.sunI - .3) * sstep(0, 12, el), n.sunI, nk), sky: lerpC(d.sky, n.sky, nk), gnd: lerpC(d.gnd, n.gnd, nk), hemiI: mix(d.hemiI * (.78 + .22 * (1 - warm * .6)), n.hemiI, nk), rimI: mix(d.rimI, n.rimI, nk), env: mix(d.env, n.env, nk), exposure: mix(d.exposure, n.exposure, nk), fillI: mix(.72 * sstep(18, 48, el), 0, nk), fillAz: az + 110, win: nk * .95 };
  const k = lightBalance(st.id, el, nk), before = roofLight({ ...p, skyL: luma(p.sky) });
  p.hemiI *= k.hemi; p.env *= k.env; p.fillI *= k.fill; p.sunI *= k.sun; p.exposure *= keepRoof(before, roofLight({ ...p, skyL: luma(p.sky) }));
  p.sky.lerp(new THREE.Color('#c9dcff'), k.cool); p.gnd.lerp(new THREE.Color('#d9b98c'), k.cool);
  if (amount) applyTwilight(p, { style: st.id, el, az, night: nk, moon: { az: n.sunAz, el: n.sunEl }, amount });
  return p;
}
const dirOf = (az, el) => { az *= Math.PI / 180; el *= Math.PI / 180; return [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)]; }, dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const ROOM = [0.82, 0.666, 1.575, 0.691, 1.499, 0.601], room = (n) => n.reduce((s, v, i) => s + v * v * ROOM[i * 2 + (v > 0 ? 0 : 1)], 0);
function aces(c) { const m = (M, v) => [0, 1, 2].map((i) => M[i] * v[0] + M[i + 3] * v[1] + M[i + 6] * v[2]); c = m([.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777], c.map((v) => v / 0.6)); c = c.map((v) => (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .432951) + .238081)); return m([1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602], c).map((v) => Math.min(1, Math.max(0, v))); }
function lab([r, g, b]) { const f = (t) => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, X = f((.4124 * r + .3576 * g + .1805 * b) / .95047), Y = f(.2126 * r + .7152 * g + .0722 * b), Z = f((.0193 * r + .1192 * g + .9505 * b) / 1.08883); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; }
function face(p, albedo, n) {
  const h = .5 * n[1] + .5, F = dirOf(p.fillAz, p.fillEl ?? 32), L = dirOf(p.sunAz, p.sunEl), fc = new THREE.Color('#eef2fa').lerp(p.fillC || new THREE.Color('#eef2fa'), p.fillK ?? 1), a = new THREE.Color(albedo);
  return lab(aces(['r', 'g', 'b'].map((k) => (mix(p.gnd[k], p.sky[k], h) * p.hemiI + p.env * Math.PI * room(n) + p.fillI * fc[k] * Math.max(0, dot(n, F)) + p.sun[k] * p.sunI * Math.max(0, dot(n, L))) * a[k] * p.exposure / Math.PI)));
}
const rows = [], checks = [];
for (const id of ['city', 'white', 'card']) {
  const st = STYLES.find((s) => s.id === id), wall = st.building.color, up = [0, 1, 0], west = dirOf(285, 0), east = dirOf(105, 0);
  const at = (T, on) => { const p = look(st, T, on); return { roof: face(p, wall, up), west: face(p, wall, west), east: face(p, wall, east), bg: lab(['r', 'g', 'b'].map((k) => p.bg[k])) }; };
  for (const T of [.70, .74, .77, .79, .81, .84, .87, .92]) { const a = at(T, 0), b = at(T, 1), f = (v) => v.map((x) => Math.round(x)).join(' '); rows.push({ style: id, T, '屋頂 原': f(a.roof), '屋頂 新': f(b.roof), '西牆 原': f(a.west), '西牆 新': f(b.west), '東牆 新': f(b.east), '背景 原': f(a.bg), '背景 新': f(b.bg) }); }
  const g = at(.77, 1), blue = at(.84, 1);
  checks.push(() => {
  assert(g.west[0] - g.east[0] > 18, `${id} 金色時刻：西牆與東牆明暗差 ${g.west[0] - g.east[0]}`); assert(g.west[2] > 14, `${id} 西牆是暖的 ${g.west[2]}`); assert(g.west[0] < 92, `${id} 西牆不過曝`);
  assert(blue.roof[2] < -8, `${id} 藍調時刻屋頂偏藍 ${blue.roof[2]}`); const noon = at(.4, 1).roof[0]; assert(blue.roof[0] > 24 && noon - blue.roof[0] > 25, `${id} 藍調時刻屋頂看得見、但明顯比正午暗：${noon} → ${blue.roof[0]}`); assert(blue.bg[2] < -12, `${id} 背景偏藍 ${blue.bg[2]}`);
  });
}
console.table(rows);
for (const c of checks) c();
// 逐格連續：48 秒影片每格的亮度與顏色變化都很小；白天與深夜完全不變。
for (const st of STYLES) {
  let last = null, worst = 0;
  for (let T = .60; T <= 1; T += 1 / 1152 / .75) { const p = look(st, T, 1), v = [...lab(['r', 'g', 'b'].map((k) => p.bg[k])), ...face(p, st.building.color, [0, 1, 0]), ...face(p, st.building.color, dirOf(285, 0)), ...face(p, st.building.color, dirOf(105, 0))]; if (last) worst = Math.max(worst, ...v.map((x, i) => Math.abs(x - last[i]))); last = v; }
  assert(worst < 3.2, `${st.id} 相鄰兩格最多差 ${worst.toFixed(2)}`); console.log(st.id.padEnd(8), '相鄰兩格最大差', worst.toFixed(2));
  for (const T of [.3, .5, .95, 1]) { const a = look(st, T, 0), b = look(st, T, 1); for (const k of ['sunI', 'sunAz', 'sunEl', 'hemiI', 'env', 'fillI', 'win', 'rimI']) assert(Math.abs(a[k] - b[k]) < 1e-9, `${st.id} T=${T} ${k} 不變`); for (const k of ['bg', 'sun', 'sky', 'gnd']) assert(a[k].equals(b[k]), `${st.id} T=${T} ${k} 不變`); }
}
// 清晨與黃昏太陽一樣低，但清晨的背景與西曬牆面比較冷。
{ const st = STYLES.find((s) => s.id === 'city'), am = look(st, .035, 1), pm = look(st, .765, 1), b = (c) => lab([c.r, c.g, c.b])[2]; assert(b(pm.bg) - b(am.bg) > 8, `背景 ${b(am.bg)} → ${b(pm.bg)}`); assert(b(pm.sun) - b(am.sun) > 8, `陽光 ${b(am.sun)} → ${b(pm.sun)}`); }
assert.equal(keyAmount(.42), 0); assert.equal(keyAmount(0), 1); assert.equal(keyAmount(1), 1);
console.log('暮色檢查通過');
