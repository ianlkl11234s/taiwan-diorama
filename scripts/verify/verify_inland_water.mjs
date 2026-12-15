import assert from 'node:assert/strict';
import { waterGeometry } from '../../web/geometry.js';
import { inlandWater } from '../../web/inland-water.js';

const shader = { fragmentShader: 'void main() {\n#include <opaque_fragment>\n}' };
inlandWater(shader);
assert.match(shader.fragmentShader, /vMarine < 0\.5 && farmWater < 0\.005/, '只處理非海水且非魚塭區域的水面');
assert.match(shader.fragmentShader, /vDepth/, '反射強度須隨水深變化');
assert.match(shader.fragmentShader, /vShore/, '岸緣須淡出反射');
const lake = { area:40000, rings:[[[-100,-100],[100,-100],[100,100],[-100,100]]] };
const surf = { E:new Float32Array(25), half:200, N:4, seaLevel:null, waterLevels:[0] };
surf.E[12] = -4;
const g = waterGeometry([lake], surf);
assert.equal(Math.max(...g.attributes.aDepth.array), 4);
assert.equal(Math.min(...g.attributes.aShore.array), 0);
assert.equal(Math.max(...g.attributes.aShore.array), 1);
assert.equal(waterGeometry([{...lake,kind:'pond'}],surf).attributes.position.count, 6);
console.log('verify_inland_water: ok');
