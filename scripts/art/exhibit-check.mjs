import assert from 'node:assert/strict';
import fs from 'node:fs';
import {launchCloud} from './cloud.mjs';

const file=process.argv[2] || 'work/exhibit/Somewhere-collection.html';
const browser=await launchCloud();
try {
  const page=await browser.newPage({viewport:{width:1320,height:870}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',r=>{if (/^https?:/.test(r.url())) errors.push(r.url());});
  await page.setContent(fs.readFileSync(file,'utf8'));
  await page.screenshot({path:file+'.png'});
  for (const width of [1320,390]) {
    await page.setViewportSize({width,height:870});
    await page.locator('#compare').click();
    await page.locator('input').fill('38');
    const result=await page.evaluate(async()=>{
      let total=0;
      for(const place of document.querySelectorAll('nav button')){
        place.click();
        for(const option of document.querySelectorAll('[data-key]')){
          option.click();
          const image=document.querySelector('#image');
          await image.decode();
          if (!image.naturalWidth || image.src!==document.querySelector('a').href) throw Error('print mismatch');
          if (document.documentElement.scrollWidth>innerWidth+1) throw Error('overflow '+innerWidth);
          if (document.querySelector('#old').hidden!==(option.dataset.key==='before')) throw Error('comparison toggle');
          total++;
        }
      }
      return total;
    });
    assert.equal(result,39);
    await page.locator('#compare').click();
    await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('h1').innerText(),/信義/);
    console.log(width, result,'prints + comparisons, offline');
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
