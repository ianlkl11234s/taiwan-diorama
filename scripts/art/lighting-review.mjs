// Assemble a single, fully offline comparison page and test all its controls.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {launchCloud} from './cloud.mjs';
const dir=process.env.OUT||'work/lights/review';
const list=[
  ['tainan','台南騎樓',true,'看柱子之間的暖光。各戶的玻璃、柱面和地板亮度不同，關著的店仍保留暗面。','直式招牌與橫招退光，仍可從騎樓地坪辨認通行空間。'],
  ['xinyi','101 廣場',false,'高燈沿車道延伸，入口與步行空間的光偏暖。','入口裝飾隨商場退光，公共道路繼續照明。'],
  ['xinyi','信義街屋',true,'同一套騎樓規則套用在台北街屋。留意暖白櫥窗與中性路燈的交界。','留意燈箱、店面和車道的亮度如何分開。'],
  ['tainan','中西區',false,'這個選框沒有清冊點，沿主要道路和商業步道推估照明。','商店逐步打烊，路口維持可辨識的光。'],
  ['jiufen','九份',false,'從山坡看聚落。燈籠光和道路光分開，山林維持暗面。','只有少數點位具備燈高資料，其餘位置推估光域。'],
  ['chishang','池上',false,'留意田間道路。遠離聚落時，推估路燈會降低亮度。','沒有清冊和商場補光，住家退光後留下較弱的道路照明。']
];
for(const [id,place] of [['tainan','台南雨夜'],['xinyi','信義雨夜']]){
  if(fs.existsSync(dir+'/'+id+'-rain-after.jpg')) list.push([id,place,'rain','看濕路上沿視線拉長的倒影和店面暖光。','收店後櫥窗倒影跟著淡去，路燈仍照著濕路。']);
}
const items=list.map(([id,place,close,...tip])=>{
  const {study,lighting,rows}=JSON.parse(fs.readFileSync(dir+'/'+id+'.json'));
  const pairs=(close==='rain'?['rain','rainlate']:close?['bay0','quiet0']:['street','late']).map(name=>{
    const pair=rows.filter(r=>r.name===name);
    assert.deepEqual(pair.map(r=>r.variant),['before','after']);
    assert.deepEqual(pair[0].solar,pair[1].solar);
    assert.deepEqual(pair[0].cam,pair[1].cam);
    return pair.map(({file})=>'data:image/jpeg;base64,'+fs.readFileSync(dir+'/'+file).toString('base64'));
  });
  const data='整個選框　清冊採用 '+lighting.fixtures+' 處　道路推估 '+study.fallback+' 處　步行與入口補光 '+lighting.fills+' 處　騎樓 '+study.fronts+' 面、'+study.bays+' 跨';
  return {place,tip,pairs,data};
});
const path=dir+'/Somewhere-lights.html';
fs.writeFileSync(path,fs.readFileSync('scripts/art/lighting-review.html','utf8').replace('/*REVIEW_DATA*/[]',JSON.stringify(items)));
const browser=await launchCloud();
try{
  const page=await browser.newPage({viewport:{width:390,height:840}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://review.test/**',r=>r.fulfill({path}));
  await page.goto('http://review.test/');
  await page.evaluate(async()=>{
    for (const scene of document.querySelectorAll('[data-scene]')){
      scene.click();
      for (const t of document.querySelectorAll('[data-time]')){
        t.click();
        for(const image of document.images){
          await image.decode();
          if(image.naturalWidth!==1024||image.naturalHeight!==576)throw Error('frame size');
        }
        if(document.body.scrollWidth>390)throw Error('mobile width');
      }
    }
    document.querySelector('[data-scene="0"]').click();
    document.querySelector('[data-time="0"]').click();
    document.querySelector('[data-side="0"]').click();
    if(!document.querySelector('#bar').hidden)throw Error('toggle');
    const slider=document.querySelector('input');
    slider.value=42;slider.oninput();
    if(document.querySelector('#bar').style.left!=='42%')throw Error('slider');
    await Promise.all([...document.images].map(img=>img.decode()));
  });
  await page.screenshot({path:dir+'/mobile.png'});
  assert.deepEqual(errors,[]);
  console.log('Passed',items.length*4,'images,',items.length,'views, 2 times, slider, mobile width.');
} finally {await browser.close()}
