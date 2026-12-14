// node scripts/experiments/check-crowd-flow.js
import { waterStats } from './water-stats.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createField, newYear } from '../../web/crowd-field.js';
import { createWalkers, period } from '../../web/crowd-flow.js';

const read=name=>readFileSync(new URL('../../data/packs/xiangshan-xinyi/'+name,import.meta.url));
const load=name=>JSON.parse(read(name+'.json'));
const buf=read('trees.f32');
const water=load('water');
const field=createField({x0:-1060,y0:240,width:780,height:940,
  trees:new Float32Array(buf.buffer,buf.byteOffset,buf.length/4),
  blds:load('buildings'),landuse:load('landuse'),water});
newYear(field);
const flow=createWalkers(field,()=>0);
assert(flow.count>0);
const frame=new Float32Array(flow.count*4), start=frame.slice();
const key=(x,y)=>Math.floor(x)*4096+Math.floor(y);
let previous, minGap=Infinity, maxSpeed=0;
const fps=24;
for(let j=0;j<=period*fps;j++) {
  flow.write(j/fps,frame);
  if (!j) start.set(frame);
  const grid=new Map();
  const current=new Float32Array(frame);
  for(let i=0;i<frame.length;i+=4) {
    const x=frame[i],y=-frame[i+2],k=key(x,y);
    assert(field.density(x,y)>0,'移動位置落入遮罩或空白區');
    // 週期片段交接時陣列索引會輪替，找同一外觀及相位的相鄰者。
    let step=Infinity;
    for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) {
      const cell=k+a*4096+b;
      for(const m of grid.get(cell)||[]) minGap=Math.min(minGap,Math.hypot(x-frame[m],y+frame[m+2]));
      for(const m of previous?.grid.get(cell)||[]) {
        if(previous.pos[m+3]===frame[i+3]) step=Math.min(step,Math.hypot(x-previous.pos[m],y+previous.pos[m+2]));
      }
    }
    if(previous) maxSpeed=Math.max(maxSpeed,step*fps);
    if(!grid.has(k)) grid.set(k,[]);
    grid.get(k).push(i);
  }
  previous={grid,pos:current};
}
assert.deepEqual(frame,start);
assert(minGap>.5 && maxSpeed<2, '預設路線有過近或不連續的移動');
const staticWater=waterStats(water,field.sample().slice(0,200000).map(id=>field.position(id)));
const movingWater=waterStats(water,flow.routes.flatMap(({route})=>route.map(p=>[p.x,p.y])));
assert(staticWater.submerged===0 && staticWater.min>=8,'靜態人群須離實際水體邊界至少 8 m');
assert(movingWater.submerged===0 && movingWater.min>=8,'動態核心路線須離實際水體邊界至少 8 m');
console.log({tracks:flow.tracks,walkers:flow.count,minGap,maxSpeed,staticWater,movingWater});

// 即使手動橫跨水池刷上高密度人群，也不能填掉水岸留白。
field.clear();
field.stroke(-850,730,-700,730,38,0,true);
field.commit(1);
const brushed=field.sample();
assert(brushed.length>0);
const paintedWater=waterStats(water,brushed.map(id=>field.position(id)));
assert(paintedWater.submerged===0 && paintedWater.min>=8,'筆刷必須避開水岸');
console.log({paintedWater});
