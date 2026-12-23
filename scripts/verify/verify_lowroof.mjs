// 低矮房屋的斜屋頂：量體不變、屋面朝外、屋簷不壓鄰房、該留平頂的留平頂。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HeightGrid, BuildingPicker, buildingGeometry, sampleE } from '../../web/geometry.js';
import { fitRect, planRoof, planRoofs, coverTag, convexRing, hipFaces, COVER } from '../../web/lowroof.js';
import { survey } from '../../web/vernacular.js';

const spin = (ring, a, cx = 50, cy = -30) => ring.map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
const rect = (w, d) => [[0, 0], [w, 0], [w, d], [0, d]], near = (a, b, e, m) => assert(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);
for (const a of [0, 0.4, 1.2, 2.7]) for (const [w, d] of [[14, 7], [7, 14]]) {
  const f = fitRect(spin(rect(w, d), a)); near(f.L, 14, 1e-6, 'long side'); near(f.W, 7, 1e-6, 'short side'); near(f.fill, 1, 1e-6, 'fill');
  const along = Math.abs(Math.sin(Math.atan2(f.s, f.c) - (w > d ? a : a + Math.PI / 2))); assert(along < 1e-6, 'the ridge follows the long side');
}
const L = [[0, 0], [14, 0], [14, 5], [6, 5], [6, 12], [0, 12]]; assert(fitRect(L).fill < 0.9);
const house = (more) => ({ h: 4.2, rings: [rect(12, 7)], ...more });
assert(planRoof(house()) || planRoof({ ...house(), rings: [spin(rect(12, 7), 0.3)] }), 'an ordinary house gets a pitched roof');
for (const more of [{ lm: 'x' }, { t: 1 }, { poi: 'temple' }, { poi: 'edu' }, { h: 12 }, { h: 1.5 }, { min_h: 3 }, { rings: [L] }, { rings: [rect(40, 12)] }, { rings: [rect(4, 3)] }, { rings: [rect(12, 7), rect(2, 2)] }])
  assert.equal(planRoof(house(more)), null, `keeps its own roof: ${JSON.stringify(more).slice(0, 40)}`);
assert.equal(planRoof(house(), { stacked: true }), null);
// 四坡頂：每片屋面落在自己的牆旁邊，合起來剛好鋪滿外框，沒有縫也不重疊。
const size = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
for (const ring of [[[0, 0], [13, 1], [11, 8], [2, 6]], [[0, 0], [12, 0], [15, 5], [8, 9], [1, 6]], [[0, 0], [10, 0], [4, 8]]]) for (const turn of [0, 0.9, 2.2]) for (const r of [ring, [...ring].reverse()]) {
  const c = convexRing(spin(r, turn)); assert(c && size(c.pts) > 0); const faces = hipFaces(c, c.edges.map(() => 0));
  assert.equal(faces.length, c.edges.length); near(faces.reduce((a, f) => a + size(f), 0), size(c.pts), 1e-6, 'faces tile the outline'); for (const f of faces) assert(size(f) > 0);
  assert(hipFaces(c, c.edges.map(() => 0.4)).reduce((a, f) => a + size(f), 0) > size(c.pts), 'eaves reach outside');
}
assert.equal(convexRing(L), null, 'concave outlines keep a flat roof');
// 標籤：Int8 範圍內、三種材質不重疊、方向誤差不到一格。
for (const cover of Object.values(COVER)) for (let i = 0; i < 64; i++) {
  const a = i / 64 * Math.PI, tag = coverTag({ cover, s: Math.sin(a), c: Math.cos(a) }); assert(tag <= -34 && tag >= -128 && Number.isInteger(tag), `tag ${tag}`);
  const code = -tag - 34; assert.equal(Math.floor(code / 32), cover);
}

const report = [];
for (const name of ['jiufen', 'sun-moon-lake', 'tamsui-estuary', 'xiangshan-xinyi']) {
  const dir = new URL(`../../data/packs/${name}/`, import.meta.url), json = (f) => JSON.parse(readFileSync(new URL(f, dir)));
  const meta = json('meta.json'), blds = json('buildings.json'), feats = json('features.json'), roads = json('roads.json'), raw = readFileSync(new URL('height.f32', dir));
  const grid = new HeightGrid(meta, new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)), half = meta.size_m / 2, N = 600, M = N + 1, step = 2 * half / N, E = new Float32Array(M * M);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) E[i * M + j] = grid.bicubic(-half + j * step, half - i * step);
  const surf = { E, WL: new Float32Array(M * M).fill(NaN), N, M, half, step, seaLevel: null }, picker = new BuildingPicker(blds, 40);
  survey({ blds, surf, roads: Array.isArray(roads) ? roads : roads.roads || roads.lines, picker });
  const slope = (x, y) => { const z = [[25, 0], [-25, 0], [0, 25], [0, -25]].map(([a, b]) => sampleE(E, half, N, x + a, y + b)); return Math.hypot(z[0] - z[1], z[2] - z[3]) / 50; };
  const flat = buildingGeometry(blds.map((b) => ({ ...b, low: undefined })), surf).attributes.position.count;
  const t0 = performance.now(), n = planRoofs(blds, { picker, tanks: feats?.tanks, slope }), ms = performance.now() - t0;
  const geo = buildingGeometry(blds, surf), { position, normal } = geo.attributes, { tops } = geo.userData;
  let into = 0, corners = 0, up = 0, drift = 0, hips = 0;
  blds.forEach((b, id) => {
    if (!b.low) return;
    const p = b.low, zt = tops[id]; let area = 0, volume = 0; if (p.hip) hips++;
    for (let k = 0; k < p.at.length; k += 3) {
      const tag = p.at[k + 2]; assert(Number.isInteger(tag) && tag <= -34 && tag >= -128);
      for (let i = p.at[k]; i < p.at[k + 1]; i++) {
        const x = position.getX(i) * 1000, y = -position.getZ(i) * 1000, z = position.getY(i) * 1000; assert([x, y, z].every(Number.isFinite));
        const ny = normal.getY(i); assert(ny > -1.001); if (ny > 0.5) up++;
        assert(z < zt + p.rise + 0.3 && z > zt - 2.4, `${name} #${id}: roof height ${z - zt}`);
        const out = p.hip ? Math.min(...p.hip.edges.map((e) => e.nx * x + e.ny * y - e.k)) < -0.05 : Math.abs(-(x - p.cx) * p.s + (y - p.cy) * p.c) > p.W / 2 + 0.05 || Math.abs((x - p.cx) * p.c + (y - p.cy) * p.s) > p.L / 2 + 0.05;
        if (out) { corners++; const hit = picker.pick(x, y, 0); if (hit >= 0 && hit !== id && tops[hit] > z + 0.2) into++; }   // 只算伸出牆外的角
      }
    }
    // 屋頂下的平均高等於資料高度（以共用索引的三角形積分）。
    const index = geo.index.array; for (let q = p.span[0]; q < p.span[1]; q += 3) {
      const [a, c, d] = [index[q], index[q + 1], index[q + 2]]; if (!(normal.getY(a) > 0.5)) continue;
      const v = [a, c, d].map((i) => [position.getX(i) * 1000, -position.getZ(i) * 1000, position.getY(i) * 1000]), t = ((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[1][1] - v[0][1]) * (v[2][0] - v[0][0])) / 2;
      area += t; volume += t * (v[0][2] + v[1][2] + v[2][2]) / 3;
      const cx = p.cx, cy = p.cy, mx = (v[0][0] + v[1][0] + v[2][0]) / 3, my = (v[0][1] + v[1][1] + v[2][1]) / 3; if (!p.hip && Math.hypot(mx - cx, my - cy) > 1) { const side = -(mx - cx) * p.s + (my - cy) * p.c, lean = -normal.getX(a) * p.s - normal.getZ(a) * p.c; if (Math.abs(side) > 0.5) assert(side * lean > 0, `${name} #${id}: the slope faces away from the ridge`); }
    }
    if (area > 0) drift = Math.max(drift, Math.abs(volume / area - zt)); else assert.fail(`${name} #${id}: no roof`);
  });
  assert(drift < 0.5, `mean height drifts by ${drift} m`);
  assert(into <= corners * 0.02, `${name}: ${into} of ${corners} eave corners are inside a taller neighbour`);
  const look = () => blds.map((b) => b.low && [b.low.cover, b.low.rise, ...b.low.eaves]), again = look(); planRoofs(blds, { picker, tanks: feats?.tanks, slope }); assert.deepEqual(look(), again, 'the same roof every time');
  report.push({ 地點: name, 棟: blds.length, 斜屋頂: n, 四坡: hips, '頂點 原→新': `${flat}→${position.count}`, 屋簷角: corners, 伸進較高鄰房: into, '平均高偏差 m': +drift.toFixed(3), ms: +ms.toFixed(0) });
}
console.table(report); console.log(JSON.stringify({ status: 'pass', roofs: report.reduce((a, r) => a + r.斜屋頂, 0) }));
