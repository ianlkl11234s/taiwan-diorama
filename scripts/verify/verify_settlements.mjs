// 山城聚落檔與套用規則（不開瀏覽器）：node scripts/verify/verify_settlements.mjs
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { lanternRows, tombPose, settleHouses, applyHouses, clearHouseTrees, stairRows, roadClearance, tint, nearby, known } from '../../web/settlements.js';
import { lanternGlow } from '../../web/textures.js';
import { overgrown } from '../../web/landscape.js';
import { tmerc, inRing } from '../../web/gen/geom.js';
const dir = new URL('../../web/settlements/', import.meta.url), index = JSON.parse(readFileSync(new URL('index.json', dir)));
const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5));
assert.deepEqual([...index.map((r) => r.id)].sort(), files.sort(), '索引與檔案一致');
assert.deepEqual([...known].sort(), files, '每個聚落都有載入路徑');
const overlap = (a, b) => { const [A, B] = [a, b].map((r) => { const c = r.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]); return { c, R: Math.max(...r.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))) }; }); return Math.hypot(A.c[0] - B.c[0], A.c[1] - B.c[1]) < A.R + B.R; };
for (const row of index) {
  const doc = JSON.parse(readFileSync(new URL(row.id + '.json', dir))), P = tmerc(doc.center[0], doc.center[1]), half = 2600, at = (x, y) => P.fwd(doc.center[0] + x / doc.metres[0], doc.center[1] + y / doc.metres[1]);
  assert.ok(doc.note.observed && doc.note.inferred && doc.note.license, row.id + ' 要寫明觀測、推估與授權');
  assert.ok(nearby(P.fwd, 300).some((r) => r.id === row.id), '中心附近找得到這個聚落');
  assert.equal(nearby((lo, la) => { const [x, y] = P.fwd(lo, la); return [x + 90000, y]; }, 1200).length, 0, '別處的場景不載入');
  for (const [x, y, w, d, a, f, t] of doc.houses) { assert.ok(w >= 2.6 && w <= 46 && d >= 2.5 && d <= 46 && a >= 0 && a <= 180 && f >= 1 && f <= 5 && doc.tones[t], `${row.id} 數值範圍 ${[x, y, w, d, a, f, t]}`); assert.ok(doc.area.some(([W, S, E, N]) => x >= W - 1 && x <= E + 1 && y >= S - 1 && y <= N + 1), '房屋在判讀範圍內'); }
  // 套用：保留測繪輪廓、廟宇、地標與範圍外的房子；推估位置的房子換掉；加蓋與水塔的索引正確
  const first = doc.houses[0] || doc.roofs[0], [hx, hy] = at(first[0], first[1]), sq = (x, y, r = 5) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];
  const far = [half - 40, half - 40], blds = [{ src: 'osm', h: 6, rings: [sq(hx, hy)] }, { src: 'v4_addr', h: 6, rings: [sq(hx + 30, hy)] }, { src: 'ours2', t: '某廟', h: 6, rings: [sq(hx + 60, hy)] }, { src: 'ours2', h: 6, rings: [sq(...far)] }, { on: 1, h: 3, rings: [sq(hx + 30, hy, 2)] }, { on: 0, h: 3, rings: [sq(hx, hy, 2)] }];
  const outside = !doc.area.some(([W, S, E, N]) => { const a = at(W, S), b = at(E, N); return far[0] > a[0] && far[0] < b[0] && far[1] > a[1] && far[1] < b[1]; });
  const feats = { tanks: [[0, 0, 0, 0, 1], [0, 0, 0, 0, 0]] }, plan = settleHouses([{ doc, at }], blds, { half }), n = applyHouses(blds, feats, plan);
  assert.equal(blds.filter((b) => b.src === 'osm').length, 1); assert.equal(blds.filter((b) => b.t).length, 1); assert.equal(blds.filter((b) => b.src === 'v4_addr').length, doc.houses.length ? 0 : 1, '有判讀才換掉推估位置的房子'); assert.equal(doc.mode, doc.houses.length ? 'detect' : 'tones');
  if (outside) assert.equal(blds.filter((b) => b.src === 'ours2' && !b.t).length, 1, '範圍外的房子不動');
  if (!doc.houses.length) { assert.equal(n.removed + n.added, 0); assert.ok(blds.filter((b) => b.src === 'osm')[0].tint, '輪廓拿到屋頂顏色'); console.log(row.id, row.title, '沿用圖資輪廓，屋頂顏色', doc.roofs.length); continue; }
  const add = blds.find((b) => b.on !== undefined); assert.equal(blds.filter((b) => b.on !== undefined).length, 1); assert.equal(blds[add.on].src, 'osm'); assert.equal(feats.tanks.length, 1); assert.equal(blds[feats.tanks[0][4]].src, 'osm');
  assert.ok(n.added > doc.houses.length * 0.8, `${row.id} 放入 ${n.added}／${doc.houses.length}`);
  assert.ok(!plan.added.some((b) => inRing(hx, hy, b.rings[0])), '不壓在保留的輪廓上');
  // 房屋彼此的重疊率
  const near = new Map(); let bad = 0, pairs = 0; plan.added.forEach((b, i) => { const [x, y] = b.rings[0][0], k = `${Math.floor(x / 20)},${Math.floor(y / 20)}`; (near.get(k) || near.set(k, []).get(k)).push(i); });
  for (const b of plan.added) { const [x, y] = b.rings[0][0], i = Math.floor(x / 20), j = Math.floor(y / 20), c = b.rings[0].reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]); for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (const o of near.get(`${i + p},${j + q}`) || []) if (plan.added[o] !== b && overlap(b.rings[0], plan.added[o].rings[0])) { pairs++; if (inRing(...c, plan.added[o].rings[0])) bad++; } }
  assert.ok(bad <= plan.added.length * 0.01, `${row.id} 中心落在別棟裡 ${bad}`);
  const r = plan.added[0].rings[0], mid = r.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]);
  assert.equal(clearHouseTrees(new Float32Array([...mid, 5, far[0], far[1], 5]), plan.added).length, 3, '屋頂上的樹拿掉，遠處的樹留著');
  console.log(row.id, row.title, '房屋', doc.houses.length, '放入', n.added, '換掉', n.removed, '墓座', (doc.tombs || []).length, '中心落在別棟', bad);
}
assert.ok(tint('dark', 3, 4).every((v) => v > 0 && v < 0.3)); assert.deepEqual(tint('red', 3, 4), tint('red', 3, 4), '同位置同顏色');
const st = stairRows([{ c: 'steps', w: 2, pts: [[0, 0], [20, 0]] }, { c: 'footway', w: 2, pts: [[0, 5], [20, 5]] }], { ground: (x) => x * 0.4, inside: () => true });
assert.ok(st.length >= 20 && st.every((r, i) => !i || r[2] > st[i - 1][2]), '石階逐階升高，步道不做石階');
assert.equal(stairRows([{ c: 'steps', w: 2, pts: [[0, 0], [20, 0]] }], { ground: () => 5, inside: () => true }).length, 0, '平地沒有石階');
// 墓座離開車道：寬 10 公尺的路，路面上是負值、路外 5 公尺就是 5；階梯不算車道。
{
  const gap = roadClearance([{ c: 'secondary', w: 10, pts: [[-100, 0], [100, 0]] }, { c: 'steps', w: 3, pts: [[0, 40], [0, 90]] }]);
  assert.ok(gap(10, 0) < 0); assert.ok(Math.abs(gap(10, 10) - 5) < 1e-6); assert.ok(gap(0, 60) >= 19);
}
// 燈籠光：正下方最亮、九公尺外沒有；一排燈籠連成光帶；北面在上。
{
  const W = 200, half = 100, one = lanternGlow([[0, 50]], half, W), row = lanternGlow(Array.from({ length: 20 }, (_, i) => [i * 2.6 - 26, 0]), half, W), at = (g, x, y) => g[Math.floor(half - y) * W + Math.floor(x + half)];
  assert.ok(at(one, 0, 50) > 60); assert.equal(at(one, 0, 38), 0); assert.equal(at(one, 0, -50), 0);
  const line = Array.from({ length: 30 }, (_, i) => at(row, i - 15, 0)); assert.ok(Math.min(...line) > 130 && Math.max(...line) - Math.min(...line) < 30, '光帶連續 ' + line);
}
// 長回草木的舊礦場不塗裸岩；真正裸露的礦場、沒有衛星覆蓋的舊資料照舊。
{
  const n = 20, step = 20, half = 200, ring = [[-100, -100], [100, -100], [100, 100], [-100, 100]], cover = (v) => ({ n, half, step, samples: new Uint8Array(n * n).fill(v) }), quarry = { kind: 'quarry', rings: [ring] };
  assert.equal(overgrown(quarry, cover(10)), true); assert.equal(overgrown(quarry, cover(60)), false); assert.equal(overgrown(quarry, null), false); assert.equal(overgrown({ kind: 'industrial', rings: [ring] }, cover(10)), false);
}
// 燈籠：兩側有牆就橫拉一串，只有一側有牆就掛在那側，兩側都沒有就不掛。每一顆都要靠得到東西。
{
  const road = [{ pts: [[0, 0], [52, 0]] }], opt = (left, right) => ({ ground: () => 10, inside: () => true, wallAlong: (x, y, nx, ny) => ny < 0 ? left : right });
  const both = lanternRows(road, opt(2, 3)), one = lanternRows(road, opt(null, 2)), none = lanternRows(road, opt(null, null));
  assert.equal(both.ropes.length, 10); assert.equal(both.rows.length, 30); assert(both.ropes.every(([, y, , a, span]) => Math.abs(y - 0.5) < 1e-9 && Math.abs(a - Math.PI / 2) < 1e-9 && span >= 5));
  assert(both.rows.every(([, y, z]) => y > -2 && y < 3 && z > 12.4 && z < 14), '燈籠在兩面牆之間，底下走得過人');
  assert.equal(one.ropes.length, 0); assert.equal(one.rows.length, 10); assert(one.rows.every(([, y]) => y > 1 && y < 2));
  assert.equal(none.rows.length, 0);
  // 地面的光不跟著燈籠斷掉：沒有牆的路段也連成一線，有牆的路段較亮。
  const strip = (rows) => { const g = lanternGlow(rows.glow, 100, 200); return Array.from({ length: 44 }, (_, i) => g[100 * 200 + 104 + i]); }, bare = strip(none), full = strip(both);
  assert.ok(Math.min(...bare) > 110, '沒有掛燈籠的路段也要亮 ' + Math.min(...bare)); assert.ok(Math.min(...full) > Math.max(...bare), '掛燈籠的路段較亮');
}
// 墓座：四種坡度下底板都貼著地面，下坡側露出的底座不超過邊長的四分之一多一點；水平擺放（原本的做法）在三十度坡上會超過。
{
  const show = (pose, tan) => { const d = 0.585 * pose.s, floor = 0.16 * 0.95 * pose.s, z = (along) => pose.z + floor * Math.cos(pose.tilt) - along * Math.sin(pose.tilt), out = d * Math.cos(pose.tilt); return { front: (z(d) - (100 - out * tan)) / pose.s, back: (z(-d) - (100 + out * tan)) / pose.s }; };
  for (const tan of [0, 0.25, 0.53, 0.8]) for (const w of [3, 5, 9]) {
    const pose = tombPose(0, 0, w, (x) => 100 - x * tan), { front, back } = show(pose, tan);
    assert.ok(front > 0.03 && front < 0.36, `坡度 ${tan} 下坡側露出 ${front.toFixed(2)}`); assert.ok(back > -0.26, `坡度 ${tan} 上坡側埋入 ${back.toFixed(2)}`);
    assert.ok(Math.sin(pose.a) > 0.9 || tan === 0, '面向下坡');
  }
  assert.ok(show({ s: 4, z: 100.12, tilt: 0 }, 0.53).front > 0.45, '原本的水平擺法應該不合格');
}
console.log('聚落檢查通過');
