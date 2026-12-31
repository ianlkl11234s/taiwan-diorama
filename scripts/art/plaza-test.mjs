import assert from 'node:assert/strict';
import { localLamps, plazaLights } from '../../web/plaza-lights.js';

const pt = (x,y,properties={}) => ({geometry:{type:'Point',coordinates:[x,y]},properties});
const data = new Map([
  [1,[pt(0,0,{height_m:'3'}),pt(0,0,{n_lamps:2}),pt(80,10)]],
  [2,[pt(5,1),pt(-60,0),pt(12,5,{height_m:'4.0'}),pt(-240,0)]],
]);
const clip = [[-20,-20],[60,-20],[60,20],[-20,20]];
const lamps = localLamps(data,{fwd:(x,y)=>[x,y]},100,clip);
assert.deepEqual(lamps,[[0,0,2],[5,1,1],[12,5,0,4,0]]);
const roads=[{c:'footway',pts:[[-70,0],[70,0]]}];
const scene = {blds:[],pois:[],roads,landuse:[],inside:()=>true,dry:()=>true,blocked:()=>false,green:()=>false};
assert.deepEqual(plazaLights(scene).fills,[]);
const shop = {cat:'comm',x:0,y:0};
const district={...scene,pois:[shop]};
assert(plazaLights(district).fills.length>0);
assert.equal(plazaLights({...district,roads:[{...roads[0],b:1}]}).fills.length,0);
for(const opt of [{dry:()=>false},{inside:()=>false},{blocked:()=>true},{green:()=>true}])
  assert.equal(plazaLights({...district,...opt}).fills.length,0);
const plan=plazaLights({...district,lamps});
assert(plan.covered(0,1,10));
assert(!plan.covered(90,12,30));
assert(plan.fills.every(([x,y])=>!plan.covered(x,y,10)));
assert.deepEqual(plazaLights({...district,lamps}).fills,plan.fills);
const square=[[-30,-30],[-30,30],[30,30],[30,-30]];
const mall={...scene,roads:[],blds:[{poi:'comm',rings:[square]}]};
const outside = plazaLights(mall).fills;
assert(outside.length>5 && outside.every(([x,y,k])=>k==='entrance' && Math.max(Math.abs(x),Math.abs(y))===35));
assert.equal(outside.length,plazaLights({...mall,blds:[{kind:'retail',rings:[square.slice().reverse()]}]}).fills.length);
assert(plazaLights({...district,landuse:[{c:'paved',k:'square',rings:[square]}],pois:[{...shop,x:30}]}).fills.some(p=>p[2]==='square'));
console.log('Pass: tile overlap, clip, multi-bulb poles, fallback, masks, shops and plaza spacing');

const {roadDetails}=await import('../../web/road-details.js');
const test={surf:{half:100,N:20,E:new Float32Array(441).fill(7)},roads:[{c:'service',w:6,pts:[[-80,0],[80,0]]}],
  lightPlan:{fills:[[5,0,'walk'],[10,26,'square']], fixtures:[[11,26,0],[70,30,0]]}};
const fittings=roadDetails(test);
assert.equal(fittings.counts.lamps,2);
const heads=fittings.group.getObjectByName('road-light-heads');
assert(heads.instanceMatrix.array.every(Number.isFinite));
fittings.update(1.71,1);
assert.equal(heads.visible,false);
fittings.update(.35,1);
assert(heads.visible && heads.material.emissiveIntensity>0);
assert.equal(roadDetails({...test,lowPower:true}).counts.lamps,0);
console.log('Pass: close-view fixtures exclude driving lanes, omit duplicates and respect LOD.');
