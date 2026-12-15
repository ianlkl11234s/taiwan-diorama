// 第二波升級WebGL 驗收腳本：
//   - 高雄 85 大樓（重修比例日景＋夜景＋近景＋高雄展覽館）
//   - 電影感夜景（象山 101 全景／近景／雨夜、關渡大橋夜景、淡水淡江大橋夜景、高雄 85 夜景）
//   - 天氣系統（晴朗／多雲浮雲與雲影／下雨雨絲＋濕潤反光路面＋水面漣漪）
//   - 新增地標（總統府＋中正紀念堂＋臺北車站、一般高樓屋頂機房細節）
//   - 夜景 Bloom 與雨天 Retina GPU 效能量測
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:4385';
const OUT = 'renders/preview/wave2';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: process.env.DIORAMA_HEADED !== '1' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('502')) errors.push('console: ' + m.text().slice(0, 220)); });

async function openPlace(title, lon, lat, sizeKm) {
  console.log(`\n=== 生成地點：${title} (${lat}, ${lon}, ${sizeKm} km) ===`);
  await page.goto(`${BASE}/web/index.html?static=1`);
  await page.waitForFunction(() => document.body.classList.contains('static') && typeof window.__app === 'object', null, { timeout: 30000 });
  await page.evaluate(({ title, lon, lat, sizeKm }) => {
    window.__app.generate({
      name: `w2_${lat.toFixed(4)}_${lon.toFixed(4)}_${Math.round(sizeKm * 1000)}`,
      title, center: { lon, lat }, size_m: Math.round(sizeKm * 1000), local: true,
    });
  }, { title, lon, lat, sizeKm });
  await page.waitForFunction(() => document.body.classList.contains('loaded'), null, { timeout: 90000 });
  const vf = page.frames().find((f) => f.url().includes('viewer.html'));
  await vf.waitForFunction(() => window.__diorama && window.__diorama.ready, null, { timeout: 30000 });
  await page.waitForTimeout(1000);
  return vf;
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

const perf = {};

try {
  // ------------------------------------------------------------------
  // 1. 高雄亞灣（重修後的 85 大樓日景、近景、夜景、雨夜＋高雄展覽館）
  // ------------------------------------------------------------------
  const kh = await openPlace('高雄亞灣', 120.296, 22.612, 2.4);
  await snap(kh, '01_kh85_day_warm.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setWeather('clear', true);
    window.__diorama.setTime(0.68, true);
    window.__diorama.setCamera(230, 22, 3.2, [0.22, 0.14, 0.05]);
  });
  await snap(kh, '02_kh85_day_white_close.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setGlass(false, true);
    window.__diorama.setWeather('clear', true); window.__diorama.setTime(0.64, true);
    window.__diorama.setCamera(215, 19, 2.15, [0.35, 0.18, 0.05]);
  });
  await snap(kh, '03_kh85_night_bloom.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setWeather('clear', true);
    window.__diorama.setTime(0.96, true);
    window.__diorama.setCamera(230, 22, 3.2, [0.22, 0.14, 0.05]);
  });
  await snap(kh, '04_kh85_night_rain.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setWeather('rain', true);
    window.__diorama.setTime(0.96, true);
    window.__diorama.setCamera(230, 22, 3.2, [0.22, 0.14, 0.05]);
  });

  // ------------------------------------------------------------------
  // 2. 象山・信義（夜景全景、夜景近景、雨夜、多雲、下雨、真實屋頂近景）
  // ------------------------------------------------------------------
  const xy = await openPlace('象山・信義', 121.5704, 25.0306, 2.4);
  await snap(xy, '05_xinyi_night_hero.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setGlass(false, true);
    window.__diorama.setWeather('clear', true); window.__diorama.setTime(0.97, true);
    window.__diorama.setView('hero');
  }, false);
  await snap(xy, '06_xinyi_night_close.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setGlass(false, true);
    window.__diorama.setWeather('clear', true); window.__diorama.setTime(0.97, true);
    window.__diorama.setCamera(135, 22, 2.4, [-0.50, 0.14, -0.35]);
  });
  await snap(xy, '07_xinyi_night_rain.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setGlass(false, true);
    window.__diorama.setWeather('rain', true); window.__diorama.setTime(0.97, true);
    window.__diorama.setCamera(138, 24, 2.8, [-0.45, 0.12, -0.30]);
  }, false);
  await snap(xy, '08_xinyi_weather_cloudy.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setGlass(false, true);
    window.__diorama.setWeather('cloudy', true); window.__diorama.setTime(0.45, true);
    window.__diorama.setView('hero');
  }, false);
  await snap(xy, '09_xinyi_weather_rain_day.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setGlass(false, true);
    window.__diorama.setWeather('rain', true); window.__diorama.setTime(0.45, true);
    window.__diorama.setView('hero');
  }, false);
  await snap(xy, '10_xinyi_real_roofs_close.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setGlass(false, true);
    window.__diorama.setWeather('clear', true); window.__diorama.setTime(0.68, true);
    window.__diorama.setCamera(145, 32, 1.55, [-0.30, 0.10, -0.35]);
  });

  // 夜景＋雨天 GPU 效能測試（Retina dpr=2）
  console.log('  ⏱ 量測象山夜景＋雨天 GPU 效能 (dpr=2)…');
  await xy.evaluate(() => { window.__diorama.setStyle('warm'); window.__diorama.setTime(0.97, true); window.__diorama.setWeather('rain', true); });
  perf.xinyi_night_rain = JSON.parse(await xy.evaluate(() => window.__diorama.perf({ orbitMs: 3500, sliderMs: 1500, dpr: 2 })));
  console.log('  ✅ 夜景雨天效能：', JSON.stringify({ orbit_gpu_ms: perf.xinyi_night_rain.orbit.gpu_ms_per_frame, tri: perf.xinyi_night_rain.per_frame.triangles, calls: perf.xinyi_night_rain.per_frame.calls }));

  // ------------------------------------------------------------------
  // 3. 關渡大橋（夜景投光＋水面倒影、下雨漣漪）
  // ------------------------------------------------------------------
  const gd = await openPlace('關渡大橋', 121.4572, 25.1255, 2.4);
  await snap(gd, '11_guandu_night_bridge.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setLandmarkColor(true);
    window.__diorama.setWeather('clear', true); window.__diorama.setTime(0.96, true);
    window.__diorama.setCamera(155, 22, 2.4, [0, 0.04, 0]);
  });
  await snap(gd, '12_guandu_cloudy_jade.png', () => {
    window.__diorama.setStyle('jade'); window.__diorama.setLandmarkColor(true);
    window.__diorama.setWeather('cloudy', true); window.__diorama.setNight(false, true);
    window.__diorama.setView('hero');
  });

  // ------------------------------------------------------------------
  // 4. 臺北中正博愛特區（總統府＋中正紀念堂＋臺北車站三地標同框日夜）
  // ------------------------------------------------------------------
  const tp = await openPlace('臺北中正・博愛特區', 121.5165, 25.0410, 2.4);
  await snap(tp, '13_taipei_civic_day.png', () => {
    window.__diorama.setStyle('white'); window.__diorama.setGlass(false, true);
    window.__diorama.setLandmarkColor(true); window.__diorama.setWeather('clear', true);
    window.__diorama.setTime(0.65, true);
    window.__diorama.setCamera(145, 26, 3.3, [0, 0.04, 0]);
  });
  await snap(tp, '14_taipei_civic_night.png', () => {
    window.__diorama.setStyle('warm'); window.__diorama.setLandmarkColor(true);
    window.__diorama.setWeather('clear', true); window.__diorama.setTime(0.96, true);
    window.__diorama.setCamera(145, 26, 3.3, [0, 0.04, 0]);
  });

} finally {
  await browser.close();
}

writeFileSync(`${OUT}/report.json`, JSON.stringify({ perf, errors }, null, 2));
console.log(`\n第二波驗證完成！錯誤數：${errors.length}`);
if (errors.length) console.log('錯誤：', errors);
