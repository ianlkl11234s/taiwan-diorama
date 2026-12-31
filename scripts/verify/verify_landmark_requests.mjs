// Validate the original query, then check which edition the built app
// actually asks the iframe to load. The latter needs no model or map tiles.
import assert from 'node:assert/strict'
import { launchCloud } from '../art/cloud.mjs'
import { requestedLandmark } from '../../web/places/landmark-studio/edition.js'
import { previewIds } from '../../web/places/landmark-studio/reviewed.js'
import cards from '../../public/landmarks/index.json' with {type:'json'}
const checks=[]
for (const {id,name,lon,lat} of cards) {
 const base=new URLSearchParams({lon,lat,size:'0.8',style:'city',title:name,landmark:id})
 const enabled=previewIds.has(id)
 function sample(change={},suffix='',hash='',expect=null,browser=false){
  const q=new URLSearchParams(base)
  for(const [key,value] of Object.entries(change))value===null?q.delete(key):q.set(key,value)
  const raw=q.toString()+suffix
  const actual=requestedLandmark(new URLSearchParams(raw),new URLSearchParams(hash))
  assert.equal(actual,expect,raw+'#'+hash)
  checks.push({query:'?'+raw+(hash?'#'+hash:''),expect,original:q.get('original'),browser:browser&&id==='hayashi'})
 }
 sample({},'','',enabled?id:null,true)
 if(!enabled)continue
 sample({original:'1'},'','v=1&time=0.63&studio=off',id,true)
 for(const size of ['800','800.0','.8','0.80'])sample({size},'','',id,size==='800')
 for(const size of ['0.7','0.81','0.001','0.7999999','800.1','810','0.8km','8e-1','0.80000000000000001',null]){
  sample({size},'','',null,['0.7','0.81','0.8km'].includes(size))
 }
 for(const change of [{lon:lon+'x'},{lat:lat+1e-7},{lon:lon+1e-7},{lat:null},{lon:null},
   {landmark:null},{landmark:'all'},{landmark:'constructor'},{shape:'polygon'},{clip:'1'},{original:'0'}]){
  sample(change,'','',null,!!change.shape)
 }
 for(const field of ['landmark','lon','lat','size','original']){
  sample(field==='original'?{original:'1'}:{},'&'+field+'='+(base.get(field)||'1'),'',null,field==='size')
 }
 for(const hash of ['shape=polygon&ring=bad','v=1&shape=freehand&ring=[]','shape=circle','shape=unknown',
    'ring=[]','shape=polygon&ring=[[0,0],[2,2],[3,1]]','shape=polygon&shape=','size=0.7','original=1','landmark=all']){
  sample({},'',hash,null,hash.includes('ring=bad')||hash.includes('freehand')||hash==='shape=circle')
 }
}
console.log('PASS original links',checks.length,'rejected',checks.filter(c=>!c.expect).length)
if(process.env.BASE){
 const browser=await launchCloud()
 try{
  const p=await browser.newPage({viewport:{width:1100,height:780},ignoreHTTPSErrors:true})
  await p.route(/tiles\.openfreemap\.org|itsmigu\.com\/|google-analytics|googletagmanager/,r=>r.abort())
  await p.route(/\/web\/viewer\.html\?/,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>route check</title>'}))
  const cases=checks.filter(c=>c.browser)
  for(const {query,expect,original} of cases){
   // Reload even for cases differing only in their hash. Capture the
   // request before a deliberately offline Worker can reset the iframe.
   await p.goto('about:blank')
   const target=p.waitForRequest(req=>/\/web\/viewer\.html\?gen=/.test(req.url()))
   await p.goto(new URL('web/'+query,process.env.BASE).href,{waitUntil:'domcontentloaded'})
   const url=new URL((await target).url())
   assert.equal(url.searchParams.get('landmark'),expect,query)
   assert.equal(url.searchParams.get('original'),expect?original:null,query)
  }
  console.log('PASS app → viewer',cases.length)
 }finally{await browser.close()}
}
