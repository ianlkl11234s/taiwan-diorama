// 雪與節慶燈飾：著色器有裝進共用片段、天氣狀態會切換與融化、燈飾不掛進房子裡。
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installSnow, snowRule, snowState, laneMap } from '../../web/snow.js';
import { createWeather } from '../../web/weather.js';
import { garland, planStrings, planRows, findPlaza, createFestive } from '../../web/festive.js';
import { BuildingPicker } from '../../web/geometry.js';
import { parseShotRequest } from '../../web/compose.js';

// 裝兩次只會生效一次，三種打光材質共用同一個狀態物件。
installSnow(); const once = THREE.ShaderChunk.lights_physical_fragment; installSnow();
assert.equal(THREE.ShaderChunk.lights_physical_fragment, once);
for (const id of ['standard', 'physical', 'lambert']) assert.equal(THREE.UniformsUtils.clone(THREE.ShaderLib[id].uniforms).uSnow.value, snowState, id + ' 複製後仍指向同一個狀態');
const m = snowRule(new THREE.MeshStandardMaterial(), 'NO_SNOW');
assert('STANDARD' in m.defines && m.defines.NO_SNOW === 1, '標記不可蓋掉原本的 defines');

const weather = createWeather(400, 60), sun = new THREE.Vector3(0.3, 0.6, 0.2);
let now = 0; const run = (seconds) => { for (let i = 0; i < seconds * 30; i++) weather.update(now += 1000 / 30, 1, 0, sun); };
run(0.1); assert.equal(snowState.k, 0);
weather.setMode('snow'); run(2); assert(snowState.k > 0.2 && snowState.k < 0.6, '積雪要慢慢堆高');
run(6); assert.equal(snowState.k, 1); assert.equal(snowState.falling, 1); assert.equal(weather.uniforms.uRain.value, 0, '下雪不觸發雨景');
weather.setMode('snowsun'); run(8); assert.equal(snowState.k, 1); assert(snowState.falling > 0 && snowState.falling < 0.2);
weather.setMode('rain'); run(8); assert.equal(snowState.k, 0, '離開雪景要融光'); assert.equal(snowState.falling, 0);
weather.setMode('snow', true); weather.applyReplay({ cloud: 0.2, rain: 0 }); run(0.1); assert.equal(snowState.k, 0, '資料回放不帶雪');
weather.setMode('bogus', true); assert.equal(weather.mode(), 'clear');

const line = garland([0, 0, 6], [10, 0, 6], 1, 1);
assert.equal(line.length, 11); assert.equal(line[0][2], 6); assert(Math.abs(line[5][2] - 5) < 1e-9, '中間下垂');

// 一條兩側有房子的街、一條兩側空曠的街。
const box = (x, y, w, d, h) => ({ h, rings: [[[x, y], [x + w, y], [x + w, y + d], [x, y + d]]] });
const blds = []; for (let x = -150; x < 150; x += 15) blds.push(box(x, 6, 14, 10, 12), box(x, -16, 14, 10, 12));
const picker = new BuildingPicker(blds, 40), roads = [{ c: 'residential', w: 8, pts: [[-150, 0], [150, 0]] }, { c: 'residential', w: 8, pts: [[-150, 120], [150, 120]] }];
const inside = (x, y) => Math.max(Math.abs(x), Math.abs(y)) < 195, ground = () => 2, onRoad = (x, y) => Math.abs(y) < 5 || Math.abs(y - 120) < 5;
const spans = planStrings({ roads, picker, ground, inside });
assert(spans.length > 10 && spans.every((s) => Math.abs(s.y) < 5), '只掛在兩側有房子的街');
for (const s of spans) for (const [x, y, z] of garland(s.a, s.b, s.sag, 0.85)) { assert(picker.pick(x, y, 0) < 0, '燈泡不在房子裡'); assert(z > 2 + 4.5, '車子過得去'); }
assert.deepEqual(planStrings({ roads, picker, ground, inside }), spans, '同一地點每次相同');
const plaza = findPlaza({ half: 200, picker, ground, inside, onRoad });
assert(plaza && !onRoad(plaza.x, plaza.y) && picker.pick(plaza.x, plaza.y, 0) < 0);
assert.equal(findPlaza({ half: 200, picker, ground: (x) => x, inside, onRoad }), null, '斜坡不放聖誕樹');

// 車道位置圖：有號距離、路寬、路口；步道、隧道與高架不畫輪胎痕。
const R = (c, w, pts, more = {}) => ({ c, w, pts, ...more }), lanes = laneMap([R('primary', 12, [[-90, 0], [90, 0]]), R('residential', 6, [[0, -90], [0, 90]]), R('footway', 4, [[-90, 60], [90, 60]]), R('primary', 12, [[-90, -60], [90, -60]], { t: 1 })], 100, 400).image.data;
const texel = (x, y) => { const o = 4 * (Math.floor((100 - y) / 0.5) * 400 + Math.floor((x + 100) / 0.5)); return [(lanes[o] - 128) / 8, lanes[o + 1] / 8, lanes[o + 2], lanes[o + 3]]; };
assert(Math.abs(texel(50, 3)[0] - 2.75) < 0.07 && Math.abs(texel(50, -3)[0] + 3.25) < 0.07, '路兩側正負相反，距離正確');
assert.equal(texel(50, 3)[1], 12); assert.equal(texel(50, 3)[2], 0); assert.equal(texel(1, 1)[2], 255, '交叉處標成路口');
assert.equal(texel(50, 60)[3], 0, '步道'); assert.equal(texel(50, -60)[3], 0, '隧道');

// 大馬路的燈線沿兩側掛，不落在車道或房子裡。
const wide = [R('primary', 20, [[-150, -100], [150, -100]])], onWide = (x, y) => Math.abs(y + 100) < 10;
const rows = planRows({ roads: wide, picker, ground, inside, onRoad: onWide });
assert(rows.length > 30 && rows.some((r) => r.y > -100) && rows.some((r) => r.y < -100), '兩側都有');
for (const r of rows) for (const [x, y] of garland(r.a, r.b, r.sag, 0.95)) assert(!onWide(x, y) && picker.pick(x, y, 0) < 0);
assert.equal(planRows({ roads, picker, ground, inside, onRoad }).length, 0, '窄街不重複掛');

const trees = [{ x: 0, y: 125.5 + 4, g: 2, h: 7, trunk: 2, radius: 2 }], night = { value: 1 };
const f = createFestive({ roads, trees, blds, picker, ground, inside, reserved: () => false, dry: () => true, half: 200, onRoad, anchor: [0, 0], night });
assert(f.counts.bulbs > 300 && f.counts.plaza && f.counts.strings === spans.length);
f.group.traverse((o) => { const p = o.geometry?.attributes.position?.array; if (p) assert(p.every(Number.isFinite), o.name + ' 座標有效'); });
f.update(1, 0.3, 1); f.dispose();
const bare = createFestive({ roads: [], trees: [], blds: [], picker: new BuildingPicker([], 40), ground: (x) => x, inside, reserved: () => false, dry: () => true, half: 200, onRoad, anchor: [0, 0], night });
assert.equal(bare.counts.bulbs, 0, '沒有街道與空地時不出錯'); bare.update(1, 0.3, 1);

for (const [text, want] of [['下雪的夜景', 'snow'], ['雪晴的早晨', 'snowsun'], ['晴天正午', 'clear'], ['下雨', 'rain']]) assert.equal(parseShotRequest(text, {}).weather, want, text);
console.log('雪與節慶燈飾：通過', JSON.stringify(f.counts));
