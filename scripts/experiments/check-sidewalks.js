// node scripts/experiments/check-sidewalks.js
import { waterStats } from './water-stats.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { period,createWalkers } from '../../web/crowd-flow.js';
import { createSidewalks } from '../../web/crowd-sidewalks.js';
import { createField, newYear } from '../../web/crowd-field.js';
import { HeightGrid } from '../../web/geometry.js';

const load=name=>JSON.parse(readFileSync(new URL(`../../data/packs/xiangshan-xinyi/${name}.json`,import.meta.url)));
const roads=load('roads'), blds=load('buildings'), water=load('water');
const meta=load('meta');
const treeBuf=readFileSync(new URL('../../data/packs/xiangshan-xinyi/trees.f32',import.meta.url));
const heightBuf=readFileSync(new URL('../../data/packs/xiangshan-xinyi/height.f32',import.meta.url));
const trees=new Float32Array(treeBuf.buffer,treeBuf.byteOffset,treeBuf.byteLength/4);
const ground=new HeightGrid(meta,heightBuf.buffer.slice(heightBuf.byteOffset,heightBuf.byteOffset+heightBuf.byteLength));
const field=createField({x0:-1060,y0:240,width:780,height:940,trees,blds,landuse:load('landuse'),water});
newYear(field);
const core=createWalkers(field,(x,y)=>ground.bicubic(x,y));
const flow=createSidewalks({roads,blds,water,ground:(x,y)=>ground.bicubic(x,y),field,near:core.near,period});
assert(flow.count>0 && flow.count<=3500,'人數必須在 1..3500');
assert(flow.tracks.length>8,'應覆蓋多段獨立人行道');
const frame=new Float32Array(flow.count*4), start=new Float32Array(frame.length);
let maxSpeed=0, previous;
for(let j=0;j<=period*24;j++) {
  flow.write(j/24,frame);
  if (!j) start.set(frame);
  const grid=new Map(), cell=(x,y)=>`${Math.floor(x)},${Math.floor(y)}`;
  for(let i=0;i<frame.length;i+=4) {
    const x=frame[i],y=-frame[i+2], k=cell(x,y);
    if (previous) {
      let step=Infinity, [cx,cy]=k.split(',').map(Number);
      for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) for(const m of previous.grid.get(`${cx+a},${cy+b}`)||[])
        if (previous.pos[m+3]===frame[i+3]) step=Math.min(step,Math.hypot(x-previous.pos[m],y+previous.pos[m+2]));
      maxSpeed=Math.max(maxSpeed,step*24);
    }
    if(!grid.has(k)) grid.set(k,[]); grid.get(k).push(i);
  }
  previous={grid,pos:frame.slice()};
}
assert.deepEqual(frame,start,'8 秒週期必須無縫回到同一幀');
assert(maxSpeed>0.5 && maxSpeed<1.5,'步行速度不合理');
const xs=flow.tracks.flatMap(({route})=>route.map(p=>p.x)), ys=flow.tracks.flatMap(({route})=>route.map(p=>p.y));
const coverage={x:[Math.min(...xs),Math.max(...xs)],y:[Math.min(...ys),Math.max(...ys)]};
assert(coverage.x[1]-coverage.x[0]>900 && coverage.y[1]-coverage.y[0]>900,'人行道覆蓋不足');
for(let i=0;i<frame.length;i+=4) assert.equal(field.density(frame[i],-frame[i+2]),0,'人流不可落入既有密集區');
const sidewalkWater=waterStats(water,flow.tracks.flatMap(({route})=>route.map(p=>[p.x,p.y])));
assert(sidewalkWater.submerged===0 && sidewalkWater.min>=8,'外圍行人路線須離實際水體邊界至少 8 m');
console.log({tracks:flow.tracks.length,walkers:flow.count,period,maxSpeed,coverage,sidewalkWater});
