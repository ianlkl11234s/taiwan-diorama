// WebGL 全面驗證與截圖腳本：測 6 套風格、移軸景深、關渡大橋／淡江大橋／高雄85／台北101與大巨蛋、
// 單色／我家擴散／迷你台灣 9 大類 POI 分色與插針，以及真實 Retina 效能量測。
//
// 用法：
//   VITE_DIORAMA_DATA=/local-data/ npm run dev   （另一個終端機，port 4385）
//   node scripts/verify_upgrade.mjs
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:4385';
const OUT = 'renders/preview/upgrade';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: process.env.DIORAMA_HEADED !== '1' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 220)); });

async function openGenerated(title, lon, lat, sizeKm) {
  console.log(`\n=== 生成地點：${title} (${lat}, ${lon}, ${sizeKm} km) ===`);
  await page.goto(`${BASE}/web/index.html?static=1`);
  await page.waitForFunction(() => document.body.classList.contains('static') && typeof window.__app === 'object', null, { timeout: 30000 });
  const t0 = Date.now();
  await page.evaluate(({ title, lon, lat, sizeKm }) => {
    // 強制走瀏覽器即時生成（測試新版 building:part＋地標＋本機 poi_z14.pmtiles）
    window.__app.generate({
      name: `v_${lat.toFixed(4)}_${lon.toFixed(4)}_${Math.round(sizeKm * 1000)}`,
      title,
      center: { lon, lat },
      size_m: Math.round(sizeKm * 1000),
      local: true,
    });
  }, { title, lon, lat, sizeKm });
  await page.waitForFunction(() => document.body.classList.contains('loaded'), null, { timeout: 90000 });
  const vf = page.frames().find((f) => f.url().includes('viewer.html'));
  await vf.waitForFunction(() => window.__diorama && window.__diorama.ready, null, { timeout: 30000 });
  await page.waitForTimeout(1200); // 等 Worker AO 回填完成
  const meta = await page.evaluate(() => {
    const k = Object.keys(window.__dioramaPacks).pop();
    const m = window.__dioramaPacks[k]?.meta;
    return m ? { buildings: m.buildings.count, part_splits: m.buildings.part_splits, landmarks: m.features.landmarks, bridges: m.features.landmark_bridges, poi: m.poi, gen_ms: m.timing_ms.total } : null;
  });
  console.log(`  生成完成（${((Date.now() - t0) / 1000).toFixed(1)}s）：`, JSON.stringify(meta));
  return { vf, meta };
}

async function snap(vf, filename, setupFn, clean = true) {
  await vf.evaluate((fnStr) => { eval(fnStr); }, `(${setupFn.toString()})()`);
  await vf.evaluate((c) => { window.__diorama.clean(c); window.__diorama.renderNow(); }, clean);
  await page.waitForTimeout(450);
  await vf.evaluate(() => window.__diorama.renderNow());
  await page.waitForTimeout(150);
  const full = `${OUT}/${filename}`;
  await page.screenshot({ path: full });
  console.log(`  📸 ${full}`);
}

const report = { places: {}, perf: {}, errors };

try {
  // ------------------------------------------------------------------
  // 1. 象山・信義（6 套風格 + 移軸景深 + 3 種表現法 + 大巨蛋/101/國父紀念館/陶朱隱園）
  // ------------------------------------------------------------------
  const xinyi = await openGenerated('象山・信義', 121.5704, 25.0306, 2.4);
  report.places.xinyi = xinyi.meta;

  // 6 種風格全覽（clean=false 拍一張帶完整 UI 的，其餘 clean=true）
  await snap(xinyi.vf, '01_xinyi_ui_warm.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setMode('style'); window.__diorama.setView('hero');
  }, false);

  for (const [id, view, extra] of [
    ['white', 'float', () => { window.__diorama.setTime(0.68, true); }],
    ['warm', 'hero', () => { window.__diorama.setTime(0.72, true); }],
    ['jade', 'hero', () => { window.__diorama.setNight(false, true); }],
    ['acrylic', 'low', () => { window.__diorama.setNight(false, true); }],
    ['fog', 'hero', () => { window.__diorama.setNight(false, true); }],
    ['resin', 'hero', () => { window.__diorama.setNight(false, true); }],
  ]) {
    await snap(xinyi.vf, `02_style_${id}.png`, new Function(`
      window.__diorama.setMode('style');
      window.__diorama.setDof(false);
      window.__diorama.setStyle('${id}');
      window.__diorama.setView('${view}');
      (${extra.toString()})();
    `));
  }

  // 純白建築近景＋移軸景深（對照圖 3）
  await snap(xinyi.vf, '03_xinyi_white_dof_close.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setMode('style');
    window.__diorama.setGlass(false, true); window.__diorama.setTime(0.68, true);
    window.__diorama.setDof(true);
    window.__diorama.setCamera(135, 22, 2.35, [-0.52, 0.14, -0.35]);
  });

  // 暖光模型近景（對照圖 4：101＋大巨蛋＋國父紀念館＋陶朱隱園）
  await snap(xinyi.vf, '04_xinyi_warm_landmarks_close.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setMode('style');
    window.__diorama.setDof(false); window.__diorama.setTime(0.75, true);
    window.__diorama.setCamera(145, 24, 2.65, [-0.62, 0.12, -0.62]);
  });

  // 表現法 (a) 全建物單色（暖陶土）
  await snap(xinyi.vf, '05_mode_mono_terracotta.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setDof(false);
    window.__diorama.setGlass(false, true); window.__diorama.setTime(0.62, true);
    window.__diorama.setMonoColor('#d69072'); window.__diorama.setView('hero');
  }, false);

  // 表現法 (b) 我家座標紅塊往外擴散（信義中心建物）
  await snap(xinyi.vf, '06_mode_home_ripple.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setDof(false);
    window.__diorama.setGlass(false, true); window.__diorama.setTime(0.55, true);
    window.__diorama.setHome(25.0337, 121.5648, 700, false);
    window.__diorama.setCamera(142, 30, 4.3, [-0.45, 0.08, -0.25]);
  }, false);

  // 表現法 (c) 迷你台灣 9 大類 POI 分色建築模型＋插針
  await snap(xinyi.vf, '07_mode_poi_xinyi.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setDof(false);
    window.__diorama.setGlass(false, true); window.__diorama.setTime(0.45, true);
    window.__diorama.setMode('poi'); window.__diorama.setPoiPins(true);
    window.__diorama.setView('hero');
  }, false);

  // 效能量測（象山・信義，Retina dpr=2，與 docs/PERF.md 同條件）
  console.log('  ⏱ 量測象山・信義 GPU 效能 (dpr=2)…');
  await xinyi.vf.evaluate(() => {
    window.__diorama.setStyle('white'); window.__diorama.setMode('style');
    window.__diorama.setDof(false); window.__diorama.setGlass(true, true);
  });
  report.perf.xinyi = JSON.parse(await xinyi.vf.evaluate(() => window.__diorama.perf({ orbitMs: 5000, sliderMs: 2500, dpr: 2 })));
  console.log('  ✅ 象山效能：', JSON.stringify({ orbit_gpu_ms: report.perf.xinyi.orbit.gpu_ms_per_frame, slider_gpu_ms: report.perf.xinyi.slider.gpu_ms_per_frame, tri: report.perf.xinyi.per_frame.triangles, gpu_mem_mb: report.perf.xinyi.gpu_mem_est_mb }));

  // ------------------------------------------------------------------
  // 2. 關渡大橋（三跨紅鋼拱＋地標色開關對照＋翡翠樹脂水塊＋暖光模型）
  // ------------------------------------------------------------------
  const guandu = await openGenerated('關渡大橋', 121.4572, 25.1255, 2.4);
  report.places.guandu = guandu.meta;

  await snap(guandu.vf, '08_guandu_white_red_arch.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setGlass(false, true);
    window.__diorama.setLandmarkColor(true); window.__diorama.setTime(0.65, true);
    window.__diorama.setCamera(155, 22, 2.4, [0, 0.04, 0]);
  });
  await snap(guandu.vf, '09_guandu_white_mono_arch.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setGlass(false, true);
    window.__diorama.setLandmarkColor(false); window.__diorama.setTime(0.65, true);
    window.__diorama.setCamera(155, 22, 2.4, [0, 0.04, 0]);
  });
  await snap(guandu.vf, '10_guandu_jade_water.png', () => {
    window.__diorama.setStyle('jade'); window.__diorama.setLandmarkColor(true);
    window.__diorama.setView('hero');
  });
  await snap(guandu.vf, '11_guandu_warm_water.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setLandmarkColor(true);
    window.__diorama.setTime(0.72, true); window.__diorama.setCamera(150, 25, 3.6, [0, 0.03, 0]);
  });

  // ------------------------------------------------------------------
  // 3. 淡水河口（淡江大橋＋淺深海岸漸層＋日落壓克力）
  // ------------------------------------------------------------------
  const tamsui = await openGenerated('淡水河口', 121.428, 25.166, 3.0);
  report.places.tamsui = tamsui.meta;
  await snap(tamsui.vf, '12_tamsui_danjiang_acrylic.png', () => {
    window.__diorama.setStyle('acrylic'); window.__diorama.setDof(true);
    window.__diorama.setCamera(150, 22, 4.8, [-0.5, 0.05, -0.35]);
  });
  await snap(tamsui.vf, '13_tamsui_jade_coast.png', () => {
    window.__diorama.setStyle('jade'); window.__diorama.setDof(false);
    window.__diorama.setView('hero');
  });

  // ------------------------------------------------------------------
  // 4. 高雄亞灣（高雄 85 大樓＋高雄流行音樂中心＋暖光／壓克力）
  // ------------------------------------------------------------------
  const kh = await openGenerated('高雄亞灣', 120.296, 22.614, 2.4);
  report.places.kaohsiung = kh.meta;
  await snap(kh.vf, '14_kaohsiung_85_warm.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setTime(0.74, true);
    window.__diorama.setCamera(225, 22, 3.4, [0.15, 0.14, 0.12]);
  });
  await snap(kh.vf, '15_kaohsiung_85_acrylic_dof.png', () => {
    window.__diorama.setStyle('acrylic'); window.__diorama.setDof(true);
    window.__diorama.setCamera(230, 20, 3.1, [0.15, 0.14, 0.12]);
  });

  // ------------------------------------------------------------------
  // 5. 臺中車站（v2 官方逐棟建物 1.8 km＋POI 分色＋效能壓力測試）
  // ------------------------------------------------------------------
  const tc = await openGenerated('臺中車站', 120.6847, 24.1372, 1.8);
  report.places.taichung = tc.meta;
  await snap(tc.vf, '16_taichung_v2_poi.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setGlass(false, true);
    window.__diorama.setMode('poi'); window.__diorama.setPoiPins(true);
    window.__diorama.setView('hero');
  }, false);
  await snap(tc.vf, '17_taichung_v2_warm_close.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setMode('style');
    window.__diorama.setTime(0.70, true); window.__diorama.setDof(true);
    window.__diorama.setCamera(140, 26, 2.1, [0, 0.06, 0]);
  });
  console.log('  ⏱ 量測臺中車站 v2 GPU 效能 (dpr=2)…');
  await tc.vf.evaluate(() => { window.__diorama.setStyle('white'); window.__diorama.setMode('style'); window.__diorama.setDof(false); window.__diorama.setGlass(true, true); });
  report.perf.taichung = JSON.parse(await tc.vf.evaluate(() => window.__diorama.perf({ orbitMs: 4000, sliderMs: 2000, dpr: 2 })));
  console.log('  ✅ 臺中 v2 效能：', JSON.stringify({ orbit_gpu_ms: report.perf.taichung.orbit.gpu_ms_per_frame, slider_gpu_ms: report.perf.taichung.slider.gpu_ms_per_frame, tri: report.perf.taichung.per_frame.triangles, gpu_mem_mb: report.perf.taichung.gpu_mem_est_mb }));

} finally {
  await browser.close();
}

writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
console.log(`\n全部完成！錯誤數：${errors.length}`);
if (errors.length) console.log('錯誤清單：', errors);
