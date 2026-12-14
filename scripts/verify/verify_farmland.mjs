#!/usr/bin/env node
import assert from 'node:assert/strict';
import pc from 'polygon-clipping';
import { buildFarmland, pondSurfaces } from '../../web/gen/farmland.js';
import { polyArea } from '../../web/gen/geom.js';

const feature = (type, coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type, coordinates } });
const map = (...entries) => new Map(entries.length === 1 && Array.isArray(entries[0][0]) ? entries[0] : entries);
const P = { fwd: (x, y) => [x, y] };

// 鋸齒、重複點與微洞應修掉；大洞（例如池埂／島）仍必須存在。
const raw = {
  // 同一 field_id 跨兩張圖磚；Map id 故意不同，必須以屬性合併。
  fields: map([
    ['tile-a', [feature('Polygon', [
      [[0, 0], [20, 0], [20, 20], [0, 20], [0, 0]],
      [[2, 2], [3, 2], [3, 3], [2, 3], [2, 2]],
    ], { field_id: 'field-a' })]],
    ['tile-b', [feature('Polygon', [
      [[20, 0], [40, 0], [40, 0.05], [40, 20], [20, 20], [20, 0]],
      [[22, 5], [35, 5], [35, 15], [22, 15], [22, 5]],
    ], { field_id: 'field-a' })]],
  ]),
  aquaculture_ponds_osm: map([
    ['pond-hit', [feature('Polygon', [[[45, 0], [65, 0], [65, 20], [45, 20], [45, 0]]], { osm_id: 'pond-hit' })]],
    ['pond-miss', [feature('Polygon', [[[70, 0], [90, 0], [90, 20], [70, 20], [70, 0]]], { osm_id: 'pond-miss' })]],
  ]),
  aquaculture_water_satellite: map([
    ['water-hit', [feature('Polygon', [[[47, 2], [63, 2], [63, 18], [47, 18], [47, 2]]], { detect_id: 'water-hit' })]],
    ['water-unrelated', [feature('Polygon', [[[100, 0], [130, 0], [130, 30], [100, 30], [100, 0]]], { detect_id: 'water-unrelated' })]],
  ]),
  canals: map(['canal', [feature('LineString', [[-80, 10], [80, 10]])]]),
  farm_roads: map(['road', [feature('LineString', [[10, -80], [10, 80]])]]),
};

const square = buildFarmland(raw, P, 75);
assert.equal(square.fields.length, 1);
assert.equal(square.fields[0].id, 'field-a');
assert.ok(Number.isFinite(square.fields[0].angle), '田區須有長軸角度');
assert.equal(square.fields[0].rings.length, 2, '微洞移除但真洞保留');
assert.ok(polyArea(square.fields[0].rings) > 500);
assert.equal(square.ponds.length, 1, '只保留 OSM 與衛星皆支持的池面');
assert.equal(square.ponds[0].rings[0].length, 4, '採 OSM 池岸而非衛星裁切邊界');
assert.equal(square.canals.length, 1);
assert.deepEqual(square.canals[0][0], [-75, 10]);
assert.equal(square.farmRoads.length, 1);

const triangle = [[-20, -20], [30, -20], [-20, 30]];
const clipped = buildFarmland(raw, P, 75, triangle);
assert.equal(clipped.ponds.length, 0, '任意裁切環外的池面不得殘留');
assert.equal(clipped.canals.length, 1, '任意裁切環需保留框內渠道片段');
for (const line of [...clipped.canals, ...clipped.farmRoads]) for (const [x, y] of line) {
  assert.ok(x >= -20.001 && y >= -20.001 && x + y <= 10.001, '線端點應在裁切環內');
}

console.log('verify_farmland: ok', JSON.stringify({
  fields: square.fields.length, ponds: square.ponds.length, canals: square.canals.length, farmRoads: square.farmRoads.length,
}));

// 大養殖區在圖磚邊緣會被切成很小的碎片，仍不應整片上色。
const large = structuredClone(raw);
large.aquaculture_ponds_osm.get('pond-hit')[0].properties.area_ha = 61;
assert.equal(buildFarmland(large, P, 75).ponds.length, 0);
const stepped = [[0,0],[90,0],[90,12],[80,12],[80,22],[70,22],[70,34],[60,34],[60,48],[0,48],[0,0]];
const fields = map(['terrace',[feature('Polygon',[stepped],{field_id: 'delta'})]]);
const regular = buildFarmland({ fields }, P, 120).fields;
assert.ok(regular.length);
assert.ok(regular.every(f => f.sourceId === 'delta'));

// 虎尾這類長田會在圖磚接縫重覆；須保留直線田塊但不可互蓋或留下小三角。
const fieldRects = (id, ring) => feature('Polygon', [ring], { field_id: id });
const overlap = buildFarmland({ fields: map(
  ['wide', [fieldRects('wide', [[0, 0], [96, 0], [96, 24], [0, 24], [0, 0]])]],
  ['cross', [fieldRects('cross', [[56, -8], [120, -8], [120, 32], [56, 32], [56, -8]])]],
  ['small', [fieldRects('small', [[124, 0], [142, 0], [142, 24], [124, 24], [124, 0]])]],
) }, P, 160).fields;
assert.ok(overlap.length >= 2, '代表性長田應保留可用田塊');
assert.ok(overlap.every(f => polyArea(f.rings) >= 350), '不得留下極小碎片');
for (let i = 0; i < overlap.length; i++) for (let j = 0; j < i; j++) {
  const shared = pc.intersection([overlap[i].rings.map(r => [...r, r[0]])], [overlap[j].rings.map(r => [...r, r[0]])]);
  const sharedArea = shared.reduce((sum, rings) => sum + polyArea(rings.map(r => r.slice(0, -1))), 0);
  assert.ok(sharedArea < 0.01, '整形後的田塊不得互蓋');
}

// 同一口池採用已建模的輪廓，附近既有池面可調色，但不擴散到下一圈或修改統計。
const basin = x => [[[x,0],[x+35,0],[x+35,40],[x,40]]];
const confirmed = [{ rings: basin(1) }, { rings: basin(55) }];
assert.deepEqual(pondSurfaces(confirmed, [basin(0),basin(55),basin(120),basin(310)]),
  [basin(0),basin(55),basin(120)]);
assert.equal(confirmed.length, 2);
assert.deepEqual(pondSurfaces([], [basin(0)]), []);
assert.deepEqual(pondSurfaces(confirmed, []), confirmed.map(p => p.rings));
