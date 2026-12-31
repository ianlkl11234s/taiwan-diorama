// Fixed low-angle exposures from the shipping miniature. Unit coordinates in metres.
import fs from 'node:fs'
import {launchCloud} from '../cloud.mjs'
import {solarAt} from '../../../web/solar.js'
import assert from 'node:assert/strict'
const date='2026-08-10',root='work/skylight', W=+(process.env.WIDTH||1440)
const places=[
 ['fire','xiangshan-xinyi',[980,195,-488],288,6,39,1070],
 ['veil','sun-moon-lake',[-795,175,-620],62,7,39,355],
 ['storm','jiufen',[920,375,350],263,7,43,1025],
 ['tide','tamsui-estuary',[890,29,-575],297,5.3,32,1095],
 ['blue','jiufen',[-1100,175,890],132,13,45,1150]
]
const browser=await launchCloud()
try{
for(const [id,pack,eye,az,pitch,fov,minute] of places){
 if(process.argv.length>2&&!process.argv.slice(2).includes(id))continue
 const meta=JSON.parse(fs.readFileSync('data/packs/'+pack+'/meta.json'))
 const {lon,lat}=meta.center
 const page=await browser.newPage({viewport:{width:W,height:W*9/16}})
 page.on('pageerror',e=>console.log(id,e.message))
 await page.addInitScript(()=>{let i=2043;Math.random=()=>((i=Math.imul(i,1664525)+1013904223)>>>0)/4294967296})
 await page.goto((process.env.BASE||'http://127.0.0.1:4551')+'/web/viewer.html?pack='+pack+'&exag=1',{waitUntil:'domcontentloaded'})
 await page.waitForFunction(()=>window.__diorama?.settled,null,{timeout:120000})
 const dir=root+'/'+id
 fs.mkdirSync(dir,{recursive:true})
 const sun=[]
 for(const t of [-5,0,5])sun.push(solarAt(lon,lat,date,minute+t))
 fs.writeFileSync(dir+'/view.json',JSON.stringify({id,pack,lon,lat,az,pitch,fov,eye,minute,date,sun},null,2))
 await page.evaluate(()=>{const a=__diorama;a.clean();a.setCityFrame(0);a.setGlass(false);a.setStyle('city');a.setTraffic(false)})
 for(const i of process.env.DRAFT?[1]:[1,0,2]){
 const out=await page.evaluate(({date,minute,eye,az,pitch,fov,mask})=>{
  const d=__diorama,{THREE:T,camera:c,renderer:r,scene:s,ground,model}=d._dbg()
  d.setSolar(date,minute)
  document.querySelector('#dayFilm').checked=true
  d.setCityFrame(Math.round(minute*.8))
  const rad=Math.PI/180
  c.clearViewOffset();c.fov=fov;c.near=.003;c.updateProjectionMatrix()
  c.position.set(eye[0]*.001,eye[1]*.001,-eye[2]*.001).applyMatrix4(model.matrixWorld)
  const vec=new T.Vector3(Math.sin(az*rad),Math.tan(pitch*rad),-Math.cos(az*rad))
  c.lookAt(vec.add(c.position))
  ground.visible=false
  d.renderSync()
  const image=r.domElement.toDataURL().split(',')[1]
  let silhouette
  if(mask){
   const before=s.background
   s.overrideMaterial=new T.MeshBasicMaterial({color:0xffffff,fog:false,toneMapped:false,side:T.DoubleSide})
   s.background=new T.Color(0)
   r.setRenderTarget(null);r.render(s,c)
   silhouette=r.domElement.toDataURL().split(',')[1]
   s.overrideMaterial.dispose();s.overrideMaterial=null;s.background=before
  }
  return {image,silhouette,solar:d.solar(),camera:c.position.toArray(),scale:model.scale.toArray()}
 },{date,minute:minute+(i-1)*5,eye,az,pitch,fov,mask:i===1})
 assert(Math.abs(out.solar.el-sun[i].altitude)<1e-5,JSON.stringify(out.solar))
 for(const [k,v] of [[i,out.image],['mask',out.silhouette]])if(v)fs.writeFileSync(dir+'/'+k+'.png',Buffer.from(v,'base64'))
 console.log(id,i,out.camera,out.scale,Math.round(sun[i].altitude))
 }
 await page.close()
}
}finally{await browser.close()}
