// Cross-check the reviewed files on the actual Worker dependencies. The browser
// already tested full batches. Here verify that the public adapter reconstructs
// the same approved rings and handles an unrelated index shift.
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import assert from 'node:assert/strict';
import {bindReviewed} from './overlay.js';
import {polyArea} from '../../../web/gen/geom.js';
const root='work/evidence/';
const read=name=>JSON.parse(readFileSync(root+name,'utf8'));
const rows=name=>readFileSync(root+name,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
const version=read('cohort/results.json').version;
assert.deepEqual(version,read('finish/results.json').version);
const excluded=new Map();
for(const row of rows('cohort/progress.jsonl')){
  for(const item of row.results){
    if(item.status!=='reviewed') excluded.set(row.frame+'-'+item.original,item.id);
  }
}
const targets=new Map();
const withheld=[];
for(const {frame,targets:tips} of rows('finish/reviewed.jsonl')){
  const approved=tips.filter(t=>{
    const key=frame+'-'+t.original;
    if(!excluded.has(key)) return true;
    assert.equal(excluded.get(key),t.id);
    withheld.push(key);
    return false;
  });
  if(approved.length) targets.set(frame,approved);
}
const out=[],seen=new Set();
let removed=0,tipArea=0,tips=0;
for(const bundle of rows('cohort/reviewed.jsonl')){
  const {frame,edits}=bundle;
  const raw=read('support/raw/'+frame+'.json');
  const buildings=Array.from({length:Math.max(...edits.map(e=>e.index))+1},()=>({}));
  const tanks=[];
  for(const e of edits){
    const row=raw.rows.find(r=>r.i===e.index);
    assert.ok(!excluded.has(frame+'-'+e.index));
    assert.equal(row.host.id,e.id);
    assert.ok(!seen.has(e.id));
    seen.add(e.id);
    buildings[e.index]=row.roof;
    buildings[e.parent]=row.host;
    tanks.push(...row.tanks);
  }
  const pack={meta:{name:frame},buildings,features:{tanks}};
  const finish=targets.get(frame)??[];
  const apply=bindReviewed(pack,bundle,version,finish);
  targets.delete(frame);
  buildings.unshift({});
  for(const e of edits) buildings[e.index+1].on++;
  for(const t of tanks) t[4]++;
  const before=structuredClone(pack);
  const after=apply(pack);
  assert.deepEqual(pack,before);
  for(const e of edits){
    const roof=after.buildings[e.index+1];
    const tip=finish.find(t=>t.original===e.index);
    // JSON serializes -0 as 0. Normalize that single case without tolerating drift.
    const normalized=roof.rings.map(r=>r.map(p=>p.map(v=>Object.is(v,-0)?0:v)));
    assert.deepEqual(normalized,tip?.rings??e.to);
    removed+=polyArea(e.from)-polyArea(roof.rings);
    if(tip){
      tipArea+=polyArea(e.to)-polyArea(roof.rings);
      tips++;
    }
  }
  out.push({bundle,targets:finish});
}
assert.equal(targets.size,0);
const results={frames:out.length,hosts:seen.size,tips,withheld,removedM2:+removed.toFixed(3),tipM2:+tipArea.toFixed(3)};
const path=root+'cohort/overlay.jsonl';
writeFileSync(path+'.tmp',out.map(r=>JSON.stringify(r)+'\n').join(''));
renameSync(path+'.tmp',path);
writeFileSync(root+'cohort/assembly.json',JSON.stringify(results)+'\n');
console.log(results);
