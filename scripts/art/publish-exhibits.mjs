// Curate public noncommercial artwork only. Never copy a work directory wholesale.
import fs from 'node:fs'
const read=f=>fs.readFileSync(f,'utf8')
const put=(path,s)=>fs.writeFileSync('art/'+path,s)
const source='scripts/art/'
const back='<a style="color:inherit;font:14px system-ui" href="./#archive">← 某處放映室</a>'
const credits='<a href="./#credits" style="font:14px system-ui;color:inherit">圖資與授權</a>'
const tide=read(source+'estuary/fold.html').replace('data:video/mp4;base64,__FIRST__','Before-the-First-Light.mp4').replace('data:video/mp4;base64,__SECOND__','The-River-Remembers.mp4').replace('<header><b>某處　SOMEWHERE</b>','<header>'+back).replace('</footer>',credits+'</footer>')
put('Somewhere-Tide.html',tide)
const time=source+'clockprints/'
fs.mkdirSync('art/slices',{recursive:true})
const data=JSON.parse(read('work/time/sources.json')).map(([minutes],i)=>[minutes,minutes.map((_,j)=>{
 const file=i+'_'+String(j).padStart(2,'0')+'.webp'
 fs.copyFileSync('work/time/atlas/'+file,'art/slices/'+file)
 return 'slices/'+file
})])
const slices=read(time+'exhibition.html')
 .replace('__WALK__',()=>read(time+'tide.js')).replace('__SLICES__',()=>read(time+'slices.js'))
 .replace('__GEO__',()=>read('work/time/geometry.json')).replace('__DATA__',()=>JSON.stringify(data))
 .replace("p.src='data:image/webp;base64,'+d","p.src=d")
 .replace('<header><b>某處　SOMEWHERE</b>','<header>'+back)
 .replace('show(0)\n','const syncHash=()=>show(location.hash==="#vigil"?4:0);window.addEventListener("hashchange",syncHash);syncHash()\n')
 .replace('blob/dev/data','blob/main/data')
put('Somewhere-Time.html',slices)
fs.mkdirSync('art/prints',{recursive:true})
const works=['xinyi','jiufen','chishang','tainan','harbor','lanyu','pinglin'].map(id=>{
 const frames=JSON.parse(read('work/exhibit/prints/'+id+'.json'))
 for(const [key,info] of Object.entries(frames)){
   const file=id+'-'+key+'.jpg'
   info.image='prints/'+file
   fs.copyFileSync('work/exhibit/prints/'+file,'art/'+info.image)
 }
 return {id,frames}
})
put('Somewhere-collection.html',read(source+'exhibit-gallery.html').replace('/*ARCHIVE*/[]',()=>JSON.stringify(works).replaceAll('<','\\u003c')).replace('</main>',back+'　'+credits+'</main>'))
put('Somewhere-P9.html',read('work/kinetic/Somewhere-P9.html').replace(/[ 	]+$/gm,'').replace('<footer>','<footer>'+back+'　'+credits+'　'))
