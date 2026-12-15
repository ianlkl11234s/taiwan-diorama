import assert from 'node:assert/strict';
import { smoothWaterColourDepth, waterGeometry, connectTidalMargin } from '../../web/geometry.js';
import { inlandWater, lakeDistance } from '../../web/inland-water.js';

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

// P67 色彩水深只在建模時平滑：使用公尺距離權重，不能跨乾格，選框邊界也可用
// 合法鄰格平滑。原海床／coverage 的 raw 值沒有被改動。
const colourDepth = new Float32Array([
  0, 0, 0, 0, 0,
  0, 1, 4, 0, 0,
  0, 4, 8, 4, 0,
  0, 0, 4, 50, 0,
  0, 0, 0, 0, 0,
]);
const originalColourDepth = colourDepth.slice();
smoothWaterColourDepth(colourDepth, 5, 20);
assert.equal(colourDepth[0], 0, '乾格必須維持乾格');
assert.equal(colourDepth[18], 50, '超深樣本不應被色彩平滑改寫');
assert.ok(colourDepth[6] > 1 && colourDepth[6] < 4, '近岸只可混入濕鄰格');
assert.notEqual(colourDepth[6], originalColourDepth[6], '近岸濕格應能平滑');
const smallScene = new Float32Array([0, 0, 0, 1, 4, 1, 0, 0, 0]);
const largeScene = new Float32Array(smallScene);
smoothWaterColourDepth(smallScene, 3, 20);
smoothWaterColourDepth(largeScene, 3, 400);
assert.ok(Math.abs(smallScene[4] - 4) > Math.abs(largeScene[4] - 4), '放大選框時平滑需隨實體距離衰減');
const divided = new Float32Array([1,0,35,0,0,0,0,0,0]);
smoothWaterColourDepth(divided,3,20);
assert.equal(divided[0],1,'不可隔著陸地混色');
const edge = new Float32Array([1, 4, 1, 0, 0, 0, 0, 0, 0]);
smoothWaterColourDepth(edge, 3, 20);
assert.ok(edge[0] > 1 && edge[0] < 4, '選框邊界可用可達濕鄰格平滑');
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

// A mapped tidal seed may cross existing water to wet low cells, but
// never a blocked road, a cloud gap, an opposite row or an inland pool.
{
  const n=7,level=0,margin=new Uint8Array(n*n);
  const shore={n,values:new Uint8Array(n*n).fill(255),clear:new Uint8Array(n*n).fill(1)};
  const E=new Float32Array(n*n).fill(.8),WL=new Float32Array(n*n).fill(NaN);
  margin[14]=2;WL[14]=WL[15]=0;
  for(const i of [13,15,16,18,21,22,23,7,8,9])margin[i]=1;
  E[21]=2;
  WL[22]=1;
  shore.clear[23]=0;
  shore.values[7]=0;
  shore.values[8]=90;
  margin[9]=0;
  assert.equal(connectTidalMargin(E,WL,n,level,margin,shore),1);
  assert.equal(WL[16],0);
  assert.ok(E[16]<0);
  assert.equal(WL[22],1);
  for(const i of [13,18,21,23,7,8,9])assert.ok(Number.isNaN(WL[i]));
  assert.deepEqual([...margin.keys()].filter(i=>margin[i]),[14,15,16]);
}

const inland=waterGeometry([{...lake,kind:'reservoir'}],surf);
assert.ok(inland.attributes.aInland.array.every(v=>v===1));
assert.equal(waterGeometry([{...lake,kind:'pond'}],surf).attributes.aInland,undefined);
const levels=new Float32Array(25).fill(3);
levels[12]=NaN;
levels[24]=0;
const ds=lakeDistance({M:5,WL:levels,step:5,seaLevel:0});
assert.equal(ds[12],0);
assert.equal(ds[24],0);
assert.ok(ds[0]>ds[6] && ds[6]>ds[7]);
assert.equal(ds[7],ds[11]);
assert.equal(ds[7],ds[13]);
assert.ok(Number.isNaN(levels[12]));
assert.equal(lakeDistance({M:5,WL:new Float32Array(25).fill(1),step:5,seaLevel:null})[0],255);

// Open sea may reach a low gap but never an isolated patch or a high wall.
{
  const M=5,E=new Float32Array(25).fill(3),WL=new Float32Array(25).fill(NaN);
  const shore={n:M,values:new Uint8Array(25).fill(255),clear:new Uint8Array(25).fill(1)};
  const margin=new Uint8Array(25);
  WL[10]=0;
  for(const i of [10,11,12,13,14,15,16])margin[i]=3;
  E[12]=8;
  shore.clear[15]=0;
  WL[16]=2;
  assert.equal(connectTidalMargin(E,WL,M,0,margin,shore),1);
  assert.equal(WL[11],0);
  assert.equal(WL[16],2);
  for(const i of [12,13,14,15])assert.ok(Number.isNaN(WL[i]));
}
