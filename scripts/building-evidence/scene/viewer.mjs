// Instrument the complete viewer only in this throwaway build.
import {readFileSync} from 'node:fs';
import {build} from 'vite';
import config from '../../../vite.config.js';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
function replace(src,key,body) {
  if(src.split(key).length!==2) throw Error('Check viewer anchor '+key);
  return src.replace(key,()=>body);
}
const insert=(src,key,body)=>replace(src,key,body+key);
const hook=read('../viewer-hook.js').split('const evidenceMs')[0];
await build({configFile:false,logLevel:'warn',publicDir:false,base:'./',
  build:{...config.build,outDir:'work/evidence/scene/viewer',rollupOptions:{input:config.build.rollupOptions.input.viewer}},
  plugins:[{name:'complete-scene',enforce:'pre',transform(code,id){
    if(id.endsWith('/scripts/building-evidence/refine.js')){
      const decl='export function ridge(rings,r,rise,count=1) {';
      return replace(code,decl,`
import {optionalPitch} from './cohort/pitch.js';
${decl}
  return optionalPitch(()=>generatePitch(rings,r,rise,count),error=>{
    (window.__pitchSkips??=[]).push({at:[r.cx,r.cy],error});
  });
}
function generatePitch(rings,r,rise,count) {`);
    }
    if(id.endsWith('/web/gen/sources.js')) return replace(code,'|| SRC_BASE;', "|| '/tiles/';");
    if(id.endsWith('/web/rooftops.js')) return insert(code,'b.t || b.lm ||','b.refinement || ');
    if(id.endsWith('/web/main.js')){
      let src=insert(code,'const T_FETCHED =',read('bind.js'));
      src=insert(src,'let bldGeo = buildingGeometry',hook+'\n');
      // Keep normal loading, LOD and placement. Skip unobserved GPU frames.
      const frame='function frame(now) {';
      const render='function renderMain(poster = false, ambient = false) {';
      src=replace(src,frame,frame+' if(window.__still) return;');
      return replace(src,render,render+' if(!window.__expose) return;')+'\n'+read('shoot.js');
    }
  }}]});
