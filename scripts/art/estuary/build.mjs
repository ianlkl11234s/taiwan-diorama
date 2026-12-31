import fs from 'node:fs';
import assert from 'node:assert/strict';
import {launchCloud} from '../../scripts/art/cloud.mjs';
const text=fs.readFileSync('fold.html','utf8').replace('__FIRST__',fs.readFileSync('Before-the-First-Light-small.mp4').toString('base64')).replace('__SECOND__',fs.readFileSync('The-River-Remembers-small.mp4').toString('base64'));
fs.writeFileSync('Somewhere-Tide.html', text);
const browser=await launchCloud();
try {
const page=await browser.newPage({viewport:{width:1280,height:920}});
page.setDefaultTimeout(12000);
page.on('pageerror',e=>console.error(e.message));
await page.setContent(text,{waitUntil:'domcontentloaded'});
await page.waitForFunction(()=>document.querySelector('video').readyState>=2);
await page.click('#stop');
await page.waitForFunction(()=>document.querySelector('video').currentTime>15 && !document.querySelector('video').seeking);
await page.screenshot({path:'view.jpg'});
await page.click('[data-id="1"]');
await page.waitForFunction(()=>{let p=document.querySelector('video');return p.currentTime>15 && p.readyState>1&&!p.seeking});
await page.click('#play');await page.waitForFunction(()=>document.querySelector('video').currentTime>15.8);
await page.click('#play');
await page.setViewportSize({width:390,height:820});
assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=390));
await page.screenshot({path:'phone.jpg'});
console.log('Both cuts, pause, seek, playback, desktop and mobile OK');
}finally{await browser.close()}
