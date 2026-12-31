// Run the real application from an isolated build. Never edit the working tree's viewer.
import { build, preview } from 'vite';
import { resolve, basename } from 'node:path';
import { existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import config from '../../vite.config.js';
import src from '../../web/data-sources.json' with {type:'json'};

const work = resolve('work/evidence'), outDir = work+'/app';
function patch(code, anchor, replacement) {
  if (code.split(anchor).length !== 2) throw Error('Review integration point: '+anchor);
  return code.replace(anchor, replacement);
}
function hooks() {
  return {name:'building-evidence', enforce:'pre', transform(code,id) {
    if (id.endsWith('/web/gen/sources.js')) {
      code=patch(code,'|| SRC_BASE;', "|| '/tiles/';");
      return patch(code,'https://tiles.itsmigu.com/bathy/', '/dem/');
    }
    if (id.endsWith('/web/gen/build.js')) {
      // Preserve source inner rings for comparison. Both modes use the production filter.
      code=patch(code,'if (rules) q = dropSmallHoles', 'const original = q; if (rules) q = dropSmallHoles');
      return patch(code,'_g: q, id: f.id','_g: q, id: f.id, voids: ringsOut(original.slice(1).filter(r=>!q.includes(r)))');
    }
    if (id.endsWith('/web/rooftops.js')) {
      // Instanced equipment assumes a flat support at max Z. Skip stepped or ridged roofs.
      return patch(code, 'if (b.t || b.lm ||', 'if (b.refinement || b.t || b.lm ||');
    }
    if (id.endsWith('/web/main.js')) {
      const hook = readFileSync(new URL('./viewer-hook.js',import.meta.url),'utf8');
      return patch(code,'let bldGeo = buildingGeometry', hook+'\nlet bldGeo = buildingGeometry');
    }
  }};
}
const demCache = new Map();
async function dem(path) {
  const file=work+'/terrain/'+path.replaceAll('/','-');
  if(existsSync(file)) return readFileSync(file);
  const {stdout}=await promisify(execFile)('curl',['-fsSL','--max-time','30','--retry','2','https://tiles.itsmigu.com/bathy/'+path],{encoding:'buffer'});
  if(stdout.toString('ascii',1,4)!=='PNG') throw Error('Not PNG');
  writeFileSync(file,stdout);
  return stdout;
}
const terrain = { name:'local-elevation', configurePreviewServer(server) {
  server.middlewares.use('/dem/', async (req,res)=>{
    const path=req.url.slice(1);
    if(!/^1[23]\/\d+\/\d+\.png$/.test(path)){ res.writeHead(400).end(); return; }
    try {
      if(!demCache.has(path)) demCache.set(path,dem(path));
      const bytes=await demCache.get(path);
      res.writeHead(200,{'Content-Type':'image/png'}).end(bytes);
    } catch(e){console.error(e.message); res.writeHead(404).end();}
    finally {demCache.delete(path);}
  });
}};
if(process.argv.includes('--build')) {
  config.build.rollupOptions.input.lab=resolve('web/gen/test.html');
  config.build.rollupOptions.input.evidence=resolve('scripts/building-evidence/index.html');
  await build({...config,configFile:false,logLevel:'warn',publicDir:false,
    build:{...config.build,outDir},plugins:[...config.plugins,hooks()],
    worker:{format:'es',plugins:()=>[hooks()]}});
  mkdirSync(work+'/terrain',{recursive:true});
  for(const name of Object.values(src.files).filter(n=>n.endsWith('.pmtiles'))){
    mkdirSync(outDir+'/tiles/'+name.split('/')[0],{recursive:true});
    copyFileSync((/^v[56]\//.test(name)?'data/':work+'/')+basename(name),outDir+'/tiles/'+name);
  }
} else {
  await preview({configFile:false,build:{outDir},plugins:[terrain],preview:{host:'127.0.0.1',port:4379,strictPort:true}});
  console.log('http://127.0.0.1:4379/scripts/building-evidence/index.html');
}
