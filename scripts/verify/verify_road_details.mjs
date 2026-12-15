import assert from 'node:assert/strict';
import { roadDetails } from '../../web/road-details.js';
const surf={half:100,N:20,E:new Float32Array(441).fill(7)};
const roads=[{c:'primary',w:22,pts:[[-90,0],[-20,0],[20,0],[90,0]]},{c:'secondary',w:12,pts:[[0,-90],[0,-20],[0,20],[0,90]]},{c:'primary',w:16,b:1,pts:[[-85,40],[85,40]]},{c:'service',w:4,pts:[[-80,-30],[80,-30]]}];
const made=roadDetails({roads,feats:{},surf,inside:(x,y,m=0)=>Math.abs(x)<=100-m&&Math.abs(y)<=100-m,picker:{pick:()=>-1},lines:[{elevated:false,pts:[[-40,-2,7],[-40,2,7]]}],points:[{kind:'zebra',x:45,y:0},{kind:'signal',x:0,y:8},{kind:'crossing',x:30,y:0}]});
assert.equal(made.group.name,'road-details');
assert.ok(made.counts.lanes>0&&made.counts.curbs>0&&made.counts.sidewalks>0);
assert.ok(made.counts.medians>0&&made.counts.guardrails>0&&made.counts.crossings===1);
assert.equal(made.counts.signals,1);assert.ok(made.counts.railCrossings>0&&made.counts.lamps>0);
for(const mesh of made.group.children)assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
made.update(4,.8);assert.equal(made.group.getObjectByName('road-curbs').visible,false);assert.ok(made.group.getObjectByName('road-light-heads').material.emissiveIntensity>0);
const options={feats:{},surf,inside:(x,y,m=0)=>Math.abs(x)<=100-m&&Math.abs(y)<=100-m,picker:{pick:()=>-1}};
const fittings=roads=>roadDetails({...options,roads});
const straight=fittings([{c:'primary',w:22,pts:[[-90,0],[90,0]]}]);
const seam=fittings([{c:'primary',w:22,pts:[[-90,0],[0,0]]},{c:'primary',w:22,pts:[[0,0],[90,0]]}]);
// Collinear import seams have only two opposing arms, so they retain fittings.
assert.equal(seam.counts.medians,straight.counts.medians);
assert.equal(seam.counts.lanes,straight.counts.lanes);
const internalT=fittings([{c:'primary',w:22,pts:[[-90,0],[0,0],[90,0]]},{c:'secondary',w:5,pts:[[0,0],[0,60]]}]);
// The main road's internal vertex is an at-grade T junction: divider and dashes
// are cleared there, unlike a standalone straight road.
assert.ok(internalT.counts.medians < straight.counts.medians);
assert.ok(internalT.counts.lanes < straight.counts.lanes);
console.log('verify_road_details: ok',made.counts);
const separate=fittings([{c:'primary',w:22,pts:[[-90,0],[0,0],[90,0]]},{c:'secondary',w:5,layer:'1',pts:[[0,0],[0,60]]}]);
assert.equal(separate.counts.medians,straight.counts.medians);
assert.equal(made.signals.size,1);
made.animate(0);
const lit=()=>made.group.children.filter(m=>m.name.startsWith('signal-') && m.material.emissiveIntensity>0 && m.name!=='signal-housing').map(m=>m.name);
assert.deepEqual(lit(),['signal-8-2']);
made.animate(8);
assert.deepEqual(lit(),['signal-8-0']);
