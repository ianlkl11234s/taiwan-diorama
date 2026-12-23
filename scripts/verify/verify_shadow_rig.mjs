// 陰影校準：著色器替換完整、投影範圍涵蓋整座模型、矮房子也留得住影子。
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installShadowShader, lightBounds, createShadowRig, shadowBias, fineShadowOnly } from '../../web/shadow-rig.js';

const before = { ...THREE.ShaderChunk };
const missing = { ...THREE.ShaderChunk, lights_fragment_begin: '// changed upstream' };
assert.equal(installShadowShader(missing), false, 'unknown three version keeps the stock shadows');
assert.equal(missing.shadowmap_pars_fragment, before.shadowmap_pars_fragment);
assert.equal(installShadowShader(), true);
const pars = THREE.ShaderChunk.shadowmap_pars_fragment, light = THREE.ShaderChunk.lights_fragment_begin;
for (const src of [pars, light]) for (const [a, b] of ['()', '{}']) assert.equal(src.split(a).length, src.split(b).length);
assert(pars.indexOf('float shadowAt(') < pars.indexOf('float getShadow('));
assert.equal(light.split('RE_Direct( directLight').length, before.lights_fragment_begin.split('RE_Direct( directLight').length);
assert(light.includes('sunShadow( dot( geometryNormal, directLight.direction ) )'));

const S = 0.001, half = 1.2, top = 0.55, bottom = -0.27;
const box = new THREE.Box3(new THREE.Vector3(-half, bottom, -half), new THREE.Vector3(half, top, half));
const lost = [];
for (let T = 0; T <= 0.8; T += 0.05) {
  const s = T / 0.8, az = (75 + 210 * s) * Math.PI / 180, el = Math.max(1.5, Math.min(62 * Math.sin(Math.PI * s), 36 + 14 * Math.sin(Math.PI * s))) * Math.PI / 180;
  const dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
  const key = new THREE.DirectionalLight(), scene = new THREE.Scene();
  key.shadow.mapSize.setScalar(4096); scene.add(key, key.target);
  const rig = createShadowRig({ key, scene, renderer: { shadowMap: {} } });
  assert.equal(scene.children.indexOf(rig.light) > scene.children.indexOf(key), true);
  rig.aim(dir, box);
  key.shadow.updateMatrices(key);
  const p = new THREE.Vector3();
  for (let i = 0; i < 400; i++) {
    p.set((i % 8 / 3.5 - 1) * half, bottom + (top - bottom) * (Math.floor(i / 8) % 5) / 4, (Math.floor(i / 40) / 4.5 - 1) * half).applyMatrix4(key.shadow.matrix);
    assert(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && p.z >= 0 && p.z <= 1, `caster outside the shadow map at T=${T}: ${p.toArray()}`);
  }
  // 地面接收點被抬高的等效高度，也就是影子會少掉多少屋高。
  const range = key.shadow.camera.far - key.shadow.camera.near;
  const lift = key.shadow.normalBias / S - key.shadow.bias * range / S * Math.sin(el);
  lost.push(lift);
  assert(lift < 1.2, `ground shadows lose ${lift.toFixed(2)} m of building height at T=${T.toFixed(2)}`);
  assert(rig.state.wide < 0.95, `wide texel ${rig.state.wide}`);
  // 近看：0.3 公里的鏡位，焦點附近每格應小於 0.3 公尺，並留在取樣範圍內。
  const target = new THREE.Vector3(0.3, 0.02, -0.4);
  assert.equal(rig.focus(target, 0.3), true);
  assert.equal(rig.focus(target.clone().addScalar(0.005), 0.31), false, 'small moves reuse the same map');
  assert(rig.state.fine < 0.3);
  rig.light.shadow.updateMatrices(rig.light);
  const q = target.clone().applyMatrix4(rig.light.shadow.matrix);
  assert(Math.abs(q.x - 0.5) < 0.01 && Math.abs(q.y - 0.5) < 0.01 && q.z > 0 && q.z < 1);
  assert.equal(rig.focus(target, 2), true); assert.equal(rig.light.shadow.intensity, 0, 'far views use one map');
}
// 小構件不畫進整座模型的那一張，細緻的那一張照畫，畫完數量還原；關掉開關就完全照舊。
{
  const wide = {}, fine = {}, mesh = fineShadowOnly({ count: 120 }, wide), drawn = (cam) => { mesh.onBeforeShadow(null, mesh, null, cam); const n = mesh.count; mesh.onAfterShadow(); return n; };
  assert.equal(drawn(wide), 0); assert.equal(mesh.count, 120); assert.equal(drawn(fine), 120); assert.equal(mesh.count, 120);
  const off = fineShadowOnly({ count: 7 }, wide, () => false); off.onBeforeShadow(null, off, null, wide); assert.equal(off.count, 7);
}
const b = lightBounds(new THREE.Vector3(0, 1, 1e-9), box);
assert(b.lo.concat(b.hi).every(Number.isFinite));
assert(shadowBias(0.15).along < 0.2);
console.log(JSON.stringify({ status: 'pass', lost_height_m: { was: 7.1, now_max: +Math.max(...lost).toFixed(2) } }));
