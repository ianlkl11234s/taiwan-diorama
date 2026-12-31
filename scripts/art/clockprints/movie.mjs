import fs from 'node:fs'
import {chromium} from 'playwright'
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']})
try{
fs.mkdirSync('walk',{recursive:true})
const p=await b.newPage()
p.on('pageerror',e=>console.log(e.message))
await p.setContent('<canvas width="1440" height="810"></canvas><script>'+fs.readFileSync('tide.js')+';const ctx=document.querySelector("canvas").getContext("2d",{willReadFrequently:true}),field=nightWalk(ctx,'+fs.readFileSync('geometry.json')+')</script>')
const start=Date.now()
for(let n=0;n<384;n++){
 const buf=await p.evaluate(t=>{field.draw(t);return ctx.canvas.toDataURL("image/jpeg",.966).split(',')[1]},n/384)
 fs.writeFileSync('walk/'+String(n).padStart(3,'0')+'.jpg',Buffer.from(buf,'base64'))
 if(n%24===0)console.log(n,Date.now()-start)
}
}finally{await b.close()}
