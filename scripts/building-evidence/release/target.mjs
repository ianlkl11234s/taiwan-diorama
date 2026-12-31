// Build the normal Worker, test harness and optional viewer in a scratch tree.
// No experimental style or geometry transforms. Offline optional lamps are
// intentionally absent from this fixed local tile set.
import {build} from 'vite';
function local(){
  return {name:'project-cache',enforce:'pre',transform(src,id){
    if(id.endsWith('/web/gen/sources.js')){
      return src.replace('|| SRC_BASE;', "|| '/tiles/';")
        .replace('https://tiles.itsmigu.com/bathy/', '/dem/')
        .replace("SRC_FILES.streetlights ? dataURL('streetlights') : null","null");
    }
    if(id.endsWith('/web/main.js')){
      return src.replace('if (fit) for (const i of fit.indices)', `window.__approval=fit?.indices??[];
  if (fit) for (const i of fit.indices)`);
    }
  }};
}
await build({configFile:false,logLevel:'warn',publicDir:false,base:'./',
  build:{outDir:'check',rollupOptions:{input:['web/gen/test.html','web/viewer.html',
    'scripts/building-evidence/release/worker-check.html']}},
  plugins:[local()],worker:{format:'es',plugins:()=>[local()]}});
