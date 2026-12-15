// Generate north-up masks from the actual viewer, then compare with independent observations.
// node scripts/verify/compare_cover.mjs <preview URL> <run name> [site ...]
// node scripts/verify/compare_cover.mjs --score <run name> [site ...]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { SITES } from './verify_taiwan_samples.mjs';

const [url,run,...ids]=process.argv.slice(2);
if(!/^[\w-]+$/.test(run||'') || !url)throw Error('Specify preview URL or --score, then a run name');
const root='work/landscape/satellite',dir=root+'/'+run;
const sites=SITES.filter(([id])=>!ids.length||ids.includes(id));
if(!sites.length||ids.some(id=>!sites.some(s=>s[0]===id)))throw Error('Unknown site');
await mkdir(dir,{recursive:true});
const results=[];
let browser;
if(url!=='--score'){
  const {chromium}=await import('playwright');
  browser=await chromium.launch({channel:'chrome',headless:true});
}
function score(mask,ref,kind){
 let hit=0,extra=0,miss=0,valid=0;
 for(let i=0;i<mask.length;i++){
   if(!ref[i])continue;
   valid++;
   if(mask[i]===kind && ref[i]===kind)hit++;
   else if(mask[i]===kind)extra++;
   else if(ref[i]===kind)miss++;
 }
 const union=hit+extra+miss;
 return {valid,hit,extra,miss,iou:union?+(hit/union).toFixed(4):null};
}
async function capture(site){
 const [id,,,lon,lat]=site;
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
   await page.goto(new URL('/web/?lon='+lon+'&lat='+lat+'&size=1.6',url).href,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.body.classList.contains('loaded')&&document.querySelector('#viewer').contentWindow.__diorama?.ready,null,{timeout:45000});
   await page.waitForFunction(()=>!document.querySelector('#viewer').contentDocument.getElementById('farmStatus').textContent.includes('讀取'));
   const data=await page.evaluate(()=>{
    const p=Object.values(window.__dioramaPacks)[0],w=document.querySelector('#viewer').contentWindow;
    const status=w.document.getElementById('farmStatus').textContent;
    return {mask:w.__diorama.surfaceMask(),ref:Array.from(p.cover.cells),n:p.cover.n,
      audit:p.meta.satellite,status,trees:p.trees.byteLength/12,modelMs:p.meta.timing_ms.total};
   });
   if(errors.length||/未完整|未載入/.test(data.status))throw Error(id+' '+errors.join(' ')+' '+data.status);
   await writeFile(dir+'/'+id+'.json',JSON.stringify(data));
   return data;
 }finally{await page.close()}
}
try{
 for(const site of sites){
   const [id]=site;
   const {mask,ref,n,...details}=browser?await capture(site):JSON.parse(await readFile(dir+'/'+id+'.json'));
   if(mask.length!==25600||ref.length!==n*n)throw Error('Invalid mask');
   const classes=mask.map((v,i)=>ref[Math.floor((Math.floor(i/160)+.5)*n/160)*n+Math.floor((i%160+.5)*n/160)]);
   const row={id,...details,water:score(mask,classes,80),fields:score(mask,classes,40)};
   try{
     const s2=await readFile(root+'/s2/'+id+'.bin');
     if(s2.length!==mask.length || s2.some(v=>v>2))throw Error('Invalid Sentinel grid');
     row.sentinel=score(mask,s2.map(v=>v===2?80:v),80);
   }catch(e){if(e.code!=='ENOENT')throw e}
   results.push(row);
   console.log(id,row.water.iou,row.fields.iou,row.sentinel?.iou);
 }
}finally{await browser?.close()}
await writeFile(dir+'/scores.json',JSON.stringify(results,null,2));
