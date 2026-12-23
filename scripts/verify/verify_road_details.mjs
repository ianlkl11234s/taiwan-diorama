import assert from 'node:assert/strict';
import { overlaps, roadDetails } from '../../web/road-details.js';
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
// A kerb never lies across another road's carriageway at a crossing.
const cross=fittings([{c:'primary',w:20,pts:[[-90,0],[90,0]]},{c:'primary',w:20,pts:[[0,-90],[0,90]]}]);
for(const name of ['road-curbs','road-sidewalks','road-medians']) {
  const mesh=cross.group.getObjectByName(name), e=mesh.instanceMatrix.array;
  for(let i=0;i<mesh.count;i++) {
    const x=e[i*16+12]*1000, y=e[i*16+14]*1000, alongX=Math.abs(e[i*16])>Math.abs(e[i*16+2]);
    assert.ok(Math.abs(alongX?x:y)>10-.8,name+' lies on the crossing road');
  }
}
// Yellow paint only splits opposing traffic.
const oneway=fittings([{c:'primary',w:14,oneway:'yes',lanes:3,pts:[[-90,0],[90,0]]}]), twoway=fittings([{c:'secondary',w:10,pts:[[-90,0],[90,0]]}]);
assert.ok(oneway.group.getObjectByName('road-lanes')&&!oneway.group.getObjectByName('road-centre-lines'));
assert.ok(twoway.group.getObjectByName('road-centre-lines')&&!twoway.group.getObjectByName('road-lanes'));
// A signal mapped at the junction centre keeps both poles, off either carriageway.
const corner=roadDetails({...options,roads:[{c:'primary',w:20,pts:[[-90,0],[0,0],[90,0]]},{c:'primary',w:20,pts:[[0,-90],[0,0],[0,90]]}],points:[{kind:'signal',x:0,y:0}]});
const housing=corner.group.getObjectByName('signal-housing');
assert.equal(housing.count,2);
const posts=corner.group.children.filter(m=>m.isInstancedMesh).flatMap(m=>[...Array(m.count).keys()].map(i=>m.instanceMatrix.array.slice(i*16,i*16+16))).filter(e=>Math.abs(e[5]-.0048)<1e-6);
assert.equal(posts.length,2);
for(const e of posts) assert.ok(Math.abs(e[12])>.0101&&Math.abs(e[14])>.0101);

// Paving on uneven ground: no part of the verge may stand above the slab it is under.
{
  const N=100, half=100, E=new Float32Array((N+1)*(N+1));
  for(let i=0;i<=N;i++) for(let j=0;j<=N;j++) { const y=half-i*2; E[i*(N+1)+j]=Math.abs(y)<5?5:5.9+.25*Math.sin(j*1.7); }
  const bumpy={half,N,E}, out=roadDetails({roads:[{c:'primary',w:10,pts:[[-80,0],[80,0]]}],feats:{},surf:bumpy,inside:(x,y,m=0)=>Math.abs(x)<=100-m&&Math.abs(y)<=100-m,picker:{pick:()=>-1}});
  const mesh=out.group.getObjectByName('road-sidewalks'); let buried=0,checked=0;
  const m=mesh.matrixWorld.clone(), v=mesh.position.clone(), {surfaceHeight}=await import('../../web/geometry.js');
  for(let i=0;i<mesh.count;i++) { mesh.getMatrixAt(i,m); for(const a of [-.45,0,.45]) for(const b of [-.45,0,.45]) { v.set(a,.5,b).applyMatrix4(m).multiplyScalar(1000); checked++; if(surfaceHeight(bumpy,v.x,-v.z)>v.y+.03) buried++; } }
  assert(checked>200 && buried<=checked*.02,`${buried} of ${checked} paving samples are under the verge`);
}
assert(overlaps({ p: [0, 0], angle: 0, half: 6 }, { p: [2, 3], angle: 1.2, half: 6 }) && !overlaps({ p: [0, 0], angle: 0, half: 6 }, { p: [9, 0], angle: 0, half: 6 }), '疊在一起的斑馬線要認得出來');
