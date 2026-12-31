import fs from 'node:fs'
const read=n=>JSON.parse(fs.readFileSync('../../data/packs/tamsui-estuary/'+n+'.json'))
const project=([x,y])=>[Math.round((x+145)*.878),Math.round((1210-y)*.878)]
const within=p=>p.some(([x,y])=>x>-140&&x<1580&&y>-140&&y<950)
const streets=read('roads').map(r=>[r.w,r.pts.map(project)]).filter(([,p])=>within(p))
const blocks=read('buildings').map(b=>b.rings[0].map(project)).filter(within)
const river=read('water').find(w=>w.kind==='river').rings[0].map(project)
console.log(streets.length,blocks.length)
fs.writeFileSync('geometry.json',JSON.stringify({streets,blocks,river}))
