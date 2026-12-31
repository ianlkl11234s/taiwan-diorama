import {launchCloud} from '../art/cloud.mjs'
import {solarAt} from '../../web/solar.js'
import {position} from '../../art/sky/render.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'

const list=JSON.parse(fs.readFileSync('art/sky/scenes.json'))
assert.deepEqual(list.map(s=>s.id),['fire','veil','storm','tide','blue'])
for(const s of list){
 for(let i=0;i<21;i++){
  const ref=solarAt(s.lon,s.lat,s.date,s.minute-5+i/2)
  const sample=position(s,i/20)
  assert(Math.abs(ref.altitude-sample.altitude)<.003)
  assert(Math.abs(ref.azimuth-sample.azimuth)<.003)
  if(s.id!=='blue')assert(sample.x>0&&sample.x<1&&sample.y>0&&sample.y<1)
 }
}
const url=process.env.SKY_URL||'http://127.0.0.1:4588/'
const browser=await launchCloud()
fs.mkdirSync('work/skylight',{recursive:true})
try{
 const errors=[]
 for(const mobile of [false,true]){
  const page=await browser.newPage({viewport:{width:mobile?390:1280,height:900},isMobile:mobile,hasTouch:mobile,ignoreHTTPSErrors:true,reducedMotion:'reduce'})
  page.setDefaultTimeout(40000)
  page.on('pageerror',err=>errors.push(err.message))
  page.on('response',res=>{if(res.status()>=400)errors.push(res.url()+' '+res.status())})
  if(mobile)await page.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null})
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('nav button[aria-pressed=true]')
  assert.equal(await page.locator('nav button').count(),5)
  for(const [i,s] of list.entries()){
   if(i!==0)await page.locator('nav button').nth(i).click()
   await page.waitForFunction(id=>document.querySelector('nav button[aria-pressed=true]')?.dataset.id===id,s.id)
   if(mobile){
    await page.waitForSelector('#still')
    await page.locator('#still').evaluate(el=>el.decode())
    assert((await page.locator('#still').getAttribute('src')).endsWith(s.id+'.jpg'))
    assert(await page.locator('.bar').isHidden())
   }else{
    await page.waitForSelector('canvas')
    assert.equal(await page.locator('#play').textContent(),'播放')
    const stats=await page.evaluate(()=>{
     const c=document.createElement('canvas')
     c.width=96;c.height=54
     const g=c.getContext('2d',{willReadFrequently:true})
     function read(t){
      const slider=document.querySelector('#scrub')
      slider.value=t
      slider.dispatchEvent(new Event('input'))
      g.drawImage(document.querySelector('canvas'),0,0,96,54)
      return g.getImageData(0,0,96,54).data
     }
     const a=read(0),b=read(600),a2=read(0)
     const diff=(p,q,r)=>p.reduce((sum,x,i)=>sum+(i>=r[0]&&i<r[1]&&i%4!==3?Math.abs(x-q[i]):0),0)/(r[1]-r[0])
     read(300)
     return [diff(a,b,[0,96*4*27]),diff(a,b,[96*4*43,a.length]),diff(a,a2,[0,a.length])]
    })
    console.log(s.id,stats)
    assert(stats[0]>.35 && stats[1]>.08 && stats[2]<.01)
    if(i===0){
     const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()])
     assert.equal(saved.suggestedFilename(),'fire-1750.jpg')
     assert.equal(await saved.failure(),null)
     await page.locator('#quality').click()
     assert.equal(await page.locator('canvas').evaluate(c=>c.width),1440)
     await page.locator('#play').click()
     await page.waitForFunction(()=>+document.querySelector('#scrub').value>302)
     await page.locator('#play').click()
     await page.locator('#quality').click()
    }
   }
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   if(!i)await page.screenshot({path:'work/skylight/'+(mobile?'mobile':'room')+'.jpg'})
  }
  await page.close()
 }
 assert.deepEqual(errors,[])
 console.log('PASS',url)
}finally{await browser.close()}
