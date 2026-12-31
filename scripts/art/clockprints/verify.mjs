import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-gpu']})
try{
 const p=await b.newPage({viewport:{width:1280,height:850},hasTouch:true})
 p.setDefaultTimeout(35000)
 const errs=[];p.on('pageerror',e=>{console.log(e.message);errs.push(e.message)})
 await p.setContent(fs.readFileSync('Somewhere-Time.html','utf8'),{waitUntil:'domcontentloaded'})
 const wait=i=>p.waitForFunction(i=>mode===i&&$('#loading').hidden,i)
 const pick=async i=>{await p.locator('nav button').nth(i).click();await wait(i)}
 await wait(0)
 await p.screenshot({path:'desktop.jpg',quality:89})
 await p.locator('#lag').evaluate(el=>{el.value=120;el.dispatchEvent(new Event('input'))})
 await p.locator('#cut button').last().click()
 const bbox=await p.locator('canvas').boundingBox()
 await p.mouse.move(bbox.x+bbox.width*.82,bbox.y+30);await p.mouse.down()
 console.log(await p.locator('#info').innerText())
 assert.match(await p.locator('#info').innerText(),/岸.*河/)
 await p.mouse.move(bbox.x+bbox.width*.6,bbox.y+39)
 await p.mouse.up()
 await p.waitForFunction(()=>!pressed)
 await p.keyboard.press('ArrowRight');await p.keyboard.press('Escape')
 assert.equal(await p.locator('#info').innerText(),'49 個時刻')
 for(let i of [1,2,3]){
  await pick(i);console.log(i,await p.locator('.row').innerText())
  assert.equal(await p.locator('#lag').isVisible(),i<2)
 }
 await pick(4)
 await p.locator('#ritual').click()
 await p.screenshot({path:'vigil-page.jpg',quality:90})
 const before=await p.evaluate(()=>canvas.toDataURL().slice(-30000))
 await p.touchscreen.tap(bbox.x+bbox.width*.831,bbox.y+bbox.height*.21)
 assert.notEqual(before,await p.evaluate(()=>canvas.toDataURL().slice(-30000)))
 await p.locator('#home').click();await p.locator('#play').click()
 await p.waitForFunction(()=>elapsed>9500);await p.locator('#play').click()
 const [download]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()])
 console.log(download.suggestedFilename(),fs.statSync(await download.path()).size)
 await p.setViewportSize({width:390,height:844})
 for(let i of [4,0,1,2,3]){
 await pick(i)
 if(i===0)await p.screenshot({path:'mobile.jpg',quality:87,fullPage:true})
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=390))
 }
 assert.deepEqual(errs,[])
 console.log('All 5 scenes and layouts, scrub, river, gather, motion and PNG passed')
}finally{await b.close()}
