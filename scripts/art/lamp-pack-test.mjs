import assert from 'node:assert/strict';
import {launchCloud,routeTiles} from './cloud.mjs';
const browser=await launchCloud();
try {
  for(const offline of (process.env.OFFLINE_ONLY ? [true] : [false,true])){
    const ctx=await browser.newContext({viewport:{width:512,height:288},timezoneId:'UTC'});
    if (offline) await ctx.route(/^https:/, r=>r.abort());
    else await routeTiles(ctx);
    const page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.on('console',m=>{if(/shader error|VALIDATE_STATUS|WebGL: INVALID|context lost/i.test(m.text()))errors.push(m.text().slice(0,1000))});
    await page.goto((process.env.BASE||'http://127.0.0.1:4386')+'/web/viewer.html?pack=xiangshan-xinyi&style=city'+(offline?'&view=shop':''),{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__diorama?.settled,null,{timeout:240000});
    console.log('Loaded',await page.evaluate(()=>__diorama.lighting()));
    if (!offline) await page.waitForFunction(()=>__diorama.lighting().fixtures>0);
    if(offline)await page.waitForFunction(()=>__diorama._dbg().model.getObjectByName('shops')?.userData.stats.stores>0,null,{timeout:120000});
    const info=await page.evaluate(offline=>{
      const d=__diorama;
      d.clean();d.setCityFrame(480);d.setSolar('2026-10-01',1245);d.setGlass(false);d.renderSync();
      const {model}=d._dbg();
      const shops=model.getObjectByName('shops');
      let linked=0;
      if(offline) {
        shops.traverse(m=>{if(m.geometry?.attributes.aCircuit)linked++;});
        d.setSolar('2026-10-02',150);
        d.setWeather('rain',true);
        d.renderSync();
        d.setStyle('white'); d.renderSync();
        d.setStyle('city'); d.renderSync();
      }
      return {lighting:d.lighting(),linked,credited:document.getElementById('credits').textContent.includes('路燈清冊'),
        data:d._dbg().renderer.domElement.toDataURL('image/jpeg',.9).length};
    },offline);
    if(offline)assert(info.linked>=5);
    assert(info.data>10000);
    assert.equal(info.lighting.fixtures===0,offline);
    assert.equal(info.credited,!offline);
    assert.deepEqual(errors,[]);
    console.log({offline,...info});
    await ctx.close();
  }
} finally {await browser.close()}
