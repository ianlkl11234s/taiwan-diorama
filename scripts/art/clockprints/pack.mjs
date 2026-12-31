import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const {day,night}=JSON.parse(fs.readFileSync('times.json'))
const rows=fs.readFileSync('../release/frames/frames.jsonl','utf8').trim().split('\n').map(x=>JSON.parse(x))
const harbor=JSON.parse(fs.readFileSync('../art-direction/reports/film-harbor.json')).samples
const keys=[[0,1020],[10,1085],[15,1155],[24,1410],[32,1670],[38,1750],[48,1830]]
const match=night.map((_,i)=>{
 let j=keys.findIndex(([n])=>n>i);if(j<0)return rows.at(-1)
 let [n0,t0]=keys[j-1],[n,t]=keys[j],m=t0+(t-t0)*(i-n0)/(n-n0)
 let diff=r=>Math.abs(r.day*1440+r.solar.minute-m)
 return rows.reduce((b,a)=>diff(a)<diff(b)?a:b)
})
const port=Array.from({length:49},(_,i)=>harbor[Math.round((i<12?290+i*70/12:i<36?360+(i-12)*690/24:1050+(i-36)*85/12)/1.25)])
const src=(e,f)=>{const name='../'+f+'/'+String(e.n).padStart(4,0)+'.jpg';assert.equal(createHash('sha256').update(fs.readFileSync(name)).digest('hex'),e.hash);return name}
let groups=[
 [night,night.map((_,i)=>'plates/'+String(i).padStart(2,0)+'.jpg')],
 [day,day.map((_,i)=>'plates/'+(49+i)+'.jpg')],
 [match.map(r=>r.day*1440+r.solar.minute),match.map(e=>src(e,'release/frames'))],
 [port.map(e=>e.lights.minute),port.map(e=>src(e,'art-direction/frames/harbor-59c3847d-768-1'))]
]
fs.mkdirSync('atlas',{recursive:true})
for(let [g,[minutes,paths]] of groups.entries()){
 if(g>=2&&fs.existsSync('atlas/'+g+'_48.webp'))continue
 assert(minutes.every((m,i)=>i===0||m>minutes[i-1]))
 fs.writeFileSync('atlas/'+g+'.list',paths.map(p=>'file ../'+p).join('\n')+'\n')
 execFileSync('ffmpeg',['-v','error','-y','-f','concat','-safe','0','-i','atlas/'+g+'.list','-vf',g<2?'scale=1120:630:flags=lanczos':'format=yuv420p','-c:v','libwebp','-quality',g<2?'85':'89','-compression_level','2','-start_number','0','atlas/'+g+'_%02d.webp'])
 console.log(g,minutes)
}
fs.writeFileSync('sources.json',JSON.stringify(groups))
