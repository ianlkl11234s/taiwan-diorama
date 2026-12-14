// Mini Taiwan Pulse 已公開的農業靜態圖層。個別檔案失敗不阻斷建包；空集合不代表該區沒有資料。
import { DATA, readVector } from './sources.js';

const BASE = 'https://data.itsmigu.com/site/';
const SOURCES = {
  fields: { key: 'farmland_fields', path: 'agriculture/ftw_fields_2025.pmtiles', layer: 'fields', z: 14 },
  aquaculture_ponds_osm: { key: 'farmland_aquaculture_ponds_osm', path: 'fishery/aquaculture_ponds_osm.pmtiles', layer: 'aquaculture_ponds_osm', z: 14 },
  aquaculture_water_satellite: { key: 'farmland_aquaculture_water_satellite', path: 'fishery/aquaculture_water_satellite.pmtiles', layer: 'aquaculture_water_satellite', z: 14 },
  canals: { key: 'farmland_canals', path: 'geo/water_canals.pmtiles', layer: 'canals', z: 13 },
  farm_roads: { key: 'farmland_farm_roads', path: 'agriculture/farm_roads.pmtiles', layer: 'farm_roads', z: 12 },
};

// DATA 是 PMTiles reader 的唯一 URL registry；key 加 farmland_ 前綴以免覆蓋既有來源。
for (const source of Object.values(SOURCES)) DATA[source.key] = new URL(source.path, BASE).href;

export async function readFarmland(bb) {
  const entries = await Promise.all(Object.entries(SOURCES).map(async ([name, source]) => {
    try {
      const data = await readVector(source.key, [source.layer], bb, source.z);
      return [name, data[source.layer], null];
    } catch (error) {
      return [name, new Map(), error?.message || String(error)];
    }
  }));
  const missing = {};
  const farmland = {};
  for (const [name, features, error] of entries) {
    farmland[name] = features;
    if (error) missing[name] = error;
  }
  return Object.keys(missing).length ? { ...farmland, missing } : farmland;
}
