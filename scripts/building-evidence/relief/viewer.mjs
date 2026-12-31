import {readFileSync} from 'node:fs';
import {build} from 'vite';
import config from '../../../vite.config.js';

function patch(src,anchor,value) {
  if(src.split(anchor).length!==2) throw Error('Check viewer anchor '+anchor);
  return src.replace(anchor,()=>value);
}
const hook=readFileSync(new URL('shoot.js',import.meta.url),'utf8');
await build({configFile:false,logLevel:'warn',publicDir:false,base:'./',
  build:{...config.build,outDir:'work/evidence/relief/review-viewer',rollupOptions:{input:config.build.rollupOptions.input.viewer}},
  plugins:[{name:'relief-comparison',enforce:'pre',transform(code,id){
    if(id.endsWith('/web/gen/sources.js')) return patch(code,'|| SRC_BASE;', "|| '/tiles/';");
    if(id.endsWith('/web/geometry.js')){
      code=patch(code,'if (b.lm && LANDMARK_BUILDERS[b.lm])','if (b.evidenceBuilder || (b.lm && LANDMARK_BUILDERS[b.lm]))');
      const k='if (b.min_h > 0) zb =',lm='LANDMARK_BUILDERS[b.lm](sol, b, bid';
      code=patch(code,k,'if(b.evidenceBottom!=null) zb=b.evidenceBottom; '+k);
      return patch(code,lm,'(b.evidenceBuilder ?? LANDMARK_BUILDERS[b.lm])(sol, b, bid');
    }
    if(id.endsWith('/web/main.js')){
      const frame='function frame(now) {',render='function renderMain(poster = false, ambient = false) {';
      code=patch(code,frame,frame+' if(window.__still) return;');
      return patch(code,render,render+' if(!window.__expose) return;')+'\n'+hook;
    }
  }}]});
