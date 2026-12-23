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
  // 奇景會把時間調到夜晚，離開後要回到原本的時間。
  async function wonders(frame) {
    const time=()=>frame.evaluate(()=>+document.getElementById('time').value);
    await frame.evaluate(()=>window.__diorama.setTime(.4));
    const before=await time();
    await frame.locator('#dock [data-open="menu"]:visible').first().click();
    await frame.locator('#toolGrid button',{hasText:'奇景'}).click();
    await frame.waitForFunction(()=>+document.getElementById('time').value>=.9);
    await frame.locator('#backTools').click();
    await frame.waitForFunction(v=>+document.getElementById('time').value===v,before);
    await frame.locator('#toolGrid button',{hasText:'攝影'}).click();
    assert.equal(await frame.locator('#captureLens').count(),0);
    // 世界面板：四組一次只展開一組，統計在資料來源。
    await frame.locator('#backTools').click();
    await frame.locator('#toolGrid button',{hasText:'世界'}).click();
    const groups=()=>frame.evaluate(()=>[...document.querySelectorAll('details[name=world]')].filter(d=>d.open).map(d=>d.id));
    assert.deepEqual(await groups(),['transportPanel']);
    for (const id of ['streetPanel','naturePanel','displayPanel']) {
      await frame.locator('#'+id+' > summary').click();
      assert.deepEqual(await groups(),[id]);
    }
    // 交通圖層在模型就緒後才載入，機器忙時要十秒左右。
    await frame.waitForFunction(()=>/車輛 \d+/.test(document.getElementById('cityCounts').textContent) && !document.getElementById('transitStatus').textContent,null,{timeout:45000});
    await frame.locator('#closeTools').click();
  }
  async function check(id,extra) {
    await page.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.ready,null,{timeout:60000});
    const frame=page.frames().find(f=>f.url().includes('/web/viewer'));
    await extra?.(frame);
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
    await page.locator('#toSwitch').click();
    await page.locator('#toMap').click();
    await page.locator('#go').waitFor();
  }
  await page.goto(origin+'/web/',{waitUntil:'domcontentloaded'});
  // 首頁面板：分類數量、選取後切換地圖位置，以及今日某處會回到推薦。
  const chips=page.locator('#presetKinds button');
  await chips.first().waitFor();
  assert.deepEqual(await chips.allTextContents(),['推薦','地標','校園','機場港口','山城','城市時刻']);
  // 分頁要排在同一行，標籤不能斷行。
  assert.deepEqual(await chips.evaluateAll(all=>all.filter(b=>b.getBoundingClientRect().height>32).map(b=>b.textContent)),[]);
  assert(await page.locator('#presetKinds').evaluate(row=>row.scrollWidth<=row.clientWidth));
  for (const [kind,count] of [['地標',44],['校園',55],['機場港口',18],['山城',4]]) {
    await page.locator(`#presetKinds [data-kind="${kind}"]`).click();
    assert.equal(await page.locator('#presets .card').count(),count);
    assert.equal(await page.locator('#presetKinds [aria-pressed="true"]').count(),1);
  }
  await page.locator('#presetKinds [data-kind="機場港口"]').click();
  await page.locator('#presets [data-name="place-RCTP"]').click();
  assert.equal(await page.locator('#presets .card.on').getAttribute('data-name'),'place-RCTP');
  assert.deepEqual(await page.evaluate(()=>[__app.state.lon,__app.state.lat,__app.state.title]),[121.234,25.078,'桃園國際機場']);
  await page.click('#daily');
  assert.equal(await page.locator('#presetKinds [aria-pressed="true"]').getAttribute('data-kind'),'推薦');
  // 裁切：平常只有三種，自訂先給直線，畫滿三點才出現「完成」。
  assert.deepEqual(await page.locator('#shapePick button').allTextContents(),['方形','圓形','自訂']);
  await page.click('#shapePick [data-sh="custom"]');
  assert.equal(await page.evaluate(()=>__app.state.shapeKind),'polygon');
  assert(!await page.locator('#drawFinish').isVisible());
  await page.waitForTimeout(1500);
  for (const [x,y] of [[700,250],[950,300],[820,520]]) { await page.mouse.click(x,y); await page.waitForTimeout(400); }
  await page.click('#drawFinish');
  assert(await page.evaluate(()=>__app.state.ringLL?.length>=3));
  await page.click('#customPick [data-sh="freehand"]');
  await page.click('#drawPreset');
  assert(await page.evaluate(()=>__app.state.bezierClosed));
  await page.click('#shapePick [data-sh="square"]');
  assert(!await page.locator('#drawCtrl').isVisible());
  // 側欄：更多內容與收合。
  await page.click('#panelMoreBtn');
  assert(await page.locator('#shelf').isVisible());
  await page.click('#panelMoreBtn');
  assert(!await page.locator('#shelf').isVisible());
  await page.click('#panelFold');
  assert(!await page.locator('#go').isVisible());
  await page.click('#panelFold');
  // 城市時刻是最後一個分頁，連結會帶 #moments。
  await page.locator('#presetKinds [data-kind="城市時刻"]').click();
  assert(await page.locator('.moment-card').isVisible());
  assert(!await page.locator('#presets').isVisible());
  assert(await page.locator('#go').isVisible());
  assert(page.url().endsWith('#moments'));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.moment-card').waitFor();
  await page.click('#daily');
  assert(!await page.locator('.moment-card').isVisible());
  // 舊的 /places/ 頁回首頁，?id= 連結直接生成。
  await page.goto(origin+'/web/places/',{waitUntil:'domcontentloaded'});
  await page.waitForURL(u=>!u.pathname.includes('places'));
  await page.locator('#go').waitFor();
  await page.goto(origin+'/web/places/?id=RCTP',{waitUntil:'domcontentloaded'});
  await check('RCTP',wonders);
  for(const [id,location] of [['port','22.5959,120.29005'],['ntu','25.017128,121.536774'],['luce','24.178893,120.600546']]){
    await page.fill('#q',location);
    await page.press('#q','Enter');
    await page.click('#go');
    await check(id);
  }
  // 魚塭地區的世界面板直接展開自然與田園。
  await page.goto(origin+'/web/?lon=120.12068&lat=23.0231&size=1.6&style=city',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#viewer')?.contentWindow?.__diorama?.ready,null,{timeout:60000});
  assert.deepEqual(await page.frames().find(f=>f.url().includes('/web/viewer')).evaluate(()=>
    ['transportPanel','naturePanel','farmPanel'].map(id=>document.getElementById(id).open)),[false,true,true]);
  assert.deepEqual(errors,[]);
  console.log('Panel, shapes, wonders, old links, map generation and return navigation passed');
} finally { await browser.close(); }
