// node scripts/experiments/check-spark-light.js
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createSpark101,duration} from '../../web/spark101.js';

// 正面、背面、被遮住的正面及遠處外牆。中間一棟只擋低處光源。
const tower={cx:0,cy:0};
const blds=[{rect:tower},{},{rings:[[[75,65],[85,65],[85,95],[75,95]]]}];
const geometry=new THREE.BufferGeometry();
geometry.userData.tops=[508,50,143];
const pos=[],norm=[],ids=[];
for(const [x,z,n] of [[160,0,-1],[160,0,1],[160,-160,-1],[470,0,-1]]) {
  for(const [y,dz] of [[10,0],[15,0],[10,2]]) {
    pos.push(x*.001,y*.001,(z+dz)*.001);
    norm.push(n,0,0);
    ids.push(1);
  }
}
for(const [name,list,size] of [['position',pos,3],['normal',norm,3],['aBid',ids,1]])
  geometry.setAttribute(name,new THREE.Float32BufferAttribute(list,size));
geometry.setIndex(ids.map((_,i)=>i));
const {points,tick}=createSpark101(new THREE.Group(),tower,0,geometry,blds);
const [walls,smoke]=points.children;
const response=walls.geometry.getAttribute('response');
assert.equal(walls.geometry.index.count,6);
assert(response.getX(0)>0 && response.getY(0)>0);
assert.equal(response.getX(3)+response.getY(3),0);
assert(response.getX(6)<.01 && response.getY(6)>0);
assert.equal(response.getX(9)+response.getY(9),0);
const state=t=>{
  const part=tick(t),{low,high,time}=smoke.material.uniforms;
  assert.equal(time.value,t);
  return [part,...low.value.toArray(),...high.value.toArray()];
};
for(let i=0;i<duration*24;i++) {
  const t=i/24, a=state(t), b=state(t+duration);
  assert(a.every((x,k)=>Number.isFinite(x) && Math.abs(x-b[k])<1e-6));
}
assert(state(7.64)[1]>state(7.64)[3]);
assert(state(29.99).slice(1).every(x=>x<.001));
const life=smoke.geometry.getAttribute('life');
function alive(t) {
  const active=[];
  for(let i=0;i<life.count;i++) {
    const age=((t-life.getX(i)+duration)%duration)/life.getY(i);
    if(age>0 && age<1) active.push(i);
  }
  return active;
}
for(let t=6;t<=duration;t+=6) {
  const next=alive((t+.01)%duration);
  assert(alive(t-.01).some(i=>next.includes(i)),'換幕時必須留有上一幕殘煙');
}
console.log('Wall orientation, occlusion, distance and 30 s cycle OK');
