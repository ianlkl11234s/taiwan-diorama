// Replay every approved source dependency and negative controls, without
// copying identifying outlines into tests. Uses the local reviewed cache.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {bindApproved} from './approved.js';
import ledger from './approved.json' with {type:'json'};

const dir='work/evidence/';
const cache=existsSync(dir+'cohort/overlay.jsonl');
const raw=dir+(cache?'support':'scene/restored')+'/raw/';
const overlay=readFileSync(dir+(cache?'cohort':'scene/restored')+'/overlay.jsonl','utf8')
  .trim().split('\n').map(r=>JSON.parse(r));
let count=0;
for(const [key,lon,lat,size_m,approved] of ledger){
  const {bundle,targets}=overlay.find(r=>r.bundle.frame===key);
  const {rows}=JSON.parse(readFileSync(raw+key+'.json','utf8'));
  const list=[], tanks=[],meta={center:{lon,lat},size_m};
  // Reindex the selected pairs, retaining ownership. This exercises the
  // runtime lookup independently of the earlier worker's array order.
  for(const {index} of bundle.edits){
    const r=rows.find(q=>q.i===index);
    const on=list.push(r.host)-1;
    const i=list.push({...r.roof,on})-1;
    tanks.push(...r.tanks.map(t=>t.with(4,i)));
  }
  const original=structuredClone(list);
  const apply=bindApproved(meta,list);
  const result=await apply(list,{tanks});
  assert.equal(result?.indices.length,approved.length,key);
  for(const [j,e] of bundle.edits.entries()){
    const target=targets.find(t=>t.original===e.index);
    assert.equal(JSON.stringify(result.buildings[2*j+1].rings),JSON.stringify(target?.rings??e.to));
    assert.equal(result.buildings[2*j],list[2*j]);
    count++;
  }
  assert.equal(await apply(list,{tanks:[]}),null);
  assert.equal(await apply(list,{tanks},()=>true),null);
  assert.equal(await apply(list.with(0,{...list[0]}),{tanks}),null);
  assert.equal(await apply(list.with(1,{...list[1]}),{tanks}),null);
  assert.equal(await apply(list,{tanks:tanks.slice(1)}),null);
  assert.deepEqual(list,original);
  list[0].manual=true;
  assert.equal(await apply(list,{tanks}),null);
}
assert.equal(count,429);
console.log(ledger.length,'frames',count,'roofs replayed');
