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

// The same shoreline texture carries optional sheltered-water masks.
// Stub the raster output to exercise channel packing without launching Chrome.
const { coastTexture } = await import('../../web/textures.js');
const sea = { E:new Float32Array([1,-1,-1,-1]), M:2, step:1, seaLevel:0, half:1 };
assert.deepEqual([...coastTexture(sea).image.data],[0,8,8,11]);
let pass=0;
const ctx={
  clearRect(){},save(){},setTransform(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},
  fill(){},resetTransform(){},drawImage(){},restore(){},
  getImageData(){const data=new Uint8Array(16); data[3+4*pass++]=255; return {data};}
};
globalThis.document={createElement:()=>({getContext:()=>ctx})};
const river={...lake,kind:'river',level:0};
const basin={...lake,kind:'basin',level:0};
const wet={...lake,kind:'wetland'};
assert.deepEqual([...coastTexture(sea,[river,basin],[wet]).image.data],
  [0,255,0,255, 8,0,255,255, 8,0,0,0, 11,0,0,255]);
assert.equal(coastTexture(sea,[{...basin,level:50}]).image.data.length,4);
delete globalThis.document;
