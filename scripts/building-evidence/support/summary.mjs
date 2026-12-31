import {readFileSync, writeFileSync, mkdirSync, renameSync} from 'node:fs';
import {createHash} from 'node:crypto';
import pc from 'polygon-clipping';
import {plan,replaySupported} from './fit.js';
import {polyArea} from '../../../web/gen/geom.js';
import {buildingGeometry} from '../../../web/geometry.js';

const root='work/evidence/support/';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const save=(name,data)=>{
  const path=root+name;
  writeFileSync(path+'.tmp',typeof data==='string'?data:JSON.stringify(data)+'\n');
  renameSync(path+'.tmp',path);
};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=name=>sha(readFileSync(new URL(name,import.meta.url)));
const sample=process.argv.slice(2);
const index=sample.length ? {frames:Object.fromEntries(sample.map(k=>[k,null]))} : read(root+'index.json');
const rows=[],decisions=[],bundles=[],reasons={},topology={},equipment={};
mkdirSync(root+'edits',{recursive:true});

// Run the actual geometry builder on a two-object fixture. The sampled terrain
// is flat here to isolate support height, with original plan coordinates.
function height(host,roof,tanks) {
  const features={tanks:tanks.map(t=>t.with(4,1)),bridges:[],elevated:[]};
  const geometry=buildingGeometry([host,{...roof,on:0}],{half:1000,N:1,E:new Float32Array(4)},features);
  const z=geometry.userData.roofZ;
  if (!geometry.attributes.position.array.every(Number.isFinite) || Math.abs(z[1]-z[0]-roof.h)>1e-4)
    throw Error('Geometry check failed');
  geometry.dispose();
  return z[1];
}

for (const [key,tag] of Object.entries(index.frames)) {
  if (!/^f\d{3}$/.test(key)) throw Error('Not a queue frame');
  const run='work/evidence/runs/all/'+key+'/';
  const cp=read(run+'checkpoint.json');
  const expected=sha(sha(readFileSync(run+'checkpoint.json'))+sha(readFileSync(run+'issues.json'))+digest('extract.py'));
  const snapshot=read(root+'raw/'+key+'.json');
  const {data,generator,quality}=cp;
  const version={data,generator,quality,support:digest('fit.js').slice(0,16)};
  if (expected!==snapshot.tag || (tag && tag!==snapshot.tag) || JSON.stringify(cp.site)!==JSON.stringify(snapshot.site) ||
      Object.keys(index.version??{}).some(k=>index.version[k]!==version[k])) throw Error('Stale '+key);
  const edits=[],held={},buildings=[],tanks=[];
  let removed=0;
  for (const row of snapshot.rows) {
    const {i,issue,roof,host}=row;
    const {edit,reason,removed:delta}=plan(row);
    reasons[reason]=(reasons[reason]??0)+1;
    if (reason==='topology') {
      let detail;
      try {
        const parts=pc.intersection(roof.rings,host.rings);
        detail=!parts.length?'empty':parts.length>1?'split':parts[0].length>1?'hole':'source-hole';
      } catch { detail='clip-error'; }
      topology[detail]=(topology[detail]??0)+1;
    }
    if (edit) {
      for (const tank of edit.tanks) {
        const kind=tank[5]?'square':'round';
        equipment[kind]=(equipment[kind]??0)+1;
      }
      if (issue.id!==edit.id || issue.index!==i || issue.after || issue.frame!==key ||
          Math.abs(issue.evidence.excess-delta)>.051) throw Error('Audit mismatch '+key);
      buildings[roof.on]=host;
      buildings[i]=roof;
      tanks.push(...row.tanks);
      edits.push(edit);
      removed+=delta;
    } else held[reason]=(held[reason]??0)+1;
    decisions.push({...issue,reason,basis:'procedural',tanks:row.tanks.length,
      after:edit?{...issue.before,area:polyArea(edit.to)}:null});
  }
  const bundle={...version,frame:key,edits};
  const pack={meta:{name:key},buildings,features:{tanks}};
  const after=replaySupported(pack,bundle,version);
  for (const e of edits) {
    const roof=after.buildings[e.index], host=buildings[e.parent];
    if (height(host,roof,e.tanks)!==height(host,buildings[e.index],e.tanks) ||
        plan({i:e.index,roof,host,tanks:e.tanks}).reason!=='within-tolerance')
      throw Error('Failed replay '+key);
  }
  save('edits/'+key+'.json',bundle);
  bundles.push(bundle);
  rows.push({frame:key,name:cp.site.title,sourceCheck:cp.date,reviewed:snapshot.rows.length,fit:edits.length,held,
    removedM2:+removed.toFixed(5),input:snapshot.tag.slice(0,16)});
}
const lines=data=>data.map(r=>JSON.stringify(r)+'\n').join('');
const summary={...index.version,support:digest('fit.js').slice(0,16),frames:rows.length,
  editedFrames:rows.filter(r=>r.fit).length,reviewed:decisions.length,reasons,topology,equipment,
  hosts:new Set(decisions.filter(r=>r.after).map(r=>r.id)).size,
  removedM2:+rows.reduce((s,r)=>s+r.removedM2,0).toFixed(2)};
if (!sample.length) {
  save('decisions.jsonl',lines(decisions));
  save('overlays.jsonl',lines(bundles));
  save('progress.jsonl',lines(rows));
  save('summary.json',summary);
}
console.log(summary);
