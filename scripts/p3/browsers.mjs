// 瀏覽器相容檢查（P3）：同一套流程在 Chrome（本機安裝的）、Firefox、WebKit（Safari 的引擎）各跑一次。
// 流程：開子路徑首頁 → 地名搜尋 → 自由選點生成 → 看模型 → 分享連結（size 用公尺）→ 收藏縮圖 → 錯誤情境（Worker 失敗、R2 404）。
//
//   npm run build && npx vite preview --base /taiwan-diorama/      （另一個終端機）
//   PLAYWRIGHT_BROWSERS_PATH=work/p3/pw-browsers node scripts/p3/browsers.mjs [chrome|firefox|webkit …]
//
// Playwright 不寫進 package.json（npm install --no-save playwright），瀏覽器放 work/p3/pw-browsers（不進 git）。
// 截圖：renders/preview/r9_browser_<名稱>_*.png；結果：work/p3/browsers.json
import { chromium, firefox, webkit } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:4386/taiwan-diorama';
const OUT = 'renders/preview';
const ENGINES = {
  chrome: () => chromium.launch({ channel: 'chrome', headless: process.env.DIORAMA_HEADED !== '1' }),
  firefox: () => firefox.launch({ headless: process.env.DIORAMA_HEADED !== '1' }),
  webkit: () => webkit.launch({ headless: process.env.DIORAMA_HEADED !== '1' }),
};
const pick = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ENGINES);
const results = {};

async function waitFor(page, fn, ms = 60000) {
  await page.waitForFunction(fn, null, { timeout: ms, polling: 300 });
}

for (const name of pick) {
  const r = (results[name] = { ok: [], fail: [], errors: [] });
  const t = (label, cond, extra = '') => (cond ? r.ok : r.fail).push(label + (extra ? `：${extra}` : ''));
  let browser;
  try {
    browser = await ENGINES[name]();
    r.version = browser.version();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => r.errors.push('pageerror ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') r.errors.push('console ' + m.text().slice(0, 200)); });

    // 1. 首頁（根目錄轉址到 web/）
    await page.goto(BASE + '/');
    await waitFor(page, () => typeof window.__app === 'object');
    t('子路徑首頁與轉址', page.url().includes('/taiwan-diorama/web/'), page.url());
    t('靜態模式', await page.evaluate(() => document.body.classList.contains('static')));

    // 2. 地名搜尋
    const s = await page.evaluate(() => window.__app.searchGaz('九份').then((x) => x[0] && x[0].where));
    t('搜尋「九份」第一筆是新北市瑞芳區', s === '新北市瑞芳區', s);

    // 3. 自由選點生成（臺中車站 1.8 km）
    const t0 = Date.now();
    await page.evaluate(() => { Object.assign(window.__app.state, { lon: 120.6847, lat: 24.1372, size: 1.8, title: '臺中車站' }); document.getElementById('go').click(); });
    await waitFor(page, () => document.body.classList.contains('loaded'), 90000);
    r.generate_to_view_s = +((Date.now() - t0) / 1000).toFixed(1);
    const info = await page.evaluate(() => {
      const k = Object.keys(window.__dioramaPacks).pop(), m = window.__dioramaPacks[k].meta;
      return { buildings: m.buildings.count, trees: m.trees.count, gen_ms: m.timing_ms.total, title: document.getElementById('viewer').contentWindow.document.getElementById('titleText').textContent };
    });
    r.generate = info;
    t('生成並開啟模型', info.buildings > 500 && info.title === '臺中車站', JSON.stringify(info));
    await page.waitForTimeout(2500);
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: `${OUT}/r9_browser_${name}_model.png` });

    // 4. 收藏：縮圖拍到、回地圖看得到
    await waitFor(page, () => (JSON.parse(localStorage.getItem('diorama.places') || '[]')[0] || {}).thumb, 20000).catch(() => {});
    const thumb = await page.evaluate(() => (JSON.parse(localStorage.getItem('diorama.places') || '[]')[0] || {}).thumb?.length || 0);
    t('收藏縮圖', thumb > 1000, `${thumb} 字元`);
    await page.evaluate(() => window.__app.backToMap());
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${OUT}/r9_browser_${name}_select.png` });

    // 5. 分享連結（size 用公尺）
    await page.goto(BASE + '/web/index.html?lon=121.5170&lat=25.0478&size=1800&style=fog');
    await waitFor(page, () => document.body.classList.contains('loaded'), 90000);
    const sub = await page.evaluate(() => {
      const w = document.getElementById('viewer').contentWindow;
      return [w.document.getElementById('subText').textContent, w.__diorama.style()];
    });
    t('分享連結（size=1800、style=fog）', sub[0].includes('1.8 km') && sub[1] === 'fog', sub.join(' / '));

    // 6. 錯誤：R2 404（資料圖磚）→ 安靜提示
    await page.route('https://data.itsmigu.com/diorama/**', (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto(BASE + '/web/index.html');
    await waitFor(page, () => typeof window.__app === 'object');
    await page.evaluate(() => { Object.assign(window.__app.state, { lon: 121.30, lat: 24.99, size: 1.5, title: '桃園' }); document.getElementById('go').click(); });
    await waitFor(page, () => document.getElementById('hint').classList.contains('on') || document.getElementById('err').style.display === 'block' || document.body.classList.contains('loaded'), 60000);
    const e404 = await page.evaluate(() => [document.getElementById('hint').textContent, document.body.classList.contains('loaded')]);
    t('R2 404 → 提示', !e404[1] && /連不上|資料/.test(e404[0]), e404[0]);
    await page.screenshot({ path: `${OUT}/r9_browser_${name}_r2_404.png` });
    await page.unroute('https://data.itsmigu.com/diorama/**');

    // 7. 錯誤：Worker 程式載入失敗
    await page.route('**/assets/worker-*.js', (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto(BASE + '/web/index.html');
    await waitFor(page, () => typeof window.__app === 'object');
    await page.evaluate(() => { Object.assign(window.__app.state, { lon: 121.31, lat: 24.99, size: 1.5, title: '桃園二' }); document.getElementById('go').click(); });
    await waitFor(page, () => document.getElementById('hint').classList.contains('on') || document.getElementById('err').style.display === 'block', 30000).catch(() => {});
    const ew = await page.evaluate(() => [document.getElementById('hint').textContent, document.getElementById('err').textContent, document.getElementById('progress').classList.contains('on')]);
    t('Worker 載入失敗 → 提示', /生成|程式|失敗/.test(ew.join(' ')), ew.filter(Boolean).join(' / '));
    await page.screenshot({ path: `${OUT}/r9_browser_${name}_worker_fail.png` });
  } catch (e) {
    r.fail.push('流程中斷：' + String(e.message || e).split('\n')[0]);
  } finally {
    await browser?.close();
  }
  console.log(name, JSON.stringify(results[name]));
}
mkdirSync('work/p3', { recursive: true });
writeFileSync('work/p3/browsers.json', JSON.stringify(results, null, 1));
