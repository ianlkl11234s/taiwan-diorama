#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extendBeachSea } from '../../web/gen/landscapes.js';

// build.js 會靜態載入瀏覽器用 PMTiles，Node 無法直接 import；擷取同一段函式執行，
// 讓測試仍覆蓋實作本身而不改變 production API。
const source = fs.readFileSync(new URL('../../web/gen/build.js', import.meta.url), 'utf8');
const seaStart = source.indexOf('function buildSea(');
const seaEnd = source.indexOf('function fillNearest(', seaStart);
assert.ok(seaStart >= 0 && seaEnd > seaStart, '找不到 buildSea／edt 實作');
const round = (v, digits = 0) => Math.round(v * (10 ** digits)) / (10 ** digits);
const buildSea = Function('round', 'extendBeachSea', `${source.slice(seaStart, seaEnd)}; return buildSea;`)(round, extendBeachSea);

const n = 14, pad = 1, res = 20;
const dem = new Float32Array(n * n).fill(10);
const at = (r, c) => r * n + c;

// 有觀測低高程、且接到方框邊的區塊才是海；其中負高程必須不被斜坡覆寫。
for (let r = 0; r < n; r++) for (let c = 0; c < 6; c++) dem[at(r, c)] = -4;
dem[at(5, 3)] = -27;
dem[at(0, 0)] = -99; // pad 內外不得影響 meta.max_depth_m
dem[at(6, 1)] = Number.NaN;
dem[at(4, 4)] = 0;
// 內陸低窪地與純缺值帶都不應被誤判為海。
dem[at(7, 10)] = 0;
dem[at(3, 12)] = Number.NaN;
dem[at(2, 13)] = Number.NaN;

const sea = buildSea({ sea_level_m: 0.3 }, dem, n, pad, res);
assert.ok(sea);
assert.equal(dem[at(5, 3)], -27, '有效負高程必須保留');
assert.ok(dem[at(6, 1)] < 0, '相鄰海域缺值應以補坡成為海床');
assert.equal(dem[at(4, 4)], -1.5, '有值 0 m 近岸只能補成淺灘');
assert.equal(dem[at(7, 10)], 0, '孤立內陸低窪地不可當海');
assert.ok(Number.isNaN(dem[at(3, 12)]), '無觀測海域支撐的缺值不可當海');
assert.equal(sea.negative_elevation_cells, 58, '觀測格數只計 inner');
assert.equal(sea.missing_slope_cells > 0, true);
assert.equal(sea.max_depth_m, 27, '最大深度只計 inner');
assert.match(sea.method, /外框缺值/);

const edgeNan = new Float32Array(n * n).fill(10);
for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (r === 0 || c === 0 || r === n - 1 || c === n - 1) edgeNan[at(r, c)] = Number.NaN;
for (let r = 1; r < n - 1; r++) for (let c = 1; c < 6; c++) edgeNan[at(r, c)] = -3;
const edgeSea = buildSea({ sea_level_m: 0.3 }, edgeNan, n, pad, res);
assert.ok(edgeSea, '外圈全缺值時，內側相鄰有效負高程仍可合理判海');
assert.equal(edgeNan[at(5, 3)], -3);
console.log('verify_sea: ok', JSON.stringify({
  observed: sea.negative_elevation_cells,
  nearshore: sea.nearshore_slope_cells,
  missing: sea.missing_slope_cells,
}));
