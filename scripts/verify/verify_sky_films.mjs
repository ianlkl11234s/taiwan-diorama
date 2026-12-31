import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const base=process.env.SKY_URL||'http://127.0.0.1:4551/art/sky/'
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-webgl']})
try{
 const page=await browser.newPage({viewport:{width:390,height:844},ignoreHTTPSErrors:true,hasTouch:true,isMobile:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(60000)
 await page.goto(base,{waitUntil:'domcontentloaded'})
 for(const id of ['fire','veil','storm','tide','blue']){
  await page.locator('[data-id='+id+']').click()
  await page.waitForFunction(id=>document.querySelector('#download').href.endsWith('/'+id+'.mp4'),id)
  await page.locator('#watch').click()
  await page.waitForFunction(()=>document.querySelector('video').currentTime>.08)
  const spec=await page.locator('#clip').evaluate(v=>{v.pause();v.currentTime=11.5;return [v.videoWidth,v.videoHeight,v.duration]})
  assert.deepEqual(spec,[1280,720,16])
  await page.waitForFunction(()=>{const v=document.querySelector('video');return !v.seeking&&v.readyState>=2&&v.currentTime>11.4})
  const range=await page.evaluate(async()=>{
   const res=await fetch(document.querySelector('#download').href,{headers:{Range:'bytes=12345-13344'}})
   return [res.status,(await res.arrayBuffer()).byteLength]
  })
  assert.deepEqual(range,[206,1000])
  await page.locator('#watch').click()
  assert(await page.locator('#still').isVisible())
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  console.log(id,spec,range)
 }
 assert.deepEqual(errors,[])
 console.log('PASS',base)
}finally{await browser.close()}
