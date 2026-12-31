// Separate Vite output for comparing the original lab After with this pass.
// Only Playwright requests for this viewer and its assets are intercepted.
import {readFileSync} from 'node:fs';
import {build} from 'vite';
import config from '../../../vite.config.js';

function inject(src,anchor,text) {
  if (src.split(anchor).length!==2) throw Error('Review anchor: '+anchor);
  return src.replace(anchor,text);
}

const begin=`
import {link as linkSupport} from '../scripts/building-evidence/support/link.js';
const {bundle,current:supportVersion,apply}=window.parent.__support;
const resolveSupport=linkSupport({meta,buildings:blds,features:feats},bundle,supportVersion);
`;
const support=`
const [{index,rings:supportedRings}]=resolveSupport({meta,buildings:blds,features:feats},
  (x,y)=>placePlan?.covers(x,y));
const focus=blds[index], [tx,ty]=bundle.edits[0].tanks[0];
if (apply) focus.rings=supportedRings;
window.__proof={index,rings:focus.rings,host:blds[focus.on].id,tanks:feats.tanks.filter(t=>t[4]===index)};
`;
const hook=readFileSync(new URL('../viewer-hook.js',import.meta.url),'utf8');
const withPass=inject(hook,'const evidenceMs',support+'\nconst evidenceMs');
const focused=inject(withPass,'d.setCamera(az,el,distance*KS,[0,groundM(0,0)*.001+(distance>5?-.10:.05)*KS,0]);',
  'controls.minDistance=.02; d.setCamera(az,el,distance*.001,[tx*.001,bldGeo.userData.roofZ[index]*.001,-ty*.001]);');
await build({configFile:false,logLevel:'warn',publicDir:false,base:'./',
  build:{...config.build,outDir:'work/evidence/support/viewer',rollupOptions:{input:config.build.rollupOptions.input.viewer}},
  plugins:[{name:'support-preview',enforce:'pre',transform(code,id){
    if(id.endsWith('/scripts/building-evidence/refine.js')) {
      // Isolate only the optional generated roof. No fallback for overlay checks.
      const guarded=inject(code,'export function ridge(rings,r,rise,count=1) {',`
import {optionalPitch} from './support/guard.js';
export function ridge(rings,r,rise,count=1) {
  return optionalPitch(()=>generatePitch(rings,r,rise,count),error=>{
    (window.__pitchSkips??=[]).push({at:[r.cx,r.cy],error});
  });
}
function generatePitch(rings,r,rise,count) {`);
      return guarded;
    }
    if(id.endsWith('/web/gen/sources.js'))
      return inject(code,'|| SRC_BASE;', "|| '/tiles/';");
    if(id.endsWith('/web/rooftops.js'))
      return inject(code,'if (b.t || b.lm ||','if (b.refinement || b.t || b.lm ||');
    if(id.endsWith('/web/main.js'))
      return inject(inject(code,'const T_FETCHED',begin+'\nconst T_FETCHED'),'let bldGeo = buildingGeometry',focused+'\nlet bldGeo = buildingGeometry');
  }}]});
