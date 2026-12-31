// Isolate the project's campus substitution on candidate dependencies. This
// screens for conflicts, it does not authorize application to the final scene.
import {readFileSync,writeFileSync} from 'node:fs';
import {tmerc} from '../../../web/gen/geom.js';
import {loadCampuses,settleCampus} from '../../../web/campuses.js';
import {applyHouses} from '../../../web/settlements.js';
import {link} from './link.js';

const base='work/evidence/support/';
const read=name=>JSON.parse(readFileSync(base+name,'utf8'));
const current=read('summary.json');
const counts={}, decisions=[];
let affected=0;
for(const key of Object.keys(read('index.json').frames)){
  const {site,rows}=read('raw/'+key+'.json');
  const bundle=read('edits/'+key+'.json');
  if (!bundle.edits.length) continue;
  const half=site.size_m/2,project=tmerc(site.lon,site.lat).fwd;
  const areas=await loadCampuses({project,half});
  if (areas.length) affected++;
  const pack={meta:{name:key},buildings:[],features:{tanks:[]}};
  const candidates=[];
  for (const edit of bundle.edits) {
    const {roof,host,tanks}=rows.find(r=>r.i===edit.index);
    // Rebase the compact fixture's indices, preserving all geometric checks.
    const parent=pack.buildings.push(host)-1;
    const index=pack.buildings.push({...roof,on:parent})-1;
    pack.features.tanks.push(...tanks.map(t=>t.with(4,index)));
    const local={...edit,index,parent,tanks:edit.tanks.map(t=>t.with(4,index))};
    const resolve=link(pack,{...bundle,edits:[local]},current);
    candidates.push({edit,host,before:JSON.stringify(host),roof:pack.buildings[index],resolve});
  }
  if (areas.length) {
    const plan=settleCampus(areas,pack.buildings,{half,inside:(x,y)=>Math.max(Math.abs(x),Math.abs(y))<half-.5});
    applyHouses(pack.buildings,pack.features,plan);
    pack.features.tanks=pack.features.tanks.filter(t=>!pack.buildings[t[4]].hip);
  }
  for(const {edit,host,before,roof,resolve} of candidates) {
    let status='unchanged';
    if (!pack.buildings.includes(host)) status='host-replaced';
    else if (!pack.buildings.includes(roof)) status='roof-replaced';
    else {
      const {tint,...rest}=host;
      if (JSON.stringify(host)!==before)
        status=JSON.stringify(rest)===before?'host-tint-only':'host-edited';
      if (status!=='host-edited') resolve(pack);
    }
    counts[status]=(counts[status]??0)+1;
    decisions.push({frame:key,index:edit.index,id:edit.id,areas:areas.map(a=>a.id),status});
  }
}
if(decisions.length!==current.reasons.fit) throw Error('Inconsistent inventory');
const summary={framesWithCampus:affected,rows:decisions.length,counts};
writeFileSync(base+'campus.json',JSON.stringify(summary)+'\n');
writeFileSync(base+'campus.jsonl',decisions.map(r=>JSON.stringify(r)+'\n').join(''));
console.log(summary);
