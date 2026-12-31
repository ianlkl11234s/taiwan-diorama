import fs from 'node:fs';
import assert from 'node:assert/strict';
import {launchCloud} from './cloud.mjs';
const dir='work/kinetic';
const browser=await launchCloud();
const errors=[];
try{
  const page=await browser.newPage({viewport:{width:960,height:760},reducedMotion:'reduce'});
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('console',m=>{
    if(/Shader Error|VALIDATE_STATUS|GL_INVALID|Too many active WebGL/i.test(m.text()))errors.push(m.text().slice(0,400));
  });
  const urls=[];
  page.on('request',r=>{if(/^https?:/.test(r.url()))urls.push(r.url());});
  if(!process.env.VIEWER_ONLY){
    await page.setContent(fs.readFileSync(dir+'/Somewhere-P9.html','utf8'));
    const player=page.locator('#theatre');
    const checkReady=async()=>{await player.locator('canvas').waitFor();await player.locator('#status:empty').waitFor({state:'attached'});};
    await checkReady();
    assert.equal(await player.locator('nav button').count(),6);
    const test=async()=>{
      const seen=await player.evaluate(host=>{
        const root=host.shadowRoot, images=new Set();
        for(const button of root.querySelectorAll('nav button')){
          button.click();
          images.add(root.querySelector('canvas').toDataURL('image/jpeg',.9));
        }
        return images.size;
      });
      assert.equal(seen,6);assert.equal(await player.locator('#play').innerText(),'播放');
    };
    await test();
    await player.locator('nav button').nth(3).click();
    await page.screenshot({path:dir+'/screen.png'});
    await player.locator('#play').click();
    await page.waitForFunction(()=>Number(document.getElementById('theatre').shadowRoot.querySelector('input').value)>580);
    await player.locator('#play').click();
    await player.locator('input').fill('360');
    assert.equal(await player.locator('input').inputValue(),'360');
    await player.locator('#repeat').click();
    assert.equal(await player.locator('#repeat').getAttribute('aria-pressed'),'true');
    const downloaded=page.waitForEvent('download');
    await player.locator('#save').click();
    await (await downloaded).saveAs(dir+'/still.png');
    assert.ok(fs.statSync(dir+'/still.png').size>30000);
    for(const id of ['jiufen','sun-moon-lake']){
      await player.locator('#site').selectOption(id);await checkReady();
      await test();console.log(id,'six distinct frames');
    }
    await page.setViewportSize({width:390,height:800});
    await player.locator('nav button').nth(4).click();
    await page.screenshot({path:dir+'/mobile.png'});
    assert.equal(await player.evaluate(host=>host.shadowRoot.querySelector('main').scrollWidth),390);
    assert.equal(urls.length,0);console.log('offline, playback, seeking, repeat, PNG, phone layout OK');
  }
  if(!process.env.OFFLINE_ONLY){
    await page.setViewportSize({width:960,height:720});
    await page.route(/^https:/,r=>r.abort());
    await page.goto((process.env.BASE||'http://127.0.0.1:4437')+'/web/viewer.html?pack=jiufen&style=city');
    await page.waitForFunction(()=>window.__diorama?.settled,null,{timeout:240000});
    const snap=()=>page.evaluate(()=>new URLSearchParams(__diorama.snapshot()).get('cam'));
    const before=await snap();
    for(const [tool,button] of [['film','#paperCinema'],['lens','#artPanel .paperPlay']]){
      await page.locator('#uiBar [data-open="menu"]').click();
      await page.locator('#toolGrid [data-open="'+tool+'"]').click();
      await page.locator(button).click();
      await page.locator('dialog canvas').waitFor();
      await page.locator('dialog #status:empty').waitFor({state:'attached'});
      await page.locator('dialog nav button').nth(2).click();
      if(tool==='film')await page.keyboard.press('Escape');
      else await page.locator('dialog #exit').click();
      await page.locator('dialog canvas').waitFor({state:'detached'});
      await page.locator('#closeTools').click();
      assert.equal(await snap(),before);
      console.log(tool,'opened, restored original camera');
    }
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
