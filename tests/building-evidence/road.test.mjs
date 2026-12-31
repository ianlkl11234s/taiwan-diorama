import test from 'node:test';
import assert from 'node:assert/strict';
import {groundRoad,interiorMetres} from '../../scripts/building-evidence/release/road.js';

test('centreline excludes courtyards, tangents and segments along an edge',()=>{
  const rings=[[[0,0],[10,0],[10,10],[0,10]],[[3,3],[3,7],[7,7],[7,3]]];
  for(const [a,b,m] of [
    [[-5,5],[15,5],6],[[3,5],[7,5],0],[[0,0],[10,0],0],[[0,3],[10,3],6],
    [[-5,-5],[0,0],0],[[0,0],[10,10],Math.sqrt(2)*6],[[1,1],[1,1],0],
    [[1,1],[2,1],1],[[5,5],[5,9],2]
  ]){
    for(const [start,end] of [[a,b],[b,a]]){
      assert.ok(Math.abs(interiorMetres(start,end,rings)-m)<1e-7);
    }
  }
});
test('ground roads do not include known grade separations',()=>{
  const road={highway:'unclassified'};
  assert.ok(groundRoad(road));
  assert.ok(groundRoad({...road,bridge:'no',tunnel:'no',layer:'0'}));
  for(const tags of [{area:'yes'},{layer:'-1'},{bridge:'yes'},{indoor:'yes'},
    {highway:'steps'},{location:'underground'},{tunnel:'building_passage'}]){
    assert.equal(groundRoad({...road,...tags}),false);
  }
});

import {profile,classify} from '../../scripts/building-evidence/release/road.js';

const square=[[[0,0],[10,0],[10,10],[0,10]]];

test('road profiles are invariant to centreline direction and join adjacent segments',()=>{
  for(const [pts,shape,inside] of [
    [[[-5,5],[3,5],[3,5],[3,8],[12,8]],'crossing',13],
    [[[5,5],[12,5]],'endpoint',5],
    [[[5,5],[6,5]],'inside',1],
    [[[5,5],[12,5],[12,8],[5,8]],'multiple',10],
    [[[0,5],[10,5]],'crossing',10]
  ]){
    const hit=profile(pts,square);
    assert.equal(hit.shape,shape);
    assert.equal(hit.length_m,inside);
    assert.deepEqual(profile(pts.toReversed(),square),hit);
    assert.ok(hit.upper_m>=hit.depth_m && hit.upper_m-hit.depth_m<=.052);
  }
  assert.equal(profile([[0,0],[10,0]],square),null);
  assert.equal(profile([[2,2],[2,2]],square),null);
  const courtyard=[...square,[[3,3],[7,3],[7,7],[3,7]]];
  const gap=profile([[-2,5],[12,5]],courtyard);
  assert.equal(gap.runs,2);
  assert.equal(gap.length_m,6);
});

test('depth separates long grazes from true penetrations without approving changes',()=>{
  const edge=profile([[-20,.1],[24,.1]],square);
  const unknown=profile([[-20,.24],[24,.24]],square);
  const deep=profile([[-20,.32],[24,.32]],square);
  const entry=profile([[-1,2],[3,2]],square);
  assert.equal(classify([]),'none');
  assert.equal(classify([edge]),'edge');
  assert.equal(classify([edge,unknown]),'borderline');
  assert.equal(classify([deep,edge]),'crossing');
  assert.equal(classify([entry,deep]),'mixed');
});
