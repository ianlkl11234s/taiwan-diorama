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
  // The camera samples the actual printed instance, including after a rewind.
  lanterns.clear();
  const wish={...options,wish:'一路平安'};
  const follow=t=>{
    const pos=lanterns.render('lantern',t,wish).clone();
    const matrix=new THREE.Matrix4();
    paper.getMatrixAt(paper.count-1,matrix);
    assert.ok(pos.distanceTo(new THREE.Vector3().setFromMatrixPosition(matrix))<1e-6);
    return pos;
  };
  const first=follow(6);
  const windy=lanterns.render('lantern',6,{...wish,windAngle:90,windSpeed:3,liftSpeed:1.5}).clone();
  assert.ok(windy.z>first.z && windy.y>first.y);
  assert.ok(follow(10).y>first.y);
  assert.deepEqual(follow(6),first);
  lanterns.endShow();
  assert.equal(lanterns.render('lantern',0,{...options,preset:false}),null);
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
  for(const starDensity of [0,1,2]) {
    sky.render('moonlight',10,{...options,starDensity});
    const stars=model.getObjectByProperty('isPoints',true);
    assert.equal(stars.geometry.drawRange.count,(lowPower?140:420)*starDensity);
  }
  sky.dispose();
  const clouds=createClouds(context);
  clouds.render('cloud',10,options);
  const p=model.getObjectByName('wonder-clouds').geometry.attributes.position;
  for(let i=0;i<p.count;i++) assert.ok(p.getY(i)>.009 && p.getY(i)<.050);
  const u=model.getObjectByName('wonder-clouds').material.uniforms;
  for (const cloudMode of [0,1,2]) {
    clouds.clear();
    const cloud={...options,cloudMode,coverage:.55,dissolve:1.5,cloudSpeed:0,cloudHeight:65,cloudWind:90};
    clouds.render('cloud',5,cloud);
    assert.equal(u.uMode.value,cloudMode);
    assert.equal(u.uCoverage.value,.55);
    assert.equal(u.uDissolve.value,1.5);
    assert.equal(u.uCloudHeight.value,.065);
    assert.ok(Math.abs(u.uWind.value.y-1)<1e-6);
    assert.equal(u.uPhase.value,0);
    assert.equal(u.uTime.value,5);
    clouds.render('cloud',5,{...cloud,cloudSpeed:2});
    assert.equal(u.uPhase.value,0);
    clouds.render('cloud',7,{...cloud,cloudSpeed:2});
    assert.equal(u.uPhase.value,4);
  }
  clouds.dispose();
  assert.equal(model.children.length,0);
}
console.log('Wonders OK: lighting tiers, flight fade, wish tracking, cloud controls, rewind, world anchoring, fog heights and disposal');
