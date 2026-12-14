import assert from 'node:assert/strict';
import * as THREE from 'three';
import { crowdVisibility } from '../../web/crowd-visibility.js';

function legacyUsed(camera,world,count,routes,coords) {
  const groups=new Map(),point=new THREE.Vector3();
  const add=(key,id,position)=>{
    let group=groups.get(key);
    if(!group) groups.set(key,group={box:new THREE.Box3(),ids:[]});
    group.box.expandByPoint(position); group.ids.push(id);
  };
  let start=0;
  for(const {route,sections,offsets} of routes) {
    const size=sections*offsets.length,end=Math.min(count,start+size),box=new THREE.Box3();
    for(const {x,y,h} of route) box.expandByPoint(point.set(x,h+1.37,-y));
    const key=Math.floor(box.min.x/128)*64+Math.floor(box.min.z/128);
    let group=groups.get(key);
    if(!group) groups.set(key,group={box:new THREE.Box3(),ids:[]});
    group.box.union(box);
    for(let i=start;i<end;i++) group.ids.push(i);
    start+=size;
  }
  for(let i=start;i<count;i++) {
    point.fromArray(coords,3*i);
    add(Math.floor(point.x/128)*64+Math.floor(point.z/128),i,point);
  }
  const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(world));
  return [...groups.values()].reduce((used,{box,ids})=>used+(frustum.intersectsBox(box.expandByScalar(2))?ids.length:0),0);
}

const count=12000,geometry=new THREE.BufferGeometry(),coords=new Float32Array(count*3),routes=[];
let cursor=0;
for(let line=0;line<24;line++) {
  const route=[];
  for(let i=0;i<81;i++) route.push({x:-1020+i*8,y:430+line*24+Math.sin(i*.21+line)*8,h:0});
  const sections=20,offsets=[0,.25,.5,.75],size=sections*offsets.length;
  routes.push({route,sections,offsets});
  for(let i=0;i<size;i++,cursor++) coords.set([route[i%route.length].x,1.37,-route[i%route.length].y],cursor*3);
}
for(;cursor<count;cursor++) coords.set([-1050+(cursor%180)*5,1.37,-1050+(Math.floor(cursor/180)%100)*5],cursor*3);
geometry.setAttribute('position',new THREE.BufferAttribute(coords,3));
const visibility=crowdVisibility(geometry,count);
visibility.rebuild(count,routes,coords);
const world=new THREE.Matrix4();
const views=[['plaza',[-770,95,-820],[-770,0,-760]],['north-edge',[-980,70,-610],[-900,0,-690]],['district',[-480,280,-1320],[-760,0,-700]]];
const results=[];
for(const [name,position,target] of views) {
  const camera=new THREE.PerspectiveCamera(38,16/9,1,2200);
  camera.position.fromArray(position); camera.lookAt(...target); camera.updateMatrixWorld();
  const legacy=legacyUsed(camera,world,count,routes,coords);
  const start=performance.now(),rewritten=visibility.update(camera,world),ms=performance.now()-start;
  const {used,...stats}=visibility.stats(),submitted=[...geometry.index.array.subarray(0,used)],unique=new Set(submitted).size;
  if(unique!==used || submitted.some(id=>id>=count)) throw new Error(`${name}: index ID integrity failed`);
  const idleStart=performance.now(),idleRewrite=visibility.update(camera,world),idleMs=performance.now()-idleStart;
  assert(!idleRewrite && used<legacy);
  results.push({name,legacy,used,saved:legacy-used,hidden:count-used,rewritten,ms:+ms.toFixed(3),idleRewrite,idleMs:+idleMs.toFixed(3),...stats});
}
console.table(results);

// 更新部分 index 時模擬 GPU 仍保留未覆蓋的前段；以逐點投影獨立檢查移動期間可見者。
const gpu=new Uint32Array(geometry.index.array);
const camera=new THREE.PerspectiveCamera(38,16/9,1,2200);
const view=new THREE.Matrix4(), clip=new THREE.Frustum(), point=new THREE.Vector3();
let writes=0;
for(let frame=0;frame<100;frame++) {
  const a=frame*.012;
  camera.position.set(-770+260*Math.sin(a),170+frame,-820+160*Math.cos(a));
  camera.lookAt(-770,0,-760);
  camera.updateMatrixWorld();
  const rewritten=visibility.update(camera,world,frame<99);
  if(rewritten) {
    writes++;
    for(const {start,count:n} of geometry.index.updateRanges)
      gpu.set(geometry.index.array.subarray(start,start+n),start);
  }
  const ids=new Set(gpu.subarray(0,geometry.drawRange.count));
  assert.equal(ids.size,geometry.drawRange.count);
  clip.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  let first=0;
  for(const {route,sections,offsets} of routes) {
    const end=first+sections*offsets.length;
    if(route.some(p=>clip.containsPoint(point.set(p.x,p.h+1.37,-p.y)))) {
      for(let i=first;i<end;i++) assert(ids.has(i),'漏掉可見路線');
    }
    first=end;
  }
  for(let i=first;i<count;i++) {
    if(clip.containsPoint(point.fromArray(coords,i*3))) assert(ids.has(i),'漏掉可見點');
  }
}
assert(writes<100);
console.log({frames:100,writes});
