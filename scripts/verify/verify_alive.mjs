import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createAlive, windowRhythm } from '../../web/alive.js';
import { BuildingPicker, HeightGrid } from '../../web/geometry.js';

// 直接讀版本庫內附包，測試落點、飛行淨高和重播。不以測試物件取代視覺驗收。
function setup(name) {
  const read = f => readFileSync(new URL('../../data/packs/'+name+'/'+f, import.meta.url));
  const meta = JSON.parse(read('meta.json')), blds = JSON.parse(read('buildings.json'));
  const bytes = read('height.f32');
  const grid = new HeightGrid(meta,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const ground = (x,y) => grid.bicubic(x,y);
  const half = meta.size_m/2;
  const picker = new BuildingPicker(blds);
  const tops = blds.map((b,i)=>ground(...picker.centers.subarray(2*i,2*i+2))+b.h);
  return { half, blds, tops, ground, picker, tanks:JSON.parse(read('features.json')).tanks,
    inside:(x,y)=>Math.max(Math.abs(x),Math.abs(y)) < half, reserved:()=>false,
    windDir:{value:new THREE.Vector2(.83,.557)}, windAmp:{value:1} };
}

assert.deepEqual(windowRhythm(24),windowRhythm(0));
assert.ok(windowRhythm(20).x > windowRhythm(0).x && windowRhythm(0).x > windowRhythm(2).x);
assert.ok(windowRhythm(0).x > windowRhythm(0).y && windowRhythm(2).z > windowRhythm(2).x);
for (let i=0;i<=1152;i++) {
  const h = i/48;
  assert.ok(windowRhythm(h).distanceTo(windowRhythm(h-1/48)) < .025);
}
let birds = 0, steam = 0;
for (const name of ['jiufen','xiangshan-xinyi','sun-moon-lake','tamsui-estuary']) {
  const context = setup(name);
  assert.equal(createAlive({...context,reserved:()=>true}),null);
  const life = createAlive(context);
  if (!life) continue;
  const { group, route, site } = life;
  const plume = group.getObjectByName('steam'), flock = group.getObjectByName('flock');
  assert.ok(group.children.length <= 2);
  if (site) {
    const i = context.picker.pick(site.x,site.y,0);
    assert.ok(i >= 0 && context.blds[i].h <= 9);
    assert.equal(site.z,context.tops[i]);
    steam++;
  }
  if (route) {
    birds++;
    life.seek(20,1,0); assert.equal(flock.visible,false);
    life.seek(20,0,1); assert.equal(flock.visible,false);
    assert.equal(flock.geometry.index.count/3,60);
  }
  function pose(t) {
    life.seek(t,0,0);
    assert.ok(!plume?.visible || !flock?.visible);
    return [flock?.visible, plume?.visible, flock?.material.opacity, plume?.material.uniforms.uPower.value,
      flock?.visible ? [...flock.geometry.attributes.position.array] : null];
  }
  let last = pose(0);
  for (let f = 0; f <= 1152; f++) {
    const t = f/24, state = pose(t);
    assert.deepEqual(state,pose(t));
    const replay = pose(t+48);
    assert.deepEqual(state.slice(0,2),replay.slice(0,2));
    if (flock) {
      assert.ok(Math.abs(last[2]-state[2]) < .05);
      assert.ok(Math.abs(state[2]-replay[2]) < 1e-10);
    }
    if (plume) assert.ok(Math.abs(last[3]-state[3]) < .004);
    if (state[0]) {
      for (let i=0; i<state[4].length; i+=3) {
        const x=state[4][i], y=-state[4][i+2], z=state[4][i+1];
        assert.ok(context.inside(x,y));
        assert.ok(z > context.ground(x,y)+18);
        const j = context.picker.pick(x,y,0);
        assert.ok(j < 0 || z > context.tops[j]+18);
        assert.ok(Math.abs(x-replay[4][i]) < .0001);
      }
    }
    last = state;
  }
  assert.deepEqual(pose(0),pose(48));
  assert.deepEqual(pose(38),pose(38));
  if (route) assert.ok(pose(21)[0]);
  if (site) assert.ok(pose(38)[1]);
  const count = group.children.length;
  let freed = 0;
  for (const child of group.children) for (const resource of [child.geometry,child.material]) {
    resource.addEventListener('dispose',()=>freed++);
  }
  new THREE.Group().add(group);
  life.dispose();
  assert.equal(freed,2*count);
  assert.equal(group.children.length,0);
  assert.equal(group.parent,null);
  console.log(name,{flock:Boolean(route),steam:Boolean(site)});
}
assert.ok(birds && steam);
console.log('48 s × 24 fps, 2 cycles, clearance, fades, disposal and night schedules OK');
