import assert from 'node:assert/strict'
import {launchCloud} from '../art/cloud.mjs'
const base=new URL('art/',process.env.BASE||'http://127.0.0.1:4386/')
const browser=await launchCloud()
try{
 const page=await browser.newPage({viewport:{width:1280,height:860},ignoreHTTPSErrors:true})
 const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,ignoreHTTPSErrors:true})
 // Intercept writes in the test browser only. Never read the system clipboard.
 await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{
  writeText:async text=>{window.copied=text}
 }}))
 await phone.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}))
 for(const [view,at,label] of [['light',1230,'20:30'],['city',1500,'翌日 01:00'],['pair',240,'04:00'],['pair',1680,'翌日 04:00']]){
  const link=new URL('?view='+view+'&at='+at,base).href
  for(const p of [page,phone]){
   await p.goto(p===page?link+'&unused=1#film':await page.evaluate(()=>window.copied),{waitUntil:'domcontentloaded'})
   await p.waitForFunction(([view,at])=>{
    const v=document.querySelector('video')
    return v.currentSrc.endsWith('/'+view+'.mp4')&&v.readyState>=2&&!v.seeking&&Math.abs(v.currentTime*30+240-at)<.01
   },[view,at],{timeout:45000})
   assert(await p.locator('video').evaluate(v=>v.paused&&!v.hasAttribute('poster')))
   assert.equal(await p.locator('output').textContent(),label)
   assert.equal(await p.locator('[aria-pressed=true][data-film]').getAttribute('data-film'),view)
   assert.equal(await p.locator('#echo').getAttribute('href'),'echo/?at='+at+'&view='+view)
   await p.locator('#copyMoment').click()
   if(p===page)assert.equal(await p.evaluate(()=>window.copied),link)
   else {
    assert(await p.locator('#copyAddress').isVisible())
    assert.equal(await p.locator('#copyAddress').inputValue(),link)
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   }
  }
  console.log('PASS',label,link)
 }
 await page.goto(new URL('?view=../invalid&at=-1',base).href)
 assert.equal(await page.locator('video').getAttribute('src'),'pair.mp4')
 assert.equal(await page.locator('output').textContent(),'封面 20:00')
}finally{await browser.close()}
