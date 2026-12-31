import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {solarAt,solarDirection} from '../../web/solar.js';

const browser=await chromium.launch({env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1',LP_NUM_THREADS:'4'},executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist']});
try {
  const p=await browser.newPage({viewport:{width:960,height:540},timezoneId:'UTC'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(/shader error|VALIDATE_STATUS|WebGL: INVALID/i.test(m.text()))errors.push(m.text())});
  await p.route(/^https:/,r=>r.abort());
  const base=process.env.BASE||'http://127.0.0.1:4386';
  await p.goto(base+'/web/viewer.html?pack=jiufen&style=city');
  await p.waitForFunction(()=>window.__diorama?.settled,null,{timeout:120000});
  const res=await p.evaluate(()=>{
    const d=__diorama,$=id=>document.getElementById(id);
    const check=(ok,what)=>{if(!ok)throw Error(what)};
    const {key}=d._dbg(), ray=()=>key.position.clone().sub(key.target.position).normalize().toArray();
    $('realSun').click();
    check($('time').max==='1439','time input');
    $('sunDate').value='2026-06-21';$('sunDate').dispatchEvent(new Event('change'));
    document.querySelector('[data-at=sunrise]').click();
    check(key.intensity===0,'sunrise');
    document.querySelector('[data-at=golden]').click();
    const gold=d.solar(),light=ray(),shot=d.snapshot();
    d.setCamera(40,34,3);check(ray().every((x,i)=>x===light[i]),'camera');
    $('sunLive').click();check($('sunLive').checked,'live');
    const now=d.solar();
    $('dayFilm').click();check(!$('sunLive').checked,'no double clock');
    const samples=[0,1,281,576,818,1151,1152,1153,1433,1728,1970,2303,2304].map(n=>{
      d.setCityFrame(n);return {...d.solar(),light:ray(),intensity:key.intensity};
    });
    $('time').value=1439;$('time').dispatchEvent(new Event('input'));
    check(!$('dayFilm').checked && $('timeLabel').textContent==='23:59','scrub');
    $('cameraFilm').click();d.setCityFrame(540);
    check($('cameraFilm').checked,'automatic');d.setCamera(125,41,2);
    check(!$('cameraFilm').checked,'release');
    $('realSun').click();check($('time').max==='1','original');
    d.setSolar('2026-06-21',gold.minute);
    return {gold,light,shot,now,samples};
  });
  assert.deepEqual(res.samples.slice(0,6),res.samples.slice(6,12));
  assert.deepEqual(res.samples[0],res.samples[12]);
  assert.ok(res.shot.includes('solar=2026-06-21'));
  for (const [i,x] of solarDirection(solarAt(121.844,25.109,'2026-06-21',res.gold.minute)).entries())
    assert.ok(Math.abs(x-res.light[i])<1e-6);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(res));
} finally {await browser.close()}
