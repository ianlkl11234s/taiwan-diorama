import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveConflict} from '../../scripts/building-evidence/scene/conflict.js';

const rect=(x,y,w,h)=>[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]];
const edit={base:rect(0,0,9,8),from:rect(0,0,10,8),to:rect(0,0,9,8),
  id:101,index:4,tanks:[[4,4,.7,1,4,0]]};
const other={src:'tc114',id:102,rings:rect(8.996,0,11,8)};
const run=(o=other,a=edit)=>resolveConflict(a,o,[16,19],[10,20]);

test('clear residual collision in three dimensions without touching neighbour or attachment',()=>{
  const original=structuredClone([edit,other]);
  const r=run();
  assert.equal(r.reason,'candidate');
  assert.equal(r.vertical,3);
  assert.ok(r.initial>.03 && r.initial<.04);
  assert.equal(r.remaining,0);
  assert.deepEqual([edit,other],original);
});

test('preserve a crossing at separated levels, large residual and uncertain heights',()=>{
  assert.equal(resolveConflict(edit,other,[16,19],[10,15]).reason,'insufficient-overlap');
  assert.equal(run({...other,rings:rect(8,0,11,8)}).reason,'large-residual');
  for(const attrs of [{src:'ov_est'},{lm:true},{on:0},{min_h:3},{id:edit.id}])
    assert.equal(run({...other,...attrs}).reason,'uncertain-neighbour');
});

test('reject even small cuts under equipment',()=>{
  assert.equal(run(other,{...edit,tanks:[[7.8,4,.8,1,4,0]]}).reason,'clearance');
});

import {bevel} from '../../scripts/building-evidence/scene/bevel.js';
import {polyArea} from '../../web/gen/geom.js';

test('a new acute spur is beveled inside the original, not a preexisting point or a tank',()=>{
  const shape=[[[0,0],[8,0],[8,3],[7.4,3],[8.2,3.5],[7.4,3.6],[8,8],[0,8]]];
  const example={...edit,from:rect(0,0,9,9),to:shape};
  const reduced=bevel(example,shape);
  assert.ok(polyArea(reduced)<polyArea(shape));
  assert.ok(polyArea(reduced)>.98*polyArea(shape));
  assert.equal(bevel({...example,from:shape},shape),shape);
  assert.equal(bevel({...example,tanks:[[7.6,3.4,.8,1,4,0]]},shape),shape);
  assert.equal(bevel(example,rect(0,0,8,8))[0].length,4);
});
