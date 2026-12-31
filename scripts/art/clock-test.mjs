import assert from 'node:assert/strict';
import { launchCloud } from './cloud.mjs';
import { solarAt, solarDirection } from '../../web/solar.js';

const browser = await launchCloud();
try {
  const p = await browser.newPage({ viewport: { width: 960, height: 540 }, timezoneId: 'UTC' });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (/shader error|VALIDATE_STATUS|WebGL: INVALID/i.test(m.text())) errors.push(m.text());
  });
  await p.route(/^https:/, (r) => r.abort());
  const base = process.env.BASE || 'http://127.0.0.1:4386';
  await p.goto(base + '/web/viewer.html?pack=jiufen&style=city');
  await p.waitForFunction(() => window.__diorama?.settled, null, { timeout: 240000 });
  if (process.env.PANEL) {
    await p.evaluate(() => {
      const $ = (id) => document.getElementById(id);
      if (!$('realSun').getClientRects().length) {
        document.querySelector('[data-open="light"]')?.click();
        if (!$('realSun').getClientRects().length) $('dockSummary')?.click();
      }
      __diorama.setCityFrame(0);
      __diorama.setSolar('2026-10-01', 720);
      document.querySelector('[data-at=golden]').click();
      $('timeRow').scrollIntoView({ block: 'nearest' });
    });
    await p.waitForTimeout(1200);
    await p.screenshot({ path: process.env.PANEL, timeout: 90000 });
    await p.evaluate(() => document.getElementById('realSun').click());
  }
  const res = await p.evaluate(() => {
    const d = __diorama,
      $ = (id) => document.getElementById(id);
    const check = (ok, what) => {
      if (!ok) throw Error(what);
    };
    const { key } = d._dbg(),
      ray = () => key.position.clone().sub(key.target.position).normalize().toArray();
    $('realSun').click();
    check($('time').max === '1439', 'time input');
    $('sunDate').value = '2026-06-21';
    $('sunDate').dispatchEvent(new Event('change'));
    document.querySelector('[data-at=sunrise]').click();
    check(key.intensity === 0, 'sunrise');
    document.querySelector('[data-at=golden]').click();
    check(
      $('timeLabel').textContent === document.querySelector('[data-at=golden] span').textContent,
      'time rounding',
    );
    const gold = d.solar(),
      light = ray(),
      shot = d.snapshot();
    d.setCamera(40, 34, 3);
    check(
      ray().every((x, i) => x === light[i]),
      'camera',
    );
    $('sunLive').click();
    check($('sunLive').checked, 'live');
    const now = d.solar();
    $('dayFilm').click();
    check(!$('sunLive').checked, 'no double clock');
    const samples = [0, 1, 281, 576, 818, 1151, 1152, 1153, 1433, 1728, 1970, 2303, 2304].map((n) => {
      d.setCityFrame(n);
      return { ...d.solar(), light: ray(), intensity: key.intensity };
    });
    // An HDR/direct transition changes how low-contrast distant fog is mixed.
    // Verify the same render target is retained even when noon has zero bloom.
    const post = [0, 576, 1152].map((n) => {
      d.setCityFrame(n);
      d.renderSync();
      return d.edges().samples;
    });
    check(post[0] !== null && post.every((v) => v === post[0]), 'solar HDR transition');
    $('time').value = 1439;
    $('time').dispatchEvent(new Event('input'));
    check(!$('dayFilm').checked && $('timeLabel').textContent === '23:59', 'scrub');
    $('cameraFilm').click();
    d.setCityFrame(540);
    check($('cameraFilm').checked, 'automatic');
    d.setCamera(125, 41, 2);
    check(!$('cameraFilm').checked, 'release');
    $('realSun').click();
    check($('time').max === '1', 'original');
    d.setSolar('2026-06-21', gold.minute);
    return { gold, light, shot, now, samples, post };
  });
  assert.deepEqual(res.samples.slice(0, 6), res.samples.slice(6, 12));
  assert.deepEqual(res.samples[0], res.samples[12]);
  assert.ok(res.shot.includes('solar=2026-06-21'));
  for (const [i, x] of solarDirection(solarAt(121.844, 25.109, '2026-06-21', res.gold.minute)).entries())
    assert.ok(Math.abs(x - res.light[i]) < 1e-6);
  const cycle = await p.evaluate(async () => {
    const d = __diorama;
    const click = (id) => document.getElementById(id).click();
    const tick = async () => {
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
    };
    click('filmStart');
    await tick();
    click('filmPlay');
    const paused = d.cityTime();
    await tick();
    if (d.cityTime() !== paused) throw Error('pause');
    click('filmPlay');
    await tick();
    click('filmPlay');
    const resumed = d.cityTime();
    if (resumed === paused) throw Error('resume');
    click('filmStart');
    if (d.cityTime() !== 0) throw Error('restart');
    click('filmPlay');
    // Isolate the astronomical clock from the HDR sky bake by using paper.
    // The separate harbour render checks city lighting and the visual seam.
    d.setStyle('card');
    d.setSolar('2026-10-01', 0);
    document.getElementById('dayFilm').checked = true;
    const { renderer, key } = d._dbg();
    const first = [];
    let maxExposureDelta = 0;
    for (let n = 0; n <= 2304; n++) {
      d.setCityFrame(n);
      const i = n % 1152,
        sun = d.solar(),
        exp = renderer.toneMappingExposure;
      if (Math.abs(sun.minute - i * 1.25) > 1e-7 || !Number.isFinite(exp)) throw Error('clock ' + n);
      if (n) maxExposureDelta = Math.max(maxExposureDelta, Math.abs(exp - first[(n - 1) % 1152][0]));
      const values = [exp, sun.az, sun.el, key.intensity, ...key.position.toArray()];
      if (n < 1152) first.push(values);
      else if (values.some((v, j) => v !== first[i][j])) throw Error('diverged ' + n);
    }
    d.renderSync();
    return { paused, resumed, frames: 2305, maxExposureDelta };
  });
  await p.waitForTimeout(500);
  res.cycle = cycle;
  assert.deepEqual(errors, []);
  console.log(JSON.stringify(res));
} finally {
  await browser.close();
}
