#!/usr/bin/env node
// 多形狀切塊（圓形／任意直線多邊形／手繪平滑曲線）Chrome WebGL 驗收腳本
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.DIORAMA_URL || 'http://localhost:4385';
const OUT = path.resolve('renders/preview/shapes');
fs.mkdirSync(OUT, { recursive: true });

const errors = [];

async function genAndOpen(page, opts) {
  await page.evaluate(() => window.__app.backToMap());
  await page.waitForTimeout(350);
  if (process.env.DIORAMA_EGL) {
    const session=await page.context().newCDPSession(page);
    await session.send('HeapProfiler.collectGarbage');
    console.log('unloaded',await session.send('Memory.getDOMCounters'),
      await session.send('Runtime.getHeapUsage'),
      await page.evaluate(()=>Object.keys(window.__dioramaPacks)));
    await session.detach();
  }
  const t0 = Date.now();
  await page.evaluate((o) => {
    window.__app.generate({
      name: o.name,
      title: o.title,
      center: { lon: o.lon, lat: o.lat },
      size_m: o.size_m,
      shape: o.shape,
      local: true,
    });
  }, opts);
  await page.waitForFunction(() => {
    const f = document.getElementById('viewer');
    try { return f?.contentWindow?.__diorama?.ready === true; } catch { return false; }
  }, null, { timeout: 240000 });
  await page.waitForTimeout(550);
  const fr = page.frameLocator('#viewer');
  const frame = page.frames().find((f) => f.url().includes('viewer.html'));
  return { frame, ms: Date.now() - t0 };
}

async function main() {
  const cloud = process.env.DIORAMA_EGL && await import('../art/cloud.mjs');
  const browser = cloud ? await cloud.launchCloud() : await chromium.launch({
    channel: 'chrome',
    headless: process.env.DIORAMA_HEADED !== '1',
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: cloud ? {width: 1088, height: 680} : {width: 1440, height: 900}, deviceScaleFactor: cloud ? 1 : 2, reducedMotion: cloud ? 'reduce' : 'no-preference' });
  if (cloud) await cloud.routeTiles(ctx,{map:true});
  const page = await ctx.newPage();
  if (cloud) page.setDefaultTimeout(180000);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/status of 502/.test(m.text())) errors.push('console: ' + m.text());
  });

  await page.goto(`${BASE}/web/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__app && document.body.classList.contains('static'), null, { timeout: 25000 });
  await page.waitForTimeout(1200);

  // 1) 地圖頁：圓形選取框預覽
  console.log('1) 地圖頁圓形選取框...');
  await page.click('#shapePick button[data-sh="circle"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '01_map_circle.png') });

  // 2) 地圖頁：手繪曲線自動平滑優化預覽
  console.log('2) 地圖頁手繪曲線平滑預覽...');
  await page.click('#shapePick button[data-sh="custom"]');
  await page.click('#customPick button[data-sh="freehand"]');
  await page.waitForTimeout(250);
  // 模擬一筆略微抖動的手繪有機豆形輪廓（信義區＋象山）
  await page.evaluate(() => {
    const cLon = 121.5704, cLat = 25.0306;
    const raw = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const r = 0.0085 * (1 + 0.28 * Math.cos(2 * a - 0.5) + 0.14 * Math.sin(3 * a) + 0.05 * Math.sin(11 * a));
      raw.push([cLon + Math.cos(a) * r * 1.05, cLat + Math.sin(a) * r * 0.92]);
    }
    window.__app.finalizeCustomShape(raw, 'freehand');
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '02_map_freehand_smooth.png') });

  // 3) 圓形切塊：象山・信義（純白＋圓柱玻璃罩＋紙質透光＋夜景）
  console.log('3) 圓形切塊：象山・信義...');
  const r1 = await genAndOpen(page, {
    name: 'sh_xinyi_circle', title: '象山・信義', lon: 121.5704, lat: 25.0306, size_m: 2400,
    shape: { kind: 'circle' },
  });
  console.log(`   generated in ${r1.ms} ms`);
  await r1.frame.evaluate(() => {
    window.__diorama.setStyle('white');
    window.__diorama.setGlass(true, true);
    window.__diorama.setTime(0.42, true);
    window.__diorama.setView('float');
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '03_xinyi_circle_white_glass.png') });

  await r1.frame.evaluate(() => {
    window.__diorama.setStyle('paper');
    window.__diorama.setGlass(false, true);
    window.__diorama.setTime(0.42, true);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '04_xinyi_circle_paper.png') });

  // 4) 圓形切塊：關渡大橋（翡翠切塊：弧形半透明水體剖面＋紅拱橋）
  console.log('4) 圓形切塊：關渡大橋（弧形水體剖面）...');
  const r2 = await genAndOpen(page, {
    name: 'sh_guandu_circle', title: '關渡大橋', lon: 121.4572, lat: 25.1255, size_m: 2200,
    shape: { kind: 'circle' },
  });
  console.log(`   generated in ${r2.ms} ms`);
  await r2.frame.evaluate(() => {
    window.__diorama.setStyle('jade');
    window.__diorama.setGlass(false, true);
    window.__diorama.setTime(0.42, true);
    window.__diorama.setCamera(150, 26, 5.4, [0, 0.04, 0]);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '05_guandu_circle_jade_water.png') });

  // 5) 任意直線多邊形切塊（六邊斜切信義計畫區）
  console.log('5) 任意直線多邊形切塊：象山・信義...');
  const polyLL = [
    [121.559, 25.036], [121.572, 25.041], [121.582, 25.033],
    [121.578, 25.022], [121.564, 25.023], [121.560, 25.029],
  ];
  const r3 = await genAndOpen(page, {
    name: 'sh_xinyi_polygon', title: '信義多邊切塊', lon: 121.5705, lat: 25.0315, size_m: 2400,
    shape: { kind: 'polygon', ring_ll: polyLL },
  });
  console.log(`   generated in ${r3.ms} ms`);
  await r3.frame.evaluate(() => {
    window.__diorama.setStyle('resin');
    window.__diorama.setGlass(true, true);
    window.__diorama.setTime(0.42, true);
    window.__diorama.setView('float');
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '06_xinyi_polygon_resin.png') });

  // 6) 手繪有機曲線切塊：高雄亞灣 85 大樓（含海港弧形水體切面＋夜景）
  console.log('6) 手繪有機曲線切塊：高雄亞灣...');
  const khRaw = [];
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const rad = 0.0095 * (1 + 0.25 * Math.cos(2 * a + 0.4) - 0.16 * Math.sin(3 * a));
    khRaw.push([120.296 + Math.cos(a) * rad * 1.06, 22.614 + Math.sin(a) * rad * 0.94]);
  }
  const r4 = await genAndOpen(page, {
    name: 'sh_kh85_freehand', title: '高雄亞灣曲線', lon: 120.296, lat: 22.614, size_m: 2600,
    shape: { kind: 'freehand', ring_ll: khRaw },
  });
  console.log(`   generated in ${r4.ms} ms`);
  await r4.frame.evaluate(() => {
    window.__diorama.setStyle('warm');
    window.__diorama.setGlass(false, true);
    window.__diorama.setTime(0.74, true);
    window.__diorama.setCamera(155, 25, 5.4, [0, 0.05, 0]);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '07_kh85_freehand_warm.png') });

  await r4.frame.evaluate(() => {
    window.__diorama.setTime(0.96, true);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '08_kh85_freehand_night.png') });

  console.log('=== ERRORS ===', errors);
  await browser.close();
  if (errors.length) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
