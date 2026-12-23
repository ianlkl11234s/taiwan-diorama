// 三種操作原型的靜態檢查：取景框幾何、引用的 id、對比與觸控尺寸。不開瀏覽器。
// 用法：node scripts/verify/verify_ui_modes.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODES, OUTPUTS, FILM, fitFrame, viewOffset } from '../../web/ui-modes.js';
import { FORMATS, widen } from '../../web/print.js';

const read = f => readFileSync(new URL(`../../web/${f}`, import.meta.url), 'utf8');
const html = read('viewer.html'), js = read('ui-modes.js'), css = read('ui-modes.css');
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

// 1. 每種成品都有對應的輸出尺寸；短片沒有檔案。
assert.deepEqual(Object.keys(MODES), ['work', 'photo', 'min']);
for (const [id] of OUTPUTS) assert.ok(id === FILM.id || FORMATS.some(f => f.id === id), `沒有輸出尺寸：${id}`);

// 2. 取景框：比例正確、不出界、置中，而且框內就是輸出相機的畫面。
for (const [W, H] of [[1440, 900], [1280, 720], [820, 1180], [390, 844], [360, 640]]) for (const f of [...FORMATS, FILM]) {
  const a = { l: 14, r: W - 14, t: 80, b: H - 200 }, ratio = f.w / f.h, q = fitFrame(a, ratio);
  near(q.w / q.h, ratio, 1e-9);
  assert.ok(q.x >= a.l - 1e-6 && q.x + q.w <= a.r + 1e-6 && q.y >= a.t - 1e-6 && q.y + q.h <= a.b + 1e-6, `${f.id} 在 ${W}×${H} 出界`);
  near(q.x + q.w / 2, W / 2);
  // 依 three 的 setViewOffset 算框角落的投影，應落在 ±1（手機桌布另有輸出時的下移量）。
  const [fw, fh, ox, oy, w, h] = viewOffset(q, W, H, f.lift), ndc = (px, py) => [((px + ox) / fw) * 2 - 1, 1 - ((py + oy) / fh) * 2];
  assert.equal(w, W); assert.equal(h, H);
  const [x0, y0] = ndc(q.x, q.y), [x1, y1] = ndc(q.x + q.w, q.y + q.h);
  near(x0, -1); near(x1, 1); near(y0, 1 + 2 * f.lift); near(y1, -1 + 2 * f.lift);
  near(widen(q.w / q.h, ratio), 1, 1e-9);   // 輸出時相機不必再退，所見即所得
}

// 3. 引用的 id 都存在，且程式沒有重建既有節點。
const made = read('layout-study.js') + js, ids = new Set([...js.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]));
for (const id of ids) assert.ok(html.includes(`id="${id}"`) || made.includes(`id="${id}"`) || made.includes(`.id='${id}'`), `找不到 #${id}`);
for (const id of js.matchAll(/ id="([\w-]+)"/g)) assert.ok(!html.includes(`id="${id[1]}"`), `重複建立 #${id[1]}`);

// 4. 對比：玻璃底最不利的情況（深色面板疊在白底、淺色面板疊在黑底）仍要 ≥ 4.5。
const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
const over = (c, a, b) => c.map((v, i) => v * a + b[i] * (1 - a)), ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const W = [255, 255, 255], K = [0, 0, 0], paper = [244, 243, 240], g = v => [v, v, v];
const dark = over([14, 14, 16], .72, W), light = over(g(253), .73, K), mask = over([11, 11, 13], 0xaa / 255, paper), soft = over([11, 11, 13], 0x52 / 255, paper);
const rows = {
  '深色面板 主文字': ratio(g(250), dark), '深色面板 次文字': ratio(over(W, 0xb8 / 255, dark), dark),
  '淺色面板 主文字': ratio(g(24), light), '淺色面板 次文字': ratio(over(g(17), 0xba / 255, light), light),
  '主要按鈕': ratio([26, 25, 22], [239, 214, 152]), '選取中': ratio(g(255), [36, 36, 34]),
  '壓暗後的標題': ratio(W, mask), '壓暗後的副標': ratio(over(W, 0xd9 / 255, mask), mask), '觀景窗外的標題': ratio([24, 24, 24], soft), '觀景窗外的副標': ratio([34, 34, 32], soft),
  '建物卡次文字': ratio(over([36, 36, 34], .8, light), light),
};
for (const [k, v] of Object.entries(rows)) assert.ok(v >= 4.5, `${k} 只有 ${v.toFixed(2)}`);

// 5. 版面規則：主要按鈕至少 44 px、方形玻璃、沒有過場動畫、字不小於 12 px（落款預覽依輸出比例縮放，不在此列）。
assert.match(css, /--tap:44px/); assert.match(css, /\.u button \{[^}]*min-height:var\(--tap\); min-width:var\(--tap\)/);
for (const m of css.matchAll(/border-radius:([\d.]+)px/g)) assert.ok(+m[1] <= 4, `圓角過大：${m[0]}`);
assert.ok(!/transition:|animation:/.test(css), '有動畫但沒處理減少動態');
assert.match(css, /\.u-why,\.u-say \{[^}]*opacity:1!important/);   // 次文字不再疊透明度
for (const m of css.matchAll(/font(?:-size)?:[^;}]*?(\d+)px/g)) assert.ok(+m[1] >= 12 || /--k/.test(m[0]), `字太小：${m[0]}`);

console.log(`通過：引用 ${ids.size} 個 id`);
console.log(Object.entries(rows).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('；'));
