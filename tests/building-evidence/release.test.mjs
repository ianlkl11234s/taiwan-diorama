import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindApproved,selectFrame} from '../../scripts/building-evidence/release/approved.js';
import {fingerprint} from '../../scripts/building-evidence/release/identity.js';
import ledger from '../../scripts/building-evidence/release/approved.json' with {type:'json'};

const docs=name=>readFileSync(new URL('../../docs/building-evidence/'+name,import.meta.url),'utf8');
test('only reviewed frames and host IDs, with no isolated trials',()=>{
  const approved=new Map(docs('scene-progress.jsonl').trim().split('\n').map(line=>{
    const {frame,roofs}=JSON.parse(line);
    return [frame,roofs];
  }));
  const hold=JSON.parse(docs('scene-conflicts.json'));
  assert.equal(ledger.length,188);
  assert.equal(ledger.flatMap(r=>r[4]).length,429);
  for(const [frame,lon,lat,size_m,rows] of ledger){
    assert.equal(selectFrame({center:{lon,lat},size_m})[0],frame);
    const list=approved.get(frame);
    assert.deepEqual(rows.map(r=>r[0]).sort(),list.map(r=>r[1]).sort());
    for(const [index] of list)assert.ok(!hold[frame+'-'+index]);
    assert.equal(new Set(rows.map(r=>r[1])).size,rows.length);
    for(const [,hash,tip] of rows){
      assert.match(hash,/^[a-f0-9]{64}$/);
      assert.ok(tip===0 || tip===1);
    }
  }
});
test('ignore clipped, moved and incomplete inputs',async()=>{
  const [,lon,lat,size_m]=ledger[0];
  const meta={center:{lon,lat},size_m};
  for(const m of [null,{...meta,clip:{ring:[]}}, {...meta,size_m:size_m+1},
      {...meta,center:{lon:lon+.00001,lat}},{...meta,center:{lon:String(lon),lat}}])
    assert.equal(bindApproved(m,[]),null);
  const resolve=bindApproved(meta,[]);
  assert.equal(await resolve([],{}),null);
  assert.equal(await resolve([],{tanks:[]}),null);
});
test('free frames trim only unsupported procedural edges with protected equipment',async()=>{
  const meta={center:{lon:121,lat:24},size_m:860};
  const list=[{id:147,src:'osm',h:8,rings:[[[0,0],[20,0],[20,20],[0,20]]]},
    {src:'roof_add',on:0,h:3,rings:[[[10,4],[21,4],[21,14],[10,14]]]}];
  const resolve=bindApproved(meta,list);
  const features={tanks:[[14,9,1,2,1,0]]};
  const fit=await resolve(list,features);
  assert.equal(Math.max(...fit.buildings[1].rings[0].map(p=>p[0])),20);
  assert.equal(list[1].rings[0][1][0],21);
  assert.equal(await resolve(list,features,()=>true),null);
  assert.equal(await resolve(list,{tanks:[]}),null);
  list[0].manual=true;
  assert.equal(await resolve(list,features),null);
});
test('fingerprint ignores owner reindexing but binds geometry, heights and equipment',async()=>{
  const e={source:'test',id:12,base:[[[1,2]]],from:[],hostH:9,h:3,tanks:[[1,2,3,4,5,1]]};
  const hash=await fingerprint(e,[]);
  assert.equal(hash,await fingerprint({...e,tanks:[[1,2,3,4,8,1]]},[]));
  for(const other of [{source:'x'},{hostH:10},{base:[]},{tanks:[[1,2,3,4,5,0]]},{id:13},{h:4}])
    assert.notEqual(hash,await fingerprint({...e,...other},[]));
  assert.notEqual(hash,await fingerprint(e,[[[1,2]]]));
});
