#!/usr/bin/env node
// 自動構圖驗證：四個內附包 × 三種畫幅，加上極端輸入與自然語言解析。
// 用法：nice -n 15 node scripts/verify/verify_compose.mjs [--out 輸出目錄]
// 相機位置由輸出的 dist／target 依 main.js 的 setView 公式重算，投影也在此另寫一份，不採用模組自報的數字。
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { HeightGrid, buildingGeometry, sampleE } from '../../web/geometry.js';
import { sceneProfile } from '../../web/scene-profile.js';
import { SAFE, S, composeShots, defaultSunAt, measureView, parseShotRequest, prepareScene, rasterFor, sunField } from '../../web/compose.js';

const ROOT = new URL('../../', import.meta.url), outAt = process.argv.indexOf('--out'), OUT = outAt > 0 ? process.argv[outAt + 1] : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const PACKS = ['xiangshan-xinyi', 'jiufen', 'sun-moon-lake', 'tamsui-estuary'], ASPECTS = [['16x9', 16 / 9], ['1x1', 1], ['9x16', 9 / 16]];
const rad = d => d * Math.PI / 180, angle = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);

// 與 main.js 開頭相同：扣掉 base_m，水位一起下移。
function loadPack(name) {
  const dir = new URL(`data/packs/${name}/`, ROOT), J = f => JSON.parse(readFileSync(new URL(f, dir)));
  const meta = J('meta.json'), buf = readFileSync(new URL(meta.height.file, dir)), base = meta.base_m || 0;
  const grid = new HeightGrid(meta, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  if (base) for (let k = 0; k < grid.data.length; k++) grid.data[k] -= base;
  const water = J('water.json');
  for (const w of water) if (w.level !== undefined) { w.level -= base; w.bottom -= base; }
  return { meta, blds: J('buildings.json'), water, roads: J('roads.json'), landuse: J('landuse.json'), heightAt: (x, y) => grid.bicubic(x, y),
    clipRing: null, sea: meta.sea ? (meta.sea.level_m || 0) - base : null, exag: 1 };
}

const lens = fov => Math.tan(rad(16)) / Math.tan(rad(fov / 2));
function setView(shot, aspect, exag) { // main.js setView：target[1] 由呼叫端乘 exag
  const az = rad(shot.az), el = rad(shot.el), d = shot.dist * lens(shot.fov) * Math.max(1, .85 / aspect), t = [shot.target[0], shot.target[1] * exag, shot.target[2]];
  return { d, t, C: [t[0] + d * Math.cos(el) * Math.sin(az), t[1] + d * Math.sin(el), t[2] - d * Math.cos(el) * Math.cos(az)] };
}
function projector(shot, aspect, exag) { // 一般 lookAt 投影
  const { C, t } = setView(shot, aspect, exag), sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => a.map(v => v / Math.hypot(...a));
  const f = unit(sub(t, C)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), k = Math.tan(rad(shot.fov / 2));
  return p => { const q = sub(p, C), w = dot(q, f); return [.5 + dot(q, r) / (2 * w * k * aspect), .5 - dot(q, u) / (2 * w * k), w]; };
}
function noNaN(v, path = '') {
  if (typeof v === 'number') assert.ok(Number.isFinite(v), `非有限數值：${path}`);
  else if (v && typeof v === 'object') for (const k in v) noNaN(v[k], `${path}.${k}`);
}
const bare = o => JSON.stringify({ ...o, ms: 0 });

function check(label, input, aspect, { subjects = true } = {}) {
  const o = composeShots({ ...input, aspect }), exag = input.exag ?? 1, size = input.meta?.size_m > 0 ? input.meta.size_m : 2400, half = size / 2, KS = size / 2400;
  noNaN(o, label);
  assert.ok(o.fallback, `${label}：必須有保守全景`);
  assert.ok(o.shots.length >= 1 && o.shots.length <= 3, `${label}：鏡位數 ${o.shots.length}`);
  assert.equal(o.shots[0].intent, 'whole', `${label}：第一張是完整模型`);
  const h = (x, y) => { const v = input.heightAt ? input.heightAt(x, y) : 0; return Number.isFinite(v) ? v : 0; };
  const ring = input.clipRing || [[-half, -half], [0, -half], [half, -half], [half, 0], [half, half], [0, half], [-half, half], [-half, 0]];
  for (const s of [...o.shots, o.fallback]) {
    const { C, d, t } = setView(s, aspect, exag), id = `${label}/${s.id}`;
    assert.ok(Math.abs(d - s.distance) < 1e-9, `${id}：distance 與 setView 換算不一致`);
    assert.ok(s.el > 0 && s.el <= 86 && s.fov >= 24 && s.fov <= 45, `${id}：仰角或焦段超限`);
    assert.ok(d >= .28 * KS - 1e-9 && d <= 12 * Math.max(1, .85 / aspect) * lens(s.fov) + 1e-9, `${id}：距離超限 ${d}`);
    assert.ok(Math.hypot(t[0], t[2]) <= half * S * 1.35, `${id}：目標離中心太遠`);
    assert.ok(s.time >= 0 && s.time <= .76, `${id}：建議時刻要在白天`);
    if (s.intent !== 'whole' && s !== o.fallback) assert.ok(!(s.breakdown?.measured?.slab > .3), `${id}：近景被切面擋住 ${s.breakdown?.measured?.slab}`);
    const inside = Math.abs(C[0]) < half * S && Math.abs(C[2]) < half * S;
    assert.ok(C[1] > (inside ? h(C[0] / S, -C[2] / S) * S * exag : -.2) + .01, `${id}：相機在地面以下`);
    assert.ok(s.reason.length > 10 && !/undefined|NaN|null/.test(s.reason), `${id}：說明文字異常 ${s.reason}`);
    if (s.intent !== 'whole') continue;
    const project = projector(s, aspect, exag);
    for (const [x, y] of ring) for (const Y of [h(x, y) * S * exag, -.22]) {
      const p = project([x * S, Y, -y * S]);
      assert.ok(p[2] > 0 && p[0] >= SAFE.l - .004 && p[0] <= SAFE.r + .004 && p[1] >= SAFE.t - .004 && p[1] <= SAFE.b + .004, `${id}：切塊外框超出安全框 ${p.map(v => v.toFixed(3))}`);
    }
  }
  for (let i = 0; i < o.shots.length; i++) for (let j = i + 1; j < o.shots.length; j++) {
    const a = o.shots[i], b = o.shots[j];
    assert.ok(angle(a.az, b.az) >= 35 || Math.abs(a.el - b.el) >= 14 || Math.max(a.distance / b.distance, b.distance / a.distance) >= 1.7, `${label}：${a.id} 與 ${b.id} 太像`);
  }
  assert.equal(o.subjects[0].kind === 'none', !subjects, `${label}：主體判斷 ${o.subjects.map(s => s.kind)}`);
  return o;
}

// main.js bestView('wide') 的等價計算（無側欄），用同一支量測工具比較。
function bestView(p, scene, aspect) {
  const N = 128, M = N + 1, half = scene.half, E = new Float32Array(M * M), WL = new Float32Array(M * M).fill(NaN);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
    const g = Math.min(scene.n - 1, Math.floor(i * scene.n / N)) * scene.n + Math.min(scene.n - 1, Math.floor(j * scene.n / N));
    E[i * M + j] = p.heightAt(-half + j * 2 * half / N, half - i * 2 * half / N);
    if (p.sea !== null && scene.cls[g] === 3) WL[i * M + j] = p.sea;
  }
  const { view } = sceneProfile({ ...p, trees: [], surf: { E, WL, N, M, half, seaLevel: p.sea } });
  let top = 0;
  for (let k = 0; k < scene.top.length; k++) if (scene.cls[k] && scene.top[k] > top) top = scene.top[k];
  const y = view.target[1] * scene.ex, relief = Math.max(0, top - y - half * S * .22), narrow = Math.max(1, .85 / aspect);
  return { az: view.az, el: view.el, fov: 32, D: (view.dist + relief * 1.7) * Math.max(1, Math.max(1, 1.04 / aspect) / narrow) * narrow, T: [view.target[0] * .22, y, view.target[2] * .22] };
}

const rows = [], results = {};
for (const name of PACKS) {
  const p = loadPack(name);
  for (const [tag, aspect] of ASPECTS) {
    const o = check(`${name} ${tag}`, p, aspect);
    results[`${name}_${tag}`] = o;
    if (tag === '16x9') assert.equal(bare(composeShots({ ...p, aspect })), bare(o), `${name}：同輸入結果必須一致`);
    if (OUT) writeFileSync(`${OUT}/${name}_${tag}.json`, JSON.stringify(o, null, 1));
    // 用四倍以上解析重新量測，免得比較只反映評分用的低解析取樣。
    const scene = prepareScene({ ...p, aspect }), R = rasterFor(scene, aspect, 90000), first = o.shots[0];
    const measure = (v, T) => { const m = measureView(scene, R, v, aspect, [sunField(scene, defaultSunAt, T)]), l = m.light[0]; return { angle: l.angle, lit: l.wallLit, share: l.wallShare, cast: l.cast, cover: m.cover }; };
    const view = s => ({ az: s.az, el: s.el, fov: s.fov, D: s.distance, T: [s.target[0], s.target[1] * scene.ex, s.target[2]] });
    const locked = composeShots({ ...p, aspect, time: .4, lockTime: true }).shots[0];
    const legacy = bestView(p, scene, aspect); // 舊鏡位只換時刻是控制組：分得出改善來自角度還是時間
    rows.push({ name, tag, old: measure(legacy, .4), oldT: measure(legacy, first.time), same: measure(view(locked), .4), now: measure(view(first), first.time), T: first.time });
  }
}
// 模組不得認得內附包的地名；更改所有名稱後，鏡位幾何必須完全相同。
{
  const source = readFileSync(new URL('web/compose.js', ROOT), 'utf8'), titles = JSON.parse(readFileSync(new URL('data/packs/index.json', ROOT))).packs.flatMap(p => p.title.split('・'));
  for (const t of [...titles, ...PACKS]) assert.ok(!source.includes(t), `compose.js 不應出現地名「${t}」`);
  const p = loadPack(PACKS[0]), names = new Map(), alias = v => typeof v === 'string' ? names.get(v) || (names.set(v, `甲${names.size}`), names.get(v)) : v;
  const q = { ...p, meta: { ...p.meta, name: 'x', title: '無名' }, blds: p.blds.map(b => ({ ...b, t: alias(b.t), pn: alias(b.pn) })), roads: p.roads.map(r => ({ ...r, name: alias(r.name) })) };
  const pose = o => o.shots.map(s => [s.az, s.el, s.dist, s.target, s.time]);
  assert.deepEqual(pose(composeShots({ ...q, aspect: 16 / 9 })), pose(results[`${PACKS[0]}_16x9`]), '更改名稱不應改變鏡位');
  const fast = composeShots({ ...p, aspect: 16 / 9, budgetMs: 1 });
  assert.ok(fast.fallback && fast.shots.length && fast.cut, '預算極小仍要有可用鏡位'); noNaN(fast);
  for (const exag of [2, 3]) check(`${PACKS[1]} exag${exag}`, { ...loadPack(PACKS[1]), exag }, 16 / 9);
  // 網站實際傳入的是 512 網格的 sampleE 與 buildingGeometry 算出的 tops；兩種輸入都要合格，而且不能漏掉坡地上的房子。
  for (const name of PACKS) {
    const w = loadPack(name), half = w.meta.size_m / 2, N = 512, M = N + 1, E = new Float32Array(M * M);
    for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) E[i * M + j] = w.heightAt(-half + j * 2 * half / N, half - i * 2 * half / N);
    const feats = JSON.parse(readFileSync(new URL(`data/packs/${name}/features.json`, ROOT)));
    const tops = buildingGeometry(w.blds, { E, WL: new Float32Array(M * M).fill(NaN), N, M, half }, feats).userData.tops, input = { ...w, tops, heightAt: (x, y) => sampleE(E, half, N, x, y) };
    check(`${name} 網站輸入`, input, 16 / 9);
    assert.equal(prepareScene(input).nb, prepareScene(w).nb, `${name}：傳入 tops 不應少算建物`);
  }
  // 深底白模等風格會把太陽壓低；傳入實際光源方向後仍須給出合格鏡位。
  check(`${PACKS[1]} 低太陽`, { ...loadPack(PACKS[1]), sunAt: T => ({ az: defaultSunAt(T).az, el: defaultSunAt(T).el * .44 }) }, 16 / 9);
  const night = composeShots({ ...p, aspect: 16 / 9, time: .95, lockTime: true });
  assert.ok(night.shots.every(s => s.time === .95 && s.reason.includes('夜間')), '鎖定夜間時不改時刻'); noNaN(night);
  const want = composeShots({ ...p, aspect: 16 / 9, prefer: { az: 135, el: 50 } });
  assert.ok(want.candidates.some(c => c.az === 135 && c.el === 50), 'prefer 指定的方位要進候選');
}

// ---------- 合成案例 ----------
const square = (x, y, w, h = w) => [[[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]]];
const flat = { meta: { size_m: 2400 }, blds: [], water: [], roads: [], landuse: [], heightAt: () => 5, clipRing: null, sea: null };
const houses = (n, r) => Array.from({ length: n }, (_, i) => ({ h: 6 + i % 5, rings: square(Math.cos(i * 2.4) * r * Math.sqrt(i / n), Math.sin(i * 2.4) * r * Math.sqrt(i / n), 14) }));
const circle = Array.from({ length: 72 }, (_, i) => [1000 * Math.cos(i * Math.PI / 36), 1000 * Math.sin(i * Math.PI / 36)]);
const blob = Array.from({ length: 90 }, (_, i) => { const a = i * Math.PI / 45, r = 800 + 260 * Math.sin(3 * a) + 90 * Math.cos(5 * a); return [r * Math.cos(a), r * Math.sin(a)]; });
const strip = [[-1150, -700], [-1000, -800], [1150, 640], [1000, 780]];
const cases = {
  平地無地標: [flat, { subjects: false }], 空資料: [{}, { subjects: false }],
  缺欄位: [{ meta: { size_m: 1600 }, blds: null, water: undefined, roads: [{}], landuse: [{ k: 'wood' }], heightAt: () => NaN }, { subjects: false }],
  細長多邊形: [{ ...flat, clipRing: strip, blds: houses(200, 420) }], 圓: [{ ...flat, clipRing: circle, blds: houses(300, 800), heightAt: (x, y) => 30 + x / 40 }],
  自由曲線: [{ ...flat, clipRing: blob, blds: houses(240, 700), heightAt: (x, y) => 90 * Math.exp(-((x - 300) ** 2 + (y + 200) ** 2) / 90000) }],
  海面為主: [{ ...flat, meta: { size_m: 3000 }, sea: 0, heightAt: (x, y) => 60 * Math.exp(-(x * x + y * y) / 60000) - 6, blds: houses(30, 160) }],
  單棟高樓: [{ ...flat, blds: [...houses(120, 900), { h: 180, rings: square(300, -200, 40) }] }],
  最小選區: [{ ...flat, meta: { size_m: 800 }, blds: houses(60, 330) }], 退化輪廓: [{ ...flat, clipRing: [[0, 0], [10, 0], [20, 0]] }, { subjects: false }],
};
for (const [name, [input, options]] of Object.entries(cases)) for (const [tag, aspect] of ASPECTS) check(`${name} ${tag}`, input, aspect, options);
{ // 細長選區在橫幅要橫著擺：相機與長軸夾角接近垂直。
  const o = composeShots({ ...cases.細長多邊形[0], aspect: 16 / 9 }), axis = o.shape.az, d = angle(o.shots[0].az, axis);
  assert.ok(Math.min(d, 180 - d) > 40, `細長選區應橫放，夾角 ${d}`);
  assert.equal(composeShots({ ...cases.單棟高樓[0] }).subjects[0].kind, 'tower');
  assert.ok(composeShots({ ...cases.海面為主[0] }).subjects.some(s => s.kind === 'shore'));
  // 光線方向自我檢查：東側來光時，單棟的影子必須落在西側。
  const scene = prepareScene({ ...flat, blds: [{ h: 60, rings: square(0, 0, 40) }] }), f = sunField(scene, () => ({ az: 90, el: 30 }), 0), at = (x, y) => f.sh[scene.cellAt(x * S, -y * S)] > 5 * S + .001;
  assert.ok(at(-60, 0) && at(-100, 0) && !at(60, 0) && !at(-160, 0) && !at(0, 60), '影子方向或長度錯誤');
}

// ---------- 自然語言 ----------
{
  const ctx = (n, sea) => ({ ...results[`${n}_16x9`], sea }), noSea = ctx('jiufen', null), river = ctx('tamsui-estuary', 0), city = ctx('xiangshan-xinyi', null);
  const a = parseShotRequest('九份黃昏，從山坡望海，前景微糊', noSea);
  assert.deepEqual([a.targetHint, a.time, a.focus, a.elevation], ['sea', .74, 'lens', 24]);
  assert.ok(a.notes.some(n => n.includes('沒有海')) && a.shot, '找不到海要說明，且仍有可用構圖');
  const b = parseShotRequest('黃昏從山坡望海', river), face = river.subjects.find(s => s.kind === 'shore').face;
  assert.ok(angle(b.azimuth, face + 180) < 1 && angle(b.shot.az, b.azimuth) < 45 && !b.notes.some(n => n.includes('沒有海')), '望海時相機在陸側');
  assert.ok(angle(parseShotRequest('從海上看', river).azimuth, face) < 1);
  assert.equal(parseShotRequest('從東南方看高樓', city).azimuth, 135);
  assert.equal(parseShotRequest('朝北看', city).azimuth, 180);
  assert.equal(parseShotRequest('台北從高處看', city).azimuth, null, '地名裡的方位字不算方向');
  assert.equal(parseShotRequest('不要模糊', city).focus, 'off');
  assert.equal(parseShotRequest('移軸夜景，俯瞰，細雨', city).weather, 'drizzle');
  assert.deepEqual((({ focus, time, elevation }) => [focus, time, elevation])(parseShotRequest('移軸夜景，俯瞰', city)), ['tilt', .95, 52]);
  assert.equal(parseShotRequest('沿著街道，長焦', city).intent, 'guide');
  for (const t of ['', null, undefined, 42, '${process.exit(1)}', '<img onerror=alert(1)>', '從從從看看看', '海'.repeat(5000), '\n\t', '仰望垂直往下廣角長焦清晨夜景']) for (const c of [undefined, null, {}, noSea, river]) {
    const r = parseShotRequest(t, c ?? undefined);
    noNaN(r, String(t).slice(0, 12));
    assert.ok(r.fov >= 24 && r.fov <= 45 && (r.elevation === null || r.elevation >= 10 && r.elevation <= 75) && (r.time === null || r.time >= 0 && r.time <= 1) && (r.azimuth === null || r.azimuth >= 0 && r.azimuth < 360) && ['off', 'lens', 'tilt'].includes(r.focus) && Array.isArray(r.notes));
  }
}

// ---------- 報表 ----------
const f = v => v === null ? '  —' : `${String(Math.round(v * 100)).padStart(3)}%`, cell = m => `${String(Math.round(m.angle)).padStart(3)}° ${f(m.lit)} ${f(m.cast)} ${f(m.cover)}`;
console.log('每組四欄：相機與太陽夾角｜可見牆面受光｜可見地面與屋頂有影子｜模型佔畫面');
console.log('包／畫幅                 現有 bestView（正午）     現有 bestView（同建議時刻） 新第一張（鎖正午）      新第一張（建議時刻）');
for (const r of rows) console.log(`${`${r.name} ${r.tag}`.padEnd(23)} ${cell(r.old)}   ${cell(r.oldT)}   ${cell(r.same)}   ${cell(r.now)}  T=${r.T}`);
const mean = (k, q) => rows.reduce((s, r) => s + (r[k][q] ?? 0), 0) / rows.length, wins = k => rows.filter(r => r.now.cast > r[k].cast).length;
const side = k => rows.filter(r => r[k].angle >= 60 && r[k].angle <= 130).length;
console.log(`平均可見影子：現有 ${f(mean('old', 'cast'))}，現有只換時刻 ${f(mean('oldT', 'cast'))}，新鏡位鎖正午 ${f(mean('same', 'cast'))}，新鏡位加建議時刻 ${f(mean('now', 'cast'))}`);
console.log(`影子比現有多 ${wins('old')}/${rows.length} 組；比「現有只換時刻」多 ${wins('oldT')}/${rows.length} 組。夾角在 60–130° 內：${['old', 'oldT', 'same', 'now'].map(side).join('、')} 組`);
console.log(`平均佔畫面 ${f(mean('old', 'cover'))} → ${f(mean('now', 'cover'))}`);
const timed = loadPack(PACKS[0]), ms = Array.from({ length: 6 }, () => composeShots({ ...timed, aspect: 16 / 9 }).ms);
console.log(`信義包 composeShots：${ms.map(v => v.toFixed(0)).join('、')} ms（暖機後；1 分鐘負載 ${loadavg()[0].toFixed(0)}）`);
console.log('verify_compose: ok');
