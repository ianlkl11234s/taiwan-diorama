import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLights } from '../../web/wonder-lights.js';
import { createSky } from '../../web/wonder-sky.js';
import { createClouds } from '../../web/wonder-clouds.js';

for (const lowPower of [false,true]) {
  const model=new THREE.Group(), camera=new THREE.PerspectiveCamera();
  const context={ model, camera, span:1.6, lowPower, surfaceAt:()=>.026, terrainAt:()=>.009 };
  const options={point:new THREE.Vector3(.1,.22,.13), anchor:new THREE.Vector3(.1,.55,-.2),
    variant:0, yaw:.37, duration:24, amount:1, preset:true };
  const lanterns=createLights(context);
  const paper=model.children.find(m=>m.isInstancedMesh);
  lanterns.render('lantern',14,options);
  assert.equal(paper.count, lowPower?170:480);
  const transforms=paper.instanceMatrix.array.slice();
  lanterns.render('lantern',23,options);
  lanterns.render('lantern',14,options);
  assert.deepEqual(paper.instanceMatrix.array,transforms);
  lanterns.release(options.point,22,options);
  lanterns.endShow();
  const single=t=>{
    lanterns.render('lantern',22+t,{...options,preset:false});
    const matrix=new THREE.Matrix4();
    paper.getMatrixAt(0,matrix);
    return {height:matrix.elements[13], opacity:paper.geometry.attributes.tint.getW(0)};
  };
  const mid=single(11), high=single(15), last=single(17.8);
  assert.equal(paper.count,1);
  assert.ok(mid.height<high.height && high.height<last.height);
  assert.ok(mid.opacity>.99 && high.opacity<.6 && last.opacity<.01);
  single(18);
  assert.equal(paper.count,0);
  lanterns.dispose();

  const sky=createSky(context);
  for (const kind of ['moon','moonlight','meteor','aurora']) {
    const sample=()=>{
      sky.render(kind,16.9,options);
      model.updateMatrixWorld(true);
      const state=[];
      model.traverseVisible(o=>{
        state.push(...o.matrixWorld.elements);
        if(o.instanceMatrix) state.push(...o.instanceMatrix.array.slice(0,o.count*16));
      });
      assert.ok(state.length>32 && state.every(Number.isFinite));
      return state;
    };
    camera.position.set(0,2,4);
    const before=sample();
    camera.position.set(4,2,0);
    camera.lookAt(model.position);
    assert.deepEqual(sample(),before);
    sky.clear();
  }
  sky.dispose();
  const clouds=createClouds(context);
  clouds.render('cloud',10,options);
  const p=model.getObjectByName('wonder-clouds').geometry.attributes.position;
  for(let i=0;i<p.count;i++) assert.ok(p.getY(i)>.009 && p.getY(i)<.050);
  clouds.dispose();
  assert.equal(model.children.length,0);
}
console.log('Wonders OK: lighting tiers, flight fade, rewind, world anchoring, fog heights and disposal');
