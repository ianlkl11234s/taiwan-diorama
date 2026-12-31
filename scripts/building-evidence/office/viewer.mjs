import {readFileSync} from 'node:fs';
import {build} from 'vite';
import config from '../../../vite.config.js';

function patch(src,anchor,value) {
  if(src.split(anchor).length!==2) throw Error('Check viewer anchor '+anchor);
  return src.replace(anchor,()=>value);
}
// Reuse the full scene, lighting lock, vertex audits and WebGL capture.
// Both sides share the reviewed footprint from relief. Only the office varies.
let hook=readFileSync(new URL('../relief/shoot.js',import.meta.url),'utf8');
hook="import {refineOffice} from '../scripts/building-evidence/office/office.js';\n"+hook;
hook=patch(hook,'setSize(400,300,false)','setSize(1200,900,false)');
hook=patch(hook,'const pair=[bldGeo,g],assemblyMs=',`
  if(site.batch || !landmark) throw Error('Expected office without terrain edits');
  const detailed=list.slice(),office=refineOffice(detailed,landmark,feats,(x,y)=>placePlan?.covers(x,y));
  const next=buildingGeometry(detailed,plan.surface,feats);
  const second=new BuildingPicker(detailed,40);
  markFrontages(next,pois,second,detailed,ruralFinishes(detailed,genPack?.cover,water));
  wallFrames(next,detailed,second);
  verifyFoot(next,office,detailed[office.bid]);
  for(const part of office.sections){
    verifyFoot(next,part,detailed[part.bid]);
    verifyFoot(g,{bid:part.bid},list[part.bid]);
  }
  const pair=[g,next],assemblyMs=`);
// The street pass wraps ordinary roof additions with four independent sheet
// instances. Remove just this cap's skin on After and restore before returning.
hook=patch(hook,'const images=pair.map((geo,k)=>{',`
    const cap=office.sections.find(s=>s.role==='cap');
    const skin=streetParts?.parts.find(p=>p.mesh.name==='skin');
    const panels=skin?.list.filter(o=>o.id===cap.bid);
    if(panels?.length!==4) throw Error('Unreviewed roof skin');
    // A full hide/update would also repopulate nearby streets when a
    // camera crosses the refill threshold. Compact only the four matches.
    const {mesh}=skin,count=mesh.count;
    const records=[mesh.instanceMatrix,mesh.instanceColor].map(attr=>({
      attr,data:attr.array.slice(0,count*attr.itemSize)
    }));
    const positions=records[0].data,keep=[];
    for(let i=0;i<count;i++){
      const match=panels.some(o=>Math.hypot(positions[i*16+12]*1000-o.x,
        positions[i*16+14]*1000+o.y,positions[i*16+13]*1000-o.z)<.001);
      if(!match) keep.push(i);
    }
    if(count-keep.length!==4) throw Error('Missing cap panels');
    const showCap=after=>{
      mesh.count=after?keep.length:count;
      for(const {attr,data} of records){
        const n=attr.itemSize;
        if(after) keep.forEach((i,j)=>attr.array.set(data.subarray(i*n,i*n+n),j*n));
        else attr.array.set(data);
        attr.needsUpdate=true;
      }
    };
    const images=pair.map((geo,k)=>{`);
hook=patch(hook,'info.autoReset=false;', 'if(k) showCap(true);info.autoReset=false;');
hook=patch(hook,'terrainGeo.setIndex(idx);','if(k) showCap(false);terrainGeo.setIndex(idx);');
hook=patch(hook,'return {pose,camera:d.camera(),images};',
  'return {pose,camera:d.camera(),images,roofSkinExcluded:4};');
hook=patch(hook,'return {walls,hold,inspected,metrics','return {office,walls,hold,inspected,metrics');
await build({configFile:false,logLevel:'warn',publicDir:false,base:'./',
  build:{...config.build,outDir:'work/evidence/office/viewer',rollupOptions:{input:config.build.rollupOptions.input.viewer}},
  plugins:[{name:'office-comparison',enforce:'pre',transform(code,id){
    if(id.endsWith('/web/gen/sources.js')) return patch(code,'|| SRC_BASE;', "|| '/tiles/';");
    if(id.endsWith('/web/geometry.js')){
      code=patch(code,'if (b.lm && LANDMARK_BUILDERS[b.lm])','if (b.evidenceBuilder || (b.lm && LANDMARK_BUILDERS[b.lm]))');
      const k='if (b.min_h > 0) zb =',lm='LANDMARK_BUILDERS[b.lm](sol, b, bid';
      code=patch(code,k,'if(b.evidenceBottom!=null) zb=b.evidenceBottom; '+k);
      return patch(code,lm,'(b.evidenceBuilder ?? LANDMARK_BUILDERS[b.lm])(sol, b, bid');
    }
    if(id.endsWith('/web/main.js')){
      const frame='function frame(now) {',render='function renderMain(poster = false, ambient = false) {';
      code=patch(code,frame,frame+' if(window.__still) return;');
      return patch(code,render,render+' if(!window.__expose) return;')+'\n'+hook;
    }
  }}]});
