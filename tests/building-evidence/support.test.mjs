import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,replaySupported,supported} from '../../scripts/building-evidence/support/fit.js';
import {polyArea} from '../../web/gen/geom.js';

const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const fixture=()=>({
  i:1,host:{src:'ov_osm',id:12,h:9,rings:[rect(0,0,12,12)]},
  roof:{src:'roof_add',on:0,h:3,rings:[rect(1,2,12,8)]},
  tanks:[[4,4,.9,1.8,1,1],[9,8,.8,2,1,0]],children:false
});
const current={data:'data',generator:'gen',quality:'audit',support:'support'};

test('trim remains inside base and supports both attachments; replay does not mutate input',()=>{
  const row=fixture(),{host,roof,tanks}=row;
  const base={meta:{name:'sample'},buildings:[host,roof],features:{tanks}};
  const {edit,removed}=plan(row);
  assert.equal(removed,8);
  const bundle={...current,frame:'sample',edits:[edit]};
  const next=replaySupported(base,bundle,current);
  assert.equal(next.features,base.features);
  assert.equal(next.buildings[0],host);
  assert.deepEqual(row,fixture());
  assert.equal(polyArea(next.buildings[1].rings),88);
  assert.equal(plan({...row,roof:next.buildings[1]}).reason,'within-tolerance');
  assert.throws(()=>replaySupported(next,bundle,current));
});

test('circle, rotated square, holes, malformed and multiple attachments',()=>{
  const area=[rect(0,0,10,10),rect(5,5,2,2)];
  const fits=(x,y,square)=>supported(area,[[x,y,1,2,1,square]],1);
  assert.equal(fits(1.3,3,0),true);
  assert.equal(fits(1.3,3,1),false);
  assert.equal(fits(4,6,0),false);
  assert.equal(fits(6,6,0),false);
  assert.equal(fits(3,3,2),false);
  assert.equal(supported(area,[[3,3,NaN,2,1,0]],1),false);
  const row=fixture();
  row.tanks[1][0]=11.5;
  assert.equal(plan(row).reason,'new-clearance');
  row.tanks[1][0]=12.9;
  assert.equal(plan(row).reason,'original-clearance');
  assert.equal(plan({...row,tanks:[]}).reason,'no-equipment');
});

test('preserve manual, reserved, nested, missing, disconnected and small structures',()=>{
  const row=fixture();
  for (const key of ['lm','review','special','hip','school','tone','low','wall','manual','refinement']) {
    for (const side of ['host','roof'])
      assert.equal(plan({...row,[side]:{...row[side],[key]:true}}).reason,'protected');
  }
  assert.equal(plan(row,()=>true).reason,'reserved');
  assert.equal(plan({...row,children:true}).reason,'nested');
  assert.equal(plan({...row,host:null}).reason,'missing-parent');
  row.host.rings=[rect(0,0,6,12)];
  assert.equal(plan(row).reason,'area');
  row.host.rings=[[[0,0],[4,0],[4,11],[7,11],[7,0],[12,0],[12,12],[0,12]]];
  assert.equal(plan(row).reason,'topology');
});

test('reject stale, forged, remapped or duplicate edits as a unit',()=>{
  const row=fixture();
  const pack={meta:{name:'sample'},buildings:[row.host,row.roof],features:{tanks:row.tanks}};
  const {edit}=plan(row);
  const bundle={...current,frame:'sample',edits:[edit]};
  for(const k of [...Object.keys(current),'frame'])
    assert.throws(()=>replaySupported(pack,{...bundle,[k]:'other'},current));
  for(const k of Object.keys(edit))
    assert.throws(()=>replaySupported(pack,{...bundle,edits:[{...edit,[k]:null}]},current));
  assert.throws(()=>replaySupported(pack,{...bundle,edits:[edit,edit]},current));
  assert.throws(()=>replaySupported(pack,bundle,current,()=>true));
  row.tanks[0][0]+=.1;
  assert.throws(()=>replaySupported(pack,bundle,current));
  assert.deepEqual(row.roof,fixture().roof);
});

import {link} from '../../scripts/building-evidence/support/link.js';

test('viewer accepts index-only remapping and rejects copied replacements, road edits and reservations',()=>{
  const row=fixture();
  const pack={meta:{name:'sample'},buildings:[row.host,row.roof],features:{tanks:row.tanks}};
  const bundle={...current,frame:'sample',edits:[plan(row).edit]};
  const resolve=link(pack,bundle,current);
  pack.buildings.unshift({id:42});
  row.roof.on=1;
  row.tanks.forEach(t=>t[4]=2);
  assert.deepEqual(resolve(pack),[{index:2,rings:bundle.edits[0].to}]);
  assert.throws(()=>resolve(pack,()=>true),/reserved/);
  row.host.rings[0][0][0]+=.5;
  assert.throws(()=>resolve(pack),/Unverified/);
  row.host.rings[0][0][0]-=.5;
  pack.buildings[1]=structuredClone(row.host);
  assert.throws(()=>resolve(pack),/Replaced/);
});

import {optionalPitch} from '../../scripts/building-evidence/support/guard.js';

test('an incomplete pitch is discarded as a unit; unrelated errors still fail',()=>{
  const log=[],report=message=>log.push(message);
  assert.equal(optionalPitch(()=>42,report),42);
  assert.equal(optionalPitch(()=>{throw Error('Unable to complete output ring starting at [1,2]');},report),null);
  assert.equal(log.length,1);
  assert.throws(()=>optionalPitch(()=>{throw Error('Invalid source');},report),/Invalid source/);
});
