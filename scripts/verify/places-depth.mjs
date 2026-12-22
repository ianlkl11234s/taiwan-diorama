import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const [site='http://localhost:4625']=process.argv.slice(2);
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
const p=await b.newPage({viewport:{width:1000,height:720},deviceScaleFactor:1});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('console',m=>{if(/Shader Error|INVALID_|精選地點載入失敗|WebGLProgram/.test(m.text()))errors.push(m.text().slice(0,450))});
await p.goto(site+'/web/places/?id=airport',{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.ready,null,{timeout:70000});
const f=p.frames().find(f=>f.url().includes('/web/viewer'));
await p.waitForTimeout(1100);
// Compare the same frame with and without terrain. Inside the opaque
// RCSS grass strip the terrain must not be visible at any sample point.
for(let i=0;i<15;i++){
 const a=await f.evaluate(async i=>{
 const d=__diorama,{model,renderer,terrain,camera,THREE}=d._dbg(),gl=renderer.getContext();
 const g=model.getObjectByName('places-adapter').children.find(o=>o.userData.placeId==='airport');
 d.setCityFrame(210);d.setTime(.4);d.setFloat(false);
 const slope=101/2598,point=(x,z)=>g.localToWorld(new THREE.Vector3(x,.035,-117+(x+1147)*slope+z));
 const dist=[1.95,2.7,4,7,3.5][Math.floor(i/3)];
 d.setCamera(90+i*.37,i<12?56-i*.5:18-i*.3,dist,point(-255,30).toArray());
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
 function pixels(visible){
 terrain.visible=visible;d.renderNow();
 const bytes=new Uint8Array(w*h*4);
 gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
 return bytes;
 }
 const on=pixels(true),off=pixels(false);terrain.visible=true;d.renderNow();
 let bad=0,n=0;
 for(let x=-735;x<200;x+=3) for(const z of [-80,-70,-55,-40,-20,0,20,40,55,65,75,80]){
  const v=point(x,z).project(camera);
  if(Math.max(Math.abs(v.x),Math.abs(v.y))>.94)continue;
  const k=4*(Math.floor(w*(v.x+1)/2)+w*Math.floor(h*(v.y+1)/2));
  if(Math.max(...[0,1,2].map(j=>Math.abs(on[k+j]-off[k+j])))>9)bad++;
  n++;
 }
 return {dist,near:camera.near,bad,n};
 },i);
 console.log(i,a);
 assert(a.n>1000 && a.bad/a.n<.005, 'Terrain leaks through Songshan at pose '+i);
}
assert.deepEqual(errors,[]);
}finally{await b.close()}
