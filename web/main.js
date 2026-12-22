import { landscapeLabels } from './landscape-labels.js';
import { preparePlaces, dropBuried } from './places-adapter.js';
import lmCfg from './landmarks.json';
import { buildLandscape, releaseLandscape, farmExclusions } from './landscape.js';
import { localLandscapes } from './gen/landscapes.js';
import { inlandWater, lakeDistance } from './inland-water.js';
import { sceneProfile } from './scene-profile.js';
import { farmLandscape, farmPresets } from './farm-presets.js';
// 互動微縮地景模型：6 套實體模型風格＋立面微結構＋深淺水體＋移軸景深＋
// 3 種表現法（單色／我家紅塊往外擴散／迷你台灣 POI 分色與插針）＋Worker 非同步 AO 與節流烘焙。
import * as THREE from 'three';
import { displayStand } from './studio.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  S, HeightGrid, buildSurface, terrainGeometry, wallGeometry, buildingGeometry,
  surfaceHeight, waterGeometry, waterWallGeometry, bakeTerrainAO, cutRoads, BuildingPicker, sampleE,
  shapePrismGeometry, shapeEdgesGeometry,
} from './geometry.js';
import { towerFrame, T101 } from './landmarks-geo.js';
import { ptInRing } from './shape-utils.js';
import { STYLES, THEME_GROUPS, WINDOW, MONO_PALETTE, POI_CATEGORIES, HEIGHT_RAMPS } from './styles.js';
import { coastTexture, swellTexture, strataTexture, contactShadowTexture, groundMaskTexture, streetLightTexture } from './textures.js';
import { tmerc, inRing } from './gen/geom.js';
import { stationFootprint, isStationPOI } from './gen/underground.js';
import { readVector, readVectorOptional } from './gen/sources.js';
import { vegetation, ridgeMist } from './vegetation.js';
import { farmDetails } from './farm-details.js';
import { riceClumps } from './rice.js';
import { createWeather } from './weather.js';
import { readHiking, prepareTrails, clearTrailTrees } from './gen/hiking.js';
import { createHikingOverlay } from './hiking.js';
import { stationFootprints } from './gen/transit.js';
import { measure } from './analytics.js';
import { loadRailForBox, createRailOverlay } from './rail.js';
import { createCityGrowth } from './growth.js';
import tintGrid from '../data/landscape-tints.json';
import { landscapeTint } from './gen/landscape-tints.js';
import { ruralFinishes } from './gen/height-review.js';
import { wallFrames, FACADE_GLSL, FACADE_VERTEX, FACADE_VERTEX_MAIN } from './facades.js';
import { markFrontages, districtDetails, streetLayout, cityParts } from './xinyi.js';
import { createTrafficOverlay, outsideFestival } from './traffic.js';
import { exportPosterPNG, exportSTL, exportGLB } from './exporter.js';

const qParams = new URLSearchParams(location.search);
// 分享僅還原展示設定，資料來源、效能偏好、下載與權限均不由網址控制。
const shot = new URLSearchParams(location.hash.slice(1));
const shared = shot.get('v') === '1';
const shareLayers = ['farmChk','forestChk','mountainChk','mistChk','coastChk','walkChk','hikingChk','railChk','tracksChk','detailsChk','roadChk','cityMotion',
  'trafficChk','treeBreeze','seaContours','seaMotion','pondMotion','coastMotion','riceWind','lmColorChk','floatChk'];
if (shared) {
  for (const [key, choices] of Object.entries({
    weather:['clear','cloudy','drizzle','rain'], dof:['off','lens','tilt'], glass:['0','1'],
    studio:['oak','walnut','black'], lens:['0','35','50','85'], light:['soft','side','sun'],
  })) if (choices.includes(shot.get(key))) qParams.set(key,shot.get(key));
  for (const [key,min,max] of [['time',0,1],['exag',1,3]]) {
    const n = Number(shot.get(key));
    if (shot.has(key) && n >= min && n <= max) qParams.set(key,String(n));
  }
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
if (GEN && window.parent.__viewerPending?.name === GEN) await window.parent.__viewerPending.ready;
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
const T_FETCHED = performance.now();

// 向下相容舊資料包：若建物沒帶 poi 但有廟宇標記 b.t，自動補成 temple；若無地標橋梁清單，從 landmarks.json 即時補對位
for (const b of blds) {
  if (!b.poi && b.t) { b.poi = 'temple'; b.pn = b.pn || b.t; }
}
const P_PROJ = tmerc(meta.center.lon, meta.center.lat);
const half = meta.size_m / 2;
const clipRing = meta.clip?.ring && meta.clip.ring.length >= 3 ? meta.clip.ring : null;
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
    if (bid >= 0 && !blds[bid].lm) {
      blds[bid].lm = lm.kind;
      blds[bid].lm_name = lm.name;
      if (lm.color) blds[bid].lm_color = lm.color;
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

const groundTex = groundMaskTexture(roads, landuse, half, 2048, trails, blds);
cutRoads(surf, groundTex.userData.image, CURB_M);
await dropBuried(blds,feats,{project:P_PROJ.fwd,half}).catch(()=>0);
const placePlan=await preparePlaces({project:P_PROJ.fwd,half,clipRing,surf,blds,feats,meta})
  .catch(error=>{console.warn('精選地點載入失敗，保留一般街區',error);return null;});
if (placePlan) trees=placePlan.grade(trees);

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
let lowPower = economical();
function displayDpr() {
  const pixels = lowPower ? 1800000 : 4000000;
  return Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 2, Math.sqrt(pixels / Math.max(1, innerWidth * innerHeight)));
}
let currentDpr = displayDpr();
renderer.setPixelRatio(currentDpr);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xffffff, 0);
scene.background = new THREE.Color();
const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
scene.environment = pmrem.fromScene(room, 0.04).texture;
room.dispose();
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.02, 80);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = true;
controls.panSpeed = 1.05;
controls.screenSpacePanning = false;          // 沿水平地平面平移（像在桌上滑動實體模型）
controls.zoomToCursor = true;                 // 滾輪／捏合朝游標所在位置精準縮放
controls.minDistance = 0.28 * KS;
controls.maxDistance = 12 * Math.max(1, 0.85 / camera.aspect);
controls.maxTargetRadius = half * S * 1.35;   // 防止平移過遠把模型移出畫面
controls.maxPolarAngle = THREE.MathUtils.degToRad(86);
controls.autoRotateSpeed = 0.6;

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
const frameColors = { oak: '#d5ac77', walnut: '#88512e', black: '#322d2b' };
let frameType = 'off', lightMode = 'soft', focal = 0, stand;
const lensScale = () => Math.tan(THREE.MathUtils.degToRad(16)) / Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
function setView(name) {
  if (name!=='film' && $('cameraFilm').checked) releaseCamera();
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
let bldGeo = buildingGeometry(blds, surf, feats);
const buildings = new THREE.Mesh(bldGeo);
buildings.castShadow = true; buildings.receiveShadow = true;
model.add(buildings);

const picker2D = new BuildingPicker(blds, 40);
const finishes = ruralFinishes(blds,genPack?.cover,water);
markFrontages(bldGeo,pois,picker2D,blds,finishes);
wallFrames(bldGeo,blds,picker2D);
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
  cityParts(sites, litNight, id === 'white').then(group => {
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
const treeWind = { value: 0 };
const treeClock = { value: 0 };
treeMat.onBeforeCompile = shader => {
  Object.assign(shader.uniforms, { uTreeWind: treeWind, uTreeTime: treeClock });
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
    ${COMMON_GLSL}
    uniform float uTreeWind, uTreeTime;`).replace('#include <begin_vertex>', `#include <begin_vertex>
    if (uTreeWind > 0.) {
      vec2 metres = instanceMatrix[3].xz * 1000.;
      vec2 wind = vec2(0.83,0.557);
      float along = dot(metres,wind);
      float across = dot(metres,vec2(-wind.y,wind.x));
      float gust = vnoise2(vec2((along-14.0*uTreeTime)*0.016,across*0.008));
      float wave = sin(along*0.084 - uTreeTime*1.32 + 4.8*gust);
      float strength = (0.048*wave + 0.018*sin(along*0.32-uTreeTime*2.9))*position.y*uTreeWind;
      transformed.xz += strength*vec2(dot(wind,normalize(instanceMatrix[0].xz)),dot(wind,normalize(instanceMatrix[2].xz)));
    }`);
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
let treeInst, forestClasses, mountainFeatures, streetClearings = [];
let unshadedAO;
function treeShade(rebaked) {
  const tex = terrainGeo.userData.aoTex;
  if (rebaked || !unshadedAO) unshadedAO = tex.image.data.slice();
  else tex.image.data.set(unshadedAO);
  treeInst?.userData.shade(tex.image.data);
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

const tops = bldGeo.userData.tops;
let maxTopM = Math.max(...tops, meta.height.max_m - BASE);

// 地標近景跟隨建包後的主軸和實際地面，避免以絕對海拔移動相機。
const portrait = tower101 || blds.find(b => b.rect && ['85sky','opera'].includes(b.lm));
function landmarkView() {
  if (!portrait) return;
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
function syncTraffic() {
  trafficOn = trafficOverlay.count > 0 && (trafficPreference ?? (tTimeTarget >= 0.85));
  $('trafficChk').checked = trafficOn;
  $('trafficChk').disabled = !trafficOverlay.count;
  trafficOverlay.group.visible = trafficOn && cityPower.value>0;
  trafficOverlay.uniforms.uOpacity.value = trafficOn ? cityPower.value : 0;
  dirty = true;
}

const base = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
base.receiveShadow = true; base.castShadow = true;
solid.add(base);

const floorGeo = new THREE.PlaneGeometry(60, 60);
floorGeo.rotateX(-Math.PI / 2);
const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial());
floor.receiveShadow = true;
const shadowFloor = new THREE.Mesh(floorGeo, new THREE.ShadowMaterial({ opacity: 0.2 }));
shadowFloor.receiveShadow = true;
const contactGeo = new THREE.PlaneGeometry(1, 1);
contactGeo.rotateX(-Math.PI / 2);
const contact = new THREE.Mesh(contactGeo, new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.3, toneMapped: false }));
contact.renderOrder = 1;
ground.add(floor, shadowFloor, contact);

// ---------- 白色漂浮的地面投影（烘焙高斯模糊貼圖） ----------
const BAKE_N = 1024, BAKE_EXT = 8;
// 投影全是同一平面上的白色遮罩，無須深度。模糊只讀紅色，最終 alphaMap 讀綠色。
const rtOpt = { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false };
const rtA = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, rtOpt), rtB = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, rtOpt);
const rtSmall = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, rtOpt);
const rtOut = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, { ...rtOpt, format: THREE.RGFormat });
const flatMat = new THREE.ShaderMaterial({
  uniforms: { uL: { value: new THREE.Vector3(0, 1, 0) }, uFloor: { value: 0 }, uMax: { value: 3.2 } },
  vertexShader: /* glsl */`
    uniform vec3 uL; uniform float uFloor, uMax;
    void main() {
      vec4 wp = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      wp = modelMatrix * wp;
      float h = max(0.0, wp.y - uFloor);
      vec2 off = uL.xz * (h / max(uL.y, 0.02));
      float L = length(off);
      if (L > uMax) off *= uMax / L;
      wp.xz -= off; wp.y = uFloor;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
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
  const L = key.position.clone().normalize();
  flatMat.uniforms.uL.value.copy(L);
  flatMat.uniforms.uFloor.value = floorY;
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
  uniforms: { tScene: { value: null }, tBloom: { value: null }, uBloomI: { value: 0 }, uBg: { value: new THREE.Color('#f4f3f0') }, uExposure: { value: 1.0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tScene, tBloom; uniform float uBloomI, uExposure; uniform vec3 uBg; varying vec2 vUv;
    ${ACES_GLSL}
    void main() {
      vec4 sc = texture2D(tScene, vUv);
      float a = clamp(sc.a, 0.0, 1.0);
      vec3 fg = a > 1e-4 ? sc.rgb / a : vec3(0.0);
      vec3 fgTM = acesToneMap(fg * uExposure);
      vec3 outLin = mix(uBg, fgTM, a);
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
    uBloomI: { value: 0 },
    uDir: { value: new THREE.Vector2(0, 1) },
    uFocusY: { value: 0.50 },
    uBand: { value: 0.17 },
    uStrength: { value: 1.75 },
    uBg: { value: new THREE.Color('#f4f3f0') },
    uExposure: { value: 1.0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tSrc, tBloom; uniform vec2 uDir; uniform float uFocusY, uBand, uStrength, uBloomI, uExposure; uniform vec3 uBg;
    varying vec2 vUv;
    ${ACES_GLSL}
    ${DOF_BLUR_GLSL}
    void main() {
      vec4 sc = dofSample(tSrc, vUv, uDir, uFocusY, uBand, uStrength);
      float a = clamp(sc.a, 0.0, 1.0);
      vec3 fg = a > 1e-4 ? sc.rgb / a : vec3(0.0);
      vec3 fgTM = acesToneMap(fg * uExposure);
      vec3 outLin = mix(uBg, fgTM, a);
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
function ensurePostTargets() {
  const w = canvas.width, h = canvas.height;
  const photo = focusMode === 'lens';
  const keepDepth = photo || !!crowdCache;
  if (rtScene && rtScene.width === w && rtScene.height === h && !!rtScene.depthTexture === keepDepth) return;
  disposePostTargets();
  rtScene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: lowPower ? 0 : 4 });
  if (keepDepth) rtScene.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
  const bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2);
  const bOpt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  rtBloomA = new THREE.WebGLRenderTarget(bw, bh, bOpt);
  rtBloomB = new THREE.WebGLRenderTarget(bw, bh, bOpt);
  const dOpt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: !!crowdCache };
  rtDofB = new THREE.WebGLRenderTarget(w, h, dOpt);
}

function renderMain(poster = false, ambient = false) {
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
  const useBloom = bloomStrength > 0.015;
  const photo = focusMode === 'lens';
  if (focusMode === 'off' && !useBloom && !crowdMode) {
    if (rtScene && !poster) disposePostTargets();
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    return;
  }
  ensurePostTargets();
  // 以透明底渲染至線性 HDR rtScene，保留精確 alpha 以便最終與未經 ACES 壓縮的背景 100% 零色差合成
  const savedBg = scene.background;
  const savedClear = renderer.getClearColor(new THREE.Color());
  const savedAlpha = renderer.getClearAlpha();
  scene.background = null;
  renderer.setClearColor(0x000000, 0);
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
  dofHMat.uniforms.uDir.value.set(1.2 / w, 0);
  quad.material = dofHMat;
  renderer.setRenderTarget(horizontal);
  renderer.render(quadScene, quadCam);

  dofFinalMat.uniforms.tSrc.value = horizontal.texture;
  dofFinalMat.uniforms.tBloom.value = rtBloomA.texture;
  dofFinalMat.uniforms.uBloomI.value = bloomI;
  dofFinalMat.uniforms.uDir.value.set(0, 1.2 / h);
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
const rice = { uRiceStage: { value: 0 }, uRiceWind: { value: 0 }, uRiceTime: { value: 0 } };
const pondTime = { value: 0 }, pondDistrict = { value: false };
const farmMap = { value: null };
const farmEnabled = { value: false };
const farmReveal = { value: 1 };
let farmStart = 0;
const groundUniforms = {
  ...rice, uPondTime: pondTime, uPondDistrict: pondDistrict, uFarmSun: exprUniforms.uSunDir, uFarm: farmMap, uFarmEnabled: farmEnabled, uFarmReveal: farmReveal,
  uDistrictAO:{value:1}, uPaving:{value:1}, uGround: { value: groundTex }, uLandscape:landscapeMap, uLandscapeEnabled:landscapeEnabled,
  uLights: { value: streetLightTexture(roads, half) },
  uHalf: { value: half },
};
// Artificial light is independent of the time of day. Keep the night palette
// on the terrain and facades while the last windows fade out.
const cityPower = {value:1};
const litNight = {value:0};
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
  trafficOverlay.uniforms.uOpacity.value=trafficOn ? power : 0;
  transitLayer?.animate(cityTime,nightAmount(tTime),power);
}
const windowUniforms = {
  uCityPower:cityPower,
  uNight: { value: 0 },
  uWarm: { value: new THREE.Color(WINDOW.warm) },
  uCool: { value: new THREE.Color(WINDOW.cool) },
  uFrac: { value: WINDOW.frac },
};

function terrainMaterial(st) {
  const t = st.terrain;
  const g = st.ground;
  const m = new THREE.MeshStandardMaterial({ roughness: t.rough, metalness: 0, shadowSide: THREE.DoubleSide });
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
    uAO: { value: terrainGeo.userData.aoTex }, uAON: { value: surf.N },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, groundUniforms, weather.uniforms, { uCityPower:cityPower, uNight: windowUniforms.uNight, uMode: exprUniforms.uMode });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aElev; attribute float aSlope; varying float vElev; varying float vSlope; varying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvElev = aElev; vSlope = aSlope; vXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nuniform float uPondTime; uniform vec3 uFarmSun, uRegionTint; uniform float uRiceStage, uRiceWind, uRiceTime; uniform float uSeaOpacity, uContour, uSea, uRange; uniform vec3 uBed, uLow, uHigh, uSlopeC, uRoadC, uTrailC, uGreenC, uPavedC, uLaneC, uLampC; uniform float uMin, uMax, uHalf, uGrain, uCurb, uLaneI, uEtch, uWarmBase, uLampI, uNight, uCityPower, uAON, uMode, uCloud, uRain, uWeatherTime; uniform sampler2D uGround, uLights, uAO, uFarm, uLandscape; uniform bool uLandscapeEnabled; uniform float uFarmReveal, uPaving, uDistrictAO; uniform bool uFarmEnabled, uPondDistrict; varying float vElev; varying float vSlope; varying vec2 vXZ;`)
      .replace('#include <color_fragment>', /* glsl */`
        float te = clamp((vElev - uMin) / max(1.0, uMax - uMin), 0.0, 1.0);
        vec3 tc = mix(uLow, uHigh, smoothstep(0.0, 1.0, te));
        tc = mix(tc, uSlopeC, smoothstep(0.12, 0.55, vSlope));
        float gr = hsh(vec3(floor(vXZ * 350.0), 1.0));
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
        tc = mix(tc, greenCol * (0.95 + 0.09 * gr), gm.g * 0.85);
        tc = mix(tc, uPavedC, gm.b * 0.88);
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
            vec2 wind = vec2(0.83, 0.557);
            vec2 grainDir = vec2(cos(angle), -sin(angle));
            float along = dot(metres, wind);
            float across = dot(metres, vec2(-wind.y,wind.x));
            float gust = vnoise2(vec2((along - 10.0*uRiceTime)*0.016, across*0.008));
            float wave = sin(along * 0.070 - uRiceTime * 0.70 + 3.2 * gust);
            float bend = uRiceWind * smoothstep(-0.68, 1.0, wave) * (0.35 + 0.65*gust);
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
          tc = mix(tc,district.rgb*(0.94+0.12*gr),district.a*0.85);
        }
        if (uMode < 0.5) tc *= mix(vec3(1.0),uRegionTint,(1.0-uNight)*(1.0-gm.b));
        float isTrail = 1.0 - smoothstep(0.6, 0.9, gm.r);
        vec3 rc = mix(uRoadC, uTrailC, isTrail);
        float grain = hsh(vec3(floor(vXZ * 2500.0), 5.0));
        rc *= 1.0 - uGrain + 2.0 * uGrain * grain;
        // 下雨時柏油路面濕潤變深＋有機積水反光層次
        if (uRain > 0.0) {
          float isCarRoad = smoothstep(0.7, 0.95, gm.r);
          float puddleN = smoothstep(0.38, 0.78, vnoise2(vXZ * 16.0) * 0.65 + vnoise2(vXZ * 48.0) * 0.35);
          rc *= 1.0 - (0.30 + 0.16 * puddleN) * uRain * isCarRoad;
        }
        float roadMix = min(1.0, gm.r * 1.6) * mix(1.0, 0.75, isTrail) * mix(1.0, 0.28, uEtch);
        tc = mix(tc, rc, roadMix*paved);
        // 近看時由立體標線接手，貼圖上的模糊中線淡出。
        float laneFar = ${st.id === 'city' ? 'uMode < 0.5 ? smoothstep(0.35, 1.1, length(fwidth(vXZ)) * 1000.0) : 1.0' : '1.0'};
        tc = mix(tc, uLaneC, clamp(ltex.g * uLaneI, 0.0, 0.92) * laneFar);
        float px = 1.5 / 2048.0;
        float rAvg = 0.25 * (texture2D(uGround, guv + vec2(px, 0.0)).r + texture2D(uGround, guv - vec2(px, 0.0)).r
                           + texture2D(uGround, guv + vec2(0.0, px)).r + texture2D(uGround, guv - vec2(0.0, px)).r);
        float edge = clamp(abs(gm.r - rAvg) * 4.0, 0.0, 1.0) * (1.0 - isTrail);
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
        tc *= mix(1.0, texture2D(uAO, (guv * uAON + 0.5) / (uAON + 1.0)).r, uDistrictAO);
        // 多雲移動雲影（白天與傍晚柔和投射在山坡與市區上，加強立體雲層高空懸浮感）
        if (uCloud > 0.01) {
          float cm = cloudMask(vXZ, uWeatherTime);
          tc *= 1.0 - 0.30 * uCloud * cm * (1.0 - 0.75 * uNight);
        }
        // 夜間地表保留月光層次（在正確 sRGB 管線下呈現沉穩藍調暮色，襯托路燈與窗光）
        tc *= mix(1.0, 0.34, uNight);
        diffuseColor.rgb = tc;
        #include <color_fragment>`)
      .replace('#include <opaque_fragment>', `
        if (uPondDistrict) outgoingLight -= (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * (0.88 * pond);
        #include <opaque_fragment>`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, uPondDistrict ? 0.43 : 0.18, pond);
        if (uRain > 0.01) {
          float roadR = smoothstep(0.68, 0.95, gm.r);
          float pud = smoothstep(0.35, 0.76, vnoise2(vXZ * 16.0) * 0.65 + vnoise2(vXZ * 48.0) * 0.35);
          // 積水路面光滑鏡面反射＋周邊潮濕地面微降粗糙度
          roughnessFactor = mix(roughnessFactor, mix(0.24, 0.09, pud), roadR * uRain);
          roughnessFactor = mix(roughnessFactor, 0.58, (1.0 - roadR) * uRain * 0.42);
        }`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        {
          float roadM = smoothstep(0.65, 0.95, gm.r);
          if (uNight > 0.0) {
            // 寫實城市夜間路燈：細緻針點燈芯＋克制琥珀柔光暈＋區域暖冷色溫微變（不再變成亮黃大條帶）
            float lampTone = vnoise2(vXZ * 4.5);
            vec3 amberC = mix(vec3(1.0, 0.70, 0.36), vec3(1.0, 0.87, 0.68), smoothstep(0.35, 0.72, lampTone));
            float lampCore = pow(ltex.r, 1.9);
            float lampHalo = pow(ltex.r, 0.80) * 0.48;
            float lampGain = (0.82 + 0.42 * min(1.0, uLampI)) * (1.0 + 0.36 * uRain);
            totalEmissiveRadiance += mix(amberC, vec3(1.0, 0.95, 0.84), lampCore * 0.62) * (lampCore * 1.18 + lampHalo) * uNight * lampGain;

            // 濕路上的反光受視角和積水影響，沿視線朝路燈拉長。
            if (uRain > 0.01 && roadM > 0.01) {
              vec2 viewXZ = cameraPosition.xz - vXZ;
              vec2 dir = viewXZ * vec2(1.0, -1.0) / max(0.001, length(viewXZ));
              float broken = vnoise2(vXZ * 370.0 + uWeatherTime * 0.43);
              vec2 delta = dir * (2.0 + broken) / (2.0 * uHalf);
              float glint = 0.0;
              for (int i = 1; i <= 4; i++) {
                glint += texture2D(uLights, guv - delta * float(i)).r * (1.0 - 0.18 * float(i));
              }
              totalEmissiveRadiance += amberC * glint * (0.3 + broken) * uNight * uRain * roadM;
            }
          }
          // 低調街道環境漫射底光（勾勒城市路網脈絡，絕不過曝成螢光黃）
          float dayWarm = uWarmBase * 0.44 * (1.0 - 0.76 * uNight);
          float nightWash = uNight * (0.79 + 0.21 * uRain * roadM);
          totalEmissiveRadiance += vec3(1.0, 0.38, 0.085) * ltex.b * (dayWarm + nightWash);
          totalEmissiveRadiance *= uCityPower;
        }`);
  };
  m.customProgramCacheKey = () => 'terrain-v4-' + st.id;
  return m;
}

function wallMaterial(st) {
  const w = st.wall;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, shadowSide: THREE.DoubleSide });
  const u = { uStrata: { value: strataTexture(w.strata, 0.04, 3) }, uScale: { value: w.scale } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, wallUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSurf; attribute float aU; varying float vSurf; varying float vU; varying float vY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf; vU = aU; vY = position.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nuniform sampler2D uStrata; uniform float uScale, uExag; varying float vSurf; varying float vU; varying float vY;`)
      .replace('#include <color_fragment>', /* glsl */`
        float d = vSurf - vY;
        float wob = 0.012 * sin(vU * 0.0042) + 0.006 * sin(vU * 0.017 + 1.7) + 0.003 * sin(vU * 0.061);
        float c = mix(d, 0.32 - vY, smoothstep(0.015, 0.2, d)) + wob;
        vec3 sc = texture2D(uStrata, vec2(0.5, fract(c * 2.2 * uScale))).rgb;
        sc = mix(sc * 0.74, sc, smoothstep(0.0, 0.0035 * uExag, d));
        float gr = hsh(vec3(floor(vU * 0.6), floor(vY * 900.0), 2.0));
        sc *= 0.95 + 0.09 * gr;
        diffuseColor.rgb = sc;`);
  };
  m.customProgramCacheKey = () => 'wall-v2-' + st.id;
  return m;
}

function buildingMaterial(st) {
  const b = st.building;
  const m = new THREE.MeshStandardMaterial({ color: b.color, roughness: b.rough, metalness: 0, emissive: 0x000000 });
  // 各主題已有獨立的材質快取，讓編譯器移除其他主題才用到的著色分支。
  m.defines.CITY_STYLE = st.id === 'city' ? 1 : 0;
  m.defines.CARD_STYLE = st.id === 'card' ? 1 : 0;
  const u = {
    uLights: groundUniforms.uLights,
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
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, windowUniforms, exprUniforms, weather.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + FACADE_VERTEX + '\nattribute float aShop; attribute float aBid; attribute float aH; attribute float aBase; attribute vec3 aColor; varying vec3 vLP; varying vec3 vON; varying vec3 vColor; varying vec3 vWP; varying vec3 vWN; flat varying float vBid; flat varying float vH; flat varying float vBase; flat varying float vShop;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position / 0.001; vON = objectNormal; vColor = aColor; ' + FACADE_VERTEX_MAIN + ' vShop = aShop; vBid = aBid; vH = aH; vBase = aBase; vWP = (modelMatrix * vec4(position, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nuniform sampler2D uLights; uniform float uHalf, uNight, uCityPower, uFrac, uFacade, uParapet, uInterior, uPaper, uSss, uMode, uLandmarkColor, uPoiDim, uHomeBid, uRippleR, uRippleMaxR, uRippleGrad, uCloud, uRain, uWeatherTime; uniform vec3 uWarm, uCool, uInteriorC, uPaperC, uSssC, uMonoColor, uSunDir; uniform vec2 uHomeXZ; uniform sampler2D uBldColorTex; varying vec3 vLP; varying vec3 vON; varying vec3 vColor; varying vec3 vWP; varying vec3 vWN; flat varying float vBid; flat varying float vH; flat varying float vBase; flat varying float vShop;
${CITY_FACADE ? FACADE_GLSL : ''}`)
      .replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        float above = vLP.y - vBase;
        float isRoof = step(0.5, vON.y);
        float isBld = step(vBid, 64999.5);
        float hasLmCol = step(0.02, length(vec3(1.0) - vColor));

        // 沿外牆法線向外取樣道路照明，讓街面反光與騎樓跟著路網走。
        float street = 0.0;
        if ((CITY_STYLE == 1 || uNight > 0.01) && vH > 4.0 && isRoof < 0.5) {
          vec2 curb = (vLP.xz + vON.xz * 7.0) * vec2(1.0, -1.0);
          vec3 lightMap = texture2D(uLights, 0.5 + curb / (2.0 * uHalf), 1.6).rgb;
          street = smoothstep(0.008, 0.12, lightMap.b + 0.16 * lightMap.r);
        }
        if (CITY_STYLE == 1 && uMode < 0.5 && isBld > 0.5 && vH > 0.0) {
          float finish = hsh(vec3(vBid, 12.6, 9.1));
          vec3 tile = mix(vec3(0.65, 0.44, 0.33), vec3(0.94, 0.89, 0.78), smoothstep(0.0, 0.55, finish));
          vec3 glass = mix(vec3(0.23, 0.41, 0.46), vec3(0.62, 0.72, 0.74), finish);
          vec3 roof = mix(vec3(0.57, 0.56, 0.51), vec3(0.85, 0.82, 0.73), finish);
          if (vH < 21.0 && finish < 0.19) roof = finish < 0.08 ? vec3(0.48, 0.17, 0.11) : vec3(0.18, 0.38, 0.42);
          if (vShop < -0.5) {
            tile = mix(vec3(0.57,0.51,0.42),vec3(0.82,0.79,0.67),finish);
            roof = mix(vec3(0.26,0.36,0.35),vec3(0.62,0.62,0.54),finish);
            if (finish < 0.17) roof = vec3(0.43,0.21,0.14);
            if (vShop < -1.5) {
              float angle = (-vShop-2.0)*0.09817477;
              float across = dot(vLP.xz,vec2(sin(angle),cos(angle)));
              // Read broad sheets from a distance, finer ribs only up close.
              float span = fwidth(across);
              float seam = smoothstep(0.41,0.49,abs(fract(across/4.2)-0.5));
              roof *= 1.0 - 0.16*seam*(1.0-smoothstep(0.45,1.8,span))
                + 0.075*cos(across*4.8)*(1.0-smoothstep(0.2,0.65,span));
            }
          }
          ${CITY_FACADE ? `
          if (vShop > -0.5) {
            if (vWall.x > 0.0) tile = vPaint;
            if (vWall.y < 1.5 || vWall.y > 2.5) {
              float ca = cos(vWall.z), sa = sin(vWall.z), sheet;
              if (isRoof > 0.5) roof = roofPaint(vBid, vH, vec2(vLP.x * ca - vLP.z * sa, -vLP.x * sa - vLP.z * ca), sheet);
            }
          }` : ''}
          diffuseColor.rgb = mix(mix(tile, glass, ${CITY_FACADE ? '(vWall.x > 0.0 && vShop > -0.5 ? step(3.5, vKind) : smoothstep(32.0, 80.0, vH))' : 'smoothstep(32.0, 80.0, vH)'}), roof, isRoof);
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
              ${CITY_FACADE ? 'diffuseColor.rgb = facadePaint(diffuseColor.rgb, vU, above, vH, vBid, street, vec2(fwU, fwY));' : ''}
            }
            diffuseColor.rgb *= 1.0 - uFacade * groove;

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
        if (CARD_STYLE == 1) {
          // 纖維固定在模型表面，遠處淡出，切面露出較深的紙芯。
          vec2 sheet = mix(vec2(dot(vLP.xz, vec2(-vON.z, vON.x)), above), vLP.xz, isRoof);
          float fibre = vnoise2(sheet * vec2(0.8, 3.6)) - 0.5;
          float tooth = vnoise2(sheet * 0.78) - 0.5;
          float edge = 1.0 - smoothstep(0.18, 0.55 + fwidth(above), abs(vH - above));
          diffuseColor.rgb *= 1.0 + (0.12 * fibre + 0.09 * tooth) * (1.0 - smoothstep(0.25, 2.0, length(fwidth(sheet))));
          diffuseColor.rgb *= 1.0 - vec3(0.09, 0.14, 0.22) * edge * (1.0 - isRoof);
        }
        // 紙質透光模型：細膩美術紙纖維微粒肌理
        if (uPaper > 0.01) {
          float pFib1 = vnoise2(vWP.xz * 260.0 + vWP.y * 180.0);
          float pFib2 = vnoise2(vWP.xz * 640.0 - vWP.y * 420.0);
          float paperGrain = (pFib1 * 0.6 + pFib2 * 0.4) - 0.5;
          diffuseColor.rgb *= 1.0 + paperGrain * 0.065 * uPaper;
        }
        // 多雲雲影＋下雨濕潤暗化＋夜間建築本體沉穩壓暗（讓窗光／街光／冠光拉開對比）
        if (uCloud > 0.01) {
          float cm = cloudMask(vWP.xz, uWeatherTime);
          diffuseColor.rgb *= 1.0 - 0.20 * uCloud * cm * (1.0 - 0.8 * uNight);
        }
        diffuseColor.rgb *= 1.0 - 0.14 * uRain;
        diffuseColor.rgb *= mix(1.0, 0.72, uNight);
        if (uMode < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.51, 0.72), uNight * 0.28);`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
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

            if (vH > 4.0 && wall > 0.5 && !(CITY_STYLE == 1 && vShop < -1.5 && uMode < 0.5)) {
              float isSky = step(52.0, vH);
              float occupancy = hsh(vec3(vBid, 2.37, 8.52));
              float distant = smoothstep(2.0, 7.0, footprint.y);
              float streetScale = smoothstep(0.026, 0.085, distance(cameraPosition, vWP));
              float streetBounce = mix(0.045, street + 0.16, streetScale) * exp(-max(yy, 0.0) / 19.0);
              nightEmit += vec3(0.53, 0.175, 0.038) * streetBounce;
              // (A) 摩天與商辦大樓（≥ 52 m）：整層辦公室連片燈帶＋冷暖白自然混搭＋機械暗層＋窗內垂直景深漸層
              if (isSky > 0.5${CITY_FACADE ? ' && !(vWall.x > 0.0 && vShop > -0.5 && uMode < 0.5 && vKind < 3.5)' : ''}) {
                float flrIdx = floor(yy / 3.8);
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
                float lit = pane * bayOn * subOn * (1.0 - isMech) * step(5.0, yy) * step(yy, vH - 3.5);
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
                if (vH >= 450.0) {
                  float fl = fract((yy - ${T101.base.toFixed(1)}) / ${(T101.module / 8).toFixed(2)});
                  float pane101 = 1.0 - smoothstep(0.21, 0.46, abs(fl - 0.48));
                  float band101 = mix(pane101, 0.58, smoothstep(1.8, 4.5, footprint.y));
                  vec3 gold = mix(vec3(1.0, 0.47, 0.16), vec3(1.0, 0.86, 0.64), smoothstep(65.0, 390.0, yy));
                  nightEmit += gold * (0.055 + band101 * (0.36 + 0.31 * floorOn) * mix(0.55, 1.0, smoothstep(30.0, 110.0, yy))) + roomLight * 0.64;
                } else {
                  nightEmit += roomLight * 1.28 + tint * strip * (0.024 + 0.14 * occupancy);
                }

                // 高樓建築冠頂光帶（≥ 85 m）：柔和金白建築洗牆冠光
                if (vH >= 85.0) {
                  float crownBand = smoothstep(vH - 5.5, vH - 1.2, yy) * step(yy, vH + 0.2);
                  vec3 crownCol = mix(vec3(1.0, 0.82, 0.52), vec3(0.85, 0.92, 1.0), step(0.65, hsh(vec3(vBid, 4.1, 2.7))));
                  nightEmit += crownCol * crownBand * (0.22 + 0.58 * occupancy);
                }
                // 台北 101（≥ 450 m）：每節斗簷上洗暖金光＋塔冠金輝
                if (vH >= 450.0) {
                  float modV = fract((yy - ${T101.base.toFixed(1)}) / ${T101.module.toFixed(1)});
                  float bambooUp = step(${T101.base.toFixed(1)}, yy) * step(yy, ${(T101.base + T101.module * T101.modules).toFixed(1)}) * smoothstep(0.76, 0.98, modV);
                  float c101 = smoothstep(395.0, 446.0, yy) * step(yy, 452.0);
                  nightEmit += vec3(1.0, 0.80, 0.44) * (bambooUp * 0.68 + c101 * 0.19);
                }
                // 高雄 85 大樓（320–420 m）：經典門洞上緣洗光＋金字塔冠頂暖光
                if (vH >= 320.0 && vH < 420.0) {
                  float portalGlow = smoothstep(148.0, 160.0, yy) * (1.0 - smoothstep(166.0, 180.0, yy));
                  float pyrGlow = smoothstep(304.0, 344.0, yy) * step(yy, 350.0);
                  nightEmit += vec3(1.0, 0.78, 0.46) * (portalGlow * 0.85 + pyrGlow * 1.45);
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
                float lit = step(hsh(vec3(cell, vBid)), litProb) * pane * step(4.2, yy) * step(yy, vH - 1.2);
                float tempR = hsh(vec3(cell + 3.1, vBid));
                vec3 resCol = tempR < 0.76 ? vec3(1.0, 0.76, 0.44) : (tempR < 0.93 ? vec3(1.0, 0.89, 0.72) : vec3(0.70, 0.84, 1.0));
                float br = 0.60 + 0.70 * hsh(vec3(cell + 9.7, vBid));
                float rooms = mix(lit * depthGrad * br, 0.024 + 0.13 * litProb * tempR, smoothstep(0.52, 3.4, max(footprint.x, footprint.y)));
                float soft = mix(rooms, 0.036, distant) * (0.12 + occupancy * occupancy);
                nightEmit += mix(resCol, vec3(1.0, 0.47, 0.16), 0.62 + 0.38 * distant) * soft * 1.52;
              }

              // (C) 臺灣街景 1F 店面／騎樓暖光帶（0.6–4.0 m，沿街超商與騎樓店面點亮城市底層）
              float shopBand = step(0.6, yy) * step(yy, 4.0) * smoothstep(0.08, 0.16, fract(uCoord / 5.5)) * (1.0 - smoothstep(0.84, 0.92, fract(uCoord / 5.5)));
              float shopOn = step(hsh(vec3(floor(uCoord / 5.5), 0.5, vBid)), 0.42);
              vec3 shopCol = mix(vec3(1.0, 0.80, 0.50), vec3(1.0, 0.94, 0.84), step(0.55, hsh(vec3(floor(uCoord / 5.5), 2.1, vBid))));
              if (CITY_STYLE == 1 && uMode < 0.5 && vShop == 1.0) {
                shopOn = 1.0;
                shopCol = vec3(1.08,1.12,0.96);
              }
              nightEmit += shopCol * street * streetScale * mix(shopBand * shopOn, 0.23 * exp(-abs(yy - 2.0) / 2.2), distant) * 1.28;
            }

            // (D) 超高樓航空警示紅燈（≥ 140 m 塔頂屋緣微紅光點）
            if (vH >= 140.0 && wall > 0.5 && yy > vH - 1.0 && abs(uCoord) < 0.65) {
              float pulse = 0.65 + 0.35 * sin(uWeatherTime * 2.4 + vBid);
              nightEmit += vec3(1.0, 0.16, 0.12) * pulse * 0.65;
            }

            // (E) 地標橋梁夜間建築投光（關渡大橋紅拱、淡江大橋主塔拉索、大直橋等，aH = -2）
            if (vH == -1.0) nightEmit += vec3(0.42, 0.33, 0.24);
            if (vH < -1.5) {
              vec3 brGlow = hasLmCol > 0.5 ? mix(vec3(1.0, 0.76, 0.44), vColor * 1.6 + vec3(0.35, 0.18, 0.08), uLandmarkColor) : vec3(1.0, 0.80, 0.50);
              nightEmit += brGlow * 0.62;
            }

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
        }`);
  };
  m.customProgramCacheKey = () => 'bld-v5-' + st.id;
  return m;
}

// 升級水體材質：支援深淺漸層（圖 1 翡翠樹脂）、細白岸線（圖 2 壓克力）、深霧面暖反光樹脂（圖 4 暖光）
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
  const u = {
    uRegionTint: st.id === 'city' ? regionTint : neutralTint, uMode: exprUniforms.uMode,
    uCoastDetails: st.id==='city' ? landscapeEnabled : {value:false},
    uFarmSun: exprUniforms.uSunDir, uPondTime: pondTime, uPondDistrict: pondDistrict, uFarm: farmMap, uFarmEnabled: farmEnabled, uFarmReveal: farmReveal, uCoast: { value: coast }, uSeaSpan: { value: 2 * half * S }, uSwell: { value: swell }, uSeaTime: seaClock, uSeaOpacity: seaOpacity, uSeaRange: { value: seaRange }, uLevel: { value: (SEA ?? -1e6) * S },
    uShallow: { value: new THREE.Color(w.color) },
    uDeep: { value: new THREE.Color(w.deep || w.color) },
    uShoreC: { value: new THREE.Color(w.shore || '#ffffff') },
    uShoreI: { value: w.shoreI ?? 0.3 },
    uSheenC: { value: new THREE.Color(w.sheen || '#ffd199') },
    uSheenI: { value: w.sheenI ?? 0.0 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, weather.uniforms, { uNight: litNight });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uLevel; varying float vMarine; attribute float aDepth; attribute float aShore; varying float vMeshDepth; varying float vMeshShore; varying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMarine = abs(position.y - uLevel) < 0.00001 ? 1.0 : 0.0; vMeshDepth = aDepth; vMeshShore = aShore; vWPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nvarying float vMarine; uniform bool uCoastDetails; uniform float uMode, uPondTime; uniform vec3 uFarmSun, uRegionTint; uniform float uCloud; uniform float uFarmReveal; uniform bool uFarmEnabled, uPondDistrict; uniform sampler2D uFarm, uSwell, uCoast; uniform float uSeaSpan; uniform float uSeaTime, uSeaOpacity, uSeaRange; uniform vec3 uShallow, uDeep, uShoreC, uSheenC; uniform float uShoreI, uSheenI, uNight, uRain, uWeatherTime; varying float vMeshDepth; varying float vMeshShore; varying vec3 vWPos;`)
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
          vec2 a = texture2D(uSwell, p * 1.74 + windBand * 0.08 - drift).rg - 0.5;
          mat2 spin = mat2(0.81, 0.586, -0.586, 0.81);
          vec2 b = texture2D(uSwell, spin * p * 4.9 + drift.yx + a * 0.06).rg - 0.5;
          seaSlope = (a + 0.68 * (b * spin)) * (0.38 + windBand * 0.34);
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
        wc *= mix(1.0, 0.35, uNight);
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
        diffuseColor.rgb = wc;
        #include <color_fragment>`)
      .replace('#include <opaque_fragment>', `
        if (uPondDistrict) outgoingLight -= (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * (0.88 * farmWater);
        #include <opaque_fragment>`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, uPondDistrict ? 0.43 : 0.38, farmWater);`)
      .replace('#include <normal_fragment_maps>', SEA === null ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
        if (vMarine > 0.5) normal = normalize(mat3(viewMatrix) * vec3(seaSlope.x, 1., seaSlope.y));`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        {
          // 岸線暖光微反射＋夜間城市水岸碎金倒影波光
          float nearBank = smoothstep(0.68, 0.98, vShore) * (1.0-farmWater);
          if (uSheenI > 0.01) {
            totalEmissiveRadiance += uSheenC * nearBank * (0.45 + 0.55 * uNight) * uSheenI * 0.35;
          }
          if (uNight > 0.02) {
            // 有機細碎水岸金光倒影（雙頻雜訊，完全無規則斜條紋）
            float n1 = vnoise2(vWPos.xz * 24.0 + vec2(uWeatherTime * 0.18, -uWeatherTime * 0.12));
            float n2 = vnoise2(vWPos.xz * 68.0 - vec2(uWeatherTime * 0.25, uWeatherTime * 0.15));
            float sparkle = smoothstep(0.32, 0.85, n1 * 0.6 + n2 * 0.4);
            float cityRef = smoothstep(0.42, 0.98, vShore) * (0.28 + 0.72 * sparkle) * (0.42 + 0.35 * uRain);
            totalEmissiveRadiance += vec3(1.0, 0.74, 0.40) * cityRef * uNight * 0.36;
          }
        }`);
    inlandWater(sh);
    if(lakeMap){
      sh.uniforms.uLakeDistance={value:lakeMap};
      sh.vertexShader='attribute float aInland; varying float vInland;\n'+sh.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInland=aInland;');
      // The optical gradient follows the shoreline, not the earcut triangles.
      sh.fragmentShader='uniform sampler2D uLakeDistance; varying float vInland;\n'+sh.fragmentShader;
    }
  };
  m.customProgramCacheKey = () => 'water-v6-' + (lakeMap ? 'inland-' : '') + st.id;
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
    floor: new THREE.MeshStandardMaterial({ color: st.floor.color || '#fff', roughness: 0.95 }),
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
  const sh = st.shell;
  if (sh && sh.kind === 'transmission') {
    M.shell = new THREE.MeshPhysicalMaterial({
      color: sh.color, metalness: 0, roughness: sh.rough, transmission: 1, thickness: sh.thickness, ior: sh.ior,
      attenuationColor: new THREE.Color(sh.attn), attenuationDistance: sh.attnDist || 8,
      clearcoat: sh.clearcoat || 0, clearcoatRoughness: 0.05, specularIntensity: sh.spec ?? 0.5, envMapIntensity: sh.envI ?? 0.6,
    });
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
    tpac: 'civic', tnt: 'civic', kmc: 'civic', taozhu: 'comm',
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
const WEATHER_NAMES = { satellite:'衛星雲影', clear: '晴朗', cloudy: '多雲', drizzle: '細雨', rain: '驟雨' };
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
canvas.addEventListener('pointerdown', (e) => { downXY = e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey ? [e.clientX, e.clientY] : null; hideTooltip(); });
canvas.addEventListener('pointerleave', hideTooltip);
canvas.addEventListener('pointercancel', () => { downXY = null; hideTooltip(); });
canvas.addEventListener('pointermove', (e) => {
  if (!$('hoverInfo').checked || e.buttons || e.pointerType === 'touch' || downXY) { hideTooltip(); return; }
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
  if (mounted) {
    if (!stand) { stand = displayStand(W); solid.add(stand.group); }
    stand.wood.color.set(frameColors[frameType]);
    base.visible = false;
    floorY = -0.059*W;
  }
  if (stand) stand.group.visible = mounted;
  floor.visible = mounted || !st.floor.shadowOnly;
  shadowFloor.visible = !mounted && !!st.floor.shadowOnly && !st.floor.baked;
  contact.visible = mounted || !!st.floor.shadowOnly;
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
function nightAmount(t) {
  return $('dayFilm').checked && cityTime<12 ? 1-sstep(6,12,cityTime) : sstep(.76,.93,t);
}
function sunAt(T) {
  const s = Math.min(1, T / 0.8);
  return { az: 75 + 210 * s, el: Math.max(1.5, Math.min(62 * Math.sin(Math.PI * s), 36 + 14 * Math.sin(Math.PI * s))) };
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
    sunAz: lerpAngle(az, n.sunAz, nk), sunEl: lerpN(st.id === 'ink' ? el * 0.44 : card || studio ? el * 0.68 : el, n.sunEl, nk),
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

function applyLook(fastDrag = false, weatherOnly = false) {
  const st = current;
  const p = timeLook(st, tTime);
  // 棚燈只調整既有光源，不增加投影燈或改動城市的時間與窗燈。
  const mounted = frameType !== 'off';
  if (mounted && lightMode !== 'sun') {
    const soft = lightMode === 'soft';
    Object.assign(p, {
      sunAz: soft ? 218 : 54, sunEl: soft ? 52 : 24, sun: soft ? '#fff3df' : '#ffe0b9',
      sunI: soft ? 2.08 : 3.35, sky: '#e4efff', gnd: '#b2a493', hemiI: soft ? 0.65 : 0.45,
      fillAz: 132, fillI: soft ? 0.38 : 0.22, rim: '#dceaff', rimI: 0.38,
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
  const cloudK = weather.uniforms.uCloud.value;
  const rainK = weather.uniforms.uRain.value;

  // 天氣氛圍微調（多雲柔化直射光、下雨加冷灰霧氣與陰雨氛圍）
  const bgCol = new THREE.Color(p.bg);
  bgCol.lerp(lerpC('#cfd5dc', '#0c1320', nightK), cloudK * 0.28);
  bgCol.lerp(lerpC('#9aa6b5', '#080e19', nightK), rainK * 0.52);
  scene.background.copy(bgCol);

  const fogCol = new THREE.Color(p.fogD > 0 ? p.fog : bgCol);
  fogCol.lerp(bgCol, rainK * 0.65);
  scene.fog.color.copy(fogCol);
  scene.fog.density = p.fogD + rainK * lerpN(0.046, 0.036, nightK) + cloudK * 0.008;

  const az = THREE.MathUtils.degToRad(p.sunAz), el = THREE.MathUtils.degToRad(p.sunEl);
  const dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
  exprUniforms.uSunDir.value.copy(dir);
  key.position.copy(dir.clone().multiplyScalar(8));
  key.target.position.set(0, 0, 0);
  key.shadow.radius = mounted && lightMode === 'soft' ? 4.5 : (st.shadowRadius ?? 1.5);
  key.color.copy(new THREE.Color(p.sun));
  if (st.id === 'city') key.color.lerp(new THREE.Color('#96c6ff'), nightK);
  key.intensity = p.sunI * (1 - 0.24 * cloudK - 0.34 * rainK);
  rim.position.set(-dir.x * 5, 2.5, -dir.z * 5);
  rim.color.copy(new THREE.Color(p.rim));
  rim.intensity = p.rimI * (1 - 0.25 * rainK);
  if (p.fillI) {
    const fa = THREE.MathUtils.degToRad(p.fillAz), fe = THREE.MathUtils.degToRad(32);
    fill.position.set(Math.cos(fe) * Math.sin(fa) * 6, Math.sin(fe) * 6, -Math.cos(fe) * Math.cos(fa) * 6);
    fill.color.set(st.id === 'warm' ? '#fff0d8' : '#eef2fa');
  }
  fill.intensity = (p.fillI || 0) * (1 - 0.3 * rainK);
  hemi.color.copy(new THREE.Color(p.sky));
  hemi.groundColor.copy(new THREE.Color(p.gnd));
  hemi.intensity = p.hemiI * (1 + 0.14 * cloudK - 0.12 * rainK);
  scene.environmentIntensity = p.env * (1 - 0.2 * rainK);
  renderer.toneMappingExposure = p.exposure;
  windowUniforms.uNight.value = p.win;
  litNight.value=p.win*cityPower.value;
  windowUniforms.uFrac.value = p.winFrac;

  // 樹冠隨夜色沉靜壓暗，保留月光下可辨識的山形層次
  const M = materialsFor(st);
  barkMat.color.set(0x76553a).lerp(M.tree, st.id === 'paper' || st.id === 'white' ? 0.74 : 0.12).multiplyScalar(1 - 0.6*nightK);
  treeMat.color.copy(M.tree).multiplyScalar(1 - 0.64 * nightK - 0.10 * rainK);

  // 夜景、夕陽暖光與紙質透光自動開啟四分之一解析度柔光 Bloom（白天純白晴朗為 0＝零成本）
  const styleBloom = st.id === 'paper' ? 0.22 : (st.id === 'warm' ? 0.18 : 0);
  bloomExtractMat.uniforms.uThresh.value = lerpN(0.78, 0.24, nightK);
  bloomStrength = Math.max(styleBloom, nightK * (0.63 + 0.16 * rainK));

  if (mounted) {
    floor.material.color.set(frameType === 'black' ? '#b1a89c' : '#d5cec1').multiplyScalar(p.floorK);
  } else if (!st.floor.shadowOnly) {
    floor.material.color.set(st.floor.color).multiplyScalar(p.floorK * (1 - 0.12 * rainK));
    if (st.id === 'city') floor.material.color.lerp(new THREE.Color('#55769b'), nightK);
  }
  const shWeather = 1 - 0.30 * cloudK - 0.25 * rainK;
  shadowFloor.material.opacity = (st.floor.shadow || 0.2) * p.shadowK * shWeather;
  bakedShadow.material.color.copy(lerpC('#7d776d', '#03060c', nightK));
  bakedShadow.material.opacity = (st.floor.shadow || 0.2) * p.shadowK * shWeather;
  contact.material.opacity = mounted ? 0.46 : (st.floor.contact || 0) * p.shadowK;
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
  treeMat.color.copy(M.tree);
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
  const h = T <= 0.8 ? 6 + (T / 0.8) * 12 : 18 + ((T - 0.8) / 0.2) * 6;
  const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
function syncTimeQuick(T) {
  const k = T >= 0.85 ? '0.96' : T >= 0.65 ? '0.74' : '0.40';
  document.querySelectorAll('#timeQuick button').forEach(b => markSelected(b, b.dataset.t === k));
}
function setTime(T, instant = false) {
  $('dayFilm').checked=false;
  tTimeTarget = T;
  syncTraffic();
  $('time').value = T;
  $('timeLabel').textContent = clockLabel(T);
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
    src.poi ? `POI 分色：${src.poi.label}（${src.poi.license}）` : null,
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
document.querySelectorAll('#weatherPicker button').forEach(b => b.onclick = () => {
  closeSatellite();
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
    const next = buildingGeometry(blds, surf, feats);
    markFrontages(next, pois, picker2D, blds, finishes);
    wallFrames(next, blds, picker2D);
    bldGeo.dispose();
    buildings.geometry = bldGeo = next;
    tops.set(next.userData.tops);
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
$('time').oninput = (e) => setTime(+e.target.value);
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
  const growthRow=$('grow').parentElement;
  auto.append(...direction.children);
  direction.append(editor,growthRow,auto);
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
    if ($('fireOn').checked) $('fireOn').click();
    // Start from the selected sun position instead of cutting to midnight.
    if (filmFrame===null && !opening) {
      cityTime=(tTime<=.8 ? 12+30*tTime : 36+60*(tTime-.8))%48;
    }
    playFilm();
  }
  else {
    // The manual dial has no pre-dawn hours. Match its evening brightness.
    const manual=cityTime<12 ? .76+.17*(1-THREE.MathUtils.clamp((cityTime-6)/6,0,1)) : tTime;
    setTime(manual,true);
  }
};
function directFrame() {
  if (shotView) cameraPass(cityTime);
  if (dayFilm.checked) {
    const hour=cityTime/2;
    tTime=tTimeTarget=hour<6?0:hour<18?(hour-6)/15:.8+(hour-18)/30;
    $('time').value=tTime;
    const label=new Date(Math.floor(hour*60)*60000).toISOString().slice(11,16);
    if ($('timeLabel').textContent!==label) {
      $('timeLabel').textContent=label;
      syncTimeQuick(hour<5?1:tTime);
      updateDockSummary();
    }
    applyLook(filmFrame===null);
    syncTraffic();
    if (trafficPreference===null) {
      // Dusk traffic builds, then subsides after the evening rush.
      const rush=sstep(15,19,hour)*(1-sstep(20,24,hour));
      const opacity=.44*rush*nightAmount(tTime);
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
  if (index!==null) cityEpoch=0;
  lastCityTick=null;
  if (opening && index!==null) openingSeconds=index/24;
  else if(index!==null) cityTime=(index%1152)/24;
  if (!opening) tickCity(performance.now(),windowUniforms.uNight.value);
  walkers?.userData.update?.(cityTime,true);
  dirty=true;
  wakeFrame();
  return cityTime;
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
      transitLayer = await makeTransit({ P:P_PROJ, surf, ring:clipRing, pois, blds, buildings, roads, feats, water, trees, lowPower, reserved:(x,y)=>!!placePlan?.covers(x,y), picker:picker2D, tops, readyPois });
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
$('composition').onchange = e => {
  if (e.target.value.startsWith('place-')) {
    const v=places.frame(Number(e.target.value.slice(6)));
    const [x,y,z]=v.target;
    VIEWS.place={az:152,el:32,dist:v.dist,target:[x,y*exag,z]};
    setView('place');
  } else bestView(e.target.value);
  e.target.value = '';
  wakeFrame();
};
$('resetViewBtn').onclick = () => automatic ? bestView() : setView('float');
$('quickLook').onchange = e => {
  const id = e.target.value;
  setMode('style');
  setStyle(id === 'white' ? 'white' : id === 'sunset' ? 'warm' : 'city');
  setFocus(id === 'tilt' ? 'tilt' : 'off');
  setTime(id === 'night' ? 0.96 : id === 'sunset' ? 0.74 : 0.40);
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
    const [lon,lat] = P_PROJ.inv(portrait.rect.cx,portrait.rect.cy);
    posterMeta = { ...meta, title: portrait.lm_name, center: { lon, lat } };
  }
  try {
    return exportPosterPNG({
      canvas, meta: posterMeta, hasForest: $('forestChk').checked || $('mountainChk').checked, hasTrails: !!trails?.length, styleName: current.name, modeName: MODE_NAMES[exprMode] || '原色',
      timeLabel: clockLabel(tTimeTarget), weatherName: WEATHER_NAMES[weather.mode()] || '晴朗',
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
        try { renderMain(true); } finally { farmReveal.value = reveal; }
      },
    });
  } finally {
    if (resized) {
      renderer.setDrawingBufferSize(size.x,size.y,ratio);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      renderMain();
    }
  }
}
$('expPoster').onclick = withExportBusy($('expPoster'), savePoster);
$('expStl').onclick = withExportBusy($('expStl'), () => exportSTL({
  terrain, walls, buildings, waterMesh, exag, bottomY: wallBottom, half, clipRing, meta, targetSizeMm: 150,
}));
$('expGlb').onclick = withExportBusy($('expGlb'), () => exportGLB({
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
  const label = next ? '節能' : '精緻';
  $('qualityLabel').textContent = quality.value === 'auto' ? '自動 · ' + label : label;
  $('qualityHint').textContent = next ? '限制畫面像素、陰影和動態更新頻率。' : '提高畫面與陰影解析度，耗電量較高。';
  if (next === lowPower) return;
  slowFrames = 0;
  finishGrowth(false);
  lowPower = next;
  setLandscape();
  crowdCache?.invalidate();
  disposePostTargets();
  key.shadow.map?.dispose();
  key.shadow.map = null;
  key.shadow.mapSize.setScalar(shadowResolution());
  currentDpr = displayDpr();
  renderer.setDrawingBufferSize(innerWidth, innerHeight, currentDpr);
  refreshTrees();
  dirty = true;
  wakeFrame();
}
quality.onchange = () => {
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
let viewChanged=false, motionFrames=0, slowFrames=0, lastMotion=-Infinity;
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

// 連續移動期間才觀察幀距，避免每次操作都重建 Retina 畫布與離屏紋理。
// 慢幀累積達門檻才降一級，待鏡位穩定再恢復，避免來回切換。
function updateResolution(now) {
  const gap=now-lastMotion;
  // 縮放折返處可能好幾幀才觸發一次 change。用實際 RAF 間隔判斷掉幀。
  const frameTime=now-lastCrowdFrame;
  lastCrowdFrame=now;
  if (viewChanged) {
    if (gap>350) motionFrames=slowFrames=0;
    if (motionFrames>0 && slowFrames<6) {
      slowFrames=Math.max(0,slowFrames+(frameTime>22 ? 1 : -1));
    }
    motionFrames++;
    lastMotion=now;
  } else if (gap>220) motionFrames=slowFrames=0;
  const maxDpr = displayDpr();
  // 節能裝置的 DPR 上限是 1.25，也要能在連續掉幀時降載。
  // 鏡頭穩定 220 ms 後恢復原解析度，幾何、貼圖和匯出均不降級。
  const ratio = slowFrames >= 6 && (lowPower || maxDpr > 1.4)
    ? maxDpr * (lowPower ? 0.8 : 0.84) : maxDpr;
  if (currentDpr===ratio) return;
  currentDpr=ratio;
  renderer.setPixelRatio(ratio);
  dirty=true;
}

// ---------- 主迴圈：靜止時零重繪；動態 DPR 保護流暢度 ----------
let dirty = true;
let frames = 0;
let perfRec = null;
function frame(now) {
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
  const advancing=cityRunning && (opening || movie?.active || directing() || cityLayers.size || transitLayer?.moving() || walkers?.visible);
  if (advancing) tickCity(now,nightAmount(tTime));
  else {
    lastCityTick=null;
    if (dirty && !opening) for (const layer of cityLayers) layer.seek(cityTime,nightAmount(tTime));
  }
  const nightK = nightAmount(tTime);
  const wPrevC = weather.uniforms.uCloud.value, wPrevR = weather.uniforms.uRain.value;
  const weatherAnim = weather.update(now, exag, nightK, exprUniforms.uSunDir.value);
  if (weather.uniforms.uCloud.value !== wPrevC || weather.uniforms.uRain.value !== wPrevR) {
    applyLook(false, true);
  }
  const tSec = now * 0.001;
  let overlayAnim = updateMoment?.(now, viewChanged || crowdChanged) ?? false;
  if (fireworks?.update(now)) overlayAnim=true;
  if (wonders?.update(now)) overlayAnim=true;
  if (advancing) overlayAnim=true;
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
  const riceWindOn = farmEnabled.value && rice.uRiceWind.value;
  const breeze = ($('treeBreeze').checked && treeInst.userData.count > 0) || riceWindOn;
  treeWind.value = breeze ? 1 : 0;
  if (breeze && tSec - treeClock.value >= 1 / (lowPower ? 12 : 24)) {
    treeClock.value = rice.uRiceTime.value = tSec;
    overlayAnim = true;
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
  const bob = floatOn && frameType === 'off';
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
  const moved = !resting && controls.update();
  if (!perfRec) updateResolution(now);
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
  transitLayer?.update(streetDist,nightK*cityPower.value);
  if (!facades && current.id === 'city' && streetDist < 1.65 && blds.length) {
    const district = districtDetails(blds, surf, null, clipRing, lowPower);
    facades = new THREE.Mesh(district.geometry, buildings.material);
    facades.name = 'facades';
    facades.receiveShadow = true;
    model.add(facades);
  }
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
  renderMain(false, resting && overlayAnim && !weatherAnim);
  drawPlaceLabels?.(camera, model);
  lastDraw = now;
  if (perfRec) perfRec.cpu.push(performance.now() - c0);
  frames++;
}

// ---------- 截圖／自動化 API ----------
function snapshot() {
  const cameraValues = [...camera.position.toArray(), ...controls.target.toArray()].map(n => +n.toFixed(6));
  const params = new URLSearchParams({
    v:'1', land:landscapeMode.value, labels:+$('landscapeLabels').checked, cam:cameraValues.join(','), time:tTimeTarget, exag, weather:weather.mode()==='satellite' ? manualWeather : weather.mode(),
    dof:focusMode, glass:+$('glass').checked, studio:frameType, lens:focal, light:lightMode,
    layers:shareLayers.filter(id => $(id).checked).join(','),
  });
  for (const id of ['seaClear','seaScale','riceStage','farmMode']) params.set(id,$(id).value);
  if (weather.mode()==='satellite') params.set('cloud',weather.uniforms.uCloud.value.toFixed(3));
  return params.toString();
}
function restoreShot() {
  const strength = Number(shot.get('cloud'));
  if (strength >= .08 && strength <= .8) {
    manualWeather = weather.mode();
    weather.applySatelliteObservation({sceneCloudStrength:strength},true);
    satStatus.hidden = false;
    satStatus.textContent = '沿用分享畫面的雲影強度。勾選衛星雲圖可更新。';
    syncCloudLight();
  }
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
  setStyle: (id) => (setStyle(id), 'ok'),
  style: () => current.id,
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
  setWeather: (w, instant = true) => { closeSatellite(); setWeather(w, instant); weather.update(performance.now(), exag, windowUniforms.uNight.value, exprUniforms.uSunDir.value); applyLook(false); return 'ok'; },
  setNight: (on, instant = true) => (setNight(on, instant), 'ok'),
  setTime: (T, instant = true) => (setTime(T, instant), 'ok'),
  setGlass: (on, instant = true) => (setGlass(on, instant), 'ok'),
  setFloat: (on) => ((floatOn = !!on), ($('floatChk').checked = floatOn), (!floatOn && (model.position.y = solid.position.y = ground.position.y = 0)), (dirty = true), 'ok'),
  setRail,
  setTraffic: (on) => { trafficPreference = !!on; syncTraffic(); return trafficOverlay.count; },
  setHeightMode: (rampId = 'skyline', minM = 0) => { heightRampId = rampId; heightMinM = minM; setMode('height'); return 'ok'; },
  exportPoster: savePoster,
  exportSTL: (mm = 150) => exportSTL({ terrain, walls, buildings, waterMesh, exag, bottomY: wallBottom, half, clipRing, meta, targetSizeMm: mm }),
  exportGLB: () => exportGLB({ terrain, walls, buildings, waterMesh, waterWall, seaAlpha: seaOpacity.value, base: current.base ? base : null, exag, meta }),
  setExag: (v) => { exag = Math.min(3, Math.max(1, +v || 1)); $('exag').value = exag; layout(); rebakeAO(); return exag; },
  setView: (v = 'hero') => (setView(v), 'ok'),
  setStudio: configureStudio, standView, landmarkView,
  setCamera: (az, el, dist, target = [0, 0.06, 0]) => ((VIEWS._c = { az, el, dist, target }), setView('_c'), 'ok'),
  clean: (on = true) => (document.body.classList.toggle('clean', on), 'ok'),
  frames: () => frames,
  poiCounts: () => ({ ...poiCounts }),
  _dbg: () => ({ THREE, renderer, scene, camera, terrain, buildings, treeInst, walls, waterMesh, key, model, solid, ground, blds }),
  perf: (opt) => perfRun(opt).then((r) => JSON.stringify(r)),
  // 供外層 app.js 擷取縮圖前同步繪製一格（搭配 preserveDrawingBuffer: false）
  renderSync: () => { renderMain(); },
  renderNow: () => { renderer.shadowMap.needsUpdate = true; renderMain(); return frames++; },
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
const initStyle = qParams.get('style') || (momentId ? 'city' : automatic ? profile.style : 'white');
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
  const layout=new URLSearchParams(window.frameElement ? parent.location.search : location.search).get('ui') ?? 'b';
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
  }
}
if (automatic && !qParams.has('view') && !qParams.has('studio')) bestView();
else setView('float');
if (Object.hasOwn(frameColors,qParams.get('studio'))) {
  $('studioPanel').open = true;
  configureStudio(qParams.get('studio'), qParams.get('light') || 'soft', Number(qParams.get('lens') || 50));
} else setLens(Number(qParams.get('lens')));
if (qParams.get('view') === 'landmark') landmarkView();
if (tower101 && qParams.get('view') === 'tower') $('towerView').click();
if (qParams.get('mode')) setMode(qParams.get('mode'));
if (qParams.get('weather')) setWeather(qParams.get('weather'), true);
for (const b of $('weatherPicker').children) markSelected(b, b.dataset.w === weather.mode());
if (qParams.get('home')) {
  const nums = qParams.get('home').split(',').map(Number);
  if (nums.length >= 2 && nums.every(Number.isFinite)) window.__diorama.setHome(nums[0], nums[1], 600, false);
}
$('exagLabel').textContent = `${exag.toFixed(1)}×`;
updateDockSummary();
readyPois = enrichCuratedPois();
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
requestAnimationFrame((t) => { frame(t); T_READY = performance.now(); window.__diorama.ready = true; warmLighting(); });
