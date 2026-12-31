import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const origin = process.env.PREVIEW || 'http://127.0.0.1:3000';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--no-sandbox', '--disable-gpu'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(20000);
  await page.goto(origin);
  const wait = () =>
    page.waitForFunction(() => {
      let v = document.querySelector('video');
      return v.readyState >= 1 && v.duration > 48 && v.duration < 48.1;
    });
  await wait();
  await page.locator('[data-t="33"]').click();
  await page.waitForFunction(() => document.querySelector('video').currentTime > 33.1);
  await page.evaluate(() => document.querySelector('video').pause());
  const read = () => page.evaluate(() => document.querySelector('video').currentTime);
  const then = await read();
  await page.screenshot({ path: 'work/after/desktop.jpg' });
  for (const id of ['light', 'city', 'pair']) {
    await page.locator('[data-film="' + id + '"]').click();
    await wait();
    await page.waitForFunction(() => document.querySelector('video').currentTime > 33);
    assert(Math.abs((await read()) - then) < 0.1);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-film="city"]').click();
  await wait();
  await page.locator('[data-t="44"]').click();
  await page.waitForFunction(() => document.querySelector('video').currentTime > 44.15);
  await page.evaluate(() => document.querySelector('video').pause());
  await page.screenshot({ path: 'work/after/mobile.jpg' });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
  const urls = await page
    .locator('a')
    .evaluateAll((links) => [
      ...new Set(links.map((l) => l.href).filter((h) => h.startsWith(location.origin))),
    ]);
  for (const url of urls) assert.equal((await fetch(url, { method: 'HEAD' })).status, 200, url);
  const grab = await fetch(origin + '/light.mp4', { headers: { Range: 'bytes=1000-1499' } });
  assert.equal(grab.status, 206);
  assert.equal((await grab.arrayBuffer()).byteLength, 500);
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('a[href="Tainan.zip"]').click(),
  ]);
  assert.equal(fs.statSync(await file.path()).size, fs.statSync('work/after/public/Tainan.zip').size);
  assert.deepEqual(errors, []);
  console.log(
    'Playback, time-preserving switches, mobile overflow, ' +
      urls.length +
      ' links, range and ZIP download OK',
  );
} finally {
  await browser.close();
}
