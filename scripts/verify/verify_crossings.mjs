import assert from 'node:assert/strict';
import { roadDetails } from '../../web/road-details.js';
import { pedestrianCrossings } from '../../web/crossings.js';
import { signalColor, vehicles } from '../../web/vehicles.js';

const surf={half:100,N:16,E:new Float32Array(17*17).fill(4)};
const inside=(x,y,m=0)=>Math.max(Math.abs(x),Math.abs(y))+m<=100;
const picker={pick:()=>-1};
const road={c:'residential',w:6,pts:[[-100,0],[100,0]]};
const points=[{kind:'signal',x:5,y:0},{kind:'zebra',x:0,y:0}];
function candidates(extra={}) {
  return roadDetails({roads:[road],surf,inside,picker,points,...extra}).crossings;
}
const marks=candidates();
assert.equal(marks.length,1);
for(const opts of [
  {points:points.slice(1)}, {roads:[{...road,w:20}]}, {roads:[{...road,layer:1}]},
  {lines:[{pts:[[0,-50],[0,50]]}]}, {inside:(x,y)=>y<3},
  {water:[{rings:[[[-2,-2],[2,-2],[2,2],[-2,2]]]}]},
  {picker:{pick:(x,y)=>y>2?0:-1}},
]) assert.equal(candidates(opts).length,0);
const fleet=vehicles({roads:[road],surf,inside,picker});
assert.ok(fleet.cars>=2);
assert.equal(fleet.clear(marks[0],7.5),false);
assert.equal(pedestrianCrossings({candidates:marks,clear:fleet.clear}).plan.length,0);
assert.equal(pedestrianCrossings({candidates:marks,clear:()=>true,lowPower:true}).plan.length,0);
for(const signalOffset of [0,8]) {
  const crossing=pedestrianCrossings({candidates:[{...marks[0],signalOffset}],clear:()=>true});
  const [batch]=crossing.plan;
  assert.equal(batch.people,2);
  const body=crossing.group.children[0];
  function pose(i) {
    crossing.update(i/24);
    return Array.from(body.instanceMatrix.array);
  }
  for(let i=0;i<1152;i++) {
    const a=pose(i);
    assert.deepEqual(a,pose(i+1152));
    for (const j of [0,16]) if (a[j+13]>0 && Math.abs(a[j+14])<.003) {
      assert.equal(signalColor(i/24,signalOffset),2);
      assert.ok(Math.abs(a[12]-a[28])>.0008);
    }
  }
}
console.log('Crossings OK: 2 x 1152 frames per signal offset, opposing traffic, exclusions and eco');
