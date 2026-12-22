// Run with Playwright installed alongside the existing browser checks.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const origin=process.argv[2] || 'http://localhost:4625';
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if (/精選地點載入失敗|GL_INVALID|Shader Error|THREE.WebGLProgram/.test(m.text())) errors.push(m.text());});
  page.on('request',r=>{if (/\/work\/|flight-profile|\/scenes-v7\/|\/preview.html/.test(r.url())) errors.push(r.url());});
  async function check(id) {
    await page.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.ready,null,{timeout:60000});
    const frame=page.frames().find(f=>f.url().includes('/web/viewer'));
    const info=await frame.evaluate(()=>{
      const d=window.__diorama;
      const sample=i=>{
        d.setCityFrame(i);
        const points=[];
        d._dbg().model.getObjectByName('places-adapter')?.traverse(o=>{
          if(o.userData.times || o.name==='passenger') points.push(o.position.toArray());
        });
        return points;
      };
      const a=sample(0),b=sample(288),c=sample(1152);
      const state=d.places();
      const planes=[],shadows=[];
      d._dbg().model.getObjectByName('places-adapter')?.traverse(o=>{
        if(o.userData.spoil) planes.push(o);
        if(o.name==='aircraft-shadow') shadows.push(o);
      });
      const grounded=()=>planes.filter(o=>o.visible && o.position.y<60).every(o=>shadows.some(s=>s.parent===o.parent &&
        s.position.x===o.position.x && s.position.z===o.position.z && s.visible && s.material.uniforms.alpha.value>0));
      const match=grounded();
      sample(288);
      const moved=grounded();
      const layout=document.body.dataset.study;
      const tools=['watch','toolPanel','composition'].every(id=>document.getElementById(id));

      d.setStyle('white');
      d.setTime(.97);
      d.setCityFrame(240);
      d.renderNow();
      return {state,a,b,c,layout,tools,shadowCount:shadows.length,planeCount:planes.length,match,moved,night:d.places()?.night};
    });
    assert(info.state?.active.includes(id),id);
    assert.equal(info.layout,'b');
    assert(info.tools);
    if (id==='RCTP') {
      assert(info.planeCount>=4);
      assert.equal(info.planeCount,info.shadowCount);
      assert(info.match && info.moved);
    }
    assert.deepEqual(info.a,info.c);
    if(info.state.moving) assert.notDeepEqual(info.a,info.b);
    assert(info.night>0.8 || !info.state.moving);
    console.log(id,info.state.active,info.a.length,'moving objects');
    await page.locator('#toMap').click();
    await page.locator('#go').waitFor();
  }
  await page.goto(origin+'/web/',{waitUntil:'domcontentloaded'});
  // 首頁面板：分類數量、選取後切換地圖位置，以及今日某處會回到推薦。
  const chips=page.locator('#presetKinds button');
  await chips.first().waitFor();
  assert.deepEqual(await chips.allTextContents(),['推薦','地標 43','校園 55','機場 17','港口 1']);
  for (const [kind,count] of [['地標',43],['校園',55],['機場',17],['港口',1]]) {
    await page.locator(`#presetKinds [data-kind="${kind}"]`).click();
    assert.equal(await page.locator('#presets .card').count(),count);
    assert.equal(await page.locator('#presetKinds [aria-pressed="true"]').count(),1);
  }
  await page.locator('#presetKinds [data-kind="機場"]').click();
  await page.locator('#presets [data-name="place-RCTP"]').click();
  assert.equal(await page.locator('#presets .card.on').getAttribute('data-name'),'place-RCTP');
  assert.deepEqual(await page.evaluate(()=>[__app.state.lon,__app.state.lat,__app.state.title]),[121.234,25.078,'桃園國際機場']);
  await page.click('#daily');
  assert.equal(await page.locator('#presetKinds [aria-pressed="true"]').getAttribute('data-kind'),'推薦');
  // 舊的 /places/ 連結仍可用。
  await page.goto(origin+'/web/places/',{waitUntil:'domcontentloaded'});
  await page.locator('#category option').first().waitFor({state:'attached'});
  const counts=[];
  for (const cat of await page.locator('#category option').allTextContents()) {
    await page.selectOption('#category',{label:cat});
    counts.push(await page.locator('#place option').count());
  }
  assert.deepEqual(counts,[17,1,43,55]);
  await page.selectOption('#category',{index:0});
  await page.selectOption('#place','RCTP');
  await page.locator('#picker button').click();
  await check('RCTP');
  for(const [id,location] of [['port','22.5959,120.29005'],['ntu','25.017128,121.536774'],['luce','24.178893,120.600546']]){
    await page.fill('#q',location);
    await page.press('#q','Enter');
    await page.click('#go');
    await check(id);
  }
  assert.deepEqual(errors,[]);
  console.log('Picker, map generation, animation and return navigation passed',counts);
} finally { await browser.close(); }
