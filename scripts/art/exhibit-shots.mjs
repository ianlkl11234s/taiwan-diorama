import {launchCloud,routeTiles} from './cloud.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const dir=process.env.OUT||'work/exhibit/prints';
fs.mkdirSync(dir,{recursive:true});
const sites={
  pinglin:['新北・坪林',121.70466,24.9055,1.6],
  xinyi:['臺北・信義',121.5645,25.0335,1.4],
  jiufen:['新北・九份',121.8442,25.1095,1.4],
  chishang:['臺東・池上',121.225,23.097,3],
  tainan:['臺南・中西區',120.2025,22.993,.9],
  harbor:['高雄・港區',120.29005,22.5959,2.2],
  lanyu:['臺東・蘭嶼',121.5106,22.053,2],
};
const browser=await launchCloud();
try {
  const ctx=await browser.newContext({viewport:{width:1120,height:800},timezoneId:'UTC'});
  await routeTiles(ctx);
  await ctx.addInitScript(()=>{let x=31027;Math.random=()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296)});
  for(const [id,[title,lon,lat,size]] of Object.entries(sites)){
    if(process.argv[2]&&!process.argv.slice(2).includes(id))continue;
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,550))});
    page.on('console',m=>{if(/shader error|VALIDATE_STATUS|WebGL: INVALID|context lost|too many textures|無法切片/i.test(m.text())){
      errors.push(m.text());if(errors.length<3) console.error(m.text().slice(0,900));
    }});
    console.log(id,'loading');
    const url=(process.env.BASE||'http://127.0.0.1:4420')+'/web/?'+new URLSearchParams({lon,lat,size,title});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const ready=()=>page.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.settled,null,{timeout:210000});
    await ready();
    const frame=()=>page.frames().find(f=>f.url().includes('viewer.html'));
    const f=frame(), report={};
    if (process.env.SHELF===id) {
      await f.locator('#uiBar [data-open="menu"]').click({timeout:60000});
      await f.locator('#toolGrid [data-open="lens"]').click();
      await f.locator('#artAuto').waitFor({state:'visible'});
      await page.screenshot({path:dir+'/tools.png'});
      await f.locator('#closeTools').click();
    }
    await f.evaluate(()=>{
      const d=window.__diorama;
      d.clean(); d.setCityFrame(480); d.setTraffic(false);
      d.setSolar('2026-10-17',720);
    });
    for(const mode of ['before','whole','detail',...(['pinglin','jiufen','lanyu'].includes(id)?['contour','wood','acrylic','strata','float','puzzle']:[])]) {
      const {info,jpg}=await f.evaluate(mode=>{
        const d=window.__diorama;
        const info=mode==='before'?d.artInfo():['whole','detail'].includes(mode)?d.artwork(mode==='detail'):d.setArtBase(mode);
        const {camera,renderer}=d._dbg();
        camera.clearViewOffset(); d.renderSync();
        return {info,jpg:renderer.domElement.toDataURL('image/jpeg',.95)};
      },mode);
      assert.ok(info);
      if(mode==='whole'||mode==='wood') console.log(id,mode,info.kind,info.time,info.az,info.el,info.count);
      report[mode]=info;
      fs.writeFileSync(dir+'/'+id+'-'+mode+'.jpg',Buffer.from(jpg.split(',')[1],'base64'));
    }
    fs.writeFileSync(dir+'/'+id+'.json',JSON.stringify(report,null,2));
    if(process.env.SHELF===id) {
      const glb=page.waitForEvent('download');
      await f.evaluate(()=>document.querySelector('#expGlb').click());
      const filename=dir+'/'+id+'.glb';
      await (await glb).saveAs(filename);
      const buf=fs.readFileSync(filename);
      assert.equal(buf.subarray(0,4).toString(),'glTF');
      const gltf=JSON.parse(buf.subarray(20,20+buf.readUInt32LE(12)).toString());
      assert.ok(gltf.meshes.length>10);
      console.log(id,'GLB',gltf.meshes.length,'meshes');
      const saved=await f.evaluate(()=>window.__diorama.snapshot());
      await page.evaluate(()=>document.querySelector('#saveView').click());
      await page.evaluate(()=>document.querySelector('#openGallery').click());
      await page.waitForSelector('#artGallery img');
      await page.screenshot({path:dir+'/shelf.png'});
      const link=await page.getAttribute('#artGallery a','href');
      assert.ok(link.startsWith('?lon='));
      await page.locator('#artGallery a').first().click({timeout:60000});
      await page.waitForURL('**/*#*');
      await ready();
      const restored=await frame().evaluate(()=>window.__diorama.snapshot());
      for(const key of ['solar','palette','edition','artbase','spread','time','cam']) {
        assert.equal(new URLSearchParams(restored).get(key),new URLSearchParams(saved).get(key), key);
      }
      console.log('shelf roundtrip ok');
    }
    const result=await frame().evaluate(()=>{
      const d=window.__diorama;
      d.returnArt(); d.setArtBase('off');
      const {model,solid}=d._dbg();
      return model.visible && solid.visible;
    });
    assert.ok(result);
    await page.close();
    assert.equal(errors.length,0);
  }
} finally { await browser.close(); }
