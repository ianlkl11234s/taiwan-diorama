// 水湳洞選煉廠遺址：五個辨識構件、貼地、斜牆角度、夜間發光、面數與周圍房屋。不開瀏覽器。
import assert from 'node:assert/strict';
import * as T from 'three';
import { locations } from '../../web/places/index.js';
import { ruins, terraces, slope, lowWalls, pool, BAYS, BAY, HALF, HALLS, hallLevels } from '../../web/places/smelter.js';
import { turn } from '../../web/places/kit.js';
import { planPlaces } from '../../web/places/spatial.js';
import { tmerc } from '../../web/gen/geom.js';

const at = turn(-4.63, 24.57, -0.18638), site = ruins.smelter;
// 現地地形（0.1 m）：列為 v＝-210…70 每 10 m，欄為 US。
const US = [-280,-260,-240,-200,-160,-140,-120,-100,-60,-40,-20,0,20,40,50,60], ROWS = [
  [232,204,203,173,148,145,142,135,198,215,226,220,227,252,266,303],
  [234,240,250,197,173,165,150,149,239,254,266,268,279,294,298,341],
  [261,298,301,255,218,198,183,193,278,290,290,297,326,338,331,379],
  [276,326,328,316,273,258,235,249,329,323,311,328,363,374,367,414],
  [269,338,353,354,325,319,313,327,383,367,358,373,398,407,402,436],
  [267,351,389,391,366,379,392,397,429,417,411,421,429,433,433,459],
  [275,360,423,420,411,427,444,454,470,466,466,471,462,461,468,488],
  [294,369,455,461,467,472,487,496,500,513,513,508,495,492,502,524],
  [320,381,469,507,519,513,522,529,531,556,550,542,535,533,544,575],
  [333,395,478,546,565,554,556,561,565,596,594,590,584,576,579,619],
  [342,411,489,579,600,587,589,592,613,635,640,634,625,608,599,653],
  [345,427,502,606,630,619,611,622,663,667,674,673,664,642,630,673],
  [349,438,517,631,670,650,634,661,720,700,702,710,707,681,663,688],
  [355,445,530,651,695,677,677,714,760,739,735,745,748,718,702,710],
  [364,445,538,648,692,696,705,732,775,774,768,767,769,753,743,743],
  [372,451,550,634,693,699,698,730,810,815,796,791,804,806,802,799],
  [378,463,563,624,694,699,698,741,854,864,848,851,861,864,863,861],
  [384,480,573,616,687,697,703,753,903,923,913,912,921,926,926,926],
  [393,497,583,613,677,695,708,769,944,974,975,974,981,981,978,978],
  [401,505,587,613,677,695,711,780,972,1019,1034,1026,1020,1018,1019,1021],
  [409,512,591,612,679,696,711,786,990,1051,1080,1071,1058,1052,1051,1048],
  [426,523,594,616,680,699,711,787,997,1077,1131,1130,1102,1086,1084,1078],
  [450,532,596,623,684,708,718,788,998,1099,1187,1191,1157,1142,1134,1120],
  [469,538,598,637,690,722,740,795,988,1107,1204,1224,1222,1207,1184,1161],
  [484,550,611,657,705,746,774,806,957,1089,1204,1243,1246,1229,1213,1196],
  [497,563,633,687,723,775,810,818,923,1057,1191,1247,1252,1243,1232,1218],
  [511,586,672,725,744,808,849,839,897,1016,1172,1249,1260,1248,1240,1232],
  [527,605,704,776,770,848,879,867,880,989,1141,1249,1269,1262,1256,1248],
  [556,624,728,833,812,894,909,901,882,974,1111,1241,1282,1283,1278,1267]];
const terrain = (u, v) => {
  const r = Math.min(ROWS.length - 1.001, Math.max(0, (v + 210) / 10)), i = Math.floor(r);
  let j = US.findIndex((x) => x > u) - 1; if (j < 0) j = u < US[0] ? 0 : US.length - 2;
  const t = Math.min(1, Math.max(0, (u - US[j]) / (US[j + 1] - US[j]))), row = (k) => ROWS[k][j] * (1 - t) + ROWS[k][j + 1] * t;
  return (row(i) * (1 - r + i) + row(i + 1) * (r - i)) / 10;
};
const [ca, sa] = [Math.cos(-0.18638), Math.sin(-0.18638)];
const uv = (x, z) => { const [p, q] = [x + 4.63, z - 24.57]; return [p * ca - q * sa, p * sa + q * ca]; };
const base = terrain(...uv(0, 0)), G = (u, v) => terrain(u, v) - base;
const make = (night) => site.create({ night, ground: (x, z) => G(...uv(x, z)) });
const model = make(true), group = model.group, meshes = group.children.filter((m) => m.isMesh), clumps = [];
group.traverse((m) => m.isInstancedMesh && clumps.push(m));
const stone = meshes.find((m) => m.material.name === 'concrete');
assert(stone, '找不到混凝土主體');
const parts = group.userData.parts, pos = stone.geometry.attributes.position;

// 1. 五個必要構件都有實際的面。
for (const name of ['wall', 'frame', 'terraces', 'slope', 'lowWalls', 'west']) assert(parts[name]?.[1] - parts[name]?.[0] > 90, `缺構件 ${name}`);
assert(terraces.length >= 4 && terraces.length <= 6, '駁坎應為四到六層');
assert(lowWalls.length >= 10, '山腳矮牆太少');

// 2. 拱洞：從牆前往上坡射線，洞口要打進牆內，開間交界要打在牆面。
const only = (name) => { const g = new T.BufferGeometry(), [a, b] = parts[name]; g.setAttribute('position', new T.BufferAttribute(pos.array.slice(a * 3, b * 3), 3)); return new T.Mesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide })); };
const ray = new T.Raycaster();
const shoot = (mesh, [u, y, v], [du, dy, dv]) => {
  const [x, z] = at(u, v), [X, Z] = at(u + du, v + dv);
  ray.set(new T.Vector3(x, y, z), new T.Vector3(X - x, dy, Z - z).normalize());
  return ray.intersectObject(mesh)[0];
};
const wall = only('wall');
let top = -Infinity; for (let i = parts.wall[0]; i < parts.wall[1]; i++) top = Math.max(top, pos.getY(i));
top -= 0.25; // 東側折牆略高於長牆頂
let open = 0;
for (let i = 0; i < BAYS; i++) for (const y of [top - 4, top - 11.7]) {
  const u = -HALF + (i + 0.5) * BAY, hit = shoot(wall, [u, y, -5], [0, 0, 1]);
  assert(hit, `第 ${i + 1} 開間沒有牆`);
  if (hit.distance > 5.4) open++;
  const solid = shoot(wall, [-HALF + (i + 0.12) * BAY, y, -5], [0, 0, 1]);
  assert(Math.abs(solid.distance - 5) < 0.4, `第 ${i + 1} 開間洞旁不是牆面`);
}
assert.equal(BAYS, 18); assert.equal(open, 36, `拱洞應為 18×2，實得 ${open}`);
assert(Math.abs(2 * HALF - 93) < 1.5, '長牆長度不符');
// 牆面朝北偏東（海側）。
const [nx, nz] = [at(0, -1)[0] - at(0, 0)[0], at(0, -1)[1] - at(0, 0)[1]], bearing = (Math.atan2(nx, -nz) * 180) / Math.PI;
assert(bearing > 5 && bearing < 20, `牆面方位 ${bearing}`);

// 3. 貼地：在地面高度水平射線要打到牆體，牆腳不懸空。
const grounded = (name, u, v, span = 2) => {
  const hit = shoot(only(name), [u, Math.max(G(u, v - span), G(u, v)) + 0.05, v - span], [0, 0, 1]);
  const low = shoot(only(name), [u, G(u, v) - 0.6, v - span], [0, 0, 1]);
  assert(hit && low && low.distance < span + 1.2, `${name} 在 u=${u} v=${v} 懸空`);
};
for (const u of [-45, -20, 0, 20, 45]) { grounded('wall', u, -2.2); for (const w of terraces.slice(1)) grounded('terraces', u, w.v); }
for (const [a, b, v] of lowWalls) grounded('lowWalls', (a + b) / 2, v);
for (const u of [8, 18, 28]) grounded('frame', u, 16.5);
for (const u of [-260, -200, -150]) grounded('west', u, -184.3);

// 4. 斜牆角度由實際三角形量測。
let area = 0, tilt = 0;
for (let i = parts.slope[0]; i < parts.slope[1]; i += 3) {
  const [a, b, c] = [0, 1, 2].map((k) => new T.Vector3().fromBufferAttribute(pos, i + k)), n = b.sub(a).cross(c.sub(a)), s = n.length() / 2;
  const deg = (Math.acos(Math.min(1, Math.abs(n.y) / (2 * s))) * 180) / Math.PI;
  if (deg > 30 && deg < 70) { area += s; tilt += s * deg; }
}
assert(tilt / area >= 45 && tilt / area <= 50, `斜牆 ${tilt / area} 度`);
assert(area > 1000, `斜牆面積只有 ${area}`);
assert(slope.runs[0][1] - slope.runs[1][0] > 90, '斜牆沒有橫貫全寬');

// 5. 白天不發光；夜裡長牆、斜牆受光，拱洞深處是暗的。
make(false).group.traverse((m) => m.isMesh && assert.equal(m.material.emissive.getHex(), 0, '白天材質不可發光'));
assert(meshes.filter((m) => m.material.emissive.getHex()).length >= 3);
const glow = stone.geometry.attributes.glow, mean = (name) => { let s = 0; for (let i = parts[name][0]; i < parts[name][1]; i++) s += glow.getX(i); return s / (parts[name][1] - parts[name][0]); };
assert(mean('wall') > 0.2 && mean('slope') > 0.3 && mean('terraces') > 0.15 && mean('frame') < 0.12 && mean('west') < 0.02);

// 投光：一跨一盞、牆腳最亮，六公尺高約剩兩成，跨與跨之間有明暗；洞內是較暗的橘光。
const average = (h) => { let t = 0; for (let i = 0; i < 360; i++) t += pool(i / 20, h); return t / 360; }, crest = (h) => { let t = 0; for (let i = 0; i < BAYS; i++) t += pool(i + 0.5, h); return t / BAYS; };
assert(crest(6) / crest(0) > 0.13 && crest(6) / crest(0) < 0.27, `六公尺高剩 ${(crest(6) / crest(0)).toFixed(2)}`);
assert(crest(0.5) > 2.5 * pool(3, 0.5) && crest(12) < crest(6) && average(0.5) > average(6), '光斑沒有起伏');
const wash = stone.geometry.attributes.wash, peak = (name, warm) => { let t = 0; for (let i = parts[name][0]; i < parts[name][1]; i++) if (wash.getZ(i) === warm) t = Math.max(t, glow.getX(i) * (wash.getY(i) < -50 ? 1 : pool(wash.getX(i), Math.max(0, wash.getY(i))))); return t; };
assert(peak('wall', 0) > 0.7 && peak('wall', 1) > 0.1 && peak('wall', 1) < 0.35, `長牆 ${peak('wall', 0)}／洞內 ${peak('wall', 1)}`);
for (const name of ['frame', 'lowWalls', 'west']) assert(peak(name, 0) < 0.06, `${name} 夜裡太亮 ${peak(name, 0)}`);
// 平台草面：離牆腳 2.2 公尺以外不受光。
const green = meshes.find((m) => m.material.name === 'greenery'), fronts = [0, -2.2, ...terraces.map((w) => w.v)];
const dim = (u, v) => u > -46 && u < 48 && v < -3 && v > -50 && fronts.every((w) => v > w + 0.6 || v < w - 2.25);
let lawn = 0, bright = 0;
for (let i = 0; i < green.geometry.attributes.position.count; i++) {
  const [u, v] = uv(green.geometry.attributes.position.getX(i), green.geometry.attributes.position.getZ(i)), g = green.geometry.attributes.glow.getX(i);
  if (dim(u, v)) { lawn++; assert(g < 0.03, `平台草面 u=${u.toFixed(0)} v=${v.toFixed(0)} 受光 ${g}`); } else if (v > -50 && v < 0) bright = Math.max(bright, g);
}
assert(lawn > 500 && bright > 0.5, `草面 ${lawn}／最亮 ${bright}`);

// 平面與斜面都要正面朝上，否則陰影偏移推向反方向，受光面會自己遮自己、出現網紋。
for (const { geometry: g, material } of [stone, green]) {
  const p = g.attributes.position, n = g.index ? g.index.count : p.count, at3 = (i) => new T.Vector3().fromBufferAttribute(p, g.index ? g.index.getX(i) : i);
  let up = 0, down = 0;
  for (let i = 0; i < n; i += 3) {
    const a = at3(i), c = at3(i + 1).sub(a).cross(at3(i + 2).sub(a)), s = c.length();
    if (c.y > 0.3 * s) up += s / 2; else if (c.y < -0.3 * s) down += s / 2;
  }
  assert(down < 0.01 * up, `${material.name} 有 ${down.toFixed(0)} 平方公尺的面朝下（朝上 ${up.toFixed(0)}）`);
}

// 混凝土是主角：白天草木最亮處不超過駁坎頂；夜裡草木的受光色乘上葉色仍然偏綠，亮度不到牆面的一半。
const luma = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, brightest = (a) => { let t = 0; for (let i = 0; i < a.count; i++) t = Math.max(t, a.getX(i)); return t; };
let flat = 0, coping = 0;
for (let i = parts.terraces[0]; i < parts.terraces[1]; i += 3) {
  const [a, b, c] = [0, 1, 2].map((k) => new T.Vector3().fromBufferAttribute(pos, i + k)), n = b.sub(a).cross(c.sub(a)), s = n.length() / 2;
  if (Math.abs(n.y) > 1.9 * s) { flat += s; coping += s * stone.geometry.attributes.color.getX(i); }
}
const leaf = green.material.color, cap = luma(stone.material.color) * (coping / flat);
for (const m of [green, ...clumps]) {
  const k = brightest(m.geometry.attributes.color) * (m.instanceColor ? brightest(m.instanceColor) : 1) * 1.12 * 1.04; // 1.12 為材質斑駁上限、1.04 為枯黃色的亮度倍率
  assert(luma(leaf) * k <= cap, `${m.name || '草面'} 亮部 ${(luma(leaf) * k).toFixed(3)} 高於駁坎頂 ${cap.toFixed(3)}`);
}
const lit = green.material.emissive.clone().multiply(leaf);
assert(lit.g >= lit.r && luma(lit) < 0.5 * luma(stone.material.emissive), '夜裡草木受光太橘或太亮');

// 6. 灌叢與芒草叢：尺寸在範圍內、根部貼著地面或平台、不壓到民宅，每次產生都相同。
const again = []; make(true).group.traverse((m) => m.isInstancedMesh && again.push(m));
const rows = [], mat = new T.Matrix4(), spot = new T.Vector3(), spin = new T.Quaternion(), size = new T.Vector3();
clumps.forEach((m, k) => {
  assert.deepEqual(m.instanceMatrix.array, again[k].instanceMatrix.array, '叢的位置不固定');
  for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, mat); mat.decompose(spot, spin, size); rows.push([...uv(spot.x, spot.z), spot.y, size.x, size.y]); }
});
assert.equal(clumps.length, 2); assert(rows.length > 1500, `只有 ${rows.length} 叢`);
const solid = new T.Group(); solid.add(...meshes.map((m) => new T.Mesh(m.geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }))));
let floating = 0;
for (const [i, [u, v, y, r, h]] of rows.entries()) {
  assert(h >= 0.59 && h <= 2.25 && 2 * r >= 1.35 && 2 * r <= 4.05, `叢的尺寸 ${(2 * r).toFixed(1)}×${h.toFixed(1)}`);
  if (y <= G(u, v) + 0.05 ) continue; // 根部已在地面以下；其餘往下找平台
  const [x, z] = at(u, v); ray.set(new T.Vector3(x, y + 2.5, z), new T.Vector3(0, -1, 0));
  const hit = ray.intersectObjects(solid.children).some((q) => Math.abs(q.point.y - y) < 1.9);
  if (!hit) floating++;
}
assert.equal(floating, 0, `${floating} 叢懸空`);

// 面數與材質數。叢的增量上限 12 萬。
const count = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
const triangles = meshes.reduce((t, m) => t + count(m), 0), planted = clumps.reduce((t, m) => t + count(m) * m.count, 0);
assert(triangles < 60000, `面數 ${triangles}`); assert(planted < 120000, `叢面數 ${planted}`); assert(meshes.length + clumps.length <= 6, `繪製批次 ${meshes.length + clumps.length}`);
for (const m of meshes) assert(m.geometry.attributes.position.array.every(Number.isFinite));

// 7. 只取代遺址本身的建物，周圍住宅與地形不動。
const [plan] = (await planPlaces({ project: tmerc(...locations.smelter).fwd, half: 500 })).filter((p) => p.id === 'smelter');
const north = (r) => r.map(([x, z]) => [x, -z]);
const gone = [
  [[-228.6,-204.9],[-105.1,-180.2],[-113.5,-138.2],[-207.9,-157.2],[-203.7,-177.6],[-212.9,-179.4],[-215.0,-168.6],[-229.8,-171.6],[-227.5,-182.6],[-232.9,-183.7]],
  [[-218.2,-108.8],[-216.8,-108.4],[-215.9,-107.3],[-215.6,-105.9],[-216.0,-104.6],[-216.9,-103.6],[-218.3,-103.4],[-219.6,-103.8],[-220.6,-104.7],[-221.0,-106.1],[-220.6,-107.4],[-219.5,-108.4]],
  [[-120.8,-44.6],[-99.0,-40.6],[-97.6,-32.4],[-117.3,-35.3]],
  [[-49.6,15.7],[40.5,32.6],[39.2,39.5],[-51.0,22.5]],
  [[-2.4,43.1],[25.4,46.5],[21.4,79.0],[-13.4,74.9],[-11.1,55.6],[-4.0,56.6]]];
const kept = [
  [[-307.3,-9.6],[-298.5,-5.9],[-303.5,5.6],[-312.3,1.8]],
  [[-307.1,-31.5],[-297.7,-28.3],[-300.1,-21.2],[-309.6,-24.4]],
  [[-239.4,16.7],[-237.6,22.3],[-243.7,24.3],[-245.6,18.8]],
  [[-55.3,-156.6],[-55.3,-144.1],[-65.9,-144.1],[-65.9,-156.6]],
  [[95.8,30.1],[97.1,38.9],[96.7,38.9],[96.7,39.1],[96.6,39.1],[96.6,39.3],[97.4,40.4],[97.4,40.6],[85.0,42.4],[84.1,36.5],[88.6,35.8],[87.8,31.3]],
  [[97.8,41.1],[102.4,48.5],[102.7,50.0],[90.4,51.9],[88.9,42.4]],
  [[109.3,36.2],[112.4,46.2],[104.4,51.2],[96.9,39.2]],
  [[112.4,67.3],[120.1,74.6],[111.6,83.7],[103.9,76.5]],
  [[111.6,87.2],[122.4,92.2],[120.0,97.6],[109.2,92.6]],
  [[46.9,154.9],[52.8,155.4],[52.6,158.4],[46.7,157.8]],
  [[56.4,140.9],[65.7,147.9],[64.4,162.7],[53.3,160.5]],
  [[118.0,125.6],[118.6,133.5],[112.4,136.9],[109.3,125.6]],
  [[105.5,114.5],[114.3,120.0],[111.1,125.3],[109.2,125.3],[109.2,125.4],[109.0,125.4],[109.0,125.7],[109.6,127.7],[107.7,130.7],[98.9,125.2]],
  [[163.7,-45.9],[163.7,-35.4],[151.2,-35.4],[151.2,-45.9]],
  [[156.5,-34.5],[158.5,-34.4],[160.3,-33.4],[161.6,-32.1],[162.3,-30.2],[162.2,-28.2],[161.2,-26.4],[159.9,-25.1],[158.0,-24.6],[156.0,-24.6],[154.2,-25.5],[152.8,-27.0],[152.3,-28.7],[152.3,-30.7],[153.3,-32.5],[154.7,-33.8]],
  [[128.0,79.3],[146.6,95.8],[141.9,100.7],[119.4,100.7],[115.5,82.4],[125.5,80.0]]];
gone.forEach((r, i) => assert(plan.omit(north(r)), `遺址外框 ${i} 應被取代`));
kept.forEach((r, i) => assert(!plan.omit(north(r)), `誤刪周圍房屋 ${i}`));
const inside = ([x, y], r) => r.reduce((c, [a, b], i) => { const [p, q] = r[(i + 1) % r.length]; return b > y !== q > y && x < ((p - a) * (y - b)) / (q - b) + a ? !c : c; }, false);
for (const [u, v] of rows) { const q = at(u, v); assert(!kept.some((r) => inside(q, r)), `叢長進民宅 u=${u.toFixed(0)} v=${v.toFixed(0)}`); }
for (const [x, y] of [[0, 0], [20, -40], [-150, 100]]) assert.equal(plan.weight(x, y), 0, '不可整平山坡');
// 廠房地坪：每一階水平、蓋得住地形、越往上坡越高，四面牆仍高出地坪。
for (const [name, h] of Object.entries(HALLS)) {
  const levels = hallLevels(h, terrain, (e) => e), wide = (h.v[1] - h.v[0]) / 5;
  levels.forEach((y, j) => { for (let u = h.u[0]; u <= h.u[1]; u += 1) for (let k = 0; k <= 4; k++) assert(y >= terrain(u, h.v[0] + wide * (j + k / 4)) - 0.05, `${name} 地坪第 ${j} 階被地形穿過`); });
  assert(levels.every((y, j) => !j || y >= levels[j - 1] - 1e-9), `${name} 地坪沒有順坡`); assert(h.top - Math.max(...levels) > 2.5, `${name} 牆只高出地坪 ${(h.top - Math.max(...levels)).toFixed(1)} 公尺`);
  console.log(name, '地坪', levels.map((y) => y.toFixed(1)).join(' → '), '牆頂', h.top);
}
console.log(JSON.stringify({ status: 'pass', arches: open, slope: +(tilt / area).toFixed(1), bearing: +bearing.toFixed(1), triangles, planted, clumps: rows.length, batches: meshes.length + clumps.length, kept: kept.length }));
