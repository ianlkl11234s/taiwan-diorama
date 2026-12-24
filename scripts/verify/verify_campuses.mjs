// 大學周邊資料與套用規則（不開瀏覽器）：node scripts/verify/verify_campuses.mjs
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { known, nearby, rgb, settleCampus, campusTrees, paintCampus } from '../../web/campuses.js';
import { applyHouses } from '../../web/settlements.js';
import { tmerc, inRing } from '../../web/gen/geom.js';
const dir = new URL('../../web/campuses/', import.meta.url), index = JSON.parse(readFileSync(new URL('index.json', dir)));
const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5)).sort();
assert.deepEqual(index.map((r) => r.id).sort(), files, '索引與檔案一致'); assert.deepEqual([...known].sort(), files, '每所大學都有載入路徑');
const area = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0)) / 2;
const mid = (r) => r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]);
for (const row of index) {
  const doc = JSON.parse(readFileSync(new URL(row.id + '.json', dir))), sheet = new URL(`../campus/facts/${row.id}.json`, import.meta.url), facts = { buildings: [], ...(existsSync(sheet) ? JSON.parse(readFileSync(sheet)) : {}) };
  assert.ok(doc.note.observed && doc.note.mapped && doc.note.inferred, '要寫明量測、圖資與推估');
  const P = tmerc(...doc.center), half = 1200, at = (x, y) => P.fwd(doc.center[0] + x / doc.metres[0], doc.center[1] + y / doc.metres[1]);
  assert.ok(nearby(P.fwd, 300).some((r) => r.id === row.id)); assert.equal(nearby((a, b) => { const [x, y] = P.fwd(a, b); return [x + 90000, y]; }, 1200).length, 0, '別處的場景不載入');
  const [X, Y] = doc.extent, a = at(-X, -Y), b = at(X, Y), covers = (x, y) => x > a[0] && x < b[0] && y > a[1] && y < b[1];
  // 街屋：樓數合理，沒有單間高樓，幾乎不重疊
  const lots = doc.houses.map(([f, sure, roof, flat]) => ({ f, sure, roof, ring: flat.reduce((r, v, i) => (i % 2 ? r[r.length - 1].push(v / 10) : r.push([v / 10]), r), []) }));
  for (const l of lots) { assert.ok(l.f >= 1 && l.f <= 45 && /^[0-9a-f]{6}$/.test(l.roof) && l.ring.length >= 3); if (l.f > 7) assert.ok(area(l.ring) >= 150, `${l.f} 樓只有 ${area(l.ring).toFixed(0)} 平方公尺 ${mid(l.ring)}`); }
  let bad = 0; const cells = new Map(); lots.forEach((l) => { const c = mid(l.ring), k = `${Math.floor(c[0] / 40)},${Math.floor(c[1] / 40)}`; l.c = c; (cells.get(k) || cells.set(k, []).get(k)).push(l); });
  for (const l of lots) { const i = Math.floor(l.c[0] / 40), j = Math.floor(l.c[1] / 40); for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (const o of cells.get(`${i + p},${j + q}`) || []) if (o !== l && inRing(...l.c, o.ring)) { bad++; p = q = 2; break; } }
  assert.ok(bad <= lots.length * 0.03, `中心落在別棟裡 ${bad}`);
  // 核對表：每一筆校舍都有對到輪廓
  const names = new Set([...doc.edits, ...doc.high].map((e) => e.name)); for (const e of facts.buildings) assert.ok(names.has(e.name), e.name + ' 沒有對到輪廓');
  if (!facts.sources) for (const e of facts.buildings) assert.ok(e.src || e.basis, e.name + ' 要有出處');
  for (const k of facts.misplaced || []) assert.ok(k.why && k.road && k.no); for (const r of facts.remove || []) assert.ok(r.why);
  // 套用：猜的拿掉、測繪輪廓留下、範圍外不動、加蓋跟著宿主走、塔樓與裙樓分開改
  // 沒有門牌可切戶的地方只上色：猜測清單是空的，圖磚房屋全部留下
  if (!lots.length) { assert.equal(doc.guess.length, 0); console.log(row.id, row.title, '只上色', doc.edits.length, '樹', doc.trees.length / 3); continue; }
  const one = lots.find((l) => Math.abs(l.c[0]) < X - 20 && Math.abs(l.c[1]) < Y - 20);   // 樣本不取壓在範圍邊線上的
  const sq = (x, y, r = 5) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]], e = doc.edits.find((q) => q.f && !q.rings && !q.hip) || Object.assign(doc.edits.find((q) => !q.rings && !q.hip), { name: '測試', f: 5 }), p = at(...e.at), far = [a[0] - 60, a[1] - 60];
  const blds = [{ src: 'v4_addr', h: 121.6, f: 38, pn: '某店', rings: [sq(...at(one.c[0], one.c[1]), 3)] }, { src: 'ov_osm', h: 5, rings: [sq(...p)] }, { on: 1, h: 3, rings: [sq(...p, 2)] }, { on: 0, h: 3, rings: [sq(...at(...one.c), 1)] }, { src: 'v4_addr', h: 6, rings: [sq(...far)] }];
  for (const t of doc.high) blds.push({ src: 'ov_osm', h: 140, split: 'OSM building:part', rings: [sq(...at(...t.at), 20)] });
  const plan = settleCampus([{ doc, at, covers }], blds, { half }), feats = { tanks: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 1]] }; applyHouses(blds, feats, plan);
  assert.ok(!blds.some((q) => q.h === 121.6), '不存在的高樓拿掉'); assert.ok(blds.some((q) => q.src !== 'campus' && q.pn === '某店'), '店名移到新的街屋'); assert.equal(blds.filter((q) => q.src === 'v4_addr').length, 1, '範圍外的房子不動');
  const host = blds.find((q) => q.pn === e.name); assert.equal(host.src, 'campus'); assert.equal(blds[blds.find((q) => q.on !== undefined).on], host); assert.equal(feats.tanks.length, 1); assert.equal(blds[feats.tanks[0][4]], host);
  for (const t of doc.high) assert.ok(blds.some((q) => q.pn === t.name && q.h === t.h), t.name + ' 保持原高');
  for (const q of doc.edits) if (q.hip) { const [v, t] = q.hip, z = v.filter((_, i) => i % 3 === 2); assert.ok(Math.max(...t) < v.length / 3 && t.length % 3 === 0 && Math.min(...z) === 0 && Math.max(...z) > 10, '瓦頂屋面'); }
  const T = campusTrees([{ doc, at, covers }], new Float32Array([...far, 5, ...at(0, 0), 5]), { half }); assert.equal(T.length / 3, 1 + doc.trees.length / 3, '範圍內換成判讀的樹，範圍外照舊');
  for (let i = 0; i < doc.trees.length; i += 3) assert.ok(doc.trees[i + 2] >= 30 && doc.trees[i + 2] <= 170);
  console.log(row.id, row.title, '街屋', lots.length, '樓數有依據', lots.filter((l) => l.sure).length, '沿用輪廓', doc.edits.length, '校舍核對', facts.buildings.length, '樹', doc.trees.length / 3, '中心重疊', bad);
}
// 地面：車道不動，鋪面與綠地互斥
{
  const W = 10, image = { width: W, data: new Uint8ClampedArray(W * W * 4) }; image.data[0] = 255;
  paintCampus([{ ground: { w: 2, h: 1, kind: new Uint8Array([1, 2]) }, from: [-5, -5], to: [5, 5] }], image, 5);
  assert.deepEqual([...image.data.slice(0, 3)], [255, 0, 0]); assert.deepEqual([...image.data.slice(4, 7)], [0, 0, 190]); assert.deepEqual([...image.data.slice(36, 39)], [0, 215, 0]);
}
assert.deepEqual(rgb('ffffff'), [1, 1, 1]); assert.ok(rgb('808080')[0] < 0.23);
console.log('verify_campuses OK');
