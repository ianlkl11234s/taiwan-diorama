import {launchCloud,routeTiles} from './cloud.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const out='work/plaza/stills';
fs.mkdirSync(out,{recursive:true});
const browser=await launchCloud();
try {
  const ctx=await browser.newContext({viewport:{width:1152,height:648},timezoneId:'UTC'});
  await routeTiles(ctx);
  await ctx.addInitScript(()=>{let x=31027;Math.random=()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296)});
  const refresh=process.argv.includes('--refresh');
  const results=refresh ? JSON.parse(fs.readFileSync(out+'/views.json')).filter(r=>r.variant==='before') : [];
  for (const variant of refresh?['after']:['after','before']) {
    const page=await ctx.newPage(), errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.on('console',m=>{if(/shader error|VALIDATE_STATUS|WebGL: INVALID|context lost/i.test(m.text()))errors.push(m.text())});
    const url=(process.env.BASE||'http://127.0.0.1:4386')+'/web/?lon=121.5645&lat=25.0335&size=1.4&lab=plaza:'+(variant==='after'?1:0);
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.settled,null,{timeout:240000});
    const f=page.frames().find(f=>f.url().includes('viewer.html'));
    const stats=await f.evaluate(()=>{
      const d=__diorama;
      d.clean();d.setCityFrame(480);d.setGlass(false);d.setStyle('city');d.setTraffic(false);
      return d.lighting();
    });
    console.log(variant,stats);
    if(variant==='after')assert(stats.fixtures>0&&stats.fills>0);else assert.equal(stats,null);
    for(const [name,view,m] of [
      ['forecourt',[209,43,.36,[.018,.026,.025]],1245],
      ['walk',[160,38,.5,[.02,.03,-.022]],1245],
      ['street',[177,28,.721,[.006,.055,-.211]],1245],
      ['city',[147,35,1.708,[0,.09,0]],1245],
      ['quiet',[209,43,.36,[.018,.026,.025]],150],
    ]) {
      await f.evaluate(([v,t])=>{
        const d=__diorama;
        d.setSolar(t===150?'2026-10-02':'2026-10-01',t);
        d.setCamera(...v);d.setCityFrame(480);
      },[view,m]);
      await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      const {image,...info}=await f.evaluate(()=>{
        const d=__diorama,{camera,renderer}=d._dbg();
        camera.clearViewOffset();d.renderSync();
        return {image:renderer.domElement.toDataURL('image/jpeg',.96).split(',')[1],cam:d.camera(),solar:d.solar(),...renderer.info.memory};
      });
      assert.equal(errors.length,0,errors.join('').slice(0,340));
      if(variant==='before'||refresh){
        const other=results.find(r=>r.name===name);
        assert.deepEqual(info.solar,other.solar);
        assert(info.cam.every((v,i)=>Math.abs(v-other.cam[i])<1e-6));
      }
      fs.writeFileSync(out+'/'+name+'-'+variant+'.jpg',Buffer.from(image,'base64'));
      results.push({name,variant,stats,...info});console.log(name);
    }
    await page.close();
  }
  fs.writeFileSync(out+'/views.json',JSON.stringify(results,null,2));
} finally {await browser.close()}
