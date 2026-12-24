// 戶外光影：天空環境光、底片調色、車影與停車列。不需要瀏覽器。
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { skyPalette, skyRadiance, skyUp, groundRadiance } from '../../web/sky-env.js';
import { sunTint, haze, toneCurve, untone, installFilm } from '../../web/film.js';
import { carBoxes, shadowPlane, setCarSun, carSun, rowRoom, shadowMaterial, beamMaterial, lampMaterial } from '../../web/car-light.js';

const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
// 太陽越低越暖，亮度不變。
let last = 0;
for (const el of [62, 36, 20, 10, 4, 1.5]) { const c = sunTint(el); assert.ok(Math.abs(luma(c) - 1) < 1e-6); assert.ok(c[0] / c[2] >= last, `仰角 ${el}`); last = c[0] / c[2]; }
// 天空：太陽那一側最亮；天頂偏藍；傍晚的地平線向陽側比背陽側暖。
for (const el of [50, 30, 10]) { const p = skyPalette(el), e = el * Math.PI / 180; assert.ok(luma(skyRadiance(p, el, 0, Math.sin(e), -Math.cos(e))) > 1.5 * luma(skyRadiance(p, el, 0, Math.sin(e), Math.cos(e))), `太陽方向 ${el}`); assert.ok(p.zenith[2] > p.zenith[0]); }
{ const p = skyPalette(6), a = skyRadiance(p, 6, 0, 0.02, -1), b = skyRadiance(p, 6, 0, 0.02, 1); assert.ok(a[0] / a[2] > 1.5 * b[0] / b[2]); }
{ const p = skyPalette(40, 0, 1); assert.ok(Math.max(...p.halo) === 0, '陰天沒有太陽暈'); assert.ok(p.zenith[2] / p.zenith[0] < 1.25, '陰天天頂接近灰'); }
// 地面反光隨太陽升高變強，但不會比天空還亮太多。
{ const g = (el) => luma(groundRadiance(skyUp(skyPalette(el), el), el, 0, 0)) / luma(skyUp(skyPalette(el), el)); assert.ok(g(50) > g(20) && g(20) > g(5)); assert.ok(g(50) < 1.2); }
// 調色：單調、黑白端點不動太多；反算霧色後再映射要回到原色。
for (const film of [false, true]) { let prev = -1; for (let v = 0; v <= 4; v += 0.05) { const l = luma(toneCurve([v, v, v], 1, film)); assert.ok(l >= prev - 1e-6); prev = l; } }
for (const hex of ['#dfdbd3', '#eac198', '#3f538c', '#0a1230']) for (const ex of [0.9, 1.2]) { const c = new THREE.Color(hex), back = toneCurve(untone(c, ex, true).toArray(), ex, true); c.toArray().forEach((v, i) => assert.ok(Math.abs(v - back[i]) < 0.012, `${hex} 曝光 ${ex}`)); }
assert.ok(haze(0.05) <= 0.26 && haze(3) < haze(0.8));
{ const chunk = { tonemapping_pars_fragment: THREE.ShaderChunk.tonemapping_pars_fragment }; assert.ok(installFilm(chunk), 'three 的色調映射程式碼變了'); assert.ok(chunk.tonemapping_pars_fragment.includes('filmGrade')); assert.equal(installFilm({ tonemapping_pars_fragment: '' }), false); }
// 車影：兩個方塊不超出車身；影子只扣直射光。
{ const body = new THREE.BoxGeometry(4.4, 0.8, 1.8).translate(0, 0.6, 0), cabin = new THREE.BoxGeometry(2, 0.6, 1.5).translate(-0.2, 1.3, 0), b = carBoxes(body, cabin);
  assert.ok(b.high[0] >= b.low[0] && b.high[1] <= b.low[1] && b.high[3] > b.low[3]); assert.ok(b.low[1] - b.low[0] > 4.3 && b.low[2] > 0.85);
  const g = shadowPlane(body, cabin); assert.equal(g.attributes.position.count, 4); assert.equal(g.attributes.aLow.itemSize, 4); }
setCarSun(new THREE.Vector3(0, 1, 0), 3, 1, new THREE.Color(1, 1, 1)); assert.ok(Math.abs(carSun.uShade.value.g - 0.25) < 1e-6);
setCarSun(new THREE.Vector3(0, 1, 0), 0, 1, new THREE.Color(1, 1, 1)); assert.ok(Math.abs(carSun.uShade.value.g - 1) < 1e-6);
// 停車列：中間的車兩側都有鄰車，兩端只有一側，前後排不算。
{ const yaw = 0.7, at = (u, v) => ({ x: u * Math.sin(yaw) + v * Math.cos(yaw), y: -u * Math.cos(yaw) + v * Math.sin(yaw), yaw }), r = rowRoom([at(0, 0), at(2.5, 0), at(5, 0), at(2.5, 6)], 2.5);
  assert.ok(r[0] < 2.6 && r[1] === 99); assert.ok(r[2] < 2.6 && r[3] < 2.6); assert.ok(r[4] === 99 && r[5] < 2.6); assert.ok(r[6] === 99 && r[7] === 99); }
// 著色器的插入點都還在，否則 three 升版後會悄悄變回沒有影子。
for (const [m, lib, words] of [[shadowMaterial(), 'shadow', ['vSlope', 'boxShade( vLow', 'gl_Position.z']], [shadowMaterial(true), 'shadow', ['vRoom']], [beamMaterial(), 'basic', ['vLamp', 'beam( a']], [lampMaterial(), 'basic', ['aBrake']]]) {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib[lib].vertexShader, fragmentShader: THREE.ShaderLib[lib].fragmentShader }; m.onBeforeCompile(sh); for (const w of words) assert.ok((sh.vertexShader + sh.fragmentShader).includes(w), w); }
console.log('戶外光影：通過');
