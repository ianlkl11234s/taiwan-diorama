// 收藏縮圖與分享按鈕（P3）：三個引擎各跑一次
//   1. 霧玻璃風格的分享連結進站 → 縮圖要存進收藏（記錄第幾次拍成）
//   2. 把縮圖拿掉再從收藏打開 → 要補拍
//   3. 按「分享」：剪貼簿可用 → 複製的網址含子路徑；剪貼簿被拒 → 跳出可複製的對話框
//   PLAYWRIGHT_BROWSERS_PATH=work/p3/pw-browsers node scripts/p3/thumb_share.mjs [chrome|firefox|webkit …]
import { chromium, firefox, webkit } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:4386/taiwan-diorama';
const ENGINES = {
  chrome: () => chromium.launch({ channel: 'chrome', headless: process.env.DIORAMA_HEADED !== '1' }),
  firefox: () => firefox.launch({ headless: process.env.DIORAMA_HEADED !== '1' }),
  webkit: () => webkit.launch({ headless: process.env.DIORAMA_HEADED !== '1' }),
};
const pick = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ENGINES);
const places = () => JSON.parse(localStorage.getItem('diorama.places') || '[]');
for (const name of pick) {
  const out = [];
  const b = await ENGINES[name]();
  try {
    const page = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const tries = [];
    page.on('console', (m) => { const t = m.text(); if (t.startsWith('縮圖存好')) tries.push(t); });
    await page.goto(BASE + '/web/index.html?lon=121.5650&lat=25.0340&size=1.2&style=fog');
    await page.waitForFunction(() => document.body.classList.contains('loaded'), null, { timeout: 90000 });
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('diorama.places') || '[]')[0] || {}).thumb, null, { timeout: 15000 }).catch(() => {});
    const t1 = await page.evaluate(() => (JSON.parse(localStorage.getItem('diorama.places') || '[]')[0] || {}).thumb?.length || 0);
    out.push(`霧玻璃縮圖 ${t1 > 1000 ? 'OK' : '沒有'}（${t1} 字元，${tries.at(-1) || '沒拍成'}）`);

    // 分享：剪貼簿可用
    await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = async (s) => { window.__copied = s; }; });
    await page.click('#share');
    const copied = await page.evaluate(() => window.__copied);
    out.push(`分享（剪貼簿）${copied?.includes('/taiwan-diorama/web/') && copied.includes('style=fog') ? 'OK' : '錯'}：${copied}`);
    // 分享：剪貼簿被拒 → prompt
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
    const dlg = new Promise((res) => page.once('dialog', async (d) => { res(d.message() + ' ' + d.defaultValue()); await d.dismiss(); }));
    await page.click('#share');
    const msg = await Promise.race([dlg, new Promise((r) => setTimeout(() => r(null), 5000))]);
    out.push(`分享（剪貼簿被拒）${msg?.includes('/taiwan-diorama/web/') ? 'OK' : '沒跳出'}：${msg}`);

    // 補拍：拿掉縮圖、回地圖、從收藏打開
    await page.evaluate(() => window.__app.backToMap());
    await page.evaluate(() => { const l = JSON.parse(localStorage.getItem('diorama.places')); delete l[0].thumb; localStorage.setItem('diorama.places', JSON.stringify(l)); });
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.shelf-item .th.empty'), null, { timeout: 20000 });
    await page.screenshot({ path: `renders/preview/r9_thumb_${name}_placeholder.png` });
    await page.click('.shelf-item:has(.th.empty)');
    await page.waitForFunction(() => document.body.classList.contains('loaded'), null, { timeout: 90000 });
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('diorama.places') || '[]')[0] || {}).thumb, null, { timeout: 15000 }).catch(() => {});
    const t2 = await page.evaluate(() => (JSON.parse(localStorage.getItem('diorama.places') || '[]')[0] || {}).thumb?.length || 0);
    out.push(`重開補拍 ${t2 > 1000 ? 'OK' : '沒有'}（${t2} 字元，${tries.at(-1) || '沒拍成'}）`);
    await page.evaluate(() => window.__app.backToMap());
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `renders/preview/r9_thumb_${name}_after.png` });
  } catch (e) { out.push('流程中斷：' + String(e.message).split('\n')[0]); }
  await b.close();
  console.log(name, '\n  ' + out.join('\n  '));
}
