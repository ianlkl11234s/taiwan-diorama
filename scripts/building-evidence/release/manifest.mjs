import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {fingerprint} from './identity.js';
import {finish} from '../cohort/finish.js';
import {plan} from '../support/fit.js';

const dir='work/evidence/',doc='docs/building-evidence/';
const lines=file=>readFileSync(file,'utf8').trim().split('\n').map(r=>JSON.parse(r));
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const cache=existsSync(dir+'cohort/overlay.jsonl');
const reviews=new Map(lines(doc+'scene-progress.jsonl').map(r=>[r.frame,r]));
const holds=read(doc+'scene-conflicts.json');
const entries=[];
for(const {bundle,targets} of lines(dir+(cache?'cohort':'scene/restored')+'/overlay.jsonl')){
  const {frame,edits}=bundle;
  const {site}=read(dir+(cache?'runs/all/'+frame+'/checkpoint':'scene/restored/'+frame)+'.json');
  const {rows}=read(dir+(cache?'support':'scene/restored')+'/raw/'+frame+'.json');
  const list=reviews.get(frame).roofs;
  if(!edits.length || edits.length!==list.length) throw Error('Wrong frame '+frame);
  const approved=[];
  for(const e of edits){
    if(!list.some(([i,id])=>i===e.index && id===e.id) || holds[frame+'-'+e.index])
      throw Error('Not on approved list '+frame);
    const {edit}=plan(rows.find(r=>r.i===e.index));
    if(JSON.stringify(edit)!==JSON.stringify(e)) throw Error('Changed dependencies '+frame);
    const target=targets.find(t=>t.original===e.index);
    const rings=target?finish(edit):edit.to;
    if(target && JSON.stringify(rings)!==JSON.stringify(target.rings)) throw Error('End treatment '+frame);
    approved.push([edit.id,await fingerprint(edit,rings),Number(!!target)]);
  }
  entries.push([frame,site.lon,site.lat,site.size_m,approved]);
}
if(entries.length!==188 || entries.flatMap(x=>x[4]).length!==429) throw Error('Incomplete ledger');
writeFileSync(new URL('approved.json',import.meta.url),'[\n'+entries.map(x=>JSON.stringify(x)).join(',\n')+'\n]\n');
