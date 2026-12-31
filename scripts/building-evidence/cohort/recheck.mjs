// Follow-up pass. Recreate both batches from the original Worker data. Bind to
// the same support checks and show the difference from the first city pass.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {build} from 'vite';
import config from '../../../vite.config.js';
import {finish} from './finish.js';
import {polyArea} from '../../../web/gen/geom.js';
const dir='work/evidence/finish';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const rows=readFileSync('work/evidence/support/screened.jsonl','utf8').trim().split('\n').map(JSON.parse);
const targets={};
for(const bundle of rows){
  for(const e of bundle.edits){
    const after=finish(e);
    if(after!==e.to) (targets[bundle.frame]??=[]).push({
      original:e.index,id:e.id,rings:after,removed:polyArea(e.to)-polyArea(after)
    });
  }
}
mkdirSync(dir,{recursive:true});
writeFileSync(dir+'/targets.json',JSON.stringify(targets)+'\n');
if(process.argv.includes('--plan')) process.exit(0);

function change(text,marker,replacement){
  if(text.split(marker).length!==2) throw Error('Check anchor '+marker);
  return text.replace(marker,()=>replacement);
}
function instrument(source) {
  const part=(text,a,b)=>{
    for(const token of [a,b]) if(text.split(token).length!==2) throw Error('Check '+token);
    return text.slice(text.indexOf(a),text.indexOf(b));
  };
  const settle=part(source,'const T_FETCHED =','const canvas = ')+
    part(source,'const reviewed = blds.filter','let bldGeo = buildingGeometry')+
    part(read('../viewer-hook.js'),'const evidenceStart','const evidenceMs');
  let body=change(read('pass.js'),'// WORKER_PACK',part(source,'const genPack = GEN ?', 'const T_FETCHED ='));
  body=change(body,'// SETTLE',settle);
  body=change(body,'const pair=[assemble(blds),assemble(next)];',`
    const final=next.slice();
    for(const {original,index} of active){
      const edit=bundle.edits.find(e=>e.index===original);
      const rings=finishTip(edit);
      const wanted=bundle.targets.find(t=>t.original===original);
      if(JSON.stringify(rings)!==JSON.stringify(wanted?.rings??edit.to)) throw Error('Plan drift');
      final[index]={...next[index],rings};
    }
    const pair=[assemble(next),assemble(final)];`);
  body=change(body,'const {from,base}=bundle.edits.find(e=>e.index===original);',`
    const from=bundle.edits.find(e=>e.index===original).to;
    const base=final[index].rings;`);
  body=change(body,'89.9,13','89.9,11');
  return change(source,'function frame(now) {','function frame(now) { if(window.__still) return;')+
    "\nimport {finish as finishTip} from '../scripts/building-evidence/cohort/finish.js';\n"+body;
}

await build({configFile:false,logLevel:'warn',publicDir:false,base:'./',
  build:{...config.build,outDir:dir+'/viewer',rollupOptions:{input:config.build.rollupOptions.input.viewer}},
  plugins:[{name:'building-recheck',enforce:'pre',transform(code,id){
    if(id.endsWith('/web/gen/sources.js')) return change(code,'|| SRC_BASE;', "|| '/tiles/';");
    if(id.endsWith('/web/rooftops.js')) return change(code,'if (b.t || b.lm ||','if (b.refinement || b.t || b.lm ||');
    if(id.endsWith('/scripts/building-evidence/refine.js')){
      const guard=read('build.mjs').split('return replace(code,\'export function ridge')[1].split('`')[1];
      return change(code,'export function ridge(rings,r,rise,count=1) {',guard);
    }
    if(id.endsWith('/web/main.js')) return instrument(code);
  }}]});
