import assert from 'node:assert/strict';
import { throughRoutes, exitBuffer, passage, routePath, LOOP_SECONDS } from '../../web/city-motion.js';
import { vehicles, roadProfile, driveSchedule, signalColor, SPEED_LIMIT } from '../../web/vehicles.js';
import { CAR_STYLES } from '../../web/car-models.js';
import { rollingStock } from '../../web/trains.js';
import { trackModels } from '../../web/track-models.js';
import { streetWalkers } from '../../web/walkers.js';

const surf={half:400,N:64,E:new Float32Array(65*65).fill(6)};
const inside=(x,y,m=0)=>Math.max(Math.abs(x),Math.abs(y))<=400-m;
const picker={pick:()=>-1};
const lines=[
  {id:1,sys:'WENHU',pts:[[-397.5,0,15],[-190,3,15],[0,0,15]]},
  {id:2,sys:'WENHU',pts:[[0,0,15],[397.5,0,15]]}
];
const routes=edges=>throughRoutes(edges,inside,true);
assert.equal(routes(lines).length,1);
assert.equal(routes(lines.slice(0,1)).length,0);
for(const edit of [{sys:'TRA'},{pts:[[0,0,17],[397.5,0,17]]},{pts:[[1,0,15],[397.5,0,15]]}])
  assert.equal(routes([lines[0],{...lines[1],...edit}]).length,0);
const stations=[{x:0,y:0,z:15,width:9,length:70,sys:'WENHU'}];
const train=rollingStock({lines,stations,inside,picker});
assert.equal(train.moving,1);
const cable=trackModels({surf,inside,picker,lines:[{sys:'CABLE',pts:[[-398,30,21],[398,30,32]]}]});
assert.ok(cable.moving>1);
const street={c:'primary',w:14,lanes:3,pts:[[-400,20],[400,20]]};
const car=oneway=>vehicles({roads:[{...street,oneway}],surf,inside,picker});
const forward=car('yes'), reverse=car('-1');
assert.ok(forward.cars>0 && forward.buses>0);
assert.equal(car('no').cars,forward.cars*2);
assert.equal(forward.group.children[0].instanceMatrix.array[0],-reverse.group.children[0].instanceMatrix.array[0]);
assert.ok(forward.group.children[0].instanceMatrix.array[0]>0);
assert.deepEqual(roadProfile({H:10,pts:[[0,0,0],[5,0,8],[10,0,4],[15,0,8],[20,0,0]]},surf).map(p=>p[2]),[6,14,14,14,6]);
const people=streetWalkers([{c:'footway',pts:[[-150,55],[150,55]]}],surf,picker,[],null,false);
assert.ok(people.children.length);
const path=routePath([[-400,0,12],[400,0,12]]);
assert.ok(exitBuffer(routePath([[-397.5,0,12],[-395,30,12],[395,30,12],[397.5,0,12]]),inside,1.5)===null);
assert.equal(exitBuffer(path,inside,2),4);
const advance=passage(path,45,19,400,100);
const frames=24*LOOP_SECONDS;
assert.equal(frames,1152);
function sample(i) {
  const t=i/24;
  train.update(t); forward.update(t); cable.update(t); people.userData.update(t,true);
  const result=[advance(t)];
  for(const group of [train.group,forward.group,people]) {
    for(const obj of group.children) if(obj.isInstancedMesh) {
      const a=obj.instanceMatrix.array;
      for(let j=12;j<a.length;j+=16) result.push(a[j],a[j+1],a[j+2]);
    }
  }
  for(const obj of cable.group.children) if(obj.isGroup) result.push(...obj.position.toArray());
  return result;
}
const first=Array.from({length:frames},(_,i)=>sample(i));
let stopped=0;
for(let i=0;i<frames;i++) {
  const a=first[i], b=sample(i+frames);
  assert.equal(a.length,b.length);
  for(let j=0;j<a.length;j++) assert.ok(Math.abs(a[j]-b[j])<.0001,'frame '+i+', value '+j);
  const d=a[0],next=first[(i+1)%frames][0];
  if(Math.abs(d-400)<.001) stopped++;
  assert.ok(Math.abs(next-d)<1.2 || (d>422.5+400 && next< -22.5));
}
assert.ok(stopped>=70);
console.log('City motion OK, 2 × 1152 frames, platform dwell, route gaps, layer heights and one-way lanes');

// Enter on red, wait before the stop line, accelerate on green and clear the cut.
const plan=driveSchedule(240,10,0,[{at:100,offset:0}]);
assert.equal(plan.events.length,1);
assert.equal(signalColor(10,0),2);
assert.equal(signalColor(10,8),0);
assert.equal(plan.position(12),100);
assert.equal(plan.position(16),100);
assert.ok(plan.position(17)>100);
assert.ok(Math.abs(plan.position(plan.duration)-240)<1e-8);
const controlled=vehicles({roads:[street],signals:new Map([[street,[{x:0,y:20,offset:0}]]]),surf,inside,picker});
assert.ok(controlled.controlled>0);
for(const seconds of [0,5,12,15.999,16,33]) {
  controlled.update(seconds);
  const m=controlled.group.children[0].instanceMatrix.array.slice();
  controlled.update(seconds+48);
  assert.deepEqual(controlled.group.children[0].instanceMatrix.array,m);
}

// Long roads keep the posted speed instead of being squeezed into one 48 s loop.
{
  const wide={half:800,N:64,E:new Float32Array(65*65).fill(6)}, within=(x,y,m=0)=>Math.max(Math.abs(x),Math.abs(y))<=800-m;
  for(const [c,kmh] of Object.entries(SPEED_LIMIT)) for(const {id} of CAR_STYLES) {
    const f=vehicles({roads:[{c,w:14,lanes:3,oneway:'yes',pts:[[-800,20],[800,20]]}],surf:wide,inside:within,picker,style:id});
    const x=t=>{ f.update(t); return f.group.children.filter(m=>m.name==='汽車與公車').flatMap(m=>Array.from({length:m.count},(_,i)=>m.instanceMatrix.array[i*16+12])); };
    const a=x(10), b=x(10.5), top=Math.max(...a.map((p,i)=>(b[i]-p)*7.2));
    assert.ok(Math.abs(top-kmh)<.5,`${c} ${id} ${top}`);
    const start=x(3); x(20); assert.deepEqual(x(51),start);
  }
}
console.log('Traffic speed OK, posted limits for every road class and car style, seamless 48 s loop');

// Switching styles at runtime only swaps bodies: same fleet, same places, and no mesh left behind.
{
  const f=vehicles({roads:[{c:'primary',w:14,lanes:3,oneway:'yes',pts:[[-400,20],[400,20]]}],surf,inside,picker});
  const places=()=>{ f.update(9); return f.group.children.filter(m=>m.name==='汽車與公車').flatMap(m=>Array.from({length:m.count},(_,i)=>Math.round(m.instanceMatrix.array[i*16+12]))).sort((a,b)=>a-b); };
  const before=places();
  for(const {id} of [...CAR_STYLES,...CAR_STYLES]) {
    f.dress(id);
    assert.deepEqual(places(),before,id);
    assert.equal(f.group.children.filter(m=>m.name==='汽車與公車').reduce((n,m)=>n+m.count,0),f.cars);
  }
}
console.log('Car style switch OK');
