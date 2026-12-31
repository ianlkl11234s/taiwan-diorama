import fs from 'node:fs'
const read=n=>fs.readFileSync(n,'utf8')
const data=JSON.parse(read('sources.json')).map(([times],i)=>[times,times.map((m,j)=>fs.readFileSync('atlas/'+i+'_'+String(j).padStart(2,'0')+'.webp').toString('base64'))])
fs.writeFileSync('Somewhere-Time.html',read('exhibition.html').replace('__WALK__',()=>read('tide.js')).replace('__SLICES__',()=>read('slices.js')).replace('__GEO__',()=>read('geometry.json')).replace('__DATA__',()=>JSON.stringify(data)))
