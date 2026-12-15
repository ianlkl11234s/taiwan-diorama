#!/usr/bin/env node
// 第四波Chrome WebGL 全面驗收：
// 1. 軌道光帶（象山信義紅／藍線日間＋夜景；圓形臺北車站多軌交會）
// 2. GPU 微縮車流光軌（夜間暖白頭燈＋紅寶石尾燈）
// 3. 高度天際線表現法（霧藍天際漸層＋朱紅 ≥ 60m 高樓篩選）
// 4. 一鍵匯出實測：2400×1740 展覽海報 PNG（直接存檔視覺檢查）、150mm 水密二進位 STL（驗證頭尾與三角面數）、GLB（驗證 glTF 魔數）
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.DIORAMA_URL || 'http://localhost:4385';
const OUT = path.resolve('renders/preview/wave4');
fs.mkdirSync(OUT, { recursive: true });

const errors = [];
const checks = {};

async function main() {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: process.env.DIORAMA_HEADED !== '1',
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/status of 502/.test(m.text())) errors.push('console: ' + m.text());
  });

  // --- 1. 象山・信義（收藏模型）：軌道光帶＋車流＋高度模式＋三格式匯出 ---
  console.log('1) 象山・信義：軌道光帶＋高度模式＋車流光軌...');
  await page.goto(`${BASE}/web/viewer.html?pack=xiangshan-xinyi`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__diorama?.ready === true, { timeout: 35000 });
  await page.waitForTimeout(1400); // 等待非同步 POI 載入

  // 1a. 白天純白模型＋真實捷運軌道光帶（紅線＋藍線）
  const railLines = await page.evaluate(async () => {
    window.__diorama.setStyle('white');
    window.__diorama.setGlass(false, true);
    window.__diorama.setTime(0.42, true);
    const lines = await window.__diorama.setRail(true);
    window.__diorama.setCamera(132, 34, 3.6, [-0.25, 0.06, -0.15]);
    window.__diorama.renderNow();
    return lines;
  });
  checks.xinyi_rail_lines = railLines;
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '01_xinyi_rail_day.png') });

  // 1b. 夜景＋軌道光帶＋微縮車流光軌（雙向頭尾燈）
  const carCount = await page.evaluate(() => {
    window.__diorama.setStyle('paper');
    window.__diorama.setTime(0.96, true);
    const n = window.__diorama.setTraffic(true);
    window.__diorama.setCamera(128, 30, 3.2, [-0.35, 0.06, -0.2]);
    window.__diorama.renderNow();
    return n;
  });
  checks.xinyi_traffic_cars = carCount;
  await page.waitForTimeout(550);
  await page.screenshot({ path: path.join(OUT, '02_xinyi_night_rail_traffic.png') });

  // 1c. 表現法：「高度」天際線（霧藍天際漸層）
  await page.evaluate(() => {
    window.__diorama.setRail(false);
    window.__diorama.setTraffic(false);
    window.__diorama.setStyle('white');
    window.__diorama.setTime(0.42, true);
    window.__diorama.setHeightMode('skyline', 0);
    window.__diorama.setCamera(135, 34, 3.8, [-0.2, 0.06, -0.15]);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '03_xinyi_height_skyline.png') });

  // 1d. 表現法：「高度」篩選 ≥ 60 m（朱紅高塔）
  await page.evaluate(() => {
    window.__diorama.setHeightMode('crimson', 60);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '04_xinyi_height_filter60m.png') });

  // --- 2. 圓形臺北車站：高鐵＋臺鐵＋機捷＋北捷紅藍綠橘多軌光帶交會＋一鍵匯出 ---
  console.log('2) 圓形臺北車站：多軌交會＋一鍵匯出 PNG / STL / GLB...');
  await page.goto(`${BASE}/web/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__app && document.body.classList.contains('static'), { timeout: 25000 });
  await page.evaluate(() => {
    window.__app.generate({
      name: 'w4_tpe_station_circle', title: '臺北車站・博愛特區',
      center: { lon: 121.5170, lat: 25.0462 }, size_m: 2200,
      shape: { kind: 'circle' }, local: true,
    });
  });
  await page.waitForFunction(() => {
    const f = document.getElementById('viewer');
    try { return f?.contentWindow?.__diorama?.ready === true; } catch { return false; }
  }, { timeout: 45000 });
  await page.waitForTimeout(1200);
  const fr = page.frames().find((f) => f.url().includes('viewer.html'));

  const hubLines = await fr.evaluate(async () => {
    window.__diorama.setStyle('paper');
    window.__diorama.setGlass(false, true);
    window.__diorama.setTime(0.42, true);
    const lines = await window.__diorama.setRail(true);
    window.__diorama.setCamera(145, 32, 4.8, [0, 0.04, 0]);
    window.__diorama.renderNow();
    return lines;
  });
  checks.taipei_station_rail_lines = hubLines;
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '05_taipei_hub_circle_rail_day.png') });

  await fr.evaluate(() => {
    window.__diorama.setTime(0.96, true);
    window.__diorama.setTraffic(true);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(550);
  await page.screenshot({ path: path.join(OUT, '06_taipei_hub_circle_rail_night.png') });

  // 實測一鍵匯出：海報 PNG（同時存下真正的 2400×1740 海報檔案供視覺檢查！）
  console.log('3) 實測匯出高畫質展覽海報 PNG、3D 列印 STL、GLB...');
  await fr.evaluate(() => {
    window.__diorama.setStyle('paper');
    window.__diorama.setTime(0.42, true);
    window.__diorama.setTraffic(false);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(250);

  await fr.locator('#exportPanel:not([open]) > summary').click();
  const [dlPoster] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    fr.click('#expPoster'),
  ]);
  const posterPath = path.join(OUT, '07_exported_poster_day.png');
  await dlPoster.saveAs(posterPath);
  checks.export_poster = { filename: dlPoster.suggestedFilename(), bytes: fs.statSync(posterPath).size };

  // 也匯出一張夜景黑裱框展覽海報
  await fr.evaluate(() => { window.__diorama.setTime(0.96, true); window.__diorama.setTraffic(true); window.__diorama.renderNow(); });
  await page.waitForTimeout(250);
  const [dlPosterNight] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    fr.click('#expPoster'),
  ]);
  const posterNightPath = path.join(OUT, '08_exported_poster_night.png');
  await dlPosterNight.saveAs(posterNightPath);
  checks.export_poster_night = { filename: dlPosterNight.suggestedFilename(), bytes: fs.statSync(posterNightPath).size };

  // 實測匯出 150 mm 圓形水密二進位 STL
  const [dlStl] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    fr.click('#expStl'),
  ]);
  const stlPath = path.join(OUT, 'exported_circle_150mm.stl');
  await dlStl.saveAs(stlPath);
  const stlBuf = fs.readFileSync(stlPath);
  const triCount = stlBuf.readUInt32LE(80);
  const expectedBytes = 84 + triCount * 50;
  checks.export_stl = {
    filename: dlStl.suggestedFilename(),
    bytes: stlBuf.length,
    triangles: triCount,
    binaryValid: stlBuf.length === expectedBytes,
  };

  // 實測匯出 GLB
  const [dlGlb] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    fr.click('#expGlb'),
  ]);
  const glbPath = path.join(OUT, 'exported_circle.glb');
  await dlGlb.saveAs(glbPath);
  const glbBuf = fs.readFileSync(glbPath);
  checks.export_glb = {
    filename: dlGlb.suggestedFilename(),
    bytes: glbBuf.length,
    magic: glbBuf.subarray(0, 4).toString('ascii'),
  };

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ checks, errors }, null, 2));
  console.log('=== CHECKS ===\n' + JSON.stringify(checks, null, 2));
  console.log('=== ERRORS ===', errors);
  await browser.close();
  if (errors.length || !checks.export_stl.binaryValid || checks.export_glb.magic !== 'glTF') process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
