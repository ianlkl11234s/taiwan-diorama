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
