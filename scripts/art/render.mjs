import { film } from './film.mjs';
import { chromium } from 'playwright';
import { solarDay } from '../../web/solar.js';
import fs from 'node:fs';
import { execFile,execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import {createHash} from 'node:crypto';
const out='work/art-direction', stage=process.argv[2]||'probe', width=+(process.env.W||768);
const sites=stage==='blind' ? [
 ['banqiao',121.462,25.011,1.2,125,.05],
 ['pinglin',121.70466,24.9055,1.6,153,.08],
 ['huwei',120.431,23.708,1.8,100,.015],
 ['keelung',121.744,25.153,2,330,.06],
 ['magong',119.567,23.566,1.6,265,.025],
 ['sanchong',121.484,25.061,.9,214,.025],
] : [
 ['xinyi',121.5645,25.0335,1.4,147,.09],
 ['jiufen',121.8442,25.1095,1.4,330,.214],
 ['tainan',120.2025,22.993,0.9,208,.02],
 ['chishang',121.225,23.097,3,238,.035],
 ['harbor',120.29005,22.5959,2.2,134,.03],
 ['lanyu',121.5106,22.053,2,255,.06]
];
for(const d of [stage,'reports','cache'])fs.mkdirSync(out+'/'+d,{recursive:true});
const browser=await chromium.launch({env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1',LP_NUM_THREADS:'4'},executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--disable-software-rasterizer','--disable-gpu-sandbox','--disable-dev-shm-usage','--enable-precise-memory-info']});
const ctx=await browser.newContext({viewport:{width,height:width*9/16},timezoneId:'UTC',reducedMotion:'no-preference'});
await ctx.addInitScript(()=>{let x=31027;Math.random=()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296)});
await ctx.route(/^https:\/\/(data|tiles)\.itsmigu\.com\//,async r=>{
 const url=r.request().url(), range=r.request().headers().range;
 const key=out+'/cache/'+createHash('sha256').update(url+(range||'')).digest('hex');
 try{
 if(!fs.existsSync(key)){
 const {stdout}=await promisify(execFile)('curl',['-sSL','--retry','2','--max-time','25','-D','-',...(range?['-H','Range: '+range]:[]),url],{encoding:'buffer',maxBuffer:30000000});
 fs.writeFileSync(key+'.'+process.pid,stdout);
 fs.renameSync(key+'.'+process.pid,key);
 }
 const buf=fs.readFileSync(key);let start=0,head;
 do{const i=buf.indexOf('\r\n\r\n',start);head=buf.subarray(start,i).toString();start=i+4}while(buf.subarray(start,start+5).toString()==='HTTP/');
 const status=Number(head.split(' ')[1]), headers={'access-control-allow-origin':'*','access-control-expose-headers':'Content-Range,ETag,Content-Length'};
 for(const h of head.split('\r\n'))if(/^(content-range|content-type|etag|content-encoding):/i.test(h))headers[h.split(':')[0]]=h.slice(h.indexOf(':')+1).trim();
 if(status>=400)console.warn(url,status);
 await r.fulfill({status,headers,body:buf.subarray(start)});
 }catch(e){console.error(url,range,e.message);await r.abort().catch(()=>{})}
});
await ctx.route(/google-analytics|googletagmanager/,r=>r.abort());
for(const [id,lon,lat,size,az,y] of sites){
 if(process.argv[3]&&!process.argv.slice(3).includes(id))continue;
 const p=await ctx.newPage(), start=Date.now(); const errors=[];
 p.on('pageerror',e=>{errors.push(e.message);console.error(id,e)});
 p.on('console',m=>{if(['warning','error'].includes(m.type())&&!/automatic fallback|GPU stall/.test(m.text())){if(/Shader Error|VALIDATE_STATUS|WebGL: INVALID/.test(m.text()))errors.push(m.text()); console.warn(id,m.text().slice(0,1300))}});
 p.on('requestfailed',r=>{if(!r.url().includes('map')&&!r.url().includes('google'))console.log(r.url(),r.failure())});
 try{
 await p.goto((process.env.BASE||'http://127.0.0.1:4386')+'/web/?lon='+lon+'&lat='+lat+'&size='+size,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>Object.keys(window.__dioramaPacks||{}).length,null,{timeout:70000});
 const gen=Date.now()-start;
 console.log(id,'generated',gen);
 await p.waitForFunction(()=>document.body.classList.contains('loaded')&&document.querySelector('#viewer').contentWindow.__diorama?.ready,null,{timeout:100000});
 const ready=Date.now()-start;
 const f=p.frames().find(x=>x.url().includes('viewer.html'));
 await f.waitForFunction(()=>__diorama.settled&&!document.querySelector('#farmStatus')?.textContent.includes('讀取'),null,{timeout:180000});
 const stats=await f.evaluate(()=>{
 const d=__diorama;d.clean();d.setCityFrame(0);d.setGlass(false);d.setStyle('city');
 const {renderer,terrain,blds,model}=d._dbg(), gl=renderer.getContext(), pack=Object.values(parent.__dioramaPacks)[0];
 return {renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),height:pack.meta.height,center:pack.meta.center,size:pack.meta.size_m,buildings:blds.length,roads:pack.roads.length,terrain:terrain.geometry.attributes.position.count,landscape:d.landscape(),farm:document.querySelector('#farmStatus').textContent,scale:model.scale.x,pos:model.position.toArray(),view:d.camera()};
 });
 console.log(id,ready,stats.buildings,stats.height,stats.farm);
 if(!stats.terrain||!stats.buildings||!stats.roads||stats.size!==size*1000)throw new Error('check coverage '+JSON.stringify(stats));
 const date='2026-10-01', sun=solarDay(lon,lat,date);
 const times=[sun.sunrise-24,sun.sunrise,sun.noon,sun.golden,sun.blue,1245];
 const report={id,stage,width,date,sun,times,seed:31027,gen,ready,settled:Date.now()-start,revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),...stats,errors,shots:[]};
 const views=[
  [az,30,size*2.88,[0, id==='jiufen'?.085:-size*.055,0]],
  [az,35,size*1.22,[0,y,0]],
  [az,41,size*.44,[0,y,0]]
 ];
 if(stage==='film'){await film(f,report,views[1],out);await p.close();continue;}
 const variants={
   blind:[2,3],solar:[0,1,2,3,4,5],atmosphere:[2,3,4,5],
   colors:['original','impression','memory'],materials:['white','card','warm','oak','tilt','moss'],
   weather:['clear','cloudy','rain','afterrain','mist','snow'],life:[504,912],
   proof:[2,3,4,5],probe:[2],
 };
 const indices=variants[stage]||[2,3,4,5,0,1];
 for(const [i,view] of views.entries()){
 if(variants[stage] && i!==(stage==='materials'?0:1))continue;
 await f.evaluate(view=>{
 const d=__diorama;d.setCamera(...view);d._dbg().camera.clearViewOffset();
 },view);
 await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
 const pictures=await f.evaluate(({indices,times,date,stage,i,view})=>{
 const d=__diorama,{renderer,key,camera}=d._dbg(),canvas=renderer.domElement;
 const pictures=[];
 for(const j of indices){
 const minute=times[j]??(stage==='weather'?sun.golden:840);
 const start=performance.now();
 if(stage==='baseline'||stage==='probe'){
 // Art dial has no pre-dawn time. Use matching time on dayFilm.
 document.querySelector('#dayFilm').checked=true;
 d.setCityFrame(Math.round(minute*.8));
 }else {
 d.setSolar(date,minute);
 if(stage==='colors')d.setPalette(j);
 if(stage==='life')d.setCityFrame(j);
 if(stage==='weather')d.setWeather(j);
 if(stage==='materials'){
   d.setStyle(['oak','tilt'].includes(j)?'card':j);
   if (j==='oak')d.setStudio('oak','soft',50);
   else d.setStudio('off','sun',0);
   if(j==='tilt')document.querySelector('[data-focus="tilt"]').click();
   else d.setDof(false);
   d.setCamera(...view);
 }
 }
 camera.clearViewOffset();
 d.renderSync();
 const data=canvas.toDataURL('image/jpeg',.95).split(',')[1];
 const ms=performance.now()-start;
 pictures.push({data,j,i,ms,cam:d.camera(),label:document.querySelector('#timeLabel').textContent,key:key.position.clone().sub(key.target.position).normalize().toArray(),life:d.life?.(),solar:d.solar?.(),strength:key.intensity,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,...renderer.info.memory,heap:performance.memory.usedJSHeapSize});
 }
 return pictures;
 },{indices,times,date,stage,i,view});
 for(const {data,...shot} of pictures){
 fs.writeFileSync(out+'/'+stage+'/'+id+'-'+i+'-'+shot.j+'.jpg',Buffer.from(data,'base64'));
 report.shots.push(shot);
 }
 fs.writeFileSync(out+'/reports/'+stage+'-'+id+'.json',JSON.stringify(report,null,2));
 console.log(id,i,Date.now()-start,pictures.map(x=>Math.round(x.ms)));
 }
 if(errors.length)throw Error(errors.join('\n'));
 }catch(e){process.exitCode=1;console.error(e);await p.screenshot({path:out+'/reports/'+id+'-error.png',timeout:6000}).catch(()=>{})}
 await p.close();
}
await browser.close();
