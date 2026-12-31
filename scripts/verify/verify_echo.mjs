import {launchCloud} from '../art/cloud.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {initial,momentQuery,readMoment} from '../../art/echo/moment.js'
for(const minute of [240,1225,1440,1680])for(const reveal of [0,.5,.734,1])for(const decay of [.08,1,2.8]){
 for(const [span,shutter] of [[0,0],[1440,24],[1440,0]]){
  const state={minute,reveal,span,shutter,decay}
  assert.deepEqual(readMoment(new URLSearchParams(momentQuery(state,'keelung'))),state)
 }
}
assert.deepEqual(readMoment(new URLSearchParams('gate=-1&at=90000&cut=3&hold=1e9')),initial)
const base=process.env.ECHO_URL||'http://127.0.0.1:4375/art/echo/'
fs.mkdirSync('work/echo',{recursive:true})
const browser=await launchCloud()
try{
 for(const [w,gl] of [[1440,true],[390,true],[320,false]]){
  const p=await browser.newPage({viewport:{width:w,height:910},isMobile:w<400,hasTouch:w<400,ignoreHTTPSErrors:true})
  if(!gl)await p.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null})
  p.setDefaultTimeout(40000)
  const issues=[]
  p.on('pageerror',e=>issues.push(e.message))
  await p.goto(base,{waitUntil:'domcontentloaded'})
  await p.waitForFunction(()=>!document.querySelector('#hint').textContent.includes('正在'))
  if(!gl){
    assert(await p.locator('#poster').isVisible())
    assert(await p.locator('#fallback').isVisible())
    assert(!(await p.locator('canvas').isVisible()))
    await p.locator('[data-place=keelung]').click()
    await p.waitForFunction(()=>document.querySelector('#poster').src.includes('keelung/')&&document.querySelector('#poster').naturalWidth===1280)
    assert(await p.locator('#fallback').isVisible())
    assert(!(await p.locator('canvas').isVisible()))
    console.log('fallback OK')
    await p.close()
    continue
  }
  await p.waitForSelector('canvas')
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await p.screenshot({path:'work/echo/ui-'+w+'.jpg'})
  const sample=()=>p.evaluate(()=>{
   const b=document.createElement('canvas');b.width=80;b.height=50
   const g=b.getContext('2d');g.drawImage(document.querySelector('canvas'),0,0,b.width,b.height)
   return g.getImageData(0,0,b.width,b.height).data.reduce((x,y,i)=>x+(i%4===3?0:y),0)
  })
  const pick=async(group,value)=>{
    const b=p.locator('#'+group+' button[value="'+value+'"]')
    await b.click()
    await p.waitForFunction(([group,value])=>document.querySelector('#'+group+' button[aria-pressed=true]')?.value===value,[group,value])
    return sample()
  }
  const initial=await sample()
  const city=await pick('layers','1000'),pure=await pick('layers','0')
  assert(city>initial&&initial>pure)
  const short=await pick('memory','0.08'),long=await pick('memory','2.8')
  assert(long>pure&&pure>short)
  await pick('layers','1000')
  const cut=await pick('slices','hour'),ribbon=await pick('slices','flow')
  assert.notEqual(cut,ribbon)
  assert.deepEqual(await p.locator('#hours span').allTextContents(),['04:00','10:00','16:00','22:00','04:00'])
  await p.locator('#clock').press('ArrowRight')
  await p.waitForFunction(()=>document.querySelector('output').textContent==='16:01')
  await p.locator('#play').click()
  await p.waitForFunction(()=>Number(document.querySelector('#clock').value)>965)
  await p.locator('#play').click()
  await p.locator('#home').click()
  await p.waitForFunction(()=>document.querySelector('output').textContent==='20:00')
  assert.equal(await sample(),initial)
  const gate=p.locator('#gate')
  const box=await gate.boundingBox()
  if(w<400)await p.touchscreen.tap(box.x+box.width*.75,box.y+box.height*.4)
  else await p.mouse.click(box.x+box.width*.75,box.y+box.height*.4)
  await p.waitForFunction(()=>Math.abs(+document.querySelector('#gate').value-750)<20)
  const [file]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()])
  assert.equal(file.suggestedFilename(),'Tainan-moment-2000.jpg')
  await file.saveAs('work/echo/saved-'+w+'.jpg')
  if(w===390){
   // Exercise the manual fallback without touching the machine clipboard.
   await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:null}))
   await p.locator('#share').click()
   const link=await p.locator('#address').inputValue()
   assert.equal(new URL(link).searchParams.get('gate'),await gate.inputValue())
   assert.equal(new URL(link).searchParams.get('at'),'1200')
   await pick('memory','2.8')
   await pick('slices','flow')
   await p.locator('#clock').press('ArrowRight')
   await p.waitForFunction(()=>document.querySelector('output').textContent==='16:01')
   const before=await sample()
   await p.locator('[data-place=keelung]').click()
   await p.waitForSelector('canvas')
   assert.equal(await p.locator('output').textContent(),'16:01')
   assert.equal(await p.locator('#memory [aria-pressed=true]').getAttribute('value'),'2.8')
   assert.equal(await p.locator('#slices [aria-pressed=true]').getAttribute('value'),'flow')
   assert.notEqual(await sample(),before)
   await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>{window.testLink=url}}}))
   await p.locator('#share').click()
   const harbour=await p.evaluate(()=>window.testLink)
   assert.equal(new URL(harbour).searchParams.get('place'),'keelung')
   await p.goto(harbour,{waitUntil:'domcontentloaded'})
   await p.waitForSelector('canvas')
   assert.equal(await p.locator('output').textContent(),'16:01')
   await p.locator('[data-place=tainan]').click()
   await p.waitForSelector('canvas')
   assert.equal(await sample(),before)
   console.log('shared view',harbour)
  }
  assert.deepEqual(issues,[])
  console.log(w,{short,pure,long,cut,ribbon})
  await p.close()
 }
 const cut=await browser.newPage({ignoreHTTPSErrors:true})
 cut.setDefaultTimeout(45000)
 await cut.goto(base+'?cut=24',{waitUntil:'domcontentloaded'})
 await cut.waitForSelector('canvas')
 assert.equal(await cut.locator('output').textContent(),'16:00')
 assert.equal(await cut.locator('#slices [aria-pressed=true]').getAttribute('value'),'hour')
 await cut.goto(new URL('../',base).href,{waitUntil:'domcontentloaded'})
 await cut.locator('[data-t="33"]').click()
 await cut.waitForFunction(()=>document.querySelector('video').currentTime>33)
 const minute=await cut.locator('video').evaluate(v=>{v.pause();return Math.round(v.currentTime*30)+240})
 await cut.locator('[data-film="light"]').click()
 await cut.waitForFunction(()=>document.querySelector('video').currentTime>=33)
 await cut.locator('#echo').click()
 await cut.waitForSelector('canvas')
 assert.equal(Number(await cut.locator('#clock').inputValue()),minute)
 assert.equal(await cut.locator('#gate').inputValue(),'0')
 console.log('handoff',minute)
 console.log('PASS',base)
}finally{await browser.close()}
