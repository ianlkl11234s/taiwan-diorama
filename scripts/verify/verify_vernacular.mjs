// 街屋語彙：零件要貼在自己的牆上、不穿鄰房、不出屋頂邊界，騎樓向街且水密，同一棟每次相同。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { HeightGrid, buildingGeometry, BuildingPicker, pointInPoly } from '../../web/geometry.js';
import { survey, placeParts, vernacularLayer, PARTS, TYPE, storeys } from '../../web/vernacular.js';
import { wallFrames, WALL } from '../../web/facades.js';

const flat = (N = 40, half = 200, f = () => 0) => { const M = N + 1, E = new Float32Array(M * M), step = 2 * half / N; for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) E[i * M + j] = f(-half + j * step, half - i * step); return { E, WL: new Float32Array(M * M).fill(NaN), N, M, half, step, seaLevel: null }; };
const box = (x, y, w, d, h, more = {}) => ({ h, rings: [[[x, y], [x + w, y], [x + w, y + d], [x, y + d]]], ...more });
// 臨大路的一排透天（南面臨街）、巷內公寓、街角大樓、廟與學校。
const street = { c: 'secondary', w: 15, pts: [[-180, -12], [180, -12]] }, lane = { c: 'residential', w: 6, pts: [[-180, 46], [180, 46]] };
const row = Array.from({ length: 10 }, (_, i) => box(-60 + i * 5, 0, 5, 16, 10 + (i % 3) * 3.3));
const blds = [...row, box(20, 0, 24, 18, 13.4), ...[0, 1, 2].map((i) => box(-60 + i * 20, 27, 16, 12, 14)), box(60, 0, 26, 24, 40), box(100, 0, 20, 20, 9, { t: 1 }), box(130, 0, 30, 20, 12, { poi: 'edu' }), box(-120, 0, 9, 9, 3.2)];
const run = (surf, list = blds) => { for (const b of list) { delete b.arcade; delete b.window; } const picker = new BuildingPicker(list, 40); const s = survey({ blds: list, surf, roads: [street, lane], picker }); return { ...s, picker }; };
const surf = flat(), a = run(surf);
assert.equal(a.counts.row, 11, JSON.stringify(a.counts));
assert.equal(a.counts.walkup, 3);
for (const r of a.info.slice(0, 10)) { assert.equal(r.type, TYPE.row); assert(r.face.ny < -0.99, 'the front faces the street'); assert(r.sure >= 0.65); }
assert(a.info.slice(0, 10).filter((r) => r.arcade).length >= 8, 'arcades continue along the row');
for (const r of a.info.slice(11, 14)) { assert.equal(r.type, TYPE.walkup); assert.equal(r.arcade, null, 'lanes have no arcade'); assert(r.face.ny > 0.99); }
for (const i of [15, 16, 17]) assert.equal(a.info[i], null);
assert.equal(new Set(a.info.slice(0, 14).filter(Boolean).map((r) => r.type)).size, 2, 'two vocabularies in one block');
assert.equal(run(flat(40, 200, (x, y) => y * 0.35)).counts.arcade, 0, 'steep fronts fall back to a plain wall');
const again = run(surf); assert.deepEqual(again.info.map((r) => r && [r.type, r.window, !!r.arcade, r.seed]), a.info.map((r) => r && [r.type, r.window, !!r.arcade, r.seed]));

function check(blds, surf, res, label) {
  const { picker } = res, geo = buildingGeometry(blds, surf), tops = geo.userData.tops, rows = placeParts({ blds, tops, info: res.info, picker });
  let hits = 0, off = 0, n = 0;
  for (const [kind, list] of Object.entries(rows)) for (const o of list) {
    n++;
    assert([o.x, o.y, o.z, o.w, o.h, o.d, o.yaw].every(Number.isFinite));
    const nx = Math.sin(o.yaw), ny = -Math.cos(o.yaw), b = blds[o.id];
    if (kind === 'skin') {
      // 屋頂增建的外皮：站在主樓屋頂上，與增建同高，朝外。
      const host = blds[b.on]; assert(host, `${label}: a skin belongs to a rooftop box`);
      assert(Math.abs(o.z - tops[b.on]) < 0.5 && Math.abs(o.z + o.h - tops[o.id]) < 1e-3, `${label}: skin height`);
      assert(pointInPoly(o.x - nx * 0.3, o.y - ny * 0.3, b.rings) && !pointInPoly(o.x + nx * 0.3, o.y + ny * 0.3, b.rings), `${label}: skin faces out`);
      continue;
    }
    if (kind === 'shed' || kind === 'canopy' || kind === 'stair') {
      for (const u of [-0.5, 0.5]) for (const v of [-0.5, 0.5]) { const c = Math.cos(o.yaw), s = Math.sin(o.yaw), px = o.x + u * o.w * c + v * o.d * nx, py = o.y + u * o.w * s + v * o.d * ny; if (!pointInPoly(px, py, b.rings)) off++; }
      assert(Math.abs(o.z - tops[o.id]) < 1e-3, 'roof parts stand on the roof');
    } else {
      if (picker.pick(o.x + nx * (o.d + 0.2), o.y + ny * (o.d + 0.2), 0) >= 0) hits++;
      assert.equal(picker.pick(o.x - nx * 0.4, o.y - ny * 0.4, 0) >= 0, true, `${label}: ${kind} hangs on a wall`);
      const base = tops[o.id] - b.h; assert(o.z > base + 1.5 && o.z < tops[o.id] + 0.5, `${label}: ${kind} height ${o.z - base}`);
    }
  }
  assert.equal(hits, 0, `${label}: parts stay out of neighbours`); assert.equal(off, 0, `${label}: roof parts stay on the roof`);
  return { geo, rows, n };
}
const b = check(blds, surf, a, 'street');
assert(b.rows.cage.length > 6 && b.rows.board.length > 4, JSON.stringify(Object.fromEntries(Object.entries(b.rows).map(([k, v]) => [k, v.length]))));
// 騎樓牆：朝街的上半牆、退縮的店面都存在，法線朝外，退縮面不被當成共同壁。
wallFrames(b.geo, blds, a.picker);
const { position, normal, aBid, aWall } = b.geo.attributes, first = a.info.findIndex((r) => r?.arcade), arc = a.info[first].arcade;
let upper = 0, shop = 0, soffit = 0;
for (let i = 0; i < position.count; i += 1) if (aBid.getX(i) === first) {
  const y = -position.getZ(i) * 1000, z = position.getY(i) * 1000;
  if (normal.getZ(i) > 0.99 && aWall.getY(i) > 0) { if (Math.abs(y - arc.p[1]) < 0.01) { upper++; assert(z >= arc.head - 0.01); } else if (Math.abs(y - arc.p[1] - arc.depth) < 0.01) { shop++; assert.notEqual(aWall.getZ(i) % 8, WALL.party); assert(aWall.getZ(i) >= 8); } }
  if (normal.getY(i) < -0.99) soffit++;
}
assert(upper >= 4 && shop >= 4 && soffit >= 4, `${upper}/${shop}/${soffit}`);
for (const [kind, make] of Object.entries(PARTS)) { const g = make(); assert(g.attributes.position.count < 420, kind); assert.equal(g.attributes.aTone.count, g.attributes.position.count); }
const layer = vernacularLayer(b.rows); layer.restyle({ id: 'white', building: { color: '#ffffff' } });
assert.equal(layer.update(0.4, new THREE.Vector3()), true); assert(layer.stats.shown > 20); assert.equal(layer.update(0.4, new THREE.Vector3(0.01, 0, 0)), false, 'small moves keep the same instances');
layer.update(3, new THREE.Vector3()); assert.equal(layer.group.visible, false);

// 真實資料包。地形只需要高程，水面挖深不影響建物，因此不建立畫布。
const report = [];
for (const name of ['xiangshan-xinyi', 'tamsui-estuary', 'jiufen', 'sun-moon-lake']) {
  const dir = new URL(`../../data/packs/${name}/`, import.meta.url), json = (f) => JSON.parse(readFileSync(new URL(f, dir)));
  const meta = json('meta.json'), list = json('buildings.json'), roads = json('roads.json'), raw = readFileSync(new URL('height.f32', dir)), feats = json('features.json');
  const h = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4), grid = new HeightGrid(meta, h), half = meta.size_m / 2;
  const surface = terrain(grid, half), t0 = performance.now(), res = run2(list, surface, roads), t1 = performance.now();
  const was = (() => { const l = list.map((q) => ({ ...q, arcade: undefined, window: undefined })); return buildingGeometry(l, surface).attributes.position.count; })();
  const t2 = performance.now(), done = check(list, surface, res, name), t3 = performance.now();
  report.push({ pack: name, 棟: list.length, 透天: res.counts.row, 公寓: res.counts.walkup, 大樓: res.counts.block, 騎樓: res.counts.arcade, 零件: done.n, '頂點 原→新': `${was}→${done.geo.attributes.position.count}`, '判斷 ms': +(t1 - t0).toFixed(0), '建網格＋零件＋檢查 ms': +(t3 - t2).toFixed(0) });
}
function terrain(grid, half, N = 600) {
  const M = N + 1, step = 2 * half / N, E = new Float32Array(M * M);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) E[i * M + j] = grid.bicubic(-half + j * step, half - i * step);
  return { E, WL: new Float32Array(M * M).fill(NaN), N, M, half, step, seaLevel: null };
}
function run2(list, surface, roads) { const picker = new BuildingPicker(list, 40); return { ...survey({ blds: list, surf: surface, roads: Array.isArray(roads) ? roads : roads.roads || roads.lines, picker }), picker }; }
// 中景簡化：外形不變、面數不到四成，拉近就還原。
{
  const row = { x: 0, y: 0, z: 0, yaw: 0, w: 1, h: 1, d: 1, color: 0xffffff, id: 0 }, layer = vernacularLayer(Object.fromEntries(Object.keys(PARTS).map((k) => [k, [row]]))), here = new THREE.Vector3();
  const faces = (g) => g.index.count / 3, size = (g) => { g.computeBoundingBox(); return g.boundingBox.getSize(new THREE.Vector3()); };
  layer.update(0.62, here);
  for (const p of layer.parts) {
    assert.equal(p.mesh.geometry, p.slim, `${p.mesh.name}：中景要用簡化形狀`);
    assert(size(p.full).distanceTo(size(p.slim)) < 0.03, `${p.mesh.name}：簡化後外形不能變`);
  }
  const cage = layer.parts.find((p) => p.mesh.name === 'cage');
  assert(faces(cage.slim) <= faces(cage.full) * 0.4 && !cage.mesh.castShadow, '鐵窗是最大宗，中景至少省六成且不投影');
  layer.update(0.3, here);
  for (const p of layer.parts) assert(p.mesh.geometry === p.full && p.mesh.castShadow, `${p.mesh.name}：拉近要還原`);
}
console.table(report);
console.log(JSON.stringify({ status: 'pass', storeys: [6, 10, 13.4, 16].map(storeys) }));
