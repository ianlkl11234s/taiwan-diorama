import {launchCloud} from '../cloud.mjs'
import fs from 'node:fs'
const b=await launchCloud()
try{
const p=await b.newPage()
p.on('console',msg=>console.log(msg.text().slice(0,160)))
await p.goto((process.env.SKY_URL||'http://127.0.0.1:4588/')+'scenes.json')
const ids=await p.evaluate(async()=>{
 const {renderer}=await import('./render.js')
 const c=window.canvas=document.createElement('canvas')
 c.width=1440;c.height=810
 window.r=await renderer(c)
 window.scenes=await (await fetch('./scenes.json')).json()
 return scenes.map(s=>s.id)
})
for(const id of ids){
 if(process.argv.length>2&&!process.argv.slice(2).includes(id))continue
 const result=await p.evaluate(async id=>{
  const s=scenes.find(m=>m.id===id)
  await r.load(s,()=>false)
  const pos=r.draw(s,.5,false)
  return {pos,jpeg:canvas.toDataURL('image/jpeg',.96).split(',')[1]}
 },id)
 console.log(id,result.pos)
 fs.writeFileSync('work/skylight/'+id+'.jpg',Buffer.from(result.jpeg,'base64'))
}
}finally{await b.close()}
