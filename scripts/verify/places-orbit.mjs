// Run from the repository root with Playwright and Chrome installed.
// Optional arguments after the origin restrict the run to specific airports.
import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const [origin='http://localhost:4625',...ids]=process.argv.slice(2);
const fields=JSON.parse(fs.readFileSync('web/places/airfields.json'));
fields.airport={runways:[{a:[-1302,0],b:[1302,0],width:60}]};
const out=process.env.OUT||'work/city-places/orbit';
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const queue=ids.length?ids:Object.keys(fields),fail=[];
async function check(id){
 const page=await browser.newPage({viewport:{width:820,height:600}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(/Shader Error|INVALID_|精選地點載入失敗|WebGLProgram/.test(m.text()))errors.push(m.text().slice(0,250))});
 try{
 await page.goto(origin+'/web/places/?id='+id,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.ready,null,{timeout:90000});
 const f=page.frames().find(f=>f.url().includes('/web/viewer'));
 await page.waitForTimeout(900);
 const result=await f.evaluate(async ({id,runways})=>{
  const d=window.__diorama,{THREE,model,terrain,camera,renderer}=d._dbg();
  const g=model.getObjectByName('places-adapter').children.find(o=>o.userData.placeId===id);
  const planes=[],shadows=[];
  g.traverse(o=>{if(o.userData.spoil)planes.push(o);if(o.name==='aircraft-shadow')shadows.push(o)});
  const plane=planes.find(o=>o.userData.times);
  d.setTime(.4);d.setFloat(false);d.setCityFrame(240);
  const gl=renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  const canvas=document.createElement('canvas');
  canvas.width=900;canvas.height=220;
  const ctx=canvas.getContext('2d');
  const point=(x,z)=>g.localToWorld(new THREE.Vector3(x,.1,z));
  const poses=[],issues=[];
  let shadowPixels=0;
  const snapshots=[0,5,10];
  for(let i=0;i<16;i++){
   const {a,b,width}=runways[(i<3?0:i)%runways.length];
   const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),u=dx/len,v=dz/len;
   const at=(x,z)=>point(a[0]+u*x-v*z,a[1]+v*x+u*z);
   d.setCityFrame(240+i);
   const focus=i<3 && plane ? plane.getWorldPosition(new THREE.Vector3()) : at(len*.5,0);
   const dist=[.20,.28,.44,.72,1.3,2.1,3.5,5,6,4.5,2.8,1.2,4,4,4,4][i];
   d.setCamera(i<12 ? 34+i*31 : (i-12)*90+20,[19,24,35,50,70,48,25,38,62,45,14,12,6,6,6,6][i],dist,focus.toArray());
   await new Promise(r=>requestAnimationFrame(r));
   const read=visible=>{
    terrain.visible=visible;d.renderSync();
    const buf=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);
    return buf;
   };
   const off=read(false),on=read(true);
   if (i===0 && plane) {
    // Check the rendered result too: a visible mesh can be below the apron.
    const visible=shadows.map(s=>s.visible);
    for (const s of shadows) s.visible=false;
    const bare=read(true);
    shadows.forEach((s,j)=>{s.visible=visible[j]});
    d.renderSync();
    for(let k=0;k<bare.length;k+=4)if(bare[k]-on[k]>10)shadowPixels++;
    if(shadowPixels<10) issues.push('no rendered aircraft shadow');
   }
   if(snapshots.includes(i))ctx.drawImage(renderer.domElement,300*snapshots.indexOf(i),0,300,220);
   let bad=0,n=0;
   const suspect=new Map();
   const margin=dist*5;
   for(let x=margin+10;x<len-margin-10;x+=Math.max(2,len/500)){
    for(const z of [-1,-.68,-.35,0,.35,.68,1]){
     const p=at(x,z*(width/2+40)).project(camera);
     if(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))>=1)continue;
     const k=4*(Math.floor(w*(p.x+1)/2)+w*Math.floor(h*(p.y+1)/2));
     if(Math.max(...[0,1,2].map(j=>Math.abs(on[k+j]-off[k+j])))>10)suspect.set(k,(suspect.get(k)||0)+1);
     n++;
    }
   }
   // A ridge may legitimately hide the runway. Move terrain depth
   // backwards without moving its silhouette or changing the lighting.
   // Only count suspect pixels whose colour then matches bare pavement.
   if(suspect.size){
    const mat=terrain.material;
    const {polygonOffset,polygonOffsetFactor,polygonOffsetUnits}=mat;
    Object.assign(mat,{polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:64});
    const biased=read(true);
    Object.assign(mat,{polygonOffset,polygonOffsetFactor,polygonOffsetUnits});
    for(const [k,count] of suspect){
     if(Math.max(...[0,1,2].map(j=>Math.abs(off[k+j]-biased[k+j])))<=10)bad+=count;
    }
   }
   for(const o of planes)if(o.visible && o.position.y<15){
    const s=shadows.find(s=>s.parent===o.parent && Math.hypot(o.position.x-s.position.x,o.position.z-s.position.z)<.01);
    if(!s?.visible || !(s.material.uniforms.alpha.value>0))issues.push('shadow '+i);
   }
   poses.push([i,n,bad,suspect.size,camera.near]);
  }
  return {poses,issues,shadowPixels,planes:planes.length,shadows:shadows.length,strip:canvas.toDataURL('image/jpeg',.91)};
 },{id,runways:fields[id].runways});
 fs.writeFileSync(out+'/'+id+'.jpg',Buffer.from(result.strip.split(',')[1],'base64'));delete result.strip;
 fs.writeFileSync(out+'/'+id+'.json',JSON.stringify({...result,errors}));
 console.log(id,result.planes,result.shadows,result.poses.map(([,n,b])=>b+'/'+n).join(' '),result.issues,errors);
 assert.equal(result.planes,result.shadows);
 assert(id==='RCKW'||result.planes>0);
 assert.deepEqual([...result.issues,...errors],[]);
 assert(result.poses.every(([,n,b])=>n>0 && b<=Math.max(2,n*.005)),'terrain overlap');
 }finally{await page.close()}
}
async function worker(){while(queue.length){
 const id=queue.shift();
 try{await check(id)}catch(e){console.log('FAIL',id,e.message);fail.push(id)}
}}
try{await Promise.all([worker(),worker()])}finally{await browser.close()}
assert.deepEqual(fail,[]);
