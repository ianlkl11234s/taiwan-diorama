// 瀏覽器版建包：scripts/01_build_pack.py 的 JS 改寫。輸入中心經緯度＋邊長，讀取靜態圖磚，
// 產出與 Python 資料包相同的結構（meta、height、buildings、trees、water、roads、landuse、features，另含 trails）。
// 規則、門檻、推估公式都照 Python 版；差異寫在 docs/P2-VERIFY.md。
import buriedWays from './buried-ways.json' with { type: 'json' };
import { auditSites, coverAt } from './worldcover.js';
import { localLandscapes, extendBeachSea, offshoreSeeds, protectLowlands } from './landscapes.js';
import { airportLimit } from '../places/limits.js';
import { guishan, nearGuishan } from './guishan.js';
import { readHiking, prepareTrails, clearTrailTrees } from './hiking.js';
import { localLamps, lampSource } from '../plaza-lights.js';
import pc from 'polygon-clipping';
import { stationFootprint, isStationPOI } from './underground.js';
import { isHeightReviewCandidate, reviewHeights } from './height-review.js';
import {
  fitsLandmark, tmerc, polyArea, centroid, inPoly, inRing, distRings, distSeg, bbox, simplifyLine, simplifyPoly, lineLength,
  interpolate, clipLine, minRect, Grid, mulberry32, fnv1a, round,
} from './geom.js';
import { readCover, readVector, readVectorOptional, readCanopy, readDEM, sampleDEM, stats as netStats, lon2x, lat2y } from './sources.js';
import {
  makeCircleRing, optimizeContour, clipLineToRing, distToRing, ensureCCW,
} from '../shape-utils.js';

export const DEFAULTS = {
  dem_res: 20, pad: 3, seam_m: 0.35, simplify_m: 0.3, min_bld_area: 4, canopy_res: 10, tree_min_h: 3, tree_keep: 0.7,
  tree_min_h_urban: 6, elev_road_m: 9, elev_foot_m: 6.5, roof_max_h: 22, roof_add_p: 0.22, tank_p: 0.45,
  sea_level_m: 0.3, min_water_area: 40, seed: 20261211,
};
const ROAD_WIDTHS = {
  motorway: 30, trunk: 26, primary: 24, secondary: 20, tertiary: 14,
  motorway_link: 9, trunk_link: 9, primary_link: 9, secondary_link: 8, tertiary_link: 7,
  unclassified: 8, residential: 6, living_street: 5, service: 4.5, pedestrian: 6,
  track: 3, cycleway: 2.5, footway: 2, steps: 2, path: 1.5, bridleway: 2,
};
const TRAIL = new Set(['footway', 'path', 'steps', 'cycleway', 'track', 'bridleway', 'pedestrian']);
const ROAD_SKIP = new Set(['construction', 'proposed', 'platform', 'elevator', 'corridor', 'ladder', 'abandoned', 'raceway', 'bus_stop']);
const GREEN = new Set(['park', 'garden', 'grass', 'meadow', 'recreation_ground', 'village_green', 'common', 'playground',
  'pitch', 'farmland', 'orchard', 'forest', 'wood', 'scrub', 'cemetery', 'golf_course', 'dog_park', 'nature_reserve']);
const PAVED = new Set(['parking', 'parking_space', 'motorcycle_parking', 'bicycle_parking', 'marketplace', 'square',
  'pedestrian', 'fuel', 'track']);
const RIVER = new Set(['river', 'riverbank', 'canal', 'stream', 'tidal']);

export class BuildError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

// ---------- 幾何轉換 ----------
// GeoJSON（經緯度）→ 局部座標的多邊形清單（每個是 rings）
function geoPolys(g, P) {
  const conv = (rings) => rings.map((r) => r.map(([lo, la]) => P.fwd(lo, la)));
  if (g.type === 'Polygon') return [conv(g.coordinates)];
  if (g.type === 'MultiPolygon') return g.coordinates.map(conv);
  return [];
}
function geoLines(g, P) {
  const conv = (r) => r.map(([lo, la]) => P.fwd(lo, la));
  if (g.type === 'LineString') return [conv(g.coordinates)];
  if (g.type === 'MultiLineString') return g.coordinates.map(conv);
  return [];
}
const toMP = (polys) => polys.map((rs) => rs.map((r) => r.map((p) => [p[0], p[1]])));
const fromMP = (mp) => mp.map((rs) => rs.map((r) => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r)));
const safe = (f, dflt) => { try { return f(); } catch { return dflt; } };
const union = (polys) => (polys.length ? fromMP(safe(() => pc.union(...toMP(polys).map((p) => [p])), toMP(polys))) : []);
const intersect = (polys, box) => fromMP(safe(() => pc.intersection(toMP(polys), [box]), []));
const difference = (polys, minus) => fromMP(safe(() => pc.difference(toMP(polys), ...toMP(minus).map((p) => [p])), toMP(polys)));
const boxPoly = (h) => [[[-h, -h], [h, -h], [h, h], [-h, h]]];
const ringsOut = (rings, nd = 1) => rings.map((r) => r.map(([x, y]) => [round(x, nd), round(y, nd)]));
const median = (a) => { const s = Float64Array.from(a).sort(); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

// 每個 id 一份：線（不切邊）取第一份；面（可能被圖磚切開）合併
function byId(map, kind) {
  const out = [];
  for (const [id, fs] of map) {
    if (kind === 'line' || fs.length === 1 || !/Polygon/.test(fs[0].geometry.type)) { out.push({ id, ...fs[0] }); continue; }
    out.push({ id, ...fs[0], merge: fs.map((f) => f.geometry) });
  }
  return out;
}

// ---------- 主流程 ----------
export async function build(params, progress = () => {}, env = {}) {
  const t0 = performance.now();
  const o = { ...DEFAULTS, ...params };
  const { lon, lat } = o;
  const size = o.size_m;
  const maxKm = nearGuishan(lon, lat) ? guishan.size : airportLimit(lon,lat);
  if (!(size >= 800 && size <= maxKm * 1000)) throw new BuildError('size', `邊長要在 0.8–${maxKm} km 之間`);
  const half = size / 2;
  const P = tmerc(lon, lat);
  // 任意形狀裁切輪廓（圓形／多邊形／手繪曲線）：優化後以局部公尺逆時針環儲存於 meta.clip
  let clipRing = null;
  let clipKind = o.shape?.kind || 'square';
  if (clipKind === 'circle') {
    clipRing = makeCircleRing(half - 1, 96);
  } else if (o.shape?.ring_ll?.length >= 3) {
    const rawLocal = o.shape.ring_ll.map(([lo, la]) => {
      const [x, y] = P.fwd(lo, la);
      return [Math.max(-half + 1, Math.min(half - 1, x)), Math.max(-half + 1, Math.min(half - 1, y))];
    });
    clipRing = o.shape.optimized ? ensureCCW(rawLocal) : optimizeContour(rawLocal, clipKind);
  } else if (o.shape?.ring?.length >= 3) {
    clipRing = o.shape.optimized ? ensureCCW(o.shape.ring) : optimizeContour(o.shape.ring, clipKind);
  }
  if (!clipRing || clipRing.length < 3) { clipRing = null; clipKind = 'square'; }
  const clipPoly = clipRing || boxPoly(half)[0];
  const lm = env.landmarks || { landmarks: [], regions: [] };
  const region = lm.regions.find((r) => r.bbox[0] <= lon && lon <= r.bbox[2] && r.bbox[1] <= lat && lat <= r.bbox[3]);
  const nameWidths = o.road_name_widths || region?.road_name_widths || {};
  // 只擴大鄰棟與土地使用的圖磚範圍，避免牽動高程、樹冠與涵蓋率判斷。
  const bounds = r => {
    const dlat = r / 110574, dlon = r / (111320 * Math.cos((lat * Math.PI) / 180));
    return [lon - dlon, lat - dlat, lon + dlon, lat + dlat];
  };
  const bb = bounds(half * 1.1), contextBB = bounds(Math.max(half * 1.1, half + 205));
  // 涵蓋：建物與樹冠只有 P1 的 z12 區塊（臺灣本島）
  const cov = new Set(env.coverage?.blocks || []);
  const z12 = [];
  for (let x = Math.floor(lon2x(bb[0], 12)); x <= Math.floor(lon2x(bb[2], 12)); x++)
    for (let y = Math.floor(lat2y(bb[3], 12)); y <= Math.floor(lat2y(bb[1], 12)); y++) z12.push(cov.has(`${x}/${y}`));
  const covered = z12.some(Boolean), coveredAll = z12.every(Boolean);
  const T = { t0 };
  const mark = (k) => (T[k] = performance.now());

  // 1) 下載（平行）
  progress('下載圖磚', 0.05);
  netStats.bytes = 0; netStats.requests = 0; netStats.ms = 0;
  const tDl = performance.now();
  const [dem, osm, bv, can, poiRaw, rawTrails, cover, extra, lights] = await Promise.all([
    readDEM(bb).then(data => {
      // 在其他圖層仍下載時，僅取 64² 點，避免複製整份高程。
      if (env.preview) {
        const heights = new Float32Array(64 * 64);
        for (let i = 0; i < heights.length; i++) {
          const [lng, lat] = P.inv(((i % 64 + .5) / 64 - .5) * size, (.5 - (Math.floor(i / 64) + .5) / 64) * size);
          heights[i] = sampleDEM(data, lng, lat);
        }
        env.preview({ heights, size, clipRing });
      }
      return data;
    }),
    readVector('osm', ['roads', 'landuse', 'water', 'temples', 'building_part'], contextBB),
    readVector('buildings', ['buildings'], contextBB),
    covered ? readCanopy(bb) : Promise.resolve(null),
    readVectorOptional('poi', ['poi_poly', 'poi_pt'], bb),
    readHiking({ lon, lat }, half, P, clipRing),
    readCover(bb,P,half,clipRing).catch(() => null),
    readVector('landscape', ['landscape'], bb, 13).catch(() => null),
    readVectorOptional('streetlights', ['county_streetlights'], bb),
  ]);
  const lamps = localLamps(lights.county_streetlights, P, half, clipRing);
  const dlMs = performance.now() - tDl;
  progress('高程', 0.35);

  // 2) 高程格網（格點語意，含外圈 pad）
  const res = o.dem_res, pad = o.pad, ext = half + pad * res;
  const n = Math.round((2 * ext + res) / res);
  const demA = new Float32Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const [lo, la] = P.inv(-ext + c * res, ext - r * res);
    demA[r * n + c] = sampleDEM(dem, lo, la);
  }
  const demRaw = demA.slice();
  const landscape = extra ? localLandscapes(extra.landscape, P, half, clipRing) : [];
  const plainArea = landscape.plains?.reduce((sum,r)=>sum+polyArea(r),0) || 0;
  const extentArea=polyArea([clipPoly]);
  const broadPlain=plainArea>extentArea*.10 && landscape.inland?.length;
  let lowlandCells=0;
  if(cover && (broadPlain || demA.some(h=>h<=o.sea_level_m && h>=-3))){
    const protectedWater=[], ponds=[];
    const pondCentres=[];
    for(const f of byId(osm.water,'poly')){
      const parts=(f.merge || [f.geometry]).flatMap(g=>geoPolys(g,P));
      if(f.properties.water!=='pond' || f.properties.name){
        protectedWater.push(...parts);
        continue;
      }
      if(broadPlain)continue;
      // Tile fragments do not count as independent neighbours.
      const area=parts.reduce((sum,r)=>sum+polyArea(r),0);
      if(area<350 || area>20000)continue;
      const [x0,y0,x1,y1]=bbox(parts.flat());
      if(x0>=half || x1<=-half || y0>=half || y1<=-half)continue;
      const clipped=!clipRing && Math.max(-x0,-y0,x1,y1)<=half ? parts : intersect(parts,clipPoly);
      if(!clipped.length)continue;
      ponds.push(...clipped);
      const largest=clipped.reduce((a,b)=>polyArea(a)>=polyArea(b)?a:b);
      pondCentres.push(centroid(largest));
    }
    if(broadPlain)lowlandCells=protectLowlands(demA,n,res,landscape,protectedWater,o.sea_level_m);
    else if(pondCentres.length>=12 && ponds.reduce((s,r)=>s+polyArea(r),0)>extentArea*.12){
      // A clipped source pond contributes one centre even across tile seams.
      // Only coherent land near the pond cluster may interrupt sea flooding.
      landscape.inland=ponds;
      lowlandCells=protectLowlands(demA,n,res,landscape,protectedWater,o.sea_level_m,cover,pondCentres);
    }
  }
  delete landscape.plains;
  delete landscape.inland;
  let validLand = 0;
  for (let r = pad; r < n - pad; r++) for (let c = pad; c < n - pad; c++) if (demA[r * n + c] > o.sea_level_m) validLand++;
  if (!validLand) throw new BuildError('sea', '這個方框裡沒有陸地（整塊是海），換個地方試試。');
  const reference = cover && (landscape.coast?.length || landscape.marine?.length) ?
    beachReference(cover,landscape.coast || [],bv.buildings,osm.roads,P,res) : null;
  if(reference)reference.marine=landscape.marine;
  delete landscape.marine;
  const sea = buildSea(o, demA, n, pad, res, landscape.offshore, reference);
  delete landscape.coast;
  delete landscape.offshore;
  // 剩下的 nodata：用最近有效值補（BFS）
  let nodata = 0;
  for (let i = 0; i < n * n; i++) if (Number.isNaN(demA[i])) nodata++;
  if (nodata) fillNearest(demA, n);
  const sampleBil = (arr, x, y) => {
    let cc = (x + ext) / res, rr = (ext - y) / res;
    const c0 = Math.min(Math.max(Math.floor(cc), 0), n - 2), r0 = Math.min(Math.max(Math.floor(rr), 0), n - 2);
    const fc = cc - c0, fr = rr - r0;
    const a = arr[r0 * n + c0] * (1 - fc) + arr[r0 * n + c0 + 1] * fc, b = arr[(r0 + 1) * n + c0] * (1 - fc) + arr[(r0 + 1) * n + c0 + 1] * fc;
    return a * (1 - fr) + b * fr;
  };
  mark('dem');

  // 3) 水
  progress('水體', 0.45);
  const water = buildWater(o, P, half, osm.water, demRaw, n, ext, res, sea, sampleBil, clipPoly);
  const overWater = makeOverWater(water, sea, n, ext, res);
  mark('water');

  // 4) OSM
  progress('道路與分區', 0.55);
  const os = buildOSM(o, P, half, osm, nameWidths, overWater, clipRing, clipPoly);
  const trails = prepareTrails(rawTrails, os.roads);
  mark('osm');

  // 5) 建物
  progress('建物', 0.65);
  let blds = [], nPieces = 0, holeStat = null;
  if (bv) {
    const r = buildBuildings(o, P, half, bv.buildings, demA, sampleBil, env.rules, clipPoly);
    blds = r.blds; nPieces = r.n; holeStat = r.holes;
  }
  const splits = applyLandmarks(lm, region, P, half, blds, os.parts, o);
  const partSplits = applyBuildingParts(blds, os.parts, o);
  blds.sort((a, b) => b.h - a.h);
  const lmStats = markLandmarks(blds, os.temples, lm, P, half, clipRing);
  const landmarkBridges = buildLandmarkBridges(lm, P, half, water, sea, clipRing);
  const lmBridgeNames = new Set(landmarkBridges.map((br) => br.name));
  const filteredBridges = os.bridges.filter((br) => !br.name || !lmBridgeNames.has(br.name));
  const elevated = buildElevated(o, filteredBridges, os.groundNodes, blds);
  const { adds, tanks } = buildRoofs(o, blds);
  const { pois, stats: poiStats } = applyPOIs(P, half, blds, poiRaw, clipRing, clipPoly);
  // 無候選或無農／池證據時不做鄰棟採樣；其餘只用已下載圖磚，不重跑全區建物建置。
  const reviewCandidates = blds.filter(isHeightReviewCandidate);
  const reviewCover = reviewCandidates.length ? heightReviewCover(osm, P) : [];
  if (reviewCover.length) reviewHeights(blds, heightReviewNeighbors(bv.buildings, P, reviewCandidates), reviewCover);
  mark('bld');

  // 6) 樹
  progress('樹', 0.85);
  // Outside canopy coverage only. Missing tiles inside the measured region
  // must not silently turn into synthetic trees.
  const forestCover=!covered && cover?.samples.includes(10) ? cover : null;
  const { trees: rawTrees, stats: treeStats } = can || forestCover ? buildTrees(o, P, half, can, blds, os.roads, os.land, clipRing, forestCover, water, landscape) : { trees: new Float32Array(0), stats: {} };
  const trees = clearTrailTrees(rawTrees, trails);
  treeStats.dropped_on_trails = (rawTrees.length - trees.length) / 3;
  mark('trees');

  // 7) meta
  const inner = []; for (let r = pad; r < n - pad; r++) for (let c = pad; c < n - pad; c++) inner.push([demA[r * n + c], r - pad, c - pad]);
  let mx = inner[0], mn = inner[0]; for (const v of inner) { if (v[0] > mx[0]) mx = v; if (v[0] < mn[0]) mn = v; }
  const lows = [mn[0], ...water.map((w) => w.bottom)];
  const zmin = Math.min(...lows), zmax = mx[0];
  const base_m = sea || zmin < 60 ? 0 : Math.floor((zmin - 30) / 10) * 10;
  const relief = Math.max(30, zmax - Math.min(zmin, sea ? Math.max(zmin, 0) : zmin));
  const maxBldH = blds.reduce((m, b) => Math.max(m, b.h || 0), 0);
  // 平地卻含超高層大樓（如高雄 85 大樓、臺北盆地市心）時收斂建議垂直誇大，避免摩天大樓被拉成細長針
  const maxExag = (relief < 70 && maxBldH >= 180) ? 1.4 : (relief < 70 && maxBldH >= 80) ? 1.8 : 3.0;
  const suggest = round(Math.min(maxExag, Math.max(1.2, 320 / relief)), 1);
  const bsrc = buildingSources(blds, env.rules);
  const estimates = [bsrc.estimate, '樹冠大小為示意'];
  if(cover?.water)estimates.push('約 10 m 水岸推估，依 WorldCover 2021'+(cover.water.recent?' 與 Sentinel-2 2025 晴空影像':'')+'輔助，非即時水位');
  if (lowlandCells) estimates.push('沿海養殖低地 '+lowlandCells+' 格以示意地表隔開海面，非實測高程');
  if (sea) estimates.push('海底：有效負高程保留；缺值與近岸水面以下補坡為推估（見 sea.method）');
  if (water.length) estimates.push('湖、池、河的水位與池底深度（推估，見 water.json 各塊 est）');
  if (elevated.length) estimates.push(`高架高度（每層車道 ${o.elev_road_m} m／人行 ${o.elev_foot_m} m；跨水橋車道 4 m／人行 2.5 m，推估）`);
  if (Object.keys(nameWidths).some((k) => !k.startsWith('_'))) estimates.push('主幹道路幅（路名覆寫表，估計值）');
  if (splits.length) estimates.push('101 塔樓竹節比例（依外觀推估）');
  if (tanks.length) estimates.push('頂樓水塔與加蓋（依規則隨機擺放的示意）');
  const missing = [];
  if (!extra) missing.push('地景補充圖磚未載入');
  if (landscape.skipped) missing.push('部分地景輪廓無法裁切');
  if (!trails) missing.push('步道圖磚載入失敗，未生成步道');
  // 高程幾乎全是整數＝這裡只有 GEBCO（全球海底地形，約 450 m 一格），不是 20 m DTM（例如馬祖）
  const coarse = dem.coarse && !dem.relief;
  if(dem.relief)estimates.push('離島地形以約 30 m 高程和 OSM 岸線補足，近岸水深為推估');
  if (dem.island) estimates.push('龜山島近岸缺深度處以離岸緩坡補足，海床僅供視覺參考');
  if (coarse) missing.push('這裡沒有 20 m 數值地形，地形只有全球海底地形 GEBCO 的粗略高度（約 450 m 一格），山形會很平滑');
  if(forestCover && trees.length){
    estimates.push('無樹冠實測的區域依 ESA WorldCover 2021 連續林地推估樹群，位置與樹高為示意');
    missing.push('此處沒有本島樹冠高度資料，林相為推估');
    treeStats.estimated=true;
  }else if (!coveredAll) {
    if (blds.length) missing.push('這裡不在本島樹冠資料範圍內（沒有樹冠；建物由 Overture 開放圖資／官方門牌坐標整合生成）');
    else missing.push(covered ? '方框有一部分在建物與樹冠資料範圍外，那部分沒有畫建物和樹，不代表沒有' : '這裡不在建物與樹冠資料範圍內，模型只有地形、道路與水體');
  }
  const bld = blds.map(({ _g, ...b }) => b);
  const meta = {
    pondPlain: { area: Math.round(plainArea), lowlandCells },
    satellite: cover ? auditSites(cover,blds,landscape) : null,
    name: o.name || `p${lat.toFixed(4)}n${lon.toFixed(4)}e${Math.round(size)}`,
    title: o.title || `${lat.toFixed(4)}°N ${lon.toFixed(4)}°E`,
    center: { lon, lat }, size_m: size,
    clip: clipRing ? { kind: clipKind, ring: clipRing.map(([x, y]) => [round(x, 1), round(y, 1)]) } : null,
    crs: `+proj=tmerc +lat_0=${lat} +lon_0=${lon} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs`,
    generator: 'browser',
    height: {
      file: 'height.f32', dtype: 'float32-le', res_m: res, pad_cells: pad, n, extent_m: ext,
      min_m: round(mn[0], 2), max_m: round(mx[0], 2),
      peak: { x: round(-half + mx[2] * res), y: round(half - mx[1] * res), z: round(mx[0], 2) },
      low: { x: round(-half + mn[2] * res), y: round(half - mn[1] * res), z: round(mn[0], 2) }, nodata_filled_cells: nodata,
      source: dem.relief ? 'Skadi 30 m＋OSM 島界＋GEBCO 2025（近岸推估）' : dem.island ? '龜山島 SRTM 30 m＋OSM 島界＋GEBCO 2025（近岸推估）' : coarse ? '只有 GEBCO' : '內政部 20 m DTM＋GEBCO',
    },
    buildings: { file: 'buildings.json', count: bld.length, tile_pieces_in: nPieces, tower_splits: splits, part_splits: partSplits, holes: holeStat && { ...holeStat, rule: 'web/build-rules.json building_holes' }, by_src: bsrc.by_src, covered: coveredAll ? true : covered ? 'partial' : false },
    trees: { file: 'trees.f32', count: trees.length / 3, ...treeStats },
    features: {
      file: 'features.json', streetlights: lamps.length, elevated_pieces: elevated.length, landmark_bridges: landmarkBridges.map((b) => b.name), water_tanks: tanks.length, roof_additions: adds.length, ...lmStats,
      temple_names: [...new Set(bld.filter((b) => b.t).map((b) => b.t))].sort(),
    },
    poi: { count: pois.length, matched_buildings: poiStats.matched, by_cat: poiStats.by_cat },
    osm: { roads_file: os.roads.length ? 'roads.json' : null, landuse_file: os.roads.length ? 'landuse.json' : null, roads: os.roads.length, pbf_date: '2026-06-22', ...os.stats },
    base_m, suggest_exag: suggest, relief_m: round(relief, 1),
    sea: sea ? {
      satellite_shore_cells: reference?.added || 0,
      coastline_estimated_cells: sea.corrected, level_m: 0, cells: sea.cells, area_km2: sea.area_km2, max_depth_m: sea.max_depth_m,
      negative_elevation_cells: sea.negative_elevation_cells,
      nearshore_slope_cells: sea.nearshore_slope_cells,
      missing_slope_cells: sea.missing_slope_cells,
      method: sea.method,
    } : null,
    region_defaults: region?.name || null,
    estimates, missing,
    water: { file: water.length ? 'water.json' : null, count: water.length, names: [...new Set(water.map((w) => w.name).filter(Boolean))].sort() },
    checks: [],
    sources: {
      dem: dem.relief ? {label:'Mapzen Skadi 30 m、OSM 島界、GEBCO 2025',license:'Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration. © OpenStreetMap contributors (ODbL) / GEBCO'} : dem.island ? { label: '龜山島 SRTM 30 m＋OSM 島界＋GEBCO 2025', license: 'USGS SRTM／© OpenStreetMap contributors（ODbL）／GEBCO' } : { label: '內政部 20 m 數值地形模型（DTM）2024＋GEBCO 2025', license: '政府資料開放授權條款第 1 版／GEBCO' },
      buildings: bsrc.hasGba ? { label: 'GlobalBuildingAtlas（TUM）建物高度與補底', license: 'CC BY-NC 4.0（GBA，非商用）' } : null,
      ...(bsrc.hasOverture ? { buildings_overture: { label: 'Overture Maps Buildings 2026-11（OSM＋Shi et al. 精細輪廓）', license: 'ODbL（© OpenStreetMap contributors）／CC BY 4.0（Shi et al. 2023）' } } : {}),
      ...(bsrc.hasPermit ? { buildings_permit: { label: '臺北市建築執照套繪圖（樓層校準）', license: '政府資料開放授權條款第 1 版' } } : {}),
      ...(bsrc.hasAddr ? { buildings_addr: { label: '各縣市政府門牌位置坐標開放資料（樓層校準、糊塊切分與空白聚落補齊）', license: '政府資料開放授權條款第 1 版' } } : {}),
      ...Object.fromEntries(Object.entries(bsrc.official).map(([k, v]) => [`buildings_${k}`, v])),
      canopy: treeStats.estimated ? {label:'ESA WorldCover 2021 林地示意，無實測樹高',license:'CC BY 4.0'} : { label: 'Meta × WRI Global Canopy Height Map v2', license: 'CC BY 4.0（Tolan et al. 2024）' },
      ...(cover?.water?.recent ? { optical: {label:'Sentinel-2 L2A · 西部部分地區水岸推估',license:'Contains modified Copernicus Sentinel data (2025)'} } : {}),
      ...(cover ? { worldcover: {label:'ESA WorldCover 2021 v200 · 約 23 m 分類輔助，非即時影像',license:'CC BY 4.0 · Contains modified Copernicus Sentinel data (2021)'} } : {}),
      osm: { label: 'OpenStreetMap 道路、地面分區、水體、building:part', license: 'ODbL（© OpenStreetMap contributors）' },
      ...(lamps.length ? { streetlights: lampSource } : {}),
      poi: poiStats.matched ? { label: '迷你台灣開放資料（校地、醫療、軌道站點、運動場館）＋OpenStreetMap POI', license: '政府資料開放授權條款第 1 版／ODbL' } : null,
    },
    built: new Date().toISOString().slice(0, 10),
    timing_ms: { download: Math.round(dlMs), total: 0, bytes: netStats.bytes, requests: netStats.requests },
    args: { ...o, road_name_widths: undefined },
  };
  meta.timing_ms.total = Math.round(performance.now() - t0);
  meta.timing_ms.compute = meta.timing_ms.total - meta.timing_ms.download;
  meta.build_seconds = round(meta.timing_ms.total / 1000, 1);
  progress('完成', 1);
  return {
    meta, trails, landscape, marine:reference?.marine, cover, height: demA.buffer, buildings: bld, trees: trees.buffer,
    water: water.map(({ _g, ...w }) => w), roads: os.roads.map(({ _g, _way, ...r }) => r), landuse: os.land.map(({ _g, ...l }) => l),
    features: { elevated, tanks, lamps, bridges: landmarkBridges },
    pois,
  };
}

// ---------- 海 ----------
// Buffer mapped buildings and roads by at least half a DEM cell before extending the sea.
function beachReference(grid,zones,buildings,roads,P,res) {
  const occupied=new Grid(60);
  for(const [map,convert,margin] of [[buildings,geoPolys,res],[roads,geoLines,res+5]]){
    for(const pieces of map.values()) for(const piece of pieces){
      for(const shape of convert(piece.geometry,P)){
        const [a,b,c,d]=bbox(convert===geoLines?[shape]:shape);
        const box=[a-margin,b-margin,c+margin,d+margin];
        occupied.insert(box,{box,line:convert===geoLines?shape:null,margin});
      }
    }
  }
  return {grid,zones,added:0,protectedAt(x,y,precise=false){
    for(const {box:[a,b,c,d],line,margin} of occupied.query([x,y,x,y])){
      if(x<a || x>c || y<b || y>d)continue;
      if(!precise)return true;
      // For coast already confirmed by an independent seaward polygon, keep
      // half a DEM cell around obstacles plus the road's half-width.
      const buffer=margin-res/2;
      if(x<a+res/2 || x>c-res/2 || y<b+res/2 || y>d-res/2)continue;
      if(!line)return true;
      // A diagonal coastal road's bounding box can include open sea.
      for(let j=1;j<line.length;j++)if(distSeg(x,y,...line[j-1],...line[j])<=buffer)return true;
    }
    return false;
  }};
}

function buildSea(o, dem, n, pad, res, offshore, reference) {
  // 只用可觀測的低高程確認海域。不能讓缺值把內陸低窪地和框外海連起來。
  const low = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) low[i] = Number.isFinite(dem[i]) && dem[i] <= o.sea_level_m ? 1 : 0;
  // 外圈資料缺失常是海圖磚邊界；只把它當作「相鄰有效負高程」的海域佐證。
  const edgeNodata = new Uint8Array(n * n); const edgeQ = new Int32Array(n * n); let eh = 0, et = 0;
  for (let i = 0; i < n * n; i++) {
    const r = (i / n) | 0, c = i % n;
    if ((r === 0 || c === 0 || r === n - 1 || c === n - 1) && Number.isNaN(dem[i])) { edgeNodata[i] = 1; edgeQ[et++] = i; }
  }
  while (eh < et) {
    const i = edgeQ[eh++], r = (i / n) | 0, c = i % n;
    for (const j of [c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1, r > 0 ? i - n : -1, r < n - 1 ? i + n : -1])
      if (j >= 0 && !edgeNodata[j] && Number.isNaN(dem[j])) { edgeNodata[j] = 1; edgeQ[et++] = j; }
  }
  // 4 連通標記（同 scipy.ndimage.label 預設）；僅保留碰到方框邊的觀測低地。
  const lab = new Int32Array(n * n); let L = 0; const keep = new Set(); const q = new Int32Array(n * n);
  for (let s = 0; s < n * n; s++) {
    if (!low[s] || lab[s]) continue;
    L++; let h = 0, t = 0; q[t++] = s; lab[s] = L; let edge = false, edgeMissing = false, negative = false;
    while (h < t) {
      const i = q[h++], r = (i / n) | 0, c = i % n;
      if (r === 0 || c === 0 || r === n - 1 || c === n - 1) edge = true;
      if (dem[i] < 0) negative = true;
      for (const j of [c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1, r > 0 ? i - n : -1, r < n - 1 ? i + n : -1]) {
        if (j >= 0 && edgeNodata[j]) edgeMissing = true;
        if (j >= 0 && low[j] && !lab[j]) { lab[j] = L; q[t++] = j; }
      }
    }
    if (edge || (negative && edgeMissing)) keep.add(L);
  }
  const sea = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) if (lab[i] && keep.has(lab[i])) sea[i] = 1;
  // 只有已確認的海可以帶入相鄰缺值；缺值本身不是海的證據。
  let h = 0, t = 0;
  for (let i = 0; i < n * n; i++) if (sea[i]) q[t++] = i;
  while (h < t) {
    const i = q[h++], r = (i / n) | 0, c = i % n;
    for (const j of [c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1, r > 0 ? i - n : -1, r < n - 1 ? i + n : -1])
      if (j >= 0 && !sea[j] && Number.isNaN(dem[j])) { sea[j] = 1; q[t++] = j; }
  }
  // 上述補入的缺值也需計入選框內面積。
  let innerCnt = 0;
  for (let r = pad; r < n - pad; r++) for (let c = pad; c < n - pad; c++) innerCnt += sea[r * n + c];
  // Supplemental sea can meet a mapped harbour, but cannot replace its
  // finer shoreline just because most DEM centres now fall below water.
  const observedMask=reference?.marine?.length ? sea.slice() : sea;
  const seeds=offshoreSeeds(sea,dem,n,res,reference);
  if (innerCnt+seeds < 50) return null;
  if(reference)reference.added+=seeds;
  const corrected = seeds+extendBeachSea(sea,dem,n,res,offshore,reference);
  innerCnt += corrected;
  const dist = edt(sea, n);
  let maxD = 0, observed = 0, nearshore = 0, missing = 0;
  for (let i = 0; i < n * n; i++) if (sea[i]) {
    const g = dem[i];
    // 有效負高程包含插值與來源推估，保留原值，不再以斜坡限深。
    const observedDepth = Number.isFinite(g) && g < 0;
    // 有值的 0 m 附近只能補成淺灘，不能隨離岸距離無限加深。
    const depth = observedDepth ? -g : Number.isNaN(g) ? 1.5 + dist[i] * res * 0.04 : 1.5;
    const r = (i / n) | 0, c = i % n, inner = r >= pad && r < n - pad && c >= pad && c < n - pad;
    if (inner && observedDepth) observed++;
    else if (inner && Number.isNaN(g)) missing++;
    else if (inner) nearshore++;
    dem[i] = -depth; if (inner) maxD = Math.max(maxD, depth);
  }
  return {
    corrected, mask: sea, observedMask, cells: innerCnt, area_km2: round((innerCnt * res * res) / 1e6, 3), max_depth_m: round(maxD, 1),
    negative_elevation_cells: observed, nearshore_slope_cells: nearshore, missing_slope_cells: missing,
    method: `觀測到 ≤${o.sea_level_m} m 且連到方框邊的格網＝海；相鄰外框缺值只在區塊含有效負高程時佐證海域。有效負高程保留，0 m 近岸固定補為 −1.5 m，相鄰缺值以 1.5 m＋0.04×離岸距離補坡（推估）。統計只計選框內格網。${corrected ? "依 OSM 海岸線及衛星水面或相連海面推估淺灘 "+corrected+" 格。" : ""}`,
  };
}
// 歐氏距離轉換（到最近的 0 格，單位＝格；Felzenszwalb）
function edt(mask, n) {
  const INF = 1e20, f = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) f[i] = mask[i] ? INF : 0;
  const d1 = (src, len) => {
    const d = new Float64Array(len), v = new Int32Array(len), z = new Float64Array(len + 1); let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s;
      do { const p = v[k]; s = (src[q] + q * q - (src[p] + p * p)) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0);
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + src[v[k]]; }
    return d;
  };
  const col = new Float64Array(n);
  for (let c = 0; c < n; c++) { for (let r = 0; r < n; r++) col[r] = f[r * n + c]; const d = d1(col, n); for (let r = 0; r < n; r++) f[r * n + c] = d[r]; }
  for (let r = 0; r < n; r++) { const d = d1(f.subarray(r * n, r * n + n), n); for (let c = 0; c < n; c++) f[r * n + c] = d[c]; }
  return f.map(Math.sqrt);
}
function fillNearest(a, n) {
  const q = []; const seen = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) if (!Number.isNaN(a[i])) { q.push(i); seen[i] = 1; }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], r = (i / n) | 0, c = i % n;
    for (const j of [c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1, r > 0 ? i - n : -1, r < n - 1 ? i + n : -1])
      if (j >= 0 && !seen[j]) { seen[j] = 1; a[j] = a[i]; q.push(j); }
  }
}

// ---------- 水 ----------
function heightReviewNeighbors(bmap, P, candidates) {
  if (!candidates.length) return [];
  const windows = new Grid(200);
  for (const b of candidates) {
    const [x, y] = centroid(b._g);
    windows.insert([x - 200, y - 200, x + 200, y + 200], true);
  }
  const out = [];
  for (const f of byId(bmap, 'line')) {
    const h = Number(f.properties?.h);
    if (!(h > 0)) continue;
    for (const g of geoPolys(f.geometry, P)) {
      const c = centroid(g);
      if (windows.query([c[0], c[1], c[0], c[1]]).size)
        out.push({ id: f.id, h, _reviewCenter: c });
    }
  }
  return out;
}

// 高度核閱只採明確池塘／農業用地；保留原始圖磚幾何，避免選框邊緣把 200m 覆蓋率截斷。
function heightReviewCover(osm, P) {
  const out = [];
  const pond = new Set(['pond', 'fishpond', 'aquaculture']);
  const farm = new Set(['farmland', 'farm', 'orchard', 'vineyard', 'plant_nursery', 'greenhouse_horticulture', 'allotments', 'aquaculture']);
  for (const f of byId(osm.water, 'poly')) {
    const p = f.properties || {};
    if (!pond.has(p.water) && !pond.has(p.landuse)) continue;
    out.push(...(f.merge || [f.geometry]).flatMap((g) => geoPolys(g, P)));
  }
  for (const f of byId(osm.landuse, 'poly')) {
    const p = f.properties || {};
    if (!farm.has(p.landuse)) continue;
    out.push(...(f.merge || [f.geometry]).flatMap((g) => geoPolys(g, P)));
  }
  return out;
}

function buildWater(o, P, half, wmap, demRaw, n, ext, res, sea, sampleBil, clipPoly = null) {
  const clip = clipPoly || boxPoly(half)[0];
  const srcs = [];
  for (const f of byId(wmap, 'poly')) {
    const p = f.properties;
    const geoms = f.merge || [f.geometry];
    let polys = union(geoms.flatMap((g) => geoPolys(g, P)));
    polys = intersect(polys, clip);
    if (!polys.length) continue;
    const kind = p.src === 'osm' ? (p.water || p.natural || p.landuse) : (p.water || p.natural);
    srcs.push({ polys, name: p.name || null, kind: kind || null });
  }
  if (!srcs.length) return [];
  const merged = union(srcs.flatMap((s) => s.polys));
  const out = [];
  for (let poly of merged) {
    if (polyArea(poly) < o.min_water_area) continue;
    poly = simplifyPoly(poly, 0.5); if (!poly) continue;
    const [x0, y0, x1, y1] = bbox(poly);
    const inside = [];
    for (let r = 0; r < n; r++) { const y = ext - r * res; if (y < y0 || y > y1) continue;
      for (let c = 0; c < n; c++) { const x = -ext + c * res; if (x >= x0 && x <= x1 && inRing(x, y, poly[0])) inside.push(r * n + c); } }
    if (sea && inside.length && inside.reduce((t, i) => t + sea.observedMask[i], 0) / inside.length > 0.94) continue;
    const vals = inside.map((i) => demRaw[i]).filter((v) => !Number.isNaN(v));
    let level, how;
    if (vals.length >= 4) { level = median(vals); how = '框內 DTM 中位數'; }
    else {
      const z0 = Float32Array.from(demRaw, (v) => (Number.isNaN(v) ? 0 : v));
      level = median(poly[0].map(([x, y]) => sampleBil(z0, x, y))) - 0.3; how = '邊界 DTM 中位數 −0.3 m';
    }
    // 名稱與種類：取重疊面積最大的來源
    let best = [0, null, null];
    const pb = bbox(poly);
    for (const s of srcs) {
      const sb = bbox(s.polys.flatMap((q) => q));
      if (sb[0] > pb[2] || sb[2] < pb[0] || sb[1] > pb[3] || sb[3] < pb[1]) continue;
      const a = intersect(s.polys, poly[0]).reduce((t, q) => t + polyArea(q), 0);
      if (a > best[0]) best = [a, s.name, s.kind];
    }
    const area = polyArea(poly);
    const river = RIVER.has(best[2]);
    const depth = Math.min(Math.max((river ? 0.004 : 0.03) * Math.sqrt(area), 1.5), river ? 8 : 25);
    if (sea && inside.some((i) => sea.mask[i]) && level < 3) { level = 0; how = '接海的感潮水面＝海平面 0 m'; }
    out.push({ name: best[1], kind: best[2], area: Math.round(area), level: round(level, 2), bottom: round(level - depth, 2),
      est: `水位＝${how}；池底平底、深 ${depth.toFixed(1)} m（推估）`, rings: ringsOut(poly), _g: poly });
  }
  return out;
}
function makeOverWater(water, sea, n, ext, res) {
  const g = new Grid(50); water.forEach((w) => g.insert(bbox(w._g), w._g));
  return (pts) => {
    const L = lineLength(pts);
    if (L < 1 || (!water.length && !sea)) return 0;
    const k = Math.max(2, Math.floor(L / 5) + 1); let hit = 0;
    for (let i = 0; i < k; i++) {
      const [x, y] = interpolate(pts, (L * i) / (k - 1));
      let h = false;
      for (const w of g.query([x, y, x, y])) if (inPoly(x, y, w)) { h = true; break; }
      if (!h && sea) { const c = Math.round((x + ext) / res), r = Math.round((ext - y) / res); h = r >= 0 && r < n && c >= 0 && c < n && !!sea.mask[r * n + c]; }
      hit += h;
    }
    return hit / k;
  };
}

// ---------- OSM ----------
// Concourses and stairs below street level; the road tiles do not carry their level tags.
const BURIED = new Set();
buriedWays.reduce((id, d) => (BURIED.add(id + d), id + d), 0);
function roadWidth(hw, t, nameWidths, name) {
  const base0 = hw.replace('_link', '');
  const oneway = t.oneway === 'yes' && ['trunk', 'primary', 'secondary', 'tertiary'].includes(base0);
  if (name) for (const [k, v] of Object.entries(nameWidths)) {
    if (!k.startsWith('_') && name.startsWith(k) && /^([一二三四五六七八九十]+段)?$/.test(name.slice(k.length))) return [oneway ? v * 0.5 : v, 'name'];
  }
  const wv = parseFloat(String(t.width ?? '').replace('m', '').trim());
  if (Number.isFinite(wv) && wv >= 1 && wv <= 80 && /^\s*[0-9.]+\s*m?\s*$/.test(String(t.width))) return [wv, 'width'];
  if (/^\d+$/.test(String(t.lanes ?? ''))) return [parseInt(t.lanes) * 3.3 + 2, 'lanes'];
  let b = ROAD_WIDTHS[hw] ?? ROAD_WIDTHS[base0 + '_link'] ?? 4;
  if (oneway) b *= 0.6;
  return [b, 'class'];
}
function isElevated(hw, t, name, length) {
  if (t.bridge === 'boardwalk') return false;
  if (['motorway', 'trunk', 'primary', 'secondary', 'tertiary'].includes(hw.replace('_link', ''))) return true;
  if (['footway', 'path', 'cycleway', 'pedestrian', 'steps'].includes(hw))
    return !!(name && ['空橋', '天橋', '陸橋', '彩虹橋'].some((k) => name.includes(k))) || length >= 30;
  return false;
}
function buildOSM(o, P, half, osm, nameWidths, overWater, clipRing = null, clipPoly = null) {
  const roads = [], bridges = [], groundNodes = [];
  const stats = { by_class: {}, skipped_tunnel: 0, skipped_sidewalk: 0, bridges_draped: 0, width_from: {} };
  for (const f of byId(osm.roads, 'line')) {
    const t = f.properties, hw = t.highway;
    if (!hw || ROAD_SKIP.has(hw) || t.indoor === 'yes' || t.area === 'yes') continue;
    if (['yes', 'building_passage', 'culvert'].includes(t.tunnel) || t.location === 'underground') { stats.skipped_tunnel++; continue; }
    if (TRAIL.has(hw) && BURIED.has(f.id / 2)) { stats.skipped_tunnel++; continue; }
    if (!(hw in ROAD_WIDTHS) && !(hw.replace('_link', '') in ROAD_WIDTHS)) continue;
    if (hw === 'footway' && ['sidewalk', 'crossing'].includes(t.footway)) { stats.skipped_sidewalk++; continue; }
    for (const full of geoLines(f.geometry, P)) {
      const pieces = clipRing ? clipLineToRing(full, clipRing) : clipLine(full, half);
      if (!pieces.length) continue;
      const name = t.name || null;
      const [w, src] = roadWidth(hw, t, nameWidths, name);
      const tags = { oneway:t.oneway, lanes:/^[1-9]\d?$/.test(t.lanes) ? +t.lanes : undefined, layer:t.layer };
      const bridge = t.bridge != null && t.bridge !== 'no';
      const fullLen = lineLength(full);
      if (bridge && isElevated(hw, t, name, fullLen)) {
        for (const ln of pieces) if (lineLength(ln) >= 2) bridges.push({ ...tags, c: hw, w: round(w), name, height_tag: t.height ?? null, pts: ln });
        continue;
      }
      if (bridge && t.bridge !== 'boardwalk' && overWater(full) >= 0.3) {
        for (const ln of pieces) if (lineLength(ln) >= 2) bridges.push({ ...tags, c: hw, w: round(w), name, height_tag: null, pts: ln, over_water: true });
        stats.bridges_over_water = (stats.bridges_over_water || 0) + 1;
        continue;
      }
      stats.bridges_draped += bridge ? 1 : 0;
      for (const ln of pieces) groundNodes.push(...ln);
      for (const ln0 of pieces) {
        if (lineLength(ln0) < 1) continue;
        const ln = simplifyLine(ln0, 0.5);
        roads.push({ ...tags, _way: TRAIL.has(hw) ? `way/${f.id / 2}` : null, c: hw, w: round(w), b: bridge ? 1 : 0, name, pts: ln.map(([x, y]) => [round(x), round(y)]), _g: ln });
        stats.by_class[hw] = (stats.by_class[hw] || 0) + 1;
        stats.width_from[src] = (stats.width_from[src] || 0) + 1;
      }
    }
  }
  const clip = clipPoly || boxPoly(half)[0];
  const land = [], parts = [], temples = [];
  for (const f of byId(osm.building_part, 'poly')) {
    const t = f.properties;
    let h = parseFloat(String(t.height ?? '').replace('m', '').trim()); if (!Number.isFinite(h)) h = null;
    parts.push({ h, name: t.name || null, polys: union((f.merge || [f.geometry]).flatMap((g) => geoPolys(g, P))) });
  }
  for (const f of byId(osm.temples, 'poly')) {
    const polys = union((f.merge || [f.geometry]).flatMap((g) => geoPolys(g, P)));
    if (intersect(polys, clip).length) temples.push({ name: f.properties.name || null, religion: f.properties.religion || null, polys });
  }
  for (const f of byId(osm.landuse, 'poly')) {
    const t = f.properties;
    const kinds = [t.leisure, t.landuse, t.natural, t.amenity, t.highway, t.place];
    const c = kinds.some((k) => k && GREEN.has(k)) ? 'green' : kinds.some((k) => k && PAVED.has(k)) ? 'paved' : null;
    if (!c) continue;
    const polys = intersect(union((f.merge || [f.geometry]).flatMap((g) => geoPolys(g, P))), clip);
    for (let q of polys) {
      if (polyArea(q) < 20) continue;
      q = simplifyPoly(q, 0.5); if (!q) continue;
      land.push({ c, k: kinds.find(Boolean), rings: ringsOut(q), _g: q });
    }
  }
  stats.landuse = { green: land.filter((l) => l.c === 'green').length, paved: land.filter((l) => l.c === 'paved').length };
  stats.building_parts = parts.length; stats.temples_osm = temples.length;
  return { roads, land, parts, temples, bridges, groundNodes, stats };
}

// ---------- 建物 ----------
// 建物小破洞：規則與 Python drop_small_holes 相同（web/build-rules.json）
function dropSmallHoles(q, rule, stat) {
  if (q.length === 1) return q;
  const keep = q.slice(1).filter((h) => {
    const a = Math.abs(polyArea([h]));
    const drop = a < rule.min_area_m2 || (h.length <= rule.few_vertices_max && a < rule.few_vertices_area_m2);
    stat[drop ? 'holes_removed' : 'holes_kept']++;
    return !drop;
  });
  return [q[0], ...keep];
}
// 模型裡建物的來源統計與說明文字（Python 01_build_pack.py building_sources 同一套）
function buildingSources(blds, rules) {
  const by = {};
  for (const b of blds) { const k = b.src || '?'; by[k] = (by[k] || 0) + 1; }
  const R = Object.fromEntries(Object.entries(rules.official_buildings || {}).filter(([k]) => !k.startsWith('_')));
  const official = {}, parts = [];
  let rest = 0, hasOverture = false, hasGba = false, hasPermit = false, hasAddr = false, ovEst = 0, addrSynth = 0, addrFloor = 0;
  const keys = Object.keys(by).sort();
  for (const k of keys) {
    const key = k.endsWith('_est') ? k.slice(0, -4) : k;
    if (R[key]) official[key] = { label: R[key].label, license: R[key].license };
    else if (k !== 'roof_add') {
      rest += by[k];
      if (k === 'v4_permit' || k === 'exp_permit') { hasPermit = true; hasOverture = true; }
      else if (k === 'v4_addr_h' || k === 'exp_addr_h') { hasAddr = true; hasOverture = true; addrFloor += by[k]; }
      else if (k === 'v4_voro' || k === 'exp_voro') { hasAddr = true; hasGba = true; }
      else if (k === 'v4_addr' || k === 'exp_addr') { hasAddr = true; addrSynth += by[k]; }
      else if (k.startsWith('ov_')) {
        hasOverture = true;
        if (k.endsWith('_gba')) hasGba = true;
        if (k === 'ov_est') ovEst += by[k];
      } else {
        hasGba = true;
      }
    }
  }
  for (const key of Object.keys(official)) {
    const r = R[key], nEst = by[`${key}_est`] || 0;
    parts.push(`${r.region}官方建物＝地上樓層 × ${r.floor_m} m` + (nEst ? `，樓層缺值的 ${nEst} 棟依房屋型態給預設樓層` : ''));
  }
  if (hasPermit) parts.push('臺北市建照套繪真實樓層 × 3.2 m');
  if (addrFloor) parts.push(`門牌最高樓層校準 ${addrFloor} 棟`);
  if (hasOverture) {
    parts.push('Overture 精細輪廓（OSM 實標高度優先，其餘由 GBA 空間回填' + (ovEst ? `，無對應 ${ovEst} 棟依型態與面積保底` : '') + '）');
  } else if (rest && !addrSynth) {
    parts.push('其餘為 GBA 推估值與 OSM 標註混合');
  }
  if (addrSynth) parts.push(`門牌坐標對齊道路生成示意街屋 ${addrSynth} 棟`);
  const estimate = '建物高度（' + (parts.length ? parts.join('；') : 'GBA 推估值與 OSM 標註混合') + '）';
  return { by_src: Object.fromEntries(keys.map((k) => [k, by[k]])), official, rest, hasOverture, hasGba, hasPermit, hasAddr, estimate };
}
function buildBuildings(o, P, half, bmap, dem, sampleBil, rules, clipPoly = null) {
  const clip = clipPoly || boxPoly(half)[0], out = [];
  const underground = stationFootprint(P, half);
  const holes = { holes_removed: 0, holes_kept: 0 };
  let nIn = 0;
  for (const f of byId(bmap, 'line')) {
    nIn++;
    const p = f.properties;
    if (!p.h || p.h <= 0) continue;
    // 先辨識完整地下輪廓，再依使用者選區裁切。
    const polys = geoPolys(f.geometry, P).filter(poly => !underground(poly));
    if (!polys.length) continue;
    for (const q0 of intersect(polys, clip)) {
      if (polyArea(q0) < o.min_bld_area) continue;
      let q = simplifyPoly(q0, o.simplify_m); if (!q || polyArea(q) <= 0) continue;
      if (rules) q = dropSmallHoles(q, rules.building_holes, holes);
      const c = centroid(q);
      let base = Infinity;
      for (const [x, y] of [...q[0], c]) base = Math.min(base, sampleBil(dem, x, y));
      out.push({ h: round(p.h), f: p.f ?? null, src: p.src ?? null, base: round(base, 2), rings: ringsOut(q), _g: q, id: f.id });
    }
  }
  return { blds: out, n: nIn, holes };
}

// 地標表：101 塔樓拆分（OSM building:part 有高度的當裙樓，否則方形近似）
function applyLandmarks(lm, region, P, half, blds, parts, o) {
  const done = [];
  for (const L of lm.landmarks || []) {
    if (L.kind !== '101') continue;
    const [x, y] = P.fwd(L.at[0], L.at[1]);
    if (Math.abs(x) > half || Math.abs(y) > half) continue;
    const b = blds.find((b) => inPoly(x, y, b._g));
    if (!b) continue;
    const g = b._g, ga = polyArea(g);
    const ps = parts.filter((q) => q.h && !q.polys.some((pp) => inPoly(x, y, pp)) &&
      intersect(q.polys, g[0]).reduce((t, r) => t + polyArea(r), 0) > 0.6 * q.polys.reduce((t, r) => t + polyArea(r), 0));
    let tower, podiums, method;
    if (ps.length) {
      method = 'OSM building:part';
      podiums = ps.map((q) => [intersect(q.polys, g[0]), q.h, q.name]);
      const rest = difference([g], podiums.flatMap((pp) => pp[0])).filter((r) => polyArea(r) > 1);
      tower = rest.find((r) => inPoly(x, y, r)) || rest.sort((a, c) => polyArea(c) - polyArea(a))[0];
    } else {
      method = '手動近似（方形）';
      const s = L.side / 2;
      tower = intersect([g], [[x - s, y - s], [x + s, y - s], [x + s, y + s], [x - s, y + s]])[0];
      podiums = [[difference([g], [tower]), L.podium_h, null]];
    }
    if (!tower) continue;
    blds.splice(blds.indexOf(b), 1);
    blds.push({ ...b, rings: ringsOut(tower), _g: tower, split: `${L.name} 塔樓（${method}）` });
    for (const [pg, ph, pn] of podiums) for (const q of pg) if (polyArea(q) > o.min_bld_area)
      blds.push({ ...b, h: ph, f: null, rings: ringsOut(q), _g: q, split: `${L.name} 裙樓（${method}${pn ? '：' + pn : ''}）` });
    done.push({ name: L.name, id: L.id, method, orig_area_m2: Math.round(ga), orig_h: b.h, tower_area_m2: Math.round(polyArea(tower)), podium_h: podiums.map((p) => p[1]) });
  }
  return done;
}
function markLandmarks(blds, temples, lm = { landmarks: [] }, P = null, half = 1200, clipRing = null) {
  let n101 = 0, nLm = 0;
  for (const b of blds) if (b.h >= 500 && (b.split || '').includes('塔樓')) { b.lm = '101'; b.lm_name = '台北101'; b.rect = minRect(b._g); n101++; nLm++; }
  // 其他代表性建築地標（大巨蛋、高雄85、中正紀念堂、陶朱隱園、國父紀念館、北藝、歌劇院、高流…）
  if (P && lm.landmarks?.length) {
    const bg = new Grid(60);
    blds.forEach((b, i) => bg.insert(bbox(b._g), i));
    for (const L of lm.landmarks) {
      if (L.kind === '101') continue;
      const [lx, ly] = P.fwd(L.at[0], L.at[1]);
      if (Math.abs(lx) > half || Math.abs(ly) > half) continue;
      const rad = L.radius_m || 60;
      const cand = [...new Set(bg.query([lx - rad, ly - rad, lx + rad, ly + rad]))];
      let hit = cand.find((i) => !blds[i].lm && inPoly(lx, ly, blds[i]._g));
      if (hit === undefined) {
        let bestD2 = rad * rad;
        for (const i of cand) {
          if (blds[i].lm) continue;
          const c = centroid(blds[i]._g);
          const d2 = (c[0] - lx) ** 2 + (c[1] - ly) ** 2;
          if (d2 < bestD2) { bestD2 = d2; hit = i; }
        }
      }
      if (hit !== undefined) {
        const b = blds[hit];
        if (!fitsLandmark(L, b.rings, lx, ly, half, clipRing)) continue;
        if (L.site) b.lm_at = [lx, ly];
        b.lm = L.kind; b.lm_name = L.name; if (L.color) b.lm_color = L.color;
        if (L.h) b.h = L.h;
        if (L.eave) b.lm_eave = L.eave;
        if (L.parts) { b.lm_parts = L.parts; b.lm_at = [lx, ly]; }
        b.rect = minRect(b._g); nLm++;
      }
    }
  }
  if (temples.length) {
    const g = new Grid(50); temples.forEach((t, i) => t.polys.forEach((p) => g.insert(bbox(p), [i, p])));
    for (const b of blds) {
      if (b.lm) continue;
      const ba = polyArea(b._g);
      for (const [i, tpoly] of g.query(bbox(b._g))) {
        const t = temples[i], ta = t.polys.reduce((s, p) => s + polyArea(p), 0);
        const inter = intersect([b._g], tpoly).reduce((s, p) => s + polyArea(p), 0);
        if (inter >= 0.5 * Math.min(ba, ta)) { b.t = t.name || '廟'; b.rect = minRect(b._g); break; }
      }
    }
  }
  return { 101: n101, landmarks: nLm, temples: blds.filter((b) => b.t).length };
}

// 全站啟用 OSM building:part：讓百貨裙樓＋塔樓、複合大樓呈現真實階梯量體（不只 101）
function applyBuildingParts(blds, parts, o) {
  const validParts = parts.filter((p) => p.h && p.h >= 3 && p.h <= 600);
  if (!validParts.length) return 0;
  const pg = new Grid(80);
  validParts.forEach((p, idx) => p.polys.forEach((q) => {
    const a = polyArea(q);
    if (a >= 25) pg.insert(bbox(q), [idx, q, a]);
  }));
  const addList = [], removeSet = new Set();
  let splitCount = 0;
  for (let i = 0; i < blds.length; i++) {
    const b = blds[i];
    if (b.split || b.lm) continue;
    const ba = polyArea(b._g);
    if (ba < 180) continue;
    const hits = [];
    const seen = new Set();
    for (const [idx, pq, pa] of pg.query(bbox(b._g))) {
      if (seen.has(idx)) continue;
      seen.add(idx);
      const inter = intersect([pq], b._g[0]);
      const ia = inter.reduce((s, r) => s + polyArea(r), 0);
      if (ia >= 0.5 * Math.min(pa, ba) && ia >= 20) {
        hits.push({ h: validParts[idx].h, polys: inter, area: ia });
      }
    }
    if (!hits.length) continue;
    // 只有當分段帶來明顯高度差異（≥ 4 m）或至少 2 個分段時才拆，避免無謂碎片
    const hasDiff = hits.some((h) => Math.abs(h.h - b.h) >= 4);
    if (!hasDiff && hits.length < 2) continue;
    const partPolys = hits.flatMap((h) => h.polys);
    const totalCover = hits.reduce((s, h) => s + h.area, 0);
    if (totalCover < ba * 0.15) continue;
    removeSet.add(i);
    for (const h of hits) {
      for (const q of h.polys) {
        if (polyArea(q) < o.min_bld_area) continue;
        const sq = simplifyPoly(q, o.simplify_m);
        if (!sq || polyArea(sq) < o.min_bld_area) continue;
        addList.push({ ...b, h: round(h.h), rings: ringsOut(sq), _g: sq, split: 'OSM building:part' });
      }
    }
    // 補回沒被 building:part 覆蓋到的裙樓／剩餘量體
    if (totalCover < ba * 0.88) {
      const rest = difference([b._g], partPolys);
      const minH = Math.min(b.h, ...hits.map((h) => h.h));
      for (const q of rest) {
        if (polyArea(q) < 20) continue;
        const sq = simplifyPoly(q, o.simplify_m);
        if (!sq || polyArea(sq) < 20) continue;
        addList.push({ ...b, h: round(Math.min(b.h, Math.max(minH, b.h * 0.45))), rings: ringsOut(sq), _g: sq, split: 'OSM building:part 餘部' });
      }
    }
    splitCount++;
  }
  if (removeSet.size) {
    const kept = blds.filter((_, i) => !removeSet.has(i));
    blds.length = 0;
    blds.push(...kept, ...addList);
  }
  return splitCount;
}

// 臺灣代表性橋梁地標（關渡大橋、大直橋、淡江大橋、社子大橋、西螺大橋…）
function buildLandmarkBridges(lm, P, half, water, sea, clipRing = null) {
  const out = [];
  for (const br of lm.bridges || []) {
    const [fx, fy] = P.fwd(br.from[0], br.from[1]);
    const [tx, ty] = P.fwd(br.to[0], br.to[1]);
    // 至少一段在方框內
    if (Math.min(Math.abs(fx), Math.abs(tx)) > half && Math.min(Math.abs(fy), Math.abs(ty)) > half) continue;
    const N = 28, pts = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const x = fx + (tx - fx) * u, y = fy + (ty - fy) * u;
      const inside = clipRing ? inRing(x, y, clipRing) : (Math.abs(x) <= half - 2 && Math.abs(y) <= half - 2);
      if (inside) pts.push([round(x), round(y)]);
    }
    if (pts.length < 2) continue;
    // 取河面水位（感潮河段／海口為 0 m，內陸河取框內最大水體水位）
    const wz = sea ? 0 : (water.length ? Math.min(...water.map((w) => w.level ?? 0)) : 0);
    out.push({ id: br.id, name: br.name, kind: br.kind, width: br.width || 18, deck_h: br.deck_h || 12, color: br.color || null, water_z: wz, pts });
  }
  return out;
}

// 迷你台灣＋OSM 9 大類 POI 空間對位（面交集優先，點落入／容差次之）
const POI_PRIORITY = { transit: 90, med_h: 86, edu: 80, temple: 75, safety: 70, civic: 65, park: 60, comm: 55, med: 50, life: 30 };
function applyPOIs(P, half, blds, poiRaw, clipRing = null, clipPoly = null) {
  const stats = { matched: 0, by_cat: {} };
  const pois = [];
  // 先將既有廟宇標記寫入建物 poi
  const winPri = new Int16Array(blds.length);
  for (let i = 0; i < blds.length; i++) {
    if (blds[i].t) { blds[i].poi = 'temple'; blds[i].pn = blds[i].t; winPri[i] = POI_PRIORITY.temple; }
  }
  if (!poiRaw || (!poiRaw.poi_poly?.size && !poiRaw.poi_pt?.size)) {
    for (const b of blds) if (b.poi) { stats.matched++; stats.by_cat[b.poi] = (stats.by_cat[b.poi] || 0) + 1; }
    return { pois, stats };
  }

  const clip = clipPoly || boxPoly(half)[0];
  const bg = new Grid(50);
  const bCent = blds.map((b) => centroid(b._g));
  blds.forEach((b, i) => { if (b.on === undefined) bg.insert(bbox(b._g), i); });

  const assign = (i, cat, name, pri) => {
    // 代表性摩天／地標建物不被內部小診所或超商蓋成錯誤類別
    if (blds[i].lm && (cat === 'med' || cat === 'life')) return;
    if (pri <= winPri[i]) return;
    winPri[i] = pri;
    blds[i].poi = cat;
    if (name) blds[i].pn = name;
  };
  // 先依已知建築地標性質預設語意分類
  const LM_CAT = {
    cks: 'civic', swept_roof: 'civic', presidential: 'civic', classical_dome: 'civic',
    tnam1: 'civic', tnam2: 'civic', opera: 'civic', tpac: 'civic', hex_cluster: 'civic', wave_roof: 'civic', banyan: 'civic', tent: 'park', stand: 'park', bowl: 'park', parts: 'civic', compound: 'civic', rampart: 'civic', pagoda: 'civic', buddha: 'civic',
    station_gable: 'transit', dome: 'park', palace: 'comm',
  };
  for (let i = 0; i < blds.length; i++) {
    const lc = blds[i].lm && LM_CAT[blds[i].lm];
    if (lc) { blds[i].poi = lc; blds[i].pn = blds[i].lm_name; winPri[i] = 88; }
  }

  // 1) 面狀 POI（校地、醫院院區、大型商業／公部門園區、運動場館）：落入面內的所有建物整區著色
  for (const f of byId(poiRaw.poi_poly, 'poly')) {
    const p = f.properties || {};
    const cat = p.cat;
    if (!cat) continue;
    const pri = POI_PRIORITY[p.sub === 'hospital' ? 'med_h' : cat] || 50;
    const geoms = f.merge || [f.geometry];
    const polys = intersect(union(geoms.flatMap((g) => geoPolys(g, P))), clip);
    for (const q of polys) {
      if (cat === 'transit' && isStationPOI(cat, p.name, ...P.inv(...q[0][0]))) continue;
      if (polyArea(q) < 40) continue;
      const bb = bbox(q);
      const seen = new Set();
      for (const i of bg.query(bb)) {
        if (seen.has(i)) continue;
        seen.add(i);
        const [cx, cy] = bCent[i];
        if (inPoly(cx, cy, q)) assign(i, cat, p.name || null, pri);
      }
      if (p.name && (cat === 'edu' || cat === 'med' || cat === 'transit' || cat === 'civic' || cat === 'park')) {
        const c = centroid(q);
        pois.push({ x: round(c[0]), y: round(c[1]), cat, name: p.name, imp: p.imp || 2 });
      }
    }
  }

  // 2) 點狀 POI（車站、醫療院所、學校、廟宇、百貨超商、補習班、警消防災）
  for (const f of byId(poiRaw.poi_pt, 'line')) {
    const g = f.geometry;
    if (!g) continue;
    const coords = g.type === 'Point' ? [g.coordinates] : g.type === 'MultiPoint' ? g.coordinates : [];
    const p = f.properties || {};
    const cat = p.cat;
    if (!cat) continue;
    const pri = POI_PRIORITY[p.sub === 'hospital' ? 'med_h' : cat] || 40;
    const tol = cat === 'transit' ? 32 : cat === 'med' || cat === 'safety' || cat === 'civic' ? 16 : 10;
    for (const [lo, la] of coords) {
      const [x, y] = P.fwd(lo, la);
      if (Math.abs(x) > half || Math.abs(y) > half) continue;
      if (clipRing && !inRing(x, y, clipRing)) continue;
      if (isStationPOI(cat, p.name, lo, la)) {
        if (!pois.some(p => p.underground)) pois.push({ x: round(x), y: round(y), cat, name: '捷運象山站', imp: 5, underground: true });
        continue;
      }
      if (p.name) pois.push({ x: round(x), y: round(y), cat, name: p.name, imp: p.imp || 1 });
      const seen = new Set();
      let hit = -1, bestD2 = tol * tol;
      for (const i of bg.query([x - tol, y - tol, x + tol, y + tol])) {
        if (seen.has(i)) continue;
        seen.add(i);
        if (inPoly(x, y, blds[i]._g)) { hit = i; break; }
        const d2 = (bCent[i][0] - x) ** 2 + (bCent[i][1] - y) ** 2;
        if (d2 < bestD2) { bestD2 = d2; hit = i; }
      }
      if (hit >= 0) assign(hit, cat, p.name || null, pri);
    }
  }

  for (const b of blds) {
    if (b.poi && b.on === undefined) {
      stats.matched++;
      stats.by_cat[b.poi] = (stats.by_cat[b.poi] || 0) + 1;
    }
  }
  return { pois, stats };
}

function buildElevated(o, bridges, groundNodes, blds) {
  const gg = new Grid(20); groundNodes.forEach((p) => gg.insert([p[0], p[1], p[0], p[1]], p));
  const ends = bridges.flatMap((b) => [b.pts[0], b.pts[b.pts.length - 1]]);
  const bg = new Grid(50); blds.forEach((b) => bg.insert(bbox(b._g), b._g));
  const out = [];
  for (const b of bridges) {
    const foot = TRAIL.has(b.c);
    let H, src;
    const ht = parseFloat(String(b.height_tag ?? '').replace('m', ''));
    if (b.height_tag != null && Number.isFinite(ht) && /^\s*-?[0-9.]+\s*m?\s*$/.test(String(b.height_tag))) { H = ht; src = 'height'; }
    else { const lay = /^-?\d+$/.test(String(b.layer ?? '')) ? parseInt(b.layer) : 1; H = Math.max(1, lay) * (foot ? o.elev_foot_m : o.elev_road_m); src = 'layer'; }
    let ramp = foot ? 15 : 80;
    if (b.over_water) { H = foot ? 2.5 : 4; src = 'over_water'; ramp = 0; }
    const grounded = ([x, y]) => {
      for (const p of gg.query([x - 1.5, y - 1.5, x + 1.5, y + 1.5])) if (Math.hypot(p[0] - x, p[1] - y) <= 1.5) {
        return ends.filter((e) => Math.hypot(e[0] - x, e[1] - y) < 1.5).length <= 1;
      }
      return false;
    };
    const ln = b.pts, L = lineLength(ln);
    const [g0, g1] = b.over_water ? [false, false] : [grounded(ln[0]), grounded(ln[ln.length - 1])];
    const k = Math.max(2, Math.floor(L / 4) + 1);
    const ss = Array.from({ length: k }, (_, i) => (L * i) / (k - 1));
    const pts = ss.map((t) => interpolate(ln, t));
    const hs = ss.map((t) => { let f = 1; if (g0) f = Math.min(f, t / Math.min(ramp, L / 2)); if (g1) f = Math.min(f, (L - t) / Math.min(ramp, L / 2)); return H * Math.max(0, Math.min(1, f)); });
    let run = [];
    const flush = () => { if (run.length >= 2) out.push({ c: b.c, w: b.w, name: b.name, layer:b.layer, lanes:b.lanes, oneway:b.oneway, H, src, foot: foot ? 1 : 0, pts: run }); run = []; };
    for (let i = 0; i < k - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      let inside = false;
      for (const g of bg.query([mx, my, mx, my])) if (inPoly(mx, my, g)) { inside = true; break; }
      if (inside) { flush(); continue; }
      if (!run.length) run.push([round(pts[i][0]), round(pts[i][1]), round(hs[i], 2)]);
      run.push([round(pts[i + 1][0]), round(pts[i + 1][1]), round(hs[i + 1], 2)]);
    }
    flush();
  }
  return out;
}

// 頂樓水塔與加蓋：每棟一個亂數序列（與 Python roof_rng 相同）
function buildRoofs(o, blds) {
  const adds = [], tanks = [], n0 = blds.length;
  const R1 = (v) => Math.floor(v + 0.5);
  for (let i = 0; i < n0; i++) {
    const b = blds[i], g = b._g, A = polyArea(g);
    if (b.lm || b.t || b.split || b.h > o.roof_max_h || (b.f || 0) > 7) continue;
    if (!(A >= 60 && A <= 800)) continue;
    const c = centroid(g);
    // 官方建物用原始建物編號當種子（與 Python roof_rng 相同）
    const R = mulberry32(fnv1a(`${o.seed}:${R1(c[0])}:${R1(c[1])}:${R1(b.h * 10)}`));
    let host = i, hg = g;
    if (R() < o.roof_add_p) {
      const k = 0.55 + 0.15 * R(), ang = 2 * Math.PI * R();
      const d = Math.sqrt(A) * (1 - k) * 0.45, dx = d * Math.cos(ang), dy = d * Math.sin(ang);
      const sc = g.map((r) => r.map(([x, y]) => [c[0] + (x - c[0]) * k + dx, c[1] + (y - c[1]) * k + dy]));
      let a = intersect([sc], g[0]);
      if (a.length === 1 && polyArea(a[0]) > 0) {
        const s = Math.max(0.5, 1 - 1.2 / Math.sqrt(polyArea(a[0]))), ac = centroid(a[0]);
        a = [a[0].map((r) => r.map(([x, y]) => [ac[0] + (x - ac[0]) * s, ac[1] + (y - ac[1]) * s]))];
      }
      if (a.length === 1 && polyArea(a[0]) >= 15) {
        const q = simplifyPoly(a[0], 0.3);
        if (q) {
          blds.push({ h: 3, f: 1, src: 'roof_add', base: b.base, rings: ringsOut(q), _g: q, on: i });
          adds.push(blds.length - 1); host = blds.length - 1; hg = q;
        }
      }
    }
    if (R() < o.tank_p) {
      let [x0, y0, x1, y1] = bbox(hg); x0 += 1.2; y0 += 1.2; x1 -= 1.2; y1 -= 1.2;
      if (x0 >= x1 || y0 >= y1) continue;
      for (let t = 0; t < 12; t++) {
        const x = x0 + (x1 - x0) * R(), y = y0 + (y1 - y0) * R();
        if (inPoly(x, y, hg) && distRings(x, y, [hg[0]]) >= 1.2) {
          tanks.push([round(x, 2), round(y, 2), round(0.75 + 0.25 * R(), 2), round(1.6 + 0.6 * R(), 2), host, R() < 0.3 ? 1 : 0]);
          break;
        }
      }
    }
  }
  return { adds, tanks };
}

// ---------- 樹 ----------
function buildTrees(o, P, half, can, blds, roads, land, clipRing, forestCover, water, landscape) {
  const res = o.canopy_res, ext = half, n = Math.round((2 * ext + res) / res), z = can?.z;
  const rng = mulberry32(o.seed);
  const cand = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if(forestCover){
      const x=c*res-ext,y=ext-r*res;
      if(coverAt(forestCover,x,y)!==10)continue;
      const stand=.5+.3*Math.sin(x/67+Math.sin(y/93))+.2*Math.cos(y/45-x/78);
      if(rng()<.5+.48*stand)cand.push([c,r,5+stand*6+3*rng()]);
      continue;
    }
    const [lo, la] = P.inv(-ext + c * res, ext - r * res);
    const X = lon2x(lo, z) * 256, Y = lat2y(la, z) * 256;
    const tx = Math.floor(X / 256), ty = Math.floor(Y / 256);
    const t = can.tiles.get(`${tx}/${ty}`);
    const v = t ? t[Math.floor(Y - ty * 256) * 256 + Math.floor(X - tx * 256)] : 0;
    if (v >= o.tree_min_h) cand.push([c, r, v]);
  }
  const stats = { candidates: 0, dropped_in_buildings: 0, dropped_on_roads: 0, dropped_on_paved: 0, dropped_urban_low: 0, cells_ge_min_h: cand.length };
  const bg = new Grid(40); blds.forEach((b) => bg.insert(bbox(b._g), b._g));
  const rg = new Grid(40);
  for (const r of roads) if (!TRAIL.has(r.c)) { const rad = r.w / 2 + 1, b = bbox([r._g]); rg.insert([b[0] - rad, b[1] - rad, b[2] + rad, b[3] + rad], [r._g, rad]); }
  const pg = new Grid(40), gg = new Grid(40);
  for (const l of land) (l.c === 'paved' ? pg : gg).insert(bbox(l._g), l._g);
  if(forestCover){
    for(const l of land)if(['farmland','orchard','vineyard','pitch','cemetery'].includes(l.k))pg.insert(bbox(l._g),l._g);
    for(const w of water)pg.insert(bbox(w.rings),w.rings);
    for(const f of landscape)if(f.rings && ['solar','runway','taxiway','apron','industrial','orchard','pitch','beach','sand'].includes(f.kind))pg.insert(bbox(f.rings),f.rings);
  }
  const inAny = (grid, x, y) => { for (const g of grid.query([x, y, x, y])) if (inPoly(x, y, g)) return true; return false; };
  const onRoad = (x, y) => {
    for (const [ln, rad] of rg.query([x, y, x, y])) {
      // 平頭端點（flat cap）：只算投影落在線段內的距離＋中間轉折點的距離
      for (let i = 1; i < ln.length; i++) {
        const [ax, ay] = ln[i - 1], [bx, by] = ln[i], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        const t = L2 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0;
        if (t >= 0 && t <= 1 && Math.hypot(x - ax - t * dx, y - ay - t * dy) < rad) return true;
        if (i < ln.length - 1 && Math.hypot(x - bx, y - by) < rad) return true;
      }
    }
    return false;
  };
  const nearBld = (x, y) => { for (const g of bg.query([x - 20, y - 20, x + 20, y + 20])) if (inPoly(x, y, g) || distRings(x, y, g) <= 20) return true; return false; };
  // 只微調已有樹冠訊號的落點。移位後仍需通過道路、建物與鋪面的排除測試。
  const orchards = new Grid(60);
  for (const l of land) if (l.k === 'orchard') {
    orchards.insert(bbox(l._g), {rings:l._g, rect:minRect(l._g)});
  }
  function align(x,y) {
    for (const {rings,rect} of orchards.query([x,y,x,y])) {
      if (!inPoly(x,y,rings)) continue;
      const c=Math.cos(rect.ang), s=Math.sin(rect.ang);
      const u=Math.round(((x-rect.cx)*c+(y-rect.cy)*s)/7)*7;
      const v=Math.round(((y-rect.cy)*c-(x-rect.cx)*s)/7)*7;
      const a=rect.cx+u*c-v*s, b=rect.cy+u*s+v*c;
      if (inPoly(a,b,rings)) return [a,b];
    }
    if (inAny(gg,x,y)) return [x,y];
    // 長直路段旁 3 m 內的樹依路緣排齊，保留原道路的樹列空缺。
    let best=3, result=[x,y];
    for (const [ln,rad] of rg.query([x-4,y-4,x+4,y+4])) {
      if (rad<4) continue;
      for (let i=1;i<ln.length;i++) {
        const [a,b]=ln[i-1], dx=ln[i][0]-a, dy=ln[i][1]-b, length=Math.hypot(dx,dy);
        if (length<24) continue;
        const u=((x-a)*dx+(y-b)*dy)/length, v=((y-b)*dx-(x-a)*dy)/length;
        const delta=Math.abs(v)-rad;
        if (u<4 || u>length-4 || delta<0 || delta>=best) continue;
        best=delta;
        const along=Math.round(u/8)*8, side=Math.sign(v)*(rad+1.15);
        result=[a+(dx*along-dy*side)/length,b+(dy*along+dx*side)/length];
      }
    }
    return result;
  }
  const out = [];
  for (const [c, r, h] of cand) {
    const px=-ext+c*res+(rng()-0.5)*res, py=ext-r*res+(rng()-0.5)*res;
    if (Math.max(Math.abs(px),Math.abs(py))>=half-2) continue;
    const [x,y] = forestCover ? [px,py] : align(px,py);
    if(forestCover && coverAt(forestCover,x,y)!==10)continue;
    const inBounds = clipRing
      ? (inRing(x, y, clipRing) && distToRing(x, y, clipRing) >= 3.2)
      : (Math.abs(x) < half - 2 && Math.abs(y) < half - 2);
    const keep = inBounds && rng() < o.tree_keep;
    if (!keep) continue;
    stats.candidates++;
    if (inAny(bg, x, y)) { stats.dropped_in_buildings++; continue; }
    if (onRoad(x, y)) { stats.dropped_on_roads++; continue; }
    if (inAny(pg, x, y)) { stats.dropped_on_paved++; continue; }
    if (h < o.tree_min_h_urban && !inAny(gg, x, y) && nearBld(x, y)) { stats.dropped_urban_low++; continue; }
    out.push(x, y, h);
  }
  return { trees: Float32Array.from(out), stats };
}
