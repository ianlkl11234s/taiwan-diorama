// Generate north-up masks from the actual viewer, then compare with independent observations.
// node scripts/verify/compare_cover.mjs <preview URL> <run name> [site ...]
// node scripts/verify/compare_cover.mjs --score <run name> [site ...]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { largestGaps, waterChanges, waterSummary } from './cover-gaps.mjs';
import { SITES, SENTINEL_CANDIDATES } from './verify_taiwan_samples.mjs';

const [url,run,...ids]=process.argv.slice(2);
if(!/^[\w-]+$/.test(run||'') || !url)throw Error('Specify preview URL or --score, then a run name');
const root='work/landscape/satellite',dir=root+'/'+run;
const sites=SITES.filter(([id])=>!ids.length||ids.includes(id));
if(!sites.length||ids.some(id=>!sites.some(s=>s[0]===id)))throw Error('Unknown site');
await mkdir(dir,{recursive:true});
const results=[],maps=[];
const baseline=process.env.COVER_BASELINE;
const referenceRoot=process.env.COVER_REFERENCE ? root+'/'+process.env.COVER_REFERENCE : root+'/s2';
if(process.env.COVER_REFERENCE && !/^[\w-]+$/.test(process.env.COVER_REFERENCE))throw Error('Invalid reference folder');
if(run==='patrol60')throw Error('Keep the archived patrol60 baseline read-only');
if(baseline===run)throw Error('Use separate baseline and result folders');
if(baseline && !/^[\w-]+$/.test(baseline))throw Error('Invalid baseline name');
let browser;
if(url!=='--score'){
  const {chromium}=await import('playwright');
  browser=await chromium.launch({channel:'chrome',headless:true});
}
async function sentinelGrid(path,site) {
 let bytes;
 try{bytes=await readFile(path+'.bin')}
 catch(e){if(e.code==='ENOENT')return null;throw e}
 const meta=JSON.parse(await readFile(path+'.json'));
 if(bytes.length!==25600 || bytes.some(v=>v>2))throw Error('Invalid Sentinel grid');
 if(meta.site!==site[0] || meta.longitude!==site[3] || meta.latitude!==site[4] ||
    meta.grid.resolution_m!==10 || meta.grid.width!==160 || meta.grid.height!==160 ||
    meta.grid.extent_m.join(',')!=='-800,-800,800,800' || !meta.crs.includes('+proj=tmerc'))
    throw Error('Sentinel alignment mismatch');
 const dates=meta.sources.map(f=>f.datetime.slice(0,10));
 if(dates.length<2 || new Set(dates).size!==dates.length)throw Error('Missing or duplicate observation dates');
 return {mask:bytes.map(v=>v===2?80:v),dates,ids:meta.sources.map(f=>f.id).sort(),method:meta.method};
}
async function sentinelReference(id,site) {
 // Keep historical references in place. Explicit overrides win.
 for(const folder of new Set([referenceRoot,root+'/s2',root+'/p69-reference',root+'/ref72',root+'/ref73',root+'/blind76'])){
   const grid=await sentinelGrid(folder+'/'+id,site);
   if(grid)return {...grid,source:folder.slice(root.length+1)};
 }
 return null;
}

function score(mask,ref,kind,base){
 let hit=0,extra=0,miss=0,valid=0,addedExtra=0;
 for(let i=0;i<mask.length;i++){
   if(!ref[i])continue;
   valid++;
   if(mask[i]===kind && ref[i]===kind)hit++;
   else if(mask[i]===kind){extra++;if(base && base[i]!==kind)addedExtra++;}
   else if(ref[i]===kind)miss++;
 }
 const union=hit+extra+miss;
 return {valid,hit,extra,miss,...(base?{addedExtra,baseExtra:extra-addedExtra}:{}),iou:union?+(hit/union).toFixed(4):null};
}
async function capture(site){
 const [id,,,lon,lat]=site;
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 const errors=[],requests=[];
 page.on('response',res=>{
   if(/worldcover.*pmtiles/.test(res.url()))requests.push({status:res.status(),bytes:Number(res.headers()['content-length'])||0});
 });
 page.on('console',msg=>{
   if(msg.type()==='error' && /Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION/.test(msg.text()))
     errors.push(msg.text().slice(0,500));
 });
 page.on('pageerror',e=>errors.push(e.message));
 try{
   await page.goto(new URL('/web/?lon='+lon+'&lat='+lat+'&size=1.6',url).href,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.body.classList.contains('loaded')&&document.querySelector('#viewer').contentWindow.__diorama?.ready,null,{timeout:45000});
   await page.waitForFunction(()=>!document.querySelector('#viewer').contentDocument.getElementById('farmStatus').textContent.includes('讀取'));
   const data=await page.evaluate(()=>{
    const p=Object.values(window.__dioramaPacks)[0],w=document.querySelector('#viewer').contentWindow;
    const status=w.document.getElementById('farmStatus').textContent;
    const gl=w.document.getElementById('c').getContext('webgl2');
    if(!gl || gl.isContextLost() || !w.__diorama.frames())throw Error('WebGL unavailable');
    if(p.meta.missing.some(m=>m.includes('地景')))throw Error('Landscape unavailable');
    return {mask:w.__diorama.surfaceMask(),base:w.__diorama.surfaceMask(160,true),ref:Array.from(p.cover.cells),n:p.cover.n,
      diagnostics:{basis:'generated counts only',water:p.water.length,treePoints:p.trees.byteLength/12,
        buildings:p.buildings.length,roads:p.roads.length,fields:status.match(/田區 (\d+) 筆/) ? Number(status.match(/田區 (\d+) 筆/)[1]) : null},
      center:p.meta.center,agriculture:w.__diorama.landscape().agriculture,audit:p.meta.satellite,shoreCells:p.meta.sea?.satellite_shore_cells||0,status,trees:p.trees.byteLength/12,modelMs:p.meta.timing_ms.total};
   });
   if(errors.length||/未完整|未載入/.test(data.status))throw Error(id+' '+errors.join(' ')+' '+data.status);
   data.requests=requests;
   await writeFile(dir+'/'+id+'.json',JSON.stringify(data));
   return data;
 }finally{await page.close()}
}
try{
 for(const site of sites){
   const [id]=site;
   const {mask,base,ref,n,...details}=browser?await capture(site):JSON.parse(await readFile(dir+'/'+id+'.json'));
   if(details.center && (details.center.lon!==site[3] || details.center.lat!==site[4]))throw Error('Model center mismatch: '+id);
   if(mask.length!==25600||ref.length!==n*n)throw Error('Invalid mask');
   const classes=mask.map((v,i)=>ref[Math.floor((Math.floor(i/160)+.5)*n/160)*n+Math.floor((i%160+.5)*n/160)]);
   const row={id,label:site[1],kind:site[2],cohort:site[5],...details,water:score(mask,classes,80),fields:mask.includes(40)?score(mask,classes,40):null};
   let previous,independent,dates;
   if(baseline){
     try{
       const prior=JSON.parse(await readFile(root+'/'+baseline+'/'+id+'.json'));
       if(prior.center && (prior.center.lon!==site[3] || prior.center.lat!==site[4]))throw Error('Baseline center mismatch: '+id);
       if(prior.n!==n || prior.ref?.length!==ref.length || prior.ref.some((v,i)=>v!==ref[i]))
         throw Error('WorldCover grid mismatch: '+id);
       previous=prior.mask;
     }
     catch(e){if(e.code!=='ENOENT')throw e}
   }
   if(base && base.length!==mask.length)throw Error('Base mask size mismatch');
   const [primary,companion]=await Promise.all([
     sentinelReference(id,site),
     sentinelGrid(root+'/diagnostic/'+id+'-mndwi',site)
   ]);
   if(primary){
     dates=primary.dates;
     independent=primary.mask;
     row.sentinel=score(mask,independent,80,base);
     row.gaps=largestGaps(mask,independent);
     row.observations={dates,coverage:row.sentinel.valid/mask.length};
     if(!row.sentinel.valid || !primary.method.ndwi)throw Error('Missing primary NDWI observations');
   }
   row.independent_reference=primary ? {status:'verified',source:primary.source,classes:['water']} :
     {status:'unverified',reason:SENTINEL_CANDIDATES.has(id)?'expected reference file is absent':'no independent reference configured'};
   if(!primary && process.env.REQUIRE_SENTINEL==='1' && SENTINEL_CANDIDATES.has(id))
     throw Error('Missing Sentinel observations: '+id);
   if(companion){
     if(!primary || !companion.method.mndwi || primary.ids.join()!==companion.ids.join())
       throw Error('MNDWI requires matching acquisition IDs');
     row.mndwi=score(mask,companion.mask,80,base);
     if(!row.mndwi.valid)throw Error('No clear MNDWI observations');
   }
   if(previous){
     if(independent)row.changes=waterChanges(previous,mask,independent);
     if(!row.fields && previous.includes(40))row.fields=score(mask,classes,40);
     row.before={water:score(previous,classes,80),fields:row.fields?score(previous,classes,40):null,
       sentinel:independent?score(previous,independent,80):null,
       mndwi:companion?score(previous,companion.mask,80):null};
   }
   if (previous && previous.length!==mask.length)throw Error('Baseline size mismatch');
   if (row.sentinel && row.before?.sentinel?.iou!=null) {
     row.regression=row.sentinel.iou==null || row.sentinel.iou<row.before.sentinel.iou;
     if(row.regression)process.exitCode=1;
   }
   const gapCells=Math.max(row.gaps?.miss?.cells||0,row.gaps?.extra?.cells||0);
   row.priority={rank_basis:row.sentinel?'largest contiguous independently-observed water mismatch':'unverified; do not rank as an observed defect',score:row.sentinel?gapCells:null,regression:row.regression||false};
   const encode=m=>m?Buffer.from(m).toString('base64'):null;
   maps.push({name:site[1],cohort:site[5],independent:row.independent_reference,wc:encode(classes),s2:encode(independent),mndwi:encode(companion?.mask),current:encode(mask),prior:encode(previous),dates});
   results.push(row);
   console.log(id,row.water.iou,row.fields?.iou,row.sentinel?.iou);
 }
}finally{await browser?.close()}
await writeFile(dir+'/scores.json',JSON.stringify(results,null,2));
const verified=results.filter(r=>r.sentinel);
const summary={
 current:waterSummary(verified.map(r=>r.sentinel)),
 before:verified.length && verified.every(r=>r.before?.sentinel) ? waterSummary(verified.map(r=>r.before.sentinel)) : null,
 holdout:waterSummary(verified.filter(r=>r.cohort==='holdout').map(r=>r.sentinel))
};
await writeFile(dir+'/summary.json',JSON.stringify(summary,null,2));
// Self-contained, offline review of aligned masks. No map provider keys or web requests.
const template=await readFile(new URL('./cover-report.html',import.meta.url),'utf8');
await writeFile(dir+'/index.html',template.replace('/*DATA*/',JSON.stringify({maps,results,summary}).replaceAll('<','\\u003c')));
