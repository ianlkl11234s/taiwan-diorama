// Capture the same shader as the interactive edition. Write silent progressive H.264.
import {launchCloud} from '../cloud.mjs'
import {spawn} from 'node:child_process'
import fs from 'node:fs'
import {once} from 'node:events'
const browser=await launchCloud()
const frames=Number(process.env.FRAMES||384)
const dest=process.env.DEST||'work/skylight'
fs.mkdirSync(dest,{recursive:true})
try{
 const page=await browser.newPage()
 await page.goto((process.env.SKY_URL||'http://127.0.0.1:4588/')+'scenes.json')
 const ids=await page.evaluate(async()=>{
  const {renderer}=await import('./render.js')
  const c=window.frameCanvas=document.createElement('canvas')
  c.width=1280;c.height=720
  window.r=await renderer(c)
  window.scenes=await (await fetch('scenes.json')).json()
  return scenes.map(s=>s.id)
 })
 for(const id of ids){
  if(process.argv.length>2&&!process.argv.slice(2).includes(id))continue
  await page.evaluate(async id=>{window.view=scenes.find(s=>s.id===id);await r.load(view,()=>false)},id)
  const proc=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','24','-c:v','mjpeg','-i','pipe:0','-an','-vf','scale=out_color_matrix=bt709:in_range=full:out_range=tv,format=yuv420p','-c:v','libx264','-preset','fast','-threads','2','-crf','17','-g','24','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',dest+'/'+id+'.mp4'],{stdio:['pipe','ignore','inherit']})
  const done=once(proc,'exit')
  try{
   const start=Date.now()
   for(let i=0;i<frames;i++){
    const jpeg=await page.evaluate(t=>{r.draw(view,t,false);return frameCanvas.toDataURL('image/jpeg',.975).split(',')[1]},i/(frames-1))
    if(!proc.stdin.write(Buffer.from(jpeg,'base64')))await once(proc.stdin,'drain')
    if(i%48===0||i===frames-1)console.log(id,i,Math.round((Date.now()-start)/1000))
   }
  }finally{proc.stdin.end()}
  if((await done)[0]!==0)throw Error('Encoding failed for '+id)
 }
}finally{await browser.close()}
