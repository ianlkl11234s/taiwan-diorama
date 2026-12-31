import { launchCloud,routeTiles } from '../art/cloud.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import sites from '../building-evidence/release/live/sites.json' with {type:'json'}
import ledger from '../building-evidence/release/approved.json' with {type:'json'}
const base=(process.env.BASE || 'http://127.0.0.1:4386/')+'building-review/'
fs.mkdirSync('work/pages',{recursive:true})
const args=process.argv.slice(2)
const browser=await launchCloud()
try{
 const ctx=await browser.newContext({viewport:{width:990,height:720},ignoreHTTPSErrors:true})
 if(!process.env.DIRECT_TILES)await routeTiles(ctx)
 await ctx.addInitScript(()=>localStorage.setItem('diorama.quality','eco'))
 for(const s of args.length?args:sites.map(row=>row[0])){
  const page=await ctx.newPage()
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('Error'))console.warn(m.text().slice(0,180))})
  page.setDefaultTimeout(220000)
  console.log(s,'loading')
  await page.goto(base+'#'+s+'/2',{waitUntil:'domcontentloaded'})
  await page.locator('#live').click({timeout:15000})
  await page.waitForSelector('#panel:not([hidden]),#retry:not([hidden])')
  assert(await page.locator('#panel').isVisible(),await page.locator('#status').textContent())
  const info=await page.evaluate(()=>{
   const w=document.querySelector('iframe').contentWindow
   const d=w.__diorama,s=w.__roofStudy
   return {id:__roofDemo.key,count:s.rows.length,vertices:s.vertices,values:s.rows.map(r=>r.removed)}
  })
  console.log(info)
  assert.equal(info.id,s)
  assert.equal(info.count,ledger.find(row=>row[0]===s)[4].length)
  assert(info.values.every(v=>v>0))
  await page.locator('.views button').last().click()
  for(const i of [0,1,0]){
   const state=await page.locator('.modes button').nth(i).evaluate(async b=>{
    const w=document.querySelector('iframe').contentWindow
    const d=w.__diorama
    const camera=d.camera()
    const {terrain,waterMesh}=d._dbg()
    b.click()
    await new Promise(r=>w.requestAnimationFrame(()=>w.requestAnimationFrame(r)))
    return {prev:camera,next:d.camera(),enabled:w.__roofStudy.enabled(),unchanged:terrain===d._dbg().terrain&&waterMesh===d._dbg().waterMesh}
   })
   assert.deepEqual(state.prev,state.next)
   assert.equal(state.enabled,!!i)
   assert(state.unchanged)
   await page.screenshot({path:'work/pages/live-'+s+'-'+i+'.jpg'})
  }
  if(info.count>1){
   const pos=await page.locator('#which').innerText()
   await page.locator('#next').click()
   assert.notEqual(await page.locator('#which').innerText(),pos)
  }
  await page.locator('#back').click()
  await page.waitForSelector('#pair img')
  assert(page.url().endsWith('#'+s+'/1'))
  assert.deepEqual(errors,[])
  await page.close()
  console.log('PASS',s)
 }
}finally{await browser.close()}
