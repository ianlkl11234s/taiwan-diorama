// 路寬修正：只收窄依等級推估的路段；有標註的寬度、平地巷道與高架不動；同名路段寬度一致。
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { HeightGrid, deckRise } from '../../web/geometry.js';
import { sharpCorner, fitRoads, guessed, clearStreets, fitDecks } from '../../web/road-widths.js';
import { stairRows, roadClearance } from '../../web/settlements.js';
import { company, coverGreen, villageGreen } from '../../web/textures.js';

const box = (x, y, w, d) => ({ h: 7, rings: [[[x, y], [x + w, y], [x + w, y + d], [x, y + d]]] });
const line = (c, w, y, more = {}) => ({ c, w, pts: [[-100, y], [100, y]], ...more });
const flat = () => 0, hill = (x, y) => y * 0.4;
const rows = (gap) => Array.from({ length: 18 }, (_, i) => [box(-98 + i * 11, gap, 9, 10), box(-98 + i * 11, -gap - 10, 9, 10)]).flat();

let roads = [line('primary', 24, 0, { name: '省道' })];
fitRoads(roads, rows(4.5), flat); assert(roads[0].w >= 13 && roads[0].w < 14, `平地不低於原寬 55%：${roads[0].w}`);
roads = [line('primary', 24, 0, { name: '山路' })]; fitRoads(roads, rows(4.5), hill); assert.equal(roads[0].w, 8.4, '山城依房屋間距');
roads = [line('secondary', 20, 0)]; fitRoads(roads, [], hill); assert.equal(roads[0].w, 8.6, '橫坡上的縣道');
roads = [line('secondary', 20, 0)]; fitRoads(roads, rows(14), flat); assert.equal(roads[0].w, 20, '房子退得夠遠就不動');
roads = [line('primary', 26.7, 0)]; assert.equal(guessed(roads[0]), false); fitRoads(roads, rows(4), hill); assert.equal(roads[0].w, 26.7, '有車道數的寬度不動');
roads = [line('primary', 24, 0, { b: 1 })]; fitRoads(roads, rows(4), hill); assert.equal(roads[0].w, 24, '橋不動');
roads = [line('residential', 6, 0)]; fitRoads(roads, rows(2.2), flat); assert.equal(roads[0].w, 6, '平地巷道不動');
roads = [line('primary', 24, 0, { name: '濱海公路' }), line('primary', 15.2, 60, { name: '濱海公路' })]; fitRoads(roads, [], hill); assert.equal(roads[0].w, 15.2, '同名路段沿用標註');
roads = [line('tertiary', 14, 0, { name: '街' }), { c: 'tertiary', w: 14, name: '街', pts: [[100, 0], [130, 0]] }]; fitRoads(roads, rows(3.6), hill); assert.equal(roads[0].w, roads[1].w, '同名路段一致');

// 階梯碰到車道邊緣就停。
const carriage = line('primary', 8, 0), steps = { c: 'steps', w: 2, pts: [[0, -30], [0, 30]] }, clear = roadClearance([carriage, steps]);
const all = stairRows([steps], { ground: hill, inside: () => true }), cut = stairRows([steps], { ground: hill, inside: () => true, clear });
assert(cut.length < all.length && cut.every(([, y]) => Math.abs(y) > 4), '石階不鋪上馬路');
assert(villageGreen([50, ...Array(19).fill(10)]) > 0.6 && villageGreen(Array(20).fill(50)) === 0, '山村空地帶綠、都市維持鋪面');
{
  const n = 20, woods = new Uint8Array(n * n).fill(10), at = (r, q) => r * n + q;
  woods[at(3, 3)] = 50; for (let r = 11; r < 17; r++) for (let q = 11; q < 17; q++) woods[at(r, q)] = 50;
  const g = coverGreen(woods, n); assert(g[at(3, 3)] > 0.85 && g[at(3, 3)] <= 1 && Math.abs(g[at(13, 13)] - villageGreen(woods)) < 1e-6, '林間零星的建成格幾乎全綠，成片街區不變');
  assert(coverGreen(new Uint8Array(n * n).fill(50), n).every((v) => v === 0));
}
assert.deepEqual([...company([box(0, 0, 8, 8), box(12, 0, 8, 8), box(80, 0, 8, 8)])], [1, 1, 0]);

// 短橋不摺成尖塔；人行天橋、長橋與接到高架的路段照原值。
const span = (pts, more = {}) => deckRise({ pts, ...more });
assert.deepEqual(span([[0, 0, 0], [4.5, 0, 9], [9, 0, 0]]).map((v) => +v.toFixed(2)), [0, 0.66, 0]);
assert(Math.max(...span([[0, 0, 0], [15, 0, 7.7], [30, 0, 0]])) < 1.6);
assert.deepEqual(span([[0, 0, 0], [4.5, 0, 6.5], [9, 0, 0]], { foot: 1 }), [0, 6.5, 0]);
assert.deepEqual(span([[0, 0, 0], [50, 0, 9], [100, 0, 0]]), [0, 9, 0]);
assert.deepEqual(span([[0, 0, 9], [10, 0, 9], [20, 0, 9]]), [9, 9, 9]);

// 壓到路緣的牆角退到路外：頂點數不變、連棟的共用牆角一起退；壓在路中央、退太多的維持原樣。
{
  const street = line('residential', 8, 0), at = (x, y, w, d, more) => ({ ...box(x, y, w, d), ...more });
  const row = [at(0, 3, 8, 10), at(8, 3, 8, 10), at(30, -2, 8, 12), at(50, 6, 8, 10), at(1, 3.2, 4, 4, { on: 0 }), at(70, 1, 8, 3), at(20, 3, 8, 10, { lm: 'x' })], was = structuredClone(row), tanks = [[4, 3.6, 0.6, 1.5, 0]];
  assert.equal(clearStreets(row, [street], tanks), 2);
  for (const id of [0, 1]) { assert.equal(row[id].rings[0].length, 4); assert.equal(Math.min(...row[id].rings[0].map((p) => p[1])), 4.35); assert.equal(Math.max(...row[id].rings[0].map((p) => p[1])), 13); }
  assert.deepEqual(row[0].rings[0][1], row[1].rings[0][0], '共用牆角一起退');
  for (const id of [2, 3, 5, 6]) assert.deepEqual(row[id], was[id]);
  assert(Math.min(...row[4].rings[0].map((p) => p[1])) >= 4.3, '頂樓加蓋跟著退'); assert(tanks[0][1] - 0.6 >= 4.3, '水塔留在屋頂上');
  const bridge = [at(0, 3, 8, 10)]; assert.equal(clearStreets(bridge, [{ ...street, b: 1 }]), 0);
}

// 立體橋面：推估寬度跟著兩端同級的路；標了車道數、兩端沒有路、或兩端本來就一樣寬的不動。
{
  const road = (c, w, x0, x1, more = {}) => ({ c, w, pts: [[x0, 0], [x1, 0]], ...more }), deck = (w, more = {}) => ({ c: 'secondary', w, pts: [[0, 0, 9], [40, 0, 9]], ...more });
  const roads = [road('secondary', 8.6, -50, 0), road('primary', 24, 0, -40), road('secondary', 9.4, 40, 90)];
  const decks = [deck(20), deck(20, { lanes: '4' }), deck(20, { pts: [[500, 0, 9], [540, 0, 9]] }), deck(16.5)];
  assert.equal(fitDecks(decks, roads).length, 1); assert.deepEqual(decks.map((d) => d.w), [8.6, 20, 20, 16.5], '只有推估寬度的橋面跟著路收窄');
  const city = [deck(20)]; fitDecks(city, [road('secondary', 20, -50, 0), road('secondary', 20, 40, 90)]); assert.equal(city[0].w, 20, '都市橋面不變');
}
// 橋面：沒標寬度時跟著兩端的路收窄；標了寬度的不動。
{
  const line = (c, w, pts, b) => ({ c, w, pts, b, name: '' }), rise = (x, y) => y * 0.5;
  const list = [line('unclassified', 8, [[-60, 0], [0, 0]]), line('unclassified', 8, [[0, 0], [30, 0]], 1), line('unclassified', 8, [[30, 0], [90, 0]]), line('unclassified', 7.2, [[30, 0], [60, 40]], 1)];
  fitRoads(list, [], rise);
  assert(list[0].w < 7 && list[1].w === list[0].w, `橋 ${list[1].w} 要接上兩端 ${list[0].w}`);
  assert.equal(list[3].w, 7.2);
  assert(sharpCorner([[0, 0], [10, 0], [10, 2]]) < 12 && sharpCorner([[0, 0], [10, 0], [10, 10], [0, 10]]) > 89);
}

const report = [];
for (const name of ['xiangshan-xinyi', 'tamsui-estuary', 'jiufen', 'sun-moon-lake']) {
  const dir = new URL(`../../data/packs/${name}/`, import.meta.url); if (!existsSync(dir)) continue;
  const json = (f) => JSON.parse(readFileSync(new URL(f, dir))), meta = json('meta.json'), raw = readFileSync(new URL('height.f32', dir)), list = json('roads.json');
  const grid = new HeightGrid(meta, new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
  const was = list.map((r) => r.w), fixed = list.map((r) => !guessed(r)), t = performance.now(), change = fitRoads(list, json('buildings.json'), (x, y) => grid.bicubic(x, y));
  list.forEach((r, i) => { assert(r.w <= was[i] && r.w >= 3.5 || r.w === was[i]); if (fixed[i] && !(r.b && r.w < was[i])) assert.equal(r.w, was[i]); if (r.b && r.w < was[i]) assert(list.some((o) => !o.b && o.w === r.w) || r.w >= 4.2, '橋面只收到和兩端的路一樣寬'); });
  const t2 = performance.now(), houses = json('buildings.json'), before = houses.map((b) => b.rings), moved = clearStreets(houses, list); houses.forEach((b, i) => { if (b.rings !== before[i]) { assert.equal(b.rings[0].length, before[i][0].length); assert(b.rings[0].every((p, k) => Math.hypot(p[0] - before[i][0][k][0], p[1] - before[i][0][k][1]) < 6)); } });
  report.push({ 退讓房屋: moved, 退讓ms: Math.round(performance.now() - t2), 場景: name, 路段: list.length, 收窄: list.filter((r, i) => r.w !== was[i]).length, 路名組數: change.length, ms: Math.round(performance.now() - t) });
}
console.table(report);
console.log(JSON.stringify({ status: 'pass' }));
