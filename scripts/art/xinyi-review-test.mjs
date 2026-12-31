import { launchCloud } from './cloud.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const browser=await launchCloud();
const root=(process.env.OUT||'work/release')+'/';
try {
  const page=await browser.newPage({viewport:{width:390,height:830}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://review.test/**', async route=>{
    const file=new URL(route.request().url()).pathname.slice(1);
    if(file==='index.html') return route.fulfill({path:process.argv.includes('--single')?root+'Xinyi-review.html':'scripts/art/xinyi-review.html'});
    if(/^stills\/[a-z]+-(after|before)\.jpg$/.test(file)) return route.fulfill({path:root+file});
    if(file!=='Xinyi-1700-0630.mp4') return route.abort();
    const data=fs.readFileSync(root+file);
    const start=Number(route.request().headers().range?.match(/bytes=(\d+)-/)?.[1]||0);
    await route.fulfill({status:206,contentType:'video/mp4',headers:{
      'accept-ranges':'bytes','content-range':'bytes '+start+'-'+(data.length-1)+'/'+data.length
    },body:data.subarray(start)});
  });
  await page.goto('http://review.test/index.html');
  await page.waitForFunction(()=>document.querySelector('video').readyState>=2);
  const stats=await page.evaluate(async()=>{
    const v=document.querySelector('video');
    for (const b of document.querySelectorAll('[data-shot]')) {
      b.click();
      await Promise.all([...document.images].map(i=>i.decode()));
    }
    const s=document.querySelector('input');
    s.value=33;s.oninput();
    document.querySelector('[data-rate=".5"]').click();
    await v.play();
    await new Promise(resolve=>v.addEventListener('timeupdate',resolve,{once:true}));
    v.pause();
    return [v.videoWidth,v.videoHeight,v.playbackRate,document.body.scrollWidth,document.querySelector('#divider').style.left];
  });
  assert.deepEqual(stats.slice(0,3),[896,576,.5]);
  assert(stats[3]<=390 && stats[4]==='33%');
  for(const [n,clock] of [[33,'10/01 17:41'],[126,'10/01 20:45'],[168,'10/01 22:30'],[204,'10/02 00:00'],[240,'10/02 02:30'],[307,'10/02 05:46']]){
    await page.click('[data-frame="'+n+'"]');
    await page.waitForFunction(n=>{const v=document.querySelector('video');return !v.seeking&&Math.floor(18*v.currentTime)===n},n);
    await page.waitForFunction(clock=>document.querySelector('output').value===clock,clock);
  }
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(()=>Math.floor(18*document.querySelector('video').currentTime)),306);
  await page.screenshot({path:root+'mobile.png'});
  assert.deepEqual(errors,[]);
  console.log('Review playback, seeking, frame step, slider, 12 images, mobile layout passed.');
} finally { await browser.close() }
