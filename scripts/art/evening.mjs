// Freeze the city clock, traffic and camera so geometry/lighting comparisons line up.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {launchCloud,routeTiles} from './cloud.mjs';

const target = process.argv[2] || 'after';
const out = 'work/evening/'+target;
fs.mkdirSync(out,{recursive:true});
const sites = {
  tainan:[120.2025,22.993,.9,[
    ['gallery2',202,34,.289,[-.095,.018,.281],925],
    ['gallery1',215,32,.186,[.293,.018,.189],925],
    ['court',107,55,.294,[-.095,.018,.281],817],
    ['town',208,35,1.098,[0,.02,0],1046],
    ['lamps',202,34,.289,[-.095,.018,.281],1185],
    ['town-lit',208,35,1.098,[0,.02,0],1245],
    ['town-late',208,35,1.098,[0,.02,0],150],
  ]],
  xinyi:[121.5645,25.0335,1.4,[
    ['evening',147,35,1.708,[0,.09,0],1245],
    ['street',177,28,.721,[.006,.055,-.211],1245],
    ['late',147,35,1.708,[0,.09,0],150],
    ['dusk',147,35,1.708,[0,.09,0],1105],
    ['noon',147,35,1.708,[0,.09,0],704],
    ...[['blue',1083],['closing',1350],['last',1439],['midnight',0],['dawn',326]]
      .map(([name,m])=>[name,147,35,1.708,[0,.09,0],m]),
    ['street-late',177,28,.721,[.006,.055,-.211],150],
  ]],
};
for(const [id,lon,lat,size,az,y] of [
  ['jiufen',121.8442,25.1095,1.4,330,.214],
  ['chishang',121.225,23.097,3,238,.035],
  ['harbor',120.29005,22.5959,2.2,134,.03],
  ['lanyu',121.5106,22.053,2,255,.06],
])sites[id]=[lon,lat,size,[['lit',1245],['late',150]].map(([tag,m])=>[id+'-'+tag,az,35,size*1.22,[0,y,0],m])];
const browser=await launchCloud();
try {
 const ctx=await browser.newContext({viewport:{width:1152,height:648},timezoneId:'UTC'});
 await routeTiles(ctx);
 await ctx.addInitScript(()=>{let x=31027;Math.random=()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296)});
 for(const [id,[lon,lat,size,views]] of Object.entries(sites)){
   if(process.argv[3]&&!process.argv.slice(3).includes(id))continue;
   // The original comparison set was five camera/time pairs per city.
   if(target==='before' && id!=='xinyi' && id!=='tainan')continue;
   const p=await ctx.newPage();
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|WebGL: INVALID/i.test(m.text()))errors.push(m.text())});
   const url=(process.env.BASE||'http://127.0.0.1:4386')+'/web/?lon='+lon+'&lat='+lat+'&size='+size;
   await p.goto(url,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.settled,null,{timeout:180000});
   const f=p.frames().find(f=>f.url().includes('viewer.html'));
   const data=await f.evaluate(()=>{
     const d=__diorama;d.clean();d.setCityFrame(480);d.setGlass(false);d.setStyle('city');d.setTraffic(false);
     const {blds,terrain}=d._dbg();
     return {count:blds.length,vertices:terrain.geometry.attributes.position.count,
       art:blds.filter(b=>b.lm||b.pn?.includes('美術館')).map(b=>[b.pn,b.lm,b.h])};
   });
   if(!data.count||!data.vertices)throw Error('incomplete GIS');
   console.log(id,data);
   const photos=[];
   if (target==='after') {
     const checks=await f.evaluate(()=>{
       const d=__diorama;
       d.setSolar('2026-10-01',1);
       const clock=Array.from(document.querySelectorAll('#sunEvents [data-minute]'),button=>{
         button.querySelector('span').click();
         return [Math.round(d.solar().minute),document.getElementById('timeLabel').textContent];
       });
       const focus=Array.from(document.querySelectorAll('#xinyiViews button')).filter(b=>b.title?.includes('美術館')).map(b=>{
         b.click();return d.camera().slice(3);
       });
       return {clock,focus};
     });
     assert.deepEqual(checks.clock,[[1245,'20:45'],[0,'00:00'],[150,'02:30']]);
     if(id==='tainan'){
       assert.equal(checks.focus.length,2);
       for(const [i,[x,z]] of [[-.095,.281],[.296,.188]].entries()){
         const t=checks.focus[i];assert(Math.hypot(t[0]-x,t[2]-z)<.004,JSON.stringify(checks));
       }
     }
     data.checks=checks;
   }
   for(const [name,...v] of (target==='before'?views.slice(0,5):views)) {
     await f.evaluate(([a,e,r,t,m])=>{
       const d=__diorama;
       d.setSolar('2026-10-01',m);d.setCamera(a,e,r,t);d.setCityFrame(480);
     },v);
     await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
     const {image,...info}=await f.evaluate(()=>{
       const d=__diorama,{camera,renderer}=d._dbg();camera.clearViewOffset();d.renderSync();
       return {image:renderer.domElement.toDataURL('image/jpeg',.96).split(',')[1],cam:d.camera(),solar:d.solar(),...renderer.info.memory};
     });
     assert(Math.abs(info.solar.minute-v[4])<1e-6);
     if(errors.length)throw Error(errors.join('\n').slice(0,1500));
     fs.writeFileSync(out+'/'+name+'.jpg',Buffer.from(image,'base64'));
     photos.push({name,...info});console.log(name);
   }
   fs.writeFileSync(out+'/'+id+'.json',JSON.stringify({url,...data,photos},null,2));
   await p.close();
 }
} finally {await browser.close()}
