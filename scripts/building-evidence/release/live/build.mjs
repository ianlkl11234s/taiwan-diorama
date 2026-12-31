// Build a second, stand-alone viewer. Never transform the main build.
import {build} from 'vite';
import {readFileSync,writeFileSync,copyFileSync,existsSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import sites from './sites.json' with {type:'json'};
import ledger from '../approved.json' with {type:'json'};

const flags=process.argv.slice(2);
const local=flags.includes('--local'),publish=flags.includes('--dist');
if(flags.length>1 || flags.some(k=>!['--local','--dist'].includes(k))) throw Error('Choose --local or --dist');
const outDir=resolve(publish?'dist/building-review/live':local?'work/evidence/live/local':'work/evidence/live/release');
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const gallery=resolve('dist/building-review/index.html');
if(publish && !existsSync(gallery)) throw Error('Run npm run build first');
const allowed=new Set(sites.map(s=>s[0]));
const subset=ledger.filter(([key])=>allowed.has(key));
if(subset.length!==sites.length || sites.some(([k,,,id])=>!subset.find(r=>r[0]===k)?.[4].some(r=>r[0]===id)))
  throw Error('Missing approval');
function swap(src,anchor,replacement){
  if(src.split(anchor).length!==2) throw Error('Recheck '+anchor);
  return src.replace(anchor,()=>replacement);
}
function hooks(){
  return {name:'isolated-roofs',enforce:'pre',
    load(id){
      // Only ship approvals for demonstrated sites.
      if(id.endsWith('/release/approved.json'))return JSON.stringify(subset);
    },
    transform(src,id){
      if(id.endsWith('/web/main.js')){
        // dev binds the approved ledger before settlements. Keep the verified
        // result, but postpone its application until the visitor chooses it.
        src=swap(src,'    for (const i of fit.indices) blds[i] = fit.buildings[i];','');
        src=swap(src,'roofReview = { frame: fit.key, count: fit.indices.length };','roofReview = fit;');
        const anchor='let bldGeo = buildingGeometry';
        src=swap(src,anchor,`if(!roofReview) throw Error('Unverified roof scene');
`+anchor);
        return src+'\n'+read('hook.js');
      }
      if(local && id.endsWith('/web/gen/sources.js')){
        src=swap(src,'|| SRC_BASE;', "|| '/tiles/';");
        src=swap(src,'https://tiles.itsmigu.com/bathy/','/dem/');
        return swap(src,"SRC_FILES.streetlights ? dataURL('streetlights') : null",'null');
      }
    }};
}
const result=await build({configFile:false,base:'./',publicDir:false,logLevel:'warn',
  build:{outDir,emptyOutDir:true,target:'es2022',chunkSizeWarningLimit:1500,
    rollupOptions:{input:{scene:resolve(import.meta.dirname,'scene.js'),viewer:resolve('web/viewer.html')}}},
  plugins:[hooks()],worker:{format:'es',plugins:()=>[hooks()]}});
const entry=result.output.find(o=>o.isEntry && o.name==='scene');
if(!entry)throw Error('Missing preview bundle');
for(const file of ['web/gate.js','web/landmarks.json','web/build-rules.json','web/backend.json']){
  copyFileSync(file,resolve(outDir,file));
}
mkdirSync(outDir+'/renders/preview',{recursive:true});
const cover='renders/preview/r4_white_t4_evening.png';
copyFileSync(cover,resolve(outDir,cover));
writeFileSync(outDir+'/index.html',swap(read('index.html'),'./scene.js','./'+entry.fileName));
writeFileSync(outDir+'/scene.css',read('scene.css'));
if(publish){
  const html=readFileSync(gallery,'utf8');
  if(!html.includes('data-live'))throw Error('Missing exhibit anchor');
  writeFileSync(gallery,html.replace('data-live hidden','data-live'));
}
console.log('isolated viewer',outDir);
