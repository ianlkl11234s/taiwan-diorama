#!/usr/bin/env node
import assert from 'node:assert/strict';
import { sceneProfile } from '../../web/scene-profile.js';

const ring = (x, y, w, h) => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];
const base = { size_m: 2400 };
const surf = (seaLevel = null) => ({ half: 1200, N: 2, M: 3, E: new Float32Array([10, 20, 30, 20, 40, 60, 30, 60, 110]), WL: seaLevel === null ? undefined : new Float32Array([seaLevel, seaLevel, seaLevel, seaLevel, seaLevel, NaN, seaLevel, NaN, NaN]), seaLevel });
const profile = input => sceneProfile({ meta: base, surf: surf(), ...input });

assert.equal(profile({ blds: Array.from({ length: 5500 }, () => ({ h: 18, rings: ring(0, 0, 4, 4) })) }).kind, 'urban');
assert.equal(profile({ landuse: [{ k: 'farmland', rings: ring(-1100, -1100, 1800, 1800) }] }).kind, 'farm');
assert.equal(profile({ water: Array.from({ length: 12 }, (_, i) => ({ kind: 'pond', area: 20000, rings: ring(-1000 + i * 160, -100, 120, 120) })) }).kind, 'pond');
assert.equal(profile({ landuse: [{ k: 'wood', rings: ring(-1200, -1200, 2000, 2000) }] }).kind, 'forest');
assert.equal(sceneProfile({ meta: { ...base, sea: { level_m: 0 } }, surf: { ...surf(0), WL: new Float32Array([0, 0, NaN, NaN, NaN, NaN, NaN, NaN, NaN]) }, water: [{ kind: 'sea', rings: ring(-1200, -1200, 900, 900) }] }).kind, 'coast');
assert.equal(sceneProfile({ meta: { ...base, sea: { level_m: 0 } }, surf: { ...surf(0), WL: new Float32Array(9).fill(0).fill(NaN, 4, 5) } }).kind, 'island');
const pond = profile({ water: Array.from({ length: 12 }, (_, i) => ({ kind: 'pond', area: 20000, rings: ring(200 + i * 20, 400, 10, 10) })) });
assert.deepEqual(pond.view.target.slice(0, 3).map(v => Number(v.toFixed(3))), [0.315, 0.04, -0.405]);
assert.ok(pond.view.dist > 0 && pond.view.target.every(Number.isFinite), 'view 必須是可用 km 座標');
assert.equal(profile({}).kind, 'mixed');
const mixedBlocks=Array.from({length:200},()=>({h:10,rings:ring(0,0,4,4)}));
assert.equal(profile({blds:mixedBlocks}).style,'white');
const mapped=profile({meta:{...base,satellite:{valid:3200}},blds:mixedBlocks});
assert.equal(mapped.kind,'mixed');
assert.equal(mapped.style,'city');
assert.equal(profile({meta:{...base,satellite:{valid:3200}}}).style,'white');
const eastSea = {...surf(0), WL: new Float32Array([NaN,NaN,0,NaN,NaN,0,NaN,NaN,0])};
assert.equal(profile({surf:eastSea}).view.az,90);
assert.equal(profile({water:[{kind:'river',rings:ring(-1100,-60,2200,120)}]}).view.az,102);
console.log('verify_scene_profile: ok');
