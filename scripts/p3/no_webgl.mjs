// 錯誤情境：WebGL 不可用（Chrome --disable-3d-apis）→ 門口提示；強制進入後地圖退路、模型頁建不起來時回地圖並提示。
//   PLAYWRIGHT_BROWSERS_PATH=work/p3/pw-browsers node scripts/p3/no_webgl.mjs renders/preview
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: process.env.DIORAMA_HEADED !== '1', args: ['--disable-3d-apis'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://localhost:4386/taiwan-diorama/');
await p.waitForTimeout(3000);
console.log(await p.evaluate(() => document.getElementById('gate')?.innerText || 'no gate: ' + document.body.className));
await p.screenshot({ path: process.argv[2] + '/r9_edge_no_webgl.png' });
// 仍要嘗試 → 地圖建不起來的退路
await p.click('#gateForce').catch(() => {});
await p.waitForTimeout(4000);
console.log(await p.evaluate(() => [typeof window.__app, document.getElementById('map').innerText.slice(0, 80)].join(' | ')));
await p.screenshot({ path: process.argv[2] + '/r9_edge_no_webgl_force.png' });
await b.close();
const b2 = await chromium.launch({ channel: 'chrome', headless: process.env.DIORAMA_HEADED !== '1', args: ['--disable-3d-apis'] });
const q = await b2.newPage({ viewport: { width: 1440, height: 900 } });
await q.goto('http://localhost:4386/taiwan-diorama/web/index.html');
await q.waitForTimeout(1500);
await q.click('#gateForce');
await q.waitForFunction(() => window.__app?.state.packs.length > 0, null, { timeout: 20000 });
await q.evaluate(() => window.__app.openPack('jiufen'));
await q.waitForFunction(() => document.getElementById('hint').classList.contains('on'), null, { timeout: 30000 });
console.log('viewer fail:', await q.evaluate(() => [document.getElementById('hint').textContent, document.body.className].join(' | ')));
await q.waitForTimeout(1200);   // 等地圖面板淡入完
await q.screenshot({ path: process.argv[2] + '/r9_edge_no_webgl_viewer.png' });
await b2.close();
