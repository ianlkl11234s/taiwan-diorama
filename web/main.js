import { pave } from './forecourts.js';
import { localSites } from './places/landmark-studio/free-frame.js';
import { updateTownSky, townUniforms } from './town-sky.js';
import { previewAt } from './places/landmark-studio/edition.js';
import { createAir, airProfile, airState } from './air.js';
import { solarClock, artHour } from './solar-clock.js';
import { solarDirection } from './solar.js';
import { landscapeLabels } from './landscape-labels.js';
import { preparePlaces, dropBuried, ringMask } from './places-adapter.js';
import lmCfg from './landmarks.json';
import { buildLandscape, releaseLandscape, farmExclusions } from './landscape.js';
import { localLandscapes } from './gen/landscapes.js';
import { inlandWater, lakeDistance, softBanks, softSeabed } from './inland-water.js';
import { sceneProfile } from './scene-profile.js';
import { farmLandscape, farmPresets } from './farm-presets.js';
// 互動微縮地景模型：6 套實體模型風格＋立面微結構＋深淺水體＋移軸景深＋
// 3 種表現法（單色／我家紅塊往外擴散／迷你台灣 POI 分色與插針）＋Worker 非同步 AO 與節流烘焙。
import * as THREE from 'three';
import { contactMask, applyContact, grainShader, BEVEL_NORMAL } from './craft.js';
import { displayStand, standBase } from './studio.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { cameraFloor } from './camera-floor.js';
import { CAR_STYLES, DEFAULT_CARS } from './car-models.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  S, HeightGrid, buildSurface, terrainGeometry, groundNormalTexture, wallGeometry, buildingGeometry,
  surfaceHeight, waterGeometry, waterWallGeometry, bakeTerrainAO, cutRoads, BuildingPicker, sampleE,
  shapePrismGeometry, shapeEdgesGeometry, pointInRing, deckRise,
} from './geometry.js';
import { towerFrame, T101 } from './landmarks-geo.js';
import { ptInRing } from './shape-utils.js';
import { STYLES, THEME_GROUPS, WINDOW, MONO_PALETTE, POI_CATEGORIES, HEIGHT_RAMPS } from './styles.js';
import { shopMask, SPILL_GLSL } from './light-masks.js';
import { CLOCK_GLSL } from './shop-lighting.js';
import { arcadeFrames, poolMap, ARCADE_GLSL, POOL_GLSL } from './lighting-study.js';
import { plazaLights, localLamps, lampSource } from './plaza-lights.js';
import { coastTexture, swellTexture, strataTexture, contactShadowTexture, groundMaskTexture, streetLightTexture, withLanterns } from './textures.js';
import { tmerc, inRing, fitsLandmark } from './gen/geom.js';
import { stationFootprint, isStationPOI } from './gen/underground.js';
import { readVector, readVectorOptional } from './gen/sources.js';
import { vegetation, ridgeMist } from './vegetation.js';
import { farmDetails } from './farm-details.js';
import { riceClumps } from './rice.js';
import { createWeather } from './weather.js';
import { installSnow, snowRule, snowState, laneMap } from './snow.js';
import { readHiking, prepareTrails, clearTrailTrees } from './gen/hiking.js';
import { createHikingOverlay } from './hiking.js';
import { stationFootprints } from './gen/transit.js';
import { measure } from './analytics.js';
import { loadRailForBox, createRailOverlay } from './rail.js';
import { createCityGrowth } from './growth.js';
import tintGrid from '../data/landscape-tints.json';
import { landscapeTint } from './gen/landscape-tints.js';
import { paintDistrict } from './finishes.js';
import { ruralFinishes } from './gen/height-review.js';
import { wallFrames, FACADE_GLSL, FACADE_VERTEX, FACADE_VERTEX_MAIN } from './facades.js';
import { markFrontages, districtDetails, streetLayout, cityParts } from './xinyi.js';
import { installShadowShader, createShadowRig, fineShadowOnly } from './shadow-rig.js';
import { roofLight, keepRoof, tableBounce, lightBalance } from './light-rig.js';
import { applyTwilight, goldAmount, blueAmount } from './twilight.js';
import { createPlaque, plaqueSide } from './plaque.js';
import { canyonTexture, CANYON_GLSL } from './canyon.js';
import { survey, placeParts, vernacularLayer } from './vernacular.js';
import { BREEZE_GLSL, createAlive, LIFE_GLSL, windowRhythm, streetRhythm, cityGlow } from './alive.js';
import { planRoofs } from './lowroof.js';
import { loadSettlements, settleHouses, applyHouses, clearHouseTrees, townDetails, bindNight, roadClearance } from './settlements.js';
import { setCarSun } from './car-light.js';
import { createSkyLight, ROOM_UP } from './sky-env.js';
import { backdrop, BACKDROP_GLSL, backdropPlane, aimBackdrop } from './backdrop.js';
import { installFilm, FILM_GLSL, filmOn, sunTint, haze, untone } from './film.js';
import { loadCampuses, settleCampus, campusTrees, paintCampus } from './campuses.js';
import { fitRoads, fitDecks, clearStreets } from './road-widths.js';
import { createReplay, covers, describe, stamp } from './replay.js';
import { describeLand, curate } from './collection.js';
import { sliceLand, specimen, editions } from './terrain-art.js';
import { composeShots, parseShotRequest, fitWhole } from './compose.js';
import { createTrafficOverlay, outsideFestival } from './traffic.js';
import { exportPosterPNG, exportSTL, exportGLB, exportSpecimen, credits, triggerDownload, safeName } from './exporter.js';
import { FORMATS, writeText, inspect, widen, drawMark, included } from './print.js';

const qParams = new URLSearchParams(location.search);
// 分享僅還原展示設定，資料來源、效能偏好、下載與權限均不由網址控制。
const shot = new URLSearchParams(location.hash.slice(1));
if (qParams.has('landmark') && qParams.get('original') !== '1') {
  for (const key of [...shot.keys()]) if (!['v','cam','time','solar'].includes(key)) shot.delete(key);
}
const shared = shot.get('v') === '1';
const shareLayers = ['farmChk','forestChk','mountainChk','mistChk','coastChk','walkChk','hikingChk','railChk','tracksChk','detailsChk','roadChk','cityMotion',
  'trafficChk','treeBreeze','seaContours','seaMotion','pondMotion','coastMotion','riceWind','lmColorChk','floatChk','festiveChk'];
if (shared) {
  for (const [key, choices] of Object.entries({
    weather:['clear','cloudy','drizzle','rain','afterrain','mist','snow','snowsun'], dof:['off','lens','tilt'], glass:['0','1'],
    studio:['oak','walnut','black'], lens:['0','35','50','85'], light:['soft','side','sun'],
  })) if (choices.includes(shot.get(key))) qParams.set(key,shot.get(key));
  for (const [key,min,max] of [['time',0,1],['exag',1,3]]) {
    const n = Number(shot.get(key));
    if (shot.has(key) && n >= min && n <= max) qParams.set(key,String(n));
  }
}
// 畫面實驗開關：?lab=名稱:數值,…。只供比較候選版本，不寫入分享網址。
const LAB = { lighting:1, life:1, air:1, shadow:1, detail:1, light:1, canyon:1, street:1, parts:1, night:1, dusk:1, compose:1, bevel:1, roof:1, expo:1, bounce:1, curb:1, turf:1, table:1, age:1, edge:1, town:1, campus:1, plinth:1, leaf:1, cover:1, sunset:1, clear:1, plaque:0, lean:1, ripple:1, widths:1, banks:1, seabed:1, trim:1, mirror:1, lod:1, ease:1, film:1, sky:1, glass:1, snow:1 };
for (const part of (qParams.get('lab') || '').split(',').filter(Boolean)) {
  const [name,value] = part.split(':');
  LAB[name] = value === undefined ? 1 : Number(value);
}
const PACK_NAME = qParams.get('pack') || 'xiangshan-xinyi';
const PACK = `../data/packs/${encodeURIComponent(PACK_NAME)}/`;
const TERRAIN_SEG = 512;
const TERRAIN_ERR = 0.5;

const CURB_M = 0.9;
let wallBottom = -0.22;
const DEFAULT_EXAG = 1.0;
const $ = (id) => document.getElementById(id);

// ---------- 載入 ----------
const GEN = qParams.get('gen');
const pending = GEN && window.parent.__viewerPending?.name === GEN ? window.parent.__viewerPending : null;
if (pending) {
  // 街道資料趁等待圖磚時先下載，模型建好就能直接放上去。讀不到不影響，之後會照常再讀一次。
  const { lon, lat } = pending.center, y = pending.size_m * 0.52 / 111320, x = y / Math.cos(lat * Math.PI / 180), box = [lon - x, lat - y, lon + x, lat + y];
  import('./transit.js').then(m => m.preloadTransit(box)).catch(() => {});
  await pending.ready;
}
const genPack = GEN ? structuredClone(window.parent?.__dioramaPacks?.[GEN]) : null;
if (GEN && !genPack) throw new Error('找不到生成的資料包：' + GEN);
const meta = genPack ? genPack.meta : await (await fetch(PACK + 'meta.json')).json();
const getJSON = (f, dflt) => (f ? fetch(PACK + f).then((r) => (r.ok ? r.json() : dflt)).catch(() => dflt) : Promise.resolve(dflt));
const [hBuf, blds, tBuf, water, roads, landuse, feats, pois] = genPack
  ? [genPack.height, genPack.buildings, genPack.trees, genPack.water, genPack.roads, genPack.landuse, genPack.features, genPack.pois || []]
  : await Promise.all([
    fetch(PACK + meta.height.file).then((r) => r.arrayBuffer()),
    getJSON(meta.buildings.file, []),
    fetch(PACK + meta.trees.file).then((r) => r.arrayBuffer()),
    getJSON(meta.water.file, []),
    getJSON(meta.osm?.roads_file, []),
    getJSON(meta.osm?.landuse_file, []),
    getJSON(meta.features?.file, { elevated: [], tanks: [], bridges: [] }),
    getJSON(meta.poi?.file, []),
  ]);
// Validate before changing any part of the Worker's cloned data.
const galleryId = qParams.getAll('landmark').length === 1 ? qParams.get('landmark') : null;
const preview = genPack && previewAt(galleryId, meta);
const galleryReview = preview && qParams.get('original') !== '1'
  ? await import('./places/landmark-studio/admission.js').then(m => m.admit(galleryId, genPack))
      .catch(() => null)
  : null;
// Match reviewed buildings within the current crop. Never edit the source pack.
const reviewedRoofs = genPack && qParams.get('approvedRoofs') !== '0'
  ? await import('../scripts/building-evidence/release/approved.js')
    .then(m => m.bindApproved(meta, blds)).catch(e => { console.warn('Roof review unavailable', e); return null; })
  : null;
const T_FETCHED = performance.now();
for (const e of feats.elevated || []) { const rise = deckRise(e); e.pts = e.pts.map((p, i) => [p[0], p[1], rise[i]]); }

// 向下相容舊資料包：若建物沒帶 poi 但有廟宇標記 b.t，自動補成 temple；若無地標橋梁清單，從 landmarks.json 即時補對位
for (const b of blds) {
  if (!b.poi && b.t) { b.poi = 'temple'; b.pn = b.pn || b.t; }
}
const P_PROJ = tmerc(meta.center.lon, meta.center.lat);
const half = meta.size_m / 2;
const clipRing = meta.clip?.ring && meta.clip.ring.length >= 3 ? meta.clip.ring : null;
const lampData = !genPack && !feats.lamps && LAB.night && LAB.plaza !== 0
  ? readVectorOptional('streetlights',['county_streetlights'],[...P_PROJ.inv(-half,-half),...P_PROJ.inv(half,half)])
  : null;
const landscapeData = genPack?.landscape ?? (qParams.get('scene') ? [] :
  readVector('landscape',['landscape'],[...P_PROJ.inv(-half,-half),...P_PROJ.inv(half,half)],13)
    .then(raw => localLandscapes(raw.landscape,P_PROJ,half,clipRing)).catch(() => null));
const hasPackedTrails = genPack && 'trails' in genPack;
const hikingData = hasPackedTrails ? genPack.trails : readHiking(meta.center, half, P_PROJ, clipRing);

// 內附舊包在建立選取索引、陰影、列印幾何之前修正，並同步重排屋頂的宿主索引。
if (!genPack && PACK_NAME === 'xiangshan-xinyi') {
  const underground = stationFootprint(P_PROJ, half);
  const id = blds.findIndex(b => underground(b.rings));
  if (id >= 0) {
    const remap = new Map();
    const kept = blds.filter((b,i) => {
      if (i === id || b.on === id) return false;
      remap.set(i, remap.size);
      return true;
    });
    for (const b of kept) if (b.on !== undefined) b.on = remap.get(b.on);
    blds.splice(0, blds.length, ...kept);
    feats.tanks = (feats.tanks || []).filter(t => remap.has(t[4]));
    for (const t of feats.tanks) t[4] = remap.get(t[4]);
    meta.buildings.count = blds.length;
  }
}

// 若資料包尚未內嵌 bridges（舊資料包）或新地標，讀 web/landmarks.json 即時補上框內橋梁與代表建築
{
  if (!feats.bridges?.length && lmCfg.bridges?.length) {
    feats.bridges = [];
    for (const br of lmCfg.bridges) {
      const [fx, fy] = P_PROJ.fwd(br.from[0], br.from[1]);
      const [tx, ty] = P_PROJ.fwd(br.to[0], br.to[1]);
      if (Math.min(Math.abs(fx), Math.abs(tx)) > half && Math.min(Math.abs(fy), Math.abs(ty)) > half) continue;
      if (Math.max(Math.abs((fx + tx) / 2), Math.abs((fy + ty) / 2)) > half * 1.15) continue;
      const N = 24, pts = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const x = fx + (tx - fx) * u, y = fy + (ty - fy) * u;
        if (Math.abs(x) <= half - 2 && Math.abs(y) <= half - 2) pts.push([x, y]);
      }
      if (pts.length >= 2) feats.bridges.push({ ...br, pts, water_z: 0 });
    }
  }
  // 舊資料包建築地標即時補配（大巨蛋、國父紀念館、陶朱隱園、85 大樓、中正紀念堂等）
  let pickerPre;
  for (const lm of lmCfg.landmarks || []) {
    if (lm.kind === '101') {
      const tower = blds.find(b => b.lm === '101');
      const anchor = P_PROJ.fwd(...lm.at);
      if (tower && inRing(...anchor, tower.rings[0]) && !tower.rings.slice(1).some(r => inRing(...anchor, r))) {
        tower.rect = towerFrame(tower.rings[0], anchor, lm.side);
      }
      continue;
    }
    const [lx, ly] = P_PROJ.fwd(lm.at[0], lm.at[1]);
    if (Math.abs(lx) > half || Math.abs(ly) > half) continue;
    pickerPre ??= new BuildingPicker(blds, 50);
    const bid = pickerPre.pick(lx, ly, lm.radius_m || 60);
    if (bid >= 0 && !blds[bid].lm && fitsLandmark(lm, blds[bid].rings, lx, ly, half, clipRing)) {
      if (lm.site) blds[bid].lm_at = [lx, ly];
      blds[bid].lm = lm.kind;
      blds[bid].lm_name = lm.name;
      if (lm.color) blds[bid].lm_color = lm.color;
      if (lm.h) blds[bid].h = lm.h;
      if (lm.eave) blds[bid].lm_eave = lm.eave;
      if (lm.parts) Object.assign(blds[bid], { lm_parts: lm.parts, lm_at: [lx, ly] });
    }
  }
}

const grid = new HeightGrid(meta, hBuf);
const BASE = meta.base_m || 0;
if (BASE) for (let k = 0; k < grid.data.length; k++) grid.data[k] -= BASE;
for (const w of water) { if (w.level !== undefined) { w.level -= BASE; w.bottom -= BASE; } }
const SEA = meta.sea ? (meta.sea.level_m || 0) - BASE : null;
const shore = !BASE && genPack?.cover?.water;
const surf = buildSurface(grid, half, TERRAIN_SEG, water, SEA, shore, roads, blds, genPack?.marine);
if (LAB.banks) { const offRoad = roadClearance(roads); softBanks(surf, water, (x, y) => offRoad(x, y) < 1); }
if (LAB.seabed && genPack) softSeabed(surf);
// Request the optional texture only where coherent, unmodelled low water
// occupies a meaningful area. Never turn deep ocean into an inland basin.
let gaps=0;
if(shore?.wet)for(let i=0;i<shore.values.length;i++){
  if(shore.values[i]<235)continue;
  const k=Math.round((Math.floor(i/shore.n)+.5)*surf.N/shore.n)*surf.M+Math.round((i%shore.n+.5)*surf.N/shore.n);
  if(!Number.isFinite(surf.WL[k]) && surf.E[k]>=-4 && surf.E[k]<6)gaps++;
}
// Do not spread an older water class into floodplains along mapped rivers.
const lowWater=gaps>Math.max(12,(shore?.n||0)**2*.02) &&
  (shore.recent>0 || !water.some(w=>w.kind==='river' && w.area>half*half));
// 水下倍率只影響展示幾何，等深線與吸色保留原始公尺值。
const seaRange = Math.max(10, meta.sea?.max_depth_m || 0);
const seaStep = [2, 5, 10, 20, 50, 100, 200, 500].find(v => v >= seaRange / 14) || 1000;
const swell = SEA === null ? null : swellTexture();
const seaClock = { value: 0 };
const seaOpacity = { value: 1 - +$('seaClear').value / 100 };
const contourStep = { value: 0 };
let section = surf;
let bedMin = 0;
const KS = meta.size_m / 2400;
const trails = hasPackedTrails ? hikingData : prepareTrails(await hikingData, roads);
let trees = hasPackedTrails ? new Float32Array(tBuf) : clearTrailTrees(new Float32Array(tBuf), trails);

// 山城聚落：圖磚在山區缺漏的房屋改用逐屋頂判讀的位置，範圍外與有測繪輪廓的建物不動。
const groundM = (x, y) => sampleE(surf.E, half, surf.N, x, y);
const dryAt = (x, y) => { const i = Math.round((half - y) / surf.step), j = Math.round((x + half) / surf.step); return i >= 0 && j >= 0 && i < surf.M && j < surf.M && !Number.isFinite(surf.WL[i * surf.M + j]) && (SEA === null || surf.E[i * surf.M + j] > SEA + 1); };
const inSite = (x, y) => clipRing ? pointInRing(x, y, clipRing) : Math.max(Math.abs(x), Math.abs(y)) < half - 0.5;
const towns = LAB.town ? await loadSettlements({ project: P_PROJ.fwd, half }).catch((error) => { console.warn('聚落資料載入失敗，沿用圖磚房屋', error); return []; }) : [];
let townCount = null;
if (towns.length) {
  const plan = settleHouses(towns, blds, { half, inside: inSite, dry: dryAt });
  townCount = applyHouses(blds, feats, plan); trees = clearHouseTrees(trees, plan.added);
  if (meta.buildings) meta.buildings.count = blds.length;
}
// 大學周邊：猜測的房屋換成依門牌與影像切出的街屋，校舍補樓高與外觀。
const campuses = LAB.campus ? await loadCampuses({ project: P_PROJ.fwd, half }).catch((error) => { console.warn('大學周邊資料載入失敗，沿用圖磚房屋', error); return []; }) : [];
if (campuses.length) {
  const plan = settleCampus(campuses, blds, { half, inside: inSite });
  const count = applyHouses(blds, feats, plan); feats.tanks = (feats.tanks || []).filter((t) => !blds[t[4]].hip); trees = campusTrees(campuses, trees, { half, inside: inSite });
  if (meta.buildings) meta.buildings.count = blds.length;
  if (plan.miss.length) console.warn('大學周邊有', plan.miss.length, '筆核對資料找不到對應建物', plan.miss.slice(0, 8));
  document.documentElement.dataset.campus = JSON.stringify({ ids: campuses.map((c) => c.id), ...count, miss: plan.miss.length, trees: trees.length / 3 });
}
const fittedRoads = LAB.widths ? fitRoads(roads, blds, groundM) : [];
if (LAB.widths) fitDecks(feats.elevated || [], roads);
if (LAB.trim) clearStreets(blds, roads, feats.tanks);
const groundTex = groundMaskTexture(roads, landuse, half, 2048, trails, blds, LAB.cover ? genPack?.cover : null);
if (campuses.length) { paintCampus(campuses, groundTex.userData.image, half); groundTex.needsUpdate = true; }
// 街廓越密，路緣越明顯；四周沒有連續建築的山路只保留薄薄一階。
const curbAt = (() => {
  if (!LAB.curb) return CURB_M;
  const cell = 30, n = Math.ceil(2 * half / cell), cover = new Float32Array(n * n);
  for (const b of blds) { const r = b.rings?.[0]; if (!r) continue; let a = 0, cx = 0, cy = 0; r.forEach(([x, y], i) => { const [u, v] = r[(i + 1) % r.length]; a += x * v - u * y; cx += x; cy += y; }); const i = Math.floor((cx / r.length + half) / cell), j = Math.floor((cy / r.length + half) / cell); if (i >= 0 && j >= 0 && i < n && j < n) cover[j * n + i] += Math.min(1800, Math.abs(a) / 2); }
  return (x, y) => {
    const i = Math.floor((x + half) / cell), j = Math.floor((y + half) / cell); let s = 0, k = 0;
    for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) if (i + p >= 0 && j + q >= 0 && i + p < n && j + q < n) { s += cover[(j + q) * n + i + p]; k++; }
    const f = Math.min(1, Math.max(0, (s / (k * cell * cell || 1) - 0.10) / 0.16));
    const g = Math.hypot(sampleE(surf.E, half, surf.N, x + 12, y) - sampleE(surf.E, half, surf.N, x - 12, y), sampleE(surf.E, half, surf.N, x, y + 12) - sampleE(surf.E, half, surf.N, x, y - 12)) / 24;
    const level = 1 - Math.min(1, Math.max(0, (g - 0.05) / 0.09));   // 山路沒有人行道
    return 0.08 + (CURB_M - 0.08) * f * f * (3 - 2 * f) * level;
  };
})();
cutRoads(surf, groundTex.userData.image, curbAt);
await dropBuried(blds,feats,{project:P_PROJ.fwd,half}).catch(()=>0);
const courts=localSites(P_PROJ.fwd,half,clipRing);
const freeSites=genPack && !qParams.has('landmark') && !qParams.has('original') && blds.length && LAB.places!==0 ? courts : [];
const placePlan=await preparePlaces({project:P_PROJ.fwd,half,clipRing,surf,blds,feats,meta,galleryReview,localSites:freeSites,dryAt})
  .catch(error=>{console.warn('精選地點載入失敗，保留一般街區',error);return null;});
if (placePlan) trees=placePlan.grade(trees);
// Gallery replacements omit the source building from the picker and POI
// counts. Return to the original scene to use the full editing tools.
const galleryOnly = !!placePlan?.comparison;
if (galleryOnly) document.body.classList.add('clean');

for (const ck of meta.checks || []) {
  const z = grid.bicubic(ck.x, ck.y) + BASE;
  console.log(`[check] ${ck.name} x=${ck.x} y=${ck.y} 網頁取樣=${z.toFixed(2)} m／資料包=${ck.z_grid} m`, Math.abs(z - ck.z_grid) < 5 ? 'OK' : '⚠ 不符');
}

// ---------- 場景（Phase 5：拿掉常駐 preserveDrawingBuffer 省 Retina ~138 MB 顯存） ----------
const canvas = $('c');
// 跨年人群以 4× MSAA 的 HDR 場景合成，送到螢幕的是全畫面矩形，無需第二次 MSAA。
const tower101 = blds.find(b => b.lm === '101' && b.rect);
const momentId = !GEN && PACK_NAME === 'xiangshan-xinyi' && tower101 &&
  qParams.get('scene') === 'nye' ? 'nye' : null;
const crowdMode = momentId === 'nye';
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !crowdMode, preserveDrawingBuffer: false });
// 以畫布總像素限制 HDR、MSAA 與景深緩衝，避免大螢幕按 DPR² 放大。
const quality = $('quality');
try {
  const saved = localStorage.getItem('diorama.quality');
  if (['eco','fine'].includes(saved)) quality.value = saved;
} catch { /* 私密瀏覽仍可在本次使用 */ }
const constrained = navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4 ||
  matchMedia('(max-width: 700px)').matches || navigator.connection?.saveData;
function economical() {
  return quality.value === 'eco' || (quality.value === 'auto' && !!constrained);
}
// 完整細節在主要鏡位比原本慢一成以上，照效能守門先不當預設：「自動」從輕量開始，「精緻」固定完整細節，輸出圖片一律完整。
// 把 LAB.ease 設成 0，自動就改從完整細節開始，連續兩次拖曳跟不上才降為輕量。
const startLight = () => !!LAB.ease && quality.value === 'auto';
let lowPower = economical(), eased = startLight();
function displayDpr() {
  const pixels = lowPower ? 1800000 : 4000000;
  return Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 2, Math.sqrt(pixels / Math.max(1, innerWidth * innerHeight)));
}
let currentDpr = displayDpr();
renderer.setPixelRatio(currentDpr);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const filmReady = LAB.film && installFilm();
if (LAB.snow) installSnow();
let fogBase = 0, hazeAmount = 0;
const fogFar = new THREE.Color();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xffffff, 0);
scene.background = new THREE.Color();
const backSky = backdropPlane(scene.background), backGlow = new THREE.Color(), tableFade = { value: new THREE.Vector2(6, 24) };
let sunRad = [0, 0];
scene.add(backSky);
const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
scene.environment = pmrem.fromScene(room, 0.04).texture;
room.dispose();
pmrem.dispose();
const studioLight = scene.environment, skyLight = createSkyLight(renderer);
// 戶外材質：玻璃反射、柏油的光澤與樹葉透光。0 為其他主題，維持原樣。
const air = createAir(), surfaceRain = { value: 0 };
let airLook;
const outdoor = { value: 0 };

const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.02, 80);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = true;
controls.panSpeed = 1.05;
controls.screenSpacePanning = false;          // 沿水平地平面平移（像在桌上滑動實體模型）
controls.zoomToCursor = true;                 // 滾輪／捏合朝游標所在位置精準縮放
controls.minDistance = preview ? 0.015 : 0.28 * KS;
controls.maxDistance = 12 * Math.max(1, 0.85 / camera.aspect);
controls.maxTargetRadius = half * S * 1.35;   // 防止平移過遠把模型移出畫面
controls.maxPolarAngle = THREE.MathUtils.degToRad(86);
controls.autoRotateSpeed = 0.6;
// 近看時旋轉中心貼著地表，鏡頭不低於地面。操作中才移動中心；程式擺的鏡位維持原樣。
const camFloor = cameraFloor({ unit: () => S * model.scale.x, reach: half * S, height: (x, z) => {
  const k = S * model.scale.x, u = x / k, v = -z / k;
  if (clipRing ? !pointInRing(u, v, clipRing) : Math.max(Math.abs(u), Math.abs(v)) > half) return -Infinity;
  return surfaceHeight(surf, u, v) * S * model.scale.y + model.position.y;
} });
let steering = false, dragging = false, steerAt = 0;
function steer() { if (steering) return; camFloor.reset(); steering = true; steerAt = performance.now(); }
controls.addEventListener('start', () => { dragging = true; steer(); });
function letGo() { dragging = false; }
controls.addEventListener('end', letGo);
function keepAbove(now) {
  if (opening || movie?.active || directing()) { steering = false; return false; }
  const moving = camFloor.apply(camera.position, controls.target, { follow: steering, near: camera.near, dt: Math.min(.05, Math.max(.004, (now - steerAt) / 1000)) });
  steerAt = now;
  camera.lookAt(controls.target);
  return moving;
}

const VIEWS = {
  hero: { az: 140, el: 29, dist: 6.1, target: [0, 0.06, 0] },
  close: { az: 100, el: 37, dist: 3.4, target: [-0.18, 0.1, 0.04] },
  float: { az: 145, el: 24, dist: 6.6, target: [0, -0.02, 0] },
  low: { az: 155, el: 17, dist: 4.5, target: [0, 0.04, 0] },
  d101: { az: 128, el: 14, dist: 1.25, target: [-0.565, 0.33, -0.343] },
  dElev: { az: 300, el: 30, dist: 0.3, target: [-0.42, 0.03, -0.47] },
  dRoof: { az: 160, el: 40, dist: 0.36, target: [-0.525, 0.03, 0.375] },
};
{
  const tall = 1 + Math.max(0, ((meta.height.max_m - (meta.base_m || 0)) * DEFAULT_EXAG - 300) / 1000) * 0.6;
  for (const k of ['hero', 'close', 'float', 'low']) { VIEWS[k].dist *= KS * tall; VIEWS[k].target = VIEWS[k].target.map((v) => v * KS); }
}
let artFramed=false;
const frameColors = { oak: '#d5ac77', walnut: '#88512e', black: '#322d2b' };
let frameType = 'off', lightMode = 'soft', focal = 0, stand;
const lensScale = () => Math.tan(THREE.MathUtils.degToRad(16)) / Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
function setView(name) {
  if (name!=='film' && $('cameraFilm').checked) releaseCamera();
  if (name!=='composed') artFramed=false;
  const v = VIEWS[name];
  const az = THREE.MathUtils.degToRad(v.az), el = THREE.MathUtils.degToRad(v.el);
  const dist = v.dist * lensScale() * Math.max(1, 0.85 / camera.aspect);
  controls.target.set(...v.target);
  camera.position.set(
    v.target[0] + dist * Math.cos(el) * Math.sin(az),
    v.target[1] + dist * Math.sin(el),
    v.target[2] - dist * Math.cos(el) * Math.cos(az),
  );
  controls.update();
  dirty = true;
}

const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
const key = new THREE.DirectionalLight(0xffffff, 2);
key.castShadow = true;
function shadowResolution() {
  return Math.min(renderer.capabilities.maxTextureSize, lowPower ? 2048 : 4096);
}
key.shadow.mapSize.setScalar(shadowResolution());
Object.assign(key.shadow.camera, { left: -2.0 * KS, right: 2.0 * KS, top: 2.0 * KS, bottom: -2.0 * KS, near: 0.1, far: 20 });
key.shadow.bias = -0.0003;
key.shadow.normalBias = 0.0025;
const rim = new THREE.DirectionalLight(0xffffff, 0.5);
const fill = new THREE.DirectionalLight(0xffffff, 0);
scene.add(hemi, key, key.target, rim, fill);
// 陰影偏移以公尺校準。three 版本不符時保留上面的舊設定。
const shadowRig = LAB.shadow && installShadowShader() ?
  createShadowRig({ key, scene, renderer, unit: KS, detail: !!LAB.detail && !lowPower }) : null;
const shadowBox = new THREE.Box3();
function shadowExtent() {
  const r = half * S * 1.04, up = 0.08 * KS;
  shadowBox.min.set(-r, floorY - 0.02, -r);
  shadowBox.max.set(r, maxTopM * S * exag + up, r);
  return shadowBox;
}

// ---------- 幾何 ----------
const model = new THREE.Group();
const solid = new THREE.Group();
const ground = new THREE.Group();
scene.add(model, solid, ground);

const clipKind = meta.clip?.kind || 'square';

const terrainGeo = terrainGeometry(surf, TERRAIN_ERR, clipRing);
if (SEA !== null) {
  terrainGeo.computeBoundingBox();
  bedMin = terrainGeo.boundingBox.min.y;
}
const terrain = new THREE.Mesh(terrainGeo);
terrain.receiveShadow = true; terrain.castShadow = true;
model.add(terrain);

// 僅調整檢視器自己的副本，分享與重新生成仍使用原始資料。
const reviewed = blds.filter(b => b.review && !b.lm && !b.poi && !b.t && !b.split);
for (const b of reviewed) {
  b.rawH = b.h;
  b.h = b.review.height;
}
stationFootprints(blds,feats,P_PROJ);
const picker2D = new BuildingPicker(blds, 40);
if (LAB.walks!==0) {
  const result=pave({image:groundTex.userData.image,half,roads,blds,courts:courts.filter(s=>placePlan?.has(s.id)),picker:picker2D,ground:groundM,dry:dryAt,inside:inSite});
  groundTex.needsUpdate=true;
  document.documentElement.dataset.forecourts=JSON.stringify({...result,models:placePlan?.localIds||[]});
}
// 街屋類型與騎樓先判斷，建物網格依結果開出店面的凹口。
const insideBlock = (x, y) => clipRing ? pointInRing(x, y, clipRing) : Math.max(Math.abs(x), Math.abs(y)) < half - 0.5;
const study = LAB.lighting === 1 && LAB.night && LAB.life && LAB.plaza !== 0;
const studyOn = {value:!!study};
function surveyStreets() {
  if (!LAB.street) return null;
  const plan = survey({ blds, surf, roads, picker: picker2D, inside: insideBlock, reserved: (x, y) => !!placePlan?.covers(x, y) });
  if (study) for (const rec of plan.info) if (rec?.arcade) rec.arcade.trackLighting=true;
  return plan;
}
let streetPlan = surveyStreets(), streetParts = null;
// 低矮房屋的斜屋頂：坡度取周圍 25 公尺的地形高差。
const allTanks = feats?.tanks;
const surveyRoofs = () => { if (!LAB.roof) return 0; const n = planRoofs(blds, { picker: picker2D, tanks: allTanks, reserved: (x, y) => !!placePlan?.covers(x, y),
  slope: (x, y) => { const z = [[25, 0], [-25, 0], [0, 25], [0, -25]].map(([a, b]) => sampleE(surf.E, half, surf.N, x + a, y + b)); return Math.hypot(z[0] - z[1], z[2] - z[3]) / 50; } });
  if (allTanks) feats.tanks = allTanks.filter((t) => !blds[t[4]]?.low);   // 斜屋頂上不放水塔
  return n; };
let lowRoofs = surveyRoofs();
let roofReview = null;
if (reviewedRoofs) {
  const fit = await reviewedRoofs(blds, feats, (x, y) => !!placePlan?.covers(x, y))
    .catch(e => { console.warn('Roof review skipped', e); return null; });
  if (fit) {
    for (const i of fit.indices) blds[i] = fit.buildings[i];
    roofReview = { frame: fit.key, count: fit.indices.length };
  }
}
let bldGeo = buildingGeometry(blds, surf, feats);
// 石階、墓座、燈籠、礦水與水舌
const shopNight = {value:0}, litNight = {value:0}, waterDark = {value:0};
const townLayer = LAB.town ? townDetails(towns, { roads, ground: groundM, inside: inSite, dry: dryAt, seaLevel: SEA, half, night: litNight, streetHouses: (x, y) => [0, 1, 2, 3, 4, 5].reduce((n, k) => n + (picker2D.pick(x + 5.5 * Math.cos(k * 1.047), y + 5.5 * Math.sin(k * 1.047), 0) >= 0), 0) >= 2,
  wallAlong: (x, y, nx, ny, most) => { if (picker2D.pick(x, y, 0) >= 0) return null; for (let d = 0.6; d <= most; d += 0.2) if (picker2D.pick(x + nx * d, y + ny * d, 0) >= 0) return d; return null; } }) : null;
if (townLayer) { bindNight(townLayer, litNight); model.add(townLayer.group); }
const buildings = new THREE.Mesh(bldGeo);
buildings.castShadow = true; buildings.receiveShadow = true;
model.add(buildings);

const finishes = ruralFinishes(blds,genPack?.cover,water);
markFrontages(bldGeo,pois,picker2D,blds,finishes);
wallFrames(bldGeo,blds,picker2D);
if (study) arcadeFrames(bldGeo,streetPlan,P_PROJ,blds);
const districtPaint = { project: P_PROJ, surf, finishes, palette: qParams.get('palette') };
paintDistrict(bldGeo, blds, districtPaint);
let facades, sites, walkers, walkTime = 0;
const detailLayers = new Map();
if (tower101) {
  const district = districtDetails(blds, surf, tower101, clipRing);
  facades = new THREE.Mesh(district.geometry);
  facades.name = 'facades';
  facades.userData.fronts = district.fronts;
  facades.receiveShadow = true;
  model.add(facades);
  controls.minDistance = Math.min(controls.minDistance, 0.009);
  // 信義區先隱藏整排視角捷徑，保留既有 view 連結。
  $('towerView').onclick = () => {
    const { cx, cy } = tower101.rect;
    VIEWS.tower = { az: 148, el: 26, dist: 1.22 * exag, target: [cx*S + 0.086, (tops[blds.indexOf(tower101)] - 280)*S*exag, -cy*S + 0.033] };
    setView('tower');
  };
  $('districtView').onclick = () => setView('float');
  const focusPart = (site, az, el, dist, height) => {
    if (floatOn) $('floatChk').click();
    VIEWS.detail = { az: 180 - THREE.MathUtils.radToDeg(site.angle) + az, el,
      dist: dist * S * exag, target: [site.x*S, (site.z + height)*S*exag, -site.y*S] };
    setView('detail');
  };
  $('shopView').onclick = () => focusPart(sites.blocks[0], 23, 14, 17, 1.55);
  $('blockView').onclick = () => focusPart(sites.blocks[0], 26, 30, 39, 6.65);
  $('roofView').onclick = () => focusPart(sites.roofs.find(r => r.tank) || sites.roofs[0], -30, 33, 20, 1.2);
}
function detailStyle() {
  return (current.id === 'ink' || current.palette) ? 'white' : current.id;
}
function prepareShops() {
  const id = detailStyle();
  if (!tower101 || !facades || !['city', 'white'].includes(id) || detailLayers.has(id)) return;
  sites ??= streetLayout(facades.userData.fronts, blds, surf, roads, picker2D, clipRing, feats);
  detailLayers.set(id, null);
  cityParts(sites, litNight, id === 'white', shopNight, signClock).then(group => {
    group.visible = false;
    detailLayers.set(id, group);
    model.add(group);
    const view = qParams.get('view');
    if (detailStyle() === id && exprMode === 'style' && ((sites.blocks.length && ['block', 'shop'].includes(view)) ||
        (sites.roofs.length && view === 'roof'))) $(view + 'View').click();
    dirty = true;
  }).catch(e => {
    detailLayers.delete(id);
    console.warn('街景模型載入失敗', e);
  });
}

const waterMesh = new THREE.Mesh(waterGeometry(water, surf, clipRing));
const lakeMap=waterMesh.geometry.hasAttribute('aInland') ?
  new THREE.DataTexture(lakeDistance(surf),surf.M,surf.M,THREE.RedFormat) : null;
if(lakeMap){
  lakeMap.minFilter=lakeMap.magFilter=THREE.LinearFilter;
  lakeMap.needsUpdate=true;
}
waterMesh.receiveShadow = true;
model.add(waterMesh);

const treeMat = new THREE.MeshStandardMaterial({ roughness: 0.94, vertexColors: true });
const barkMat = new THREE.MeshStandardMaterial({ color: 0x76553a, roughness: 1 });
if (LAB.snow) snowRule(treeMat, 'SNOW_NORMAL', 'vNormal');
const treeWind = { value: 0 };
// 車道位置圖與月光下的雪：第一次下雪才產生，晴天不花成本。
const laneTex = { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) }; laneTex.value.needsUpdate = true;
// 風的去向（x 向東、z 向南）與強度。預設值就是原本的示意風，資料回放才會改寫。
const ART_WIND = [0.83, 0.557], windDir = { value: new THREE.Vector2(...ART_WIND) }, windAmp = { value: 1 }, seaWind = { value: new THREE.Vector3(0, 0, 0) };
const treeClock = { value: 0 }, treeLeaf = { value: 0 };
treeMat.onBeforeCompile = shader => {
  Object.assign(shader.uniforms, { uTreeWind: treeWind, uTreeTime: treeClock, uWindDir: windDir, uWindAmp: windAmp, uLeaf: treeLeaf, uOutdoor: outdoor });
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
    ${COMMON_GLSL}
    varying vec3 vLeaf;
    uniform vec2 uWindDir; uniform float uTreeWind, uTreeTime, uWindAmp;`).replace('#include <begin_vertex>', `#include <begin_vertex>
    vLeaf = (instanceMatrix * vec4(position, 1.)).xyz * 1000.;
    if (uTreeWind > 0.) {
      vec2 metres = instanceMatrix[3].xz * 1000.;
      vec2 wind = uWindDir;
      float along = dot(metres,wind);
      float across = dot(metres,vec2(-wind.y,wind.x));
      float gust = gustAt(along,across,14.,uTreeTime);
      float wave = sin(along*0.084 - uTreeTime*1.30899694 + 4.8*gust);
      float strength = (0.048*wave + 0.018*sin(along*0.32-uTreeTime*2.87979327))*position.y*uTreeWind*uWindAmp;
      transformed.xz += strength*vec2(dot(wind,normalize(instanceMatrix[0].xz)),dot(wind,normalize(instanceMatrix[2].xz)));
    }`);
  // 近看時的葉團：像模型用的海綿樹粉，有凹凸、深淺與不整齊的邊緣。葉團小於像素時淡出，遠景照舊。
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
    ${COMMON_GLSL}
    varying vec3 vLeaf; uniform float uLeaf, uOutdoor;
    float leafNoise(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(mix(hsh(i), hsh(i + vec3(1,0,0)), f.x), mix(hsh(i + vec3(0,1,0)), hsh(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hsh(i + vec3(0,0,1)), hsh(i + vec3(1,0,1)), f.x), mix(hsh(i + vec3(0,1,1)), hsh(i + vec3(1,1,1)), f.x), f.y), f.z);
    }`).replace('#include <color_fragment>', `#include <color_fragment>
    float leafPx = max(length(dFdx(vLeaf)), length(dFdy(vLeaf))), leafOn = uLeaf * (1. - smoothstep(.17, .60, leafPx)), leafN = .5;
    if (leafOn > .01) {
      // 越近換越細的葉簇，像模型用的草粉海綿；只用粗格紋近看會變成鑿過的石頭。
      float leafNear = 1. - smoothstep(.030, .110, leafPx);
      leafN = mix(leafNoise(vLeaf * 1.1) * .60 + leafNoise(vLeaf * 2.7 + 17.) * .40, leafNoise(vLeaf * 1.9) * .30 + leafNoise(vLeaf * 5.2 + 5.) * .38 + leafNoise(vLeaf * 10.5 + 31.) * .32, leafNear);
      float leafFace = abs(dot(normalize(vNormal), normalize(vViewPosition)));
      if (leafFace < (.54 - leafN) * 1.05 * leafOn) discard;
      diffuseColor.rgb *= mix(1., .56 + .88 * leafN, leafOn);
    }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    {
      vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx);
      float det = dot(dpx, r1); vec2 dH = vec2(dFdx(leafN), dFdy(leafN)) * .00062 * leafOn * mix(1., .42, 1. - smoothstep(.030, .110, leafPx));
      normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2));
    }`);
  // 葉子會透光：受光面的邊界往暗面暈開一段黃綠色，逆光看過去樹冠邊緣發亮。
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
    void RE_Direct_Leaf(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight r) {
      RE_Direct_Physical(light, p, n, v, cn, material, r);
      float nl = dot(n, light.direction), wrap = saturate((nl + 0.45) / 1.45) - saturate(nl), through = pow(saturate(-dot(v, light.direction)), 4.0);
      r.directDiffuse += light.color * BRDF_Lambert(material.diffuseColor) * vec3(1.15, 1.10, 0.35) * (wrap * 0.9 + through * 0.9 * saturate(nl + 0.6)) * uOutdoor;
    }
    #undef RE_Direct
    #define RE_Direct RE_Direct_Leaf`);
  if (LAB.air) air.install(shader);
};
const landscapeFeatures = await landscapeData;
const coast = SEA === null ? null : coastTexture(surf, water, landscapeFeatures || []);
let landscapeLayer, drawPlaceLabels;
$('landscapeLabels').checked = shared && shot.has('labels') ? shot.get('labels') === '1' :
  !!landscapeFeatures?.some(f => f.kind === 'beach_resort');
const landscapeMode = $('landscapeMode');
const tint = genPack && !momentId ? landscapeTint(tintGrid,meta.center.lon,meta.center.lat) : null;
const regionTint = {value:new THREE.Vector3(1,1,1)};
const neutralTint = {value:new THREE.Vector3(1,1,1)};
const landscapeMap = {value:null};
const landscapeEnabled = {value:false};
function setLandscape() {
  releaseLandscape(landscapeLayer);
  landscapeLayer = null;
  landscapeMap.value = null;
  landscapeEnabled.value = false;
  const panel = $('landscapePanel');
  panel.hidden = !!momentId || landscapeFeatures?.length === 0 && !meta.missing?.some(x => x.includes('地景補充'));
  regionTint.value.set(1,1,1);
  if (panel.hidden) return;
  if (!landscapeFeatures?.length) {
    landscapeMode.disabled = true;
    $('landscapeStatus').textContent = '地景圖資未載入，保留原有地形。';
    return;
  }
  const natural = landscapeMode.value === 'natural';
  if (natural && tint) regionTint.value.fromArray(tint);
  const features = landscapeFeatures.map(f => natural && f.estimate ? {...f,crop:f.estimate} : f);
  const count = new Set(features.map(f => f.id)).size;
  $('landscapeCount').textContent = count + ' 筆';
  const estimated = new Set(features.filter(f=>f.estimate).map(f=>f.id)).size;
  $('landscapeStatus').textContent = new Set(features.map(f => f.kind)).size + ' 類地景 · 造型示意' +
    (natural && estimated ? ' · ' + estimated + ' 筆果園採用鄉鎮推估' : '') +
    (landscapeFeatures.skipped ? ' · 部分輪廓無法裁切' : '');
  drawPlaceLabels = landscapeLabels(landscapeMode.value === 'off' ? [] : features, surf, () => { dirty=true; wakeFrame(); });
  if (landscapeMode.value === 'off') {
    $('landscapeStatus').textContent = '已隱藏補充地景。';
    return;
  }
  landscapeLayer = buildLandscape({features,surf,clipRing,blds,water,cover:natural ? genPack?.cover : null,ground:groundTex.userData.image,lowPower});
  model.add(landscapeLayer.group);
  landscapeMap.value = landscapeLayer.texture;
  landscapeEnabled.value = !!landscapeMap.value;
}
if (shared && ['off','natural','mapped'].includes(shot.get('land'))) landscapeMode.value = shot.get('land');
setLandscape();
landscapeMode.onchange = () => {
  setLandscape();
  refreshTrees();
  dirty=true;
  wakeFrame();
};
let festive = null, loadingFestive = false, festiveTime = 0;
let treeInst, forestClasses, mountainFeatures, streetClearings = [];
let contacts;
let unshadedAO;
function treeShade(rebaked) {
  const tex = terrainGeo.userData.aoTex;
  if (rebaked || !unshadedAO) unshadedAO = tex.image.data.slice();
  else tex.image.data.set(unshadedAO);
  treeInst?.userData.shade(tex.image.data);
  if (!lowPower) {
    contacts ??= contactMask(surf, blds, bldGeo.userData.piers);
    applyContact(tex.image.data, contacts);
  }
  tex.needsUpdate = true;
}
function refreshTrees() {
  if (treeInst) {
    treeInst.removeFromParent();
    treeInst.userData.dispose();
  }
  treeInst = vegetation({ trees, surf, cover:landscapeMode.value==='natural' ? genPack?.cover : null, ground:groundTex.userData.image, landuse, base:BASE, cleared:landscapeLayer?.cleared,
    types:$('forestChk').checked ? forestClasses : null,
    clearings:[...($('mountainChk').checked && mountainFeatures?.clearings || []), ...streetClearings], farm:farmEnabled.value ? farmMap.value.image : null },
    treeMat,barkMat,lowPower);
  model.add(treeInst);
  if (festive) { festive.dispose(); festive = null; syncFestive(); }   // 樹換了位置，燈要重掛
  treeShade(false);
  renderer.shadowMap.needsUpdate = true;
}

// 「我家」3D 同心圓距離環（250 m / 500 m / 自訂半徑）
const homeRingsGroup = new THREE.Group();
homeRingsGroup.visible = false;
model.add(homeRingsGroup);

// 迷你台灣 POI 建築模型插針（放在 solid 不隨 exag 垂直拉扁，球頭永遠保持正圓）
const poiPinsGroup = new THREE.Group();
poiPinsGroup.visible = false;
solid.add(poiPinsGroup);

const qExag = parseFloat(qParams.get('exag'));
let exag = Number.isFinite(qExag) ? Math.min(3, Math.max(1, Math.round(qExag * 10) / 10)) : DEFAULT_EXAG;
if (SEA !== null) wallBottom = Math.min(-0.22, bedMin * exag - 0.06);
const wallGeo = wallGeometry(surf, exag, wallBottom, clipRing);
const walls = new THREE.Mesh(wallGeo);
walls.receiveShadow = true; walls.castShadow = true;
solid.add(walls);

let waterWall = new THREE.Mesh(waterWallGeometry(surf, exag, clipRing));
waterWall.renderOrder = 2;
solid.add(waterWall);

const tops = bldGeo.userData.tops, roofZ = bldGeo.userData.roofZ;
let maxTopM = Math.max(...tops, meta.height.max_m - BASE);

// 地標近景跟隨建包後的主軸和實際地面，避免以絕對海拔移動相機。
const galleries = ['tnam2','tnam1'].map(id => blds.find(b => b.lm === id && b.lm_at)).filter(Boolean);
const portrait = tower101 || blds.find(b => b.rect && ['85sky','opera'].includes(b.lm)) || galleries[0];
let portraitSubject = portrait;
function galleryView(b) {
  portraitSubject = b;
  const [x,y] = b.lm_at;
  const [az,el,dist] = b.lm === 'tnam2' ? [202,34,.289] : [215,32,.186];
  const mid = tops[blds.indexOf(b)] - b.h*.5;
  VIEWS.landmark = { az, el, dist:dist*exag, target:[x*S,mid*S*exag,-y*S] };
  setView('landmark');
}
function landmarkView() {
  if (!portrait) return;
  if (galleries.includes(portrait)) return galleryView(portrait);
  portraitSubject = portrait;
  const { rect: r, lm } = portrait;
  const [height, dist, el] = { '101': [508,1.13,17], '85sky': [378,0.82,17], opera: [37.7,0.27,25] }[lm];
  const mid = tops[blds.indexOf(portrait)] - height * 0.5;
  VIEWS.landmark = { az: lm === '101' ? 138 : 204 - THREE.MathUtils.radToDeg(r.ang), el,
    dist: dist * exag, target: [r.cx*S, mid*S*exag, -r.cy*S] };
  setView('landmark');
}
if (portrait && !tower101) {
  $('xinyiViews').hidden = false;
  $('towerView').textContent = portrait.lm === 'opera' ? '歌劇院' : '85 大樓';
  $('towerView').onclick = landmarkView;
  galleries.forEach(b => {
    const button = b === portrait ? $('towerView') : document.createElement('button');
    button.textContent = b.lm === 'tnam2' ? '原二館' : '一館';
    button.title = b.lm_name;
    button.onclick = () => galleryView(b);
    if (b !== portrait) $('towerView').after(button);
  });
  $('districtView').onclick = () => setView('float');
  controls.minDistance = Math.min(controls.minDistance, 0.12);
}

// ---------- 天氣系統（晴朗／多雲立體浮雲與雲影／細雨・驟雨微縮雨絲＋水花＋濕潤反光＋水面細漣漪） ----------
const weather = createWeather(
  half,
  maxTopM,
  clipRing,
  (xM, yM) => Math.max(0.2, sampleE(surf.E, surf.half, surf.N, Math.max(-half, Math.min(half, xM)), Math.max(-half, Math.min(half, yM)))),
);
solid.add(weather.group);
if (LAB.clear) weather.follow(controls.target);

// ---------- Mini Taiwan Pulse 全台步道 ----------
const hikingHolder = new THREE.Group();
model.add(hikingHolder);
const hikingChk = $('hikingChk'), hikingSelect = $('hikingSelect');
let hikingOverlay;
hikingChk.onchange = () => {
  hikingHolder.visible = hikingChk.checked;
  $('hikingPanel').hidden = !hikingChk.checked;
  dirty = true;
  if (!hikingChk.checked || hikingOverlay) return;
  const status = $('hikingStatus');
  if (!trails?.length) {
    status.textContent = trails ? '此範圍未收錄步道' : '步道載入失敗，請重新生成';
    return;
  }
  hikingOverlay = createHikingOverlay(trails, surf);
  hikingHolder.add(hikingOverlay.group);
  hikingSelect.replaceChildren(...(trails.some(t => !t.routeOnly) ? [new Option('地表步道', '')] : []), ...hikingOverlay.names.map(name => new Option(name, name)));
  hikingSelect.hidden = false;
  hikingSelect.onchange = () => { hikingOverlay.select(hikingSelect.value); dirty = true; };
  hikingOverlay.select(hikingSelect.value);
  status.textContent = '步道標示 · 僅供覽景，非即時路況';
};

// ---------- 全臺真實軌道光帶（非同步載入 rail_z14.pmtiles，支援任意裁切輪廓） ----------
const railHolder = new THREE.Group();
model.add(railHolder);
let railOverlay = null;
let railOn = false;
function renderRailLegend() {
  const el = $('railLegend');
  if (!el) return;
  if (!railOn || !railOverlay?.lines?.length) {
    el.classList.remove('on');
    el.innerHTML = '';
    return;
  }
  el.innerHTML = railOverlay.lines.map((l) => `<span class="rail-pill"><i style="background:${l.color}"></i>${l.name}</span>`).join('');
  el.classList.add('on');
}
let railLoading;
async function setRail(on) {
  railOn = $('railChk').checked = !!on;
  if (railOn && !railOverlay) {
    $('railLegend').textContent = '讀取軌道圖資…';
    $('railLegend').classList.add('on');
    railLoading ??= loadRailForBox({ center: meta.center, half, P: P_PROJ, clipRing })
      .then(rails => {
        if (!rails.length) return;
        railOverlay = createRailOverlay(rails, surf);
        railHolder.add(railOverlay.group);
      }).finally(() => { railLoading = null; });
    await railLoading;
  }
  if (railOverlay) railOverlay.group.visible = railOn;
  renderRailLegend();
  if (railOn && !railOverlay) {
    railOn = $('railChk').checked = false;
    $('railLegend').textContent = '沒有可顯示的軌道，或圖資未載入。';
    $('railLegend').classList.add('on');
  }
  dirty = true;
  wakeFrame();
  return railOverlay?.lines || [];
}

// ---------- GPU 主幹道微縮車流光軌（1 draw call，可選開關） ----------
let updateMoment, crowdCache, crowdChanged=false;
// 跨年只保留核心區外的環境車流，避免光軌穿過觀眾。
const trafficRoads = momentId === 'nye' ? outsideFestival(roads) : roads;
const trafficOverlay = createTrafficOverlay(trafficRoads, surf, crowdMode);
model.add(trafficOverlay.group);
let trafficOn = false, trafficPreference = null;
const trafficRhythm = new THREE.Vector3();
function syncTrafficLight(time) {
  let opacity = trafficOn ? cityPower.value : 0;
  if (opacity && trafficPreference === null && current.id === 'city' && LAB.life) {
    opacity *= .12 + .88 * streetRhythm(localHour(time), trafficRhythm).z;
  }
  trafficOverlay.uniforms.uOpacity.value = opacity;
}
function syncTraffic() {
  trafficOn = trafficOverlay.count > 0 && (trafficPreference ?? (solarDial.active ? nightAmount(tTimeTarget) > .6 : tTimeTarget >= 0.85));
  $('trafficChk').checked = trafficOn;
  $('trafficChk').disabled = !trafficOverlay.count;
  trafficOverlay.group.visible = trafficOn && cityPower.value>0;
  syncTrafficLight(tTimeTarget);
  dirty = true;
}

const base = new THREE.Mesh(standBase());
base.receiveShadow = true; base.castShadow = true;
solid.add(base);
// 方形底座側面的小銘牌，預設關閉，?lab=plaque:1 才畫。貼在第一眼面向鏡頭的那一側；之後轉動模型不會跟著換邊。
const plaque = LAB.plaque && !clipRing ? createPlaque(meta.title, meta.size_m) : null;
let plaqueFace = 2;
if (plaque) solid.add(plaque.mesh);
function settlePlaque() {
  if (!plaque) return;
  const d = camera.position.clone().sub(controls.target);
  plaqueFace = plaqueSide(THREE.MathUtils.radToDeg(Math.atan2(d.x, -d.z)));
  plaque.place(plaqueFace, meta.size_m * S / 2, wallBottom); lightPlaque(); dirty = true;
}
function lightPlaque() {
  if (!plaque) return;
  const [x, z] = [[0, -1], [1, 0], [0, 1], [-1, 0]][plaqueFace], sun = key.position.clone().sub(key.target.position).normalize();
  plaque.glow(LAB.mirror ? Math.min(1, windowUniforms.uNight.value) : 0, LAB.bounce ? 1 - THREE.MathUtils.smoothstep(sun.x * x + sun.z * z, -0.05, 0.25) : 0);
}

const floorGeo = new THREE.PlaneGeometry(60, 60);
floorGeo.rotateX(-Math.PI / 2);
const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial());
floor.receiveShadow = true;
const shadowFloor = new THREE.Mesh(floorGeo, new THREE.ShadowMaterial({ opacity: 0.2 }));
shadowFloor.receiveShadow = true;
const contactGeo = new THREE.PlaneGeometry(1, 1);
contactGeo.rotateX(-Math.PI / 2);
const contact = new THREE.Mesh(contactGeo, new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.3, toneMapped: false }));
contact.renderOrder = 1; floor.renderOrder = -2;   // 桌面半透明後仍要最先畫
ground.add(floor, shadowFloor, contact);

// ---------- 白色漂浮的地面投影（烘焙高斯模糊貼圖） ----------
const BAKE_N = 1024, BAKE_EXT = 8;
// 投影全是同一平面上的白色遮罩，無須深度。模糊只讀紅色，最終 alphaMap 讀綠色。
const rtOpt = { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false };
const rtA = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, rtOpt), rtB = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, rtOpt);
const rtSmall = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, rtOpt);
const rtOut = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, { ...rtOpt, format: THREE.RGFormat });
// 機場與港區的模型比底座大，畫面上會裁到選取範圍，投影也照同一範圍裁；多留幾公尺，邊界上的側牆才會畫進去。
const flatMat = new THREE.ShaderMaterial({
  uniforms: { uL: { value: new THREE.Vector3(0, 1, 0) }, uFloor: { value: 0 }, uMax: { value: 3.2 }, uEdge: { value: half * S }, uMask: { value: clipRing ? ringMask(half, clipRing, half / 256) : null } },
  defines: clipRing ? { RING: 1 } : {},
  vertexShader: /* glsl */`
    uniform vec3 uL; uniform float uFloor, uMax; varying vec2 vAt;
    void main() {
      vec4 wp = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      wp = modelMatrix * wp; vAt = wp.xz;
      float h = max(0.0, wp.y - uFloor);
      vec2 off = uL.xz * (h / max(uL.y, 0.02));
      float L = length(off);
      if (L > uMax) off *= uMax / L;
      wp.xz -= off; wp.y = uFloor;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */`
    uniform float uEdge; uniform sampler2D uMask; varying vec2 vAt;
    void main() {
      if (max(abs(vAt.x), abs(vAt.y)) > uEdge + 0.002) discard;
      #ifdef RING
      if (texture2D(uMask, 0.5 + vAt * vec2(0.5, -0.5) / uEdge).a < 0.5) discard;
      #endif
      gl_FragColor = vec4(1.0);
    }`,
  side: THREE.DoubleSide, toneMapped: false,
});
const bakeCam = new THREE.OrthographicCamera(-BAKE_EXT / 2, BAKE_EXT / 2, BAKE_EXT / 2, -BAKE_EXT / 2, 0.1, 30);
bakeCam.up.set(0, 0, -1);
const blurMat = new THREE.ShaderMaterial({
  uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
    void main() {
      float w[8] = float[8](0.1374, 0.1281, 0.1038, 0.0732, 0.0449, 0.0240, 0.0111, 0.0045);
      float a = texture2D(tSrc, vUv).r * w[0];
      for (int i = 1; i < 8; i++) {
        a += texture2D(tSrc, vUv + uDir * float(i)).r * w[i];
        a += texture2D(tSrc, vUv - uDir * float(i)).r * w[i];
      }
      gl_FragColor = vec4(vec3(a / 0.9166), 1.0);
    }`,
  depthTest: false, depthWrite: false, toneMapped: false,
});
const mixMat = new THREE.ShaderMaterial({
  uniforms: { tA: { value: rtSmall.texture }, tB: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: 'uniform sampler2D tA, tB; varying vec2 vUv; void main(){ float a = 0.5 * texture2D(tA, vUv).r + 0.5 * texture2D(tB, vUv).r; gl_FragColor = vec4(vec3(a), 1.0); }',
  depthTest: false, depthWrite: false, toneMapped: false,
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat);
quad.frustumCulled = false;
const quadScene = new THREE.Scene(); quadScene.add(quad);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const bakedGeo = new THREE.PlaneGeometry(BAKE_EXT, BAKE_EXT);
bakedGeo.rotateX(-Math.PI / 2);
const bakedShadow = new THREE.Mesh(bakedGeo, new THREE.MeshBasicMaterial({ color: '#7d776d', alphaMap: rtOut.texture, transparent: true, depthWrite: false, toneMapped: false }));
bakedShadow.renderOrder = 1;
ground.add(bakedShadow);

function blurPass(src, dst, dx, dy) {
  blurMat.uniforms.tSrc.value = src.texture;
  blurMat.uniforms.uDir.value.set(dx / BAKE_N, dy / BAKE_N);
  quad.material = blurMat;
  renderer.setRenderTarget(dst);
  renderer.render(quadScene, quadCam);
}
let floorShadowBuilt = false;
function bakeFloorShadow(fast = false) {
  if (frameType !== 'off' || !current.floor.baked) return;
  const L = exprUniforms.uSunDir.value.clone();
  flatMat.uniforms.uL.value.copy(L);
  flatMat.uniforms.uFloor.value = floorY;
  flatMat.uniforms.uEdge.value = half * S * model.scale.x;
  bakeCam.position.set(0, floorY + 10, 0);
  bakeCam.lookAt(0, floorY, 0);
  const hide = [shell, shellEdges, ground, base, homeRingsGroup, poiPinsGroup, weather.group, hikingHolder, railHolder, trafficOverlay.group];
  const vis = hide.map((o) => o.visible);
  hide.forEach((o) => (o.visible = false));
  const bg = scene.background, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  const sAuto = renderer.shadowMap.enabled;
  scene.background = null; scene.overrideMaterial = flatMat; renderer.shadowMap.enabled = false;
  renderer.setClearColor(0x000000, 1);
  // 小半徑模糊完成後才需要第二張暫存，先借 rtB 存原始遮罩。
  renderer.setRenderTarget(rtB); renderer.render(scene, bakeCam);
  scene.overrideMaterial = null; scene.background = bg; renderer.shadowMap.enabled = sAuto;
  hide.forEach((o, i) => (o.visible = vis[i]));
  const s = current.floor.blur || [4.5, 22];
  blurPass(rtB, rtA, s[0] / 7, 0); blurPass(rtA, rtSmall, 0, s[0] / 7);
  if (fast) {
    // 拉動滑桿中：只做單次大半徑模糊省 3 個全螢幕 pass，放開後自動補滿畫質
    blurPass(rtSmall, rtA, s[1] / 6, 0); blurPass(rtA, rtB, 0, s[1] / 6);
  } else {
    blurPass(rtSmall, rtA, s[1] / 7, 0); blurPass(rtA, rtB, 0, s[1] / 7);
    blurPass(rtB, rtA, s[1] / 7, 0); blurPass(rtA, rtB, 0, s[1] / 7);
  }
  mixMat.uniforms.tB.value = rtB.texture; quad.material = mixMat;
  renderer.setRenderTarget(rtOut); renderer.render(quadScene, quadCam);
  floorShadowBuilt = true;
  renderer.setRenderTarget(null);
  renderer.setClearColor(cc, ca);
}

// ---------- 後處理管線：夜景／暖光光學柔光（Bloom）＋可選移軸景深（Tilt-Shift DOF） ----------
// 白天晴朗且未開景深時完全略過，零額外 GPU 成本；夜景與暖光模型自動啟用四分之一解析度柔光 Bloom。
let focusMode = 'off';
let bloomStrength = 0;
// 黃昏玻璃的光暈要多一張離屏畫面，高解析度螢幕轉動時會跟不上。跟不上就先不做多重取樣，光暈與顏色都不變，鏡頭停下再補回平滑的邊緣。
// 不能改走直接繪製：那條路徑先調色才加霧，暗部會整片跳一下。
let duskGlow = false, plainEdges = false, motionPace = 16, paceTick = -Infinity, paceMotion = -Infinity;
let rtScene = null, rtBloomA = null, rtBloomB = null, rtDofA = null, rtDofB = null;

const bloomExtractMat = new THREE.ShaderMaterial({
  uniforms: { tSrc: { value: null }, uThresh: { value: 0.78 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tSrc; uniform float uThresh; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tSrc, vUv).rgb;
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float k = smoothstep(uThresh, uThresh + 0.55, lum);
      // 限制極端亮點，保持柔和絲絨光暈
      gl_FragColor = vec4(min(c, vec3(2.8)) * k, 1.0);
    }`,
  depthTest: false, depthWrite: false, toneMapped: false,
});

const bloomBlurMat = new THREE.ShaderMaterial({
  uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
    void main() {
      float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
      vec3 s = texture2D(tSrc, vUv).rgb * w[0];
      for (int i = 1; i < 5; i++) {
        vec2 o = uDir * float(i);
        s += texture2D(tSrc, clamp(vUv + o, 0.002, 0.998)).rgb * w[i];
        s += texture2D(tSrc, clamp(vUv - o, 0.002, 0.998)).rgb * w[i];
      }
      gl_FragColor = vec4(s, 1.0);
    }`,
  depthTest: false, depthWrite: false, toneMapped: false,
});

// 與 Three.js ACESFilmicToneMapping 完全一致的曲線（避免 offscreen target 重複或漏掉色調映射）
const ACES_GLSL = /* glsl */`
  vec3 rrtAndOdtFit(vec3 v) {
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
  }
  vec3 acesToneMap(vec3 color) {
    const mat3 ACESInputMat = mat3(
      vec3(0.59719, 0.07600, 0.02840),
      vec3(0.35458, 0.90834, 0.13383),
      vec3(0.04823, 0.01566, 0.83777)
    );
    const mat3 ACESOutputMat = mat3(
      vec3( 1.60475, -0.10208, -0.00327),
      vec3(-0.53108,  1.10813, -0.07276),
      vec3(-0.07367, -0.00605,  1.07602)
    );
    color *= 1.0 / 0.6;
    color = ACESInputMat * color;
    color = rrtAndOdtFit(color);
    color = ACESOutputMat * color;
    return clamp(color, 0.0, 1.0);
  }
`;

const compositeMat = new THREE.ShaderMaterial({
  uniforms: { tScene: { value: null }, uFilm: filmOn, tBloom: { value: null }, uBloomI: { value: 0 }, ...backdrop, uBg: { value: new THREE.Color('#f4f3f0') }, uExposure: { value: 1.0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tScene, tBloom; uniform float uBloomI, uExposure; uniform vec3 uBg; varying vec2 vUv;
    ${ACES_GLSL}
    ${FILM_GLSL}
    ${BACKDROP_GLSL}
    void main() {
      vec4 sc = texture2D(tScene, vUv);
      float a = clamp(sc.a, 0.0, 1.0);
      vec3 fg = a > 1e-4 ? sc.rgb / a : vec3(0.0);
      vec3 fgTM = filmTone(acesToneMap(fg * uExposure));
      vec3 outLin = mix(paintBackdrop(uBg, vUv), fgTM, a);
      if (uBloomI > 0.005) outLin += acesToneMap(texture2D(tBloom, vUv).rgb * uBloomI * uExposure);
      gl_FragColor = vec4(outLin, 1.0);
      #include <colorspace_fragment>
    }`,
  depthTest: false, depthWrite: false, toneMapped: false,
});

// 素模攝影。以 OrbitControls 目標的視深為焦平面，採樣半徑隨畫幅縮放。
// 局部遮蔽只取近距離的凹角，避免遠處屋頂輪廓在地面留下黑邊。
const photoMat = new THREE.ShaderMaterial({
  uniforms: {
    tColor: { value: null }, tDepth: { value: null },
    uPixel: { value: new THREE.Vector2() }, uClip: { value: new THREE.Vector2() },
    uFocus: { value: 1 }, uRadius: { value: 0 }, uSamples: { value: 16 },
  },
  vertexShader: compositeMat.vertexShader,
  fragmentShader: /* glsl */`
    varying vec2 vUv;
    uniform sampler2D tColor, tDepth;
    uniform vec2 uPixel, uClip;
    uniform float uFocus, uRadius;
    uniform int uSamples;
    float depthAt(vec2 uv) {
      float z = texture2D(tDepth, uv).r;
      return uClip.x * uClip.y / mix(uClip.y, uClip.x, z);
    }
    float valley(vec2 offset, float z, float span) {
      vec2 dz = z - vec2(depthAt(vUv+offset), depthAt(vUv-offset));
      float edge = max(abs(dz.x), abs(dz.y));
      return smoothstep(0.18, 1.7, (dz.x+dz.y)/span)
           * (1.0-smoothstep(3.0, 9.0, edge/span));
    }
    void main() {
      float z = depthAt(vUv);
      float coc = smoothstep(0.045, 0.34, abs(1.0-uFocus/z)) * uRadius;
      vec4 color = texture2D(tColor, vUv);
      if (coc > 0.25) {
        float weight = 1.0;
        vec2 ray = vec2(1.0,0.0);
        for (int i = 0; i < uSamples; i++) {
          vec2 uv = vUv + ray * sqrt((float(i)+0.5)/float(uSamples)) * coc * uPixel;
          float d = depthAt(uv);
          // 焦內的立面與塔尖不向散焦背景滲色。
          float k = 1.0-smoothstep(0.045,0.19,abs(d-z)/z);
          color += texture2D(tColor, uv) * k;
          weight += k;
          ray = mat2(-0.73737,0.67549,-0.67549,-0.73737) * ray;
        }
        color /= weight;
      }
      float span = max(0.0002, z*uPixel.y*1.7);
      vec2 px = uPixel*3.0;
      float ao = valley(vec2(px.x,0.0),z,span)+valley(vec2(0.0,px.y),z,span)
               + valley(px*0.71,z,span)+valley(vec2(px.x,-px.y)*0.71,z,span);
      color.rgb *= 1.0-0.10*ao/(1.0+coc);
      gl_FragColor = color;
    }`,
  depthTest: false, depthWrite: false, toneMapped: false,
});

const DOF_BLUR_GLSL = /* glsl */`
  vec4 dofSample(sampler2D src, vec2 uv, vec2 dir, float focusY, float band, float strength) {
    float coc = smoothstep(band, 0.49, abs(uv.y - focusY));
    if (coc < 0.01) return texture2D(src, uv);
    float r = coc * strength;
    float w[7] = float[7](0.1596, 0.1456, 0.1112, 0.0712, 0.0382, 0.0172, 0.0065);
    vec4 sum = texture2D(src, uv) * w[0];
    for (int i = 1; i < 7; i++) {
      vec2 off = dir * (float(i) * r);
      sum += texture2D(src, clamp(uv + off, 0.001, 0.999)) * w[i];
      sum += texture2D(src, clamp(uv - off, 0.001, 0.999)) * w[i];
    }
    return sum / 0.9394;
  }
`;

// 移軸景深 Pass 1（線性 HDR 水平模糊，不做色調映射與色彩空間轉換）
const dofHMat = new THREE.ShaderMaterial({
  uniforms: {
    tSrc: { value: null },
    uDir: { value: new THREE.Vector2(1, 0) },
    uFocusY: { value: 0.50 },
    uBand: { value: 0.17 },
    uStrength: { value: 1.75 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tSrc; uniform vec2 uDir; uniform float uFocusY, uBand, uStrength;
    varying vec2 vUv;
    ${DOF_BLUR_GLSL}
    void main() {
      gl_FragColor = dofSample(tSrc, vUv, uDir, uFocusY, uBand, uStrength);
    }`,
  depthTest: false, depthWrite: false, toneMapped: false,
});

// 移軸景深 Pass 2（垂直模糊 → 單次 ACES 色調映射 → 與精確背景合成 → 單次 Linear→sRGB，與未開景深 100% 同色）
const dofFinalMat = new THREE.ShaderMaterial({
  uniforms: {
    tSrc: { value: null },
    tBloom: { value: null },
    uFilm: filmOn,
    uBloomI: { value: 0 },
    uDir: { value: new THREE.Vector2(0, 1) },
    uFocusY: { value: 0.50 },
    uBand: { value: 0.17 },
    uStrength: { value: 1.75 },
    ...backdrop, uBg: { value: new THREE.Color('#f4f3f0') },
    uExposure: { value: 1.0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tSrc, tBloom; uniform vec2 uDir; uniform float uFocusY, uBand, uStrength, uBloomI, uExposure; uniform vec3 uBg;
    varying vec2 vUv;
    ${ACES_GLSL}
    ${FILM_GLSL}
    ${BACKDROP_GLSL}
    ${DOF_BLUR_GLSL}
    void main() {
      vec4 sc = dofSample(tSrc, vUv, uDir, uFocusY, uBand, uStrength);
      float a = clamp(sc.a, 0.0, 1.0);
      vec3 fg = a > 1e-4 ? sc.rgb / a : vec3(0.0);
      vec3 fgTM = filmTone(acesToneMap(fg * uExposure));
      vec3 outLin = mix(paintBackdrop(uBg, vUv), fgTM, a);
      if (uBloomI > 0.005) outLin += acesToneMap(texture2D(tBloom, vUv).rgb * uBloomI * uExposure);
      gl_FragColor = vec4(outLin, 1.0);
      #include <colorspace_fragment>
    }`,
  depthTest: false, depthWrite: false, toneMapped: false,
});

// 白天直接畫到螢幕，夜景改走線性 HDR。趁首次顯示後的空檔分批準備
// 第二套 GPU 程式，只借用 1 像素目標，不建立整套全尺寸夜景緩衝或改變時刻。
function warmLighting() {
  if (crowdMode || !renderer.extensions.has('KHR_parallel_shader_compile')) return;
  const style = current;
  const work = [terrain, buildings, waterMesh, () => treeInst, walls, ground, trafficOverlay.group,
    new THREE.Mesh(quad.geometry, [bloomExtractMat, bloomBlurMat]),
    new THREE.Mesh(quad.geometry, compositeMat)];
  const idle = window.requestIdleCallback?.bind(window) ?? (fn => setTimeout(fn, 60));
  const total=work.length;
  function next() {
    if (!work.length || document.hidden || current !== style || renderer.getContext().isContextLost() ||
        tTimeTarget >= 0.76 || focusMode !== 'off' || bloomStrength > 0.015 || perfRec) return;
    if (motionFrames || controls.autoRotate || tTime !== tTimeTarget) return;
    if (work.length===total) performance.mark('lighting-start');
    const item = work.shift();
    const obj = typeof item === 'function' ? item() : item;
    const previous = renderer.getRenderTarget();
    const target = work.length ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }) : null;
    try {
      renderer.setRenderTarget(target);
      const post = obj.geometry === quad.geometry;
      renderer.compileAsync(obj, post ? quadCam : camera, post ? quadScene : scene)
        .then(() => {
          if (work.length) idle(next);
          else performance.measure('lighting-warmup','lighting-start');
        })
        .catch(err => console.warn('光影預熱略過', err));
    } catch (err) {
      console.warn('光影預熱略過', err);
    } finally {
      renderer.setRenderTarget(previous);
      target?.dispose();
    }
  }
  setTimeout(() => idle(next), 450);
}

function disposePostTargets() {
  rtScene?.dispose(); rtBloomA?.dispose(); rtBloomB?.dispose(); rtDofA?.dispose(); rtDofB?.dispose();
  rtScene = rtBloomA = rtBloomB = rtDofA = rtDofB = null;
}
function ensurePostTargets(poster) {
  const w = canvas.width, h = canvas.height;
  const photo = focusMode === 'lens';
  const keepDepth = photo || !!crowdCache, samples = lowPower || (plainEdges && !poster) ? 0 : 4;
  if (rtScene && rtScene.width === w && rtScene.height === h && rtScene.samples === samples && !!rtScene.depthTexture === keepDepth) return;
  disposePostTargets();
  rtScene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples });
  if (keepDepth) rtScene.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
  const bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2);
  const bOpt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  rtBloomA = new THREE.WebGLRenderTarget(bw, bh, bOpt);
  rtBloomB = new THREE.WebGLRenderTarget(bw, bh, bOpt);
  const dOpt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: !!crowdCache };
  rtDofB = new THREE.WebGLRenderTarget(w, h, dOpt);
}

function renderMain(poster = false, ambient = false) {
  townUniforms.uTownTime.value = reduceMotion ? 0 : cityTime;
  syncLife();
  // At kilometre distances a fixed 20 m near plane cannot distinguish
  // turf, pavement and paint. Keep the near plane inside clear air, with
  // headroom for aircraft, and retain the original range at street level.
  if (places?.airfield) {
    const dist=camera.position.distanceTo(controls.target);
    const clear=camera.position.y-model.position.y-(maxTopM+160)*S*model.scale.y;
    // Looking across a mountain airport from outside the cut, the ridge
    // can be higher than the eye. Use the horizontal clearance as well.
    const side=Math.max(Math.abs(camera.position.x),Math.abs(camera.position.z))-half*S*model.scale.x;
    const near=Math.max(Math.min(.02,dist*.038),Math.min(dist*.32,Math.max(clear,side)*.5));
    if (camera.near!==near) { camera.near=near; camera.updateProjectionMatrix(); }
  }
  if (airLook && !lowPower) {
    air.update(airLook,camera.position.distanceTo(controls.target),region.size,reduceMotion?0:cityTime,windDir.value);
  } else air.off();
  if (hazeAmount) scene.fog.density = fogBase + hazeAmount * haze(camera.position.distanceTo(controls.target) / model.scale.x);
  if (outdoor.value || backdrop.uTopK.value) { const near = aimBackdrop(camera, ...sunRad); backdrop.uGlow.value.copy(backGlow).multiplyScalar(near * near); }
  const useBloom = bloomStrength > 0.015;
  const photo = focusMode === 'lens';
  // 日照縮時跨越柔光門檻時，不能在 sRGB 和線性 HDR 之間切換霧色及混合。
  // 只在放映期間保留既有合成目標，正午仍略過柔光擷取與模糊。
  const solarFilm = filmOn.value && !lowPower && $('realSun').checked && ($('dayFilm').checked || movie?.active);
  if (focusMode === 'off' && !useBloom && !crowdMode && !solarFilm) {
    if (rtScene && !poster) disposePostTargets();
    renderer.setRenderTarget(null);
    backSky.visible = backdrop.uTopK.value > 0;
    renderer.render(scene, camera);
    backSky.visible = false;
    return;
  }
  ensurePostTargets(poster);
  // 以透明底渲染至線性 HDR rtScene，保留精確 alpha 以便最終與未經 ACES 壓縮的背景 100% 零色差合成
  const savedBg = scene.background;
  const savedClear = renderer.getClearColor(new THREE.Color());
  const savedAlpha = renderer.getClearAlpha();
  scene.background = null;
  renderer.setClearColor(0x000000, 0);
  const nearFog = scene.fog.color.clone();
  if (hazeAmount) scene.fog.color.copy(fogFar);
  const reuse = crowdCache && motionFrames<3 && !poster && !photo && !hikingChk.checked && !railOn && !floatOn && weather.mode()==='clear';
  // 移動中不取用底圖，省去多重取樣深度的解析。鏡頭景深仍需深度紋理。
  rtScene.resolveDepthBuffer = !!reuse || photo;
  if (reuse) {
    crowdCache.render(rtScene,rtDofB,quad,quadScene,quadCam,camera.position.distanceTo(controls.target));
  } else {
    crowdCache?.invalidate();
    renderer.setRenderTarget(rtScene);
    renderer.render(scene, camera);
  }
  scene.fog.color.copy(nearFog);
  const hdr = reuse ? rtDofB : rtScene;
  scene.background = savedBg;
  renderer.setClearColor(savedClear, savedAlpha);

  // 鏡頭固定時只重用一幀柔光。人車、暖光本體與遮擋仍逐幀更新。
  const keepBloom = reuse && useBloom && crowdCache.keepBloom(ambient);
  if (useBloom && !keepBloom) {
    const bw = rtBloomA.width, bh = rtBloomA.height;
    bloomExtractMat.uniforms.tSrc.value = hdr.texture;
    quad.material = bloomExtractMat;
    renderer.setRenderTarget(rtBloomA);
    renderer.render(quadScene, quadCam);

    // 2 輪四分之一解析度柔光高斯模糊（超廣角柔暈、GPU 僅 ~0.3 ms）
    quad.material = bloomBlurMat;
    for (const step of [1.4, 2.8]) {
      bloomBlurMat.uniforms.tSrc.value = rtBloomA.texture;
      bloomBlurMat.uniforms.uDir.value.set(step / bw, 0);
      renderer.setRenderTarget(rtBloomB);
      renderer.render(quadScene, quadCam);

      bloomBlurMat.uniforms.tSrc.value = rtBloomB.texture;
      bloomBlurMat.uniforms.uDir.value.set(0, step / bh);
      renderer.setRenderTarget(rtBloomA);
      renderer.render(quadScene, quadCam);
    }
  }

  const exp = renderer.toneMappingExposure;
  const bloomI = useBloom ? bloomStrength : 0;

  if (photo) {
    const u = photoMat.uniforms;
    u.tColor.value = rtScene.texture;
    u.tDepth.value = rtScene.depthTexture;
    u.uPixel.value.set(1 / rtScene.width, 1 / rtScene.height);
    u.uClip.value.set(camera.near, camera.far);
    u.uFocus.value = camera.position.distanceTo(controls.target);
    u.uSamples.value = poster ? 40 : 16;
    u.uRadius.value = Math.min(10, rtScene.height * 0.0054);
    quad.material = photoMat;
    renderer.setRenderTarget(rtDofB);
    renderer.render(quadScene, quadCam);
  }
  if (focusMode !== 'tilt') {
    compositeMat.uniforms.tScene.value = photo ? rtDofB.texture : hdr.texture;
    compositeMat.uniforms.tBloom.value = rtBloomA.texture;
    compositeMat.uniforms.uBloomI.value = bloomI;
    compositeMat.uniforms.uBg.value.copy(savedBg);
    compositeMat.uniforms.uExposure.value = exp;
    quad.material = compositeMat;
    renderer.setRenderTarget(null);
    renderer.render(quadScene, quadCam);
    return;
  }

  // 人潮合成已占用 B 時，水平柔焦另寫入 A，保留城市底圖及煙火。
  const w = rtScene.width, h = rtScene.height;
  if (reuse && !rtDofA) rtDofA = new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,depthBuffer:false});
  const horizontal = reuse ? rtDofA : rtDofB;
  dofHMat.uniforms.tSrc.value = hdr.texture;
  // 同一構圖輸出到不同尺寸時，焦外半徑跟短邊等比。上限避免取樣間距太大。
  const blurStep = Math.min(1.82, Math.max(.54, Math.min(w, h) / 820));
  dofHMat.uniforms.uDir.value.set(blurStep / w, 0);
  quad.material = dofHMat;
  renderer.setRenderTarget(horizontal);
  renderer.render(quadScene, quadCam);

  dofFinalMat.uniforms.tSrc.value = horizontal.texture;
  dofFinalMat.uniforms.tBloom.value = rtBloomA.texture;
  dofFinalMat.uniforms.uBloomI.value = bloomI;
  dofFinalMat.uniforms.uDir.value.set(0, blurStep / h);
  dofFinalMat.uniforms.uBg.value.copy(savedBg);
  dofFinalMat.uniforms.uExposure.value = exp;
  quad.material = dofFinalMat;
  renderer.setRenderTarget(null);
  renderer.render(quadScene, quadCam);
}

const shell = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
const shellEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ transparent: true }));
solid.add(shell, shellEdges);

// ---------- 逐棟建物顏色查詢貼圖（256×256 RGBA，最多支援 65,536 棟，1 draw call 即時改色） ----------
const BLD_TEX_W = 256;
const bldColorData = new Uint8Array(BLD_TEX_W * BLD_TEX_W * 4);
const bldColorTex = new THREE.DataTexture(bldColorData, BLD_TEX_W, BLD_TEX_W, THREE.RGBAFormat, THREE.UnsignedByteType);
bldColorTex.magFilter = bldColorTex.minFilter = THREE.NearestFilter;
bldColorTex.needsUpdate = true;

// 共用表現法 uniforms（跨風格共用，切換風格時表現法與我家／POI 狀態不丟失）
const exprUniforms = {
  uBldColorTex: { value: bldColorTex },
  uMode: { value: 0 },                                  // 0=原色 1=單色 2=我家 3=POI
  uMonoColor: { value: new THREE.Color(MONO_PALETTE[0].color) },
  uLandmarkColor: { value: 1.0 },                       // 1=地標原色 0=融入模型色
  uPoiDim: { value: 0.55 },
  uHomeXZ: { value: new THREE.Vector2(0, 0) },          // Three.js 公尺座標 (x_east, z_south = -y_north)
  uHomeBid: { value: -1 },
  uRippleR: { value: 0 },
  uRippleMaxR: { value: 600 },
  uRippleGrad: { value: 1.0 },
  uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5) },
};

// ---------- 材質（依風格延遲建立與快取） ----------
const COMMON_GLSL = /* glsl */`
  float hsh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float vnoise2(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hsh(vec3(i, 0.0)), b = hsh(vec3(i + vec2(1.0, 0.0), 0.0));
    float c = hsh(vec3(i + vec2(0.0, 1.0), 0.0)), d = hsh(vec3(i + vec2(1.0, 1.0), 0.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  ${BREEZE_GLSL}
  vec3 pondColor(vec2 p, float depth, vec3 eye, vec3 sun, float cloud, float time, bool district) {
    float ripple = vnoise2(p * vec2(105., 460.) + vec2(0.0,time*0.85));
    float haze = vnoise2(p * 13.);
    // 讓鄰池共享大尺度色調，保留單池間的水色差。池埂仍只取決於岸距。
    float tint = smoothstep(0.72, 1., depth);
    if (district) tint = clamp(tint * 0.83 + (haze - 0.38) * 0.52, 0., 1.);
    vec3 deep = district ? mix(vec3(0.008,0.031,0.053),vec3(0.067,0.143,0.066),tint)
                         : mix(vec3(0.036,0.079,0.086),vec3(0.111,0.197,0.095),tint);
    deep = district ? mix(deep,vec3(0.019,0.089,0.071),haze*0.36)
                    : mix(deep,vec3(0.059,0.166,0.158),haze*0.72);
    float low = pow(1.0 - abs(eye.y), 2.0);
    vec3 sky = mix(vec3(0.32,0.54,0.74),vec3(0.53,0.58,0.61),cloud);
    float warm = 1.0-smoothstep(0.,0.5,sun.y);
    float gleam = max(0.,dot(reflect(-eye,vec3(0.,1.,0.)),sun));
    float reflection = 0.11 + 0.66*low + (ripple-0.5)*0.075;
    if (district) {
      // 同一片天空跨過不同池埂，迎光面隨視角轉暖，背光面保留水色。
      float facing = smoothstep(0.78,1.0,gleam);
      sky = mix(sky,vec3(1.,0.43,0.21),warm*facing*(1.-cloud));
      reflection = 0.038 + 0.66*low + (ripple-0.5)*0.030 + 0.25*warm*facing;
      reflection += (haze-0.5)*0.045 + 0.08*facing*(1.0-cloud);
    } else sky = mix(sky, vec3(0.89,0.48,0.21),0.68*warm);
    vec3 waterColor = mix(deep,sky,min(1.,reflection));
    waterColor += (district ? vec3(0.078,0.072,0.056) : vec3(0.22,0.21,0.15))*pow(gleam,92.)*ripple*(1.0-cloud);
    vec3 bank = district ? mix(vec3(0.085,0.137,0.049),vec3(0.29,0.235,0.14),haze*ripple)
                         : mix(vec3(0.14,0.216,0.052),vec3(0.45,0.34,0.16),haze*ripple);
    float wet = district ? smoothstep(0.37,0.57,depth) : smoothstep(0.18,0.32,depth);
    // 沿既有池埂距離漸變，地面與池面共用同一圈濕岸，免再掃一次整張遮罩。
    float edge = smoothstep(0.16,0.38,depth)*(1.0-smoothstep(0.45,0.69,depth));
    bank *= 1.0 - 0.22*edge;
    if (district) {
      float rim = smoothstep(0.13,0.19,depth) * (1.0-smoothstep(0.2,0.32,depth));
      bank = mix(bank, vec3(0.31,0.267,0.17), rim*0.62);
      bank *= 1.0-0.26*edge;
    }
    waterColor = mix(waterColor, vec3(0.135,0.212,0.154), edge*(0.28+0.12*ripple));
    return mix(bank,waterColor,wet) * (0.78 + 0.22*smoothstep(0.26,0.62,depth));
  }
  float cloudMask(vec2 xz, float t){
    vec2 p = xz * 1.15 - vec2(t * 0.032, t * 0.012);
    float n = 0.62 * vnoise2(p) + 0.38 * vnoise2(p * 2.15 + 3.7);
    return smoothstep(0.46, 0.78, n);
  }
`;
const wallUniforms = { uExag: { value: exag } };
let riceMesh, hasFields = false;
const rice = { uRiceStage: { value: 0 }, uRiceWind: { value: 0 }, uRiceTime: { value: 0 }, uWindDir: windDir, uWindAmp: windAmp };
const pondTime = { value: 0 }, pondDistrict = { value: false };
const farmMap = { value: null };
const farmEnabled = { value: false };
const farmReveal = { value: 1 };
let farmStart = 0;
const planLighting = () => plazaLights({
  lamps:feats.lamps, blds, pois, roads, landuse, inside:inSite, dry:dryAt,
  blocked:(x,y)=>picker2D.pick(x,y,0)>=0,
  green:(x,y)=>{
    const {width:w,data}=groundTex.userData.image;
    const i=Math.floor((.5-y/(2*half))*w)*w+Math.floor((.5+x/(2*half))*w);
    return data[i*4+1]>128;
  },
});
const lightPlan = LAB.night && LAB.plaza !== 0 ? planLighting() : null;
const studyPools = {value:null}, shopMap={value:null}, localTime={value:0};
function refreshShopMap(){
  shopMap.value?.dispose();
  shopMap.value=shopMask(streetPlan?.info,blds,half,lowPower ? 512 : 1024);
}
function makeLightMap() {
  if (study) lightPlan.fallback=[];
  const lights=withLanterns(streetLightTexture(roads, half, 1536, LAB.night > 0, lightPlan), townLayer?.lanterns, half);
  if (study) {
    studyPools.value?.dispose();
    refreshShopMap();
    studyPools.value=poolMap(lightPlan,roads,half,lowPower ? 768 : 1536,blds);
  }
  return lights;
}
const groundUniforms = {
  uStudy:studyOn, uStudyPools:studyPools, uShopMap:shopMap, uLocalHour:localTime,
  ...rice, uPondTime: pondTime, uPondDistrict: pondDistrict, uFarmSun: exprUniforms.uSunDir, uFarm: farmMap, uFarmEnabled: farmEnabled, uFarmReveal: farmReveal,
  uDistrictAO:{value:1}, uPaving:{value:1}, uGround: { value: groundTex }, uLanes: laneTex, uLandscape:landscapeMap, uLandscapeEnabled:landscapeEnabled,
  uLights: { value: makeLightMap() },
  uLantern: { value: townLayer?.lanterns?.length ? 1 : 0 },
  uHalf: { value: half },
};
// Artificial light is independent of the time of day. Keep the night palette
// on the terrain and facades while the last windows fade out.
const cityPower = {value:1};
let moonLevel=0, moonAz=215, moonMix=0;
function setMoonlight(dark, level=.65, az=215, shadow=1, blackout=1) {
  const power=1-dark*blackout;
  const moon=level*dark;
  if (moonMix===dark && key.shadow.intensity===shadow && cityPower.value===power && moonLevel===moon && (!dark || moonAz===az)) return;
  const relight=moonAz!==az || !dark || !moonMix;
  key.shadow.intensity=shadow;
  moonMix=dark;
  cityPower.value=power;
  moonLevel=moon;
  moonAz=az;
  applyLook(true,true);
  if (relight) renderer.shadowMap.needsUpdate=true;
  if (!opening) trafficOverlay.group.visible=trafficOn && power>0;
  syncTrafficLight(tTime);
  transitLayer?.animate(cityTime,nightAmount(tTime),power);
}
const duskRig = { value: 1 };    // 逐戶亮燈：1 為每扇窗各有開燈時刻，0 為全城同步淡入
const bevelAmount = { value: 1 };   // 牆角與女兒牆的細倒角，只彎法線、不加幾何
const nightRig = { value: 1 };   // 夜間光池：1 為新版，0 為原本的整片暖光
const canyonAmount = { value: 1 }, canyonMap = { value: canyonTexture(blds, half) };
const glowDensity = cityGlow(blds, meta.size_m);
function signGain() {
  const shops=windowUniforms.uStreetLife.value.x;
  return studyOn.value && current.id==='city' && exprMode==='style' && shops>=0 ? .02+.84*shops : 1;
}
const signClock=study ? {uLocalHour:localTime,uShopDark:{value:0},uShopPower:cityPower,uUseShops:{value:true}} : null;
const boardNight = {get value() {return windowUniforms.uNight.value*cityPower.value;}};
const windowUniforms = {
  uStudy:studyOn, uShopMap:shopMap, uLocalHour:localTime,
  uStreetLife: { value: new THREE.Vector3(-1,-1,-1) },
  uAwake: { value: new THREE.Vector3(1,1,1) },
  uCityPower:cityPower,
  uNight: { value: 0 },
  uWarm: { value: new THREE.Color(WINDOW.warm) },
  uCool: { value: new THREE.Color(WINDOW.cool) },
  uFrac: { value: WINDOW.frac },
};

if(signClock) signClock.uShops=windowUniforms.uStreetLife;
function terrainMaterial(st) {
  const t = st.terrain;
  const g = st.ground;
  const m = new THREE.MeshStandardMaterial({ roughness: t.rough, metalness: 0, shadowSide: THREE.DoubleSide });
  snowRule(m, 'SNOW_MASK', 'snowKeep'); snowRule(m, 'SNOW_SHADE', 'snowShade');
  const u = {
    uRegionTint: st.id === 'city' ? regionTint : neutralTint,
    uSeaOpacity: seaOpacity, uContour: contourStep, uSea: { value: SEA ?? -1e6 }, uRange: { value: seaRange },
    uBed: { value: new THREE.Color(st.water.deep || st.water.color).lerp(new THREE.Color('#023356'), 0.9) },
    uLow: { value: new THREE.Color(t.low) }, uHigh: { value: new THREE.Color(t.high) }, uSlopeC: { value: new THREE.Color(t.slope) },
    uMin: { value: Math.max(meta.height.min_m - BASE, SEA ?? -1e9) }, uMax: { value: meta.height.max_m - BASE },
    uRoadC: { value: new THREE.Color(g.road) }, uTrailC: { value: new THREE.Color(g.trail || g.road) },
    uGreenC: { value: new THREE.Color(g.green) }, uPavedC: { value: new THREE.Color(g.paved) },
    uLaneC: { value: new THREE.Color(g.lane || '#ffffff') }, uLaneI: { value: g.laneI ?? 0.25 },
    uEtch: { value: g.etch ?? 0.0 }, uWarmBase: { value: g.warmBase ?? 0.0 },
    uGrain: { value: g.grain || 0 }, uCurb: { value: g.curb ?? 0.35 },
    uLampC: { value: new THREE.Color(g.lamp || '#ffcf8a') }, uLampI: { value: g.lampI ?? 0.6 },
    uAO: { value: terrainGeo.userData.aoTex }, uAON: { value: surf.N }, uOutdoor: outdoor, uGroundN: { value: st.id === 'city' && LAB.film ? groundNormalTexture(surf) : null }, uTurf: { value: lowPower ? Math.min(LAB.turf, 0.6) : LAB.turf }, uRoadEdge: { value: LAB.edge },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, groundUniforms, weather.uniforms, { uNightRig: nightRig, uDuskRig: duskRig, uCityPower:cityPower, uNight: windowUniforms.uNight, uStreetLife: windowUniforms.uStreetLife, uMode: exprUniforms.uMode });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aElev; attribute float aSlope; varying float vElev; varying float vSlope; varying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvElev = aElev; vSlope = aSlope; vXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\n${study && st.id==='city' ? 'uniform bool uStudy; uniform sampler2D uStudyPools;'+CLOCK_GLSL+SPILL_GLSL : ''} uniform sampler2D uGroundN, uLanes; uniform float uOutdoor; ${st.id === 'city' && LAB.film ? 'uniform mat3 normalMatrix;' : ''} uniform float uPondTime, uTurf, uRoadEdge, uLantern; uniform vec3 uFarmSun, uRegionTint, uStreetLife; uniform vec2 uWindDir; uniform float uNightRig, uDuskRig, uWindAmp, uRiceStage, uRiceWind, uRiceTime; uniform float uSeaOpacity, uContour, uSea, uRange; uniform vec3 uBed, uLow, uHigh, uSlopeC, uRoadC, uTrailC, uGreenC, uPavedC, uLaneC, uLampC; uniform float uMin, uMax, uHalf, uGrain, uCurb, uLaneI, uEtch, uWarmBase, uLampI, uNight, uCityPower, uAON, uMode, uCloud, uRain, uWeatherTime; uniform sampler2D uGround, uLights, uAO, uFarm, uLandscape; uniform bool uLandscapeEnabled; uniform float uFarmReveal, uPaving, uDistrictAO; uniform bool uFarmEnabled, uPondDistrict; varying float vElev; varying float vSlope; varying vec2 vXZ;`)
      .replace('#include <color_fragment>', /* glsl */`
        float te = clamp((vElev - uMin) / max(1.0, uMax - uMin), 0.0, 1.0);
        vec3 tc = mix(uLow, uHigh, smoothstep(0.0, 1.0, te));
        tc = mix(tc, uSlopeC, smoothstep(0.12, 0.55, vSlope));
        // 草地與裸土的明暗用連續雜訊。原本每 2.9 公尺一格的隨機明暗，近看是一片方塊。
        vec2 turf = vXZ * 1000.0;
        float gr = uTurf > 0.5 ? clamp(0.5 + (0.9 * (vnoise2(turf * 0.21) - 0.5) + 0.6 * (vnoise2(turf * 0.62 + 7.1) - 0.5)) * (1.0 - smoothstep(0.6, 3.0, fwidth(turf.x) + fwidth(turf.y))) + 0.7 * (vnoise2(turf * 0.035 + 3.3) - 0.5), 0.0, 1.0) : hsh(vec3(floor(vXZ * 350.0), 1.0));
        tc *= 0.96 + 0.08 * gr;
        vec2 guv = vec2(vXZ.x * 1000.0 + uHalf, -vXZ.y * 1000.0 + uHalf) / (2.0 * uHalf);
        vec4 gm = texture2D(uGround, guv);
        float paved = 1.0;
        if (uPaving < 1.0) {
          // A few off-centre origins spread through the grid and meet.
          vec2 p=guv*3.5;
          p+=.14*vec2(sin(p.y*5.1),sin(p.x*4.2));
          float arrival=1.;
          for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++) {
            vec2 cell=floor(p)+vec2(float(i),float(j));
            vec2 seed=cell+.2+.6*vec2(hsh(vec3(cell,3.)),hsh(vec3(cell,5.)));
            vec2 d=abs(p-seed);
            arrival=min(arrival,.54*(d.x+d.y)+.17*hsh(vec3(cell,1.)));
          }
          paved=smoothstep(arrival*.88,arrival*.88+.115,uPaving);
        }
        vec3 ltex = texture2D(uLights, guv).rgb * paved;
        vec3 greenCol = mix(uGreenC, vec3(0.49, 0.67, 0.52), step(2.5, uMode) * 0.7);
        float turfPx = fwidth(turf.x) + fwidth(turf.y);   // 導數要在分支外算
        if (uTurf > 0.5 && gm.g > 0.004) {
          // 草色在幾十公尺的尺度上偏黃或偏綠，坡面不再是同一塊綠布。沒有草的地方不算。
          float dry = vnoise2(turf * 0.013 + 11.0) * 0.6 + vnoise2(turf * 0.05) * 0.4;
          greenCol *= mix(vec3(0.90, 0.97, 0.93), vec3(1.14, 1.05, 0.86), smoothstep(0.30, 0.72, dry));
          if (uTurf > 0.8) {
            // 芒草與灌叢：向陽面亮、背陽面暗的小草叢。草叢小於像素時淡掉，遠看不會閃。
            vec2 lean = uFarmSun.xz / max(length(uFarmSun.xz), 0.2) * 1.7;
            float rise = vnoise2(turf * 0.17) - vnoise2((turf + lean) * 0.17) + 0.55 * (vnoise2(turf * 0.46 + 3.7) - vnoise2((turf + lean) * 0.46 + 3.7));
            greenCol *= 1.0 + 0.62 * clamp(rise, -0.5, 0.5) * (1.0 - smoothstep(1.0, 4.5, turfPx));
            // 近看時補上一公尺以下的草尖，否則草地會糊成一團。
            if (turfPx < 1.3) greenCol *= 1.0 + 0.46 * (vnoise2(turf * 1.9 + 9.1) - vnoise2((turf + lean * 0.24) * 1.9 + 9.1) + 0.6 * (vnoise2(turf * 4.3) - vnoise2((turf + lean * 0.11) * 4.3))) * (1.0 - smoothstep(0.35, 1.3, turfPx));
          }
        }
        tc = mix(tc, greenCol * (0.95 + 0.09 * gr), gm.g * 0.85);
        // 屋旁空地的邊緣長進草裡，不是一圈均勻的淡色暈。鋪面廣場（滿格）不受影響。
        float yard = gm.b * (uTurf > 0.5 && gm.b > 0.004 && gm.b < 0.66 ? 0.45 + 0.55 * smoothstep(0.30, 0.66, vnoise2(turf * 0.62 + 5.0) * 0.55 + vnoise2(turf * 1.7) * 0.45) : 1.0);
        tc = mix(tc, uPavedC, yard * 0.88);
        ${SEA === null || !LAB.turf ? '' : `if (uTurf > 0.5) {
          // 近海的陡坡是岩石，不是草皮。
          float alt = vElev - uSea;
          float crag = smoothstep(0.52, 0.92, vSlope) * step(0.3, alt) * (1.0 - smoothstep(16.0, 40.0, alt));
          if (crag > 0.01) tc = mix(tc, vec3(0.315, 0.295, 0.26) * (0.70 + 0.60 * vnoise2(turf * 0.31 + 5.0)) * (0.84 + 0.32 * vnoise2(vec2((turf.x + turf.y) * 0.12, vElev * 0.9))), crag * 0.88);
        }`}
        float pond = 0.0;
        if (uFarmEnabled) {
          vec3 underlay = tc;
          vec4 farm = texture2D(uFarm, guv);
          float mask = (1.0 - smoothstep(0.0, 0.25, gm.r + gm.a)) * (1.0 - farm.a);
          pond = mask * smoothstep(0.02, 0.15, farm.b);
          float field = mask * (1.0 - pond) * smoothstep(0.015, 0.30, farm.r) * (1.0-smoothstep(0.23,0.46,vSlope));
          float maturity = smoothstep(0.27, 0.90, farm.r);
          float angle = 3.141593 * farm.g;
          float phase = dot(vXZ * 1000.0, vec2(sin(angle),cos(angle))) * 1.45;
          float rows = cos(phase) * (1.0 - smoothstep(1.0, 3.1, fwidth(phase)));
          // Keep adjacent mixed fields related while breaking up flat interiors.
          float ripeness = maturity;
          if (field > 0.0 && uRiceStage < 0.5) ripeness = clamp(maturity + 0.16*(vnoise2(vXZ*31.0)-0.5),0.0,1.0);
          vec3 crop = mix(vec3(0.12,0.23,0.064), vec3(0.66,0.53,0.17), ripeness * ripeness);
          if (uRiceStage > 0.5 && field > 0.0) {
            // 以模型公尺為基準，風帶跨越田界，細部的反光沿田行偏轉。
            vec2 metres = vXZ * 1000.0;
            vec2 wind = uWindDir;
            vec2 grainDir = vec2(cos(angle), -sin(angle));
            float along = dot(metres, wind);
            float across = dot(metres, vec2(-wind.y,wind.x));
            float gust = gustAt(along,across,10.,uRiceTime);
            float wave = sin(along * 0.070 - uRiceTime * 0.65449847 + 3.2 * gust);
            float bend = uRiceWind * min(1.5, uWindAmp) * smoothstep(-0.68, 1.0, wave) * (0.35 + 0.65*gust);
            float tipPhase = dot(metres,grainDir) * 2.1 + phase * 0.3;
            float tips = sin(tipPhase + 3.5*bend);
            float glint = 0.21 * bend + 0.06 * uRiceWind * (gust - 0.5);
            float cropNoise = vnoise2(metres * 0.04) - 0.5;
            float m = clamp(maturity + 0.14 * cropNoise, 0.0, 1.0);
            vec3 green = mix(vec3(0.082,0.236,0.023),vec3(0.31,0.49,0.055), m);
            vec3 gold = mix(vec3(0.33,0.43,0.02),vec3(0.91,0.48,0.025),smoothstep(0.05,0.91,m));
            vec3 mud = mix(vec3(0.155,0.092,0.04),vec3(0.42,0.30,0.15), m);
            if (uRiceStage == 4.0) crop = mud * (0.93 + 0.16*rows);
            else if (uRiceStage == 5.0 || uRiceStage == 1.0) {
              float sky = 1.0 - abs(normalize(cameraPosition - vec3(vXZ.x, vElev*0.001, vXZ.y)).y);
              crop = mix(mud, vec3(0.42,0.63,0.76), 0.36 + 0.56*sky + 0.12*cropNoise);
              if (uRiceStage == 1.0) crop = mix(crop, green, 0.43 + 0.26*rows);
            } else if (uRiceStage == 7.0) crop = mix(mud, vec3(0.72,0.52,0.19),0.36+0.24*rows);
            else if (uRiceStage == 6.0) crop = mix(green,gold,0.23 + 0.52*m);
            else crop = uRiceStage == 2.0 ? green : gold;
            crop = mix(crop * (0.91 + 0.12*m + 0.12*cropNoise), vec3(0.96,0.89,0.49), glint);
            rows += 0.28 * tips * (1.0 - smoothstep(1.0, 3.1, fwidth(tipPhase)));
          }
          // 草帶依離岸距離淡出，在既有材質內完成，不新增網格或貼圖。
          if (uPondDistrict && farm.g>0.0 && farm.r<0.015) {
            float verge = farm.g * mask * (1.0 - gm.b) * (1.0 - smoothstep(0.0,0.015,farm.r));
            tc = mix(tc, mix(uGreenC,vec3(0.19,0.23,0.082),0.59)*(0.9+0.2*gr),0.88*verge);
          }
          // 保留狹長田埂的陰影，遠看仍能辨認連片稻田的分界。
          crop *= 0.82 + 0.18*smoothstep(0.20,0.49,farm.r);
          tc = mix(tc, mix(uGreenC, crop, 0.96) * (0.96 + 0.05 * rows + 0.1 * gr), field);
          if (pond > 0.0) tc = mix(tc, pondColor(vXZ, farm.b, normalize(cameraPosition-vec3(vXZ.x,vElev*0.001,vXZ.y)),uFarmSun,uCloud,uPondTime,uPondDistrict), pond);
          tc = mix(underlay,mix(tc, vec3(0.56,0.47,0.30), farm.a),uFarmReveal);
          pond *= uFarmReveal;
        }
        if (uLandscapeEnabled) {
          vec4 district = texture2D(uLandscape, guv);
          tc = mix(tc,district.rgb*(0.94+0.12*gr),district.a*0.85*(1.0-smoothstep(.68,.96,gm.b)));
        }
        if (uMode < 0.5) tc *= mix(vec3(1.0),uRegionTint,(1.0-uNight)*(1.0-gm.b));
        // 道路遮罩每格約 1.2 公尺。以周圍四點平均後的值畫路緣，近看是連續的線；取五點最大值判斷車道或步道，路邊不會多出一圈步道色。
        float px = 1.5 / 2048.0;
        vec4 nb = vec4(texture2D(uGround, guv + vec2(px, 0.0)).r, texture2D(uGround, guv - vec2(px, 0.0)).r, texture2D(uGround, guv + vec2(0.0, px)).r, texture2D(uGround, guv - vec2(0.0, px)).r);
        float rAvg = 0.25 * (nb.x + nb.y + nb.z + nb.w), rs = (gm.r + 2.0 * rAvg) / 3.0;
        float isTrail = 1.0 - smoothstep(0.6, 0.9, uRoadEdge > 0.5 ? max(gm.r, max(max(nb.x, nb.y), max(nb.z, nb.w))) : gm.r);
        // 濕路的反光、粗糙度與夜光共用同一條平滑路緣，否則雨夜的路邊會是一格一格的鋸齒。
        float roadS = smoothstep(0.36, 0.62, rs) * (1.0 - isTrail);
        vec3 rc = mix(uRoadC, uTrailC, isTrail);
        float grain = hsh(vec3(floor(vXZ * 2500.0), 5.0));
        rc *= 1.0 - uGrain + 2.0 * uGrain * grain;
        // 下雨時柏油路面濕潤變深＋有機積水反光層次
        if (uRain > 0.0) {
          float isCarRoad = uRoadEdge > 0.5 ? roadS : smoothstep(0.7, 0.95, gm.r);
          float puddleN = smoothstep(0.38, 0.78, vnoise2(vXZ * 16.0) * 0.65 + vnoise2(vXZ * 48.0) * 0.35);
          rc *= 1.0 - (0.30 + 0.16 * puddleN) * uRain * isCarRoad;
        }
        float roadMix = min(1.0, gm.r * 1.6) * mix(1.0, 0.75, isTrail) * mix(1.0, 0.28, uEtch);
        if (uRoadEdge > 0.5) roadMix = mix(smoothstep(0.34, 0.60, rs), min(1.0, gm.r * 1.6) * 0.75, isTrail) * mix(1.0, 0.28, uEtch);
        tc = mix(tc, rc, roadMix*paved);
        // 近看時由立體標線接手，貼圖上的模糊中線淡出。
        float laneFar = ${st.id === 'city' ? 'uMode < 0.5 ? smoothstep(0.35, 1.1, length(fwidth(vXZ)) * 1000.0) : 1.0' : '1.0'};
        tc = mix(tc, uLaneC, clamp(ltex.g * uLaneI, 0.0, 0.92) * laneFar);
        float edge = (uRoadEdge > 0.5 ? 0.62 * smoothstep(0.38, 0.54, rs) * (1.0 - smoothstep(0.56, 0.90, rs)) : clamp(abs(gm.r - rAvg) * 4.0, 0.0, 1.0)) * (1.0 - isTrail);
        tc *= 1.0 - uCurb * edge*paved;
        // 步道是地表材質的一部分，與車道、路燈分開，隨主題和光影變化。
        vec3 pathColor = mix(uTrailC, vec3(0.56, 0.42, 0.26), 0.46);
        tc = mix(tc, pathColor * (0.83 + 0.28 * grain), gm.a * 0.84);
        ${SEA === null ? '' : `
        float depthM = uSea - vElev;
        if (depthM > 0.0 && pond < 0.1) {
          float t = clamp(depthM / uRange, 0.0, 1.0);
          vec3 bed = mix(mix(uLow, vec3(0.065,0.40,0.34), 0.72), uBed, pow(t, 0.42));
          // 水面淡去時同步減弱海床的深藍染色，讓淺灘與深槽仍有明暗差。
          vec3 bare = mix(vec3(0.61,0.55,0.38), vec3(0.105,0.19,0.21), sqrt(t));
          bed = mix(bed, bare, 1.0 - smoothstep(0.0,0.26,uSeaOpacity));
          tc = mix(tc, bed * (1.0 - 0.25 * min(vSlope, 1.0)), smoothstep(0.0, 2.0, depthM));
          if (uContour > 0.0) {
            float band = depthM / uContour;
            float px = max(0.001, fwidth(band));
            float ink = 1.0 - smoothstep(0.12 * px, 1.1 * px, abs(fract(band + 0.5) - 0.5));
            tc = mix(tc, vec3(0.83, 0.99, 0.96), ink * 0.66 * (1.0 - smoothstep(0.25, 0.7, px)));
          }
        }`}
        float groundAO = mix(1.0, texture2D(uAO, (guv * uAON + 0.5) / (uAON + 1.0)).r, uDistrictAO);
        tc *= groundAO;
        // 積雪：車道被輪胎壓成深色濕路，路邊堆著剷開的雪；樹下、屋簷下與水裡較少。
        float snowKeep = 1.0, snowShade = mix(0.62, 1.0, groundAO);
        ${LAB.snow ? `if (uSnow.k > 0.003) {
          float slush = snowNoise(turf * 0.16 + 3.1) * 0.40 + snowNoise(turf * 0.75) * 0.34 + snowNoise(turf * 2.3) * 0.26;
          float worn = roadS * smoothstep(0.62, 1.0, rs);
          // 每條車道兩道輪胎痕壓到見柏油，車道中間留一層薄雪，路緣是剷開的雪堆。路口被各方向的車壓過，沒有明顯痕跡。
          vec4 ln = texture2D(uLanes, vec2(guv.x, 1.0 - guv.y));
          float roadW = max(ln.g * 31.875, 3.0), across = ln.r * 31.875 - 16.0, lanePx = fwidth(turf.x) + fwidth(turf.y);
          float laneW = roadW / max(1.0, floor(roadW / 3.2 + 0.35)), inLane = (fract((across + roadW * 0.5) / laneW) - 0.5) * laneW;
          float wander = 0.16 * (snowNoise(turf * 0.06 + 5.0) - 0.5) * 2.0;
          float tyre = 1.0 - smoothstep(0.24, 0.62, abs(abs(inLane + wander) - 0.80));
          float between = (0.30 + 0.34 * smoothstep(0.25, 0.75, slush)) * (1.0 - 0.94 * tyre);
          float known = ln.a * (1.0 - ln.b) * (1.0 - smoothstep(0.8, 2.4, lanePx));
          float flatKeep = 0.05 + 0.20 * smoothstep(0.35, 0.80, slush);
          float bank = smoothstep(roadW * 0.5 - 1.5, roadW * 0.5 - 0.5, abs(across) + 0.5 * slush) * ln.a * (1.0 - ln.b);
          snowKeep = mix(1.0, max(mix(flatKeep, between, known), 0.85 * bank) + 0.12 * uSnow.falling, worn);
          snowKeep *= mix(1.0, 0.62 + 0.38 * slush, gm.a);
          snowKeep *= smoothstep(0.02, 0.42, groundAO + 0.20 * slush) * (1.0 - pond);
          ${SEA === null ? '' : 'snowKeep *= 1.0 - smoothstep(-0.8, 0.1, uSea - vElev);'}
          snowShade *= mix(1.0, mix(0.76, 0.95, bank), worn);
          tc = mix(tc, tc * 0.62, worn * uSnow.k * (1.0 - 0.8 * uNight));   // 融雪打濕的柏油
        }` : ''}
        // 多雲移動雲影（白天與傍晚柔和投射在山坡與市區上，加強立體雲層高空懸浮感）
        if (uCloud > 0.01 ${LAB.air && st.id==='city' ? '&& uVeil.w<.5' : ''}) {
          float cm = cloudMask(vXZ, uWeatherTime);
          tc *= 1.0 - 0.30 * uCloud * cm * (1.0 - 0.75 * uNight);
        }
        // 夜間地表保留月光層次（在正確 sRGB 管線下呈現沉穩藍調暮色，襯托路燈與窗光）
        tc *= mix(1.0, 0.34, uNight);
        diffuseColor.rgb = tc;
        #include <color_fragment>`)
      .replace('#include <opaque_fragment>', `
        if (uPondDistrict) outgoingLight -= (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * (0.88 * pond);
        // 雨天是漫射光，濕路面不該映出銳利的太陽，否則整段路會變成死白。
        ${LAB.clear ? 'outgoingLight -= reflectedLight.directSpecular * 0.85 * uRain;' : ''}
        #include <opaque_fragment>`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
        // 柏油被輪胎磨得比泥土光滑，逆光時路面會泛光。
        roughnessFactor = mix(roughnessFactor, 0.72, roadS * uOutdoor);
        roughnessFactor = mix(roughnessFactor, uPondDistrict ? 0.43 : 0.18, pond);
        if (uRain > 0.01) {
          float roadR = uRoadEdge > 0.5 ? roadS : smoothstep(0.68, 0.95, gm.r);
          float pud = smoothstep(0.35, 0.76, vnoise2(vXZ * 16.0) * 0.65 + vnoise2(vXZ * 48.0) * 0.35);
          // 積水路面光滑鏡面反射＋周邊潮濕地面微降粗糙度
          roughnessFactor = mix(roughnessFactor, mix(0.24, 0.09, pud), roadR * uRain);
          roughnessFactor = mix(roughnessFactor, 0.58, (1.0 - roadR) * uRain * 0.42);
        }`)
      .replace('#include <normal_fragment_maps>', st.id === 'city' && LAB.film ? `#include <normal_fragment_maps>
        { vec2 lean = texture2D(uGroundN, (guv * uAON + 0.5) / (uAON + 1.0)).rg; normal = normalize(normalMatrix * vec3(lean.x, 1.0, lean.y)); }` : '#include <normal_fragment_maps>')
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        {
          float roadM = uRoadEdge > 0.5 ? roadS : smoothstep(0.65, 0.95, gm.r);
          // 燈光圖是由上往下投影的，落在陡坡會被拉成長條；坡面離燈較遠、又不正對燈，本來就該暗。
          if (uNightRig > 0.5) ltex.rb *= 1.0 - vec2(0.45, 0.78) * smoothstep(0.32, 0.95, vSlope) * (1.0 - roadM);
          if (uNight > 0.0) {
            // 寫實城市夜間路燈：細緻針點燈芯＋克制琥珀柔光暈＋區域暖冷色溫微變（不再變成亮黃大條帶）
            float lampTone = vnoise2(vXZ * 4.5);
            vec3 amberC = mix(vec3(1.0, 0.70, 0.36), vec3(1.0, 0.87, 0.68), smoothstep(0.35, 0.72, lampTone));
            ${study && st.id==='city' ? 'if(uStudy && uMode<.5){'+POOL_GLSL+'}' : ''}
            float lampCore = pow(ltex.r, 1.9);
            float lampHalo = pow(ltex.r, 0.80) * 0.48;
            float lampGain = (0.82 + 0.42 * min(1.0, uLampI)) * (1.0 + 0.36 * uRain);
            float lampWake = 0.05 + 0.24 * vnoise2(vXZ * 5.0 + 3.7);
            lampGain *= mix(1.0, smoothstep(lampWake, lampWake + 0.05, uNight) * mix(0.62, 1.0, uNight) / max(uNight, 0.05), uDuskRig);
            totalEmissiveRadiance += mix(amberC, vec3(1.0, 0.95, 0.84), lampCore * 0.62) * (lampCore * mix(1.18, 1.05, uNightRig) + lampHalo * mix(1.0, 0.34, uNightRig)) * uNight * lampGain;

            // 濕路上的反光受視角和積水影響，沿視線朝路燈拉長。
            if (uRain > 0.01 && roadM > 0.01) {
              vec2 viewXZ = cameraPosition.xz - vXZ;
              vec2 dir = viewXZ * vec2(1.0, -1.0) / max(0.001, length(viewXZ));
              float broken = vnoise2(vXZ * 370.0 + uWeatherTime * 0.43);
              vec2 delta = dir * (2.0 + broken) / (2.0 * uHalf);
              float glint = 0.0;
              for (int i = 1; i <= 4; i++) {
                vec2 sampleAt=guv-delta*float(i);
                ${study && st.id==='city' ? 'if(uStudy && uMode<.5 && texture2D(uShopMap,sampleAt).a>.5) break;' : ''}
                glint += texture2D(uLights,sampleAt).r * (1.0 - 0.18 * float(i));
              }
              totalEmissiveRadiance += amberC * glint * (0.3 + broken) * uNight * uRain * roadM * mix(1.0, 0.35, uNightRig);
              if (uNightRig > 0.01) {
                // 雨夜的主角是倒影：路燈與店招在濕柏油上沿視線拉長，被積水與車痕打斷；店招顏色為示意。
                float ripple = vnoise2(vec2(dot(vXZ, vec2(-dir.y, -dir.x)) * 1350.0, dot(vXZ, vec2(dir.x, -dir.y)) * 240.0) + uWeatherTime * 0.31);
                float streak = 0.0;
                for (int i = 1; i <= 7; i++){
                  vec2 sampleAt=guv-dir*(float(i)*3.6+ripple*2.2)/(2.*uHalf);
                  ${study && st.id==='city' ? 'if(uStudy && uMode<.5 && texture2D(uShopMap,sampleAt).a>.5) break;' : ''}
                  streak+=texture2D(uLights,sampleAt).r*(1.-float(i)*.11);
                }
                vec3 signs = vec3(0.0);
                ${study && st.id==='city' ? `if(uStudy && uMode<.5){
                  // Walk away from the eye. A building blocks the remaining reflection.
                  vec3 reflected=vec3(0.);
                  for(int j=0;j<9;j++){
                    vec2 at=guv-dir*(float(j)*1.55+ripple*.85)/(2.*uHalf);
                    vec4 hit=texture2D(uShopMap,at);
                    if(hit.a>.5) break;
                    reflected+=shopSpill(hit,uNight)*(1.-float(j)*.105);
                  }
                  totalEmissiveRadiance+=reflected*.19*uNight*uRain*roadM*(.35+.65*ripple);
                }else` : ''}
                for (int i = 0; i < 5; i++) {
                  vec2 q = (vXZ + vec2(-dir.x, dir.y) * float(i) * 0.0040) * 62.0, c = floor(q);
                  vec2 f = fract(q) - 0.5 - (vec2(hsh(vec3(c, 2.0)), hsh(vec3(c, 4.0))) - 0.5) * 0.5;
                  float pick = hsh(vec3(c, 8.0));
                  vec3 tone = pick < 0.34 ? vec3(1.0, 0.20, 0.12) : pick < 0.60 ? vec3(1.0, 0.58, 0.20) : pick < 0.74 ? vec3(0.16, 0.66, 0.42) : pick < 0.86 ? vec3(0.34, 0.56, 1.0) : vec3(1.0, 0.86, 0.66);
                  signs += tone * step(0.70, hsh(vec3(c, 6.0))) * smoothstep(0.30, 0.0, length(f)) * (1.0 - 0.17 * float(i));
                }
                float cut = smoothstep(0.36, 0.72, ripple), wetP = 0.45 + 0.55 * smoothstep(0.30, 0.70, vnoise2(vXZ * 60.0));
                totalEmissiveRadiance += (amberC * streak * 0.58 * (0.45 + 0.55 * cut) + signs * smoothstep(0.02, 0.25, ltex.b) * 0.20 * (0.4 + 0.6 * cut)) * wetP * uNight * uRain * roadM * uNightRig;
              }
            }
          }
          // 低調街道環境漫射底光（勾勒城市路網脈絡，絕不過曝成螢光黃）
          float dayWarm = uWarmBase * 0.44 * (1.0 - 0.76 * uNight);
          float nightWash = uNight * mix(0.79 + 0.21 * uRain * roadM, mix(0.66, 0.34, uRain * roadM), uNightRig);
          if (uStreetLife.x >= 0.0 && uMode < 0.5) {
            // 商街溢光與路燈分開，關店後仍可讀出道路。
            ${study && st.id==='city' ? 'if(uStudy && uNight>0.) nightWash=0.;' : ''}
            nightWash *= 0.38 + 1.01 * uStreetLife.x;
            float spill = smoothstep(0.018,0.28,ltex.b) * (0.3 + 0.7 * roadM);
            totalEmissiveRadiance += vec3(0.052,0.031,0.023) * spill * uNight * uStreetLife.z;
          }
          totalEmissiveRadiance += vec3(1.0, 0.38, 0.085) * ltex.b * dayWarm + mix(vec3(1.0, 0.38, 0.085), mix(vec3(1.0, 0.50, 0.19), vec3(1.0, 0.72, 0.43), smoothstep(0.35, 0.72, vnoise2(vXZ * 4.5))), uNightRig) * ltex.b * nightWash;
          if (uLantern > 0.5 && uNight > 0.0) {
            float glow = texture2D(uLights, guv).a;
            totalEmissiveRadiance += mix(vec3(1.0, 0.21, 0.05), vec3(1.0, 0.45, 0.16), glow) * glow * 0.76 * uNight;
          }
          ${LAB.snow ? 'totalEmissiveRadiance *= 1.0 + 0.7 * uSnow.k * snowKeep * uNight;   // 燈光落在雪地上比柏油亮' : ''}
          totalEmissiveRadiance *= uCityPower;
        }`);
    sh.uniforms.uRain = surfaceRain;
    if (LAB.air && st.id==='city') air.install(sh);
  };
  m.customProgramCacheKey = () => 'terrain-v14-' + st.id;
  return m;
}

// 桌面往外淡進背景：原本 60 單位見方的平面在低角度會露出一條地平線。加上抖動，避免大片漸層出現色階。
function tableMaterial(color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, dithering: true });
  if (!LAB.table) return m;
  m.transparent = true;
  m.defines.SOFT_TABLE = '0.11';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTableFade = tableFade;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTable;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTable = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTable; uniform vec2 uTableFade;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.a = 1.0 - smoothstep(uTableFade.x, uTableFade.y, length(vTable));');
  };
  m.customProgramCacheKey = () => 'table-v3';
  return m;
}
const slabBounce = { value: 0 };
function wallMaterial(st) {
  const w = st.wall;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, shadowSide: THREE.DoubleSide });
  snowRule(m, 'SNOW_ADD', 'snowCap');   // 切面最上緣露出一層雪的厚度
  const u = { uSnowSea: { value: (SEA ?? -1e6) * S }, uStrata: { value: strataTexture(w.strata, 0.04, 3) }, uScale: { value: w.scale } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, wallUniforms, { uBounce: slabBounce, uFillFrom: exprUniforms.uSunDir });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSurf; attribute float aU; varying float vSurf; varying float vU; varying float vY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf; vU = aU; vY = position.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nuniform sampler2D uStrata; uniform float uSnowSea, uScale, uExag, uBounce; uniform vec3 uFillFrom; varying float vSurf; varying float vU; varying float vY;`)
      .replace('#include <color_fragment>', /* glsl */`
        float d = vSurf - vY;
        float wob = 0.012 * sin(vU * 0.0042) + 0.006 * sin(vU * 0.017 + 1.7) + 0.003 * sin(vU * 0.061);
        // 上層順著地表、下層水平。切面比 0.32 高很多時，過渡太急會讓地層繞成一圈一圈，所以隨高度放寬。
        float c = mix(d, 0.32 - vY, smoothstep(0.015, 0.015 + max(0.185, 1.7 * (vSurf - 0.32)), d)) + wob;
        vec3 sc = texture2D(uStrata, vec2(0.5, fract(c * 2.2 * uScale))).rgb;
        sc = mix(sc * 0.74, sc, smoothstep(0.0, 0.0035 * uExag, d));
        float gr = hsh(vec3(floor(vU * 0.6), floor(vY * 900.0), 2.0));
        sc *= 0.95 + 0.09 * gr;
        diffuseColor.rgb = sc;
        float snowEdge = 0.0030 + 0.0014 * sin(vU * 0.031) + 0.0008 * sin(vU * 0.13 + 1.0), snowCap = (1.0 - smoothstep(snowEdge * 0.8, snowEdge, d)) * step(uSnowSea * uExag + 0.0004, vSurf);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // 只補背光面：受光面已經夠亮，再加反光會把岩層線洗掉。
        vec3 sunV = normalize((viewMatrix * vec4(uFillFrom, 0.0)).xyz);
        totalEmissiveRadiance += diffuseColor.rgb * uBounce * mix(0.62, 1.0, smoothstep(0.0, 0.25, vSurf - vY)) * (1.0 - smoothstep(-0.05, 0.40, dot(normalize(vNormal), sunV)));`);
  };
  m.customProgramCacheKey = () => 'wall-v6-' + st.id;
  return m;
}

function buildingMaterial(st) {
  const b = st.building;
  const m = new THREE.MeshStandardMaterial({ color: b.color, roughness: b.rough, metalness: 0, emissive: 0x000000 });
  // 各主題已有獨立的材質快取，讓編譯器移除其他主題才用到的著色分支。
  m.defines.CITY_STYLE = st.id === 'city' ? 1 : 0;
  snowRule(m, 'SNOW_ADD', 'snowLedge');
  const u = {
    uLights: groundUniforms.uLights, uLantern: groundUniforms.uLantern,
    uHalf: groundUniforms.uHalf,
    uFacade: { value: b.facade ?? 0.65 },
    uParapet: { value: b.parapet ?? 0.6 },
    uInterior: { value: b.interior ?? 0.0 },
    uInteriorC: { value: new THREE.Color(b.interiorColor || '#ffc978') },
    uPaper: { value: b.paper ?? 0.0 },
    uPaperC: { value: new THREE.Color(b.paperColor || '#ffd485') },
    uSss: { value: b.sss ?? 0.0 },
    uSssC: { value: new THREE.Color(b.sssColor || '#ff9e8a') },
  };
  const CITY_FACADE = st.id === 'city';
  const bays = study && CITY_FACADE;
  if (bays) m.defaultAttributeValues = {aArcade:[0,0,0,0]};
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, windowUniforms, exprUniforms, weather.uniforms, { uOutdoor: outdoor, uRoofAge: { value: LAB.age }, uPlinth: { value: LAB.plinth }, uCanyon: canyonMap, uCanyonI: canyonAmount, uNightRig: nightRig, uDuskRig: duskRig, uBevel: bevelAmount });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + (bays ? 'attribute vec4 aArcade; varying vec4 vArcade;' : '') + FACADE_VERTEX + '\nattribute float aShop; attribute float aBid; attribute float aH; attribute float aBase; attribute vec3 aColor; varying vec3 vLP; varying vec3 vON; varying vec3 vColor; varying vec3 vWP; varying vec3 vWN; flat varying float vBid; flat varying float vH; flat varying float vBase; flat varying float vShop;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position / 0.001; vON = objectNormal; vColor = aColor; ' + (bays ? 'vArcade = aArcade / vec4(256.,1024.,1024.,1.);' : '') + FACADE_VERTEX_MAIN + ' vShop = aShop; vBid = aBid; vH = aH; vBase = aBase; vWP = (modelMatrix * vec4(position, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\n${LIFE_GLSL} ${bays ? ARCADE_GLSL+SPILL_GLSL : ""} uniform sampler2D uLights; uniform float uOutdoor, uLantern, uBevel, uNightRig, uDuskRig, uHalf, uNight, uCityPower, uFrac, uFacade, uParapet, uInterior, uPaper, uSss, uMode, uLandmarkColor, uPoiDim, uHomeBid, uRippleR, uRippleMaxR, uRippleGrad, uCloud, uRain, uWeatherTime; uniform vec3 uWarm, uCool, uInteriorC, uPaperC, uSssC, uMonoColor, uSunDir; uniform vec2 uHomeXZ; uniform sampler2D uBldColorTex, uCanyon; uniform float uCanyonI; ${CANYON_GLSL} varying vec3 vLP; varying vec3 vON; varying vec3 vColor; varying vec3 vWP; varying vec3 vWN; flat varying float vBid; flat varying float vH; flat varying float vBase; flat varying float vShop; flat varying vec2 vFinish;
${CITY_FACADE ? FACADE_GLSL : 'varying float vU; flat varying vec3 vWall;'}`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        ${BEVEL_NORMAL}
        if (glassy > 0.0) normal = normalize(normal + (viewMatrix * vec4(-vON.z * paneTilt.x, paneTilt.y, vON.x * paneTilt.x, 0.0)).xyz);`)
      .replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        float above = vLP.y - vBase;
        float glassy = 0.0, curtain = 0.0, snowLedge = 0.0; vec2 paneTilt = vec2(0.0);
        float isRoof = step(0.5, vON.y);
        float isBld = step(vBid, 64999.5);
        float tinted = step(vColor.x, -0.5), hasLmCol = step(0.02, length(vec3(1.0) - vColor)) * (1.0 - tinted);

        // 沿外牆法線向外取樣道路照明，讓街面反光與騎樓跟著路網走。
        float street = 0.0, lantern = 0.0;
        if ((CITY_STYLE == 1 || uNight > 0.01) && vH > 2.0 && isRoof < 0.5) {
          vec2 curb = (vLP.xz + vON.xz * 7.0) * vec2(1.0, -1.0);
          vec4 lightMap = texture2D(uLights, 0.5 + curb / (2.0 * uHalf), 1.6);
          street = vH > 4.0 ? smoothstep(0.008, 0.12, lightMap.b + 0.16 * lightMap.r) : 0.0;
          if (uLantern > 0.5) lantern = max(lightMap.a, texture2D(uLights, 0.5 + (vLP.xz + vON.xz * 2.5) * vec2(1.0, -1.0) / (2.0 * uHalf), 1.0).a);
        }
        if (CITY_STYLE == 1 && uMode < 0.5 && isBld > 0.5 && vH > 0.0) {
          ${CITY_FACADE ? `
          vec3 tile = vPaint, glass = mix(vPaint, vec3(.24,.405,.46), .42), roof = vRoof.rgb;
          if (vShop < -0.5) {
            if (vShop < -33.5) {
              // 低矮房屋的斜屋頂：浪板、油毛氈、瓦。板紋順坡而下，像素大過一片時改成平均色，不閃爍。
              float code = floor(-vShop - 34.0 + 0.5), family = floor(code / 32.0), angle = mod(code, 32.0) * 0.09817477;
              float across = dot(vLP.xz, vec2(sin(angle), cos(angle))), span = fwidth(across);
              if (tinted > 0.5) roof = vColor + 2.0;
              float rust = 0.65 * vnoise2(vLP.xz * 0.35 + vBid) + 0.35 * vnoise2(vLP.xz * 1.3 + vBid); roof *= 0.90 + 0.20 * rust;
              float pitch = family < 0.5 ? 0.9 : family < 1.5 ? 1.0 : 0.32, near = 1.0 - smoothstep(0.18, 0.55, span / pitch);
              roof *= 1.0 - (family < 1.5 && family > 0.5 ? 0.20 * smoothstep(0.44, 0.49, abs(fract(across / pitch) - 0.5)) : 0.13 * (0.5 + 0.5 * cos(across * 6.2831853 / pitch))) * near;
              isRoof = 1.0;
            } else if (vShop < -1.5) {
              float angle = (-vShop-2.0)*0.09817477;
              float across = dot(vLP.xz,vec2(sin(angle),cos(angle)));
              // Read broad sheets from a distance, finer ribs only up close.
              float span = fwidth(across);
              float seam = smoothstep(0.41,0.49,abs(fract(across/4.2)-0.5));
              roof *= 1.0 - 0.16*seam*(1.0-smoothstep(0.45,1.8,span))
                + 0.075*cos(across*4.8)*(1.0-smoothstep(0.2,0.65,span));
            }
          }
          if (tinted > 0.5 && isRoof < 0.5) tile = glass = vColor + 2.0;
          if (vShop > -0.5) {
            if (vWall.y < 1.5 || vWall.y > 2.5) {
              float ca = cos(vWall.z), sa = sin(vWall.z), sheet;
              if (isRoof > 0.5) roof = roofPaint(vBid, vH, vec2(vLP.x * ca - vLP.z * sa, -vLP.x * sa - vLP.z * ca), sheet);
              if (isRoof > 0.5 && tinted > 0.5) roof = (vColor + 2.0) * (0.80 + 0.26 * vnoise2(vLP.xz * 0.45 + vBid) + 0.14 * vnoise2(vLP.xz * 1.9 + vBid));
            }
          }
          float curtainWall = vWall.x > 0.0 && vShop > -0.5 ? step(3.5, vKind) : smoothstep(32.0, 80.0, vH);
          diffuseColor.rgb = mix(mix(tile, glass, curtainWall), roof, isRoof);` : ''}
        }
        if (CITY_STYLE == 1 && uMode < 0.5 && isRoof > 0.5 && abs(vH + 0.5) < 0.1) {
          diffuseColor.rgb = vec3(0.175, 0.175, 0.18) * (1.0 - 0.9 * uNight);
          totalEmissiveRadiance += vec3(0.15, 0.062, 0.016) * uNight * uCityPower;
        }
        if (hasLmCol > 0.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, vColor, uLandmarkColor);
          ${CITY_FACADE ? `if (vWall.y > 1.5 && vWall.y < 2.5 && vON.y > 0.3 && vON.y < 0.99) {
            // 廟頂瓦壟順著坡向，遠處淡出。
            float along = dot(vLP.xz, normalize(vec2(-vON.z, vON.x) + 1e-5));
            diffuseColor.rgb *= 1.0 + 0.26 * cos(along * 11.4) * (1.0 - smoothstep(0.12, 0.42, fwidth(along)));
          }` : ''}
        }

        if (uMode > 0.5 && uMode < 1.5) {
          if (isBld > 0.5 && (hasLmCol < 0.5 || uLandmarkColor < 0.5)) {
            diffuseColor.rgb = uMonoColor;
          }
        } else if (uMode >= 1.5 && uMode < 2.5) {
          if (abs(vBid - uHomeBid) < 0.5) {
            diffuseColor.rgb = vec3(0.86, 0.16, 0.13);
          } else if (uHomeBid >= 0.0 && isBld > 0.5 && uRippleGrad > 0.5) {
            float dHome = length(vLP.xz - uHomeXZ);
            float inWave = smoothstep(uRippleR + 14.0, max(0.0, uRippleR - 28.0), dHome) * smoothstep(0.0, 12.0, uRippleR);
            float t = clamp(dHome / max(1.0, uRippleMaxR), 0.0, 1.0);
            vec3 nearC = vec3(0.88, 0.30, 0.24);
            vec3 midC  = vec3(0.95, 0.64, 0.58);
            vec3 ringC = mix(nearC, midC, smoothstep(0.05, 0.75, t));
            ringC = mix(ringC, diffuseColor.rgb, smoothstep(0.76, 1.0, t));
            diffuseColor.rgb = mix(diffuseColor.rgb, ringC, inWave * (1.0 - smoothstep(0.92, 1.0, t)));
          }
        } else if (uMode >= 2.5 && isBld > 0.5) {
          float idx = floor(vBid + 0.5);
          vec2 bUv = (vec2(mod(idx, 256.0), floor(idx / 256.0)) + 0.5) / 256.0;
          vec4 pc = texture2D(uBldColorTex, bUv);
          if (pc.a > 0.05) {
            diffuseColor.rgb = mix(diffuseColor.rgb, pc.rgb, pc.a);
          } else if (hasLmCol < 0.5 || uLandmarkColor < 0.5) {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.93, 0.91), uPoiDim);
          }
        }

        // 建築牆腳 AO 漸暗＋屋頂微灰混凝土防水層層次（非死白平面）
        float bTint = 0.96 + 0.07 * hsh(vec3(vBid, 1.3, 7.1));
        float foot = mix(0.62, 1.0, smoothstep(0.0, 14.0, above));
        if (CITY_STYLE == 1 && vShop < -0.5 && uMode < 0.5) {
          // The old 14 m falloff darkened the entire facade of a one-storey house.
          foot = mix(0.50,0.94,smoothstep(0.0,min(4.0,vH*.75),above));
        }
        // 街谷已依周圍屋高算出遮蔽，牆腳只留貼地的一小段。
        if (isBld > 0.5 && vH > 0.0) foot = mix(foot, mix(0.74, 1.0, smoothstep(0.0, min(4.5, vH * 0.7), above)), uCanyonI);
        diffuseColor.rgb *= mix(foot * bTint, 0.96, isRoof);

        // 真實建築立面微結構（依樓高區分：摩天玻璃帷幕／中高樓陽台層板／臺灣低矮街屋騎樓）
        {
          float wall = 1.0 - step(0.5, abs(vON.y));
          if (!(CITY_STYLE == 1 && vShop < -1.5 && uMode < 0.5) && wall > 0.5 && vH > 4.0 && uFacade > 0.01) {
            vec2 tg = normalize(vec2(-vON.z, vON.x) + 1e-5);
            float uCoord = dot(vLP.xz, tg);
            float fwU = fwidth(uCoord), fwY = fwidth(above);
            float lodU = 1.0 - smoothstep(0.55, 2.5, fwU);
            float lodY = 1.0 - smoothstep(0.65, 2.9, fwY);

            float isSky  = smoothstep(46.0, 62.0, vH);
            float isMid  = smoothstep(16.0, 24.0, vH) * (1.0 - isSky);
            float isLow  = 1.0 - smoothstep(16.0, 24.0, vH);

            bool framed = ${CITY_FACADE ? 'vWall.x > 0.0 && uMode < 0.5 && vShop > -0.5' : 'false'};
            float groove = 0.0, mMid = 0.0, fMid = 0.0;
            // 已有整套立面的牆不再計算下面三種舊窗格。
            if (!framed) {
            // 1) 摩天帷幕大樓：細緻直向鋁料格柵＋深色玻璃層間帶＋每 18 層深色設備避難層＋挑高 1F 大廳
            float mSky = smoothstep(0.30, 0.49, abs(fract(uCoord / 2.2) - 0.5)) * lodU;
            float fSky = smoothstep(0.28, 0.49, abs(fract(above / 3.8) - 0.5)) * lodY;
            float mechFlr = step(0.94, fract(floor(above / 3.8) / 18.0)) * step(25.0, above) * lodY;
            float lobby = step(above, 6.2) * 0.12;
            float gSky = 0.085 * mSky + 0.08 * fSky + 0.14 * mechFlr + lobby;

            // 2) 中高樓／現代集合住宅：水平樓板陰影帶＋垂直窗柱分隔
            mMid = smoothstep(0.34, 0.49, abs(fract(uCoord / 3.2) - 0.5)) * lodU;
            fMid = smoothstep(0.32, 0.49, abs(fract(above / 3.3) - 0.5)) * lodY;
            float gMid = 0.065 * mMid + 0.075 * fMid;

            // 3) 臺灣低矮透天／街屋：1F 騎樓退縮暗帶＋2–5F 規律窗列
            float arcade = (1.0 - smoothstep(3.2, 4.4, above)) * 0.10;
            float fLow = smoothstep(0.36, 0.49, abs(fract(above / 3.1) - 0.5)) * lodY;
            float mLow = smoothstep(0.36, 0.49, abs(fract(uCoord / 3.8) - 0.5)) * lodU;
            float gLow = arcade + 0.05 * fLow + 0.035 * mLow;

            groove = isSky * gSky + isMid * gMid + isLow * gLow;
            } else {
              ${CITY_FACADE ? 'diffuseColor.rgb = facadePaint(diffuseColor.rgb, vU, above, vH, vBid, street, vec2(fwU, fwY)); if (uPlinth > 0.5 && vH > 0.5) diffuseColor.rgb = plinthPaint(diffuseColor.rgb, vU, vLP.y, above, vBid, vec2(fwU, fwY));' : ''}
            }
            diffuseColor.rgb *= 1.0 - uFacade * groove;
            ${CITY_FACADE ? `
            // 哪裡是玻璃。帷幕牆整面反光，住宅只有窗戶；窗戶小於像素時改成平均值。
            if (uOutdoor > 0.0 && uMode < 0.5) {
              float px = max(fwU, fwY), blur = smoothstep(0.9, 3.2, px);
              vec2 cell;
              if (framed && vWall.y < 0.5) {
                Bay b = bayAt(vU, vWall.x, above, vH, vBid);
                vec3 o = opening(b);
                curtain = step(3.5, b.kind); cell = b.cell;
                glassy = mix(windowMask(b, max(vec2(fwU, fwY) * 0.75, vec2(0.02))), 2.0 * o.x * (o.z - o.y) / (b.size.x * b.size.y), blur) * step(vH < 5.5 ? 0.0 : 1.0, max(b.cell.y, 0.0)) * step(above, vH - 0.5);
                // 窗台上的一線雪。
                if (curtain < 0.5) snowLedge = (1.0 - smoothstep(o.x, o.x + 0.10, abs(b.p.x))) * (1.0 - smoothstep(0.10, 0.10 + max(0.06, fwY), abs(b.p.y - o.y + 0.02))) * (1.0 - smoothstep(0.10, 0.45, fwY)) * step(1.0, b.cell.y);
                if (curtain < 0.5) glassy *= 1.0 - 0.75 * step(0.80, hsh(vec3(b.cell + 7.3, vBid))) * (1.0 - blur);   // 拉上窗簾的
              } else if (!framed) {
                curtain = isSky; cell = floor(vec2(uCoord / 2.2, above / 3.8));
                glassy = isSky * mix((1.0 - smoothstep(0.30, 0.49, abs(fract(uCoord / 2.2) - 0.5))) * (1.0 - smoothstep(0.28, 0.49, abs(fract(above / 3.8) - 0.5))), 0.6, blur);
              }
              // 每片玻璃裝得都不太平，反射才會一格一格錯開。
              paneTilt = (vec2(hsh(vec3(cell, vBid + 1.7)), hsh(vec3(cell, vBid + 4.9))) - 0.5) * mix(0.030, 0.022, curtain) * glassy * (1.0 - blur);
            }` : ''}

            if (CITY_STYLE == 1 && uMode < 0.5) {
              // 帷幕樓板與垂直窗框的間距依樓高變化，避免中距離只剩平面色塊。
              float storey = mix(3.25, 3.8, isSky);
              if (!framed) {
              float slab = smoothstep(0.23, 0.46, abs(fract(above / storey) - 0.5));
              float clearPane = (1.0 - slab) * (1.0 - smoothstep(1.2, 4.2, fwY));
              diffuseColor.rgb *= 1.0 - clearPane * mix(0.14, 0.38, isSky);
              diffuseColor.rgb += vec3(0.095) * slab * isSky * lodY;
              float pane = (1.0 - mMid) * (1.0 - fMid) * smoothstep(3.8, 4.3, above);
              diffuseColor.rgb *= 1.0 - pane * lodY * mix(0.29, 0.16, isSky);
              }
              // 近看街屋時顯示外牆小口磚，縮小後淡出磁磚縫。
              if (isSky < 0.5 && max(fwU, fwY) < 0.12) {
                vec2 tiles = vec2(uCoord, above) / vec2(0.24, 0.12);
                vec2 edge = abs(fract(tiles) - 0.5);
                float joint = smoothstep(0.42, 0.49, max(edge.x, edge.y));
                float glaze = hsh(vec3(floor(tiles), vBid));
                diffuseColor.rgb *= 1.0 + (0.10 * glaze - 0.035 - 0.14 * joint) *
                  (1.0 - smoothstep(0.025, 0.12, max(fwU, fwY)));
              }
              // 臨路低樓的騎樓陰影、分間柱與紅綠帆布遮簷。
              if (!framed || vShop > 0.5) {
              float bay = floor(uCoord / 5.5);
              float openBay = smoothstep(0.04, 0.12, abs(fract(uCoord / 5.5) - 0.5));
              float awning = 1.0 - smoothstep(0.28, 0.56, abs(above - 3.5));
              vec3 cloth = hsh(vec3(bay, vBid, 8.0)) > 0.5 ? vec3(0.59, 0.13, 0.075) : vec3(0.05, 0.31, 0.26);
              if (vShop > 1.5) { cloth = vec3(0.57,0.19,0.08); openBay = 1.0; }
              else if (vShop > 0.5) { cloth = vec3(0.14,0.53,0.42); openBay = 1.0; }
              else cloth = mix(diffuseColor.rgb, cloth, 0.36);
              float frontage = step(-0.5,vShop) * max(isLow,step(0.5,vShop)) * street * lodY * smoothstep(0.026, 0.085, distance(cameraPosition, vWP));
              diffuseColor.rgb *= 1.0 - frontage * openBay * (1.0 - smoothstep(2.9, 3.3, above)) * 0.64;
              diffuseColor.rgb = mix(diffuseColor.rgb, cloth, frontage * awning * openBay);
              }
            }
            // 屋頂邊緣女兒牆高光緣線
            float parapet = smoothstep(vH - 1.5, vH - 0.15, above) * step(above, vH + 0.1);
            diffuseColor.rgb *= 1.0 + uParapet * 0.06 * parapet;
          }
        }
        // 牆頂垂著一道雪：下緣不齊，遠看時加寬到一個像素左右，屋頂的雪才有厚度。
        if (isBld > 0.5 && vH > 2.5 && isRoof < 0.5) {
          float hang = 0.42 + 0.34 * vnoise2(vec2(dot(vLP.xz, vec2(-vON.z, vON.x)) * 0.55, vBid)), soft = max(0.08, fwidth(above));
          snowLedge = max(snowLedge, smoothstep(vH - hang - soft, vH - hang + soft * 0.4, above) * step(abs(vON.y), 0.5) * min(1.0, 2.2 * hang / soft));
        }
        ${grainShader(b.surface)}
        // 紙質透光模型：細膩美術紙纖維微粒肌理
        if (uPaper > 0.01) {
          float pFib1 = vnoise2(vWP.xz * 260.0 + vWP.y * 180.0);
          float pFib2 = vnoise2(vWP.xz * 640.0 - vWP.y * 420.0);
          float paperGrain = (pFib1 * 0.6 + pFib2 * 0.4) - 0.5;
          diffuseColor.rgb *= 1.0 + paperGrain * 0.065 * uPaper;
        }
        // 多雲雲影＋下雨濕潤暗化＋夜間建築本體沉穩壓暗（讓窗光／街光／冠光拉開對比）
        if (uCloud > 0.01 ${LAB.air && st.id==='city' ? '&& uVeil.w<.5' : ''}) {
          float cm = cloudMask(vWP.xz, uWeatherTime);
          diffuseColor.rgb *= 1.0 - 0.20 * uCloud * cm * (1.0 - 0.8 * uNight);
        }
        diffuseColor.rgb *= 1.0 - 0.14 * uRain;
        ${LAB.snow ? 'diffuseColor.rgb *= 1.0 - 0.13 * uSnow.k * (1.0 - isRoof) * (1.0 - uNight);   // 牆面比雪暗一階，屋頂的雪才跳得出來' : ''}
        diffuseColor.rgb *= mix(1.0, 0.72, uNight);
        if (uMode < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.51, 0.72), uNight * 0.28);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, mix(0.16, 0.62, curtain), glassy * uOutdoor * (1.0 - 0.7 * uNight));`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(0.16, 0.09, curtain), glassy * uOutdoor);
        // 下雨時平屋頂積水反光＋玻璃帷幕微濕滑光澤
        if (uRain > 0.01) {
          float isRoofR = step(0.5, vON.y);
          float roofPud = smoothstep(0.35, 0.75, vnoise2(vWP.xz * 28.0));
          float targetR = mix(0.34, mix(0.32, 0.14, roofPud), isRoofR);
          roughnessFactor = mix(roughnessFactor, targetR, uRain * mix(0.52, 0.78, isRoofR));
        }`)
      .replace('#include <emissivemap_fragment>', /* glsl */`
        #include <emissivemap_fragment>
        {
          float wall = 1.0 - step(0.5, abs(vON.y));
          vec2 tg = normalize(vec2(-vON.z, vON.x) + 1e-5);
          float uCoord = dot(vLP.xz, tg);
          float yy = vLP.y - vBase;

          // 用像素覆蓋範圍將遠景窗格逐步平均成樓層與整棟亮度。
          vec2 footprint = fwidth(vec2(uCoord, yy));
          if (uNight > 0.01) {
            vec3 nightEmit = vec3(0.0);
            bool timed = CITY_STYLE == 1 && uMode < 0.5 && uStreetLife.x >= 0.0;
            float accent = timed ? uStreetLife.y : 1.0;
            ${bays ? `float circuit = abs(vArcade.w)>.5 ? abs(vArcade.w) : floor(vArcade.x*256.+.5);
            bool scheduled=timed && uStudy && circuit>.5;
            bool hotel=scheduled && businessType(circuit)==4.;
            if(scheduled) accent*=smoothstep(.15,.65,uNight);` : ''}
            // 燈籠街兩側的牆面被暖紅光由下往上染亮。
            if (lantern > 0.004 && wall > 0.5) nightEmit += mix(vec3(1.0, 0.20, 0.045), vec3(1.0, 0.40, 0.13), lantern) * lantern * 0.80 * exp(-max(yy, 0.0) / 4.6);

            if (vH > 4.0 && wall > 0.5 && !(CITY_STYLE == 1 && vShop < -1.5 && uMode < 0.5)) {
              float isSky = step(52.0, vH);
              float occupancy = hsh(vec3(vBid, 2.37, 8.52));
              // 燈一開就是該有的亮度，不跟著天色慢慢變亮。
              float duskGain = mix(1.0, mix(0.55, 1.0, uNight) / max(uNight, 0.05), uDuskRig);
              float distant = smoothstep(2.0, 7.0, footprint.y);
              float streetScale = smoothstep(0.026, 0.085, distance(cameraPosition, vWP));
              float streetBounce = mix(0.045, street + 0.16, streetScale) * exp(-max(yy, 0.0) / 19.0);
              nightEmit += mix(vec3(0.53, 0.175, 0.038) * streetBounce, vec3(0.56, 0.252, 0.092) * mix(0.03, street + 0.05, streetScale) * exp(-max(yy, 0.0) / 7.5), uNightRig);
              if (timed) nightEmit *= .49 + .99 * uStreetLife.x;
              // (A) 摩天與商辦大樓（≥ 52 m）：整層辦公室連片燈帶＋冷暖白自然混搭＋機械暗層＋窗內垂直景深漸層
              if (isSky > 0.5${CITY_FACADE ? ' && !(vWall.x > 0.0 && vShop > -0.5 && uMode < 0.5 && vKind < 3.5)' : ''}) {
                float flrIdx = floor(yy / 3.8);
                ${bays ? `if(scheduled && vH>=450.) flrIdx=floor((yy-${T101.base.toFixed(1)})/${(T101.module / 8).toFixed(2)});` : ''}
                float bayIdx = floor(uCoord / 14.0);
                float winU = fract(uCoord / 2.2);
                float winV = fract(yy / 3.8);
                float pane = smoothstep(0.10, 0.18, winU) * (1.0 - smoothstep(0.82, 0.90, winU))
                           * smoothstep(0.20, 0.28, winV) * (1.0 - smoothstep(0.84, 0.92, winV));
                // 室內天花板較亮、地板稍柔和（有真實室內景深）
                float depthGrad = 0.65 + 0.45 * smoothstep(0.22, 0.85, winV);
                float isMech = step(0.94, fract(flrIdx / 18.0)) * step(24.0, yy);
                // 整片辦公室區塊開燈機率（高樓多數樓層成片亮起，少數局部點亮）
                float bayOn = step(hsh(vec3(bayIdx, flrIdx, vBid * 0.37)), 0.46 + 0.14 * smoothstep(60.0, 260.0, vH));
                float subOn = step(hsh(vec3(floor(uCoord / 4.4), flrIdx, vBid * 0.71)), 0.80);
                float wakeOffice = 0.03 + 0.30 * hsh(vec3(bayIdx + 1.7, flrIdx, vBid));
                float lateOffice = mix(1.0, smoothstep(wakeOffice, wakeOffice + 0.05, uNight), uDuskRig);
                float lit = pane * bayOn * subOn * (1.0 - isMech) * step(5.0, yy) * step(yy, vH - 3.5) * lateOffice;
                float tempR = hsh(vec3(bayIdx + 2.3, flrIdx, vBid));
                vec3 offCol = tempR < 0.50 ? vec3(1.0, 0.84, 0.58) : (tempR < 0.82 ? vec3(1.0, 0.93, 0.80) : vec3(0.76, 0.88, 1.0));
                float br = 0.72 + 0.58 * hsh(vec3(bayIdx, flrIdx + 5.1, vBid));
                float floorOn = hsh(vec3(flrIdx, vBid, 1.8));
                float offices = (0.12 + 0.49 * bayOn) * (0.22 + 0.78 * floorOn);
                float slat = mix(0.22, 0.76, 1.0 - smoothstep(0.19, 0.49, abs(winV - 0.54)));
                float bands = mix(pane * subOn, mix(slat, 0.48, smoothstep(1.2, 3.8, footprint.y)), smoothstep(0.45, 2.3, max(footprint.x, footprint.y)));
                float resolved = mix(lit * br * depthGrad, offices * bands, smoothstep(0.32, 1.65, max(footprint.x, footprint.y)));
                float tower = mix(0.24, 1.0, occupancy) * (vH > 450.0 ? 1.65 : 1.0);
                float glow = mix(resolved, 0.10 + 0.055 * vnoise2(vLP.xz * 0.05 + yy * 0.04), distant);
                vec3 tint = mix(vec3(1.0, 0.49, 0.17), vec3(0.69, 0.83, 1.0), smoothstep(0.68, 0.92, occupancy));
                // 樓層背光柔和連續，亮窗保留局部差異，主塔用獨立的八層節距。
                float strip = mix(slat, 0.42, smoothstep(1.6, 4.8, footprint.y));
                vec3 roomLight = mix(offCol, tint, 0.63 + 0.37 * distant) * glow * tower;
                float shift = 1.0;
                if (timed) {
                  // 同一樓層的辦公區接近同時下班，仍有個別窗口加班。
                  float suite = .85 * floorOn + .15 * tempR;
                  // 少量值班室獨立留燈，不能因整層下班變成全黑。
                  if (tempR > .96) suite = .01;
                  shift = lifeLights(vFinish, suite, distant, uNight);
                  ${bays ? `if(scheduled && (hotel || vFinish.x==1.)){
                    shift=floorLight(circuit,flrIdx,tempR,uNight,distant,uAwake.y);
                    if(hotel)roomLight=mix(roomLight,vec3(1.,.63,.32)*glow*tower,.78);
                    else roomLight*=.91;
                    shift*=1.-isMech*(1.-distant);
                  }` : ''}
                  roomLight *= 1.0 + .49 * uStreetLife.z;
                }
                roomLight *= shift;
                if (vH >= 450.0) {
                  float fl = fract((yy - ${T101.base.toFixed(1)}) / ${(T101.module / 8).toFixed(2)});
                  float pane101 = 1.0 - smoothstep(0.21, 0.46, abs(fl - 0.48));
                  float band101 = mix(pane101, 0.58, smoothstep(1.8, 4.5, footprint.y));
                  vec3 gold = mix(vec3(1.0, 0.47, 0.16), vec3(1.0, 0.86, 0.64), smoothstep(65.0, 390.0, yy));
                  nightEmit += gold * (timed ? .17*accent + .83*shift : 1.0) * (0.055 + band101 * (0.36 + 0.31 * floorOn) * mix(0.55, 1.0, smoothstep(30.0, 110.0, yy))) + roomLight * 0.64;
                } else {
                  nightEmit += (roomLight * 1.28 + tint * strip * (0.024 + 0.14 * occupancy) * shift * (timed ? 1.0 + .48*uStreetLife.z : 1.0)) * duskGain;
                }

                // 高樓建築冠頂光帶（≥ 85 m）：柔和金白建築洗牆冠光
                if (vH >= 85.0) {
                  float crownBand = smoothstep(vH - 5.5, vH - 1.2, yy) * step(yy, vH + 0.2);
                  vec3 crownCol = mix(vec3(1.0, 0.82, 0.52), vec3(0.85, 0.92, 1.0), step(0.65, hsh(vec3(vBid, 4.1, 2.7))));
                  nightEmit += crownCol * crownBand * accent * (0.22 + 0.58 * occupancy);
                }
                // 台北 101（≥ 450 m）：每節斗簷上洗暖金光＋塔冠金輝
                if (vH >= 450.0) {
                  float modV = fract((yy - ${T101.base.toFixed(1)}) / ${T101.module.toFixed(1)});
                  float bambooUp = step(${T101.base.toFixed(1)}, yy) * step(yy, ${(T101.base + T101.module * T101.modules).toFixed(1)}) * smoothstep(0.76, 0.98, modV);
                  float c101 = smoothstep(395.0, 446.0, yy) * step(yy, 452.0);
                  nightEmit += vec3(1.0, 0.80, 0.44) * accent * (bambooUp * 0.68 + c101 * 0.19);
                }
                // 高雄 85 大樓（320–420 m）：經典門洞上緣洗光＋金字塔冠頂暖光
                if (vH >= 320.0 && vH < 420.0) {
                  float portalGlow = smoothstep(148.0, 160.0, yy) * (1.0 - smoothstep(166.0, 180.0, yy));
                  float pyrGlow = smoothstep(304.0, 344.0, yy) * step(yy, 350.0);
                  nightEmit += vec3(1.0, 0.78, 0.46) * accent * (portalGlow * 0.85 + pyrGlow * 1.45);
                }
              } else {
                // (B) 中低樓層與臺灣住宅／街屋：溫暖鎢絲室內燈光（自然散落、柔和色溫變化）
                vec2 cell = vec2(floor(uCoord / 3.6), floor(yy / 3.2));
                vec2 f = vec2(fract(uCoord / 3.6), fract(yy / 3.2));
                float pane = smoothstep(0.14, 0.22, f.x) * (1.0 - smoothstep(0.78, 0.86, f.x))
                           * smoothstep(0.20, 0.28, f.y) * (1.0 - smoothstep(0.76, 0.84, f.y));
                ${CITY_FACADE ? `if (vWall.x > 0.0 && vShop > -0.5 && uMode < 0.5) {
                  Bay b = bayAt(vU, vWall.x, yy, vH, vBid);
                  cell = b.cell; f = vec2(0.5, b.p.y / b.size.y);
                  pane = vWall.y < 0.5 ? windowMask(b, max(footprint * 0.75, vec2(0.02))) : 0.0;
                }` : ''}
                float depthGrad = 0.70 + 0.40 * smoothstep(0.20, 0.78, f.y);
                float litProb = 0.26 + 0.14 * smoothstep(10.0, 48.0, vH);
                float wakeHome = 0.10 + 0.78 * hsh(vec3(cell + 6.3, vBid + 0.5));
                float home = mix(1.0, smoothstep(wakeHome, wakeHome + 0.035, uNight), uDuskRig);
                float lit = step(hsh(vec3(cell, vBid)), litProb) * pane * step(4.2, yy) * step(yy, vH - 1.2) * home;
                float tempR = hsh(vec3(cell + 3.1, vBid));
                vec3 resCol = tempR < 0.76 ? vec3(1.0, 0.76, 0.44) : (tempR < 0.93 ? vec3(1.0, 0.89, 0.72) : vec3(0.70, 0.84, 1.0));
                float br = 0.60 + 0.70 * hsh(vec3(cell + 9.7, vBid));
                float rooms = mix(lit * depthGrad * br, (0.024 + 0.13 * litProb * tempR) * mix(1.0, smoothstep(0.10, 0.88, uNight), uDuskRig), smoothstep(0.52, 3.4, max(footprint.x, footprint.y)));
                float soft = mix(rooms, 0.036, distant) * (0.12 + occupancy * occupancy);
                if (CITY_STYLE == 1 && uMode < 0.5) soft *= lifeLights(vFinish, br - 0.53, distant, uNight);
                ${bays ? `if(scheduled && (hotel || vFinish.x==1.)){
                  float rhythm=floorLight(circuit,cell.y,tempR,uNight,distant,uAwake.y);
                  soft=mix(rooms,.036,distant)*(.12+occupancy*occupancy)*rhythm;
                  if(hotel) resCol=vec3(1.,.62,.32);
                }` : ''}
                if (timed) soft *= 1.0 + .39 * uStreetLife.z;
                nightEmit += mix(resCol, vec3(1.0, 0.47, 0.16), mix(0.62 + 0.38 * distant, 0.10 + 0.42 * distant, uNightRig)) * soft * 1.52 * duskGain;
              }

              // (C) 臺灣街景 1F 店面／騎樓暖光帶（0.6–4.0 m，沿街超商與騎樓店面點亮城市底層）
              float shopBand = step(0.6, yy) * step(yy, 4.0) * smoothstep(0.08, 0.16, fract(uCoord / 5.5)) * (1.0 - smoothstep(0.84, 0.92, fract(uCoord / 5.5)));
              float shopWake = 0.02 + 0.12 * hsh(vec3(floor(uCoord / 5.5), 7.3, vBid));
              float shopOn = step(hsh(vec3(floor(uCoord / 5.5), 0.5, vBid)), 0.42) * mix(1.0, smoothstep(shopWake, shopWake + 0.03, uNight) * duskGain, uDuskRig);
              vec3 shopCol = mix(vec3(1.0, 0.80, 0.50), vec3(1.0, 0.94, 0.84), step(0.55, hsh(vec3(floor(uCoord / 5.5), 2.1, vBid))));
              if (CITY_STYLE == 1 && uMode < 0.5 && vShop == 1.0) {
                shopOn = 1.0;
                shopCol = vec3(1.08,1.12,0.96);
              }
              if (timed) {
                float bay = floor(uCoord / 5.5);
                float till = openShop(hsh(vec3(bay,3.1,vBid)),distant);
                if (vShop == 1.0) till = .72 + .28 * till;
                ${bays ? `if(scheduled){
                  till=shopLevel(circuit,uNight);
                  shopCol=shopHue(circuit);
                  if(vWall.y>.5) shopOn=0.;
                }` : ''}
                shopCol *= till;
                // 商場挑高櫥窗與門廳。保留招牌間的暗縫，遠景漸變至平均亮度。
                if (vWall.y < .5 && vFinish.x < 1.5 && yy < 12.0) {
                  float business = step(.5,vFinish.x);
                  float frontage = max(business,step(.5,vShop));
                  float high = min(vH-.8, mix(4.0,8.6,business));
                  float lod = smoothstep(.55,3.8,max(footprint.x,footprint.y));
                  float pane = smoothstep(.01,.12,fract(uCoord/5.5)) * (1.0-smoothstep(.88,.99,fract(uCoord/5.5)));
                  float lobby = smoothstep(.0,.9,yy)*(1.0-smoothstep(high-.9,high,yy));
                  float band = mix(lobby * pane, .65 * (1.0-smoothstep(high-2.5,high+2.5,yy)),lod);
                  vec3 display = mix(vec3(1.,.43,.15),vec3(.63,.86,1.),smoothstep(.63,.92,occupancy));
                  ${bays ? 'if(scheduled) display=mix(display,shopCol/max(till,.01),.48);' : ''}
                  float edge = mix(.22*business,1.0,street);
                  nightEmit += display * edge * band * till * streetScale * (.11 + .57 * frontage) * (.62 + .38*shopOn);
                }
              }
              nightEmit += shopCol * street * streetScale * mix(shopBand * shopOn, 0.23 * exp(-abs(yy - 2.0) / 2.2), distant) * mix(1.28, 0.92, uNightRig);
            }

            // (D) 超高樓航空警示紅燈（≥ 140 m 塔頂屋緣微紅光點）
            if (vH >= 140.0 && wall > 0.5 && yy > vH - 1.0 && abs(uCoord) < 0.65) {
              float pulse = 0.65 + 0.35 * sin(uWeatherTime * 2.4 + vBid);
              nightEmit += vec3(1.0, 0.16, 0.12) * pulse * 0.65;
            }

            // (E) 地標橋梁夜間建築投光（關渡大橋紅拱、淡江大橋主塔拉索、大直橋等，aH = -2）
            ${bays ? `if(uStudy && timed && vH==-.5 && vON.y>.5){
              vec2 deck=vArcade.yz*32.;
              float along=mod(deck.x,36.)-18.;
              float pool=1./(1.+along*along*.009+deck.y*deck.y*.023);
              nightEmit+=vec3(1.,.80,.57)*(.018+.125*pool)*smoothstep(.19,.44,uNight);
            }` : ''}
            if (vH == -1.0) nightEmit += vec3(0.42, 0.33, 0.24) * accent;
            if (vH < -1.5) {
              vec3 brGlow = hasLmCol > 0.5 ? mix(vec3(1.0, 0.76, 0.44), vColor * 1.6 + vec3(0.35, 0.18, 0.08), uLandmarkColor) : vec3(1.0, 0.80, 0.50);
              nightEmit += brGlow * 0.62 * accent;
            }

            ${bays ? `if(scheduled && abs(vArcade.w)>.5){
              nightEmit=arcadeLight(vArcade,uNight,smoothstep(.4,2.,max(footprint.x,footprint.y)),vON.y,vH);
            }else if(uStudy && timed && wall>.5 && yy<6. && yy>=0. && vWall.y<.5){
              vec2 outside=.5+(vLP.xz+vON.xz*1.15)*vec2(1.,-1.)/(2.*uHalf);
              vec4 hit=texture2D(uShopMap,outside);
              nightEmit+=shopSpill(hit,uNight)*.11*(1.-smoothstep(.25,5.8,yy));
            }` : ''}
            totalEmissiveRadiance += nightEmit * uNight;
          }

          // 紙質透光模型（paper）：手工白紙／描圖紙建築內部 LED 柔和漫射透光（非夕陽橘，而是霧白紙體中透出細膩暖白紙燈光）
          if (uPaper > 0.01 && vH > 3.0) {
            vec3 Vp = normalize(cameraPosition - vWP);
            float fresP = pow(1.0 - max(0.0, dot(normalize(vWN), Vp)), 1.6);
            // 越靠底座與中下層紙張透光越柔暖，隨高度柔滑衰減，並帶極柔和的紙層水平濾光
            float innerDiff = exp(-max(0.0, yy) / max(18.0, min(55.0, vH * 0.62)));
            float softFloor = 0.78 + 0.22 * sin(yy * 1.65);
            float paperFiber = 0.88 + 0.24 * vnoise2(vec2(uCoord * 0.45, yy * 0.45) + vBid * 0.13);
            float litPick = 0.42 + 0.58 * hsh(vec3(floor(vBid), 3.7, 9.1));
            float topCap = (1.0 - wall) * exp(-vH / 42.0) * 0.24;
            float dayFade = 1.0 - 0.62 * uNight;
            float glow = (wall * (innerDiff * 0.66 * softFloor + fresP * 0.22) + topCap) * paperFiber * litPick * uPaper * dayFade;
            totalEmissiveRadiance += uPaperC * glow * 0.82;
          }

          // 夕陽暖光模型（warm）：白天／黃昏溫暖內透散光；進入全夜時平滑讓位給精細窗格系統，避免全城過曝
          if (uInterior > 0.01 && vH > 3.0) {
            vec2 f = vec2(fract(uCoord / 3.2), fract(yy / 3.6));
            float win = step(0.16, f.x) * step(f.x, 0.84) * step(0.22, f.y) * step(f.y, 0.82);
            float warmLevel = (0.48 * (1.0 - 0.78 * uNight)) * uInterior;
            float baseGlow = smoothstep(30.0, 0.0, yy) * wall * 0.46;
            float glassBand = win * wall * step(0.45, hsh(vec3(floor(vBid), floor(yy / 7.2), 1.7))) * smoothstep(75.0, 0.0, yy) * 0.38;
            totalEmissiveRadiance += uInteriorC * (baseGlow + glassBand) * warmLevel;
          }

          // 日落壓克力（圖 2）：半透明霧面壓克力次表面夕陽桃紅緣光
          if (uSss > 0.01) {
            vec3 V = normalize(cameraPosition - vWP);
            float rimF = pow(1.0 - max(0.0, dot(normalize(vWN), V)), 2.2);
            float sunWrap = max(0.0, dot(normalize(vWN), normalize(uSunDir)) * 0.5 + 0.5);
            float hGlow = smoothstep(0.0, 80.0, vH) * 0.55 + 0.45;
            totalEmissiveRadiance += uSssC * (rimF * 0.52 + sunWrap * 0.22) * hGlow * uSss * (1.0 - 0.55 * uNight);
          }

          totalEmissiveRadiance *= uCityPower;
          // 我家模式：主角紅建物微光＋擴散波紋前沿亮環
          if (uMode >= 1.5 && uMode < 2.5 && uHomeBid >= 0.0) {
            if (abs(vBid - uHomeBid) < 0.5) {
              totalEmissiveRadiance += vec3(0.45, 0.06, 0.04);
            } else if (vBid < 64999.5) {
              float dHome = length(vLP.xz - uHomeXZ);
              float wave = exp(-pow((dHome - uRippleR) / 22.0, 2.0)) * step(2.0, uRippleR) * step(uRippleR, uRippleMaxR - 2.0);
              totalEmissiveRadiance += vec3(0.55, 0.14, 0.10) * wave * 0.65;
            }
          }
        }`)
      .replace('#include <aomap_fragment>', /* glsl */`#include <aomap_fragment>
        if (uCanyonI > 0.0 && isBld > 0.5 && vH > 0.0) {
          float seen = canyonSky(uCanyon, uHalf, vLP.xz, vON.xz * (1.0 - isRoof), above);
          float sky = mix(1.0, 0.40 + 0.60 * seen, uCanyonI);
          reflectedLight.indirectDiffuse *= sky;
          reflectedLight.indirectSpecular *= sky;
        }`);
    sh.uniforms.uRain = surfaceRain;
    if (LAB.air && st.id==='city') air.install(sh);
  };
  m.customProgramCacheKey = () => 'bld-v14-' + st.id;
  return m;
}

// 升級水體材質：支援深淺漸層（圖 1 翡翠樹脂）、細白岸線（圖 2 壓克力）、深霧面暖反光樹脂（圖 4 暖光）
// 重新配光時壓低了環境光，讓陰影立體；水是鏡面，仍該映出原本的天空，否則會變成悶綠色。
const waterSky = { value: 1 };
function waterMaterial(st) {
  const w = st.water;
  const isTrans = SEA !== null || (!!w.opacity && w.opacity < 0.99);
  const m = new THREE.MeshStandardMaterial({
    color: w.color,
    roughness: w.rough ?? 0.14,
    metalness: w.metalness ?? 0.1,
    transparent: isTrans,
    opacity: w.opacity ?? 1.0,
    depthWrite: SEA === null && (!isTrans || w.opacity >= 0.9),
  });
  if (SEA !== null) m.envMapIntensity = 0.45;
  snowRule(m, 'NO_SNOW');
  const u = {
    uRegionTint: st.id === 'city' ? regionTint : neutralTint, uMode: exprUniforms.uMode,
    uCoastDetails: st.id==='city' ? landscapeEnabled : {value:false},
    uFarmSun: exprUniforms.uSunDir, uPondTime: pondTime, uPondDistrict: pondDistrict, uFarm: farmMap, uFarmEnabled: farmEnabled, uFarmReveal: farmReveal, uCoast: { value: coast }, uSeaSpan: { value: 2 * half * S }, uSwell: { value: swell }, uSeaTime: seaClock, uSeaWind: seaWind, uSeaOpacity: seaOpacity, uSeaRange: { value: seaRange }, uLevel: { value: (SEA ?? -1e6) * S },
    uShallow: { value: new THREE.Color(w.color) },
    uDeep: { value: new THREE.Color(w.deep || w.color) },
    uShoreC: { value: new THREE.Color(w.shore || '#ffffff') },
    uShoreI: { value: w.shoreI ?? 0.3 },
    uSheenC: { value: new THREE.Color(w.sheen || '#ffd199') },
    uSheenI: { value: w.sheenI ?? 0.0 }, uSkyKeep: waterSky, uNightSky: { value: scene.background }, uWaterDark: waterDark, uLights: groundUniforms.uLights, uOutdoor: outdoor,
  };
  // 湖面與河面的細波。完全平滑的水只會映出一塊圓形燈斑；有了細波，反光才會碎成一道波光。
  // 波紋小於像素時不再擾動法線，改成等量的粗糙度，轉動時不會閃。
  const ripple = LAB.ripple ? `vec2 lakeSlope = vec2(0.0);
        {
          vec2 rp = vWPos.xz * 1000.0;
          float px = max(length(dFdx(rp)), length(dFdy(rp))), calm = (1.0 - farmWater) * (1.0 - vMarine), big = 1.0 - smoothstep(2.0, 7.0, px), fine = 1.0 - smoothstep(0.6, 2.2, px);
          vec2 a = vec2(vnoise2(rp * 0.12), vnoise2(rp * 0.12 + 37.0)) - 0.5, b = vec2(vnoise2(rp * 0.41 + 11.0), vnoise2(rp * 0.41 + 71.0)) - 0.5;
          lakeSlope = (a * 0.17 * big + b * 0.12 * fine) * calm;
          roughnessFactor = sqrt(roughnessFactor * roughnessFactor + calm * (0.040 * (1.0 - big) + 0.022 * (1.0 - fine)));
        }` : '';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, weather.uniforms, { uNight: litNight });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uLevel; varying float vMarine; attribute float aDepth; attribute float aShore; varying float vMeshDepth; varying float vMeshShore; varying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMarine = abs(position.y - uLevel) < 0.00001 ? 1.0 : 0.0; vMeshDepth = aDepth; vMeshShore = aShore; vWPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nvarying float vMarine; uniform float uWinter, uSkyKeep; uniform vec3 uNightSky; uniform float uWaterDark, uOutdoor; uniform sampler2D uLights; uniform vec3 uSeaWind; uniform bool uCoastDetails; uniform float uMode, uPondTime; uniform vec3 uFarmSun, uRegionTint; uniform float uCloud; uniform float uFarmReveal; uniform bool uFarmEnabled, uPondDistrict; uniform sampler2D uFarm, uSwell, uCoast; uniform float uSeaSpan; uniform float uSeaTime, uSeaOpacity, uSeaRange; uniform vec3 uShallow, uDeep, uShoreC, uSheenC; uniform float uShoreI, uSheenI, uNight, uRain, uWeatherTime; varying float vMeshDepth; varying float vMeshShore; varying vec3 vWPos;`)
      .replace('#include <color_fragment>', /* glsl */`
        float vDepth=vMeshDepth, vShore=vMeshShore;
        ${lakeMap ? `
        if(vInland>0.5){
          vec2 uv=((vWPos.xz/uSeaSpan+0.5)*${surf.N.toFixed(1)}+0.5)/${surf.M.toFixed(1)};
          float metres=texture2D(uLakeDistance,uv).r*64.0;
          vDepth=mix(0.6,10.0,smoothstep(0.0,60.0,metres));
          vShore=1.0-smoothstep(0.0,14.0,metres);
        }` : ''}
        float dt = smoothstep(0.2, 12.0, vDepth);
        vec3 wc = mix(uShallow, uDeep, dt);
        ${SEA === null ? '' : `
        vec2 seaSlope = vec2(0.0);
        if (vMarine < 0.5 && uCoastDetails && uMode < 0.5) {
          vec4 inlet = texture2D(uCoast,vWPos.xz/uSeaSpan+0.5);
          wc = mix(wc,mix(vec3(0.074,0.235,0.236),vec3(0.025,0.13,0.16),dt),1.0-inlet.a);
          wc = mix(wc,vec3(0.126,0.219,0.153),inlet.b*(1.0-dt));
        }
        if (vMarine > 0.5) {
          vec2 p = vWPos.xz;
          if (uFarmEnabled && texture2D(uFarm, vec2(p.x, -p.y) / uSeaSpan + 0.5).b > 0.025) discard;
          float d = max(0.0, vDepth);
          vec4 shore = texture2D(uCoast, p / uSeaSpan + 0.5);
          float localWater = uCoastDetails && uMode < 0.5 ? 1.0 : 0.0;
          float port = (1.0-shore.a)*localWater;
          float marsh = shore.b*localWater*(1.0-port)*(1.0-smoothstep(2.0,7.0,d));
          float shelter = 0.72*port + 0.88*marsh;
          float windBand = vnoise2(p * 4.2);
          vec2 drift = vec2(0.003, 0.012) * uSeaTime;
          vec2 a, b;
          // 平面波疊在一起會織成格紋；把座標揉彎、細浪分成一片片風區，波峰才像水。
          vec2 bend = ${LAB.ripple ? 'vec2(vnoise2(p * 8.0 + 3.1), vnoise2(p * 8.0 + 41.7)) - 0.5' : 'vec2(0.0)'};
          float gusts = ${LAB.ripple ? '0.30 + 0.80 * smoothstep(0.25, 0.75, vnoise2(p * 6.1 + 9.0))' : '1.0'};
          if (uSeaWind.z > 0.0) {
            // 有風的資料時，波峰排成與風垂直的長條，往去向推進；幅度隨風速。
            mat2 turn = mat2(uSeaWind.x, -uSeaWind.y, uSeaWind.y, uSeaWind.x);
            vec2 q = turn * p * vec2(1.0, 0.36), run = vec2(0.0124, 0.0) * uSeaTime;
            a = texture2D(uSwell, q * 2.0 + windBand * 0.05 + bend * 0.05 - run).rg - 0.5;
            b = texture2D(uSwell, q * 5.6 - run * 1.7 + a * 0.05 + bend.yx * 0.10).rg - 0.5;
            a.y *= 0.36; b.y *= 0.36;
            seaSlope = ((a + 0.62 * gusts * b) * turn) * (0.38 + windBand * 0.34) * (0.35 + 0.65 * uSeaWind.z);
          } else {
            a = texture2D(uSwell, p * 1.74 + windBand * 0.08 + bend * 0.055 - drift).rg - 0.5;
            mat2 spin = mat2(0.81, 0.586, -0.586, 0.81);
            b = texture2D(uSwell, spin * p * 4.9 + drift.yx + a * 0.06 + bend.yx * 0.12).rg - 0.5;
            seaSlope = (a + 0.68 * gusts * (b * spin)) * (0.38 + windBand * 0.34);
          }
          seaSlope *= 1.0-shelter;
          vec3 eye = normalize(cameraPosition - vWPos);
          float grazing = 1.0 - clamp(dot(eye, normalize(vec3(seaSlope.x, 1., seaSlope.y))), 0., 1.);
          float fresnel = pow(grazing, 4.0);
          float deep = 1.0 - exp(-d / clamp(uSeaRange * 0.24, 15., 54.));
          vec3 shoal = mix(vec3(0.022,0.37,0.32), uShallow, 0.15);
          wc = mix(shoal, mix(vec3(0.002,0.033,0.092), uDeep, 0.045), deep);
          wc = mix(wc,mix(vec3(0.046,0.235,0.225),vec3(0.016,0.089,0.108),deep),port);
          vec3 mud = mix(vec3(0.18,0.23,0.108),vec3(0.055,0.166,0.137),smoothstep(0.0,2.8,d));
          wc = mix(wc,mud,marsh);
          wc *= 0.86 + 0.22 * windBand + 0.85 * seaSlope.y;
          wc = mix(wc, vec3(0.44,0.64,0.77), 0.64 * fresnel);
          float shoreM = shore.r * 31.875;
          wc = mix(wc,vec3(0.135,0.255,0.198),shore.g*(0.54+0.1*windBand));
          // 沿岸淺灘透出砂色，沿用現有岸距與波場，深水港池維持深色。
          float sand = (1.0-smoothstep(4.0,20.0,shoreM)) * (1.0-smoothstep(1.5,6.0,d));
          wc = mix(wc,vec3(0.36,0.53,0.39),sand*(0.22+0.14*b.y)*(1.0-shelter));
          float wash = 1.0 - smoothstep(3.0, 18.0, shoreM + 9.0 * b.x);
          float foam = wash * smoothstep(-0.1, 0.22, a.y + b.x + 0.12);
          wc = mix(wc, vec3(0.73,0.92,0.90), foam * 0.78*(1.0-shelter));
          diffuseColor.a = uSeaOpacity * mix(0.62 + deep * 0.38, 1.0, max(max(fresnel, wash),0.60*port));
        }`}
        float shRim = smoothstep(0.55, 0.98, vShore) * (1.0 - vMarine);
        wc = mix(wc, uShoreC, shRim * uShoreI * (1.0 - 0.6 * uNight));
        float farmWater = 0.0;
        if (uFarmEnabled && vMarine < 0.5) {
          float pool = texture2D(uFarm, vec2(vWPos.x, -vWPos.z) / uSeaSpan + 0.5).b;
          farmWater = uFarmReveal * smoothstep(0.005,0.105,pool);
          if (pool > 0.0) wc = mix(wc, pondColor(vWPos.xz, pool, normalize(cameraPosition-vWPos),uFarmSun,uCloud,uPondTime,uPondDistrict), farmWater);
        }
        // 夜間水體沉靜加深，讓倒影更迷人
        if (uMode < 0.5) wc *= mix(vec3(1.0),uRegionTint,(1.0-uNight)*(1.0-0.6*vMarine));
        wc *= mix(1.0, 0.35, uWaterDark);
        // 下雨水面極細微縮雨滴漣漪（三層錯位隨機散落細環，比例縮小至真實 3–7 m 級微漣漪、完全無巨圈網格感）
        if (uRain > 0.01) {
          float ripSum = 0.0;
          mat2 rRot1 = mat2(0.82, -0.57, 0.57, 0.82);
          mat2 rRot2 = mat2(-0.48, 0.88, -0.88, -0.48);
          for (int k = 0; k < 3; k++) {
            vec2 p = k == 0 ? vWPos.xz * 145.0 : (k == 1 ? (rRot1 * vWPos.xz) * 215.0 + 13.7 : (rRot2 * vWPos.xz) * 310.0 - 7.3);
            vec2 cell = floor(p);
            // 隨機偏移每格落點並稀疏化（僅約 45% 格內落雨，消除規則棋盤感）
            float act = step(0.55 - 0.18 * uRain, hsh(vec3(cell, float(k) * 7.1 + 1.3)));
            if (act > 0.5) {
              vec2 jitter = vec2(hsh(vec3(cell, float(k) + 2.1)), hsh(vec3(cell, float(k) + 5.4))) * 0.56 - 0.28;
              vec2 f = fract(p) - 0.5 - jitter;
              float ph = fract(uWeatherTime * (1.25 + 0.35 * float(k)) + hsh(vec3(cell, float(k) * 3.7 + 4.2)));
              float d = length(f);
              float dr = (d - ph * 0.30) / 0.020;
              float ring = exp(-dr * dr) * (1.0 - ph) * smoothstep(0.0, 0.08, ph);
              ripSum += ring * (k == 2 ? 0.55 : 0.80);
            }
          }
          wc += vec3(0.24, 0.30, 0.38) * min(1.0, ripSum) * uRain * (1.0 - 0.38 * uNight);
        }
        // 冬天的水偏灰藍，不是熱帶的青綠。
        wc = mix(wc, dot(wc, vec3(0.2126, 0.7152, 0.0722)) * vec3(0.74, 0.90, 1.06), 0.62 * uWinter);
        diffuseColor.rgb = wc;
        #include <color_fragment>`)
      .replace('#include <opaque_fragment>', `
        if (uPondDistrict) outgoingLight -= (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * (0.88 * farmWater);
        ${LAB.clear ? '// 雲遮住太陽時，水面沒有銳利的陽光碎光。\n        outgoingLight -= reflectedLight.directSpecular * max(0.92 * uRain, 0.80 * uCloud);' : ''}
        // 暖光直接加在青色的水上會中和成死白。波光越強，越蓋過水色，並壓住亮度留下陽光的顏色。
        if (uOutdoor > 0.0) {
          float glint = dot(reflectedLight.directSpecular, vec3(0.2126, 0.7152, 0.0722)), seen = uOutdoor * (1.0 - max(0.92 * uRain, 0.80 * uCloud)), cover = glint / (glint + 0.9);
          vec3 tint = reflectedLight.directSpecular / max(glint, 1e-4);
          outgoingLight = mix(outgoingLight, (outgoingLight - reflectedLight.directSpecular) * (1.0 - 0.85 * cover) + tint * tint * 1.15 * cover, seen);
        }
        #include <opaque_fragment>`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, uPondDistrict ? 0.43 : 0.38, farmWater);
        ${ripple}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${LAB.ripple ? 'normal = normalize(normal + mat3(viewMatrix) * vec3(lakeSlope.x, 0., lakeSlope.y));' : ''}
        ${SEA === null ? '' : 'if (vMarine > 0.5) normal = normalize(mat3(viewMatrix) * vec3(seaSlope.x, 1., seaSlope.y));'}`)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nradiance *= uSkyKeep; iblIrradiance *= uSkyKeep;')
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        {
          // 岸線暖光微反射＋夜間城市水岸碎金倒影波光
          float nearBank = smoothstep(0.68, 0.98, vShore) * (1.0-farmWater);
          if (uSheenI > 0.01) {
            totalEmissiveRadiance += uSheenC * nearBank * (0.45 + 0.55 * uNight) * uSheenI * 0.35;
          }
          ${LAB.mirror ? `if (uWaterDark > 0.02) {
            // 夜裡的水面映出天色，視線越斜映得越多。
            vec3 gaze = normalize(cameraPosition - vWPos);
            totalEmissiveRadiance += uNightSky * (0.10 + 0.62 * pow(1.0 - clamp(gaze.y, 0.0, 1.0), 2.4)) * uWaterDark * (1.0 - 0.6 * farmWater);
            if (uNight > 0.02) {
              // 岸邊燈光順著視線拉長，被橫向波紋切碎。倒影比實際長，縮小成模型時才看得出來。
              vec2 away = -gaze.xz / max(length(gaze.xz), 1e-4), metre = vec2(away.x, -away.y) * 0.001 / uSeaSpan, at = vec2(vWPos.x, -vWPos.z) / uSeaSpan + 0.5, pm = vWPos.xz * 1000.0;
              float grain = max(length(dFdx(pm)), length(dFdy(pm))), pace = clamp(52.0 / max(gaze.y / max(length(gaze.xz), 1e-3), 0.1), 70.0, 300.0) / 10.0, soft = clamp(log2(pace * 1.536 / uSeaSpan) - 0.6, 0.0, 5.0);
              vec2 ride = vec2(dot(pm, vec2(-away.y, away.x)), dot(pm, away));
              float bars = vnoise2(ride * vec2(0.17, 0.33) + uWeatherTime * 0.4) * 0.62 + vnoise2(ride * vec2(0.43, 0.88) - uWeatherTime * 0.3) * 0.38, column = 0.0;
              for (int i = 1; i <= 10; i++) { vec4 lamp = textureLod(uLights, at + metre * pace * (float(i) - 0.5 + 0.7 * (bars - 0.5)), soft); column += (lamp.r * 1.6 + lamp.b * 0.8) * pow(1.0 - float(i) / 11.0, 1.2); }
              totalEmissiveRadiance += vec3(1.0, 0.62, 0.27) * (1.0 - exp(-column * 1.1)) * mix(0.60, 0.10 + smoothstep(0.24, 0.80, bars) * 1.05, 1.0 - smoothstep(1.6, 6.0, grain)) * 0.60 * uNight * (1.0 - farmWater);
            }
          }` : ''}
          if (uNight > 0.02) {
            // 有機細碎水岸金光倒影（雙頻雜訊，完全無規則斜條紋）
            float n1 = vnoise2(vWPos.xz * 24.0 + vec2(uWeatherTime * 0.18, -uWeatherTime * 0.12));
            float n2 = vnoise2(vWPos.xz * 68.0 - vec2(uWeatherTime * 0.25, uWeatherTime * 0.15));
            float sparkle = smoothstep(0.32, 0.85, n1 * 0.6 + n2 * 0.4);
            float cityRef = smoothstep(0.42, 0.98, vShore) * (0.28 + 0.72 * sparkle) * (0.42 + 0.35 * uRain);
            ${LAB.mirror ? '// 四十公尺內沒有路燈，就沒有光可以映：山裡的小水池不會整池發亮。\n            cityRef *= smoothstep(0.008, 0.07, textureLod(uLights, vec2(vWPos.x, -vWPos.z) / uSeaSpan + 0.5, clamp(log2(61.0 / uSeaSpan), 0.0, 8.0)).r);' : ''}
            totalEmissiveRadiance += vec3(1.0, 0.74, 0.40) * cityRef * uNight * 0.36;
          }
        }`);
    inlandWater(sh, LAB.mirror ? '(1.0 - 0.9 * uWaterDark)' : '1.0');
    if(lakeMap){
      sh.uniforms.uLakeDistance={value:lakeMap};
      sh.vertexShader='attribute float aInland; varying float vInland;\n'+sh.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInland=aInland;');
      // The optical gradient follows the shoreline, not the earcut triangles.
      sh.fragmentShader='uniform sampler2D uLakeDistance; varying float vInland;\n'+sh.fragmentShader;
    }
    if (LAB.air && st.id==='city') air.install(sh);
  };
  m.customProgramCacheKey = () => 'water-v16-' + (lakeMap ? 'inland-' : '') + st.id;
  return m;
}

const cache = {};
function materialsFor(st) {
  if (cache[st.id]) return cache[st.id];
  const M = {
    terrain: terrainMaterial(st),
    wall: wallMaterial(st),
    building: buildingMaterial(st),
    tree: new THREE.Color(st.tree.color),
    water: waterMaterial(st),
    waterWall: new THREE.MeshStandardMaterial({
      color: st.water.wall || st.water.color,
      roughness: 0.24,
      metalness: 0.05,
      transparent: SEA !== null || !!st.water.wallOpacity && st.water.wallOpacity < 0.99,
      opacity: st.water.wallOpacity || st.water.opacity || 1,
      depthWrite: SEA === null && !(st.water.wallOpacity && st.water.wallOpacity < 0.95),
    }),
    base: st.base ? new THREE.MeshStandardMaterial({ color: st.base.color, roughness: st.base.rough }) : null,
    floor: tableMaterial(st.floor.color || '#fff'),
    shell: null,
  };
  if (SEA !== null) {
    M.waterWall.onBeforeCompile = (sh) => {
      sh.uniforms.uSeaOpacity = seaOpacity;
      sh.uniforms.uRange = { value: seaRange };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aDepth, aMarine; varying float vWaterDepth; varying float vMarine;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaterDepth = aDepth; vMarine = aMarine;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSeaOpacity, uRange; varying float vWaterDepth, vMarine;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vMarine > 0.5) {
            float t = clamp(vWaterDepth / uRange, 0.0, 1.0);
            diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.06,0.56,0.54), 0.56), vec3(0.006,0.05,0.16), sqrt(t));
            diffuseColor.a = uSeaOpacity * (0.66 + 0.34 * t);
          }`);
    };
  }
  for (const still of [M.waterWall, M.floor, M.base]) if (still) snowRule(still, 'NO_SNOW');
  const sh = st.shell;
  if (sh && sh.kind === 'transmission') {
    M.shell = new THREE.MeshPhysicalMaterial({
      color: sh.color, metalness: 0, roughness: sh.rough, transmission: 1, thickness: sh.thickness, ior: sh.ior,
      attenuationColor: new THREE.Color(sh.attn), attenuationDistance: sh.attnDist || 8,
      clearcoat: sh.clearcoat || 0, clearcoatRoughness: 0.05, specularIntensity: sh.spec ?? 0.5, envMapIntensity: sh.envI ?? 0.6,
    });
    // 玻璃罩只留柔和的反光；太陽的鏡面亮點會糊成一塊白斑，蓋住底下的模型。
    if (LAB.mirror) M.shell.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.10));'); };
  } else if (sh && sh.kind === 'clear') {
    M.shell = new THREE.MeshPhysicalMaterial({
      color: sh.color, metalness: 0, roughness: 0.02, transparent: true, opacity: sh.opacity, depthWrite: false,
      specularIntensity: 1, envMapIntensity: sh.envI ?? 1, clearcoat: 1, clearcoatRoughness: 0.02,
    });
  }
  return (cache[st.id] = M);
}

// ---------- Phase 5：非同步 Web Worker AO 預烤（主執行緒零卡頓） ----------
let aoWorker = null, aoReqId = 0, aoTimer = null, aoReady = false;
function initAOWorker() {
  try {
    aoWorker = new Worker(new URL('./ao-worker.js', import.meta.url), { type: 'module' });
    aoWorker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'ready') { aoReady = true; rebakeAO(true); }
      else if (m.type === 'baked' && m.id === aoReqId) {
        const tex = terrainGeo.userData.aoTex;
        tex.image.data.set(m.data);
        treeShade(true);
        dirty = true;
      }
    };
    aoWorker.onerror = () => { aoWorker = null; bakeTerrainAO(surf, blds, exag, 0.9, terrainGeo); treeShade(true); dirty = true; };
    const slimBlds = blds.map((b) => (b.on !== undefined ? { on: b.on } : { h: b.h, rings: [b.rings[0]] }));
    aoWorker.postMessage({ type: 'init', E: surf.E, N: surf.N, half: surf.half, blds: slimBlds });
  } catch {
    aoWorker = null;
    bakeTerrainAO(surf, blds, exag, 0.9, terrainGeo); treeShade(true);
  }
}
function rebakeAO(now = false) {
  clearTimeout(aoTimer);
  const run = () => {
    if (aoWorker && aoReady) {
      aoWorker.postMessage({ type: 'bake', id: ++aoReqId, exag, strength: 0.9 });
    } else if (!aoWorker) {
      bakeTerrainAO(surf, blds, exag, 0.9, terrainGeo); treeShade(true);
      dirty = true;
    }
  };
  now ? run() : (aoTimer = setTimeout(run, 120));
}

// ---------- 表現法系統：單色／我家紅塊往外擴散／迷你台灣 POI 分色 ----------
let exprMode = 'style'; // 'style' | 'mono' | 'home' | 'poi'
let monoHex = MONO_PALETTE[0].color;
let landmarkChoice = null;
function syncLandmarkColor() {
  const on = landmarkChoice ?? (!current.palette && !['ink','card'].includes(current.id) && !(tower101 && current.id === 'white'));
  $('lmColorChk').checked = on;
  exprUniforms.uLandmarkColor.value = on ? 1 : 0;
  places?.restyle();
  dirty = true;
}
let homeBid = -1;
let homeXY = null;      // [x_east, y_north] 公尺
let homeRadiusM = 600;
let homeGrad = true;
let rippleAnim = null;  // { startMs, durMs }
let poiPinsOn = false;
const poiActive = Object.fromEntries(POI_CATEGORIES.map((c) => [c.id, c.on]));
const POI_META = Object.fromEntries(POI_CATEGORIES.map((c) => [c.id, c]));

// 統計每類 POI 建物數（可於非同步補載 POI 後重算）
const poiCounts = Object.fromEntries(POI_CATEGORIES.map((c) => [c.id, 0]));
const greenCount = landuse.filter((l) => l.c === 'green').length;
function recountPois() {
  for (const c of POI_CATEGORIES) poiCounts[c.id] = 0;
  for (const b of blds) if (b.poi && poiCounts[b.poi] !== undefined) poiCounts[b.poi]++;
  if (poiCounts.park === 0 && greenCount > 0) poiCounts.park = greenCount;
}
recountPois();

// 內附收藏模型（data/packs/*）若尚未內嵌新版迷你台灣 POI，於背景即時掛載 poi_z14.pmtiles，
// 讓收藏模型與自製模型擁有完全一致的 9 大類 POI 分色、插針與游標懸停資訊。
async function enrichCuratedPois() {
  if (genPack || meta.poi || pois.length > 0) return;
  const lat = meta.center.lat, lon = meta.center.lon;
  const dlat = (half * 1.05) / 110574;
  const dlon = (half * 1.05) / (111320 * Math.cos((lat * Math.PI) / 180));
  const bb = [lon - dlon, lat - dlat, lon + dlon, lat + dlat];
  const poiRaw = await readVectorOptional('poi', ['poi_poly', 'poi_pt'], bb);
  if (!poiRaw.poi_poly?.size && !poiRaw.poi_pt?.size) return;

  const PRIO = { temple: 95, transit: 90, med: 82, edu: 78, safety: 72, civic: 66, park: 58, comm: 50, life: 32 };
  const LM_CAT = {
    '101': 'comm', '85sky': 'comm', dome: 'park', memorial: 'civic', sys_hall: 'civic',
    tnam1: 'civic', tnam2: 'civic', tpac: 'civic', tnt: 'civic', kmc: 'civic', taozhu: 'comm',
    grand_hotel: 'comm', presidential: 'civic', station_gable: 'transit', chimei: 'civic', kex: 'comm',
  };
  const bPrio = new Int16Array(blds.length);
  for (let i = 0; i < blds.length; i++) {
    const b = blds[i];
    if (b.lm && LM_CAT[b.lm] && !b.poi) { b.poi = LM_CAT[b.lm]; b.pn = b.pn || b.lm_name; }
    if (b.poi) bPrio[i] = PRIO[b.poi] || 50;
    if (b.lm) bPrio[i] = Math.max(bPrio[i], 88);
  }

  const seenPoly = new Set();
  for (const fs of poiRaw.poi_poly.values()) {
    for (const f of fs) {
      const cat = f.properties?.cat;
      if (!cat || !PRIO[cat]) continue;
      const name = f.properties.name || null;
      const imp = +(f.properties.imp || 5);
      const pr = PRIO[cat] + imp * 0.5;
      const geom = f.geometry;
      const polyList = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
      for (const ringsLL of polyList) {
        if (ringsLL[0]?.length && isStationPOI(cat, name, ...ringsLL[0][0])) continue;
        const ring = ringsLL[0]?.map(([lo, la]) => P_PROJ.fwd(lo, la));
        if (!ring || ring.length < 3) continue;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const [x, y] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 < -half || x0 > half || y1 < -half || y0 > half) continue;
        for (let i = 0; i < blds.length; i++) {
          if (blds[i].on !== undefined || pr <= bPrio[i]) continue;
          const bx = picker2D.centers[i * 2], by = picker2D.centers[i * 2 + 1];
          if (bx < x0 || bx > x1 || by < y0 || by > y1) continue;
          if (!inRing(bx, by, ring)) continue;
          blds[i].poi = cat;
          if (name && !blds[i].pn) blds[i].pn = name;
          bPrio[i] = pr;
        }
        const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5;
        const pk = `${cat}|${name || ''}|${Math.round(cx / 60)}|${Math.round(cy / 60)}`;
        if (name && Math.abs(cx) <= half && Math.abs(cy) <= half && !seenPoly.has(pk)) {
          seenPoly.add(pk);
          pois.push({ x: Math.round(cx * 10) / 10, y: Math.round(cy * 10) / 10, cat, name, imp });
        }
      }
    }
  }

  for (const fs of poiRaw.poi_pt.values()) {
    const f = fs[0];
    if (!f || f.geometry?.type !== 'Point') continue;
    const cat = f.properties?.cat;
    if (!cat || !PRIO[cat]) continue;
    const [x, y] = P_PROJ.fwd(f.geometry.coordinates[0], f.geometry.coordinates[1]);
    if (Math.abs(x) > half || Math.abs(y) > half) continue;
    const name = f.properties.name || null;
    const imp = +(f.properties.imp || 4);
    const pr = PRIO[cat] + imp * 0.5;
    if (isStationPOI(cat, name, ...f.geometry.coordinates)) {
      if (!pois.some(p => p.underground)) pois.push({ x, y, cat, name: '捷運象山站', imp, underground: true });
      continue;
    }
    pois.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, cat, name, imp });
    const bid = picker2D.pick(x, y, 22);
    if (bid >= 0 && pr > bPrio[bid]) {
      if (blds[bid].lm && (cat === 'med' || cat === 'life')) continue;
      blds[bid].poi = cat;
      if (name && !blds[bid].pn) blds[bid].pn = name;
      bPrio[bid] = pr;
    }
  }

  meta.sources = meta.sources || {};
  meta.sources.poi = { label: 'OpenStreetMap＋迷你台灣公開圖層（即時補載）', license: 'ODbL／政府資料開放授權' };
  recountPois();
  updateCredits();
  if (exprMode === 'poi') { refreshPoiTexture(); rebuildPoiPins(); renderModeBar(); }
  else if (exprMode === 'home') { updateHomeInfo(); }
}

function refreshPoiTexture() {
  bldColorData.fill(0);
  const col = new THREE.Color();
  for (let i = 0; i < Math.min(blds.length, BLD_TEX_W * BLD_TEX_W); i++) {
    const b = blds[i];
    if (!b.poi || !poiActive[b.poi]) continue;
    const cat = POI_META[b.poi];
    if (!cat) continue;
    col.set(cat.color);
    const k = i * 4;
    bldColorData[k] = Math.round(col.r * 255);
    bldColorData[k + 1] = Math.round(col.g * 255);
    bldColorData[k + 2] = Math.round(col.b * 255);
    bldColorData[k + 3] = 255;
  }
  bldColorTex.needsUpdate = true;
  dirty = true;
}

// 建立迷你建築模型 POI 插針（依類別權重＋距離抽稀，避免市中心擁擠；保留 keptPins 供游標懸停偵測）
let keptPins = [];
function rebuildPoiPins() {
  keptPins = [];
  while (poiPinsGroup.children.length) {
    const ch = poiPinsGroup.children.pop();
    ch.geometry?.dispose();
    ch.material?.dispose();
  }
  if (exprMode !== 'poi' || !poiPinsOn) { poiPinsGroup.visible = false; dirty = true; return; }

  // 收集候選插針點（優先用資料包 pois，輔以命中的重要建物）
  const cands = [];
  const weight = { transit: 10, med: 8, edu: 7, temple: 6, safety: 5, civic: 5, comm: 4, park: 3, life: 1 };
  for (const p of pois) {
    if (!poiActive[p.cat]) continue;
    cands.push({ x: p.x, y: p.y, cat: p.cat, name: p.name, bid: p.underground ? -1 : undefined, w: (weight[p.cat] || 2) + (p.imp || 0) });
  }
  if (!cands.length) {
    for (let i = 0; i < blds.length; i++) {
      const b = blds[i];
      if (!b.poi || !poiActive[b.poi]) continue;
      cands.push({ x: picker2D.centers[i * 2], y: picker2D.centers[i * 2 + 1], cat: b.poi, name: b.pn || b.t || '', w: weight[b.poi] || 2, topZ: tops[i], bid: i });
    }
  }
  cands.sort((a, b) => b.w - a.w);
  // 空間抽稀：120 m 內最多留 1 支插針，總上限 45 支（像展覽級精緻建築模型細針）
  const kept = [], minD2 = 120 * 120;
  for (const c of cands) {
    if (kept.length >= 45) break;
    if (kept.some((k) => (k.x - c.x) ** 2 + (k.y - c.y) ** 2 < minD2)) continue;
    kept.push(c);
  }
  if (!kept.length) { poiPinsGroup.visible = false; dirty = true; return; }

  const stemGeo = new THREE.CylinderGeometry(0.0014, 0.0014, 1, 6);
  const headGeo = new THREE.SphereGeometry(0.0068, 12, 10);
  const stemMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.25 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, metalness: 0.05 });
  const stems = new THREE.InstancedMesh(stemGeo, stemMat, kept.length);
  const heads = new THREE.InstancedMesh(headGeo, headMat, kept.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color();

  kept.forEach((p, i) => {
    const gZ = sampleE(surf.E, surf.half, surf.N, p.x, p.y);
    const bid = p.bid ?? picker2D.pick(p.x, p.y, 12);
    const baseY = (p.topZ ?? (bid >= 0 ? tops[bid] : gZ)) * S * exag;
    const pinH = 0.045 * KS; // 世界單位固定細針高（不隨垂直誇大變形）
    pos.set(p.x * S, baseY + pinH * 0.5, -p.y * S);
    sc.set(1, pinH, 1);
    m.compose(pos, q, sc);
    stems.setMatrixAt(i, m);

    pos.set(p.x * S, baseY + pinH, -p.y * S);
    sc.set(1, 1, 1);
    m.compose(pos, q, sc);
    heads.setMatrixAt(i, m);

    col.set(POI_META[p.cat]?.color || '#d93829');
    stems.setColorAt(i, col);
    heads.setColorAt(i, col);
    keptPins.push({ x: p.x, y: p.y, wx: p.x * S, wy: baseY + pinH, wz: -p.y * S, cat: p.cat, name: p.name, bid });
  });
  stems.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  poiPinsGroup.add(stems, heads);
  poiPinsGroup.visible = true;
  dirty = true;
}

// 建立「我家」3D 地面同心圓距離環＋同步擴散波紋前緣環（貼合地形高度）
let homeWaveLine = null;
function buildTerrainRingSegs(hx, hy, rad, segs = 96) {
  const pts = [];
  let prev = null;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const x = hx + Math.cos(a) * rad, y = hy + Math.sin(a) * rad;
    const inside = Math.abs(x) <= half - 2 && Math.abs(y) <= half - 2 && (!clipRing || ptInRing(x, y, clipRing));
    if (!inside) { prev = null; continue; }
    const z = sampleE(surf.E, surf.half, surf.N, x, y) + 2.4;
    const cur = new THREE.Vector3(x * S, z * S, -y * S);
    if (prev) pts.push(prev, cur);
    prev = cur;
  }
  return pts;
}
function syncHomeRingWave(curR, activeWave = false) {
  if (!homeRingsGroup.visible || !homeXY) return;
  const [hx, hy] = homeXY;
  // 各靜態參考環依波紋前緣抵達時平滑浮現
  for (const ch of homeRingsGroup.children) {
    if (ch === homeWaveLine) continue;
    const rad = ch.userData.rad || 0;
    const baseOp = ch.userData.baseOp || 0.4;
    const k = activeWave ? Math.max(0, Math.min(1, (curR - (rad - 55)) / 65)) : 1;
    ch.material.opacity = baseOp * k;
    ch.visible = ch.material.opacity > 0.01;
  }
  // 動態擴散波紋前緣環（從我家中心同步擴散到目前 homeRadiusM 外緣）
  if (homeWaveLine) {
    if (!activeWave || curR < 8) {
      homeWaveLine.visible = false;
    } else {
      const pts = buildTerrainRingSegs(hx, hy, curR, 84);
      if (pts.length >= 2) {
        homeWaveLine.geometry.dispose();
        homeWaveLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
        const fadeOut = 1 - Math.max(0, (curR / Math.max(1, homeRadiusM) - 0.84) / 0.16);
        homeWaveLine.material.opacity = 0.92 * fadeOut;
        homeWaveLine.visible = fadeOut > 0.01;
      } else {
        homeWaveLine.visible = false;
      }
    }
  }
}
function rebuildHomeRings() {
  while (homeRingsGroup.children.length) {
    const ch = homeRingsGroup.children.pop();
    ch.geometry?.dispose();
    ch.material?.dispose();
  }
  homeWaveLine = null;
  if (exprMode !== 'home' || !homeXY) { homeRingsGroup.visible = false; dirty = true; return; }
  const [hx, hy] = homeXY;
  const radii = [...new Set([250, 500, 1000, homeRadiusM].filter((r) => r <= homeRadiusM + 1 && r <= half * 1.45))];
  for (const rad of radii) {
    const pts = buildTerrainRingSegs(hx, hy, rad, 96);
    if (pts.length < 2) continue;
    const isOuter = Math.abs(rad - homeRadiusM) < 2;
    const baseOp = isOuter ? 0.78 : 0.34;
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: '#d93829', transparent: true, opacity: baseOp });
    const line = new THREE.LineSegments(g, mat);
    line.userData = { rad, baseOp };
    homeRingsGroup.add(line);
  }
  homeWaveLine = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: '#ff4b3a', transparent: true, opacity: 0.92 }),
  );
  homeWaveLine.visible = false;
  homeRingsGroup.add(homeWaveLine);
  homeRingsGroup.visible = true;
  syncHomeRingWave(exprUniforms.uRippleR.value, !!rippleAnim);
  dirty = true;
}

function setHomeBuilding(bid, animate = true) {
  if (bid < 0 || bid >= blds.length) return;
  homeBid = bid;
  const hx = picker2D.centers[bid * 2], hy = picker2D.centers[bid * 2 + 1];
  homeXY = [hx, hy];
  exprUniforms.uHomeBid.value = bid;
  exprUniforms.uHomeXZ.value.set(hx, -hy);
  exprUniforms.uRippleMaxR.value = homeRadiusM;
  exprUniforms.uRippleGrad.value = homeGrad ? 1.0 : 0.0;
  if (animate) {
    exprUniforms.uRippleR.value = 0;
    rippleAnim = { startMs: performance.now(), durMs: Math.round(950 + homeRadiusM * 0.55) };
  } else {
    exprUniforms.uRippleR.value = homeRadiusM;
    rippleAnim = null;
  }
  rebuildHomeRings();
  updateHomeInfo();
  showInspect(bid);
  dirty = true;
}

function updateHomeInfo() {
  const el = $('homeInfo');
  if (!el) return;
  if (homeBid < 0 || !homeXY) { el.textContent = '在模型上點擊任一建築，或輸入經緯度定位我家'; return; }
  const b = blds[homeBid];
  const [hx, hy] = homeXY;
  const r2 = homeRadiusM * homeRadiusM;
  let inBld = 0;
  const nearPoi = {};
  for (let i = 0; i < blds.length; i++) {
    if (blds[i].on !== undefined) continue;
    const dx = picker2D.centers[i * 2] - hx, dy = picker2D.centers[i * 2 + 1] - hy;
    if (dx * dx + dy * dy <= r2) {
      inBld++;
      if (blds[i].poi) nearPoi[blds[i].poi] = (nearPoi[blds[i].poi] || 0) + 1;
    }
  }
  const poiStr = ['edu', 'transit', 'med', 'temple']
    .filter((k) => nearPoi[k])
    .map((k) => `${POI_META[k].name.slice(0, 2)} ${nearPoi[k]}`)
    .join('・');
  const nm = b.lm_name || b.pn || b.t || `建物 #${homeBid}`;
  el.textContent = `我家：${nm}（高 ${Math.round(b.h)} m）｜${homeRadiusM} m 內 ${inBld} 棟${poiStr ? '（' + poiStr + '）' : ''}`;
}

function heightBasis(b) {
  if (b.lm) return '地標模型・示意';
  if (b.split) return '建築分段・推估';
  switch (b.src?.replace(/^exp_/, 'v4_')) {
    case 'tc114': return '臺中官方樓層換算・較高可信度';
    case 'tc114_est': return '臺中建物輪廓・樓層推估';
    case 'v4_permit': return '臺北建照樓層換算・較高可信度';
    case 'v4_addr_h': return '門牌最高樓層校準・間接推估';
    case 'v4_addr': return '門牌生成量體・推估';
    case 'v4_voro': return 'GBA 依門牌分棟・推估';
    case 'ov_osm': return 'OSM 標註高度或樓層・未核實';
    case 'ov_shi': return 'Overture 高度或樓層・未核實';
    case 'ov_est': return '輪廓型態推估・低可信度';
    case 'ov_shi_gba': case 'ov_osm_gba': return 'Overture 輪廓・GBA 高度推估';
    case 'ours2': case 'gba': return 'GBA 衛星推估・低可信度';
    case 'roof_add': return '屋頂加蓋・示意';
    case 'campus': return '校方樓層清冊或公開資料換算';
    case 'lot': return '門牌樓層・輪廓依門牌推定';
    case 'lot_est': return '輪廓依門牌推定・樓層推估';
    case 'sat': return '屋頂判讀自正射影像・樓層推估';
    case 'sat_fill': return '依周圍補上・推估';
    default: return '高度依據未詳';
  }
}
function heightInfo(b) {
  if (b.rawH != null) {
    const adjusted = b.h !== b.rawH;
    return `顯示 ${b.h} m（${adjusted ? '模擬' : '原始'}） · ${adjusted ? '原始 ' + b.rawH : '模擬 ' + b.review.height} m · ${heightBasis(b)}`;
  }
  return `高 ${Math.round(b.h)} m${b.f ? `（約 ${b.f} 層）` : ''} · ${heightBasis(b)}`;
}

function showInspect(bid) {
  const card = $('inspectCard');
  if (bid < 0 || bid >= blds.length) { card.classList.remove('on'); return; }
  const b = blds[bid];
  const cat = b.poi ? POI_META[b.poi] : null;
  const isHome = exprMode === 'home' && bid === homeBid;
  const title = isHome
    ? `我家・${b.lm_name || b.pn || b.t || `建物 #${bid}`}`
    : (b.lm_name || b.pn || b.t || (cat ? cat.name : `建築量體 #${bid}`));
  const dotColor = isHome ? '#d93829' : (cat ? cat.color : '#8a877f');
  $('icDot').style.background = dotColor;
  $('icTitle').textContent = title;
  const parts = [];
  if (cat) parts.push(cat.name);
  parts.push(heightInfo(b));
  if (b.rawH != null) {
    const { neighbors, median, cover } = b.review;
    parts.push(`200 公尺內 ${neighbors} 棟的中位數 ${median} m，農地與池塘占 ${Math.round(cover * 100)}%`);
  }
  if (homeXY && bid !== homeBid) {
    const d = Math.hypot(picker2D.centers[bid * 2] - homeXY[0], picker2D.centers[bid * 2 + 1] - homeXY[1]);
    parts.push(`距我家 ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(2) + ' km'}`);
  }
  $('icMeta').textContent = parts.join('　');
  card.classList.add('on');
}

function renderModeBar() {
  const bar = $('modeBar');
  bar.innerHTML = '';
  if (exprMode === 'style') { bar.classList.remove('on'); canvas.classList.remove('pick-mode'); return; }
  bar.classList.add('on');
  canvas.classList.toggle('pick-mode', exprMode === 'home');

  if (exprMode === 'mono') {
    const row = document.createElement('div'); row.className = 'mb-row';
    for (const sw of MONO_PALETTE) {
      const btn = document.createElement('button');
      btn.className = 'swatch' + (monoHex.toLowerCase() === sw.color.toLowerCase() ? ' on' : '');
      btn.style.background = sw.color; btn.title = sw.name;
      btn.onclick = () => {
        monoHex = sw.color;
        exprUniforms.uMonoColor.value.set(monoHex);
        renderModeBar();
        dirty = true;
      };
      row.appendChild(btn);
    }
    const pick = document.createElement('input');
    pick.type = 'color'; pick.className = 'color-pick'; pick.value = monoHex; pick.title = '自訂建物顏色';
    pick.oninput = (e) => { monoHex = e.target.value; exprUniforms.uMonoColor.value.set(monoHex); dirty = true; };
    row.appendChild(pick);
    bar.appendChild(row);
  } else if (exprMode === 'home') {
    const info = document.createElement('div'); info.id = 'homeInfo';
    const row1 = document.createElement('div'); row1.className = 'mb-row';
    const inp = document.createElement('input');
    inp.className = 'coord-in'; inp.placeholder = '緯度, 經度（如 25.0337, 121.5648）';
    inp.value = homeXY ? (() => { const [lo, la] = P_PROJ.inv(homeXY[0], homeXY[1]); return `${la.toFixed(5)}, ${lo.toFixed(5)}`; })() : '';
    const goBtn = document.createElement('button'); goBtn.className = 'mini-btn'; goBtn.textContent = '定位';
    goBtn.onclick = () => {
      const nums = inp.value.match(/-?\d+(?:\.\d+)?/g);
      if (!nums || nums.length < 2) return;
      let a = parseFloat(nums[0]), b = parseFloat(nums[1]);
      const [lo, la] = a > 90 ? [a, b] : [b, a];
      const [x, y] = P_PROJ.fwd(lo, la);
      if (Math.abs(x) > half || Math.abs(y) > half) { $('homeInfo').textContent = '這個座標在目前模型方框外'; return; }
      const bid = picker2D.pick(x, y, 80);
      if (bid >= 0) setHomeBuilding(bid, true);
      else $('homeInfo').textContent = '此座標附近沒有建物';
    };
    inp.onkeydown = (e) => { if (e.key === 'Enter') goBtn.click(); };
    row1.append(inp, goBtn);

    const row2 = document.createElement('div'); row2.className = 'mb-row';
    row2.innerHTML = `<span class="lbl">擴散</span><input type="range" min="200" max="1500" step="50" value="${homeRadiusM}" style="flex:1"><span class="lbl" id="radLbl">${homeRadiusM} m</span>`;
    row2.querySelector('input').oninput = (e) => {
      homeRadiusM = +e.target.value;
      $('radLbl').textContent = `${homeRadiusM} m`;
      rippleAnim = null;
      exprUniforms.uRippleMaxR.value = homeRadiusM;
      exprUniforms.uRippleR.value = homeRadiusM;
      rebuildHomeRings(); updateHomeInfo(); dirty = true;
    };

    const row3 = document.createElement('div'); row3.className = 'mb-row';
    const ctrBtn = document.createElement('button'); ctrBtn.className = 'mini-btn'; ctrBtn.textContent = '設中心';
    ctrBtn.onclick = () => { const bid = picker2D.pick(0, 0, 180); if (bid >= 0) setHomeBuilding(bid, true); };
    const gradBtn = document.createElement('button'); gradBtn.className = 'mini-btn' + (homeGrad ? ' on' : ''); gradBtn.textContent = homeGrad ? '漸層擴散' : '僅紅標';
    gradBtn.onclick = () => {
      homeGrad = !homeGrad; exprUniforms.uRippleGrad.value = homeGrad ? 1.0 : 0.0;
      gradBtn.textContent = homeGrad ? '漸層擴散' : '僅紅標'; gradBtn.classList.toggle('on', homeGrad);
      dirty = true;
    };
    const replayBtn = document.createElement('button'); replayBtn.className = 'mini-btn'; replayBtn.textContent = '重播波紋';
    replayBtn.onclick = () => { if (homeBid >= 0) setHomeBuilding(homeBid, true); };
    row3.append(ctrBtn, gradBtn, replayBtn);
    bar.append(info, row1, row2, row3);
    updateHomeInfo();
  } else if (exprMode === 'poi') {
    const grid = document.createElement('div'); grid.className = 'poi-grid';
    for (const c of POI_CATEGORIES) {
      const chip = document.createElement('button');
      chip.className = 'poi-chip' + (poiActive[c.id] ? ' on' : '');
      chip.innerHTML = `<i style="background:${c.color}"></i><span>${c.name}</span><em>${poiCounts[c.id] || 0}</em>`;
      chip.onclick = () => {
        poiActive[c.id] = !poiActive[c.id];
        chip.classList.toggle('on', poiActive[c.id]);
        refreshPoiTexture();
        rebuildPoiPins();
      };
      grid.appendChild(chip);
    }
    const row = document.createElement('div'); row.className = 'mb-row'; row.style.justifyContent = 'space-between';
    const pinLbl = document.createElement('label'); pinLbl.className = 'chk';
    pinLbl.innerHTML = `<input type="checkbox" ${poiPinsOn ? 'checked' : ''}><span>模型插針</span>`;
    pinLbl.querySelector('input').onchange = (e) => { poiPinsOn = e.target.checked; rebuildPoiPins(); };
    const allBtn = document.createElement('button'); allBtn.className = 'mini-btn'; allBtn.textContent = '全開/收斂';
    allBtn.onclick = () => {
      const allOn = POI_CATEGORIES.every((c) => poiActive[c.id]);
      for (const c of POI_CATEGORIES) poiActive[c.id] = allOn ? c.tier === 1 : true;
      renderModeBar(); refreshPoiTexture(); rebuildPoiPins();
    };
    row.append(pinLbl, allBtn);
    const tip = document.createElement('div');
    tip.style.cssText = 'font-size:12px;color:var(--ink-soft);line-height:1.4';
    tip.textContent = '游標移到建物或插針上即時顯示名稱與分類';
    bar.append(grid, row, tip);
  } else if (exprMode === 'height') {
    const stat = document.createElement('div');
    stat.id = 'heightStat';
    stat.style.cssText = 'font-size:12px;color:var(--ink-soft);font-variant-numeric:tabular-nums';
    const rRow = document.createElement('div'); rRow.className = 'mb-row';
    for (const r of HEIGHT_RAMPS) {
      const btn = document.createElement('button');
      btn.className = 'ramp-btn' + (heightRampId === r.id ? ' on' : '');
      btn.title = r.name;
      btn.style.background = `linear-gradient(90deg, ${r.stops.join(',')})`;
      btn.onclick = () => { heightRampId = r.id; renderModeBar(); refreshHeightTexture(); };
      rRow.appendChild(btn);
    }
    const maxSlider = Math.min(180, Math.max(40, Math.floor(maxBldHAll * 0.7 / 10) * 10));
    const fRow = document.createElement('div'); fRow.className = 'mb-row';
    fRow.innerHTML = `<span class="lbl">篩選</span><input type="range" min="0" max="${maxSlider}" step="5" value="${heightMinM}" style="flex:1"><span class="lbl" id="hMinLbl">${heightMinM > 0 ? '≥' + heightMinM + 'm' : '全部'}</span>`;
    fRow.querySelector('input').oninput = (e) => {
      heightMinM = +e.target.value;
      $('hMinLbl').textContent = heightMinM > 0 ? `≥${heightMinM}m` : '全部';
      refreshHeightTexture();
    };
    bar.append(stat, rRow, fRow);
  }
}

// ---------- 高度天際線表現法（樓高色帶漸層＋高度門檻篩選，共用 1 draw call 查詢貼圖） ----------
let heightRampId = HEIGHT_RAMPS[0].id;
let heightMinM = 0;
const tallestBuilding = () => Math.max(30, blds.reduce((m, b) => Math.max(m, b.on === undefined ? (b.h || 0) : 0), 0));
let maxBldHAll = tallestBuilding();
function sampleRamp(stops, t, out) {
  const n = stops.length - 1;
  const f = Math.max(0, Math.min(1, t)) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const a = new THREE.Color(stops[i]), b = new THREE.Color(stops[i + 1]);
  return out.copy(a).lerp(b, f - i);
}
function refreshHeightTexture() {
  bldColorData.fill(0);
  const ramp = HEIGHT_RAMPS.find((r) => r.id === heightRampId) || HEIGHT_RAMPS[0];
  const col = new THREE.Color();
  // 以對數壓縮避免單一超高地標（如 101）讓其餘中高樓全擠在淺色區
  const capH = Math.min(260, Math.max(55, maxBldHAll * 0.72));
  const denom = Math.log1p(capH);
  let shown = 0;
  for (let i = 0; i < Math.min(blds.length, BLD_TEX_W * BLD_TEX_W); i++) {
    const b = blds[i];
    if (b.on !== undefined) continue;
    const h = b.h || 0;
    if (h < heightMinM) continue;
    shown++;
    const t = Math.min(1, Math.log1p(Math.max(0, h - 6)) / denom);
    sampleRamp(ramp.stops, t, col);
    const k = i * 4;
    bldColorData[k] = Math.round(col.r * 255);
    bldColorData[k + 1] = Math.round(col.g * 255);
    bldColorData[k + 2] = Math.round(col.b * 255);
    bldColorData[k + 3] = 255;
  }
  bldColorTex.needsUpdate = true;
  const statEl = $('heightStat');
  if (statEl) statEl.textContent = heightMinM > 0 ? `高亮 ≥ ${heightMinM} m：${shown.toLocaleString()} 棟` : `依樓高漸層著色（最高 ${Math.round(maxBldHAll)} m）`;
  dirty = true;
}

const MODE_NAMES = { style: '原色', mono: '單色', home: '我家', poi: 'POI', height: '高度' };
const WEATHER_NAMES = { satellite:'衛星雲影', replay: '資料回放', clear: '晴朗', cloudy: '多雲', drizzle: '細雨', rain: '驟雨', afterrain:'雨後', mist:'薄霧', snow: '飄雪', snowsun: '雪晴' };
function updateDockSummary() {
  const el = $('dockSummaryText');
  if (!el) return;
  el.textContent = `${current.name}·${MODE_NAMES[exprMode] || '原色'}·${$('timeLabel').textContent || clockLabel(tTimeTarget)}·${WEATHER_NAMES[weather.mode()] || '晴朗'}·${exag.toFixed(1)}×`;
}

function setMode(m) {
  exprMode = m;
  exprUniforms.uMode.value = m === 'mono' ? 1 : m === 'home' ? 2 : (m === 'poi' || m === 'height') ? 3 : 0;
  document.querySelectorAll('#modePicker button').forEach(b => markSelected(b, b.dataset.m === m));
  if (m === 'poi') { refreshPoiTexture(); rebuildPoiPins(); }
  else { poiPinsGroup.visible = false; }
  if (m === 'height') { refreshHeightTexture(); }
  if (m === 'home') {
    if (homeBid < 0) {
      const bid = picker2D.pick(0, 0, 250);
      if (bid >= 0) setHomeBuilding(bid, true);
    } else {
      rebuildHomeRings();
    }
  } else {
    homeRingsGroup.visible = false;
  }
  renderModeBar();
  if (m === 'height') refreshHeightTexture();
  updateDockSummary();
  dirty = true;
}

// 3D 射線精準對位地形平面 → 2D 空間格網查建物（零全網格 Raycast 負擔）
const raycaster = new THREE.Raycaster();
const ptrNdc = new THREE.Vector2();
const hitPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPt = new THREE.Vector3();
function pickBuildingAtClient(clientX, clientY) {
  ptrNdc.set((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ptrNdc, camera);
  // 沿射線與平均地面平面相交後做 3 次地形高度迭代收斂（精準到公尺，含浮動垂直偏移）
  const offY = model.position.y;
  const baseH = ((meta.height.min_m + meta.height.max_m) * 0.35 - BASE) * S * exag + offY;
  hitPlane.constant = -baseH;
  if (!raycaster.ray.intersectPlane(hitPlane, hitPt)) return -1;
  for (let k = 0; k < 3; k++) {
    const x = hitPt.x / S, y = -hitPt.z / S;
    if (Math.abs(x) > half * 1.1 || Math.abs(y) > half * 1.1) break;
    const gz = sampleE(surf.E, surf.half, surf.N, Math.max(-half, Math.min(half, x)), Math.max(-half, Math.min(half, y))) * S * exag + offY;
    hitPlane.constant = -gz;
    if (!raycaster.ray.intersectPlane(hitPlane, hitPt)) break;
  }
  const x = hitPt.x / S, y = -hitPt.z / S;
  if (Math.abs(x) > half || Math.abs(y) > half) return -1;
  return picker2D.pick(x, y, 28);
}

// 游標懸停 POI／插針／地標即時浮動提示（28 ms 節流，零重型網格 Raycast）
const ttEl = $('poiTooltip');
const pinProjV = new THREE.Vector3();
let lastHoverMs = 0;
function hideTooltip() { ttEl.classList.remove('on'); }
function showTooltipAt(x, y, { color, title, catLabel, metaText }) {
  $('ttDot').style.background = color;
  $('ttTitle').textContent = title;
  $('ttCat').textContent = catLabel || '';
  $('ttCat').style.display = catLabel ? '' : 'none';
  $('ttMeta').textContent = metaText || '';
  $('ttMeta').style.display = metaText ? '' : 'none';
  ttEl.classList.add('on');
  const tw = ttEl.offsetWidth || 180, th = ttEl.offsetHeight || 52;
  const tx = x + tw + 28 <= innerWidth ? x + 16 : x - tw - 16;
  const ty = y + th + 28 <= innerHeight ? y + 16 : Math.max(12, y - th - 16);
  ttEl.style.transform = `translate(${Math.max(12, tx)}px, ${ty}px)`;
}
function pickPinAtClient(clientX, clientY) {
  if (exprMode !== 'poi' || !poiPinsOn || !keptPins.length) return null;
  let best = null, bestD2 = 20 * 20;
  const offY = solid.position.y;
  for (const p of keptPins) {
    pinProjV.set(p.wx, p.wy + offY, p.wz).project(camera);
    if (pinProjV.z > 1 || pinProjV.z < -1) continue;
    const sx = (pinProjV.x * 0.5 + 0.5) * innerWidth;
    const sy = (-pinProjV.y * 0.5 + 0.5) * innerHeight;
    const d2 = (sx - clientX) ** 2 + (sy - clientY) ** 2;
    if (d2 < bestD2) { bestD2 = d2; best = p; }
  }
  return best;
}

// 區分拖曳旋轉與點擊選棟（位移 < 5 px 才視為點擊）；未拖曳時移動游標即時顯示 POI／地標資訊
let downXY = null;
canvas.addEventListener('pointerdown', (e) => { downXY = !galleryOnly && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey ? [e.clientX, e.clientY] : null; hideTooltip(); });
canvas.addEventListener('pointerleave', hideTooltip);
canvas.addEventListener('pointercancel', () => { downXY = null; hideTooltip(); });
canvas.addEventListener('pointermove', (e) => {
  if (galleryOnly || !$('hoverInfo').checked || e.buttons || e.pointerType === 'touch' || downXY) { hideTooltip(); return; }
  const now = performance.now();
  if (now - lastHoverMs < 28) return;
  lastHoverMs = now;

  // 1) 優先偵測 POI 模型插針
  const pin = pickPinAtClient(e.clientX, e.clientY);
  if (pin) {
    const cat = POI_META[pin.cat];
    const b = pin.bid >= 0 ? blds[pin.bid] : null;
    const parts = pin.name === '捷運象山站' && pin.bid < 0 ? ['地下車站'] : [];
    if (b) parts.push(heightInfo(b));
    if (homeXY) {
      const d = Math.hypot(pin.x - homeXY[0], pin.y - homeXY[1]);
      parts.push(`距我家 ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(2) + ' km'}`);
    }
    showTooltipAt(e.clientX, e.clientY, {
      color: cat?.color || '#d93829',
      title: pin.name || b?.lm_name || b?.pn || cat?.name || 'POI 地點',
      catLabel: cat?.name || 'POI',
      metaText: parts.join('　'),
    });
    return;
  }

  // 2) 偵測建物（POI／地標／廟宇在任何模式都顯示；POI 或我家模式下顯示所有命名或類別建物）
  const bid = pickBuildingAtClient(e.clientX, e.clientY);
  if (bid < 0) { hideTooltip(); return; }
  const b = blds[bid];
  const cat = b.poi ? POI_META[b.poi] : null;
  const hasPoiInfo = !!(b.lm_name || b.pn || b.t || (cat && (exprMode !== 'poi' || poiActive[b.poi])));
  const isHome = exprMode === 'home' && bid === homeBid;
  if (!hasPoiInfo && !isHome && exprMode !== 'home' && exprMode !== 'height' && b.rawH == null) { hideTooltip(); return; }
  const parts = [heightInfo(b)];
  if (homeXY && bid !== homeBid) {
    const d = Math.hypot(picker2D.centers[bid * 2] - homeXY[0], picker2D.centers[bid * 2 + 1] - homeXY[1]);
    parts.push(`距我家 ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(2) + ' km'}`);
  }
  showTooltipAt(e.clientX, e.clientY, {
    color: isHome ? '#d93829' : (cat ? cat.color : '#8a877f'),
    title: isHome ? `我家・${b.lm_name || b.pn || b.t || `建物 #${bid}`}` : (b.lm_name || b.pn || b.t || cat?.name || `建物 #${bid}`),
    catLabel: isHome ? '我家' : (cat ? cat.name : (b.lm_name ? '地標' : '')),
    metaText: parts.join('　'),
  });
});
canvas.addEventListener('pointerup', (e) => {
  if ($('fireOn').checked || !downXY) return;
  const dist = Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]);
  downXY = null;
  if (dist > 5) return;
  // 點擊時以實際屋頂和牆面為準，避免斜視高樓選到後方鄰棟。移動仍使用輕量格網。
  ptrNdc.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  raycaster.setFromCamera(ptrNdc, camera);
  const hit = raycaster.intersectObject(buildings, false)[0];
  const id = hit ? bldGeo.attributes.aBid.getX(hit.face.a) : -1;
  const bid = blds[id] ? (blds[id].on ?? id) : exprMode === 'home' ? pickBuildingAtClient(e.clientX, e.clientY) : -1;
  if (exprMode === 'home' && bid >= 0) {
    setHomeBuilding(bid, true);
  } else if (bid >= 0) {
    showInspect(bid);
  } else if (exprMode !== 'home') {
    $('inspectCard').classList.remove('on');
  }
});

// ---------- 誇大與擺放 ----------
let current = STYLES[0];
let floorY = 0;
function layout(bake = true) {
  model.scale.y = exag;
  wallUniforms.uExag.value = exag;
  if (SEA !== null) wallBottom = Math.min(-0.22, bedMin * exag - 0.06);
  const g = wallGeometry(section, exag, wallBottom, clipRing);
  if (clipRing) {
    walls.geometry.dispose();
    walls.geometry = g;
  } else {
    wallGeo.attributes.position.copyArray(g.attributes.position.array);
    wallGeo.attributes.aSurf.copyArray(g.attributes.aSurf.array);
    wallGeo.attributes.position.needsUpdate = wallGeo.attributes.aSurf.needsUpdate = true;
    wallGeo.computeBoundingSphere();
    g.dispose();
  }
  waterWall.geometry.dispose();
  waterWall.geometry = waterWallGeometry(section, exag, clipRing);
  waterWall.visible = waterWall.geometry.userData.any;
  if (poiPinsOn && exprMode === 'poi') rebuildPoiPins();

  const st = current, W = meta.size_m * S;
  base.visible = !!st.base;
  if (st.base) {
    const bh = st.base.h;
    if (clipRing) {
      const padM = (st.base.grow - 1) * meta.size_m * 0.5;
      base.geometry.dispose();
      base.geometry = shapePrismGeometry(clipRing, padM, wallBottom - bh, wallBottom + 0.0005, true);
      base.scale.set(1, 1, 1);
      base.position.set(0, 0, 0);
    } else {
      const bw = W * st.base.grow;
      base.scale.set(bw, bh, bw);
      base.position.set(0, wallBottom - bh / 2 + 0.0005, 0);
    }
    floorY = wallBottom - bh;
  } else {
    floorY = wallBottom - (st.floor.gap || 0.002);
  }
  const mounted = frameType !== 'off';
  if (plaque) { plaque.paint(st.id); plaque.place(plaqueFace, W / 2, wallBottom); plaque.mesh.visible = !mounted; }
  if (mounted) {
    if (!stand) { stand = displayStand(W); solid.add(stand.group); }
    stand.wood.color.set(frameColors[frameType]);
    base.visible = false;
    floorY = -0.059*W;
  }
  if (stand) stand.group.visible = mounted;
  floor.visible = mounted || !st.floor.shadowOnly;
  shadowFloor.visible = !mounted && !!st.floor.shadowOnly && !st.floor.baked;
  contact.visible = mounted || !clipRing && (!!st.floor.shadowOnly || !!st.base);
  bakedShadow.visible = !mounted && !!st.floor.baked;
  document.body.classList.toggle('seamless', !mounted && !!st.floor.shadowOnly);
  floor.position.y = shadowFloor.position.y = floorY;
  bakedShadow.position.y = floorY + 0.0008;
  contact.position.y = floorY + 0.001;
  contact.scale.set(W * 1.7, 1, W * 1.7);

  if (st.shell) {
    const pad = st.shell.pad;
    const top = maxTopM * S * exag + 0.035;
    const bot = wallBottom - (st.base ? 0 : 0.02);
    if (clipRing) {
      shell.geometry.dispose();
      shell.geometry = shapePrismGeometry(clipRing, pad / S, bot, top, false);
      shell.scale.set(1, 1, 1);
      shell.position.set(0, 0, 0);
      shellEdges.geometry.dispose();
      shellEdges.geometry = shapeEdgesGeometry(clipRing, pad / S, bot, top);
      shellEdges.scale.set(1, 1, 1);
      shellEdges.position.set(0, 0, 0);
    } else {
      const sw = W + 2 * pad;
      const shH = top - bot;
      shell.scale.set(sw, shH, sw);
      shell.position.set(0, bot + shH / 2, 0);
      shellEdges.scale.copy(shell.scale);
      shellEdges.position.copy(shell.position);
    }
  }
  $('exagLabel').textContent = `${exag.toFixed(1)}×`;
  updateDockSummary();
  updateCredits();
  if (bake) bakeFloorShadow(false);
  if (shadowRig?.state.wide) shadowRig.aim(exprUniforms.uSunDir.value, shadowExtent());
  renderer.shadowMap.needsUpdate = true;
  dirty = true;
}

// ---------- 光：全風格統一連續時間（日出→正午→黃昏→夜，支援節流陰影烘焙） ----------
const lerpC = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
const lerpN = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function lerpAngle(a, b, t) { const d = ((b - a + 540) % 360) - 180; return a + d * t; }

// The time slider spans 06:00–24:00. Before 06:00 keep the sun in
// the east and fade out the same night palette used after sunset.
let worldLook = null;   // 資料回放時由天文推算與觀測決定；null 為自由創作
const SLICES = ['taipei-20261001', 'gfs-20260628'];
const loadSlice = async (id) => { const r = await fetch(new URL(`./world/${id}.json`, import.meta.url)); if (!r.ok) throw new Error('資料檔沒有回應'); return r.json(); };
const replay = createReplay(loadSlice);
let replayId = null, beforeReplay = 'clear';
const solarDial = solarClock(meta.center, {
  read: () => tTimeTarget, write: setTime, stopMovie: exitMovie, leaveReplay: closeReplay,
});
function localHour(t) {
  if (solarDial.active) return t*24;
  return $('dayFilm').checked && !worldLook ? cityTime/2 : artHour(t)%24;
}
function nightAmount(t) {
  if (solarDial.active) return 1-sstep(-11,1.6,solarDial.at(t).el);
  if (worldLook) return worldLook.night;
  return $('dayFilm').checked && cityTime<12 ? 1-sstep(6,12,cityTime) : sstep(.76,.93,t);
}
function sunAt(T) {
  if (solarDial.active) {
    const {az,el} = solarDial.at(T);
    return {az,el:Math.max(0,el)};
  }
  if (worldLook) return { az: worldLook.sunAz, el: Math.max(1.5, worldLook.sunEl) };
  const s = Math.min(1, T / 0.8), w = snowState.k;
  // 冬天的太陽從東南升起、西南落下，正午也不高：雪景的長影與暖光來自這裡（示意，不是當地實際仰角）。
  return { az: lerpN(75 + 210 * s, 118 + 124 * s, w), el: Math.max(1.5, Math.min(62 * Math.sin(Math.PI * s), 36 + 14 * Math.sin(Math.PI * s)) * lerpN(1, 0.56, w)) };
}
function timeLook(st, T) {
  const d = st.day, n = st.night;
  const { az, el } = sunAt(T);
  const card = st.id === 'card';
  const studio = st.id === 'ink' || (st.id === 'white' && tower101);
  const duskK = d.duskWarm ?? 0.55;
  const warm = (1 - sstep(4, 34, el)) * duskK;
  const nk = nightAmount(T);
  const isWarmStyle = st.id === 'warm';
  const isPaperStyle = st.id === 'paper';
  const sunC = lerpC(d.sun || '#fff7ec', isWarmStyle ? '#ff9e52' : '#ffad6b', warm);
  const sunI = (isWarmStyle ? 0.65 : 0.48) + ((d.sunI || 2.8) - 0.3) * sstep(0, 12, el);
  const duskBg = isWarmStyle ? '#d4cabd' : (st.id === 'acrylic' ? '#8c7e90' : d.bg);
  return {
    bg: lerpC(lerpC(d.bg, duskBg, warm * 0.55), n.bg, nk),
    fog: lerpC(d.fog || d.bg, n.fog || n.bg, nk),
    fogD: lerpN(d.fogD || 0, n.fogD || 0, nk),
    sunAz: lerpAngle(az, n.sunAz, nk), sunEl: lerpN(st.id === 'ink' ? el * 0.44 : card || studio ? el * 0.68 : el, n.sunEl, nk), dayEl: st.id === 'ink' ? el * 0.44 : card || studio ? el * 0.68 : el,
    sun: lerpC(sunC, n.sun, nk), sunI: lerpN(sunI, n.sunI, nk),
    sky: lerpC(d.sky, n.sky, nk), gnd: lerpC(d.gnd, n.gnd, nk),
    hemiI: lerpN(d.hemiI * (0.78 + 0.22 * (1 - warm * 0.6)), n.hemiI, nk),
    rim: lerpC(d.rim || '#ffffff', n.rim || '#8fb0ff', nk),
    rimI: lerpN(d.rimI, n.rimI, nk),
    env: lerpN(d.env, n.env, nk), exposure: lerpN(d.exposure, n.exposure, nk),
    fillI: lerpN((card || studio ? 0.21 : isWarmStyle ? 0.50 : isPaperStyle ? 0.65 : 0.72) * sstep(18, 48, el), 0, nk), fillAz: az + 110,
    win: isWarmStyle ? (0.24 + nk * 0.76) : nk * 0.95,
    winFrac: isWarmStyle ? 0.34 : WINDOW.frac,
    floorK: lerpN(d.floorK ?? 1, n.floorK ?? 0.24, nk),
    shadowK: lerpN(0.4 + 0.6 * sstep(6, 30, el), 0.45, nk),
  };
}

let tTime = 0.4, tTimeTarget = 0.4;
let shellK = 1, shellTarget = 1;
let floatOn = false;
let lastShadowBakeMs = 0, settleShadowTimer = null;

const SHADE_COOL = new THREE.Color('#c9dcff'), BOUNCE_WARM = new THREE.Color('#d9b98c');
const SKY_TOP = Object.fromEntries(Object.entries({ day: '#a9bfd2', gold: '#a3a0b4', blue: '#22346c', night: '#060b1c', sun: '#ffb469', after: '#ff8a5c' }).map(([k, v]) => [k, new THREE.Color(v)]));
const luma = (c) => { const k = new THREE.Color(c); return 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b; };
const snowDark = Math.min(1, Math.max(0, 1 - blds.length / (4 * half * half / 1e6) / 2200));   // 房子越稀，夜裡越暗
let lanesReady = false;
function applyLook(fastDrag = false, weatherOnly = false) {
  if (LAB.snow && snowState.k > 0 && !lanesReady) { lanesReady = true; laneTex.value.dispose(); laneTex.value = laneMap(roads, half, lowPower ? 768 : 1024); }
  syncReplay();
  const st = current;
  const p = timeLook(st, tTime);
  if (LAB.light) {
    const k = lightBalance(st.id, sunAt(tTime).el, nightAmount(tTime), LAB.light);
    const before = roofLight({ ...p, skyL: luma(p.sky) });
    // 深色水面要留住天光才有光澤；淺色水面本來就亮，補太多會像結冰。
    waterSky.value = Math.pow(1 / k.env, lerpN(0.75, -0.35, Math.min(1, Math.max(0, (luma(st.water.color) - 0.25) / 0.35))) * LAB.ripple);
    p.hemiI *= k.hemi; p.env *= k.env; p.fillI *= k.fill; p.sunI *= k.sun;
    p.exposure *= lerpN(1, keepRoof(before, roofLight({ ...p, skyL: luma(p.sky) })), LAB.expo);
    p.sky.lerp(SHADE_COOL, k.cool * (st.id === 'city' && filmReady ? 0.5 : 1)); p.gnd.lerp(BOUNCE_WARM, k.cool);
  }
  // 底片感只用在微縮街景：低角度的陽光變暖，遠處有空氣。
  const film = filmReady && st.id === 'city' && !worldLook ? LAB.film : 0;
  filmOn.value = film ? 1 : 0; renderer.toneMapping = film ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
  if (film) { const [r, g, b] = sunTint(sunAt(tTime).el), day = film * (1 - nightAmount(tTime)); p.sun.multiply(new THREE.Color(lerpN(1, r, day), lerpN(1, g, day), lerpN(1, b, day)));
    // 天空的補光再收一點，亮面不洗白，影子才有層次。
    const high = day * sstep(6, 30, sunAt(tTime).el);
    p.env *= lerpN(1, 0.76, high); p.hemiI *= lerpN(1, 0.90, high); p.exposure *= lerpN(1, 0.95, high) * lerpN(1, 1.24, nightAmount(tTime)); }
  // 環境光換成當下的天空，並由它接手大半的補光：朝上的面總亮度不變，牆面才分得出向陽與背陽。
  const skyChoice=$('townSky').value;
  const skyOn = (film || (skyChoice!=='auto' && skyChoice!=='off' && !worldLook)) && LAB.sky && !(frameType !== 'off' && lightMode !== 'sun') && !moonMix;
  outdoor.value = skyOn ? LAB.glass : 0;
  hazeAmount = film * (1 - 0.55 * nightAmount(tTime));
  canyonAmount.value = LAB.canyon; nightRig.value = LAB.night; duskRig.value = LAB.dusk; bevelAmount.value = LAB.bevel;
  // 棚燈只調整既有光源，不增加投影燈或改動城市的時間與窗燈。
  const mounted = frameType !== 'off';
  if (LAB.sunset && !(mounted && lightMode !== 'sun')) applyTwilight(p, { style: st.id, ...sunAt(tTime), solar: solarDial.active, night: nightAmount(tTime), moon: { az: st.night.sunAz, el: st.night.sunEl }, amount: LAB.sunset });
  if (solarDial.active) {
    // Fade direct light near the horizon. At night the original blue key
    // represents moonlight. Exchange directions only while the key is off.
    const {az,el} = solarDial.at(tTime);
    const lunar = el < -3;
    p.sunEl = lunar ? st.night.sunEl : Math.max(.1,el);
    p.sunAz = lunar ? st.night.sunAz : az;
    p.sunI *= lunar ? sstep(-3,-9,el) : sstep(0,4,el);
    p.shadowK *= lunar ? sstep(-3,-9,el) : sstep(0,5,el);
    p.rimI *= lunar ? sstep(-3,-9,el) : sstep(0,5,el);
    if (lunar) p.sun.set(st.night.sun);
    // Leave blue-hour façades legible before window and street lights take over.
    const twilight = sstep(-11,-5,el)*(1-sstep(-4,.8,el));
    p.win *= 1-.36*twilight;
    p.hemiI += .20*twilight;
    p.env += .065*twilight;
    p.bg.lerp(new THREE.Color('#6984a9'), .32*twilight);
    p.fog.copy(p.bg);
  }
  if (mounted && lightMode !== 'sun') {
    const soft = lightMode === 'soft';
    Object.assign(p, {
      sunAz: soft ? 218 : 54, sunEl: soft ? 52 : 24, sun: soft ? '#fff3df' : '#ffe0b9',
      sunI: soft ? 2.24 : 3.24, sky: '#e8f1fc', gnd: '#b2a493', hemiI: soft ? 0.61 : 0.45,
      fillAz: 132, fillI: soft ? 0.31 : 0.22, rim: '#e1edff', rimI: soft ? 0.46 : 0.36,
      env: soft ? 0.27 : 0.16, exposure: 0.92, floorK: 1, bg: '#bcb5ab', fogD: 0,
    });
  }
  if (moonMix) {
    const dim=moonMix;
    p.shadowK*=key.shadow.intensity;
    const moon={sunAz:moonAz,sunEl:32,sunI:.32+moonLevel*1.12,hemiI:.16+moonLevel*.24,
      rimI:.14+moonLevel*.27,fillI:0,env:.055,exposure:.88, floorK:.15};
    for (const [k,v] of Object.entries(moon)) p[k]=lerpN(p[k] ?? 0,v,dim);
    for (const [k,v] of Object.entries({sun:'#92bbff',sky:'#7795cb',gnd:'#293754',rim:'#96caff',bg:'#071429'})) {
      p[k]=lerpC(p[k],v,dim);
    }
  }
  const nightK = nightAmount(tTime);
  localTime.value=localHour(tTime);
  const streets = windowUniforms.uStreetLife.value;
  if (st.id === 'city' && LAB.life) {
    streetRhythm(localHour(tTime), streets);
    const glow = glowDensity * nightK * streets.z * cityPower.value;
    if (glow > 0 && skyOn && !worldLook && exprMode === 'style') {
      p.bg.lerp(new THREE.Color('#675682'), .33*glow);
      p.sky.lerp(new THREE.Color('#c5b7e2'), .32*glow);
      p.hemiI += .085*glow;
      p.env += .021*glow;
    }
  } else streets.setScalar(-1);
  const cloudK = weather.uniforms.uCloud.value;
  const rainK = weather.uniforms.uRain.value, snowK = snowState.k, fallK = snowState.falling;

  // Wet surfaces are independent of airborne drops and water ripples.
  surfaceRain.value = weather.mode()==='afterrain' ? .57 : rainK;
  airLook = film && skyOn && LAB.air && !snowK ?
    airState(region,weather.mode(),sunAt(tTime).el,nightK,rainK,cloudK) : null;
  if (airLook) {
    p.sun.lerp(new THREE.Color('#ffe2bf'),airLook.warmth);
    p.sky.lerp(SHADE_COOL,.15*(1-nightK));
    // Move part of the uniform haze behind the focal plane.
    hazeAmount *= lowPower ? 1+airLook.haze : .75;
    if (weather.mode()==='afterrain') { p.sunI*=.91; p.hemiI*=1.12; }
  }

  // 天氣氛圍微調（多雲柔化直射光、下雨加冷灰霧氣與陰雨氛圍）
  const bgCol = new THREE.Color(p.bg);
  bgCol.lerp(lerpC('#cfd5dc', '#0c1320', nightK), cloudK * 0.28);
  bgCol.lerp(lerpC('#9aa6b5', '#080e19', nightK), rainK * 0.52);
  bgCol.lerp(lerpC('#c3ccd8', '#12161f', nightK), fallK * 0.62);
  if (snowK > fallK) bgCol.lerp(lerpC('#c6d8ec', '#0c1018', nightK), (snowK - fallK) * 0.85 * (1 - 0.6 * goldAmount(sunAt(tTime).el, nightK)));
  scene.background.copy(bgCol);

  const fogCol = new THREE.Color(p.fogD > 0 ? p.fog : bgCol);
  fogCol.lerp(bgCol, Math.max(rainK * 0.65, fallK * 0.8));
  scene.fog.color.copy(fogCol);
  scene.fog.density = fogBase = p.fogD + rainK * lerpN(0.046, 0.036, nightK) + cloudK * 0.008 + fallK * 0.075;

  const dir = new THREE.Vector3(...solarDirection({azimuth:p.sunAz,altitude:p.sunEl}));
  exprUniforms.uSunDir.value.copy(dir);
  key.position.copy(dir.clone().multiplyScalar(8));
  key.target.position.set(0, 0, 0);
  key.shadow.radius = mounted && lightMode === 'soft' ? 4.5 : (st.shadowRadius ?? 1.5);
  shadowRig?.aim(dir, shadowExtent(), LAB.soft || (mounted && lightMode === 'soft' ? 3.2 : 0.7 + 0.35 * (st.shadowRadius ?? 1.5)));
  if (film) fogFar.copy(untone(fogCol, p.exposure, true));
  key.color.copy(new THREE.Color(p.sun));
  if (st.id === 'city') key.color.lerp(new THREE.Color('#96c6ff'), nightK);
  // 雲層會擋掉大部分直射光，改由整片天空照亮；戶外光影下影子要跟著變淡，牆面不留金色日照。
  const veil = skyOn ? (1 - nightK) * Math.min(1, Math.max(cloudK * 0.75, rainK, fallK * 0.88)) : 0;
  if (veil) key.color.lerp(new THREE.Color(1, 1, 1).multiplyScalar(luma(key.color)), 0.8 * veil);
  // 雪後的太陽白而淡，暖意留給傍晚；米色牆面才不會整片發黃，影子由天空補成冷藍。
  const winter = snowK * (1 - nightK) * (1 - 0.65 * goldAmount(sunAt(tTime).el, nightK));
  if (winter) key.color.lerp(new THREE.Color('#fbf6f4').multiplyScalar(luma(key.color) / luma(new THREE.Color('#fbf6f4'))), 0.88 * winter);
  key.intensity = p.sunI * (1 - 0.24 * cloudK - 0.34 * rainK) * (1 - 0.72 * veil);
  rim.position.set(-dir.x * 5, 2.5, -dir.z * 5);
  rim.color.copy(new THREE.Color(p.rim));
  // 輪廓補光打在太陽的反方向，戶外沒有這盞燈：它會在水面上映出一片方向錯誤的白色波光。
  rim.intensity = skyOn ? 0 : p.rimI * (1 - 0.25 * rainK);
  if (p.fillI) {
    const fa = THREE.MathUtils.degToRad(p.fillAz), fe = THREE.MathUtils.degToRad(p.fillEl ?? 32);
    fill.position.set(Math.cos(fe) * Math.sin(fa) * 6, Math.sin(fe) * 6, -Math.cos(fe) * Math.cos(fa) * 6);
    fill.color.set(st.id === 'warm' ? '#fff0d8' : '#eef2fa');
    if (p.fillC) fill.color.lerp(p.fillC, p.fillK ?? 1);
  }
  fill.intensity = (p.fillI || 0) * (1 - 0.3 * rainK);
  hemi.color.copy(new THREE.Color(p.sky));
  if (skyOn) updateTownSky({preset:skyChoice,night:nightK,el:sunAt(tTime).el,cloud:cloudK,rain:rainK});
  if(skyOn && skyChoice!=='auto' && skyChoice!=='off'){
    const tint=townUniforms.uTownHorizon.value;
    key.color.lerp(tint.clone().multiplyScalar(luma(key.color)/Math.max(.035,luma(tint))),.33*(1-veil));
    hemi.color.lerp(townUniforms.uTownCloudShadow.value,.22);
  }
  hemi.groundColor.copy(new THREE.Color(p.gnd));
  hemi.intensity = p.hemiI * (1 + 0.14 * cloudK - 0.12 * rainK) * (1 + 0.55 * veil) + (skyOn ? 0.35 * p.rimI * (1 - 0.25 * rainK) : 0);
  scene.environmentIntensity = p.env * (1 - 0.2 * rainK);
  if (skyOn) {
    const moved = 0.62 * hemi.intensity, el0 = sunAt(tTime).el;
    scene.environment = skyLight.texture(el0, nightK, Math.min(1, Math.max(cloudK * 0.6, rainK)));
    scene.environmentRotation.y = -THREE.MathUtils.degToRad(sunAt(tTime).az);
    hemi.color.lerp(new THREE.Color(1, 1, 1).multiplyScalar(luma(hemi.color)), 0.5);
    hemi.intensity -= moved; scene.environmentIntensity += moved * luma(hemi.color) / (Math.PI * ROOM_UP);
  } else { scene.environment = studioLight; scene.environmentRotation.y = 0; }
  // 滿地白雪會把畫面推到過曝，曝光收一點，雪面才留得住明暗。
  p.exposure *= 1 - 0.05 * snowK * (1 - nightK);
  if (winter) { const cool = new THREE.Color('#b9d0f2'); hemi.color.lerp(cool.multiplyScalar(luma(hemi.color) / luma(cool)), 0.55 * winter); }
  // 雪地會把月光反射回來。房子少、沒什麼路燈的地方補得多，市區只補一點，燈光才突出。
  const moonSnow = LAB.snow ? snowK * nightK * (0.08 + 1.35 * snowDark) : 0;
  if (moonSnow) { key.intensity *= 1 + 1.5 * moonSnow; hemi.intensity *= 1 + 0.8 * moonSnow; scene.environmentIntensity *= 1 + 0.8 * moonSnow; }
  if (snowK) hemi.groundColor.lerp(new THREE.Color('#c8d6ea').multiplyScalar(1 - 0.8 * nightK), 0.6 * snowK);
  renderer.toneMappingExposure = p.exposure;
  { const up = Math.max(0, dir.y); setCarSun(dir, key.intensity * luma(key.color) * up * key.shadow.intensity, hemi.intensity * luma(hemi.color) + Math.PI * 1.58 * scene.environmentIntensity, hemi.color); }
  slabBounce.value = LAB.light && LAB.bounce ? LAB.bounce * tableBounce({ sunI: key.intensity, sunEl: p.sunEl, floorL: luma(bgCol) }) * (1 - nightK) : 0;
  windowUniforms.uNight.value = p.win;
  if(signClock){
    signClock.uShopDark.value=p.win;
    signClock.uUseShops.value=studyOn.value && st.id==='city' && exprMode==='style';
  }
  if (st.id === 'city') {
    if (LAB.life) windowRhythm(localHour(tTime), windowUniforms.uAwake.value);
    else windowUniforms.uAwake.value.setScalar(-1);
  }
  litNight.value=p.win*cityPower.value;
  shopNight.value=litNight.value*(streets.x < 0 ? 1 : .08+.92*streets.x);
  lightPlaque();
  // 日落後天色先暗，水面要跟著天色走，不等路燈全亮。
  waterDark.value = !solarDial.active && LAB.mirror && !(frameType !== 'off' && lightMode !== 'sun') ? Math.max(litNight.value, 0.92 * Math.min(1, Math.max(0, (tTime - 0.785) / 0.055))) : litNight.value;
  windowUniforms.uFrac.value = p.winFrac;

  // 樹冠隨夜色沉靜壓暗，保留月光下可辨識的山形層次
  const M = materialsFor(st);
  barkMat.color.set(0x76553a).lerp(M.tree, st.id === 'paper' || st.id === 'white' ? 0.74 : 0.12).multiplyScalar(1 - 0.6*nightK);
  treeMat.color.copy(M.tree).multiplyScalar(1 - 0.64 * nightK - 0.10 * rainK);

  // 夜景、夕陽暖光與紙質透光自動開啟四分之一解析度柔光 Bloom（白天純白晴朗為 0＝零成本）
  const styleBloom = st.id === 'paper' ? 0.22 : (st.id === 'warm' ? 0.18 : 0);
  bloomExtractMat.uniforms.uThresh.value = lerpN(0.78, 0.24, nightK);
  bloomStrength = Math.max(styleBloom, nightK * (0.63 + 0.16 * rainK));
  duskGlow = false;
  // 天空底：白天只是上緣稍涼，日落時地平線透出光，入夜後收成深藍。
  {
    const at = sunAt(tTime), gold = goldAmount(at.el, nightK), blue = blueAmount(nightK), wet = 1 - Math.min(1, Math.max(cloudK * 0.7, rainK));
    backdrop.uTopK.value = skyOn ? 1 : 0;
    backdrop.uSkyStrength.value = skyOn && skyChoice!=='off' ? (skyChoice==='auto' ? .62 : .92) : 0;
    tableFade.value.set(...(skyOn ? [2.4 * KS, 7 * KS] : [6, 24]));
    if (skyOn) {
      const top = backdrop.uTop.value.copy(bgCol).lerp(SKY_TOP.day, 0.42 * wet * (1 - nightK));
      top.lerp(SKY_TOP.gold, 0.6 * gold * wet).lerp(SKY_TOP.blue, 0.85 * blue * wet).lerp(SKY_TOP.night, 0.6 * sstep(0.7, 1, nightK));
      backGlow.copy(SKY_TOP.sun).multiplyScalar((0.05 * (1 - nightK) + 0.62 * gold) * wet).add(SKY_TOP.after.clone().multiplyScalar(0.15 * blue * wet));
      sunRad = [THREE.MathUtils.degToRad(at.az), THREE.MathUtils.degToRad(blue > 0 ? at.el * (1 - blue) : at.el)];
      // 斜陽打在玻璃上的反光要有一點暈開。只取遠比牆面亮的部分。
      if (!lowPower && gold > 0.05 && nightK < 0.2) { duskGlow = true; bloomStrength = Math.max(bloomStrength, 0.34 * gold * wet * LAB.glass); bloomExtractMat.uniforms.uThresh.value = lerpN(1.7, bloomExtractMat.uniforms.uThresh.value, sstep(0.02, 0.2, nightK)); }
    }
  }

  if (mounted) {
    floor.material.color.set(frameType === 'black' ? '#b1a89c' : '#d5cec1').multiplyScalar(p.floorK);
  } else if (!st.floor.shadowOnly) {
    floor.material.color.set(st.floor.color).multiplyScalar(p.floorK * (1 - 0.12 * rainK));
    if (st.id === 'city') floor.material.color.lerp(new THREE.Color('#55769b'), nightK);
  }
  const shWeather = (1 - 0.30 * cloudK - 0.25 * rainK) * (1 - 0.5 * veil);
  shadowFloor.material.opacity = (st.floor.shadow || 0.2) * p.shadowK * shWeather;
  bakedShadow.material.color.copy(lerpC('#7d776d', '#03060c', nightK));
  bakedShadow.material.opacity = (st.floor.shadow || 0.2) * p.shadowK * shWeather;
  contact.material.opacity = mounted ? 0.48 : st.base ? 0.23 : (st.floor.contact || 0) * p.shadowK;
  const L = scene.background.r * 0.3 + scene.background.g * 0.59 + scene.background.b * 0.11;
  document.body.classList.toggle('light', L > 0.45);

  const now = performance.now();
  if (weatherOnly) { dirty = true; return; }
  if (!fastDrag || now - lastShadowBakeMs >= (lowPower ? 100 : 65)) {
    lastShadowBakeMs = now;
    bakeFloorShadow(fastDrag);
    renderer.shadowMap.needsUpdate = true;
  }
  clearTimeout(settleShadowTimer);
  if (fastDrag) {
    settleShadowTimer = setTimeout(() => { bakeFloorShadow(false); renderer.shadowMap.needsUpdate = true; dirty = true; }, 110);
  }
  dirty = true;
}

function setWeather(mode, instant = false) {
  weather.setMode(mode, instant);
  document.querySelectorAll('#weatherPicker button').forEach(b => markSelected(b, b.dataset.w === weather.mode()));
  updateDockSummary();
  applyLook(false);
}

function applyShell() {
  const st = current, M = materialsFor(st);
  const k = shellK;
  const on = frameType === 'off' && !!st.shell && k > 0.004;
  shell.visible = shellEdges.visible = on;
  if (!st.shell) return;
  shell.material = M.shell;
  if (st.shell.kind === 'clear') {
    M.shell.opacity = st.shell.opacity * k;
  } else if (st.shell.kind === 'transmission') {
    M.shell.transmission = k;
    M.shell.opacity = Math.min(1, k * 1.15);
    M.shell.transparent = k < 0.99;
  }
  shellEdges.material.color.set(st.shell.edge);
  shellEdges.material.opacity = st.shell.edgeOp * k;
  dirty = true;
}

function standView() {
  const w = meta.size_m*S;
  VIEWS.stand = { az: 142, el: 37, dist: w*2.34 + Math.max(0,maxTopM*S*exag-w*0.22),
    target: [0,-0.023*w,0] };
  setView('stand');
}

function setLens(mm) {
  if (![0,35,50,85].includes(mm) || focal === mm) return;
  focal = mm;
  const old = lensScale();
  camera.fov = mm ? THREE.MathUtils.radToDeg(2*Math.atan(12/mm)) : 32;
  camera.updateProjectionMatrix();
  // 移動相機補償視角，讓焦段改變透視，同時維持焦平面的構圖。
  camera.position.sub(controls.target).multiplyScalar(lensScale()/old).add(controls.target);
  controls.maxDistance = 12*Math.max(1,0.85/camera.aspect)*lensScale();
  controls.update();
  for (const button of $('lensPicker').children) {
    const on = Number(button.dataset.val) === mm;
    button.classList.toggle('on',on);
    button.setAttribute('aria-pressed',on);
  }
  dirty = true;
}
for (const button of $('lensPicker').children) button.onclick = () => setLens(Number(button.dataset.val));

function configureStudio(frame, light, mm = focal) {
  const opening = frameType === 'off' && frame !== 'off';
  if (frame !== 'off' && !Object.hasOwn(frameColors,frame)) return;
  if (!['sun','soft','side'].includes(light)) return;
  const changedFrame = frameType !== frame;
  frameType = frame;
  lightMode = light;
  setLens(mm);
  const mounted = frame !== 'off';
  $('studioTools').hidden = !mounted;
  $('glass').disabled = $('floatChk').disabled = mounted;
  $('glass').checked = !mounted && shellTarget > 0;
  $('floatChk').checked = !mounted && floatOn;
  for (const [id,val] of [['framePicker',frame],['lightPicker',light]]) {
    for (const button of $(id).children) {
      const on = button.dataset.val === val;
      button.classList.toggle('on',on);
      button.setAttribute('aria-pressed',on);
    }
  }
  if (mounted) model.position.y = solid.position.y = ground.position.y = 0;
  if (opening) standView();
  if (changedFrame) {
    layout();
    applyShell();
  }
  applyLook(false);
}
for (const id of ['framePicker','lightPicker']) {
  for (const button of $(id).children) button.onclick = () => {
    const val = button.dataset.val;
    configureStudio(id==='framePicker' ? val : frameType, id==='lightPicker' ? val : lightMode);
  };
}
$('standView').onclick = standView;

// 舊連結仍可開啟。只有網址初始化解讀舊的天氣與攝影組合。
const themeId = id => id === 'atelier' ? 'ink' : id === 'rainy' ? 'slate' : id;
function setFocus(mode) {
  focusMode = ['lens','tilt'].includes(mode) ? mode : 'off';
  for (const b of $('focusPicker').children) markSelected(b, b.dataset.focus === focusMode);
  $('focusHint').hidden = focusMode === 'off';
  $('focusHint').textContent = focusMode === 'lens' ? '對焦旋轉中心，近處與遠處柔化' : '保留畫面中段，上下柔化';
  dirty = true;
}

function setStyle(id) {
  finishGrowth(false);
  const next = STYLES.find(s => s.id === themeId(id)) || STYLES[0];
  if (next !== current) setGlass(next.id === 'fog', true);
  current = next;
  transitLayer?.style(current);
  streetParts?.restyle(current); townLayer?.restyle(current);
  $('streetNote').hidden = current.id !== 'city';
  syncLandmarkColor();
  const M = materialsFor(current);
  terrain.material = M.terrain;
  walls.material = M.wall;
  buildings.material = M.building;
  if (facades) facades.material = M.building;
  if (tower101 && ['shop','block','roof'].includes(qParams.get('view'))) prepareShops();
  waterMesh.material = M.water;
  waterWall.material = M.waterWall;
  treeMat.color.copy(M.tree); if (LAB.leaf && (current.id === 'white' || current.id === 'paper')) treeMat.color.multiplyScalar(0.92);   // 樹比屋頂暗一階，才不會像撒了一層白珠
  treeLeaf.value = lowPower ? 0 : LAB.leaf * (current.id === 'city' ? 1 : 0.55);
  if (!treeInst) refreshTrees();
  if (M.base) base.material = M.base;
  floor.material = M.floor;

  shadowFloor.receiveShadow = !current.floor.baked;
  if (!floatOn) { model.position.y = solid.position.y = ground.position.y = 0; }
  $('themeName').textContent = current.name;
  showThemeGroup(Object.keys(THEME_GROUPS).find(group => THEME_GROUPS[group].includes(current.id)));
  for (const b of picker.children) markSelected(b, b.dataset.id === current.id);
  layout(false); // applyLook 會依本次光源烘焙一次。
  applyShell();
  applyLook(false);
  updateDockSummary();
}

function setNight(on, instant = false) {
  setTime(on ? 0.96 : 0.40, instant);
}
function clockLabel(T) {
  if (solarDial.active) return new Date(Math.min(1439,Math.round(T*1440))*60000).toISOString().slice(11,16);
  const h = T <= 0.8 ? 6 + (T / 0.8) * 12 : 18 + ((T - 0.8) / 0.2) * 6;
  const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
function syncTimeQuick(T) {
  const k = T >= 0.85 ? '0.96' : T >= 0.65 ? '0.74' : '0.40';
  document.querySelectorAll('#timeQuick button').forEach(b => markSelected(b, b.dataset.t === k));
}
function setTime(T, instant = false) {
  solarDial.stop();
  $('dayFilm').checked=false;
  tTimeTarget = T;
  syncTraffic();
  solarDial.show(T);
  if (!replay.active && !solarDial.active) $('timeLabel').textContent = clockLabel(T);
  syncTimeQuick(T);
  updateDockSummary();
  if (instant) { tTime = T; applyLook(false); }
}
function setGlass(on, instant = false) {
  shellTarget = on ? 1 : 0;
  $('glass').checked = frameType === 'off' && on;
  if (instant) { shellK = shellTarget; applyShell(); }
}

function updateCredits() {
  const src = meta.sources || {};
  const date = meta.osm?.pbf_date ? '，' + meta.osm.pbf_date.slice(0, 10) : '';
  const est = (meta.estimates || []).map((e) => e.replace(/，見 water\.json 各塊 est/, '')).concat(meta.estimates ? [] : ['主幹道路幅、高架高度、地標比例、水塔與加蓋（示意）']);
  $('credits').innerHTML = [
    meta.generator !== 'browser' ? `地形：內政部 20 m 數值地形模型（${src.dem?.label.match(/\d{4}/)?.[0] || ''}）`
      : meta.height.source?.startsWith('Skadi') ? '地形：Mapzen Skadi（USGS、NOAA）約 30 m、© OpenStreetMap contributors 島界（ODbL）、GEBCO 2025 海床，近岸推估'
      : meta.height.source?.startsWith('龜山島') ? '地形：龜山島 SRTM 30 m、© OpenStreetMap contributors 島界（ODbL）、GEBCO 2025 海床（約 450 m 一格，近岸推估）'
      : /只有 GEBCO/.test(meta.height?.source || '') ? '地形：GEBCO 2025 全球海底地形（此處沒有 20 m 數值地形）'
      : '地形：內政部 20 m 數值地形模型（2024）＋GEBCO 2025 海底地形',
    ...Object.keys(src).filter((k) => k.startsWith('buildings_') && src[k]).map((k) => `建物：${src[k].label}，${src[k].license}`),
    src.buildings ? `建物${Object.keys(src).some((k) => k.startsWith('buildings_') && src[k]) ? '（高度／補底）' : ''}：${src.buildings.label}，${src.buildings.license}` : null,
    meta.trees?.estimated ? '林地：ESA WorldCover 2021（CC BY 4.0）推估樹群，無實測樹高。' : '樹冠高：Meta × WRI Global Canopy Height v2（CC BY 4.0）',
    `道路、高架、綠地、水面、廟宇、建物分段：© OpenStreetMap contributors（ODbL${date}）`,
    '步道：Mini Taiwan Pulse 全台步道（2026-06-08）｜林業保育署、雪霸及金門國家公園、臺北市與新北市政府（政府資料開放授權條款第 1 版）、© OpenStreetMap contributors（ODbL）',
    src.streetlights ? `${src.streetlights.label}（${src.streetlights.license}）。未涵蓋處按道路推估，亮度與商圈補光為示意。` : null,
    src.poi ? `POI 分色：${src.poi.label}（${src.poi.license}）` : null,
    towns.length ? `山城：${towns.some((t) => t.doc.houses.length) ? '房屋位置與' : ''}屋頂色系判讀自內政部國土測繪中心正射影像（2024／2025 年）。樓層與屋頂形式為推估，石階、燈籠與墓座造型為示意。` : null,
    campuses.length ? `${campuses.map((c) => c.short).join('、')}周邊：屋頂顏色、樹冠與鋪面判讀自內政部國土測繪中心正射影像。${campuses.some((c) => c.doc.houses.length) ? '街屋依縣市門牌坐標（政府資料開放授權條款第 1 版）切分，進深與多數樓層為推估。' : ''}${campuses.some((c) => c.doc.note.mapped.includes('校區範圍')) ? '校區範圍為國土測繪中心各級學校範圍圖。' : ''}有公開資料可查的校舍與站體已核對樓層，其餘沿用圖資。` : null,
    placePlan?.has('smelter') ? '水湳洞選煉廠遺址：平面量自內政部國土測繪中心正射影像，高度由維基共享資源照片（CC BY-SA 4.0）反算，西北側廠房高度為推估。' : null,
    tint ? '城市風格的自然地景採用 ESA WorldCover 2021 S2 RGBNIR 區域均色（約 5 公里，CC BY 4.0），僅示意地表與水色。Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.' : null,
    src.optical ? src.optical.label+' · '+src.optical.license : null,
    src.worldcover ? '衛星輔助 · ESA WorldCover 2021 v200（CC BY 4.0），分類約 23 公尺，水岸輔助約 10 公尺。海岸、田區與樹冠為推估。Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.' : null,
    meta.sea?.satellite_shore_cells ? `衛星與海岸線共同補足 ${meta.sea.satellite_shore_cells} 格淺灘，水深為示意。` : null,
    src.sea ? `海底：${src.sea.label}` : null,
    '海岸景物：交通部航港局燈塔、農業部漁業署海上箱網範圍（政府資料開放授權條款第 1 版）、© OpenStreetMap contributors 風機（ODbL）。造型、燈光、轉速與浮環排列為示意。',
    finishes?.some(t=>t<0) ? '農漁村低樓的屋頂配色與板紋為示意，未推定建築用途。' : null,
    '田園圖層：Mini Taiwan Pulse／Fields of The World 2025（CC BY 4.0）、© OpenStreetMap contributors（ODbL）、衛星養殖水體（contains modified Copernicus Sentinel data）、宜蘭農田水利管理處與農村水保署農路。田界依主軸整形，分塊、田色、水色及線寬為示意。',
    '樹形、立面、店面及車流為模擬效果。交通設施依 © OpenStreetMap contributors（ODbL，2026-06）圖資生成，橋高、車站、列車與停車數為示意。',
    `推估與示意：${est.join('、')}；路面下切 ${CURB_M} m；隧道不畫。`,
    `垂直比例 ${exag.toFixed(1)}×${SEA !== null ? `，海床另乘 ${$('seaScale').value}×` : ''}${BASE ? `；模型底部從海拔 ${BASE} m 起算` : ''}。`,
    reviewed.length ? `農田與魚塭周邊 ${reviewed.length} 棟推估值可切換。下載模型採用目前顯示的樓高。` : null,
    ...(meta.missing || []).map((m) => `未涵蓋：${m}。`),
    meta.generator === 'browser' ? `在這台瀏覽器生成（${meta.built}，${meta.build_seconds} 秒）`
      : meta.build_seconds ? `資料包 ${meta.built}，建包 ${meta.build_seconds} 秒` : null,
  ].filter(Boolean).join('<br>');
}

// ---------- UI 綁定 ----------
const SHAPE_LABEL = { circle: '圓形切塊', polygon: '多邊形切塊', freehand: '曲線切塊' };
const shapeBadge = SHAPE_LABEL[clipKind] ? ` · ${SHAPE_LABEL[clipKind]}` : '';
$('subText').innerHTML = `${meta.center.lat.toFixed(4)}°N ${meta.center.lon.toFixed(4)}°E<br>${(meta.size_m / 1000).toFixed(1)} km${shapeBadge} · 海拔 ${Math.max(0, meta.height.min_m).toFixed(0)}–${meta.height.max_m.toFixed(0)} m${meta.sea ? ' · 含海域' : ''} · <span id="camZoomText">縮放 100%</span>`;
$('titleText').textContent = meta.title;
document.title = `${meta.title} · 某處 SOMEWHERE`;

const picker = $('picker');
function markSelected(button, selected) {
  button.classList.toggle('on', selected);
  button.setAttribute('aria-pressed', selected);
}
function showThemeGroup(group) {
  for (const b of $('themeGroups').children) markSelected(b, b.textContent === group);
  for (const b of picker.children) b.hidden = b.dataset.group !== group;
}
for (const [group, ids] of Object.entries(THEME_GROUPS)) {
  const tab = document.createElement('button');
  tab.textContent = group;
  tab.onclick = () => showThemeGroup(group);
  $('themeGroups').appendChild(tab);
  for (const id of ids) {
    const st = STYLES.find(s => s.id === id);
    const b = document.createElement('button');
    b.dataset.id = id;
    b.dataset.group = group;
    const swatch = document.createElement('i');
    swatch.setAttribute('aria-hidden', 'true');
    swatch.style.cssText = `--b:${st.building.color};--land:${st.terrain.low};--trees:${st.tree.color};--water:${st.water.color}`;
    b.append(swatch, st.name);
    b.onclick = () => { setStyle(id); measure('change_theme', id); };
    picker.appendChild(b);
  }
}
for (const b of $('focusPicker').children) b.onclick = () => setFocus(b.dataset.focus);
$('hoverInfo').onchange = hideTooltip;
document.querySelectorAll('#modePicker button').forEach((b) => (b.onclick = () => { if (exprMode==='poi' || b.dataset.m==='poi') measure('toggle_poi',b.dataset.m==='poi'); setMode(b.dataset.m); }));
document.querySelectorAll('#timeQuick button').forEach((b) => (b.onclick = () => setTime(+b.dataset.t)));
// 勾選時只取一次觀測。手動切換立即取消，以免慢回應蓋掉新的天氣。
// ---------- 資料回放 ----------
function syncReplay() {
  const state = replay.at(tTime);
  worldLook = state?.look ?? null;
  const known = worldLook?.windDir && worldLook.windAmp !== null;
  windDir.value.set(...(known ? worldLook.windDir : ART_WIND));
  windAmp.value = known ? worldLook.windAmp : worldLook?.windAmp === 0 ? 0 : 1;
  seaWind.value.set(...(known ? [...worldLook.windDir, Math.max(0.05, worldLook.windAmp)] : [0, 0, 0]));
  if (!state) return;
  weather.applyReplay(worldLook);
  const text = describe(replay.slice, state);
  $('replayText').textContent = text.lines.join('\n');
  $('replaySource').textContent = `${text.source}・${replay.slice.resolution}`;
  $('replayCredit').textContent = `${text.credit}。離線回放，不是即時天氣。`;
  $('timeLabel').textContent = stamp(state.ms);
}
function markReplay(on) {
  for (const b of $('worldMode').children) markSelected(b, (b.dataset.world === 'data') === on);
  $('replayPanel').hidden = !on;
  $('satelliteChk').disabled = on;
}
function closeReplay() {
  if (!replay.active && !replayId) return;
  replay.close(); replayId = null;
  weather.applyReplay(null);
  markReplay(false);
  setWeather(beforeReplay, true);
  $('timeLabel').textContent = clockLabel(tTimeTarget);
  applyLook(false);
}
async function openReplay(id = null, date = null) {
  if (solarDial.active) solarDial.switchMode(false);
  closeSatellite();
  if (!replay.active) beforeReplay = ['clear', 'cloudy', 'drizzle', 'rain', 'afterrain', 'mist', 'snow', 'snowsun'].includes(weather.mode()) ? weather.mode() : 'clear';
  markReplay(true);
  $('replayText').textContent = '讀取資料…';
  try {
    for (const name of SLICES.includes(id) ? [id] : SLICES) {
      replayId = name;
      const got = await replay.open(name, meta.center);
      if (got.stale) return;
      if (got.covered || SLICES.includes(id)) break;
      replay.close(); replayId = null;
    }
    if (!replay.active) throw new Error('outside');
  } catch (error) {
    closeReplay(); markReplay(false);
    $('replayPanel').hidden = false; $('replayDate').hidden = true;
    $('replayText').textContent = error.message === 'outside' ? '這個地點還沒有可回放的資料，維持自由創作。' : '資料讀取失敗，維持自由創作。';
    $('replaySource').textContent = $('replayCredit').textContent = '';
    return;
  }
  const dates = replay.dates();
  $('replayDate').hidden = false;
  $('replayDate').replaceChildren(...dates.map(d => new Option(d.replaceAll('-', '/'), d)));
  if (date) replay.pick(date);
  $('replayDate').value = replay.date;
  for (const b of $('weatherPicker').children) markSelected(b, false);
  applyLook(false); updateDockSummary(); wakeFrame();
}
$('worldMode').onclick = (e) => { const v = e.target.closest('button')?.dataset.world; if (v === 'data') openReplay(); else if (v) { closeReplay(); markReplay(false); } };
$('replayDate').onchange = () => { replay.pick($('replayDate').value); applyLook(false); wakeFrame(); };

const satCheck = $('satelliteChk'), satPreview = $('satellitePreview'), satStatus = $('satelliteStatus');
let satelliteRequest, manualWeather;
function closeSatellite() {
  satelliteRequest?.abort();
  satelliteRequest = null;
  satCheck.checked = false;
  satPreview.replaceChildren();
  satPreview.hidden = satStatus.hidden = true;
}
function syncCloudLight() {
  for (const button of $('weatherPicker').children) markSelected(button, false);
  updateDockSummary();
  applyLook(false);
}
satCheck.onchange = async () => {
  if (!satCheck.checked) {
    closeSatellite();
    setWeather(manualWeather);
    return;
  }
  if (weather.mode() !== 'satellite') manualWeather = weather.mode();
  const request = satelliteRequest = new AbortController();
  const timeout = setTimeout(() => request.abort(), 12000);
  satStatus.hidden = false;
  satStatus.textContent = '讀取日本氣象廳紅外線雲圖…';
  try {
    const { satelliteView } = await import('./satellite.js');
    const { canvas, observation, time } = await satelliteView({...meta.center,signal:request.signal});
    if (request !== satelliteRequest) return;
    request.signal.throwIfAborted();
    if (!weather.applySatelliteObservation(observation,true)) throw Error('Invalid cloud signal');
    satPreview.replaceChildren(canvas);
    satPreview.hidden = false;
    satStatus.textContent = `日本氣象廳 Himawari B13 · ${time}。紅點為選區中心。${observation.summary}，僅模擬雲影與光照，不判定降雨。`;
    syncCloudLight();
    wakeFrame();
  } catch (error) {
    if (request !== satelliteRequest) return;
    satCheck.checked = false;
    setWeather(manualWeather,true);
    satStatus.textContent = error.code === 'SATELLITE_STALE' ? '雲圖時間過舊，保留手動天氣。' : '雲圖暫時無法讀取，保留手動天氣。';
  } finally {
    clearTimeout(timeout);
    if (request === satelliteRequest) satelliteRequest = null;
  }
};
$('townSky').onchange=()=>{applyLook(false);dirty=true;wakeFrame();};
document.querySelectorAll('#weatherPicker button').forEach(b => b.onclick = () => {
  closeSatellite(); closeReplay();
  setWeather(b.dataset.w);
  measure('change_weather', b.dataset.w);
});
$('autoRot').onchange = (e) => { controls.autoRotate = e.target.checked; dirty = true; };
$('exag').value = exag;
if (reviewed.length) {
  $('reviewRow').hidden = false;
  $('reviewCount').textContent = reviewed.length + ' 棟推估樓高';
  $('heightSource').onchange = () => {
    for (const b of reviewed) b.h = $('heightSource').value === 'raw' ? b.rawH : b.review.height;
    streetPlan = surveyStreets(); lowRoofs = surveyRoofs();
    streetParts?.dispose(); streetParts = null;
    const next = buildingGeometry(blds, surf, feats);
    markFrontages(next, pois, picker2D, blds, finishes);
    wallFrames(next, blds, picker2D);
    if (study) {
      arcadeFrames(next,streetPlan,P_PROJ,blds);
      refreshShopMap();
    }
    paintDistrict(next, blds, districtPaint);
    bldGeo.dispose();
    buildings.geometry = bldGeo = next;
    contacts = null;
    alive?.dispose(); alive = undefined;
    tops.set(next.userData.tops); roofZ.set(next.userData.roofZ);
    maxTopM = Math.max(...tops, meta.height.max_m - BASE);
    maxBldHAll = tallestBuilding();
    if (facades && !tower101) {
      model.remove(facades);
      facades.geometry.dispose();
      facades = null;
    }
    if (exprMode === 'height') {
      heightMinM = 0;
      setMode('height');
    }
    showInspect(-1);
    aoWorker?.terminate();
    aoReady = false;
    initAOWorker();
    layout();
  };
}
$('exag').oninput = (e) => { exag = +e.target.value; layout(); rebakeAO(); };
let coastal, coastTime = 0;
const coastChk = $('coastChk'), coastStatus = $('coastStatus');
coastChk.onchange = async () => {
  coastStatus.hidden = !coastChk.checked;
  if (coastChk.checked && !coastal) {
    coastChk.disabled = true;
    coastStatus.textContent = '讀取海岸景物…';
    try {
      const { createCoastal } = await import('./coastal.js');
      coastal = createCoastal({ half, P: P_PROJ, clipRing, surf, beacons: placePlan?.beacons });
      model.add(coastal.group);
      const { towers, turbines, cages } = coastal.counts;
      coastStatus.textContent = towers + turbines + cages ?
        `燈塔 ${towers} · 風機 ${turbines} · 箱網區 ${cages}（造型及浮環位置示意）` :
        '選區內沒有可顯示的海岸景物。';
    } catch {
      coastStatus.textContent = '海岸資料未載入，可重新勾選。';
      coastChk.checked = false;
    } finally { coastChk.disabled = false; }
  }
  if (coastal) {
    coastal.group.visible = coastChk.checked;
    $('coastMotionLabel').hidden = !coastChk.checked || !(coastal.counts.towers || coastal.counts.turbines || coastal.counts.cages);
    dirty = true;
    wakeFrame();
  }
};
// 選用圖資延遲讀取，關閉再開時使用這座模型的分類結果。
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mistClock = {value:0};
let mist;
$('mistChk').onchange = () => {
  const on = $('mistChk').checked;
  if (on && !mist) {
    mist = ridgeMist(surf,clipRing,windowUniforms.uNight,mistClock);
    if (mist) model.add(mist);
  }
  if (mist) mist.visible = on;
  $('mistStatus').hidden = !on || !!mist;
  $('mistStatus').textContent = '此選區沒有明顯山稜。';
  dirty = true;
  wakeFrame();
};
function forestControl(id,load) {
  const check = $(id+'Chk'), status = $(id+'Status');
  let pending, result;
  check.onchange = async () => {
    status.hidden = !check.checked;
    if (check.checked && !result) {
      status.textContent = '讀取山林圖資…';
      try {
        pending ??= load();
        result = await pending;
        status.textContent = result.status;
        if (result.group) {
          mountainFeatures = result;
          model.add(result.group);
        } else forestClasses = result.types;
      } catch {
        pending = null;
        status.textContent = '讀取失敗，可重新勾選。';
        check.checked = false;
      }
    }
    if (result?.group) result.group.visible = check.checked;
    if (result && (result.types || result.clearings?.length)) refreshTrees();
    dirty = true;
    wakeFrame();
  };
}
forestControl('forest',async () => {
  const {forestTypes} = await import('./gen/forest-types.js');
  return forestTypes({center:meta.center,half,trees});
});
forestControl('mountain',async () => {
  const {mountainLayer} = await import('./mountain.js');
  const result = await mountainLayer({center:meta.center,half,clipRing,surf,lowPower,blds,tops,picker:picker2D});
  result.status += ' · 外觀示意，山屋與營地限玉山官方清單';
  return result;
});
$('treeBreeze').onchange = () => { dirty = true; wakeFrame(); };
const farmChk = $('farmChk'), farmStatus = $('farmStatus');
let farmWorker, pondDetails;
// 同一模型至多兩種輪廓，僅保留成功的像素緩衝區。GPU 同時只掛一張。
const farmModes = new Map();
let detailPools = [];
$('pondMotion').onchange = () => { dirty = true; wakeFrame(); };
const growing = () => [1, 2, 3, 6].includes(rice.uRiceStage.value);
$('farmMode').onchange = () => {
  detailPools = [];
  if (pondDetails) {
    pondDetails.removeFromParent();
    for (const batch of pondDetails.children) {
      batch.dispose();
      batch.geometry.dispose();
      batch.material.dispose();
    }
    pondDetails = null;
  }
  farmMap.value?.dispose();
  farmMap.value = null;
  if (riceMesh) {
    riceMesh.removeFromParent();
    riceMesh.geometry.dispose();
    riceMesh.material.dispose();
    riceMesh = null;
  }
  farmChk.onchange();
};
function riceControls() {
  $('pondMotionRow').hidden = !farmEnabled.value || !detailPools.length;
  $('riceTools').hidden = !farmEnabled.value || !hasFields;
  rice.uRiceStage.value = +$('riceStage').value;
  $('riceWind').disabled = !growing();
  rice.uRiceWind.value = hasFields && $('riceWind').checked && growing() ? 1 : 0;
  dirty = true;
  wakeFrame();
}
$('riceStage').onchange = $('riceWind').onchange = riceControls;
farmChk.onchange = () => {
  farmWorker?.terminate();
  farmWorker = null;
  $('farmModeRow').hidden = farmStatus.hidden = !farmChk.checked;
  farmEnabled.value = farmChk.checked && !!farmMap.value;
  dirty = true;
  riceControls();
  if (!farmChk.checked) { refreshTrees(); return; }
  if (farmMap.value) {
    if (farmModes.has($('farmMode').value === 'natural')) { refreshTrees(); return; }
    // 部分圖磚缺失時，重勾可實際重試。
    $('farmMode').onchange();
    return;
  }
  const requestStart = performance.now();
  farmStatus.textContent = '讀取田區與水路…';
  const poolModels = water.filter(w => w.kind === 'pond' && w.area <= 20000 && !w.name);
  const basins = poolModels.map(w => w.rings);
  const natural = $('farmMode').value === 'natural';
  const showFarm = data => {
    if (!data.pixels) {
      farmStatus.textContent = data.error || data.missing?.length ? '圖資未完整載入，可重新勾選。' : '此範圍沒有可用的田區或水路圖資。';
      // 只有模型推估、原始圖資為空時，仍須讓使用者能切回自然地景。
      const comparable = !natural && farmModes.has(true);
      $('farmModeRow').hidden = !comparable;
      farmChk.checked = comparable;
      return;
    }
    performance.measure('farm-layer',{start:requestStart});
    const { size, pixels, counts, missing } = data;
    if (!missing.length) farmModes.set(natural,data);
    const tex = new THREE.DataTexture(new Uint8Array(pixels), size, size);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    farmMap.value = tex;
    pondDistrict.value = natural && !!(counts.ponds || counts.inferred || counts.recovered);
    farmEnabled.value = true;
    farmStart = performance.now();
    farmReveal.value = reduceMotion ? 1 : 0;
    detailPools = data.confirmed.map(i => poolModels[i]);
    hasFields = counts.fields > 0;
    refreshTrees();
    riceControls();
    farmStatus.textContent = `田區 ${counts.fields} 筆 · 魚塭 ${counts.ponds} 面 · 水路 ${counts.canals} 段 · 農路 ${counts.farmRoads} 段` +
      (counts.shore ? ' · 低地水面為衛星推估' : '') +
      (counts.recovered ? ' · 衛星與用地推估補池 ' + counts.recovered + ' 面' : '') +
      (counts.fields ? ' · 稻作季節為示意' : '') +
      (counts.inferred ? ` · 另有 ${counts.inferred} 個模型鄰池採用示意水色` : '') +
      (natural && (counts.ponds || counts.inferred) ? ' · 池埂與養殖設施為示意' : '') +
      (missing.length ? '（部分圖資未載入）' : '');
    dirty = true;
    wakeFrame();
  };
  if (farmModes.has(natural)) return showFarm(farmModes.get(natural));
  const worker = farmWorker = new Worker(new URL('./gen/farm-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (farmWorker !== worker) return;
    worker.terminate();
    farmWorker = null;
    showFarm(data);
  };
  worker.onerror = () => worker.onmessage({ data: { error: true } });
  const excluded = natural ? landuse.filter(l =>
    l.c === 'paved' || ['wood','forest','wetland','park','orchard','cemetery','pitch'].includes(l.k)).map(l => l.rings) : [];
  if (natural && landscapeFeatures) excluded.push(...farmExclusions(landscapeFeatures));
  const groundRoads = natural ? roads.filter(r => !r.b) : [];
  const options = natural ? {
    protectedLand: water.filter(w => w.kind !== 'pond' || w.name || w.area > 20000).map(w => w.rings).concat(excluded),
    terrain:BASE ? null : {data:grid.data,n:grid.n,res:grid.res,ext:grid.ext},
    // Open wetland water is eligible for colour only, never for pond equipment.
    shoreBarriers:water.map(w=>w.rings).concat(landuse.filter(l=>l.c==='paved' ||
      ['wood','forest','park','orchard','cemetery','pitch'].includes(l.k)).map(l=>l.rings),
      farmExclusions((landscapeFeatures||[]).filter(f=>!['wetland','salt_pond'].includes(f.kind)))),
    // A negative DEM does not imply open sea in a reclaimed lowland.
    drySurface:lowWater ? {n:surf.M,cells:Uint8Array.from(surf.WL,v=>Number.isFinite(v)?0:1)} : null,
    cover:genPack?.cover, lowWater, natural, roads: groundRoads.map(r => r.pts),
    cropland: landuse.filter(l => l.k === 'farmland').map(l => l.rings),
    roadWidths: groundRoads.map(r => r.w || 4),
    buildings: blds.filter(b => b.on === undefined && b.rings).map(b => b.rings),
    water: water.map(w => w.rings).concat(excluded),
  } : { natural };
  options.rivers=water.filter(w=>['river','riverbank','stream','tidal','canal'].includes(w.kind)).map(w=>w.rings);
  options.tidalMargin=surf.tidalMargin;
  options.marine=genPack?.marine;
  worker.postMessage({ center: meta.center, half, clipRing, basins, options, size: lowPower ? 1024 : 1536 });
};
if (SEA !== null) {
  $('seaPanel').hidden = false;
  $('contourLabel').textContent = `海床等深線 · 每 ${seaStep} m`;
  const clarity = $('seaClear');
  const scale = $('seaScale');
  const presets = $('seaPresets').querySelectorAll('button');
  const labelClear = () => {
    for (const button of presets) {
      const selected = button.dataset.clarity === clarity.value;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    $('seaClearLabel').value = clarity.value === '100' ? '隱藏海水' : clarity.value + '%';
    seaOpacity.value = 1 - +clarity.value / 100;
  };
  labelClear();
  clarity.oninput = () => { labelClear(); dirty = true; wakeFrame(); };
  for (const button of presets) button.onclick = () => {
    clarity.value = button.dataset.clarity;
    clarity.oninput();
  };
  $('seaContours').onchange = e => { contourStep.value = e.target.checked ? seaStep : 0; dirty = true; };
  scale.oninput = () => { $('seaScaleLabel').value = (+scale.value).toFixed(1) + '×'; };
  // 放開滑桿才更新網格與側壁。保留原始 aElev，反覆調整不會累積高程誤差。
  let previous = 1;
  scale.onchange = () => {
    scale.oninput();
    const factor = +scale.value;
    if (factor === previous) return;
    const { position, normal, aElev } = terrainGeo.attributes;
    const n = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      const z = aElev.getX(i);
      if (z >= SEA) continue;
      position.setY(i, (SEA + (z - SEA) * factor) * S);
      n.fromBufferAttribute(normal, i);
      n.y *= previous / factor;
      n.normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    previous = factor;
    position.needsUpdate = normal.needsUpdate = true;
    terrainGeo.computeBoundingBox();
    terrainGeo.computeBoundingSphere();
    bedMin = terrainGeo.boundingBox.min.y;
    section = factor === 1 ? surf : { ...surf, E: surf.E.map(z => z < SEA ? SEA + (z - SEA) * factor : z) };
    layout();
  };
}
$('time').oninput = (e) => setTime(solarDial.active ? e.target.value/1440 : +e.target.value, solarDial.active);
$('glass').onchange = (e) => setGlass(e.target.checked);
$('floatChk').onchange = (e) => {
  floatOn = e.target.checked;
  if (!floatOn) { model.position.y = solid.position.y = ground.position.y = 0; }
  dirty = true;
};
$('lmColorChk').onchange = (e) => { landmarkChoice = e.target.checked; syncLandmarkColor(); };
$('railChk').onchange = e => { if (e.isTrusted) measure('toggle_rail', e.target.checked); setRail(e.target.checked); };
let transitLayer, loadingTransit, readyPois;
// Interactive time pauses at the current position. Film capture explicitly seeks
// a frame, independent of requestAnimationFrame cadence, loading time or tab focus.
const cityMotion=$('cityMotion');
let cityTime=0, lastCityTick=null, filmFrame=null;
// 沿用城市的絕對時鐘。暫停保留當下的姿勢，逐格輸出也會在 renderMain 前取樣。
let alive;
const lifeEnabled = () => LAB.life && !lowPower && !reduceMotion && !momentId && !places?.airfield &&
  current.id === 'city' && exprMode === 'style' && !opening && !$('fireOn').checked;
const breezeEnabled = () => ($('treeBreeze').checked && treeInst.userData.count > 0) ||
  (farmEnabled.value && rice.uRiceWind.value);
function syncLife() {
  treeWind.value = $('treeBreeze').checked && treeInst.userData.count > 0 ? 1 : 0;
  if (treeWind.value) treeClock.value = cityTime;
  if (rice.uRiceWind.value) rice.uRiceTime.value = cityTime;
  const enabled = lifeEnabled();
  if (alive === undefined && enabled && (cityMotion.checked || cityTime > 0)) {
    alive = createAlive({ blds, tops, picker:picker2D, inside:insideBlock, half, ground:groundM, windDir, windAmp,
      tanks:feats?.tanks, reserved:(x,y)=>!!placePlan?.covers(x,y) });
    if (alive) model.add(alive.group);
  }
  if (!alive) return;
  alive.group.visible = enabled;
  if (enabled) alive.seek(cityTime,nightAmount(tTime),Math.max(weather.uniforms.uRain.value,snowState.k),
    camera.position.distanceTo(controls.target));
}
for (const id of ['treeBreeze','riceWind']) $(id).addEventListener('change',e=>{
  if (e.isTrusted && e.target.checked && !cityMotion.checked && !reduceMotion) playFilm();
});
// Airport turnarounds span several 48 s city cycles. Movie scrubbing and
// fixed-frame exports use their own absolute sample instead of wall time.
let cityEpoch=0;
// Session B owns placement and disposal. The viewer owns the only clock.
const cityLayers=new Set();
function attachCityLayer(layer,anchor) {
  let holder;
  if (anchor) {
    if (!Number.isFinite(anchor.height) || !anchor.center?.every(Number.isFinite) ||
        anchor.center.length!==2 || !Number.isFinite(anchor.yaw ?? 0)) throw new RangeError('city anchor');
    const [x,y]=P_PROJ.fwd(...anchor.center);
    holder=new THREE.Group();
    holder.position.set(x*S,anchor.height*S,-y*S);
    holder.scale.setScalar(S);
    holder.rotation.y=anchor.yaw ?? 0;
    holder.add(layer.group);
    model.add(holder);
  }
  layer.seek(cityTime,nightAmount(tTime));
  cityLayers.add(layer);
  dirty=true;
  wakeFrame();
  return ()=>{ cityLayers.delete(layer); holder?.removeFromParent(); dirty=true; wakeFrame(); };
}
const dayFilm=$('dayFilm'), filmLoop=$('filmLoop');
const cameraFilm=$('cameraFilm');
let savedFocus, shotView;
function directing() { return dayFilm.checked || cameraFilm.checked; }
function releaseCamera() {
  if (!cameraFilm.checked && !shotView) return;
  cameraFilm.checked=false;
  shotView=null;
  for (const pass of [dofHMat,dofFinalMat]) {
    pass.uniforms.uStrength.value=1.75;
    pass.uniforms.uBand.value=.17;
  }
  setFocus(savedFocus ?? 'off');
}
controls.addEventListener('start',releaseCamera);
$('focusPicker').addEventListener('click',releaseCamera,true);
cameraFilm.onchange=()=>{
  if (!cameraFilm.checked) return releaseCamera();
  if (floatOn) $('floatChk').click();
  if (controls.autoRotate) $('autoRot').click();
  savedFocus=focusMode;
  setFocus('tilt');
  shotView={...profile.view,target:[...profile.view.target]};
  playFilm();
};
function cameraPass(seconds) {
  // Ease to a complete stop before pulling back. Reverse the arc only
  // on the way out so the cut at midnight has zero angular velocity.
  const near=sstep(3,21,seconds)*(1-sstep(28,46,seconds));
  const arc=sstep(5,23,seconds)*(1-sstep(26,45,seconds));
  const {az,dist,target}=shotView;
  const y=target[1]*exag;
  const el=44-9*near;
  const clearance=(maxTopM*S*exag-y+.05)/Math.sin(el*Math.PI/180);
  const framed=dist*(1.08-.59*near);
  const scale=lensScale()*Math.max(1,.85/camera.aspect);
  VIEWS.film={az:az+arc*18,el,dist:Math.max(clearance/scale,framed),
    target:[target[0]*(.22+.78*near),y,target[2]*(.22+.78*near)]};
  for (const pass of [dofHMat,dofFinalMat]) {
    pass.uniforms.uStrength.value=1.25+.6*near;
    pass.uniforms.uBand.value=.22-.07*near;
  }
  setView('film');
}
let movie, places, cueShowing=false, wonderShowing=false, fireShowing=false;
let wishEntryPose=null;
function exitMovie(event) {
  movie?.stop();
  // Leave a lantern close-up before placing the next wonder. A drag still takes over in place.
  if (wishEntryPose && event?.target===$('fireOn') && event.target.checked) placeMovieCamera(wishEntryPose);
  wishEntryPose=null;
  if (fireShowing) fireworks?.seekShow(null);
  fireShowing=false;
  if (wonderShowing) wonders?.seek(null);
  wonderShowing=false;
  if (cueShowing) fireworks?.seekCue(null);
  cueShowing=false;
}

function placeMovieCamera(pose) {
  controls.target.fromArray(pose.target);
  const d=pose.distance*Math.cos(pose.el);
  camera.position.set(d*Math.sin(pose.az),pose.distance*Math.sin(pose.el),-d*Math.cos(pose.az)).add(controls.target);
  // Lift an obstructed camera above the local roof or terrain.
  const x=camera.position.x/S, y=-camera.position.z/S;
  if(Math.max(Math.abs(x),Math.abs(y))<half) {
    const id=picker2D.pick(x,y,1);
    const ground=surfaceHeight(surf,x,y);
    const top=id>=0?Math.max(ground,tops[id]):ground;
    if(Number.isFinite(top)) camera.position.y=Math.max(camera.position.y,(top+3)*S*exag);
  }
  controls.update();
}

function installMovie(showTool,createMovie) {
  const editor=document.createElement('section');
  editor.id='movieEditor';
  const auto=document.createElement('details');
  auto.id='autoFilm';
  auto.innerHTML='<summary>自動運鏡與日夜縮時</summary>';
  const direction=$('direction');
  const growthRow=$('grow').parentElement, paperButton=$('paperCinema');
  auto.append(...direction.children);
  direction.append(paperButton,editor,growthRow,auto);
  function capture(thumbnail) {
    const delta=camera.position.clone().sub(controls.target);
    const pose={az:Math.atan2(delta.x,-delta.z),el:Math.atan2(delta.y,Math.hypot(delta.x,delta.z)),
      distance:delta.length(),target:controls.target.toArray(),focus:focusMode,lens:focal,light:tTimeTarget};
    if (thumbnail) {
      const preview=document.createElement('canvas');
      preview.width=188;
      preview.height=128;
      renderMain();
      const ratio=Math.max(188/canvas.width,128/canvas.height);
      const w=canvas.width*ratio,h=canvas.height*ratio;
      preview.getContext('2d').drawImage(canvas,(188-w)/2,(128-h)/2,w,h);
      pose.img=preview.toDataURL('image/jpeg',.75);
      dirty=true;
      wakeFrame();
    }
    return pose;
  }
  function apply({pose,cue,wonder,progress,followWish}) {
    if (pose.focus!==focusMode) setFocus(pose.focus);
    if (pose.lens!==focal) setLens(pose.lens);
    wishEntryPose=followWish && progress<.72 ? pose : null;
    if (!followWish) placeMovieCamera(pose);
    if (Math.abs(tTime-pose.light)>.00001 || tTimeTarget!==tTime) {
      setTime(pose.light);
      tTime=pose.light;
      applyLook(true);
    }
    const fire=wonder?.kind==='fire';
    const sceneClip=fire?null:wonder;
    if (sceneClip || wonderShowing) {
      const light=wonders?.seek(sceneClip,progress*24);
      if (followWish && light) followWishCamera(progress*24,light,pose);
    }
    wonderShowing=!!sceneClip;
    if (fireShowing && !fire) fireworks?.seekShow(null);
    if (cueShowing && cue===null) fireworks?.seekCue(null);
    if (fire) fireworks?.seekShow(wonder.options,progress);
    else if (cue!==null) fireworks?.seekCue(cue);
    fireShowing=fire;
    cueShowing=!fire && cue!==null;
    dirty=true;
  }
  movie=createMovie({
    root:editor,capture,apply,open:()=>showTool('film'),
    playing:()=>cityMotion.checked && filmFrame===null,
    fireCount:()=>fireworks?.count ?? 0,
    async seedFireworks() {
      const layer=await ensureFireworks();
      layer.seedSequence();
    },
    prepare() {
      finishGrowth(false);
      releaseCamera();
      if ($('fireOn').checked) $('fireOn').click();
      if (floatOn) $('floatChk').click();
      if (controls.autoRotate) $('autoRot').click();
      dayFilm.checked=false;
      solarDial.stop();
    },
    clock(play,seconds,intro) {
      cityMotion.checked=play;
      cityMotion.onchange();
      cityTime=seconds%48;
      if(intro) startGrowth();
    },
  });
  controls.addEventListener('start',exitMovie);
  for (const id of ['time','timeQuick','focusPicker','lensPicker','composition','resetViewBtn','cameraFilm','dayFilm','grow','fireOn']) {
    $(id).addEventListener('click',exitMovie,true);
  }
  $('time').addEventListener('input',exitMovie);

}
// Both live playback and the editor use the rendered lantern centre. Interpolate
// distance logarithmically so that the apparent zoom remains gradual at close range.
function followWishCamera(t,light,initial) {
  const enter=sstep(0,5.4,t);
  const leave=sstep(10.2,17.2,t);
  const radius=half*S;
  const wide=Math.max(radius*5.95, (maxTopM*S*exag+radius)*2.4) *
    lensScale()*Math.max(1,1.12/camera.aspect);
  const close=Math.max(controls.minDistance,radius*.365*lensScale()*Math.max(1,.76/camera.aspect)*Math.max(1,exag*.88));
  const mix=THREE.MathUtils.lerp;
  const distance=Math.exp(mix(mix(Math.log(initial.distance),Math.log(close),enter),Math.log(wide),leave));
  const target=new THREE.Vector3().fromArray(initial.target)
    .lerp(model.localToWorld(light.clone()),1-(1-enter)**2)
    .lerp(new THREE.Vector3(0,.235*radius,0),leave**2);
  const az=initial.az+.075*sstep(2,10,t)+.36*sstep(10,23,t);
  const el=mix(mix(initial.el,Math.max(.34,THREE.MathUtils.degToRad(camera.fov/2)+.06),enter),.49,leave);
  placeMovieCamera({az,el,distance,target:target.toArray()});
  dirty=true;
}

// One continuous shot. The festival clock drives both the camera and particle trails.
function directFestival({items, finale, pushUntil, sweep, turn, kind}) {
  exitMovie();
  releaseCamera();
  if (controls.autoRotate) $('autoRot').click();
  if (floatOn) $('floatChk').click();
  dayFilm.checked=false;
  if (tTimeTarget<.9) setTime(.98,true);

  const start=controls.target.clone();
  const offset=camera.position.clone().sub(start);
  const az0=Math.atan2(offset.x,-offset.z);
  const el0=Math.atan2(offset.y,Math.hypot(offset.x,offset.z));
  const radius=half*S;
  const roof=maxTopM*S*exag;
  const last=items.at(-1);
  const origin=new THREE.Vector3(last.x*S,last.floor*exag,-last.y*S);
  const focus=origin.clone();
  const sky=kind && !['cloud','lantern','drone'].includes(kind);
  focus.y+=exag*(sky ? .35*radius : kind==='cloud' ? .035 : kind==='lantern' ? .43*radius : kind ? .51*radius : .17);
  const end=new THREE.Vector3(0,Math.max(.08*radius,roof*.32),0);
  const target=new THREE.Vector3();
  const azEnd=az0+THREE.MathUtils.degToRad(turn);
  const elEnd=THREE.MathUtils.degToRad(sky ? 21 : 29);
  const spread=Math.max(...items.map(b=>Math.hypot(b.x-last.x,b.y-last.y)*S));
  const beats=[];
  let time=0;
  for (const burst of items) {
    beats.push({time,x:burst.x*S,z:-burst.y*S});
    time+=burst.gap;
  }

  // Project the base corners and the shell envelope into the final camera axes.
  // Leave a little more room below for the bottom toolbar.
  function wideDistance(tan) {
    let distance=0;
    const include=(x,y,z,pad=0)=>{
      const across=x*Math.cos(azEnd)+z*Math.sin(azEnd);
      const along=x*Math.sin(azEnd)-z*Math.cos(azEnd);
      const up=(y-end.y)*Math.cos(elEnd)-along*Math.sin(elEnd);
      const depth=along*Math.cos(elEnd)+(y-end.y)*Math.sin(elEnd);
      distance=Math.max(distance,depth+pad+Math.max(
        (Math.abs(across)+pad)/(.88*camera.aspect*tan),
        (Math.abs(up)+pad)/((up < 0 ? .72 : .86)*tan)));
    };
    for (const x of [-radius,radius]) for (const z of [-radius,radius]) {
      include(x,floorY,z);
      include(x,roof,z);
    }
    if (!kind) include(origin.x,origin.y+last.height*S*exag,origin.z,.48*exag);
    else if (!sky) include(origin.x,origin.y+radius*.8*exag,origin.z,.23*radius);
    return distance;
  }
  const initial={az:az0,el:el0,distance:offset.length(),target:start.toArray()};
  return (seconds,light)=>{
    if (kind==='lantern' && light) return followWishCamera(seconds,light,initial);
    const push=sstep(0,pushUntil,seconds);
    const arc=sstep(sweep,finale-2,seconds);
    const pull=sstep(finale-3.5,finale+1.65,seconds);
    // Blend neighbouring launches so simultaneous pairs stay centred.
    let x=0,z=0,weight=0;
    for (const beat of beats) {
      const w=Math.exp(-.5*((beat.time-seconds+.45)/1.55)**2);
      x+=beat.x*w; z+=beat.z*w; weight+=w;
    }
    target.copy(focus);
    target.x+=.32*(x/weight-focus.x);
    target.z+=.32*(z/weight-focus.z);
    target.lerp(start,1-push).lerp(end,pull);
    const tan=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
    const composition=kind ? (sky ? 5.05 : kind==='cloud' ? 3.65 : 4.65) : 2.85;
    const near=Math.max(radius*composition*lensScale(),(kind ? radius*(sky?1.35:.93) : spread+.19)/(.91*camera.aspect*tan),
      .36*exag/tan,(roof-focus.y+.08)/Math.sin(.38));
    const wide=Math.max(wideDistance(tan),near*1.22);
    const distance=THREE.MathUtils.lerp(THREE.MathUtils.lerp(offset.length(),near,push),wide,pull);
    const el=THREE.MathUtils.lerp(THREE.MathUtils.lerp(el0,sky ? .25 : kind==='cloud' ? .49 : .38,push),elEnd,pull);
    placeMovieCamera({az:THREE.MathUtils.lerp(az0,azEnd,arc),el,distance,target:target.toArray()});
    dirty=true;
  };
}
let fireworks, wonders;
function releaseShowCamera() {
  fireworks?.releaseShot();
  wonders?.releaseShot();
}
controls.addEventListener('start',releaseShowCamera);
$('resetViewBtn').addEventListener('click',releaseShowCamera);
async function ensureFireworks() {
  const [{createFireworks},{createWonders}]=await Promise.all([import('./fireworks.js'),import('./wonders.js')]);
  if (fireworks) return fireworks;
  const panel=$('fireworksPanel'), firePanel=document.createElement('div');
  panel.append(firePanel);
  const context={model,scene,camera,renderer,canvas,terrain,buildings,lowPower,directFestival,
    reducedMotion:reduceMotion,redraw:()=>{dirty=true;wakeFrame();}};
  fireworks=createFireworks({...context,panel:firePanel,record:movie?.recordWonder});
  firePanel.hidden=true;
  // Effects use the same local kilometres as model geometry, before vertical exaggeration.
  const terrainAt=(x,z)=>S*surfaceHeight(surf,THREE.MathUtils.clamp(x/S,-half,half),THREE.MathUtils.clamp(-z/S,-half,half));
  const surfaceAt=(x,z)=>{
    const bid=picker2D.pick(x/S,-z/S,1);
    return Math.max(terrainAt(x,z),bid>=0 ? tops[bid]*S : 0);
  };
  const bearing=()=>Math.atan2(camera.position.x-controls.target.x,camera.position.z-controls.target.z);
  wonders=createWonders({...context,panel,firePanel,fireworks,terrainAt,surfaceAt,bearing,span:meta.size_m*S,
    pointAtEvent:fireworks.pointAtEvent,setMoonlight,record:movie?.recordWonder});
  return fireworks;
}
// 奇景需要夜空：進場前記住時間，離場時若仍停在夜裡就還原。
let timeBeforeWonders=null;
$('fireOn').onchange=async()=>{
  const toggle=$('fireOn');
  if (toggle.checked) {
    finishGrowth(false);
    releaseCamera();
    timeBeforeWonders=null;
    if (tTime<.9) {
      timeBeforeWonders=tTimeTarget;
      setTime(.98,true);
    }
    if (!fireworks) {
      try {
        await ensureFireworks();
      } catch(error) {
        toggle.checked=false;
        console.warn('煙火載入失敗',error);
      }
    }
  }
  $('fireworksPanel').hidden=!toggle.checked;
  wonders?.setEnabled(toggle.checked);
  if (!toggle.checked && timeBeforeWonders!==null) {
    if (tTimeTarget>=.9) setTime(timeBeforeWonders,true);
    timeBeforeWonders=null;
  }
};
// All parts share one pivot on the floor. Never move the terrain on its own.
function seatCity(k) {
  const scale=reduceMotion ? 1 : 1-.18*(1-k)**3*Math.cos(k*5.4);
  model.scale.set(scale,scale*exag,scale);
  solid.scale.setScalar(scale);
  model.position.y=solid.position.y=floorY*(1-scale);
}
let opening=null, openingSeconds=0;
function finishGrowth(resume=true) {
  if (!opening) return;
  opening.dispose();
  seatCity(1);
  opening=null;
  $('skipGrowth').hidden=true;
  groundUniforms.uPaving.value=groundUniforms.uDistrictAO.value=1;
  renderer.shadowMap.needsUpdate=true;
  syncTraffic();
  lastCityTick=null;
  if (resume) {
    if (movie?.active) { cityTime=0; playFilm(); }
    else { setCityFrame(0); playFilm(); }
  }
  dirty=true;
  wakeFrame();
}
$('grow').onclick=startGrowth;
function startGrowth() {
  if ($('fireOn').checked) $('fireOn').click();
  finishGrowth(false);
  if (floatOn) $('floatChk').click();
  opening=createCityGrowth({terrain,buildings,vegetation:treeInst,rail:railHolder,transit:transitLayer?.group});
  $('skipGrowth').hidden=false;
  openingSeconds=0;
  playFilm();
}
$('skipGrowth').onclick=()=>finishGrowth();
function playFilm() {
  cityMotion.checked=true;
  cityMotion.onchange();
}
$('filmPlay').onclick=()=>filmFrame===null ? cityMotion.click() : playFilm();
$('filmStart').onclick=()=>{ exitMovie(); setCityFrame(0); playFilm(); };
dayFilm.onchange=()=>{
  if (dayFilm.checked) {
    solarDial.stop();
    if ($('fireOn').checked) $('fireOn').click();
    // Start from the selected sun position instead of cutting to midnight.
    if (filmFrame===null && !opening) {
      cityTime=solarDial.active ? tTime*48 : (tTime<=.8 ? 12+30*tTime : 36+60*(tTime-.8))%48;
    }
    playFilm();
  }
  else {
    // The manual dial has no pre-dawn hours. Match its evening brightness.
    const manual=!solarDial.active && cityTime<12 ? .76+.17*(1-THREE.MathUtils.clamp((cityTime-6)/6,0,1)) : tTime;
    setTime(manual,true);
  }
};
function directFrame() {
  if (shotView) cameraPass(cityTime);
  if (dayFilm.checked) {
    const hour=cityTime/2;
    tTime=tTimeTarget=solarDial.active ? hour/24 : hour<6?0:hour<18?(hour-6)/15:.8+(hour-18)/30;
    solarDial.show(tTime);
    const label=solarDial.active ? clockLabel(tTime) : new Date(Math.floor(hour*60)*60000).toISOString().slice(11,16);
    if (solarDial.active || $('timeLabel').textContent!==label) {
      $('timeLabel').textContent=label;
      syncTimeQuick(hour<5?1:tTime);
      updateDockSummary();
    }
    applyLook(filmFrame===null);
    syncTraffic();
    if (trafficPreference===null) {
      // Dusk traffic builds, then subsides after the evening rush.
      const rush=sstep(15,19,hour)*(1-sstep(20,24,hour));
      const intensity=current.id==='city' && LAB.life ? .12+.88*windowUniforms.uStreetLife.value.z : rush;
      const opacity=.44*intensity*nightAmount(tTime)*cityPower.value;
      trafficOverlay.group.visible=trafficOn=trafficOverlay.count>0 && opacity>0;
      trafficOverlay.uniforms.uOpacity.value=opacity;
      $('trafficChk').checked=trafficOn;
    }
  }
}
function tickCity(now,night) {
  if (opening) {
    if (lastCityTick!==null) openingSeconds+=Math.max(0,now-lastCityTick)*.001;
    lastCityTick=now;
    if (openingSeconds>=opening.duration) finishGrowth();
    return;
  }
  const playing=cityMotion.checked && filmFrame===null;
  if (movie?.active) {
    if (playing && lastCityTick!==null) cityTime=movie.advance(Math.max(0,now-lastCityTick)*.001)%48;
  } else if (playing && lastCityTick!==null) {
    cityTime+=Math.max(0,now-lastCityTick)*.001;
    if (cityTime>=48 && directing() && !filmLoop.checked) {
      cityTime=1151/24;
      cityMotion.checked=false;
    } else {
      cityEpoch+=48*Math.floor(cityTime/48);
      cityTime%=48;
    }
  }
  lastCityTick=playing?now:null;
  directFrame();
  for (const layer of cityLayers) layer.seek(cityTime,nightAmount(tTime));
  transitLayer?.animate(cityTime,dayFilm.checked || movie?.active ? nightAmount(tTime) : night,cityPower.value);
}
document.addEventListener('visibilitychange',()=>{ lastCityTick=null; });
cityMotion.onchange=()=>{
  lastCityTick=null;
  filmFrame=null;
  dirty=true;
  wakeFrame();
};
function setCityFrame(index) {
  if(index!==null && (!Number.isSafeInteger(index) || index<0)) throw new RangeError('city frame');
  filmFrame=index;
  if (index!==null) { cityEpoch=0; solarDial.stop(); }
  lastCityTick=null;
  if (opening && index!==null) openingSeconds=index/24;
  else if(index!==null) cityTime=(index%1152)/24;
  if (!opening) tickCity(performance.now(),windowUniforms.uNight.value);
  if (['mist','afterrain'].includes(weather.mode())) {
    weather.update(performance.now(),exag,nightAmount(tTime),exprUniforms.uSunDir.value,reduceMotion?0:cityTime);
  }
  walkers?.userData.update?.(cityTime,true);
  dirty=true;
  wakeFrame();
  return cityTime;
}
// 車款：分享連結優先，其次是網址 ?cars=，再來是這台瀏覽器上次選的。
let carPick=[shared && shot.get('cars'),new URLSearchParams(window.frameElement ? parent.location.search : location.search).get('cars'),
  (() => { try { return localStorage.getItem('diorama.cars'); } catch { return null; } })()].find(id=>CAR_STYLES.some(s=>s.id===id)) || DEFAULT_CARS;
for (const {id,name,short} of CAR_STYLES) {
  const b=document.createElement('button');
  b.type='button'; b.dataset.cars=id; b.textContent=short; b.title=name;
  markSelected(b,id===carPick);
  b.onclick=()=>setCars(id);
  $('carPicker').append(b);
}
function setCars(id) {
  carPick=id;
  for (const b of $('carPicker').children) markSelected(b,b.dataset.cars===id);
  try { localStorage.setItem('diorama.cars',id); } catch { /* 本次有效 */ }
  if (!$('roadChk').checked) $('roadChk').click();
  if (transitLayer) {
    transitLayer.setCars(id);
    transitLayer.animate(cityTime,windowUniforms.uNight.value,cityPower.value);
  }
  dirty=true;
  wakeFrame();
}
async function syncTransit() {
  const status = $('transitStatus'), select = $('facilityView');
  select.hidden = true;
  renderer.shadowMap.needsUpdate = true;
  if (!$('tracksChk').checked && !$('detailsChk').checked && !$('roadChk').checked) {
    if (transitLayer) transitLayer.group.visible = false;
    status.textContent = $('cityCounts').textContent = '';
    dirty = true;
    return;
  }
  if (!transitLayer) {
    status.textContent = '讀取交通設施…';
    if (loadingTransit) return;
    loadingTransit = true;
    try {
      const { makeTransit } = await import('./transit.js');
      const built = carPick;
      transitLayer = await makeTransit({ roofSeeds:placePlan?.roofSeeds, carStyle:built, lightPlan, signClock, P:P_PROJ, surf, ring:clipRing, pois, blds, buildings, roads, feats, water, trees, lowPower, reserved:(x,y)=>!!placePlan?.covers(x,y), picker:picker2D, tops, roofZ, readyPois });
      if (carPick!==built) transitLayer.setCars(carPick);   // 載入期間換過車款
      model.add(transitLayer.group);
      // Trees keep out of the stairwells. Replant only when one really stands there.
      streetClearings = transitLayer.clearings;
      const parkTrees = model.getObjectByName('landscape-public-trees');
      if (parkTrees && streetClearings.length) {
        const m = new THREE.Matrix4(), hidden = new THREE.Matrix4().makeScale(0,0,0);
        for (let i=0;i<parkTrees.count;i++) {
          parkTrees.getMatrixAt(i,m);
          const x=m.elements[12]/S, y=-m.elements[14]/S;
          if (streetClearings.some(({pts:[a,b],width})=>{
            const dx=b[0]-a[0], dy=b[1]-a[1], t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));
            return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy)<width/2+2;
          })) parkTrees.setMatrixAt(i,hidden);
        }
        parkTrees.instanceMatrix.needsUpdate = true;
      }
      if (transitLayer.planted.length) {
        const all = new Float32Array(trees.length+transitLayer.planted.length);
        all.set(trees); all.set(transitLayer.planted,trees.length);
        trees = all;
      }
      if (treeInst && (transitLayer.planted.length || streetClearings.some(({pts:[a,b],width}) => {
        const cx=(a[0]+b[0])/2, cy=(a[1]+b[1])/2, r=(Math.hypot(b[0]-a[0],b[1]-a[1])+width)/2+4;
        for (let i=0;i<trees.length;i+=3) if (Math.abs(trees[i]-cx)<r && Math.abs(trees[i+1]-cy)<r) return true;
        return false;
      }))) refreshTrees();
      renderer.shadowMap.needsUpdate = true;
      if (transitLayer.views.length) controls.minDistance = Math.min(controls.minDistance,.019);
      transitLayer.style(current);
    } catch (err) {
      status.textContent = '交通圖資未載入，可重新勾選再試。';
      console.warn('交通設施',err);
      return;
    } finally { loadingTransit = false; }
  }
  const rail=$('tracksChk').checked, detail=$('detailsChk').checked;
  status.textContent = '';
  $('cityCounts').textContent = transitLayer.show(rail,detail,$('roadChk').checked);
  if (!transitLayer.counts.cars) $('carHint').textContent = '這塊範圍沒有車流，換到有大馬路的地點才看得到。';
  if (transitLayer.moving()) lastCityTick=null;
  transitLayer.animate(cityTime,windowUniforms.uNight.value,cityPower.value);
  const views=transitLayer.views.filter(v=>v.rail?rail:detail);
  const batch=transitLayer.crossings?.plan[0];
  if (batch && $('roadChk').checked && !lowPower) {
    const {x,y,h}=batch.center;
    views.unshift({label:'行穿線 · 等候過街',x,y,z:h,angle:batch.angle,dist:.083,batch});
  }
  select.hidden=!views.length;
  select.replaceChildren(new Option('近看設施…',''), ...views.map((v,i)=>new Option(v.label,String(i))));
  select.onchange=()=>{
    const v=views[select.value];
    if (!v) return;
    if (floatOn) $('floatChk').click();
    if (controls.autoRotate) $('autoRot').click();
    if (v.batch) {
      if (!$('walkChk').checked) $('walkChk').click();
      setCityFrame(Math.round((v.batch.start-1)*24));
      if (!reduceMotion) { cityMotion.checked=true; cityMotion.onchange(); }
    }
    if(v.train) {
      cityTime=cityEpoch=0;
      lastCityTick=null;
      filmFrame=null;
      transitLayer.animate(0,windowUniforms.uNight.value,cityPower.value);
    }
    VIEWS.facility=transitLayer.cameraFor(v,lensScale()*Math.max(1,.85/camera.aspect),exag);
    setView('facility');
    select.value='';
  };
  dirty = true;
}
for (const id of ['tracksChk','detailsChk','roadChk']) $(id).onchange = e => {
  if (id!=='roadChk' && e.isTrusted) measure(id==='tracksChk'?'toggle_transport':'toggle_details',$(id).checked);
  if (readyPois) syncTransit();
};
$('walkChk').parentElement.hidden = crowdMode;
// 節慶燈飾：第一次勾選才建立。行道樹可能隨街道資料補種，等它載完再掛燈。
const onRoad = (x, y) => { const g = groundTex.userData.image, W = g.width, i = Math.floor((0.5 - y / (2 * half)) * W), j = Math.floor((0.5 + x / (2 * half)) * W); return i >= 0 && j >= 0 && i < W && j < W && g.data[4 * (i * W + j)] > 90; };
async function syncFestive() {
  if (!festive && $('festiveChk').checked && !loadingFestive) {
    loadingFestive = true;
    try {
      const { createFestive } = await import('./festive.js');
      while (loadingTransit) await new Promise((r) => setTimeout(r, 60));
      festive = createFestive({ roads, trees: treeInst.userData.sites, blds, tops, picker: picker2D, ground: (x, y) => surfaceHeight(surf, x, y), inside: (x, y) => insideBlock(x, y) && Math.max(Math.abs(x), Math.abs(y)) < half - 2,
        reserved: (x, y) => !!placePlan?.covers(x, y), dry: dryAt, half, onRoad, anchor: tower101 ? [tower101.rect.cx, tower101.rect.cy] : [0, 0], night: windowUniforms.uNight, lowPower });
      model.add(festive.group);
    } catch (e) { console.warn('節慶燈飾', e); $('festiveChk').checked = false; }
    finally { loadingFestive = false; }
  }
  if (festive) festive.group.visible = $('festiveChk').checked;
  renderer.shadowMap.needsUpdate = true; dirty = true; wakeFrame();
}
$('festiveChk').onchange = () => { syncFestive(); measure('toggle_details', $('festiveChk').checked); };
$('walkChk').onchange = async e => {
  const input = e.target, status = $('walkStatus');
  status.hidden = !input.checked;
  if (input.checked && !walkers) {
    input.disabled = true;
    status.textContent = '尋找可步行的路段…';
    try {
      const {streetWalkers} = await import('./walkers.js');
      walkers = streetWalkers(roads,surf,picker2D,water,clipRing,lowPower);
      model.add(walkers);
    } catch {
      input.checked = false;
      status.textContent = '未能載入人流，可重新勾選。';
      return;
    } finally { input.disabled = false; }
  }
  if (walkers) walkers.visible = input.checked;
  if (input.checked && e.isTrusted && !reduceMotion && !cityMotion.checked) cityMotion.click();
  status.textContent = walkers?.children.length ? '拉近觀看沿步行路線移動的示意人流。' : '選區內沒有適合模擬人流的步行路段。';
  dirty = true;
  wakeFrame();
};
$('trafficChk').onchange = (e) => { trafficPreference = e.target.checked; syncTraffic(); };
function bestView(mode = 'wide') {
  if (frameType !== 'off' && mode === 'wide') return standView();
  const { az, dist, target } = profile.view;
  const mini = mode === 'mini', scenic = mode === 'scenic';
  const el = mini ? 52 : scenic ? (profile.kind === 'forest' ? 27 : 19) : profile.view.el;
  const y = target[1] * exag;
  const relief = Math.max(0, maxTopM * S * exag - y - half * S * 0.22);
  // 保留全貌，僅小幅偏向地物中心。窄螢幕預留模型對角線空間。
  const studyView=!!document.body.dataset.study;
  const dockWidth = !studyView && innerWidth > 700 && $('dock').dataset.stage !== '1' ? $('dock').offsetWidth + 18 : 0;
  const fit = Math.max(1, (studyView ? 1.14 : 1.04) * innerHeight / (innerWidth - dockWidth)) / Math.max(1, 0.85 / camera.aspect);
  const distance = (studyView && innerWidth>700 ? 1.08 : 1) * (dist * (mini ? .72 : scenic ? .79 : 1) + relief * 1.7) * Math.max(1, fit);
  const shift = distance * Math.tan(THREE.MathUtils.degToRad(16)) * dockWidth / innerHeight;
  const angle = THREE.MathUtils.degToRad(az);
  const bias = mini ? .6 : scenic ? .4 : .22;
  VIEWS.recommended = { az, el, dist: distance,
    target: [target[0] * bias + Math.cos(angle)*shift, y, target[2] * bias + Math.sin(angle)*shift] };
  setView('recommended');
}
// ---------- 自動構圖：每塊地最多三張有理由的鏡位 ----------
// 使用者拖過鏡頭就不再接管；套用前的視角會留著，可一鍵回去。分享與收藏的鏡頭優先。
const SHOT_NAME = { whole: '完整模型', feature: '地方特寫', guide: '街道引導' };
const GUIDE_NAME = { 'guide:street': '沿街道引導', 'guide:shore': '沿水岸引導', 'guide:river': '沿河引導', 'guide:ridge': '沿稜線引導' };
let shotSet = null, shotKey = '', ownView = null, framed = null;
const dockSpace = () => !document.body.dataset.study && innerWidth > 700 && $('dock').dataset.stage !== '1' && !document.body.classList.contains('clean') ? $('dock').offsetWidth + 18 : 0;
const shotName = (s) => s.intent === 'guide' ? (GUIDE_NAME[s.subject] || SHOT_NAME.guide) + (s.name ? `・${s.name}` : '') : SHOT_NAME[s.intent];
const styleSun = (T) => { const l = timeLook(current, T); return { az: l.sunAz, el: l.sunEl }; };
const shotInput = (aspect, lock) => ({ meta, blds, tops, water, roads, landuse, heightAt: (x, y) => sampleE(surf.E, half, surf.N, x, y), clipRing, sea: SEA, exag, aspect, fov: camera.fov, sunAt: styleSun, time: tTimeTarget, lockTime: lock });
function autoShots() {
  const aspect = camera.view?.enabled ? camera.aspect : Math.max(0.3, (innerWidth - dockSpace()) / innerHeight), lock = replay.active || solarDial.active, key = [aspect.toFixed(2), exag, camera.fov.toFixed(1), current.id, lock ? `${replay.date}${tTimeTarget}` : ''].join();
  if (shotSet && shotKey === key) return shotSet;
  shotKey = key;
  try {
    shotSet = composeShots(shotInput(aspect, lock));
  } catch (error) { console.warn('自動構圖', error); shotSet = { shots: [], fallback: null }; }
  return shotSet;
}
const currentView = () => ({ cam: [...camera.position.toArray(), ...controls.target.toArray()], time: tTimeTarget, focus: focusMode });
function frameShot(index, setClock = true) {
  const set = autoShots(), shot = set.shots[index] || (index === 0 ? set.fallback : null);
  return shot ? applyShot(shot, index, setClock) : null;
}
function applyShot(shot, index, setClock) {
  ownView ||= currentView();
  artFramed=false;
  const a = THREE.MathUtils.degToRad(shot.az), shift = shot.distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dockSpace() / innerHeight;
  VIEWS.composed = { az: shot.az, el: shot.el, dist: shot.distance / (lensScale() * Math.max(1, 0.85 / camera.aspect)),
    target: [shot.target[0] + Math.cos(a) * shift, shot.target[1] * exag, shot.target[2] + Math.sin(a) * shift] };
  if (floatOn) $('floatChk').click();
  setView('composed');
  if (setClock && !replay.active && !solarDial.active) setTime(shot.time, true);
  if (frameType === 'off') setFocus(shot.focus);
  framed = { index, key: shotKey };
  $('shotReason').textContent = `${shotName(shot)}：${shot.reason}`; $('shotReason').hidden = false;
  $('ownView').hidden = !ownView;   // 第一眼的自動鏡位沒有「我的視角」可回
  return shot;
}
// 只在按下放映時建立第二個 WebGL 場景。背景檢視器停止繪製，關閉後回原鏡頭。
let paperOpen=false;
async function playPaper() {
  if (paperOpen) return;
  const buttons=document.querySelectorAll('.paperPlay');
  const resume=()=>{
    paperOpen=false;
    for(const b of buttons) { b.disabled=false; b.textContent='紙上城市 · 藝術動畫'; }
    dirty=true;wakeFrame();
  };
  try {
    paperOpen=true;
    for(const b of buttons) { b.disabled=true; b.textContent='載入紙模型…'; }
    const {openPlayer}=await import('./kinetic-player.js');
    openPlayer({meta,half,surf,sea:SEA,clipRing,bldGeo,blds,water,roads,trees,landuse},resume);
  } catch(e) {
    resume();
    for(const b of buttons) b.textContent='載入失敗，點此重試';
    console.error(e);
  }
}
for(const button of document.querySelectorAll('.paperPlay'))button.onclick=playPaper;

// 作品模式保留一般模型；切片是一組獨立、可卸載的展示幾何。
let sculpture=null, slices=null, preArt=null, beforeBase=null, artMode='';
// 候選的陰影採用同一日期的日照，重選時不受上一張作品的時鐘影響。
let artSet, artKey;
function artCandidates() {
  const aspect=Math.max(.3,(innerWidth-dockSpace())/innerHeight);
  const key=[aspect,exag,camera.fov,solarDial.date].join();
  if (artKey!==key) {
    const input=shotInput(aspect,false);
    input.time=.4;
    input.sunAt=t=>solarDial.at((6+15*t)/24);
    artSet=composeShots(input);
    artKey=key;
  }
  return artSet;
}
const landInfo=()=>describeLand(profile,meta,blds);
function artInfo() {
  const {label,essay,coords,kind}=landInfo();
  const id=$('artBase').value;
  const minute=Math.round(tTimeTarget*1440)%1440;
  const time=solarDial.active ? solarDial.date+' '+[Math.floor(minute/60),minute%60].map(x=>String(x).padStart(2,'0')).join(':') : '';
  return {title:meta.title || label,kind,label,essay,coords,time,edition:editions[id]||'',mode:artMode,
    count:sculpture?slices.layers.length:0,step:sculpture?slices.step:0};
}
function artThumb() {
  renderMain();
  const c=document.createElement('canvas'), src=renderer.domElement;
  c.width=360; c.height=Math.min(480,Math.round(360*src.height/src.width));
  c.getContext('2d').drawImage(src,0,0,c.width,c.height);
  return c.toDataURL('image/jpeg',.8);
}
function setArtPalette(value) {
  if (districtPaint.palette===value) return;
  districtPaint.palette=value;
  paintDistrict(bldGeo,blds,districtPaint);
  dirty=true;
}
function rememberArt() {
  preArt ||= { ...currentView(), style:current.id, palette:districtPaint.palette, mode:exprMode,
    solar:solarDial.active && solarDial.date, weather:weather.mode(), glass:shellTarget>0,
    cloud:weather.uniforms.uCloud.value, replay:replay.active && [replayId,replay.date],
    frame:frameType, light:lightMode, focal, float:floatOn };
  $('artBack').hidden=false;
}
function returnArt() {
  const state=preArt;
  if (!state) return;
  setArtBase('off');
  artMode=''; artFramed=false; preArt=null; framed=null; ownView=null;
  if (solarDial.active && !state.solar) solarDial.switchMode(false);
  setStyle(state.style); setMode(state.mode); setArtPalette(state.palette);
  configureStudio(state.frame,state.light,state.focal);
  if (state.solar) solarDial.set(state.solar,Math.min(1439.999,state.time*1440));
  else setTime(state.time,true);
  if (state.replay) openReplay(...state.replay);
  else if (state.weather==='satellite') {
    weather.applySatelliteObservation({sceneCloudStrength:state.cloud},true);
    satStatus.hidden=false; satStatus.textContent='保留構圖前的雲影強度。'; syncCloudLight();
  } else setWeather(state.weather,true);
  setGlass(state.glass,true); setFocus(state.focus);
  if (state.float!==floatOn) $('floatChk').click();
  camera.position.fromArray(state.cam); controls.target.fromArray(state.cam,3); controls.update();
  $('artBack').hidden=$('ownView').hidden=$('shotReason').hidden=true;
  $('artCaption').textContent=''; dirty=true; wakeFrame();
}
function artwork(close=false) {
  rememberArt(); exitMovie(); closeSatellite(); if (replay.active) closeReplay();
  if (sculpture) setArtBase('off');
  configureStudio('off','sun',0);
  setStyle('city'); setMode('style'); setGlass(false,true); setWeather('clear',true);
  const land=landInfo(), date=solarDial.date;
  setArtPalette(land.palette);
  const choice=curate(artCandidates(),land,meta.center,date,close);
  if (!choice) { returnArt(); return null; }
  solarDial.set(date,choice.minute);
  applyShot(choice.shot,0,false);
  artMode=choice.shot.intent==='whole'?'whole':'detail'; artFramed=true;
  framed=null; $('shotReason').hidden=$('ownView').hidden=true;
  const info=artInfo();
  $('artCaption').textContent=[info.label,shotName(choice.shot),info.time.slice(-5),land.palette==='memory'?'暖褐':land.palette==='original'?'原色':'柔彩'].join(' · ');
  wakeFrame();
  return {...info,az:choice.shot.az,el:choice.shot.el};
}
function frameSpecimen() {
  const box=new THREE.Box3().setFromObject(sculpture), hull=[];
  for (const x of [box.min.x,box.max.x]) for (const y of [box.min.y,box.max.y])
    for (const z of [box.min.z,box.max.z]) hull.push(x,y,z);
  const centre=box.getCenter(new THREE.Vector3()).toArray();
  const az=profile.view.az, el=36;
  const view=fitWhole({hull,centre,half},az,el,camera.fov,Math.max(.3,(innerWidth-dockSpace())/innerHeight),.015);
  applyShot({az,el,target:[view.T[0],view.T[1]/exag,view.T[2]],distance:view.D,focus:'off',intent:'whole',reason:''},0,false);
  $('shotReason').hidden=$('ownView').hidden=true; framed=null; artFramed=true;
}
function setArtBase(id,spread,restore=false) {
  if (id!=='off' && !Object.hasOwn(editions,id)) return;
  spread=Number.isFinite(spread) ? Math.min(1,Math.max(0,spread)) : id==='float' ? .65 : id==='puzzle' ? .24 : .02;
  let next=null;
  if (id!=='off') {
    try {
      slices ||= sliceLand(half,(x,y)=>Math.max(SEA??-Infinity,sampleE(surf.E,half,surf.N,x,y)),clipRing);
      next=specimen(slices,id,spread);
    } catch (e) {
      $('artCaption').textContent='這個範圍無法切片，請試較大的範圍。';
      $('artBase').value=sculpture?.name||'off'; console.warn(e); return;
    }
    if (!sculpture) {
      if (!restore) rememberArt();
      beforeBase={...currentView(), solar:solarDial.active && solarDial.date, frame:frameType, light:lightMode, focal, float:floatOn};
      if (!restore) {
        exitMovie(); if (replay.active) closeReplay();
        configureStudio('off','sun',0);
        if (floatOn) $('floatChk').click();
        solarDial.set(solarDial.date, 9*60+15);
      }
    }
  }
  if (sculpture) {
    scene.remove(sculpture);
    const materials=new Set();
    for (const part of sculpture.children) { part.geometry.dispose(); materials.add(part.material); }
    for (const mat of materials) mat.dispose();
  }
  sculpture=next; model.visible=solid.visible=!next;
  $('artBase').value=id; $('artSpacing').hidden=!next;
  $('artGap').value=Math.round(spread*100);
  $('expStl').disabled=!!next;
  if (next) {
    next.name=id; scene.add(next); ground.position.y=-floorY;
    frameSpecimen();
    const note=slices.layers.length===1?'地勢平坦，保留單片':slices.layers.length+' 層 · 每層 '+slices.step.toFixed(1)+' m';
    $('artCaption').textContent=note+' · 垂直比例已調整'+(id==='strata'?' · 色帶僅為示意':'');
  } else if (beforeBase) {
    const s=beforeBase; beforeBase=null; ground.position.y=0;
    configureStudio(s.frame,s.light,s.focal);
    if (s.solar) solarDial.set(s.solar,Math.min(1439.999,s.time*1440));
    else { solarDial.switchMode(false); setTime(s.time,true); }
    if (s.float!==floatOn) $('floatChk').click();
    camera.position.fromArray(s.cam); controls.target.fromArray(s.cam,3); controls.update();
    setFocus(s.focus); $('artCaption').textContent=''; artFramed=false;
  }
  dirty=true; wakeFrame(); return artInfo();
}
$('artAuto').onclick=()=>artwork();
$('artDetail').onclick=()=>artwork(true);
$('artBack').onclick=returnArt;
$('artBase').onchange=e=>setArtBase(e.target.value);
$('artGap').onchange=e=>setArtBase($('artBase').value,+e.target.value/100);
controls.addEventListener('start',()=>{artFramed=false;});

// 一句話取景：離線查表，只從已檢查過遮擋的候選裡挑；讀不懂的部分寫出來，不硬湊。
function askShot(text) {
  let set = autoShots(), r = parseShotRequest(text, { ...set, sunAt: styleSun, sea: SEA });
  if (r.azimuth !== null || r.elevation !== null) {
    try { set = composeShots({ ...shotInput(Math.max(0.3, (innerWidth - dockSpace()) / innerHeight), replay.active), prefer: { az: r.azimuth, el: r.elevation } }); r = parseShotRequest(text, { ...set, sunAt: styleSun, sea: SEA }); } catch (error) { console.warn('一句話取景', error); }
  }
  if (!r.shot) return r;
  applyShot(r.shot, 0, true);
  framed = null;   // 指定過的畫面不隨視窗大小重選
  if (r.weather) setWeather(r.weather, true);
  $('shotReason').textContent = [`${shotName(r.shot)}：${r.shot.reason}`, ...r.notes].join(' ');
  return r;
}
function restoreOwnView() {
  if (!ownView) return;
  camera.position.fromArray(ownView.cam); controls.target.fromArray(ownView.cam, 3); controls.update();
  setTime(ownView.time, true); setFocus(ownView.focus);
  framed = null; ownView = null; dirty = true;
  $('ownView').hidden = $('shotReason').hidden = true;
}
controls.addEventListener('start', () => { if (framed || ownView) { framed = null; ownView = null; $('ownView').hidden = $('shotReason').hidden = true; } });
$('ownView').onclick = restoreOwnView;
$('askShot').onsubmit = e => { e.preventDefault(); if ($('askText').value.trim()) { askShot($('askText').value); wakeFrame(); } };
function listShots() {
  const group = $('autoShots'); if (!group || group.dataset.key === shotKey && shotSet) return;
  group.replaceChildren(...autoShots().shots.map((s, i) => new Option(shotName(s), `shot-${i}`)));
  group.dataset.key = shotKey;
}
$('composition').addEventListener('pointerdown', listShots); $('composition').addEventListener('focus', listShots);
// 拖拉視窗時不逐格重算（一次要 0.15–0.45 秒），停手後才依新畫幅重新取景。
let reframeTimer = null;
addEventListener('resize', () => { clearTimeout(reframeTimer);
  if (artFramed) reframeTimer=setTimeout(()=>{
    if (!artFramed) return;
    if (sculpture) frameSpecimen();
    else if (artMode) {
      const pick=curate(artCandidates(),landInfo(),meta.center,solarDial.date,artMode==='detail');
      if (pick) { applyShot(pick.shot,0,false); artFramed=true; framed=null; $('shotReason').hidden=$('ownView').hidden=true; }
    }
  },180);
  else if (framed) reframeTimer = setTimeout(() => { if (framed) { const own = ownView; frameShot(framed.index, false); ownView = own; $('ownView').hidden = !own; wakeFrame(); } }, 180); });

$('composition').onchange = e => {
  if (e.target.value.startsWith('shot-')) { frameShot(Number(e.target.value.slice(5))); e.target.value = ''; wakeFrame(); return; }
  if (e.target.value.startsWith('place-')) {
    const v=places.frame(Number(e.target.value.slice(6)));
    const [x,y,z]=v.target;
    VIEWS.place={az:152,el:32,dist:v.dist,target:[x,y*exag,z]};
    setView('place');
  } else bestView(e.target.value);
  e.target.value = '';
  wakeFrame();
};
$('resetViewBtn').onclick = () => { if (LAB.compose && !momentId && frameShot(0)) return; automatic ? bestView() : setView('float'); };
$('quickLook').onchange = e => {
  const id = e.target.value;
  setMode('style');
  setStyle(id === 'white' ? 'white' : id === 'sunset' ? 'warm' : 'city');
  setFocus(id === 'tilt' ? 'tilt' : 'off');
  setTime(solarDial.active ? (id==='night'?21:id==='sunset'?17:12)/24 : id === 'night' ? 0.96 : id === 'sunset' ? 0.74 : 0.40);
  bestView();
  e.target.value = '';
};

// 一鍵匯出：高畫質海報 PNG／3D 列印水密 STL／通用 3D GLB
const withExportBusy = (btn, fn) => async () => {
  const tagEl = btn.querySelector('.exp-tag');
  const orig = tagEl ? tagEl.textContent : btn.textContent;
  btn.disabled = true;
  if (tagEl) tagEl.textContent = '…'; else btn.textContent = '匯出中…';
  try {
    await fn();
    measure(({expPoster:'export_png',expStl:'export_stl',expGlb:'export_glb'})[btn.id]);
    if (tagEl) tagEl.textContent = '完成'; else btn.textContent = '已匯出';
    setTimeout(() => { if (tagEl) tagEl.textContent = orig; else btn.textContent = orig; btn.disabled = false; }, 1200);
  } catch (e) {
    console.warn('匯出失敗', e);
    if (tagEl) tagEl.textContent = '失敗'; else btn.textContent = '失敗';
    setTimeout(() => { if (tagEl) tagEl.textContent = orig; else btn.textContent = orig; btn.disabled = false; }, 1600);
  }
};
// 直接依裱框內的影像尺寸重繪。PNG 編碼前已複製像素，可立即還原互動畫布。
function savePoster() {
  const size = renderer.getSize(new THREE.Vector2());
  const aspect = camera.aspect;
  const ratio = renderer.getPixelRatio();
  let resized = false;
  let posterMeta = meta;
  if (portrait && VIEWS.landmark && controls.target.distanceTo(new THREE.Vector3(...VIEWS.landmark.target)) < 0.001) {
    const [lon,lat] = P_PROJ.inv(...(portraitSubject.lm_at ?? [portraitSubject.rect.cx,portraitSubject.rect.cy]));
    posterMeta = { ...meta, title: portraitSubject.lm_name, center: { lon, lat } };
  }
  try {
    return exportPosterPNG({
      canvas, meta: posterMeta, hasForest: $('forestChk').checked || $('mountainChk').checked, hasTrails: !!trails?.length, styleName: current.name, modeName: MODE_NAMES[exprMode] || '原色',
      timeLabel: replay.active ? stamp(replay.at(tTimeTarget).ms) : clockLabel(tTimeTarget), weatherName: replay.active ? `資料回放（${replay.slice.title}）` : WEATHER_NAMES[weather.mode()] || '晴朗',
      exag, isDark: !document.body.classList.contains('light'), shapeLabel: SHAPE_LABEL[clipKind] || '',
      renderSync: (w,h) => {
        if ((focusMode === 'lens' || frameType !== 'off') && Math.max(w,h) <= renderer.capabilities.maxTextureSize) {
          resized = true;
          renderer.setDrawingBufferSize(w,h,1);
          camera.aspect = w/h;
          camera.updateProjectionMatrix();
        } else if (ratio < displayDpr()) {
          resized = true;
          renderer.setDrawingBufferSize(size.x, size.y, displayDpr());
        }
        const reveal = farmReveal.value;
        farmReveal.value = 1;
        if (eased) fullDetail(true);
        try { renderMain(true); } finally { farmReveal.value = reveal; }
      },
    });
  } finally {
    if (resized) {
      renderer.setDrawingBufferSize(size.x,size.y,ratio);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    if (eased) fullDetail(false);
    if (resized || eased) renderMain();
  }
}
// 其他尺寸：以該尺寸重新取景並重繪一格，存檔後還原畫布。顯示卡給不出這麼大的畫布時，等比縮小並說明。
async function saveWork(id, { mark = true, coords = false, download = true } = {}) {
  const f = FORMATS.find(x => x.id === id);
  if (!f) throw new Error('沒有這個尺寸');
  const gl = renderer.getContext(), limit = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), 8192);
  const size = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio(), aspect = camera.aspect, spot = camera.position.clone(), near = camera.near, view = camera.view?.enabled ? { ...camera.view } : null;
  const out = document.createElement('canvas'), ctx = out.getContext('2d'), reveal = farmReveal.value;
  let k = Math.min(1, limit / Math.max(f.w, f.h)), w, h;
  try {
    for (let tries = 0; ; tries++) {
      w = Math.round(f.w * k); h = Math.round(f.h * k);
      renderer.setDrawingBufferSize(w, h, 1);
      if (gl.drawingBufferWidth >= w && gl.drawingBufferHeight >= h || tries > 2) break;
      k *= 0.75;   // 瀏覽器會默默給較小的畫布，要以實際大小為準
    }
    camera.aspect = w / h;
    camera.position.lerpVectors(controls.target, spot, widen(aspect, camera.aspect));
    if (f.lift) camera.setViewOffset(w, h, 0, -Math.round(h * f.lift), w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    farmReveal.value = 1;
    fullDetail(true);
    renderMain(true);
    out.width = w; out.height = h; ctx.drawImage(canvas, 0, 0, w, h);
  } finally {
    farmReveal.value = reveal;
    if (view) camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height); else camera.clearViewOffset();
    camera.position.copy(spot); camera.near = near; camera.aspect = aspect;
    renderer.setDrawingBufferSize(size.x, size.y, ratio); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    fullDetail(false); renderMain();
  }
  const when = replay.active ? stamp(replay.at(tTimeTarget).ms) : clockLabel(tTimeTarget), place = `${meta.center.lat.toFixed(4)}°N ${meta.center.lon.toFixed(4)}°E`;
  const source = credits({ hasForest: $('forestChk').checked || $('mountainChk').checked, hasTrails: !!trails?.length, extra: replay.active ? replay.slice.attribution : '' });
  if (mark) drawMark(ctx, w, h, { title: meta.title || '某處', sub: [coords ? place : '', when, 'SOMEWHERE・某處'].filter(Boolean).join('　'), dark: !document.body.classList.contains('light'), lift: f.lift });
  const blob = await new Promise((resolve, reject) => out.toBlob(b => b ? resolve(b) : reject(new Error('圖片編碼失敗')), 'image/png'));
  const bytes = writeText(new Uint8Array(await blob.arrayBuffer()), {
    Title: `${meta.title || '某處'}・${current.name}`, Source: source, Software: 'SOMEWHERE somewhere.itsmigu.com',
    Comment: replay.active ? `資料回放 ${when}；${replay.slice.title}` : `自由創作，畫面時刻 ${when}，天氣與光線為示意`,
    ...(coords ? { Location: place } : {}),
  });
  const check = inspect(bytes);
  if (check.w !== w || check.h !== h) throw new Error('輸出尺寸不符');
  if (download) triggerDownload(new Blob([bytes], { type: 'image/png' }), `${safeName(meta.title)}_${f.name}.png`);
  return { id, width: w, height: h, bytes: bytes.length, reduced: k < 1, text: check.text, data: download ? undefined : bytes };
}
$('expPoster').onclick = withExportBusy($('expPoster'), savePoster);
for (const b of document.querySelectorAll('[data-work]')) b.onclick = withExportBusy(b, async () => {
  const r = await saveWork(b.dataset.work, { mark: $('workMark').checked, coords: $('workCoords').checked });
  $('workNote').textContent = r.reduced ? `這台裝置畫不出完整尺寸，已改存 ${r.width}×${r.height}。` : `已存 ${r.width}×${r.height}，出處寫在檔案說明裡。`;
});
const syncWorkNote = () => { $('workCoords').disabled = !$('workMark').checked; $('workNote').textContent = '會寫進圖片：' + included({ title: meta.title || '某處', coords: $('workCoords').checked ? '到小數第 4 位（約 11 公尺）' : '', time: '畫面時刻', source: replay.active, mark: $('workMark').checked }).join('、'); };
$('workMark').onchange = $('workCoords').onchange = syncWorkNote; syncWorkNote();
$('expStl').onclick = withExportBusy($('expStl'), () => exportSTL({
  terrain, walls, buildings, waterMesh, exag, bottomY: wallBottom, half, clipRing, meta, targetSizeMm: 150,
}));
$('expGlb').onclick = withExportBusy($('expGlb'), () => sculpture ? exportSpecimen(sculpture,meta) : exportGLB({
  terrain, walls, buildings, waterMesh, waterWall, seaAlpha: seaOpacity.value, base: current.base ? base : null, exag, meta,
}));

// 按住 Ctrl / ⌘ / Shift 時顯示平移游標回饋；按 R 重設視角；方向鍵水平平移模型（輸入框內除外）
const syncPanCursor = (e) => canvas.classList.toggle('pan-ready', !!(e.ctrlKey || e.metaKey || e.shiftKey));
addEventListener('keydown', (e) => {
  syncPanCursor(e);
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'r' || e.key === 'R') { $('resetViewBtn').click(); return; }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    releaseCamera();
    releaseShowCamera();
    steer();
    const step = camera.position.distanceTo(controls.target) * 0.045;
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const delta = new THREE.Vector3();
    if (e.key === 'ArrowUp') delta.addScaledVector(fwd, step);
    if (e.key === 'ArrowDown') delta.addScaledVector(fwd, -step);
    if (e.key === 'ArrowRight') delta.addScaledVector(right, step);
    if (e.key === 'ArrowLeft') delta.addScaledVector(right, -step);
    controls.target.add(delta);
    camera.position.add(delta);
    controls.update();
    dirty = true;
  }
});
addEventListener('keyup', syncPanCursor);
addEventListener('blur', () => canvas.classList.remove('pan-ready'));

function updateQuality() {
  const next = economical();
  const label = next ? '節能' : eased ? '輕量' : '精緻';
  $('qualityLabel').textContent = quality.value === 'auto' ? '自動 · ' + label : label;
  $('qualityHint').textContent = next ? '限制畫面像素、陰影和動態更新頻率。'
    : eased ? '中距離少畫一些小零件，轉動較順。選「精緻」看完整細節；輸出圖片一律完整。' : '提高畫面與陰影解析度，耗電量較高。';
  if (next === lowPower) return;
  slowFrames = 0;
  finishGrowth(false);
  lowPower = next;
  setLandscape();
  crowdCache?.invalidate();
  disposePostTargets();
  if (shadowRig) { shadowRig.resize(shadowResolution(), 2048); applyLook(); }
  else {
    key.shadow.map?.dispose();
    key.shadow.map = null;
    key.shadow.mapSize.setScalar(shadowResolution());
  }
  currentDpr = displayDpr();
  renderer.setDrawingBufferSize(innerWidth, innerHeight, currentDpr);
  refreshTrees();
  dirty = true;
  wakeFrame();
}
quality.onchange = () => {
  hardDrags=0; ease(startLight());
  try { localStorage.setItem('diorama.quality', quality.value); } catch { /* 本次有效 */ }
  updateQuality();
};
updateQuality();
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  currentDpr = displayDpr();
  renderer.setDrawingBufferSize(innerWidth, innerHeight, currentDpr);
  dirty = true;
});
let lastCamZoomPct = -1;
function updateCamZoomText() {
  const el = $('camZoomText');
  if (!el) return;
  const baseDist = VIEWS.float.dist * lensScale() * Math.max(1, 0.85 / camera.aspect);
  const curDist = Math.max(0.05, camera.position.distanceTo(controls.target));
  const pct = Math.max(10, Math.round((baseDist / curDist) * 100));
  if (pct !== lastCamZoomPct) {
    lastCamZoomPct = pct;
    el.textContent = `縮放 ${pct}%`;
  }
}
let viewChanged=false, motionFrames=0, slowFrames=0, lastMotion=-Infinity, strained=0, hardDrags=0;
// 輕量細節：中景不畫立體零件、不另畫近看陰影。自動模式若從完整細節開始，連續兩次拖曳在解析度降到底後仍跟不上，也會在鏡頭停下後改用輕量。
function ease(on=true) {
  if (eased===on) return;
  eased=on; renderer.shadowMap.needsUpdate=true; updateQuality(); dirty=true; wakeFrame();
}
// 存圖不受輕量影響：暫時補上完整的零件與近看陰影，存完還原。
function fullDetail(on) {
  const d=camera.position.distanceTo(controls.target), near=d/exag;
  streetParts?.update(near,controls.target,!!LAB.parts && (on || !(eased && near>0.45)) && !opening && exprMode==='style');
  shadowRig?.focus(controls.target,on || !eased ? d : Infinity);
  renderer.shadowMap.needsUpdate=true; dirty=true;
}
let lastCrowdFrame=-Infinity, lastCrowdDraw=-Infinity;
let frameTimer, lastDraw = 0;
addEventListener('pagehide', event => {
  if (event.persisted) return;
  clearTimeout(frameTimer);
  clearTimeout(settleShadowTimer);
  satelliteRequest?.abort();
  farmWorker?.terminate();
  aoWorker?.terminate();
  disposePostTargets();
  wonders?.dispose();
  fireworks?.dispose();
  alive?.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
});
for (const event of ['pointerdown', 'input', 'change', 'keydown', 'click', 'wheel']) {
  addEventListener(event, wakeFrame, { capture: true, passive: true });
}
function wakeFrame() {
  if (frameTimer===undefined) return;
  clearTimeout(frameTimer);
  frameTimer=undefined;
  requestAnimationFrame(frame);
}
controls.addEventListener('change', () => {
  viewChanged=true;
  dirty=true;
  wakeFrame();
  if (!crowdMode) updateCamZoomText();
});
// 放手時結算這次拖曳是否跟不上。不等鏡頭停穩：慢的裝置慣性會滑行好幾秒，連續兩次會被算成一次。
controls.addEventListener('end', () => { if (strained>=8) hardDrags++; strained=0; });

// 連續移動期間才觀察幀距，避免每次操作都重建 Retina 畫布與離屏紋理。
// 慢幀累積達門檻才降一級，待鏡位穩定再恢復，避免來回切換。
function updateResolution(now) {
  const gap=now-lastMotion;
  // 縮放折返處可能好幾幀才觸發一次 change。用實際 RAF 間隔判斷掉幀。
  const frameTime=now-lastCrowdFrame;
  lastCrowdFrame=now;
  if (viewChanged) {
    if (gap>350) motionFrames=slowFrames=0;
    if (!motionFrames) { /* 第一幀的間隔含靜止時間，不列入判斷 */ }
    else if (slowFrames<6) slowFrames=Math.max(0,slowFrames+(frameTime>22 ? 1 : -1));
    else if (LAB.lod && slowFrames<12) {
      // 降過一級仍然掉幀才再降一級；同樣要連續六幀，鏡頭停下就一起恢復。
      slowFrames=Math.max(6,slowFrames+(frameTime>26 ? 1 : -1));
    } else if (LAB.lod) strained=Math.max(0,strained+(frameTime>26 ? 1 : -1));
    motionFrames++;
    lastMotion=now;
  } else if (gap>220) {
    motionFrames=slowFrames=0;
    if (hardDrags>=2 && quality.value==='auto' && !lowPower) ease();
  }
  const maxDpr = displayDpr();
  // 節能裝置的 DPR 上限是 1.25，也要能在連續掉幀時降載。
  // 鏡頭穩定 220 ms 後恢復原解析度，幾何、貼圖和匯出均不降級。
  const ratio = slowFrames >= 6 && (lowPower || maxDpr > 1.4)
    ? maxDpr * (slowFrames >= 12 ? 0.7 : lowPower ? 0.8 : 0.84) : maxDpr;
  if (currentDpr===ratio) return;
  currentDpr=ratio;
  renderer.setPixelRatio(ratio);
  dirty=true;
}

// 看平均速度而不是連續幾幀：每秒 40 幀時快慢幀交錯，連續計數會互相抵銷。
// 鏡頭停下才恢復，否則變快又打開、變慢又關掉，邊緣會一直閃。
function updateEdges(now) {
  const frameTime = Math.min(34, now - paceTick);
  paceTick = now;
  if (viewChanged) {
    if (now - paceMotion > 350) motionPace = 16;   // 第一幀的間隔含靜止時間
    else motionPace += (frameTime - motionPace) * 0.12;
    if (motionPace > 21 && duskGlow && focusMode === 'off' && !crowdMode) plainEdges = true;
    paceMotion = now;
  } else if (plainEdges && now - paceMotion > 220) { plainEdges = false; dirty = true; }
}

// ---------- 主迴圈：靜止時零重繪；動態 DPR 保護流暢度 ----------
let dirty = true;
let frames = 0;
let perfRec = null;
function frame(now) {
  if (paperOpen) {frameTimer=null;return;}
  if (document.hidden) {
    document.addEventListener('visibilitychange', () => requestAnimationFrame(frame), { once: true });
    return;
  }
  if (lowPower && !viewChanged && !perfRec && (!dirty || tTime !== tTimeTarget) && now - lastDraw < 1000 / 30 - 1) {
    requestAnimationFrame(frame);
    return;
  }
  // 固定鏡位時配合人車時鐘休眠，預留一個螢幕更新週期。拖曳或編輯立即喚醒。
  const resting = crowdCache && !dirty && !viewChanged && !crowdChanged && !perfRec &&
    now-lastMotion>350 && !controls.autoRotate && !floatOn && !railOn && !rippleAnim &&
    weather.mode()==='clear' && tTime===tTimeTarget && shellK===shellTarget;
  // 同時開啟多個動態圖層仍共用一次繪製。操作與轉場保持原本更新頻率。
  if (!crowdMode && !perfRec && !dirty && !viewChanged && !controls.autoRotate &&
      !rippleAnim && !motionFrames && tTime===tTimeTarget && shellK===shellTarget &&
      now-lastDraw < 1000/(lowPower ? 20 : 30)-1) {
    requestAnimationFrame(frame);
    return;
  }
  if (resting) {
    const wait=Math.min(100,updateMoment.nextDraw()-now-17);
    if (wait>5) {
      frameTimer=setTimeout(wakeFrame,wait);
      return;
    }
  }
  // 一般場景連續靜止後改為低頻檢查，控制項與鏡頭輸入可立即喚醒。
  if (!crowdMode && !dirty && !perfRec && now - lastDraw > 350) {
    frameTimer = setTimeout(wakeFrame, 200);
  } else requestAnimationFrame(frame);
  if (perfRec) { perfRec.t.push(now); perfRec.step?.(now); dirty = true; }
  if (tTime !== tTimeTarget) {
    // 節能模式約每秒 30 幀，依經過時間補足插值，維持與 60 幀相同的轉場時長。
    const blend = lowPower ? 1 - 0.86 ** Math.min(3, Math.max(1, (now - lastDraw) * 0.06)) : 0.14;
    tTime += (tTimeTarget - tTime) * blend;
    if (Math.abs(tTime - tTimeTarget) < 1e-3) tTime = tTimeTarget;
    applyLook(tTime !== tTimeTarget);
  }
  if (Math.abs(shellK - shellTarget) > 1e-3) {
    shellK += (shellTarget - shellK) * 0.12;
    if (Math.abs(shellK - shellTarget) < 5e-3) shellK = shellTarget;
    applyShell();
  }
  if (rippleAnim) {
    const k = Math.min(1, (now - rippleAnim.startMs) / rippleAnim.durMs);
    const ease = 1 - Math.pow(1 - k, 3);
    const curR = ease * homeRadiusM;
    exprUniforms.uRippleMaxR.value = homeRadiusM;
    exprUniforms.uRippleR.value = curR;
    syncHomeRingWave(curR, k < 1);
    if (k >= 1) {
      rippleAnim = null;
      exprUniforms.uRippleR.value = homeRadiusM;
      syncHomeRingWave(homeRadiusM, false);
    }
    dirty = true;
  }
  const cityRunning=cityMotion.checked && filmFrame===null;
  const playLabel=cityRunning?'暫停':'播放';
  if ($('filmPlay').textContent!==playLabel) {
    $('filmPlay').textContent=playLabel;
    if (movie?.active) movie.refreshTime();
  }
  const continuous = opening || movie?.active || directing() || cityLayers.size || transitLayer?.moving() ||
    walkers?.visible || breezeEnabled() || (airLook && !lowPower && !reduceMotion && !momentId);
  const advancing=cityRunning && (continuous || (lifeEnabled() && alive !== null));
  if (advancing) tickCity(now,nightAmount(tTime));
  else {
    lastCityTick=null;
    if (dirty && !opening) for (const layer of cityLayers) layer.seek(cityTime,nightAmount(tTime));
  }
  const nightK = nightAmount(tTime);
  const wPrevC = weather.uniforms.uCloud.value, wPrevR = weather.uniforms.uRain.value, wPrevS = snowState.k;
  const weatherAnim = weather.update(now, exag, nightK, exprUniforms.uSunDir.value, reduceMotion?0:cityTime);
  if (snowState.k !== wPrevS) applyLook(true);   // 積雪時太陽跟著壓低，影子要重算
  else if (weather.uniforms.uCloud.value !== wPrevC || weather.uniforms.uRain.value !== wPrevR) {
    applyLook(false, true);
  }
  const tSec = now * 0.001;
  let overlayAnim = updateMoment?.(now, viewChanged || crowdChanged) ?? false;
  if (fireworks?.update(now)) overlayAnim=true;
  if (wonders?.update(now)) overlayAnim=true;
  if (advancing && (continuous || alive?.active(cityTime,nightK,Math.max(weather.uniforms.uRain.value,snowState.k)))) overlayAnim=true;
  else if (dirty) transitLayer?.animate(cityTime,nightK,cityPower.value);
  const crossing=transitLayer?.crossings;
  if (crossing) {
    const distance=camera.position.distanceTo(controls.target);
    const pixels=1.75*S*exag*canvas.clientHeight/(2*distance*Math.tan(camera.fov*Math.PI/360));
    crossing.group.visible=!lowPower && $('walkChk').checked && $('roadChk').checked &&
      exprMode==='style' && pixels>=1.6;
    if (crossing.group.visible) {
      for (const part of crossing.group.children) part.material.opacity=sstep(1.6,3,pixels);
      crossing.update(cityTime);
    }
  }
  if (walkers?.children.length && $('walkChk').checked) {
    walkers.visible = camera.position.distanceTo(controls.target) < 1.35*exag && exprMode === 'style';
    if (walkers.visible && (dirty || (cityRunning && tSec-walkTime >= 1/(lowPower ? 12 : 20)))) {
      walkTime = tSec;
      walkers.userData.update(cityTime,true);
      overlayAnim = true;
    }
  }
  if (coastal?.group.visible) {
    const { turbines, towers, cages } = coastal.counts;
    const rate = turbines || (towers && nightK > 0.02) ? 24 : cages ? 12 : 0;
    if ($('coastMotion').checked && rate && tSec - coastTime >= 1 / rate) {
      coastTime = tSec;
      overlayAnim = true;
    }
    if (dirty || overlayAnim) coastal.update(coastTime, nightK);
  }
  if (farmEnabled.value && detailPools.length && $('pondMotion').checked && tSec - pondTime.value >= 1 / (lowPower ? 12 : 24)) {
    pondTime.value = tSec;
    overlayAnim = true;
  }
  if (mist?.visible && !reduceMotion && camera.position.distanceTo(controls.target)>0.16 && tSec-mistClock.value >= 1/10) {
    mistClock.value=tSec;
    overlayAnim=true;
  }
  if (farmEnabled.value && farmReveal.value < 1) {
    const k = THREE.MathUtils.clamp((now - farmStart) / 1050, 0, 1);
    farmReveal.value = k*k*(3 - 2*k);
    overlayAnim = true;
  }
  if (festive?.group.visible) {
    if (!reduceMotion && tSec - festiveTime >= 1 / (lowPower ? 10 : 20)) { festiveTime = tSec; overlayAnim = true; }
    if (dirty || overlayAnim) festive.update(festiveTime, camera.position.distanceTo(controls.target), nightK, cityPower.value);
  }
  if (swell && $('seaMotion').checked && seaOpacity.value > 0 && tSec - seaClock.value >= 1 / 24) {
    seaClock.value = tSec;
    overlayAnim = true;
  }
  if (railOn && railOverlay?.group?.visible) {
    railOverlay.uniforms.uNight.value = nightK;
    railOverlay.uniforms.uTime.value = tSec;
    overlayAnim = true;
  }
  if (trafficOn && trafficOverlay.group.visible && (!momentId || overlayAnim)) {
    trafficOverlay.uniforms.uNight.value = nightK;
    trafficOverlay.uniforms.uTime.value = crowdMode ? updateMoment.clock : dayFilm.checked ? cityTime : tSec;
    overlayAnim = true;
  }
  // 統一全風格浮動效果：任何風格開啟「浮動」皆會柔和懸浮上下律動
  if (sculpture) ground.position.y=-floorY;
  const bob = !sculpture && floatOn && frameType === 'off';
  if (bob) {
    const wave = 0.022 * Math.sin((now / 8500) * Math.PI * 2);
    if (current.floor.shadowOnly) {
      model.position.y = solid.position.y = 0;
      ground.position.y = wave;
    } else {
      ground.position.y = 0;
      model.position.y = solid.position.y = 0.045 + wave;
    }
  }
  if (opening) {
    const progress=opening.setTime(openingSeconds);
    seatCity(Math.min(1,progress/.19));
    groundUniforms.uPaving.value=sstep(.08,.53,progress);
    groundUniforms.uDistrictAO.value=sstep(.26,.7,progress);
    trafficOverlay.group.visible=false;
    if (walkers) walkers.visible=false;
    if (advancing || dirty) renderer.shadowMap.needsUpdate=true;
  }
  if (places) places.setProgress(opening ? openingSeconds/opening.duration : 1,nightK);
  let moved = !resting && controls.update();
  if (moved || steering) {
    if (keepAbove(now)) moved = true;
    else if (!moved && !dragging) steering = false;
  }
  if (!perfRec) { updateResolution(now); updateEdges(now); }
  viewChanged=false;
  if (!dirty && !crowdChanged && !moved && !controls.autoRotate && !bob && !weatherAnim && !overlayAnim) return;
  const closePonds = farmEnabled.value && detailPools.length > 0 && camera.position.distanceTo(controls.target) < 2.4;
  if (closePonds && !pondDetails) {
    pondDetails = farmDetails(surf, detailPools, farmMap.value.image, groundTex.userData.image, lowPower, pondTime, windowUniforms.uNight, picker2D);
    model.add(pondDetails);
  }
  if (pondDetails) {
    pondDetails.visible = closePonds;
    if (closePonds) pondDetails.userData.update?.();
  }
  const closeRice = farmEnabled.value && hasFields && growing() && camera.position.distanceTo(controls.target) < 0.46;
  if (closeRice && !riceMesh) {
    riceMesh = riceClumps(surf, farmMap.value.image, groundTex.userData.image, { ...rice, uNight: windowUniforms.uNight }, lowPower);
    model.add(riceMesh);
  }
  if (riceMesh) {
    riceMesh.visible = closeRice;
    if (closeRice) riceMesh.userData.place(controls.target);
  }
  const streetDist = camera.position.distanceTo(controls.target) / exag;
  transitLayer?.update(streetDist,nightK*cityPower.value,signGain());
  if (!facades && current.id === 'city' && streetDist < 1.65 && blds.length) {
    const district = districtDetails(blds, surf, null, clipRing, lowPower);
    facades = new THREE.Mesh(district.geometry, buildings.material);
    facades.name = 'facades';
    facades.receiveShadow = true;
    model.add(facades);
  }
  if (LAB.parts && streetPlan && !streetParts && streetDist < 1.5 && exprMode === 'style') {
    streetParts = vernacularLayer(placeParts({ blds, tops: roofZ, info: streetPlan.info, tanks: feats?.tanks, inside: insideBlock, picker: picker2D }), { night: windowUniforms.uNight, boardNight:study ? boardNight : undefined, signClock, lowPower, simplify: () => LAB.lod });
    streetParts.restyle(current);
    model.add(streetParts.group);
    // 屋頂的鐵皮屋夠大，兩張陰影圖都畫；其餘小構件只進細緻陰影。
    if (shadowRig?.light) for (const { mesh } of streetParts.parts) if (mesh.name !== 'shed' && mesh.name !== 'stair') fineShadowOnly(mesh, key.shadow.camera, () => LAB.lean);
  }
  if (streetParts?.update(streetDist, controls.target, !!LAB.parts && !(eased && streetDist > 0.45) && !opening && exprMode === 'style')) renderer.shadowMap.needsUpdate = true;
  if (!places?.airfield && (facades || transitLayer) && (!resting || dirty)) {
    const dist = camera.position.distanceTo(controls.target);
    const near = Math.min(0.02, dist * 0.038);
    if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
  }
  if (facades && (!resting || dirty)) {
    const dist = camera.position.distanceTo(controls.target);
    facades.visible = !opening && (tower101 ? dist < 2.9 * exag : current.id === 'city' && exprMode === 'style' && streetDist < 1.8);
    const active = exprMode === 'style' && detailLayers.get(detailStyle());
    if (dirty) {
      $('shopView').hidden = $('blockView').hidden = !active || !sites.blocks.length;
      $('roofView').hidden = !active || !sites.roofs.length;
    }
    for (const layer of detailLayers.values()) {
      if (!layer) continue;
      layer.visible = layer === active && dist < 1.65 * exag;
      if (layer.visible) layer.userData.update(dist / exag, controls.target);
    }
  }
  treeInst.userData.update(opening ? Infinity : camera.position.distanceTo(controls.target), controls.target);
  if (crowdMode && !perfRec) {
    // 120 Hz 下合併緊鄰的相機更新。保留 dirty，最後一次操作仍會畫出。
    if (motionFrames>=3 && now-lastCrowdDraw<10) { dirty=true; return; }
    lastCrowdDraw=now;
  }
  if (dirty || moved || weatherAnim || (crowdChanged && crowdCache?.stats.far)) crowdCache?.invalidate();
  crowdChanged=false;
  dirty = false;
  const c0 = performance.now();
  if (shadowRig?.focus(controls.target, eased ? Infinity : camera.position.distanceTo(controls.target))) shadowRig.only();
  renderMain(false, resting && overlayAnim && !weatherAnim);
  shadowRig?.settle();
  drawPlaceLabels?.(camera, model);
  lastDraw = now;
  if (perfRec) perfRec.cpu.push(performance.now() - c0);
  frames++;
}

// ---------- 截圖／自動化 API ----------
function snapshot() {
  const cameraValues = [...camera.position.toArray(), ...controls.target.toArray()].map(n => +n.toFixed(6));
  const params = new URLSearchParams({
    v:'1', land:landscapeMode.value, labels:+$('landscapeLabels').checked, cam:cameraValues.join(','), time:tTimeTarget, exag, weather:weather.mode()==='satellite' ? manualWeather : replay.active ? beforeReplay : weather.mode(),
    dof:focusMode, glass:+$('glass').checked, studio:frameType, lens:focal, light:lightMode,
    layers:shareLayers.filter(id => $(id).checked).join(','), cars:carPick,
  });
  for (const id of ['seaClear','seaScale','riceStage','farmMode']) params.set(id,$(id).value);
  if (weather.mode()==='satellite') params.set('cloud',weather.uniforms.uCloud.value.toFixed(3));
  if (artMode) params.set('edition',artMode);
  if (sculpture) { params.set('artbase',sculpture.name); params.set('spread',$('artGap').value); }
  if (districtPaint.palette) params.set('palette',districtPaint.palette);
  if (solarDial.active) params.set('solar',solarDial.date);
  if (replay.active) params.set('replay',`${replayId}@${replay.date}`);
  return params.toString();
}
function restoreShot() {
  if (solarDial.valid(shot.get('solar'))) solarDial.set(shot.get('solar'),Math.min(1439.999,tTimeTarget*1440));
  const strength = Number(shot.get('cloud'));
  if (strength >= .08 && strength <= .8) {
    manualWeather = weather.mode();
    weather.applySatelliteObservation({sceneCloudStrength:strength},true);
    satStatus.hidden = false;
    satStatus.textContent = '沿用分享畫面的雲影強度。勾選衛星雲圖可更新。';
    syncCloudLight();
  }
  const [slice, sliceDate] = (shot.get('replay') || '').split('@');
  if (SLICES.includes(slice)) openReplay(slice, sliceDate);
  for (const id of ['riceStage','farmMode']) {
    if ([...$(id).options].some(o => o.value === shot.get(id))) $(id).value = shot.get(id);
  }
  if (SEA !== null) for (const id of ['seaClear','seaScale']) {
    const input = $(id), n = Number(shot.get(id));
    if (shot.has(id) && n >= +input.min && n <= +input.max) {
      input.value = n;
      if (id === 'seaScale') input.onchange(); else input.oninput();
    }
  }
  const enabled = new Set((shot.get('layers') || '').split(','));
  if (shot.has('layers')) for (const id of shareLayers) {
    const input = $(id);
    if (id === 'riceWind') input.checked = enabled.has(id);
    else if (input.checked !== enabled.has(id) && !input.disabled) input.click();
  }
  if (['original','memory','natural'].includes(shot.get('palette'))) setArtPalette(shot.get('palette'));
  if (['whole','detail'].includes(shot.get('edition'))) artMode=shot.get('edition');
  if (Object.hasOwn(editions,shot.get('artbase'))) setArtBase(shot.get('artbase'),+shot.get('spread')/100,true);
  const cam = shot.get('cam')?.split(',').map(Number);
  if (cam?.length === 6 && cam.every(n => Number.isFinite(n) && Math.abs(n) <= 80) &&
      Math.hypot(...cam.slice(3)) <= controls.maxTargetRadius + .001) {
    camera.position.fromArray(cam);
    controls.target.fromArray(cam,3);
    controls.update();
    dirty = true;
  }
}
window.__diorama = {
  setSolar: (date,minute) => { exitMovie(); solarDial.set(date,minute); },
  solar: () => solarDial.active && {date:solarDial.date,minute:tTime*1440,...solarDial.at(tTime)},
  snapshot,
  transit: () => transitLayer?.counts,
  bursts: () => fireworks?.queue.length,
  opening: () => opening ? openingSeconds : null,
  movie: () => movie && {active:movie.active,time:movie.time,duration:movie.length},
  places: () => places?.state(),
  fireQueue: () => fireworks?.queue,
  crossing: () => transitLayer?.crossings?.plan,
  camera: () => [...camera.position.toArray(),...controls.target.toArray()],
  setCityFrame, attachCityLayer,
  cityTime: () => cityTime,
  lightingStudy: study ? (enabled=studyOn.value) => {
    studyOn.value=!!enabled;
    signClock.uUseShops.value=!!enabled && current.id==='city' && exprMode==='style';
    transitLayer?.update(camera.position.distanceTo(controls.target)/exag,nightAmount(tTime)*cityPower.value,signGain());
    dirty=true;
    return {...bldGeo.userData.litArcades, intercepted:studyPools.value.userData.intercepted,
      outlets:shopMap.value.userData.sources, pools:studyPools.value.userData.counts,
      width:studyPools.value.image.width, reduced:studyPools.value.userData.reduced, fallback:lightPlan.fallback.length};
  } : undefined,
  lighting: () => lightPlan && ({source:feats.lamps?.length || 0, fixtures:lightPlan.fixtures.length,
    fills:lightPlan.fills.length, walks:lightPlan.fills.filter(p=>p[2]==='walk').length}),
  life: () => alive && { route:alive.route, site:alive.site, visible:alive.group.children.filter(m=>m.visible && alive.group.visible).map(m=>m.name) },
  landscape: () => landscapeLayer?.counts || {},
  // 巡檢才取樣，避免透視、動畫與光影被誤判成地物變化。北在上，格心取樣。
  surfaceMask: (n=160, baseOnly=false) => {
    if (!Number.isInteger(n) || n<1 || n>512) throw new RangeError('grid size');
    const farm = !baseOnly && farmEnabled.value && farmMap.value?.image;
    const mask = new Uint8Array(n*n);
    for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
      const u=(i+.5)/n, v=(j+.5)/n;
      const k=Math.round(v*surf.N)*surf.M+Math.round(u*surf.N);
      const f=farm && (Math.floor((1-v)*farm.height)*farm.width+Math.floor(u*farm.width))*4;
      mask[j*n+i]=Number.isFinite(surf.WL[k]) || (farm && farm.data[f+2]>=140) ? 80 :
        farm && farm.data[f]>=74 ? 40 : 1;
    }
    return Array.from(mask);
  },
  ready: false,
  settled: false,
  setStyle: (id) => (setStyle(id), 'ok'),
  style: () => current.id,
  setPalette: (palette) => {
    districtPaint.palette = palette;
    paintDistrict(bldGeo, blds, districtPaint);
    dirty = true;
    wakeFrame();
  },
  setMode: (m) => (setMode(m), 'ok'),
  setMonoColor: (hex) => { monoHex = hex; exprUniforms.uMonoColor.value.set(hex); setMode('mono'); return 'ok'; },
  setHome: (lat, lon, r = 600, anim = false) => {
    homeRadiusM = r;
    const [x, y] = P_PROJ.fwd(lon, lat);
    const bid = picker2D.pick(x, y, 120);
    setMode('home');
    if (bid >= 0) setHomeBuilding(bid, anim);
    return bid;
  },
  setHomeBid: (bid, r = 600, anim = false) => { homeRadiusM = r; setMode('home'); setHomeBuilding(bid, anim); return bid; },
  setPoiPins: (on) => { poiPinsOn = !!on; rebuildPoiPins(); if (exprMode === 'poi') renderModeBar(); return 'ok'; },
  setPoiCats: (list) => { for (const c of POI_CATEGORIES) poiActive[c.id] = list.includes(c.id); refreshPoiTexture(); rebuildPoiPins(); renderModeBar(); return 'ok'; },
  setLandmarkColor: (on) => { landmarkChoice = !!on; syncLandmarkColor(); return 'ok'; },
  setDof: (on) => { setFocus(on ? 'lens' : 'off'); return 'ok'; },
  setWeather: (w, instant = true) => { closeSatellite(); setWeather(w, instant); weather.update(performance.now(), exag, windowUniforms.uNight.value, exprUniforms.uSunDir.value, reduceMotion?0:cityTime); applyLook(false); return 'ok'; },
  setFestive: async (on) => { $('festiveChk').checked = !!on; await syncFestive(); return 'ok'; },
  festive: () => festive && { tree: festive.tree, counts: festive.counts },
  setNight: (on, instant = true) => (setNight(on, instant), 'ok'),
  setTime: (T, instant = true) => (setTime(T, instant), 'ok'),
  setGlass: (on, instant = true) => (setGlass(on, instant), 'ok'),
  setFloat: (on) => ((floatOn = !!on), ($('floatChk').checked = floatOn), (!floatOn && (model.position.y = solid.position.y = ground.position.y = 0)), (dirty = true), 'ok'),
  setRail,
  setTraffic: (on) => { trafficPreference = !!on; syncTraffic(); return trafficOverlay.count; },
  setHeightMode: (rampId = 'skyline', minM = 0) => { heightRampId = rampId; heightMinM = minM; setMode('height'); return 'ok'; },
  exportPoster: savePoster, saveWork, workFormats: FORMATS,
  exportSTL: (mm = 150) => exportSTL({ terrain, walls, buildings, waterMesh, exag, bottomY: wallBottom, half, clipRing, meta, targetSizeMm: mm }),
  exportGLB: () => exportGLB({ terrain, walls, buildings, waterMesh, waterWall, seaAlpha: seaOpacity.value, base: current.base ? base : null, exag, meta }),
  setExag: (v) => { exag = Math.min(3, Math.max(1, +v || 1)); $('exag').value = exag; layout(); rebakeAO(); return exag; },
  setView: (v = 'hero') => (setView(v), 'ok'),
  setStudio: configureStudio, standView, landmarkView,
  setCamera: (az, el, dist, target = [0, 0.06, 0]) => ((VIEWS._c = { az, el, dist, target }), setView('_c'), 'ok'),
  // 鏡頭與旋轉中心離地幾公尺；在模型範圍外時鏡頭回傳 null。
  clearance: () => {
    const m = S * model.scale.x, at = p => { const h = camFloor.height(p.x, p.z); return Number.isFinite(h) ? +((p.y - h) / m).toFixed(1) : null; };
    return { camera: at(camera.position), target: at(controls.target), distance: +(camera.position.distanceTo(controls.target) / m).toFixed(0) };
  },
  clean: (on = true) => (document.body.classList.toggle('clean', on), 'ok'),
  frames: () => frames,
  poiCounts: () => ({ ...poiCounts }),
  edges: () => ({ plain: plainEdges, samples: rtScene?.samples ?? null, pace: motionPace, dpr: currentDpr }),
  _dbg: () => ({ roofReview, THREE, renderer, scene, camera, terrain, buildings, treeInst, walls, waterMesh, key, model, solid, ground, blds }),
  perf: (opt) => perfRun(opt).then((r) => JSON.stringify(r)),
  // 供外層 app.js 擷取縮圖前同步繪製一格（搭配 preserveDrawingBuffer: false）
  renderSync: () => { renderMain(); },
  ease, eased: () => eased,
  renderNow: () => { shadowRig?.focus(controls.target, eased ? Infinity : camera.position.distanceTo(controls.target)); renderer.shadowMap.needsUpdate = true; renderMain(); return frames++; },
  artwork, artInfo, artThumb, setArtBase, returnArt,
  compose: () => ({ shots: autoShots().shots, fallback: autoShots().fallback, framed, own: !!ownView, ms: autoShots().ms }), frameShot, restoreOwnView, askShot,
  openReplay, closeReplay, replay: () => replay.active ? { id: replayId, date: replay.date, ...replay.at(tTime), wind_uniform: [...windDir.value.toArray(), windAmp.value], sea_uniform: seaWind.value.toArray(), cloud_uniform: weather.uniforms.uCloud.value, rain_uniform: weather.uniforms.uRain.value } : { wind_uniform: [...windDir.value.toArray(), windAmp.value], sea_uniform: seaWind.value.toArray(), cloud_uniform: weather.uniforms.uCloud.value, rain_uniform: weather.uniforms.uRain.value },
  lab: (values) => { if (values) { Object.assign(LAB, values); applyLook(); } return { ...LAB, shadowRig: shadowRig?.state, roofs: lowRoofs, street: streetPlan && { ...streetPlan.counts, skipped: streetPlan.skipped }, parts: streetParts?.stats }; },
  bench: (n = 10) => {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) renderMain();
    const t1 = performance.now();
    renderer.shadowMap.needsUpdate = true; renderMain();
    const t2 = performance.now();
    return JSON.stringify({ ms_per_frame: +((t1 - t0) / n).toFixed(1), ms_with_shadow: +(t2 - t1).toFixed(1),
      triangles: renderer.info.render.triangles, calls: renderer.info.render.calls });
  },
};

// ---------- 效能量測 ----------
const T_BUILT = performance.now();
let T_READY = null;
function frameStats(t, cpu) {
  const d = []; for (let i = 1; i < t.length; i++) d.push(t[i] - t[i - 1]);
  const s = [...d].sort((a, b) => a - b);
  const avg = d.reduce((a, b) => a + b, 0) / d.length;
  const worst1 = s.slice(Math.floor(s.length * 0.99)), low1 = worst1.reduce((a, b) => a + b, 0) / worst1.length;
  const cs = [...cpu].sort((a, b) => a - b);
  return { frames: d.length, fps_avg: +(1000 / avg).toFixed(1), fps_1pct_low: +(1000 / low1).toFixed(1),
    ms_avg: +avg.toFixed(2), ms_p99: +s[Math.floor(s.length * 0.99)].toFixed(2), ms_max: +s[s.length - 1].toFixed(2),
    cpu_render_ms_avg: +(cpu.reduce((a, b) => a + b, 0) / cpu.length).toFixed(2), cpu_render_ms_p99: +cs[Math.floor(cs.length * 0.99)].toFixed(2) };
}
function record(ms, step) {
  return new Promise((done) => {
    let t0 = null;
    perfRec = { t: [], cpu: [], step: (now) => { t0 ??= now; if (now - t0 >= ms) { const r = perfRec; perfRec = null; done(frameStats(r.t, r.cpu)); } else step?.((now - t0) / ms); } };
  });
}
function gpuMemoryMB() {
  let geo = 0, tex = 0; const seenG = new Set(), seenT = new Set();
  scene.traverse((o) => {
    const g = o.geometry; if (g && !seenG.has(g)) { seenG.add(g); for (const a of Object.values(g.attributes)) geo += a.array.byteLength; if (g.index) geo += g.index.array.byteLength;
      if (o.isInstancedMesh) geo += o.instanceMatrix.array.byteLength + (o.instanceColor?.array.byteLength || 0); }
    for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v?.isTexture && !seenT.has(v)) { seenT.add(v);
      const im = v.image; if (im?.width) tex += im.width * im.height * 4 * (v.generateMipmaps !== false ? 1.33 : 1); }
  });
  const rt = floorShadowBuilt ? BAKE_N * BAKE_N * (3 * 2 + 4) : 0;
  const sm = key.shadow.mapSize.x * key.shadow.mapSize.y * 4;
  const px = renderer.domElement.width * renderer.domElement.height;
  // preserveDrawingBuffer=false：不保留額外複本緩衝
  const fb = px * 4 * (renderer.getContext().getContextAttributes().antialias ? 4 : 1) + px * 4;
  const MB = (b) => +(b / 1048576).toFixed(1);
  return { geometry: MB(geo), textures: MB(tex), bake_targets: MB(rt), shadow_map: MB(sm), framebuffer: MB(fb), total: MB(geo + tex + rt + sm + fb) };
}
async function perfRun({ orbitMs = 10000, sliderMs = 4000, dpr = null } = {}) {
  const dpr0 = renderer.getPixelRatio();
  if (dpr) { currentDpr = dpr; renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight); }
  const info = renderer.info;
  const v = VIEWS.float, el = THREE.MathUtils.degToRad(v.el), az0 = THREE.MathUtils.degToRad(v.az);
  setView('float');
  await record(500);
  info.reset(); info.autoReset = false;
  const orbit = await record(orbitMs, (k) => {
    const az = az0 + k * Math.PI / 2, d = v.dist;
    camera.position.set(v.target[0] + d * Math.cos(el) * Math.sin(az), v.target[1] + d * Math.sin(el), v.target[2] - d * Math.cos(el) * Math.cos(az));
    camera.lookAt(...v.target);
  });
  const gl = renderer.getContext(), px = new Uint8Array(4);
  const finish = () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const syncBench = (n, fn) => {
    fn(0); renderMain(); finish();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { fn(i / n); renderMain(); }
    finish();
    return +((performance.now() - t0) / n).toFixed(2);
  };
  const orbitAt = (k) => { const az = az0 + k * Math.PI / 2, d = v.dist;
    camera.position.set(v.target[0] + d * Math.cos(el) * Math.sin(az), v.target[1] + d * Math.sin(el), v.target[2] - d * Math.cos(el) * Math.cos(az)); camera.lookAt(...v.target); };
  orbit.gpu_ms_per_frame = syncBench(60, orbitAt);
  orbit.fps_gpu_bound = +(1000 / orbit.gpu_ms_per_frame).toFixed(1);
  const perFrame = { triangles: Math.round(info.render.triangles / Math.max(1, info.render.frame)), calls: Math.round(info.render.calls / Math.max(1, info.render.frame)) };
  info.autoReset = true;
  setView('float');
  // 前一項 GPU 壓測會同步等待 60 幀。先跨過一個畫面更新，避免把等待算在滑桿首幀。
  await new Promise(resolve => requestAnimationFrame(resolve));
  const slider = current.timeOfDay ? await record(sliderMs, (k) => setTime(0.25 + 0.5 * k)) : null;
  if (slider) { slider.gpu_ms_per_frame = syncBench(30, (k) => { tTime = 0.25 + 0.5 * k; applyLook(true); }); slider.fps_gpu_bound = +(1000 / slider.gpu_ms_per_frame).toFixed(1); }
  if (slider) setTime(current.defaultTime ?? 0.4, true);
  renderMain();
  const mem = performance.memory;
  const gpuMem = gpuMemoryMB();
  if (dpr) { currentDpr = dpr0; renderer.setPixelRatio(dpr0); renderer.setSize(innerWidth, innerHeight); }
  return {
    pack: GEN ? 'gen:' + GEN : PACK_NAME, style: current.id, glass: shellTarget === 1, float: !!(current.float && floatOn),
    viewport: [innerWidth, innerHeight], pixel_ratio: dpr || dpr0,
    gpu: (() => { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })(),
    load_ms: { fetched: Math.round(T_FETCHED), built: Math.round(T_BUILT), interactive: Math.round(T_READY) },
    orbit, slider, per_frame: perFrame,
    renderer_info: { geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs.length },
    js_heap_mb: mem ? +(mem.usedJSHeapSize / 1048576).toFixed(1) : null,
    gpu_mem_est_mb: gpuMem,
  };
}
if (new URLSearchParams(location.search).has('perf')) {
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;right:12px;top:60px;z-index:99;margin:0;padding:8px 10px;font:12px/1.4 ui-monospace,monospace;background:rgba(0,0,0,.6);color:#fff;pointer-events:none';
  document.body.appendChild(box);
  let last = performance.now(), n = 0;
  (function tick(now) { n++; if (now - last > 500) { const i = renderer.info.render; box.textContent = `${(n * 1000 / (now - last)).toFixed(0)} fps\n${(i.triangles / 1000).toFixed(0)}k tri  ${i.calls} calls\nheap ${performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(0) : '?'} MB`; n = 0; last = now; } requestAnimationFrame(tick); })(last);
}

// ---------- 啟動 ----------
initAOWorker();
const profile = sceneProfile({ meta, blds, landuse, water, trees, surf, clipRing });
const region = airProfile({meta,kind:profile.kind,buildings:blds.length,trees:trees.length/3,water:water.length});
const automatic = !!GEN && !momentId;
$('looks').hidden = !!momentId;
$('sceneLabel').textContent = profile.label;
// 都市先看交通，其他地方先看自然裡對應的那一段。
const naturePart = { pond:'farmPanel', farm:'farmPanel', forest:'forestPanel', island:'terrainPanel', coast:'terrainPanel' }[profile.kind];
if (naturePart || profile.kind === 'urban') {
  const panel = $(naturePart ? 'naturePanel' : 'transportPanel');
  panel.classList.remove('bar-full');
  panel.open = true;
  if (naturePart) $(naturePart).open = true;
  $('barMoreBtn').before(panel);
}
if (reviewed.length) $('themePanel').after($('reviewRow'));
// 山城的屋頂色系只有都市主題看得到，範圍內有判讀過的聚落就用它開場。
const initStyle = galleryOnly ? 'city' : qParams.get('style') || (momentId || (automatic && towns.length) ? 'city' : automatic ? profile.style : 'white');
const stInit = STYLES.find((s) => s.id === themeId(initStyle)) || STYLES[0];
// setStyle 會套用光照。先同步時鐘，避免在主題就緒前多烘焙一次白模地面投影。
setTime(qParams.get('time') !== null ? +qParams.get('time') : (stInit.defaultTime ?? 0.40));
tTime = tTimeTarget;
setStyle(initStyle);
if (placePlan) {
  places=placePlan.mount({model,sun:exprUniforms.uSunDir.value,theme:()=>({...current,colorLandmarks:$('lmColorChk').checked}),attachCityLayer,
    clock:t=>filmFrame!==null ? t : movie?.active ? movie.time : cityEpoch+t});
  places.views.forEach((v,i)=>$('composition').add(new Option(v.label,'place-'+i)));
  if (places.state().moving) $('cityMotion').nextElementSibling.textContent=
    places.state().active.includes('port') ? '城市動態 · 船舶示意' : '城市動態 · 航班示意';
  renderer.shadowMap.needsUpdate=true;
  addEventListener('pagehide',e=>{if(!e.persisted) places.dispose();});
}
$('direction').hidden=!!momentId;
cityMotion.checked=!momentId && !reduceMotion && !lowPower && (current.id==='city' || !!places?.state().moving);
setGlass(qParams.has('glass') ? qParams.get('glass') !== '0' : stInit.id === 'fog', true);
setFocus(qParams.get('dof') ?? (initStyle === 'atelier' ? 'lens' : 'off'));
if (initStyle === 'rainy' && !qParams.has('weather')) setWeather('rain', true);
if (!momentId) {
  const ui=new URLSearchParams(window.frameElement ? parent.location.search : location.search).get('ui') ?? 'work';
  const mode=/^(work|photo|min)$/.test(ui) && ui, layout=mode ? 'b' : ui;   // 三種操作原型疊在 b 版上
  if (layout==='b' || (import.meta.env.DEV && /^[ac]$/.test(layout))) {
    const showTool=(await import('./layout-study.js')).mountStudy(layout,(x,y)=>{
      // The comparison variants alone need projection offsets.
      if (x || y) camera.setViewOffset(innerWidth,innerHeight,x,y,innerWidth,innerHeight);
      else camera.clearViewOffset();
      dirty=true;
      wakeFrame();
    });
    const {createMovie}=await import('./movie.js');
    await import('./movie.css');
    installMovie(showTool,createMovie);
    if (mode) {
      await import('./ui-modes.css');
      (await import('./ui-modes.js')).mountModes(mode,{camera,controls,showTool,redraw:()=>{ dirty=true; wakeFrame(); }});
    }
  }
}
// 第一眼：沒有指定鏡頭時用自動構圖的完整模型；指定過時間就不改時間。
const firstShot = LAB.compose && !shared && !momentId && !qParams.has('view') && !qParams.has('studio') ? frameShot(0, !qParams.has('time')) : null;
if (firstShot) { ownView = null; $('ownView').hidden = true; }
else if (automatic && !qParams.has('view') && !qParams.has('studio')) bestView();
else setView('float');
if (Object.hasOwn(frameColors,qParams.get('studio'))) {
  $('studioPanel').open = true;
  configureStudio(qParams.get('studio'), qParams.get('light') || 'soft', Number(qParams.get('lens') || 50));
} else setLens(Number(qParams.get('lens')));
if (qParams.get('view') === 'landmark') landmarkView();
if (tower101 && qParams.get('view') === 'tower') $('towerView').click();
if (qParams.get('mode')) setMode(qParams.get('mode'));
if (qParams.get('weather')) setWeather(qParams.get('weather'), true);
if (qParams.get('festive') === '1' && !momentId) { $('festiveChk').checked = true; syncFestive(); }
for (const b of $('weatherPicker').children) markSelected(b, b.dataset.w === weather.mode());
if (qParams.get('home')) {
  const nums = qParams.get('home').split(',').map(Number);
  if (nums.length >= 2 && nums.every(Number.isFinite)) window.__diorama.setHome(nums[0], nums[1], 600, false);
}
$('exagLabel').textContent = `${exag.toFixed(1)}×`;
updateDockSummary();
// The original bundled scenes have no fixture layer. Show their local lighting
// immediately, then rebuild the shared map once both optional layers settle.
async function enrichLighting() {
  if (!lampData) return enrichCuratedPois();
  const [raw] = await Promise.all([lampData,enrichCuratedPois()]);
  feats.lamps=localLamps(raw.county_streetlights,P_PROJ,half,clipRing);
  if(study && pois.length){
    markFrontages(bldGeo,pois,picker2D,blds,finishes);
    arcadeFrames(bldGeo,streetPlan,P_PROJ,blds);
    paintDistrict(bldGeo,blds,districtPaint);
  }
  if (feats.lamps.length) {
    meta.sources ??= {};
    meta.sources.streetlights=lampSource;
    updateCredits();
  }
  if (!feats.lamps.length && !pois.length) return;
  Object.assign(lightPlan,planLighting());
  const previous=groundUniforms.uLights.value;
  groundUniforms.uLights.value=makeLightMap();
  previous.dispose();
  dirty=true;
  wakeFrame();
}
readyPois = enrichLighting();
if (momentId) {
  const { createMoment } = await import('./moments.js');
  setTime(momentId === 'nye' ? 0.98 : 0.36, true);
  $('dock').hidden = true;
  document.body.classList.add('moment');
  const lab = crowdMode ? await import('./crowd-lab.js') : null;
  updateMoment = createMoment(momentId, {
    lab: lab && (opts=>lab.startLab({...opts,bldGeo,navigating:()=>motionFrames>=3})), blds, landuse, water, roads, elevation:(x,y)=>grid.bicubic(x,y),
    model, surf, terrainGeo, trees, tower: tower101.rect, base: tops[blds.indexOf(tower101)] - T101.spire,
    rise: dy => { camera.position.y += dy; controls.target.y += dy; },
    view: window.__diorama.setCamera, redraw: () => { if (lab) { crowdChanged=true; wakeFrame(); } else dirty=true; },
  });
  if (lab) {
    const miniature = $('momentMiniature');
    miniature.checked = focusMode === 'tilt';
    miniature.onchange = () => {
      setFocus(miniature.checked ? 'tilt' : 'off');
      if (!miniature.checked) { rtDofA?.dispose(); rtDofA = null; }
      wakeFrame();
    };
    crowdCache = lab.createCrowdCache(renderer,camera,scene,window.__crowd.layer.group,trafficOverlay.group,window.__crowd.spark);
    window.__crowd.cacheStats = crowdCache.stats;
    window.__crowd.cars = trafficOverlay.count;
  }
}
$('loading').remove();
// 展示點及農田、池塘密集的模型自動讀取一次。其餘場景維持按需載入。
const farmPreset = farmPresets.find(p => meta.size_m === p.size * 1000 &&
  Math.hypot(meta.center.lon-p.lon,meta.center.lat-p.lat) < 0.00001);
if (shared && !momentId) restoreShot();
else {
  if (farmPreset) $('riceStage').value = String(farmPreset.stage);
  if (farmPreset || (automatic && ['farm', 'pond'].includes(profile.kind)) || (!momentId && (lowWater || farmLandscape(water,landuse,meta.size_m,clipRing,roads.length && genPack?.cover,meta.pondPlain?.area)))) farmChk.click();
  if (automatic && profile.kind === 'forest') {
    if (trees.length) $('forestChk').click();
    $('mountainChk').click();
  }
  if (automatic && ['coast', 'island'].includes(profile.kind)) coastChk.click();
}
if (!momentId) syncTransit();
requestAnimationFrame((t) => { settlePlaque(); frame(t); T_READY = performance.now(); window.__diorama.ready = true; warmLighting(); settle(); });
// 街道細節放好、再畫過兩次（新材質第一次畫會編譯著色器）才算準備好，外頁等到這時才收起載入畫面。
function settle(drawn = 0) {
  if (loadingTransit || loadingFestive) drawn = 0;
  if (drawn > 2) { window.__diorama.settled = true; return; }
  dirty = true; wakeFrame();
  requestAnimationFrame(() => settle(drawn + 1));
}
