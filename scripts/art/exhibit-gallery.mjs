// 使用實拍圖庫製作單檔離線展間。node scripts/art/exhibit-gallery.mjs [圖檔目錄] [輸出位置]
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const source=process.argv[2] || 'work/exhibit/prints';
const output=process.argv[3] || 'work/exhibit/Somewhere-collection.html';
const order=['xinyi','jiufen','chishang','tainan','harbor','lanyu','pinglin'];
const works=order.map(id=>{
  const frames=JSON.parse(fs.readFileSync(path.join(source,id+'.json'),'utf8'));
  for(const [key,info] of Object.entries(frames)){
    const jpeg=fs.readFileSync(path.join(source,id+'-'+key+'.jpg'));
    if(jpeg.readUInt16BE(0)!==0xffd8 || jpeg.readUInt16BE(jpeg.length-2)!==0xffd9) throw Error(id+' '+key);
    info.image='data:image/jpeg;base64,'+jpeg.toString('base64');
  }
  return {id,frames};
});
const template=fs.readFileSync(fileURLToPath(new URL('exhibit-gallery.html',import.meta.url)),'utf8');
fs.writeFileSync(output,template.replace('/*ARCHIVE*/[]',()=>JSON.stringify(works).replaceAll('<','\\u003c')));
console.log(output,works.reduce((a,w)=>a+Object.keys(w.frames).length,0),'prints');
