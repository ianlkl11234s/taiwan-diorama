#!/usr/bin/env node
import assert from 'node:assert/strict';
import { farmLandscape } from '../../web/farm-presets.js';
import { riceClumps } from '../../web/rice.js';
import { farmDetails } from '../../web/farm-details.js';
import pc from 'polygon-clipping';
import { bridgeFields, buildFarmland, pondSurfaces } from '../../web/gen/farmland.js';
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

// natural:false 是衛星田界的忠實模式：不作田向補全或道路推斷，但仍去除互蓋。
const square = buildFarmland(raw, P, 75, null, { natural: false });
assert.equal(square.fields.length, 1);
assert.equal(square.fields[0].id, 'field-a');
assert.ok(Number.isFinite(square.fields[0].angle), '田區須有長軸角度');
assert.equal(square.fields[0].rings.length, 3, 'natural:false 應保留衛星田界的微洞與真洞');
assert.ok(polyArea(square.fields[0].rings) > 500);
assert.equal(square.ponds.length, 1, '只保留 OSM 與衛星皆支持的池面');
assert.equal(square.ponds[0].rings[0].length, 4, '採 OSM 池岸而非衛星裁切邊界');
assert.equal(square.canals.length, 1);
assert.deepEqual(square.canals[0][0], [-75, 10]);
assert.equal(square.farmRoads.length, 1);

// 同一口池被衛星水面切為多塊時，以聯集覆蓋確認；每一塊各自未達門檻不可造成漏判。
const splitSatellite = buildFarmland({
  aquaculture_ponds_osm: map(['pond', [feature('Polygon', [[[0,0],[20,0],[20,20],[0,20],[0,0]]], { osm_id: 'pond' })]]),
  aquaculture_water_satellite: map(
    ['west', [feature('Polygon', [[[0,0],[8,0],[8,20],[0,20],[0,0]]], { detect_id: 'west' })]],
    ['east', [feature('Polygon', [[[12,0],[20,0],[20,20],[12,20],[12,0]]], { detect_id: 'east' })]],
  ),
}, P, 80, null, { natural: false });
assert.equal(splitSatellite.ponds.length, 1, '分割衛星水面合計覆蓋達 50% 時應確認 OSM 池');

// 重疊的偵測面必須聯集，不能以面積相加越過確認門檻。
const duplicatedSatellite = buildFarmland({
  aquaculture_ponds_osm: map(['pond', [feature('Polygon', [[[0,0],[20,0],[20,20],[0,20],[0,0]]], { osm_id: 'pond' })]]),
  aquaculture_water_satellite: map(
    ['a', [feature('Polygon', [[[0,0],[8,0],[8,20],[0,20],[0,0]]], { detect_id: 'a' })]],
    ['b', [feature('Polygon', [[[4,0],[9,0],[9,20],[4,20],[4,0]]], { detect_id: 'b' })]],
  ),
}, P, 80, null, { natural: false });
assert.equal(duplicatedSatellite.ponds.length, 0, '重疊衛星面不得重複加總成已確認魚塭');

const triangle = [[-20, -20], [30, -20], [-20, 30]];
const clipped = buildFarmland(raw, P, 75, triangle, { natural: false });
assert.equal(clipped.ponds.length, 0, '任意裁切環外的池面不得殘留');
assert.equal(clipped.canals.length, 1, '任意裁切環需保留框內渠道片段');
for (const line of [...clipped.canals, ...clipped.farmRoads]) for (const [x, y] of line) {
  assert.ok(x >= -20.001 && y >= -20.001 && x + y <= 10.001, '線端點應在裁切環內');
}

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

// 缺衛星或 OSM 時只為密集的既有模型池面補水色，不動孤池，也不偽造已比對的養殖點。
const district = Array.from({length:12},(_,i) => basin(i%4*51).map(r=>r.map(([x,y])=>[x,y+Math.floor(i/4)*52])));
const inferred = [];
assert.equal(pondSurfaces([], [...district,basin(550)],[],inferred).length,12);
assert.equal(inferred.length,12);
assert.ok(farmLandscape(district.map(rings=>({kind:'pond',area:1400,rings})),[],400));
assert.ok(!farmLandscape(district.map(rings=>({kind:'lake',area:1400,rings})),[],400));
assert.ok(farmLandscape([], [{k:'farmland',rings:basin(0)}],80));
assert.ok(!farmLandscape([], [{k:'park',rings:basin(0)}],80));

// natural 模式應只在田區內做保守補全，並以道路、水圳、建築和水面切出空帶。
const naturalField = [[0,0],[140,0],[140,80],[104,80],[104,76],[70,76],[70,80],[0,80],[0,0]];
const naturalRaw = {
  fields: map(['natural', [fieldRects('natural', naturalField)]]),
  canals: map(['canal', [feature('LineString', [[-10, 40], [150, 40]])]]),
  farm_roads: map(['farm-road', [feature('LineString', [[70, -10], [70, 90]])]]),
  aquaculture_ponds_osm: map(['pond', [feature('Polygon', [[[10, 52], [26, 52], [26, 70], [10, 70], [10, 52]]], { osm_id: 'pond' })]]),
  aquaculture_water_satellite: map(['pond-water', [feature('Polygon', [[[11, 53], [25, 53], [25, 69], [11, 69], [11, 53]]], { detect_id: 'pond-water' })]]),
};
const natural = buildFarmland(naturalRaw, P, 160, null, {
  roads: [[[35, -10], [35, 90]]],
  buildings: [[[92, 12], [108, 12], [108, 28], [92, 28]]],
  water: [[[112, 52], [132, 52], [132, 70], [112, 70]]],
});
assert.ok(natural.fields.length >= 2, '道路與水圳應將足夠大的田區切開');
const forbidden = [
  [[[32, -10], [38, -10], [38, 90], [32, 90]]],
  [[[68, -10], [72, -10], [72, 90], [68, 90]]],
  [[[0, 38], [140, 38], [140, 42], [0, 42]]],
  [[[92, 12], [108, 12], [108, 28], [92, 28]]],
  [[[112, 52], [132, 52], [132, 70], [112, 70]]],
  [[[10, 52], [26, 52], [26, 70], [10, 70]]],
];
for (const field of natural.fields) for (const mask of forbidden) {
  const hit = pc.intersection([field.rings.map(r => [...r, r[0]])], mask.map(r => r.map(p => [...p, p[0]])));
  const area = hit.reduce((sum, rings) => sum + polyArea(rings.map(r => r.slice(0, -1))), 0);
  assert.ok(area < 0.01, '自然模式田區不得覆蓋已知道路、水圳、建築或水面');
}

// 補田只接受相對兩側的田區證據；道路遮罩必須中斷傳播，不能把兩側田連起來。
const pixel = (size, x, y) => (y * size + x) * 4;
const fillPixels = (size, fields, blocked = []) => {
  const rgba = new Uint8ClampedArray(size * size * 4);
  const mask = new Uint8ClampedArray(rgba.length);
  for (const [x, y] of fields) { const i = pixel(size, x, y); rgba[i] = 160; rgba[i + 1] = 100; }
  for (const [x, y] of blocked) mask[pixel(size, x, y) + 3] = 255;
  bridgeFields(rgba, mask, size, 1);
  return rgba;
};
const enclosedPixels = fillPixels(9, [[2,4], [6,4]]);
assert.ok(enclosedPixels[pixel(9, 4, 4)], '兩側既有田區可補短空帶');
const roadBlockedPixels = fillPixels(9, [[2,4], [6,4]], [[4,4]]);
assert.equal(roadBlockedPixels[pixel(9, 4, 4)], 0, '道路遮罩不得被補田覆蓋');
const openPixels = fillPixels(9, [[2,4]]);
assert.equal(openPixels[pixel(9, 4, 4)], 0, '單側田區不得朝開放空地擴張');

// OSM 的農地可補至已知範圍，但沒有來源田塊或被建物隔斷時不可憑空長田。
const cropPixels = new Uint8ClampedArray(48*48*4), cropMask = new Uint8ClampedArray(cropPixels.length);
cropPixels[pixel(48,2,20)] = 175;
for (let x=3; x<45; x++) cropMask[pixel(48,x,20)+1] = 255;
cropMask[pixel(48,22,20)+3] = 255;
bridgeFields(cropPixels, cropMask, 48, 1);
assert.equal(cropPixels[pixel(48,21,20)],175);
assert.equal(cropPixels[pixel(48,22,20)],0);
assert.equal(cropPixels[pixel(48,23,20)],0);
assert.equal(cropPixels[pixel(48,10,21)],0);

// 田區佔 2/3 的街廓，允許補至道路內緣。開一個出口後，不應向空地擴張。
for (const closed of [true, false]) {
  const pixels = new Uint8ClampedArray(48*48*4), walls = new Uint8ClampedArray(pixels.length);
  for (let y=2; y<=45; y++) for (let x=2; x<=45; x++) {
    const i = pixel(48,x,y);
    if (x===2 || x===45 || y===2 || y===45) {
      if (closed || x!==45 || y!==24) walls[i] = walls[i+3] = 255;
    } else if (x<31) pixels[i] = 160;
  }
  walls[pixel(48,36,24)+3] = 255;
  bridgeFields(pixels, walls, 48, 1);
  assert.equal(pixels[pixel(48,44,24)], closed ? 160 : 0);
  assert.equal(pixels[pixel(48,36,24)], 0);
  assert.equal(pixels[pixel(48,46,24)], 0);
}

// 魚塭本體和已建模池岸皆需避開道路與建築，不能以完整 basin 回填禁區。
const pondRoad = buildFarmland({
  aquaculture_ponds_osm: map(['pond', [feature('Polygon', [[[0,0],[40,0],[40,30],[0,30],[0,0]]], { osm_id: 'pond' })]]),
  aquaculture_water_satellite: map(['water', [feature('Polygon', [[[2,2],[38,2],[38,28],[2,28],[2,2]]], { detect_id: 'water' })]]),
}, P, 80, null, { roads: [[[20,-10],[20,40]]], buildings: [[[2,2],[8,2],[8,8],[2,8]]] });
assert.ok(pondRoad.ponds.length >= 2, '道路可將已確認魚塭切為可見分片');
for (const rings of pondSurfaces(pondRoad.ponds, [[[[-1,-1],[41,-1],[41,31],[-1,31]]]], pondRoad.pondBlockers)) {
  const hit = pc.intersection([rings.map(r => [...r, r[0]])], [[ [17,-10],[23,-10],[23,40],[17,40],[17,-10] ]]);
  assert.equal(hit.length, 0, '魚塭水面不得穿過道路');
}

const jagged = [[0,0],[55,0],[55,50],[43,50],[43,42],[35,42],[35,50],[0,50],[0,0]];
const faithful = buildFarmland({ fields: map(['jagged', [fieldRects('jagged', jagged)]]) }, P, 80, null, { natural: false });
assert.ok(faithful.fields[0].rings[0].some(([x, y]) => x === 43 && y === 42), 'natural:false 應保留原始衛星田界的凹角');

// 相同田向、不同來源間不足閾值的狹縫可補齊；不需把兩筆來源田合成同一筆。
const seam = buildFarmland({ fields: map(
  ['west', [fieldRects('west', [[0,0],[30,0],[30,120],[0,120],[0,0]])]],
  ['east', [fieldRects('east', [[35,0],[65,0],[65,120],[35,120],[35,0]])]],
) }, P, 100).fields;
const seamProbe = [[[31, 35], [34, 35], [34, 85], [31, 85]]];
const seamArea = seam.reduce((sum, field) => {
  const hit = pc.intersection([field.rings.map(r => [...r, r[0]])], seamProbe.map(r => r.map(p => [...p, p[0]])));
  return sum + hit.reduce((area, rings) => area + polyArea(rings.map(r => r.slice(0, -1))), 0);
}, 0);
assert.ok(seamArea > 100, '不同來源田區間的小縫應依共同田向補齊');

// 在 Node 也實際執行近景擺放，避免只檢查建置成功而漏掉鏡頭拉近才出現的錯誤。
const surf = { half: 100, N: 2, E: new Float32Array(9).fill(4) };
const ground = { width: 1, data: new Uint8Array(4) };
const farm = { width: 1, data: new Uint8Array([180, 120, 0, 0]) };
const rice = riceClumps(surf, farm, ground, {}, true);
rice.userData.place({ x: 0, z: 0 });
assert.ok(rice.geometry.instanceCount > 3000 && rice.geometry.instanceCount < 3220, '略過已完全淡出的稻叢');
assert.ok(rice.geometry.attributes.root.array.every(Number.isFinite));
farm.data[2] = 220;
rice.userData.place({ x: 0.02, z: 0 });
assert.equal(rice.geometry.instanceCount, 0, '水面不可長出稻叢');
const t = { value: 1 };
const detail = farmDetails(surf, Array(30).fill({ rings: basin(0), level: 4 }),
  farm, ground, true, t, { value: 0 }, { pick: () => -1 });
assert.equal(detail.children.length, 4);
assert.equal(detail.userData.counts.aerators, 12);
assert.equal(detail.userData.counts.sheds, 0, '不在水面上放置棚屋');
detail.userData.update();
assert.ok(detail.children.every(batch => batch.scale.x === 1), '水花動畫不能移動整批設備');
console.log('verify_farmland: ok', JSON.stringify({
  fields: square.fields.length, ponds: square.ponds.length, canals: square.canals.length, farmRoads: square.farmRoads.length,
}));

const cropped=[[-100,-100],[100,-100],[100,100],[-100,100]];
assert.ok(farmLandscape([],[],1600,cropped,null,5000));
assert.ok(!farmLandscape([],[],1600,null,null,5000));
const mapped=district.slice(0,4).map(rings=>({kind:'pond',area:1400,rings}));
assert.ok(farmLandscape(mapped,[],1600,cropped));
assert.ok(!farmLandscape(mapped.slice(1),[],1600,cropped));
const agricultural={step:20,valid:100,cells:new Uint8Array(100),samples:new Uint8Array(100)};
agricultural.cells.fill(40,0,35);
assert.ok(!farmLandscape([],[],200,null,agricultural));
agricultural.samples.fill(40,0,24);
assert.ok(farmLandscape([],[],200,null,agricultural));
assert.ok(!farmLandscape([],[],1000,null,agricultural));
