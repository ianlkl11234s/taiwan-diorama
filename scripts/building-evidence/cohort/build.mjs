// Compile an isolated browser entry. Never write into web/ or the lab build.
import {readFileSync} from 'node:fs';
import {build} from 'vite';
import config from '../../../vite.config.js';
const read = name => readFileSync(new URL(name,import.meta.url),'utf8');

function offset(source, marker) {
  const i=source.indexOf(marker);
  if(i<0 || source.lastIndexOf(marker)!==i) throw Error('Check application anchor '+marker);
  return i;
}
function replace(source,marker,value) {
  offset(source,marker);
  return source.replace(marker,()=>value);
}
function instrument(source) {
  const section=(a,b)=>source.slice(offset(source,a),offset(source,b));
  const hook=read('../viewer-hook.js');
  const entry=read('pass.js');
  const prefix=section('const genPack = GEN ?', 'const T_FETCHED =');
  const settle=section('const T_FETCHED =','const canvas = ') +
    section('const reviewed = blds.filter','let bldGeo = buildingGeometry');
  const after=hook.slice(offset(hook,'const evidenceStart'),offset(hook,'const evidenceMs'));
  return replace(source,'function frame(now) {','function frame(now) { if(window.__still) return;')+
    replace(replace(entry,'// WORKER_PACK',prefix),'// SETTLE',settle+after);
}
await build({configFile:false,logLevel:'warn',publicDir:false,base:'./',
  build:{...config.build,outDir:'work/evidence/cohort/viewer',rollupOptions:{input:config.build.rollupOptions.input.viewer}},
  plugins:[{name:'building-cohort',enforce:'pre',transform(code,id){
    if(id.endsWith('/scripts/building-evidence/refine.js'))
      return replace(code,'export function ridge(rings,r,rise,count=1) {',`
import {optionalPitch} from './support/guard.js';
export function ridge(rings,r,rise,count=1) {
  return optionalPitch(()=>generatePitch(rings,r,rise,count),error=>{
    window.__pitchSkips.push({at:[r.cx,r.cy],error});
  });
}
function generatePitch(rings,r,rise,count) {`);
    if(id.endsWith('/web/gen/sources.js')) return replace(code,'|| SRC_BASE;', "|| '/tiles/';");
    if(id.endsWith('/web/rooftops.js'))
      return replace(code,'if (b.t || b.lm ||','if (b.refinement || b.t || b.lm ||');
    if(id.endsWith('/web/main.js')) return instrument(code);
  }}]});
