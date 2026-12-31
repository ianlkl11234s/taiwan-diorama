// Exercise an unavailable model chunk on a built site, then retry without
// regenerating the pack. The site and every request remain local to the test.
import { launchCloud, routeTiles } from '../art/cloud.mjs';
import assert from 'node:assert/strict';
import sites from '../../web/places/landmark-studio/sites.json' with {type:'json'};
import { previewIds } from '../../web/places/landmark-studio/reviewed.js';
const base=process.env.BASE || 'http://127.0.0.1:4386/';
const id=process.argv[2] || 'hayashi';
assert(previewIds.has(id));
const browser=await launchCloud();
try {
  const ctx=await browser.newContext({viewport:{width:900,height:660},ignoreHTTPSErrors:true});
  await routeTiles(ctx);
  await ctx.route(/tiles\.openfreemap\.org/,r=>r.abort());
  let blocked=0,simulateFailure=true;
  const chunk=new RegExp('/assets/'+id+'-[^/]+\\.js$');
  await ctx.route(chunk,route=>{
    if (!simulateFailure) return route.continue();
    blocked++;
    return route.abort();
  });
  const page=await ctx.newPage();
  page.on('response',r=>{if(chunk.test(r.url()))console.log('Model',r.status())});
  page.on('pageerror',e=>console.warn(e.message));
  page.on('console',m=>{if(/精選地點載入失敗/.test(m.text()))console.log(m.text().slice(0,120))});
  page.setDefaultTimeout(180000);
  await page.goto(base+'landmarks/#'+id);
  await page.locator('article#'+id+' a').click();
  const button=page.locator('#landmarkCompare button');
  const read=async caption=>{
    await page.waitForFunction(text=>document.body.classList.contains('loaded') &&
      document.querySelector('#landmarkCompare button')?.disabled===false &&
      document.querySelector('#viewer').contentWindow.__diorama?.settled,caption);
    const original=caption==='看地標模型';
    assert.equal(await page.evaluate(()=>new URLSearchParams(
      document.querySelector('#viewer').contentWindow.location.search).get('original')),original?'1':null);
    assert.equal(await button.textContent(),caption);
    const url=new URL(page.url());
    assert.equal(url.searchParams.get('lon'),String(sites[id].center[0]));
    assert.equal(url.searchParams.get('lat'),String(sites[id].center[1]));
    return page.evaluate(()=>{
      const api=document.querySelector('#viewer').contentWindow.__diorama;
      const {model,blds}=api._dbg();
      const shown=[];
      model.traverse(g=>{if(g.userData.studio)shown.push(g.userData.placeId)});
      const hash=new URLSearchParams(api.snapshot());
      return {shown,buildings:blds.map(b=>b.id),time:hash.get('time'),solar:hash.get('solar')};
    });
  };
  const first=await read('預覽未載入，回原版');
  assert(blocked>0);
  assert.deepEqual(first.shown,[]);
  console.log('Missing chunk, intact city',first.buildings.length);
  await page.evaluate(()=>{
    const api=document.querySelector('#viewer').contentWindow.__diorama;
    api.setSolar('2026-10-01',360);
    window.initialPack=Object.values(window.__dioramaPacks)[0];
  });
  await page.locator('#landmarkCompare select').selectOption('1230');
  await button.click();
  const fallback=await read('看地標模型');
  assert.deepEqual(fallback.buildings,first.buildings);
  assert.equal(fallback.solar,'2026-10-01');
  assert(Math.abs(+fallback.time*1440-1230)<.01);
  console.log('Original after failure',fallback.solar,fallback.time);
  simulateFailure=false;
  await button.click();
  const restored=await read('看原版街區');
  assert.deepEqual(restored.shown,[id]);
  assert.equal(await page.locator('#landmarkCompare select').inputValue(),'1230');
  assert.equal(restored.solar,fallback.solar);
  assert.equal(restored.time,fallback.time);
  assert.equal(restored.buildings.length,first.buildings.length-1);
  assert(await page.evaluate(()=>Object.values(window.__dioramaPacks)[0]===window.initialPack));
  console.log('PASS retry and local solar time',id);
} finally {
  await browser.close();
}
