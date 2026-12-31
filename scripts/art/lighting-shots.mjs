import {launchCloud,routeTiles} from './cloud.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const dir=process.env.OUT||'work/lights/review';
fs.mkdirSync(dir,{recursive:true});
const sites={
  tainan:[120.2025,22.993,.9,[208,35,.66,[0,.02,0]]],
  xinyi:[121.5645,25.0335,1.4,[209,43,.36,[.018,.026,.025]]],
  chishang:[121.225,23.097,3,[238,35,2.45,[0,.035,0]]],
  jiufen:[121.8442,25.1095,1.4,[330,35,1.5,[0,.214,0]]],
};
const browser=await launchCloud();
try {
  const ctx=await browser.newContext({viewport:{width:1024,height:576},timezoneId:'UTC'});
  await routeTiles(ctx);
  await ctx.addInitScript(()=>{let x=31027;Math.random=()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296)});
  if(process.env.ECO) await ctx.addInitScript(()=>localStorage.setItem('diorama.quality','eco'));
  for(const [id,[lon,lat,size,view]] of Object.entries(sites)){
    if(process.argv[2]&&!process.argv.slice(2).includes(id))continue;
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.on('console',m=>{if(/shader error|VALIDATE_STATUS|WebGL: INVALID|context lost|too many textures/i.test(m.text())){
      errors.push(m.text());if(errors.length<3) console.error(m.text().slice(0,1500));
    }});
    const url=(process.env.BASE||'http://127.0.0.1:4386')+'/web/?lon='+lon+'&lat='+lat+'&size='+size;
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.settled,null,{timeout:210000});
    const f=page.frames().find(f=>f.url().includes('viewer.html'));
    const stats=await f.evaluate(()=>{
      const d=__diorama;
      d.clean();d.setCityFrame(480);d.setGlass(false);d.setStyle('city');d.setTraffic(false);
      const {blds,buildings,model}=d._dbg();
      const heads=model.getObjectByName('road-light-heads')?.count;
      const types={};
      for(const b of blds){
        const kind=Math.floor(b.lightCode/256);
        types[kind]=(types[kind]||0)+1;
      }
      const {normal}=buildings.geometry.attributes;
      const views=blds.filter(b=>b.arcade?.span && b.arcade.units>=3).map(({arcade:a})=>{
        const [p,q]=[a.p,a.q],x=(p[0]+q[0])/2,y=(p[1]+q[1])/2;
        const first=a.span[0],az=Math.atan2(normal.getX(first),-normal.getZ(first))*180/Math.PI;
        const dist=Math.hypot(x,y);
        const score=dist+Math.abs(a.units-5)*16;
        return {score,view:[az+19,10,.030,[x/1000,(a.floor+2)/1000,-y/1000]]};
      }).sort((a,b)=>a.score-b.score).slice(0,6).map(c=>c.view);
      return {heads,types,lighting:d.lighting(),study:d.lightingStudy(),buildings:blds.length,views};
    });
    console.log(id,stats.lighting,stats.study,stats.heads,stats.types);
    assert(stats.study.width===(process.env.ECO?768:1536));
    assert(!stats.types.NaN);
    const rows=[];
    const shots=[['street',view,1245],['late',view,150],['day',view,720]];
    if(id==='tainan' || id==='xinyi'){
      for(const i of (process.env.SCAN ? stats.views.map((_,i)=>i) : [0])){
        if(stats.views[i]) shots.push(['bay'+i,stats.views[i],1245],['quiet'+i,stats.views[i],150]);
      }
    }
    if(process.env.RAIN && (id==='xinyi'||id==='tainan')){
      shots.push(['rain',view,1245],['rainlate',view,150]);
    }
    for(const [name,cam,m] of shots){
      if(name==='rain') await f.evaluate(()=>__diorama.setWeather('rain',true));
      await f.evaluate(([v,t])=>{
        const d=__diorama;d.setSolar(t===150?'2026-10-02':'2026-10-01',t);
        d.setCamera(...v);d.setCityFrame(480);
      },[cam,m]);
      await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      let reference;
      for(const variant of ['before','after']){
        const {data,...meta}=await f.evaluate(on=>{
          const d=__diorama, {camera,renderer}=d._dbg();
          d.lightingStudy(on);camera.clearViewOffset();d.renderSync();
          return {data:renderer.domElement.toDataURL('image/jpeg',.97).split(',')[1],cam:d.camera(),solar:d.solar(),...renderer.info.memory};
        },variant==='after');
        if(errors.length)throw Error(errors[0].slice(0,1200));
        if(reference)assert.deepEqual(meta.cam,reference.cam);
        reference=meta;
        const file=id+'-'+name+'-'+variant+'.jpg';
        const image=Buffer.from(data,'base64');
        assert(image.length>8000);
        fs.writeFileSync(dir+'/'+file,image);
        rows.push({name,file,variant,...meta});
      }
      console.log(id,name);
    }
    fs.writeFileSync(dir+'/'+id+'.json',JSON.stringify({url,...stats,rows},null,2));
    await page.close();
  }
}finally{await browser.close()}
