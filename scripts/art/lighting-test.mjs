import assert from 'node:assert/strict';
import {profile, poolMap, arcadeFrames} from '../../web/lighting-study.js';
import {localLamps} from '../../web/plaza-lights.js';
import {Solids} from '../../web/geometry.js';
import {arcadeWall} from '../../web/arcade.js';
import {BufferAttribute} from 'three';

const row=(x,p)=>({geometry:{type:'Point',coordinates:[x,0]},properties:p});
const fixtures=localLamps(new Map([[0,[
  row(0,{height_m:'9',lamp_type:'LED燈',power_w:'140',n_lamps:166}),
  row(4,{height_m:0,power_w:235}),row(8,{led:'True',power_w:'10'}),
  row(10,{height_m:6,led:'False',power_w:'70'}),
]]]),{fwd:(x,y)=>[x,y]},50);
assert.deepEqual(fixtures,[[0,0,2,9,140],[4,0,1],[8,0,1,0,10],[10,0,1,6,0]]);
assert.equal(profile(fixtures[0])[0],0);
assert.equal(profile(fixtures[2])[0],2);
assert.equal(profile([0,0,2,1,140])[0],2);
assert.deepEqual(profile([0,0,1,1000,9000]),profile([0,0,1]));
const spine={pts:[[-38,0],[38,0]],c:'primary',w:14};
const lighting=(roads,points=[fixtures[0]])=>poolMap({fixtures:points,fills:[[30,30,'entrance'],[-30,-30,'walk']],fallback:[]},roads,50,101).image.data;
const map=lighting([spine]);
const value=(x,y,c=0)=>map[4*((50+y)*101+50+x)+c];
assert(value(0,0)>value(10,0) && value(10,0)>value(0,10));
assert.equal(value(0,22),0);
assert(value(30,30,3)>0 && value(-30,-30,2)>0);
assert.equal(value(30,30,2),0);
assert.deepEqual(map,lighting([spine],[fixtures[0],fixtures[0]]));
assert.deepEqual(lighting([]),lighting([{...spine,b:1}]));
console.log('Lighting profiles, intensity bounds, road alignment, channel isolation and overlap passed.');

const sol=new Solids(), p=[0,0], q=[10,0];
const arcade={p,q,depth:3,head:3,units:2,floor:0,trackLighting:true};
arcadeWall(sol,p,q,-.6,10,arcade,4,10,0);
const geo=sol.geometry();
const face={p,nx:0,ny:-1,tx:1,ty:0,mx:5,my:0};
const tags=new Int8Array(sol.vLen);
tags.fill(1,4,8);
geo.setAttribute('aShop',new BufferAttribute(tags,1));
const project={inv:()=>[120,23]};
arcadeFrames(geo,{info:[{arcade,face,unit:5,units:2}]},project);
const a=geo.attributes.aArcade;
assert.equal(a.getW(0),0); // Upper storeys are untouched.
assert(a.getW(4)<0 && a.getW(4)===a.getW(sol.vLen-1));
assert.equal(a.getX(5),512);
assert.equal(a.getY(4),1024);
assert.equal(a.getY(10),0);
assert.equal(a.getZ(6),1024);
assert.equal(a.getZ(12),0);
assert.equal(geo.userData.litArcades.bays,2);
console.log('Recessed shop, floor, soffit and column coordinates passed.');

const farm={rings:[[[0,0],[6,0],[6,10],[0,10]]]};
const inferred={fixtures:[],fills:[],fallback:[[10,0,1],[240,0,1]]};
const sparse=poolMap(inferred,[],500,500,[farm]);
assert.equal(sparse.userData.reduced,1);
assert.equal(poolMap({...inferred,fixtures:[[240,30,1]]},[],500,500,[farm]).userData.reduced,0);
assert.equal(poolMap(inferred,[],500,500,Array(300).fill(farm)).userData.reduced,0);
console.log('Sparse-road attenuation only affects inferred lighting without inventory.');

const {shadowed,lightWalls,shopMask}=await import('../../web/light-masks.js');
const {businessKind,shopAt,bayCode}=await import('../../web/shop-lighting.js');
const {roadDetails}=await import('../../web/road-details.js');
assert.deepEqual(['商旅','小吃','全家','早餐店','商場','醫院','茶'].map(name=>businessKind({name,poi:'med'})),[4,2,3,5,1,6,0]);
assert.equal(businessKind({kind:'office'}),8);
const box=(x,y,x1,y1)=>[[x,y],[x1,y],[x1,y1],[x,y1]];
const building={rings:[box(-6,0,6,6),box(-2,1,2,5)],lightCode:498,
  arcade:{p:[-6,0],q:[6,0],units:2,span:[0,10]}};
const shield={rings:[box(1,-4,6,-2)]};
const walls=lightWalls([building,shield,{...farm,min_h:8}],16,32);
assert.equal(walls[18*32+16],0); // Courtyard and elevated parts.
assert.equal(walls[18*32+20],1);
assert(shadowed(walls,32,19,15,19,10));
assert(!shadowed(walls,32,12,15,12,10));
const mask=shopMask([{face:{...face,p:[-6,0],road:true,L:12},units:2,id:0,arcade:true}],[building,shield],16,32);
const read=(x,y)=>mask.image.data.slice(((y+16)*32+x+16)*4,((y+16)*32+x+17)*4);
assert.equal(mask.userData.sources,2);
for(const x of [-3,3]){
  const [lo,hi,strength]=read(x,-1);
  assert(strength>160);
  assert.equal(hi*256+lo,shopAt(building,x,-1));
  assert.equal(hi*256+lo,bayCode(498,x>0?1:0));
}
assert(!read(3,-5)[2] && read(-3,-5)[2]>0);
assert(!read(3,1)[2] && read(3,1)[3]===255);
mask.dispose();
console.log('Footprints, courtyards, walls, light direction and sign/pavement circuits passed.');

const post={x:10,y:6,h:9,weight:1,channel:0};
const fitted=roadDetails({surf:{half:50,N:20,E:new Float32Array(441).fill(1)},roads:[spine],
  lightPlan:{posts:[post,post,{...post,x:-20,y:0},{...post,y:21,h:3,channel:3}]}});
assert.equal(fitted.counts.lamps,2);
const head=fitted.group.getObjectByName('road-light-heads');
const mast=fitted.group.getObjectByName('road-poles');
const coord=(m,i)=>Math.round(1000*m.instanceMatrix.array[i]*100)/100;
assert.deepEqual([12,13,14].map(i=>coord(head,i)),[10,10,-6]);
assert(-coord(mast,14)>7);
assert.equal(head.geometry.attributes.aLamp.getX(1),3);
fitted.update(.2,0,.13);
assert.equal(head.material.userData.shopping.value,.13);
assert.equal(head.material.emissiveIntensity,0);
console.log('Cantilever, mast clearance, head alignment, duplicate rejection and blackout passed.');

const deck=new Solids();
deck.sweep([[0,0,9],[30,0,9],[60,0,9],[90,0,9]],12,1.5,65000,0,0,undefined,-.5);
const bridge=deck.geometry();
arcadeFrames(bridge,null,project);
const tops=[];
for(let i=0;i<bridge.attributes.aH.count;i++){
  if(bridge.attributes.aH.getX(i)===-.5)tops.push([bridge.attributes.aArcade.getY(i)/32,bridge.attributes.aArcade.getZ(i)/32]);
}
assert.deepEqual(tops.slice(0,4),[[0,-6],[30,-6],[30,6],[0,6]]);
assert.deepEqual(tops[4],[30,-6]);
assert.deepEqual(tops[8],[24,-6]);
console.log('Elevated carriageway coordinates continue across segments independently of the ground.');
