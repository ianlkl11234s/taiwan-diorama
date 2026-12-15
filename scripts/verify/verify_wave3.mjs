#!/usr/bin/env node
// 第三波WebGL 驗收：
// 1. 地圖頁經緯度定位＋底圖切換（臺灣地圖／衛星影像）
// 2. 收藏模型（pack=xiangshan-xinyi）預設 1.0x＋自動補載 9 大類 POI＋左側可收納側欄＋收合狀態摘要
// 3. 新風格「紙質透光 (paper)」日景／近景／夜景 vs 「夕陽暖光 (warm)」
// 4. 全風格選項統一（樹脂沙層也支援時間滑桿、玻璃、浮動）
// 5. POI 游標懸停即時提示（#poiTooltip）
// 6. 自然柔霧多層體積雲（多雲／下雨）
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.DIORAMA_URL || 'http://127.0.0.1:4385';
const OUT = path.resolve('renders/preview/wave3');
fs.mkdirSync(OUT, { recursive: true });

const errors = [];
const checks = {};

async function main() {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: process.env.DIORAMA_HEADED !== '1',
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/status of 502/.test(m.text())) errors.push('console: ' + m.text());
  });

  // --- 1. 地圖頁：經緯度定位＋底圖切換 ---
  console.log('1) 地圖頁：經緯度搜尋與底圖切換...');
  await page.goto(`${BASE}/web/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__app && document.body.classList.contains('static'), { timeout: 25000 });
  await page.waitForTimeout(1500);

  // 測試經緯度輸入
  await page.fill('#q', '25.0337, 121.5648');
  await page.waitForSelector('#results.on div', { timeout: 5000 });
  const coordHint = await page.textContent('#results div');
  await page.press('#q', 'Enter');
  await page.waitForTimeout(600);
  const coordState = await page.evaluate(() => ({ lat: window.__app.state.lat, lon: window.__app.state.lon }));
  checks.coord_search = { dropdown: coordHint, state: coordState };

  // 切換衛星影像底圖截圖
  await page.click('#basemapPick button[data-bm="satellite"]');
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(OUT, '01_map_satellite_coord.png') });

  // 切換臺灣地圖（NLSC）
  await page.click('#basemapPick button[data-bm="emap"]');
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(OUT, '02_map_nlsc_emap.png') });

  // 切回預設淡色
  await page.click('#basemapPick button[data-bm="positron"]');

  // --- 2. 收藏模型（pack=xiangshan-xinyi）統一體驗與預設 1.0x ---
  console.log('2) 收藏模型（pack=xiangshan-xinyi）驗收...');
  await page.goto(`${BASE}/web/viewer.html?pack=xiangshan-xinyi`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__diorama?.ready === true, { timeout: 40000 });
  // 等待非同步 POI 補載完成
  await page.waitForTimeout(1600);

  const initInfo = await page.evaluate(() => ({
    exag: document.getElementById('exagLabel')?.textContent,
    stylesCount: document.querySelectorAll('#picker button').length,
    poiCounts: window.__diorama.poiCounts(),
    summary: document.getElementById('dockSummaryText')?.textContent,
    hasGlass: document.getElementById('glassRow')?.offsetParent !== null,
    hasFloat: document.getElementById('floatRow')?.offsetParent !== null,
  }));
  checks.curated_init = initInfo;

  // 2a. 純白建築（預設 1.0x＋左側展開側欄）
  await page.screenshot({ path: path.join(OUT, '03_sidebar_expanded_1x.png') });

  // 2b. 左側欄收納狀態（顯示狀態摘要條）
  await page.click('#viewerStagePick [data-vstage="1"]');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '04_sidebar_collapsed_summary.png') });
  await page.click('#dockSummary');
  await page.waitForTimeout(400);

  // --- 3. 紙質透光 (paper) vs 夕陽暖光 (warm) ---
  console.log('3) 紙質透光 (paper) 與夕陽暖光 (warm) 對照...');
  await page.evaluate(() => {
    window.__diorama.setStyle('paper');
    window.__diorama.setGlass(false, true);
    window.__diorama.setTime(0.42, true);
    window.__diorama.setView('float');
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '05_paper_day_hero.png') });

  await page.evaluate(() => {
    window.__diorama.setCamera(128, 28, 3.0, [-0.45, 0.10, -0.25]);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, '06_paper_day_close.png') });

  await page.evaluate(() => {
    window.__diorama.setStyle('warm');
    window.__diorama.setTime(0.74, true);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, '07_warm_sunset_close.png') });

  // --- 4. 全風格選項統一驗證（樹脂沙層開啟時間／玻璃／浮動） ---
  console.log('4) 樹脂沙層統一選項驗收...');
  await page.evaluate(() => {
    window.__diorama.setStyle('resin');
    window.__diorama.setGlass(true, true);
    window.__diorama.setFloat(true);
    window.__diorama.setTime(0.42, true);
    window.__diorama.setView('float');
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(500);
  checks.resin_unified = await page.evaluate(() => ({
    timeVisible: document.getElementById('timeRow')?.offsetParent !== null,
    glassVisible: document.getElementById('glassRow')?.offsetParent !== null,
    floatVisible: document.getElementById('floatRow')?.offsetParent !== null,
    floatChecked: document.getElementById('floatChk')?.checked,
    summary: document.getElementById('dockSummaryText')?.textContent,
  }));
  await page.screenshot({ path: path.join(OUT, '08_resin_unified_float.png') });

  // --- 5. POI 模式＋插針＋游標懸停即時提示 ---
  console.log('5) POI 模式與游標懸停即時提示...');
  await page.evaluate(() => {
    window.__diorama.setFloat(false);
    window.__diorama.setStyle('white');
    window.__diorama.setGlass(false, true);
    window.__diorama.setMode('poi');
    window.__diorama.setPoiPins(true);
    window.__diorama.setCamera(135, 36, 3.2, [-0.35, 0.06, -0.20]);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(500);

  // 找出台北 101 或任一已標註 POI 建物在螢幕上的座標並移動滑鼠過去觸發 hover tooltip
  const targetPt = await page.evaluate(() => {
    const { THREE, camera, blds } = window.__diorama._dbg();
    // 優先找有 pn 或 lm_name 的高樓
    let best = null;
    for (let i = 0; i < blds.length; i++) {
      const b = blds[i];
      if (!b.poi || !(b.pn || b.lm_name)) continue;
      const r = b.rings?.[0];
      if (!r?.length) continue;
      let cx = 0, cy = 0;
      for (const [x, y] of r) { cx += x; cy += y; }
      cx /= r.length; cy /= r.length;
      const v = new THREE.Vector3(cx * 0.001, (b.base || 0) * 0.001, -cy * 0.001).project(camera);
      const sx = (v.x * 0.5 + 0.5) * innerWidth;
      const sy = (-v.y * 0.5 + 0.5) * innerHeight;
      if (sx > 340 && sx < 1200 && sy > 120 && sy < 780) {
        if (!best || (b.lm_name === '台北101') || b.h > best.h) best = { sx, sy, h: b.h, name: b.lm_name || b.pn, poi: b.poi };
      }
    }
    return best;
  });
  if (targetPt) {
    await page.mouse.move(targetPt.sx, targetPt.sy);
    await page.waitForTimeout(250);
  }
  checks.poi_hover = await page.evaluate(() => ({
    visible: document.getElementById('poiTooltip')?.classList.contains('on'),
    title: document.getElementById('ttTitle')?.textContent,
    cat: document.getElementById('ttCat')?.textContent,
    meta: document.getElementById('ttMeta')?.textContent,
  }));
  await page.screenshot({ path: path.join(OUT, '09_poi_hover_tooltip.png') });

  // --- 6. 自然柔霧立體雲朵（多雲 & 下雨 & 紙質夜景） ---
  console.log('6) 自然柔霧多層雲朵（多雲／下雨）驗收...');
  await page.mouse.move(10, 10);
  await page.evaluate(() => {
    window.__diorama.setMode('style');
    window.__diorama.setStyle('white');
    window.__diorama.setGlass(false, true);
    window.__diorama.setTime(0.42, true);
    window.__diorama.setView('float');
    window.__diorama.setWeather('cloudy', true);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '10_natural_clouds_day.png') });

  await page.evaluate(() => {
    window.__diorama.setWeather('rain', true);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '11_natural_clouds_rain.png') });

  await page.evaluate(() => {
    window.__diorama.setStyle('paper');
    window.__diorama.setWeather('cloudy', true);
    window.__diorama.setTime(0.95, true);
    window.__diorama.setCamera(132, 26, 3.6, [-0.4, 0.08, -0.2]);
    window.__diorama.renderNow();
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '12_paper_night_clouds.png') });

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ checks, errors }, null, 2));
  console.log('=== CHECKS ===\n' + JSON.stringify(checks, null, 2));
  console.log('=== ERRORS ===', errors);
  await browser.close();
  if (errors.length) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
