// Exercise direct links against the real Worker. Stop once the clone has been
// constructed. Model rendering is covered by verify_landmark_scenes.
import assert from 'node:assert/strict'
import { launchCloud,routeTiles } from '../art/cloud.mjs'
import cards from '../../public/landmarks/index.json' with {type:'json'}
import {galleryAt} from '../../web/places/landmark-studio/edition.js'
for(const {id,name,lon,lat} of cards){
 const card={center:{lon,lat},title:name,size_m:800}
 assert.equal(galleryAt(card),id)
 for(const change of [{title:'Nearby'},{size_m:900},{shape:{kind:'circle'}},{center:{lon:lon+1e-7,lat}}]){
  assert.equal(galleryAt({...card,...change}),null)
 }
}
console.log('PASS precise routes',cards.length)
const base=process.env.BASE||'http://127.0.0.1:4386/'
const north=cards.find(c=>c.id==='chengen')
const browser=await launchCloud()
try{
 const ctx=await browser.newContext({viewport:{width:1100,height:760},ignoreHTTPSErrors:true})
 await routeTiles(ctx)
 await ctx.route(/tiles\.openfreemap\.org/,r=>r.abort())
 const page=await ctx.newPage()
 // Save the actual generated records, without waiting for optional thumbnails.
 async function generated(){
  await page.waitForFunction(()=>document.body.classList.contains('viewing')&&Object.values(window.__dioramaPacks||{}).length>0,null,{timeout:100000})
  return page.evaluate(()=>{
   const [name,pack]=Object.entries(window.__dioramaPacks)[0]
   return {name,title:pack.meta.title,center:pack.meta.center,url:location.href,
    recent:JSON.parse(localStorage.getItem('diorama.places'))}
  })
 }
 const nearby=base+'web/?lon=121.5113132&lat=25.0477289&size=0.8&style=city&title=Nearby'
 await page.goto(nearby,{waitUntil:'domcontentloaded'})
 const prior=await generated()
 assert.equal(prior.title,'Nearby')
 assert.equal(prior.center.lon,121.5113132)
 async function visit(){
  await page.goto(base+'landmarks/#chengen',{waitUntil:'domcontentloaded'})
  await page.locator('#chengen a').click()
  const card=await generated()
  console.log(card.title,card.center,card.name)
  assert.equal(card.title,north.name)
  assert.equal(card.center.lon,north.lon)
  assert.equal(card.center.lat,north.lat)
  const query=new URL(card.url).searchParams
  assert.equal(query.get('lon'),String(north.lon))
  assert.equal(query.get('lat'),String(north.lat))
  assert.equal(query.get('title'),north.name)
  assert(!query.has('landmark'))
  assert(card.recent.some(c=>c.name===prior.name&&c.title==='Nearby'&&c.center.lon===prior.center.lon))
  return card
 }
 const card=await visit()
 assert.notEqual(card.name,prior.name)
 await page.goto(nearby,{waitUntil:'domcontentloaded'})
 const normal=await generated()
 assert.equal(normal.title,prior.title)
 assert.deepEqual(normal.center,prior.center)
 // An existing record with the same four-decimal key must survive too.
 await page.evaluate(({name,lon,lat})=>{
   const list=JSON.parse(localStorage.getItem('diorama.places')).filter(c=>c.title==='Nearby')
   list.unshift({name,center:{lon:lon+0.00001,lat},title:'Pinned',thumb:'keep',size_m:800})
   localStorage.setItem('diorama.places',JSON.stringify(list))
 },{name:'g25.0477_121.5112_800',...north})
 const again=await visit()
 assert(again.recent.some(c=>c.title==='Pinned'&&c.thumb==='keep'&&c.center.lon===north.lon+0.00001))
 assert.equal(again.name,card.name)
 // An ordinary link with its own caption at the same centre may pick its
 // saved place. A matching card visited a moment ago cannot take it over.
 await page.evaluate(({lon,lat})=>{
  const list=JSON.parse(localStorage.getItem('diorama.places')).filter(c=>c.gallery)
  list.push({name:'g25.0477_121.5112_800',center:{lon,lat},title:'Custom',size_m:800})
  localStorage.setItem('diorama.places',JSON.stringify(list))
 },north)
 await page.goto(base+'web/?lon='+north.lon+'&lat='+north.lat+'&size=0.8&title=Custom',{waitUntil:'domcontentloaded'})
 assert.equal((await generated()).title,'Custom')
 console.log('PASS exact North Gate, preserved nearby history and colliding key')
}finally{await browser.close()}
