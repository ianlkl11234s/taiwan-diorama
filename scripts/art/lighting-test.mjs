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
