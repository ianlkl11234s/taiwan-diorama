// Recreate only previously reviewed inputs from Worker dependencies.
import {readFileSync} from 'node:fs';
import {plan} from '../support/fit.js';
import {finish} from '../cohort/finish.js';
import {polyArea} from '../../../web/gen/geom.js';

const requests=JSON.parse(readFileSync(0,'utf8'));
const results=[];
for(const {rows,frame,current,expected,tips} of requests){
  const edits=[],targets=[],approved=[];
  for(const row of rows.sort((a,b)=>a.i-b.i)){
    const {edit}=plan(row);
    const review=expected[row.i];
    if(!edit || edit.id!==review?.id) throw Error('Review mismatch '+frame+'-'+row.i);
    edits.push(edit);
    if(review.status!=='reviewed') continue;
    approved.push(edit);
    if(tips.includes(row.i)){
      const rings=finish(edit);
      if(rings===edit.to) throw Error('No tip '+frame+'-'+row.i);
      targets.push({original:row.i,id:edit.id,rings,removed:polyArea(edit.to)-polyArea(rings)});
    }
  }
  const screened={...current,frame,edits};
  const row={bundle:{...screened,edits:approved},targets};
  results.push({screened,row});
}
console.log(JSON.stringify(results));
