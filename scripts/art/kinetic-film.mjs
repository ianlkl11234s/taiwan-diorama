import fs from 'node:fs';
import assert from 'node:assert/strict';
import {launchCloud} from './cloud.mjs';
import {execFileSync} from 'node:child_process';
const out='work/kinetic', fps=20, count=100;
const story=[
  ['xiangshan-xinyi','breath',317,27], ['xiangshan-xinyi','houses',317,27],
  ['jiufen','blocks',322,32], ['xiangshan-xinyi','layers',311,27],
  ['sun-moon-lake','fold',325,35], ['sun-moon-lake','orbit',325,35]
];
const dir=out+'/frames';
fs.mkdirSync(dir,{recursive:true});
const browser=await launchCloud(),errors=[];
try{
  const page=await browser.newPage({viewport:{width:960,height:720}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500));});
  await page.addScriptTag({path:out+'/stage.js'});
  let key='';
  for(const [j,[site,id,az,tilt]] of story.entries()){
    if(process.argv[2]&&!process.argv.slice(2).includes(id))continue;
    if(site!==key){
      const stats=await page.evaluate(async site=>{
        window.current?.dispose();
        const canvas=window.preview=document.createElement('canvas');
        const stage=window.current=await Kinetic.openPack(canvas,site);
        stage.resize(960,720);
        return stage.stats;
      },site);
      console.log(site,stats); key=site;
    }
    const start=Date.now();
    for(let i=0;i<count;i++){
      const jpg=await page.evaluate(([id,t,az,tilt])=>{
        current.render(id,t,az,tilt); return preview.toDataURL('image/jpeg',.96).split(',')[1];
      },[id,i/(count-1),az,tilt]);
      assert.equal(errors.length,0,errors[0]);
      const data=Buffer.from(jpg,'base64');
      assert.ok(data.length>18000);
      const num=j*count+i;
      fs.writeFileSync(dir+'/'+String(num).padStart(4,'0')+'.jpg',data);
      if(i===0||i===50||i===99)console.log(id,i,Date.now()-start);
    }
  }
} finally {await browser.close();}
execFileSync('ffmpeg',['-v','error','-y','-framerate',String(fps),'-i',dir+'/%04d.jpg','-frames:v',String(story.length*count),'-c:v','libx264','-threads','3','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',out+'/Somewhere-P9.mp4']);
