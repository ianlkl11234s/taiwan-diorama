// node scripts/experiments/check-path-texture.js
// CPU 端模擬紋理取樣和二分查找，與原本八秒週期的逐點更新對照。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bakeRoutes, createWalkers, period } from '../../web/crowd-flow.js';
import { createSidewalks } from '../../web/crowd-sidewalks.js';
import { createField, newYear } from '../../web/crowd-field.js';
import { HeightGrid } from '../../web/geometry.js';

const dir=new URL('../../data/packs/xiangshan-xinyi/',import.meta.url);
const binary=name=>readFileSync(new URL(name,dir));
const load=name=>JSON.parse(binary(name+'.json'));
const treesBuf=binary('trees.f32'), heights=binary('height.f32');
const trees=new Float32Array(treesBuf.buffer,treesBuf.byteOffset,treesBuf.byteLength/4);
const grid=new HeightGrid(load('meta'),heights.buffer.slice(heights.byteOffset,heights.byteOffset+heights.byteLength));
const ground=(x,y)=>grid.bicubic(x,y);
const blds=load('buildings'),water=load('water');
const field=createField({x0:-1060,y0:240,width:780,height:940,trees,blds,landuse:load('landuse'),water});
newYear(field);
const walkers=createWalkers(field,ground);
const sidewalks=createSidewalks({roads:load('roads'),blds,water,ground,field,near:walkers.near,period});
const {texture,attributes}=bakeRoutes(walkers,sidewalks);
assert.equal(attributes.length/4,walkers.count+sidewalks.count);
const {data,width,height}=texture.image;
const expected=new Float32Array(attributes.length);
const outer=expected.subarray(walkers.count*4);
let maxError=0;
for(let frame=0;frame<=period*24;frame++) {
  const time=frame/24;
  walkers.write(time,expected);
  sidewalks.write(time,outer);
  for(let at=0;at<attributes.length;at+=4) {
    const start=attributes[at], count=Math.floor(attributes[at+1]);
    const sections=Math.round((attributes[at+1]-count)*4096);
    const phase=attributes[at+2];
    const target=(Math.floor(phase)+(time/period+phase%1)%1)*data[4*(start+count)-1]/sections;
    let lo=start,hi=start+count-1;
    for(let step=0;step<12 && hi-lo>1;step++) {
      const mid=(lo+hi)>>1;
      if(data[mid*4+3]>target) hi=mid; else lo=mid;
    }
    assert.equal(hi-lo,1);
    assert.equal(attributes[at+3],expected[at+3]);
    const f=(target-data[lo*4+3])/Math.max(.00001,data[hi*4+3]-data[lo*4+3]);
    let dist2=0;
    for(let d=0;d<3;d++) {
      const value=data[lo*4+d]*(1-f)+data[hi*4+d]*f;
      dist2+=(value-expected[at+d])**2;
    }
    maxError=Math.max(maxError,Math.sqrt(dist2));
  }
}
assert(maxError<.05,`route error ${maxError}m`);
console.log({walkers:walkers.count,sidewalks:sidewalks.count,texture:[width,height],maxError});
