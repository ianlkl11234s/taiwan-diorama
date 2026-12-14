// 林保署 vegetationForestTypes 的 z10 概覽：100 m 格網化、融合後的公開 PMTiles。
// 對模型樹逐一 point-in-polygon；0 維持「無資料／未涵蓋」，絕不當成非森林。
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { tmerc, bbox, inPoly } from './geom.js';

const ZOOM = 10;
const BASE = 'https://data.itsmigu.com/site/forestry/';
const FOREST = {
  url: `${BASE}forest_types_4th_survey_z4_10.pmtiles`,
  layer: 'forest_types_4th_survey_z4_10', property: 'forest_type_key',
};
const VEGETATION = {
  url: `${BASE}natural_vegetation_map_2014_z4_10.pmtiles`,
  layer: 'natural_vegetation_map_z4_10', property: 'veg_class_key',
};
const forestPm = new PMTiles(FOREST.url);
const vegetationPm = new PMTiles(VEGETATION.url);
const FOREST_CODES = new Map([
  ['broadleaf', 1], ['conifer', 2], ['mixed_conifer_broadleaf', 3],
  ['bamboo', 4], ['bamboo_broadleaf', 4], ['bamboo_conifer', 4], ['bamboo_conifer_broadleaf', 4],
]);

const lon2x = (lon) => Math.floor(((lon + 180) / 360) * 2 ** ZOOM);
const lat2y = (lat) => Math.floor(((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2) * 2 ** ZOOM);
const tileKey = (x, y) => `${x}/${y}`;

function polygons(geometry, P) {
  const project = (rings) => rings.map((ring) => ring.map(([lon, lat]) => P.fwd(lon, lat)));
  if (geometry.type === 'Polygon') return [project(geometry.coordinates)];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.map(project);
  return [];
}

function classify(features, x, y, key) {
  for (const feature of features) {
    const [x0, y0, x1, y1] = feature.bounds;
    if (x0 > x || y0 > y || x1 < x || y1 < y) continue;
    if (inPoly(x, y, feature.rings)) return feature.code(key);
  }
  return 0;
}

async function readTile(pm, source, tx, ty, P) {
  const result = await pm.getZxy(ZOOM, tx, ty);
  if (!result?.data) return [];
  const layer = new VectorTile(new Pbf(new Uint8Array(result.data))).layers[source.layer];
  if (!layer) return [];
  const features = [];
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    const raw = f.properties[source.property];
    const geometry = f.toGeoJSON(tx, ty, ZOOM).geometry;
    for (const rings of polygons(geometry, P)) {
      const bounds = bbox(rings);
      features.push({ rings, bounds, code: source === FOREST ? () => FOREST_CODES.get(raw) || 0 : (key) => key === 'shrub' ? 5 : 0 });
    }
  }
  return features;
}

async function classifyTrees(center, half, trees) {
  const P = tmerc(center.lon, center.lat);
  const count = Math.floor(trees.length / 3);
  const types = new Uint8Array(count);
  const byTile = new Map();
  for (let i = 0; i < count; i++) {
    const x = trees[i * 3], y = trees[i * 3 + 1];
    // 不讀超出本次方框的異常座標；保持 0（無資料）。
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > half || Math.abs(y) > half) continue;
    const [lon, lat] = P.inv(x, y);
    const tx = lon2x(lon), ty = lat2y(lat), key = tileKey(tx, ty);
    let group = byTile.get(key);
    if (!group) byTile.set(key, (group = { tx, ty, trees: [] }));
    group.trees.push([i, x, y]);
  }
  let forestFeatures = 0, vegetationFeatures = 0;
  for (const { tx, ty, trees: group } of byTile.values()) {
    const forest = await readTile(forestPm, FOREST, tx, ty, P);
    forestFeatures += forest.length;
    for (const [i, x, y] of group) types[i] = classify(forest, x, y);
    const unresolved = group.filter(([i]) => !types[i]);
    if (!unresolved.length) continue;
    const vegetation = await readTile(vegetationPm, VEGETATION, tx, ty, P);
    vegetationFeatures += vegetation.length;
    for (const [i, x, y] of unresolved) types[i] = classify(vegetation, x, y, 'shrub');
  }
  const matched = types.reduce((n, type) => n + (type ? 1 : 0), 0);
  const source = '林保署第四次森林資源調查／天然植群圖（z10 概覽）';
  const status = matched
    ? `林型：${matched}/${count} 株依${source}判讀（概覽約 100 m）；其餘為未涵蓋或無對應類別`
    : `${source}未覆蓋這些樹木或未有對應類別；未套用林型`;
  return { types, status, forestFeatures, vegetationFeatures };
}

self.onmessage = async ({ data: { id, center, half, trees } }) => {
  try {
    const result = await classifyTrees(center, half, trees);
    self.postMessage({ id, types: result.types.buffer, status: result.status }, [result.types.buffer]);
  } catch (error) {
    const count = Math.floor((trees?.length || 0) / 3);
    const types = new Uint8Array(count);
    self.postMessage({ id, types: types.buffer, status: `林型圖資讀取失敗，未套用分類（${error?.message || '未知錯誤'}）` }, [types.buffer]);
  }
};
