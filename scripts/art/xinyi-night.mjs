// Fixed-camera WebGL timelapse. Real Taipei dates, no invented in-between images.
import { launchCloud, routeTiles } from './cloud.mjs';
import { solarAt } from '../../web/solar.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const root = process.env.OUT || 'work/release';
const dir = root+'/frames';
const width = 896, height = 504, fps = 18;
const view = [147,35,1.708,[0,.09,0]];
const dates = ['2026-10-01','2026-10-02'];
const base = process.env.BASE || 'http://127.0.0.1:4386';
const url = base + '/web/?lon=121.5645&lat=25.0335&size=1.4';
const timeline = [];
// 75 seconds per simulation frame. Slow the pace at both horizons.
for (let t=816; t<=1464; t += t<888 || t>=1392 ? 1 : t<1176 ? 2 : 4)
  timeline.push({n:timeline.length, day:Math.floor(t/1152), frame:t%1152});
fs.mkdirSync(dir,{recursive:true});
const filename = n => dir+'/'+String(n).padStart(4,'0')+'.jpg';
const log = dir+'/frames.jsonl';
const scanned = new Map();
if (fs.existsSync(log)) for(const line of fs.readFileSync(log,'utf8').trim().split('\n').filter(Boolean)){
  const row=JSON.parse(line);
  if (fs.existsSync(filename(row.n))) scanned.set(row.n,row);
}
const browser=await launchCloud();
try {
  const ctx=await browser.newContext({viewport:{width,height},timezoneId:'UTC'});
  await routeTiles(ctx);
  await ctx.addInitScript(()=>{let x=31027;Math.random=()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296)});
  const page=await ctx.newPage(), errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('console',m=>{if(/shader error|VALIDATE_STATUS|WebGL: INVALID|context lost/i.test(m.text()))errors.push(m.text())});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.settled,null,{timeout:240000});
  const f=page.frames().find(f=>f.url().includes('viewer.html'));
  const info=await f.evaluate(({view,dates})=>{
    const d=__diorama;
    d.clean();d.setCityFrame(480);d.setGlass(false);d.setStyle('city');d.setTraffic(false);
    d.setCamera(...view);d.setSolar(dates[0],1020);
    document.getElementById('dayFilm').checked=true;
    d.setCityFrame(816);
    const {blds,terrain}=d._dbg();
    return {buildings:blds.length,terrain:terrain.geometry.attributes.position.count,lighting:d.lighting(),rules:d.lightingStudy?.(),cam:d.camera()};
  },{view,dates});
  console.log(info);
  assert(info.buildings>0 && info.terrain>0 && info.lighting.fixtures>0 && info.lighting.fills>0 && info.rules?.intercepted>0);
  await f.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const signature=JSON.stringify({info,html:f.url().split('?')[0],src:await f.evaluate(()=>[...document.querySelectorAll('script[src]')].map(s=>s.src)),width,height,view,dates,timeline});
  const config=dir+'/config.json';
  if (fs.existsSync(config)) assert.equal(fs.readFileSync(config,'utf8'),signature,'Use a fresh directory for another build');
  fs.writeFileSync(config,signature);
  const start=Date.now();
  const sample=process.env.SAMPLE?.split(',').map(Number);
  const todo=timeline.filter(({n})=>!scanned.has(n) && (!sample || sample.includes(n)));
  if(sample)console.log('Deck vertices', await f.evaluate(()=>__diorama._dbg().buildings.geometry.attributes.aH.array.reduce((a,h)=>a+(h===-.5),0)));
  for (let k=0;k<todo.length;k+=8) {
    const rows=await f.evaluate(({batch,dates})=>{
      const d=__diorama,{camera,renderer}=d._dbg();
      return batch.map(({n,day,frame})=>{
        if(d.solar().date!==dates[day]){
          d.setSolar(dates[day],frame*1.25);
          document.getElementById('dayFilm').checked=true;
        }
        d.setCityFrame(frame);
        camera.clearViewOffset();
        d.renderSync();
        return {n,frame,day,solar:d.solar(),camera:d.camera(),memory:{...renderer.info.memory},
          jpeg:renderer.domElement.toDataURL('image/jpeg',.965).split(',')[1]};
      });
    },{batch:todo.slice(k,k+8),dates});
    if(errors.length) throw Error(errors.join('\n').slice(0,1200));
    for (const {jpeg,...row} of rows) {
      assert.equal(row.solar.date,dates[row.day]);
      assert(Math.abs(row.solar.minute-row.frame*1.25)<1e-6);
      assert(Math.abs(row.solar.el-solarAt(121.5645,25.0335,row.solar.date,row.solar.minute).altitude)<1e-6);
      assert(row.camera.every((x,i)=>Math.abs(x-info.cam[i])<1e-5));
      const buf=Buffer.from(jpeg,'base64');
      assert(buf.length>10000);
      row.hash=createHash('sha256').update(buf).digest('hex');
      fs.writeFileSync(filename(row.n),buf);
      fs.appendFileSync(log,JSON.stringify(row)+'\n');
      scanned.set(row.n,row);
    }
    console.log(scanned.size,'/',timeline.length,Math.round((Date.now()-start)/1000),'s');
  }
  if(sample) {
    assert(sample.every(n=>scanned.has(n)));
  } else {
    const samples=timeline.map(({n})=>scanned.get(n));
    fs.writeFileSync(root+'/timelapse.json',JSON.stringify({url,dates,view,fps,width,height,...info,samples}));
  }
} finally {await browser.close()}
