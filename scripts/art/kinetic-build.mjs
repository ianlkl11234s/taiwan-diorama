import {build} from 'vite';
import fs from 'node:fs';
import {gzipSync} from 'node:zlib';
const dir='work/kinetic';
fs.mkdirSync(dir,{recursive:true});
const sources={};
for(const key of ['xiangshan-xinyi','jiufen','sun-moon-lake']){
  for(const name of ['height.f32','trees.f32','buildings.json','roads.json','landuse.json','meta.json','features.json','water.json']){
    const path=key+'/'+name;
    sources[path]=gzipSync(fs.readFileSync('data/packs/'+path)).toString('base64');
  }
}
const result=await build({configFile:false,logLevel:'error',build:{write:false,lib:{entry:'scripts/art/kinetic-standalone.mjs',name:'Kinetic',formats:['iife']}}});
const code=result[0].output.find(x=>x.type==='chunk').code;
fs.writeFileSync(dir+'/stage.js','window.archive='+JSON.stringify(sources)+';\n'+code);
const js=fs.readFileSync(dir+'/stage.js','utf8').replaceAll('</script','<\\/script');
fs.writeFileSync(dir+'/Somewhere-P9.html',`<!doctype html><html lang="zh-Hant">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>紙上城市・某處 SOMEWHERE</title>
<style>html,body{background:#f7f4ec;width:100%;height:100%;margin:0}body{display:grid;grid-template-rows:minmax(0,1fr) auto}footer{background:#f7f4ec;text-align:center;font:11px/1.5 system-ui;padding:0 12px 8px;color:#59675e}</style>
<div id="theatre"></div><footer>藝術試映　·　地形採用內政部 20 m DTM，建物採用 Overture 與門牌等資料　·　© OpenStreetMap contributors (ODbL)</footer>
<script>${js}
Kinetic.start();</script></html>`);
