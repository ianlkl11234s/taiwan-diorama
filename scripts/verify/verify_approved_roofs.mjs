import assert from 'node:assert/strict';
import {launchCloud,routeTiles} from '../art/cloud.mjs';
import rows from '../building-evidence/release/approved.json' with {type:'json'};
import fs from 'node:fs';

const base=process.env.BASE||'http://127.0.0.1:4552/';
const output='work/pages/approved';
fs.mkdirSync(output,{recursive:true});
const browser=await launchCloud();
try{
 const ctx=await browser.newContext({viewport:{width:960,height:640},ignoreHTTPSErrors:true});
 if(!process.env.DIRECT_TILES)await routeTiles(ctx);
 await ctx.route(/tiles\.openfreemap\.org/,r=>r.abort());
 const ids=process.argv.length>2?process.argv.slice(2):['f001','f064'];
 for(const id of ids){
  const [,lon,lat,size,edits]=rows.find(r=>r[0]===id);
  const url=new URL('web/',base);
  url.search=new URLSearchParams({lon,lat,size:size/1000,style:'city'});
  const page=await ctx.newPage();
  const issues=[];
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',msg=>{if(/review|error|failed/i.test(msg.text())&&!msg.text().includes('net::'))console.log(msg.text().slice(0,165))});
  console.log('open',url.href);
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:120000});
  const loaded=()=>page.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.settled,null,{timeout:240000});
  await loaded();
  async function summary(){
   return page.evaluate(async()=>{
    const raw=Object.values(window.__dioramaPacks)[0];
    const api=document.getElementById('viewer').contentWindow.__diorama;
    const {blds,roofReview,terrain,waterMesh}=api._dbg();
    async function digest(data){
     const buf=ArrayBuffer.isView(data)?data:new TextEncoder().encode(JSON.stringify(data));
     return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf))).map(n=>n.toString(16).padStart(2,'0')).join('');
    }
    const roofs=blds.filter(b=>b.src==='roof_add').map(b=>[blds[b.on]?.id,b.rings]);
    return {roofReview,count:blds.length,raw:await digest(raw.buildings),roofs,
     land:await digest(terrain.geometry.attributes.position.array),
     water:await digest(waterMesh?.geometry?.attributes?.position?.array??null),
     waterData:await digest(raw.water)};
   });
  }
  const after=await summary();
  console.log('review',id,after.roofReview,after.count,after.roofs.length);
  assert.deepEqual(after.roofReview,{frame:id,count:edits.length});
  await page.screenshot({path:output+'/'+id+'.jpg'});
  // Exercise the opt-out in a fresh viewer using the exact same source pack.
  await page.evaluate(()=>{
   const f=document.querySelector('#viewer'),url=new URL(f.src);
   url.searchParams.set('approvedRoofs',0);f.src=url;
  });
  await page.waitForFunction(()=>document.querySelector('#viewer').contentWindow.location.search.includes('approvedRoofs=0'));
  await loaded();
  const before=await summary();
  assert.equal(before.roofReview,null);
  for(const field of ['raw','land','water','waterData','count'])assert.equal(after[field],before[field],field);
  assert.equal(before.roofs.length,after.roofs.length);
  const changed=after.roofs.filter((r,i)=>JSON.stringify(r)!==JSON.stringify(before.roofs[i]));
  assert.deepEqual(changed.map(r=>r[0]).sort(),edits.map(r=>r[0]).sort());
  assert.deepEqual(issues,[]);
  console.log('PASS',id,changed.length,'roofs changed; source, terrain and water stable');
  await page.close();
 }
}finally{await browser.close()}
