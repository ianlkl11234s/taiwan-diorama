// No viewer, no network. Complement whole-scene frame measurements with a
// repeatable, single-threaded comparison of create() and the resulting meshes.
import {writeFileSync} from 'node:fs';
import {Box3} from 'three';
import {sites as existing} from '../../web/places/landmarks.js';
import {makeSite} from '../../web/places/landmark-studio/kit.js';
import sites from '../../web/places/landmark-studio/sites.json' with {type:'json'};

function measure(site) {
  const timings=[];
  let metrics;
  for(let i=0;i<12;i++){
    const start=performance.now();
    const {group}=site.create({night:true});
    const elapsed=performance.now()-start;
    if(i>=3)timings.push(+elapsed.toFixed(3));
    const materials=new Set();
    let meshes=0,triangles=0;
    group.traverse(o=>{
      if(!o.isMesh)return;
      meshes++;
      triangles+=(o.geometry.index||o.geometry.attributes.position).count/3;
      materials.add(o.material);
      o.geometry.dispose();
    });
    for(const m of materials)m.dispose();
    const box=new Box3().setFromObject(group);
    metrics={meshes,triangles,materials:materials.size,heightM:+(box.max.y-box.min.y).toFixed(2)};
  }
  timings.sort((a,b)=>a-b);
  return {...metrics,medianMs:timings[4],samplesMs:timings};
}

const result={};
for(const [id,row] of Object.entries(sites)){
  const {default:build}=await import('../../web/places/landmark-studio/models/'+id+'.js');
  result[id]={before:row.refine?measure(existing[id]):null,after:measure(makeSite(row,build))};
}
writeFileSync('docs/landmark-studio/generation.json',JSON.stringify(result,null,2)+'\n');
console.log('Measured',Object.keys(result).length,'site factories on',process.version);
