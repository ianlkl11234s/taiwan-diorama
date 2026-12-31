import test from 'node:test';
import assert from 'node:assert/strict';
import {finish} from '../../scripts/building-evidence/cohort/finish.js';
import {bindReviewed} from '../../scripts/building-evidence/cohort/overlay.js';
import {plan} from '../../scripts/building-evidence/support/fit.js';
import {polyArea} from '../../web/gen/geom.js';

function fixture(){
  const host={id:35,src:'ov_osm',h:10,rings:[[[0,0],[10,0],[10,10],[0,10]]]};
  const roof={src:'roof_add',on:0,h:3,rings:[[[1,1],[11,1],[11,9],[9.6,9],[9.6,5],[1,5]]]};
  const tanks=[[4,3,.7,1.7,1,0]];
  const pack={meta:{name:'fixture'},buildings:[host,roof],features:{tanks}};
  const {edit}=plan({i:1,host,roof,tanks});
  const current={data:'a',generator:'b',quality:'c',support:'d'};
  const bundle={frame:'fixture',edits:[edit],...current};
  const tip={original:1,id:host.id,rings:finish(edit)};
  return {edit,pack,current,bundle,tip};
}

test('only shortens convex, slender procedural tips and is idempotent',()=>{
  const {edit}=fixture();
  const copy=structuredClone(edit);
  const result=finish(edit);
  assert.ok(Math.abs(polyArea(result)-36)<1e-6);
  assert.deepEqual(edit,copy);
  assert.deepEqual(finish({...edit,to:result}),result);
  const reverse=finish({...edit,to:[edit.to[0].toReversed()]});
  assert.ok(Math.abs(polyArea(reverse)-36)<1e-6);
});

test('retain slots, broad wings, large losses and unverified tank clearance',()=>{
  const {edit}=fixture();
  for(const points of [
    [[1,1],[10,1],[10,8],[6,8],[6,5],[5.8,5],[5.8,8],[1,8]],
    [[1,1],[10,1],[10,9],[9,9],[9,5],[1,5]],
    [[1,1],[10,1],[10,10],[9.4,10],[9.4,5],[1,5]]
  ]){
    const to=[points];
    assert.equal(finish({...edit,to,from:to}),to);
  }
  assert.equal(finish({...edit,tanks:[]}),edit.to);
});

test('approved replay checks references again and fails closed before any mutation',()=>{
  const {pack,bundle,current,tip}=fixture();
  const bind=bindReviewed(pack,bundle,current,[tip]);
  const before=structuredClone(pack);
  const after=bind(pack);
  assert.deepEqual(after.buildings[1].rings,tip.rings);
  assert.deepEqual(before,pack);
  assert.throws(()=>bind(pack,()=>true),/Unverified/);
  assert.throws(()=>bindReviewed(pack,bundle,current,[{...tip,rings:[]}]),/Invalid tip/);
  assert.throws(()=>bindReviewed(pack,bundle,current,[tip,tip]),/Invalid tip/);
  pack.buildings[0]={...pack.buildings[0]};
  assert.throws(()=>bind(pack),/Replaced/);
});

import {optionalPitch} from '../../scripts/building-evidence/cohort/pitch.js';
test('only the optional pitch handles a missing sweep-line segment',()=>{
  const log=[];
  const segment='Unable to find segment #1515465 [-608, -456] -> [-606, -456] in SweepLine tree.';
  const fail=message=>()=>{throw Error(message)};
  for(const message of [segment,'Unable to complete output ring starting at [0,0]']){
    assert.equal(optionalPitch(fail(message),error=>log.push(error)),null);
    assert.equal(log.at(-1),message);
  }
  assert.throws(()=>optionalPitch(fail('Unable to find segment in evidence'),()=>{}),/evidence/);
  assert.throws(()=>optionalPitch(fail('Unverified correction'),()=>{}),/Unverified/);
});
