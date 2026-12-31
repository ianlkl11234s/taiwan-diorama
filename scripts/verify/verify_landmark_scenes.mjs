import {launchCloud,routeTiles} from '../art/cloud.mjs'
import {previewIds} from '../../web/places/landmark-studio/reviewed.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const base=process.env.BASE||'http://127.0.0.1:4386/'
const out=process.env.OUT||'work/pages/gallery-compare'
const ids=process.argv.slice(2)
fs.mkdirSync(out,{recursive:true})
if(!ids.length)ids.push(...previewIds)
for(const id of ids)assert(previewIds.has(id),id)
const browser=await launchCloud()
try{
 const ctx=await browser.newContext({viewport:{width:990,height:740},ignoreHTTPSErrors:true})
 if(!process.env.DIRECT_TILES)await routeTiles(ctx)
 await ctx.route(/tiles\.openfreemap\.org/,r=>r.abort())
 if(ids.length){
  const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,ignoreHTTPSErrors:true})
  const id=ids[0]
  await phone.goto(base+'landmarks/#'+id)
  await phone.locator('article#'+id+' a').click()
  const back=phone.locator('#gate a[href="../landmarks/#'+id+'"]')
  await back.waitFor()
  await phone.waitForFunction(id=>document.querySelector('#gate img')?.src.endsWith('/'+id+'.webp'),id)
  await back.click()
  await phone.waitForSelector('article#'+id)
  await phone.close()
  console.log('PASS mobile',id)
 }
 for(const id of ids){
  const p=await ctx.newPage(),issues=[]
  p.on('pageerror',e=>{issues.push(e.message);console.warn(e.message)})
  p.on('console',m=>{if(/Shader Error|INVALID_|精選地點載入失敗|WebGLProgram/.test(m.text()))issues.push(m.text().slice(0,250))})
  try{
   await p.goto(base+'landmarks/#'+id,{waitUntil:'domcontentloaded'})
   const link=p.locator('article#'+id+' a')
   console.log('open',id,await link.getAttribute('href'))
   assert.equal(new URL(await link.evaluate(a=>a.href)).searchParams.get('landmark'),id)
   await link.click()
   let prior,first
   for(const [idx,enabled] of [true,false,true].entries()){
    if(idx)await p.locator('#landmarkCompare button').click()
    await p.waitForFunction(original=>{
     const w=document.querySelector('#viewer')?.contentWindow
     return w?.__diorama?.settled && document.body.classList.contains('loaded') &&
        new URLSearchParams(w.location.search).has('original')===original
    },!enabled,{timeout:175000})
    const stats=await p.evaluate(async id=>{
     const w=document.querySelector('#viewer').contentWindow
     const d=w.__diorama,{model,blds,waterMesh}=d._dbg()
     const sites=[]
     model.traverse(g=>{if(g.userData.placeId)sites.push([g.userData.placeId,!!g.userData.studio])})
     async function sum(a){
      const digest=await crypto.subtle.digest('SHA-256',ArrayBuffer.isView(a)?a:new TextEncoder().encode(JSON.stringify(a)))
      return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
     }
     const pack=Object.values(window.__dioramaPacks)[0]
     return {sites,roofs:d.transit()?.roofs,dock:w.document.querySelector('#dock').getClientRects().length>0,camera:d.camera(),style:d.style(),time:new URLSearchParams(d.snapshot()).get('time'),
      water:await sum(waterMesh?.geometry.attributes.position.array??null),waterData:await sum(pack.water),
      roads:await sum(pack.roads),raw:await sum(pack.buildings),count:blds.length,active:d.places()?.active||[]}
    },id)
    console.log(id,idx,stats.sites,stats.count,stats.roofs,stats.dock,stats.camera,issues)
    await p.locator('#progress').waitFor({state:'hidden'})
    await p.screenshot({path:out+'/'+id+'-'+idx+'.jpg'})
    fs.writeFileSync(out+'/'+id+'-'+idx+'.json',JSON.stringify(stats,null,2))
    assert.deepEqual(stats.sites.filter(q=>q[1]).map(q=>q[0]),enabled?[id]:[])
    assert(stats.sites.filter(q=>q[0]===id).length<=1)
    assert(await p.locator('#landmarkCompare button').isEnabled())
    assert.equal(stats.dock,!enabled,'editing controls')
    assert.equal(stats.style,'city')
    assert(stats.roofs?.roofs>0)
    if(prior){
     assert.equal(stats.count-prior.count,enabled?-1:1)
     if(id==='hayashi')assert.equal(stats.roofs.panels,prior.roofs.panels,'solar panels')
     for(const key of ['water','raw','waterData','roads','style','time'])assert.equal(stats[key],prior[key],id+' '+key)
     assert(Math.max(...stats.camera.map((v,i)=>Math.abs(v-prior.camera[i])))<.00001)
    }
    if(!first)first=stats
    else if(enabled){
     assert.deepEqual(stats.sites,first.sites)
     assert.equal(stats.count,first.count)
    }
    prior=stats
   }
   assert.deepEqual(issues,[])
   await p.locator('#landmarkCompare a').click()
   await p.waitForSelector('article#'+id)
   assert.equal(p.url(),base+'landmarks/#'+id)
   console.log('PASS',id)
  }catch(e){console.log('ERROR',id,e.message,p.url(),issues);process.exitCode=1}
  finally{await p.close()}
 }
}finally{await browser.close()}
