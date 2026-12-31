import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const root=new URL(process.env.BASE||'http://127.0.0.1:4551/')
const url=f=>new URL('art/'+f,root).href
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']})
fs.mkdirSync('work/pages',{recursive:true})
try{
 const p=await browser.newPage({viewport:{width:1280,height:900},ignoreHTTPSErrors:true})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(35000)
 const res=await p.goto(url(''),{waitUntil:'domcontentloaded'})
 assert.equal(res.status(),200)
 await p.waitForFunction(()=>document.querySelector('video').duration>48)
 await p.locator('[data-t="33"]').click()
 await p.waitForFunction(()=>document.querySelector('video').currentTime>33.1)
 await p.evaluate(()=>document.querySelector('video').pause())
 const n=await p.locator('video').evaluate(v=>v.currentTime)
 for(const key of ['city','light','pair']){
  await p.locator('[data-film="'+key+'"]').click()
  await p.waitForFunction(key=>{const v=document.querySelector('video');return v.currentSrc.endsWith('/'+key+'.mp4')&&v.readyState>=2&&!v.seeking&&v.currentTime>33},key)
  const t=await p.locator('video').evaluate(v=>v.currentTime)
  assert(Math.abs(n-t)<.1);console.log('seek',key,t)
 }
 await p.screenshot({path:'work/pages/desktop.jpg'})
 const links=await p.locator('a,img').evaluateAll(nodes=>[...new Set(nodes.map(x=>x.href||x.src).filter(h=>h.startsWith(location.origin)).map(x=>x.split('#')[0]))])
 for(const h of links){
  const status=await p.evaluate(async h=>(await fetch(h,{method:'HEAD'})).status,h)
  assert.equal(status,200,h)
 }
 console.log('links',links.length)
 for(const key of ['city','pair','light']){
  const a=await p.evaluate(async h=>{const r=await fetch(h,{headers:{Range:'bytes=123456-124455'}});return [r.status,r.headers.get('content-range'),(await r.arrayBuffer()).byteLength]},url(key+'.mp4'))
  console.log(key,a);assert.equal(a[0],206);assert.equal(a[2],1000)
 }
 await p.setViewportSize({width:390,height:844})
 const checkWidth=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await checkWidth()
 await p.screenshot({path:'work/pages/mobile.jpg'})
 for(const [f,selector] of [['Somewhere-Time.html',()=>document.getElementById('loading')?.hidden],['Somewhere-Time.html#vigil',()=>document.querySelector('#ritual')?.offsetWidth],['Somewhere-Tide.html',()=>document.querySelector('video')?.readyState>1],['Somewhere-collection.html',()=>document.querySelector('#image')?.naturalWidth>0],['Somewhere-P9.html',()=>!!document.querySelector('#theatre')?.shadowRoot]]){
   await p.goto(url(f),{waitUntil:'domcontentloaded'});await p.waitForFunction(selector);await checkWidth();console.log('open',f,await p.title())
 }
 const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,ignoreHTTPSErrors:true})
 await mobile.goto(new URL('web/',root).href,{waitUntil:'domcontentloaded'})
 assert.equal(await mobile.locator('#gate a[href="../art/"]').evaluate(e=>e.href),url(''))
 assert.equal(await mobile.locator('#artEntrance').evaluate(e=>e.href),url(''))
 for(const entry of ['#editions','#gate']){
  assert.equal(await mobile.locator(entry+' a[href="../building-review/"]').evaluate(e=>e.href),new URL('building-review/',root).href)
  assert.equal(await mobile.locator(entry+' a[href="../landmarks/"]').evaluate(e=>e.href),new URL('landmarks/',root).href)
 }
 await mobile.locator('#gate a[href="../landmarks/"]').click()
 await mobile.waitForSelector('article img')
 assert.equal(await mobile.locator('article').count(),25)
 await mobile.locator('input[type="search"]').fill('白沙岬')
 assert.equal(await mobile.locator('article').count(),1)
 await mobile.locator('article .picture button').click()
 await mobile.locator('article img').evaluate(img=>img.decode())
 assert((await mobile.locator('article img').getAttribute('src')).includes('-area.webp'))
 await mobile.locator('article .compare').click()
 await mobile.locator('dialog img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())))
 const slider=mobile.locator('dialog input[type="range"]')
 await slider.press('ArrowRight')
 assert.equal(await slider.inputValue(),'51')
 await mobile.locator('dialog button').click()
 await mobile.goto(new URL('landmarks/#taichung',root).href,{waitUntil:'domcontentloaded'})
 await mobile.locator('#taichung img').evaluate(img=>img.decode())
 assert(await mobile.locator('#taichung').evaluate(card=>card.getBoundingClientRect().top<innerHeight))
 console.log('25 landmarks, comparison slider, #taichung')
 await mobile.goto(new URL('web/',root).href,{waitUntil:'domcontentloaded'})
 await mobile.locator('#gate a[href="../building-review/"]').click()
 await mobile.waitForSelector('#stage[aria-busy="false"] #pair img')
 await mobile.locator('.brand img').evaluate(img=>img.decode())
 await mobile.locator('#views button').nth(2).click()
 await mobile.waitForFunction(()=>location.hash.endsWith('/2')&&document.querySelector('#stage').getAttribute('aria-busy')==='false')
 await mobile.locator('#modes button').nth(2).click()
 assert.equal(await mobile.locator('#ratio').inputValue(),'0')
 assert.deepEqual(errors,[])
 console.log('PASS',url(''))
}finally{await browser.close()}
