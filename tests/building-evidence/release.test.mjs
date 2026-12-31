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
test('fingerprint ignores owner reindexing but binds geometry, heights and equipment',async()=>{
  const e={source:'test',id:12,base:[[[1,2]]],from:[],hostH:9,h:3,tanks:[[1,2,3,4,5,1]]};
  const hash=await fingerprint(e,[]);
  assert.equal(hash,await fingerprint({...e,tanks:[[1,2,3,4,8,1]]},[]));
  for(const other of [{source:'x'},{hostH:10},{base:[]},{tanks:[[1,2,3,4,5,0]]},{id:13},{h:4}])
    assert.notEqual(hash,await fingerprint({...e,...other},[]));
  assert.notEqual(hash,await fingerprint(e,[[[1,2]]]));
});
