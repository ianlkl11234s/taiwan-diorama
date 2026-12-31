import {chromium} from 'playwright'
import fs from 'node:fs'
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-gpu']})
try{
const p=await b.newPage()
const groups=JSON.parse(fs.readFileSync('sources.json'))
await p.setContent('<canvas></canvas><script>'+fs.readFileSync('slices.js')+';const g=document.querySelector("canvas").getContext("2d",{willReadFrequently:true});var pics=[]</script>')
for(const [j,[mins,paths]] of groups.entries()){
 await p.evaluate(async urls=>{
 pics=await Promise.all(urls.map(async src=>{let i=new Image();i.src=src;await i.decode();return i}))
 g.canvas.width=pics[0].width;g.canvas.height=pics[0].height
 },paths.map(p=>'data:image/jpeg;base64,'+fs.readFileSync(p).toString('base64')))
 for(let [name,n,lag] of [[['Estuary','Daylight','Xinyi','Harbor'][j],25,0],['fine'+j,49,0],['coarse'+j,13,0],...(j===0?[['Yesterday',25,120],['Ferry',49,65]]:[])]){
 let d=await p.evaluate(([m,n,l])=>{slices(g,pics,m,n,l);return g.canvas.toDataURL('image/jpeg',.975).split(',')[1]},[mins,n,lag])
 fs.writeFileSync(name+'.jpg',Buffer.from(d,'base64'))
 }
}
}finally{await b.close()}
