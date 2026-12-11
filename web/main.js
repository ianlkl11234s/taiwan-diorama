// 互動微縮地景模型：載資料包 → 建實心塊（頂面地形＋建物＋樹、四面剖面、外殼）→ 風格／時間（日夜）／誇大。
// 第三輪：風格只留「白色漂浮」（主打）、霧玻璃箱、樹脂沙層；道路下切、高架、101 竹節、廟宇、水塔與加蓋。
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  S, HeightGrid, buildSurface, terrainGeometry, wallGeometry, buildingGeometry,
  waterGeometry, waterWallGeometry, treeMesh, bakeTerrainAO, cutRoads,
} from './geometry.js';
import { STYLES, WINDOW } from './styles.js';
import { strataTexture, contactShadowTexture, groundMaskTexture, streetLightTexture } from './textures.js';

// 資料包：?pack=<名稱>（外層頁面用 iframe 載入時帶入；這是頁面之間的接線，不是給使用者切換用的選項）
const PACK_NAME = new URLSearchParams(location.search).get('pack') || 'xiangshan-xinyi';
const PACK = `../data/packs/${encodeURIComponent(PACK_NAME)}/`;
const TERRAIN_SEG = 512;       // 頂面網格段數（2^k，自適應三角網需要；3 km / 512 = 5.9 m，路面下切需要比 6 m 細）
const TERRAIN_ERR = 0.5;       // 自適應三角網的高程誤差上限（公尺，誇大前）：比路面下切 0.9 m 小，路緣留著（1.0 會把路緣抹掉）
const TREE_LOD_DIST = 2.2;     // 相機離目標超過這個距離（世界單位＝km）樹冠改用 20 面球
const CURB_M = 0.9;            // 車道比街廓低多少公尺（實際尺度，再乘垂直誇大）
const WALL_BOTTOM = -0.22;     // 剖面牆底（世界單位，不隨誇大）
const DEFAULT_EXAG = 1.5;      // 舊資料包沒有 suggest_exag 時用
const $ = (id) => document.getElementById(id);

// ---------- 載入 ----------
// ?gen=<key>：外層頁在瀏覽器裡生成的資料包（window.parent.__dioramaPacks[key]），複製一份再用（下面會就地改高程）
const GEN = new URLSearchParams(location.search).get('gen');
const genPack = GEN ? structuredClone(window.parent?.__dioramaPacks?.[GEN]) : null;
if (GEN && !genPack) throw new Error('找不到生成的資料包：' + GEN);
const meta = genPack ? genPack.meta : await (await fetch(PACK + 'meta.json')).json();
const getJSON = (f, dflt) => (f ? fetch(PACK + f).then((r) => r.json()) : Promise.resolve(dflt));
const [hBuf, blds, tBuf, water, roads, landuse, feats] = genPack
  ? [genPack.height, genPack.buildings, genPack.trees, genPack.water, genPack.roads, genPack.landuse, genPack.features]
  : await Promise.all([
    fetch(PACK + meta.height.file).then((r) => r.arrayBuffer()),
    getJSON(meta.buildings.file, []),
    fetch(PACK + meta.trees.file).then((r) => r.arrayBuffer()),
    getJSON(meta.water.file, []),
    getJSON(meta.osm?.roads_file, []),
    getJSON(meta.osm?.landuse_file, []),
    getJSON(meta.features?.file, { elevated: [], tanks: [] }),
  ]);
const T_FETCHED = performance.now();   // 效能量測：資料包下載完
const grid = new HeightGrid(meta, hBuf);
const half = meta.size_m / 2;
// 顯示基準：所有高程減掉 base_m（日月潭這種高海拔的方塊才不會變成一根柱子）；畫面文字仍寫真實海拔
const BASE = meta.base_m || 0;
if (BASE) for (let k = 0; k < grid.data.length; k++) grid.data[k] -= BASE;
for (const w of water) { if (w.level !== undefined) { w.level -= BASE; w.bottom -= BASE; } }
const SEA = meta.sea ? (meta.sea.level_m || 0) - BASE : null;
const surf = buildSurface(grid, half, TERRAIN_SEG, water, SEA);
const KS = meta.size_m / 2400;   // 視角、陰影範圍依邊長縮放（以 2.4 km 為基準）
const trees = new Float32Array(tBuf);

// OSM 道路／綠地／鋪面烘成一張遮罩貼在頂面（不另建網格：省效能、不會 z-fighting），
// 同一張遮罩在 CPU 端讀回，用來把車道往下切（高低差）。
const groundTex = groundMaskTexture(roads, landuse, half);
cutRoads(surf, groundTex.userData.image, CURB_M);

// 方向驗證：檢查點用同一套取樣比對資料包寫的高程（防地形與建物互相鏡像）
for (const ck of meta.checks) {
  const z = grid.bicubic(ck.x, ck.y) + BASE;
  console.log(`[check] ${ck.name} x=${ck.x} y=${ck.y} 網頁取樣=${z.toFixed(2)} m／資料包=${ck.z_grid} m`, Math.abs(z - ck.z_grid) < 5 ? 'OK（雙三次與雙線性差幾公尺屬正常）' : '⚠ 不符，檢查方向');
}

// ---------- 場景 ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;   // PCF＋radius：可依風格調柔邊（PCFSoft 不吃 radius）
renderer.shadowMap.autoUpdate = false;   // 靜態陰影：光或幾何變了才重算

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xffffff, 0);
scene.background = new THREE.Color();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.05, 80);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.minDistance = 0.6;
controls.maxDistance = 11 * Math.max(1, 0.85 / camera.aspect);   // 直式螢幕要能拉得更遠
controls.maxPolarAngle = THREE.MathUtils.degToRad(80);   // 不能鑽到底下
controls.autoRotateSpeed = 0.6;

// 方位 az：相機在目標的哪個方向（從北順時針，度）
const VIEWS = {
  hero: { az: 140, el: 29, dist: 6.1, target: [0, 0.06, 0] },                 // 3/4 斜俯視，從東南看
  close: { az: 100, el: 37, dist: 3.4, target: [-0.18, 0.1, 0.04] },          // 近景：山在左前、101 在右上
  float: { az: 145, el: 24, dist: 6.6, target: [0, -0.02, 0] },               // 白色漂浮：稍低，看得到底下的影子
  d101: { az: 128, el: 14, dist: 1.25, target: [-0.565, 0.33, -0.343] },      // 特寫：101 竹節
  dElev: { az: 300, el: 30, dist: 0.3, target: [-0.42, 0.03, -0.47] },       // 特寫：信義區人行空橋（橋面＋橋墩）
  dRoof: { az: 160, el: 40, dist: 0.36, target: [-0.525, 0.03, 0.375] },      // 特寫：老公寓屋頂水塔與加蓋
};
// 一般視角依邊長縮放（特寫是象山這一塊專用的座標，不縮）
{
  // 高山的方塊比較高：相機再拉遠一點（以象山 185 m 為基準）
  const tall = 1 + Math.max(0, ((meta.height.max_m - (meta.base_m || 0)) * (meta.suggest_exag || DEFAULT_EXAG) - 300) / 1000) * 0.6;
  for (const k of ['hero', 'close', 'float']) { VIEWS[k].dist *= KS * tall; VIEWS[k].target = VIEWS[k].target.map((v) => v * KS); }
}
function setView(name) {
  const v = VIEWS[name];
  const az = THREE.MathUtils.degToRad(v.az), el = THREE.MathUtils.degToRad(v.el);
  const dist = v.dist * Math.max(1, 0.85 / camera.aspect);   // 直式手機螢幕：拉遠，整塊放得進畫面
  controls.target.set(...v.target);
  camera.position.set(
    v.target[0] + dist * Math.cos(el) * Math.sin(az),
    v.target[1] + dist * Math.sin(el),
    v.target[2] - dist * Math.cos(el) * Math.cos(az),
  );
  controls.update();
  dirty = true;
}

// 光：陰影貼圖 4096、PCF 柔邊半徑依風格；靜態，光或幾何變了才重算
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
const key = new THREE.DirectionalLight(0xffffff, 2);
key.castShadow = true;
key.shadow.mapSize.set(4096, 4096);
Object.assign(key.shadow.camera, { left: -2.0 * KS, right: 2.0 * KS, top: 2.0 * KS, bottom: -2.0 * KS, near: 0.1, far: 20 });
key.shadow.bias = -0.0003;
key.shadow.normalBias = 0.0025;
const rim = new THREE.DirectionalLight(0xffffff, 0.5);
// 柔光箱補光（只在白色漂浮）：太陽方位偏 110°、仰角 32° 的大面積斜上方光，不投影；正午時把建物側面與坡向拉出明暗
const fill = new THREE.DirectionalLight(0xffffff, 0);
scene.add(hemi, key, key.target, rim, fill);

// ---------- 幾何 ----------
const model = new THREE.Group();   // 會被垂直誇大的部分：地形、建物（含高架、水塔）、樹、水面
const solid = new THREE.Group();   // 不隨誇大縮放：側牆（自己重算）、底座、外殼
const ground = new THREE.Group();  // 地板、投影（白色漂浮時整組緩慢上下，看起來像模型在浮）
scene.add(model, solid, ground);

const terrainGeo = terrainGeometry(surf, TERRAIN_ERR);
const terrain = new THREE.Mesh(terrainGeo);
terrain.receiveShadow = true; terrain.castShadow = true;
model.add(terrain);

const bldGeo = buildingGeometry(blds, surf, feats);
const buildings = new THREE.Mesh(bldGeo);
buildings.castShadow = true; buildings.receiveShadow = true;
model.add(buildings);

const waterMesh = new THREE.Mesh(waterGeometry(water, surf));
waterMesh.receiveShadow = true;
model.add(waterMesh);
const hasWater = water.length > 0 || SEA !== null;

const treeMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
const treeInst = treeMesh(trees, surf, treeMat);
treeInst.castShadow = true; treeInst.receiveShadow = true;
model.add(treeInst);

let exag = meta.suggest_exag || DEFAULT_EXAG;
const wallGeo = wallGeometry(surf, exag, WALL_BOTTOM);
const walls = new THREE.Mesh(wallGeo);
walls.receiveShadow = true; walls.castShadow = true;
solid.add(walls);
// 剖面側牆上的水下那一截（海、河、湖切到牆的地方）
let waterWall = new THREE.Mesh(waterWallGeometry(surf, exag));
waterWall.renderOrder = 2;
solid.add(waterWall);

const tops = bldGeo.userData.tops;
const maxTopM = Math.max(...tops, meta.height.max_m - BASE);

const base = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
base.receiveShadow = true; base.castShadow = true;
solid.add(base);

// 地板：霧玻璃／樹脂是有顏色的地面；白色漂浮只有影子（ShadowMaterial）＋接觸陰影，背景無縫白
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

// ---------- 白色漂浮的地面投影：烘焙的模糊投影貼圖 ----------
// 把模型沿光線方向壓扁到地面（平面投影）畫成白色遮罩，再做兩種半徑的高斯模糊、疊在一起：
// 小半徑給靠近模型的較實的影子，大半徑給往外慢慢淡掉的半影（越高的東西影子越細、模糊後就越淡，近似「離地越遠越軟」）。
// 模型不動，只有光（時間）、誇大或風格改變時才重烘；每次是一個壓扁的 draw＋8 次全螢幕模糊。
const BAKE_N = 1024, BAKE_EXT = 8;    // 貼圖解析度、涵蓋範圍（世界單位，±4）
const rtOpt = { type: THREE.HalfFloatType, depthBuffer: false };
const rtRaw = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, { type: THREE.HalfFloatType });
const rtA = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, rtOpt), rtB = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, rtOpt);
const rtSmall = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, rtOpt), rtOut = new THREE.WebGLRenderTarget(BAKE_N, BAKE_N, rtOpt);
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
      if (L > uMax) off *= uMax / L;         // 太陽很低時影子不無限拉長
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
      // 15 點高斯（sigma ≈ 半徑/2.5），uDir 已含步距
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
function bakeFloorShadow() {
  if (!current.floor.baked) return;
  const L = key.position.clone().normalize();
  flatMat.uniforms.uL.value.copy(L);
  flatMat.uniforms.uFloor.value = floorY;
  bakeCam.position.set(0, floorY + 10, 0);
  bakeCam.lookAt(0, floorY, 0);
  const hide = [shell, shellEdges, ground, base];
  const vis = hide.map((o) => o.visible);
  hide.forEach((o) => (o.visible = false));
  const bg = scene.background, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  const sAuto = renderer.shadowMap.enabled;
  scene.background = null; scene.overrideMaterial = flatMat; renderer.shadowMap.enabled = false;
  renderer.setClearColor(0x000000, 1);
  renderer.setRenderTarget(rtRaw); renderer.clear(); renderer.render(scene, bakeCam);
  scene.overrideMaterial = null; scene.background = bg; renderer.shadowMap.enabled = sAuto;
  hide.forEach((o, i) => (o.visible = vis[i]));
  // 小半徑（約 0.035 單位）→ rtSmall；大半徑（約 0.2 單位，做兩次）→ rtB
  const s = current.floor.blur || [4.5, 22];
  blurPass(rtRaw, rtA, s[0] / 7, 0); blurPass(rtA, rtSmall, 0, s[0] / 7);
  blurPass(rtSmall, rtA, s[1] / 7, 0); blurPass(rtA, rtB, 0, s[1] / 7);
  blurPass(rtB, rtA, s[1] / 7, 0); blurPass(rtA, rtB, 0, s[1] / 7);
  mixMat.uniforms.tB.value = rtB.texture; quad.material = mixMat;
  renderer.setRenderTarget(rtOut); renderer.render(quadScene, quadCam);
  renderer.setRenderTarget(null);
  renderer.setClearColor(cc, ca);
}

// 外殼：一個 box＋邊線。transmission 只在「目前風格」的這一個外殼上
const shell = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
const shellEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ transparent: true }));
solid.add(shell, shellEdges);

// ---------- 材質（依風格建、快取） ----------
const COMMON_GLSL = /* glsl */`
  float hsh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
`;
const wallUniforms = { uExag: { value: exag } };
const groundUniforms = {
  uGround: { value: groundTex },
  uLights: { value: streetLightTexture(roads, half) },
  uHalf: { value: half },
};
const windowUniforms = {
  uNight: { value: 0 },
  uWarm: { value: new THREE.Color(WINDOW.warm) },
  uCool: { value: new THREE.Color(WINDOW.cool) },
  uFrac: { value: WINDOW.frac },
};

function terrainMaterial(st) {
  const t = st.terrain;
  // shadowSide 雙面：頂面是一張薄片，預設只畫背面進陰影貼圖，地板上的影子會破成點狀
  const m = new THREE.MeshStandardMaterial({ roughness: t.rough, metalness: 0, shadowSide: THREE.DoubleSide });
  const u = {
    uLow: { value: new THREE.Color(t.low) }, uHigh: { value: new THREE.Color(t.high) }, uSlopeC: { value: new THREE.Color(t.slope) },
    uMin: { value: Math.max(meta.height.min_m - BASE, SEA ?? -1e9) }, uMax: { value: meta.height.max_m - BASE },
    uRoadC: { value: new THREE.Color(st.ground.road) }, uTrailC: { value: new THREE.Color(st.ground.trail || st.ground.road) },
    uGreenC: { value: new THREE.Color(st.ground.green) }, uPavedC: { value: new THREE.Color(st.ground.paved) },
    uGrain: { value: st.ground.grain || 0 }, uCurb: { value: st.ground.curb ?? 0.35 },
    uLampC: { value: new THREE.Color(st.ground.lamp || '#ffcf8a') }, uLampI: { value: st.ground.lampI ?? 0.6 },
    uAO: { value: terrainGeo.userData.aoTex }, uAON: { value: surf.N },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, groundUniforms, { uNight: windowUniforms.uNight });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aElev; attribute float aSlope; varying float vElev; varying float vSlope; varying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvElev = aElev; vSlope = aSlope; vXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nuniform vec3 uLow, uHigh, uSlopeC, uRoadC, uTrailC, uGreenC, uPavedC, uLampC; uniform float uMin, uMax, uHalf, uGrain, uCurb, uLampI, uNight, uAON; uniform sampler2D uGround, uLights, uAO; varying float vElev; varying float vSlope; varying vec2 vXZ;`)
      .replace('#include <color_fragment>', /* glsl */`
        float te = clamp((vElev - uMin) / max(1.0, uMax - uMin), 0.0, 1.0);
        vec3 tc = mix(uLow, uHigh, smoothstep(0.0, 1.0, te));
        tc = mix(tc, uSlopeC, smoothstep(0.12, 0.55, vSlope));
        float gr = hsh(vec3(floor(vXZ * 350.0), 1.0));
        tc *= 0.95 + 0.1 * gr;
        // OSM 地面：綠地、鋪面、道路（步道 R≈0.55 → 細而淡）
        vec2 guv = vec2(vXZ.x * 1000.0 + uHalf, -vXZ.y * 1000.0 + uHalf) / (2.0 * uHalf);
        vec3 gm = texture2D(uGround, guv).rgb;
        tc = mix(tc, uGreenC * (0.94 + 0.1 * gr), gm.g * 0.85);
        tc = mix(tc, uPavedC, gm.b * 0.9);
        float isTrail = 1.0 - smoothstep(0.6, 0.9, gm.r);
        vec3 rc = mix(uRoadC, uTrailC, isTrail);
        float grain = hsh(vec3(floor(vXZ * 2500.0), 5.0));
        rc *= 1.0 - uGrain + 2.0 * uGrain * grain;
        tc = mix(tc, rc, min(1.0, gm.r * 1.6) * mix(1.0, 0.75, isTrail));
        // 路緣：遮罩在車道邊緣變化最大的地方畫一道暗線（配合幾何下切讀出高低差）
        float px = 1.5 / 2048.0;
        float rAvg = 0.25 * (texture2D(uGround, guv + vec2(px, 0.0)).r + texture2D(uGround, guv - vec2(px, 0.0)).r
                           + texture2D(uGround, guv + vec2(0.0, px)).r + texture2D(uGround, guv - vec2(0.0, px)).r);
        float edge = clamp(abs(gm.r - rAvg) * 4.0, 0.0, 1.0) * (1.0 - isTrail);
        tc *= 1.0 - uCurb * edge;
        tc *= texture2D(uAO, (guv * uAON + 0.5) / (uAON + 1.0)).r;   // 環境遮蔽（每個網格點一個像素）
        diffuseColor.rgb = tc;
        #include <color_fragment>`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uLampC * texture2D(uLights, vec2(vXZ.x * 1000.0 + uHalf, -vXZ.y * 1000.0 + uHalf) / (2.0 * uHalf)).r * uNight * uLampI;`);
  };
  m.customProgramCacheKey = () => 'terrain-' + st.id;
  return m;
}

function wallMaterial(st) {
  const w = st.wall;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, shadowSide: THREE.DoubleSide });
  const u = { uStrata: { value: strataTexture(w.strata, 0.05, 3) }, uScale: { value: w.scale } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, wallUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSurf; attribute float aU; varying float vSurf; varying float vU; varying float vY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf; vU = aU; vY = position.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nuniform sampler2D uStrata; uniform float uScale, uExag; varying float vSurf; varying float vU; varying float vY;`)
      .replace('#include <color_fragment>', /* glsl */`
        // 上層順著地表（土層），往下漸成水平（岩層），加一點沿牆的起伏
        float d = vSurf - vY;
        float wob = 0.012 * sin(vU * 0.0042) + 0.006 * sin(vU * 0.017 + 1.7) + 0.003 * sin(vU * 0.061);
        float c = mix(d, 0.32 - vY, smoothstep(0.015, 0.2, d)) + wob;
        vec3 sc = texture2D(uStrata, vec2(0.5, fract(c * 2.2 * uScale))).rgb;
        sc = mix(sc * 0.62, sc, smoothstep(0.0, 0.004 * uExag, d));   // 最上面幾公尺是表土，深一點
        float gr = hsh(vec3(floor(vU * 0.6), floor(vY * 900.0), 2.0));
        sc *= 0.93 + 0.12 * gr;
        diffuseColor.rgb = sc;`);
  };
  m.customProgramCacheKey = () => 'wall-' + st.id;
  return m;
}

function buildingMaterial(st) {
  const b = st.building;
  const m = new THREE.MeshStandardMaterial({ color: b.color, roughness: b.rough, metalness: 0, emissive: 0x000000 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, windowUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBid; attribute float aH; attribute float aBase; varying vec3 vLP; varying vec3 vON; varying float vBid; varying float vH; varying float vBase;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position / 0.001; vON = objectNormal; vBid = aBid; vH = aH; vBase = aBase;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nuniform float uNight, uFrac; uniform vec3 uWarm, uCool; varying vec3 vLP; varying vec3 vON; varying float vBid; varying float vH; varying float vBase;`)
      .replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        float above = vLP.y - vBase;
        float isRoof = step(0.5, vON.y);
        diffuseColor.rgb *= mix(mix(0.6, 1.0, smoothstep(0.0, 14.0, above)), 1.04, isRoof);`)
      .replace('#include <emissivemap_fragment>', /* glsl */`
        #include <emissivemap_fragment>
        {
          float wall = 1.0 - step(0.5, abs(vON.y));
          vec2 tg = normalize(vec2(-vON.z, vON.x) + 1e-5);
          float u = dot(vLP.xz, tg);
          float yy = vLP.y - vBase;
          vec2 cell = vec2(floor(u / 3.2), floor(yy / 3.6));
          vec2 f = vec2(fract(u / 3.2), fract(yy / 3.6));
          float win = step(0.16, f.x) * step(f.x, 0.84) * step(0.22, f.y) * step(f.y, 0.82);
          float frac = uFrac + 0.38 * smoothstep(30.0, 250.0, vH) * step(0.05, uFrac);
          float r = hsh(vec3(cell, vBid));
          float lit = step(r, frac) * win * wall * step(3.0, yy) * step(yy, vH - 1.5);
          vec3 wc = mix(uWarm, uCool, step(0.78, hsh(vec3(cell + 3.1, vBid))));
          float flick = 0.7 + 0.6 * hsh(vec3(cell + 9.7, vBid));
          float crown = step(480.0, vH) * smoothstep(400.0, 430.0, yy) * step(yy, 449.0) * wall;   // 101 頂部一圈冠光
          totalEmissiveRadiance += (wc * lit * flick * 2.2 + vec3(1.0, 0.82, 0.55) * crown * 1.6) * uNight;
        }`);
  };
  m.customProgramCacheKey = () => 'bld-' + st.id;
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
    // 白色漂浮的水是半透明（看得到水下）；霧玻璃箱、樹脂沙層的外殼是 transmission，半透明物件透過它會消失，所以維持不透明
    water: new THREE.MeshStandardMaterial({ color: st.water.color, roughness: st.water.rough, metalness: 0.1,
      transparent: !!st.water.opacity, opacity: st.water.opacity || 1, depthWrite: !st.water.opacity }),
    // 剖面上的水：比水面再深一點，側面才讀得出「水下那一截」
    waterWall: new THREE.MeshStandardMaterial({ color: st.water.wall || st.water.color, roughness: 0.3, metalness: 0,
      transparent: !!st.water.opacity, opacity: st.water.wallOpacity || st.water.opacity || 1, depthWrite: !st.water.opacity }),
    base: st.base ? new THREE.MeshStandardMaterial({ color: st.base.color, roughness: st.base.rough }) : null,
    floor: new THREE.MeshStandardMaterial({ color: st.floor.color || '#fff', roughness: 0.95 }),
    shell: null,
  };
  const sh = st.shell;
  if (sh && sh.kind === 'transmission') {
    M.shell = new THREE.MeshPhysicalMaterial({
      color: sh.color, metalness: 0, roughness: sh.rough, transmission: 1, thickness: sh.thickness, ior: sh.ior,
      attenuationColor: new THREE.Color(sh.attn), attenuationDistance: sh.attnDist || 8,
      clearcoat: sh.clearcoat || 0, clearcoatRoughness: 0.05, specularIntensity: sh.spec ?? 0.5, envMapIntensity: sh.envI ?? 0.6,
    });
  } else if (sh && sh.kind === 'clear') {
    // 白色漂浮的清透玻璃：不用 transmission（在白背景上會整片發灰），改薄透明＋反光，靠邊線讀出玻璃
    M.shell = new THREE.MeshPhysicalMaterial({
      color: sh.color, metalness: 0, roughness: 0.02, transparent: true, opacity: sh.opacity, depthWrite: false,
      specularIntensity: 1, envMapIntensity: sh.envI ?? 1, clearcoat: 1, clearcoatRoughness: 0.02,
    });
  }
  return (cache[st.id] = M);
}

// ---------- 誇大與擺放 ----------
let current = STYLES[0];
let floorY = 0;
function layout() {
  model.scale.y = exag;
  wallUniforms.uExag.value = exag;
  // 側牆上緣重算（與頂面共用同一批邊界高程）
  const g = wallGeometry(surf, exag, WALL_BOTTOM);
  wallGeo.attributes.position.copyArray(g.attributes.position.array);
  wallGeo.attributes.aSurf.copyArray(g.attributes.aSurf.array);
  wallGeo.attributes.position.needsUpdate = wallGeo.attributes.aSurf.needsUpdate = true;
  wallGeo.computeBoundingSphere();
  g.dispose();
  waterWall.geometry.dispose();
  waterWall.geometry = waterWallGeometry(surf, exag);
  waterWall.visible = waterWall.geometry.userData.any;

  const st = current, W = meta.size_m * S;
  base.visible = !!st.base;
  if (st.base) {
    const bw = W * st.base.grow, bh = st.base.h;
    base.scale.set(bw, bh, bw);
    base.position.set(0, WALL_BOTTOM - bh / 2 + 0.0005, 0);
    floorY = WALL_BOTTOM - bh;
  } else {
    floorY = WALL_BOTTOM - st.floor.gap;   // 懸空
  }
  floor.position.y = shadowFloor.position.y = floorY;
  bakedShadow.position.y = floorY + 0.0008;
  contact.position.y = floorY + 0.001;
  contact.scale.set(W * 1.7, 1, W * 1.7);

  if (st.shell) {
    const pad = st.shell.pad, sw = W + 2 * pad;
    const top = maxTopM * S * exag + 0.035;
    const shH = top - WALL_BOTTOM + (st.base ? 0 : 0.02);
    shell.scale.set(sw, shH, sw);
    shell.position.set(0, WALL_BOTTOM - (st.base ? 0 : 0.02) + shH / 2, 0);
    shellEdges.scale.copy(shell.scale);
    shellEdges.position.copy(shell.position);
  }
  $('exagLabel').textContent = `${exag.toFixed(1)}×`;
  updateCredits();
  bakeFloorShadow();
  renderer.shadowMap.needsUpdate = true;
  dirty = true;
}

let aoTimer = null;
function rebakeAO(now = false) {
  clearTimeout(aoTimer);
  const run = () => { bakeTerrainAO(surf, blds, exag, 0.9, terrainGeo); dirty = true; };
  now ? run() : (aoTimer = setTimeout(run, 180));
}

// ---------- 光：日夜（霧玻璃／樹脂）與時間（白色漂浮） ----------
const lerpC = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
const lerpN = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function lerpAngle(a, b, t) { const d = ((b - a + 540) % 360) - 180; return a + d * t; }

// 時間 T：0＝日出、0.4＝正午、0.8＝日落、0.8–1＝入夜到深夜。太陽由東北東升起、經南方、落在西北西。
function sunAt(T) {
  const s = Math.min(1, T / 0.8);
  // 正午仰角 50°（不完全垂直，頂光時側面仍有明暗）；日出、傍晚的低角度與第三輪相同
  return { az: 75 + 210 * s, el: Math.max(1.5, Math.min(62 * Math.sin(Math.PI * s), 36 + 14 * Math.sin(Math.PI * s))) };
}
function timeLook(st, T) {
  const d = st.day, n = st.night;
  const { az, el } = sunAt(T);
  const warm = 1 - sstep(4, 32, el);                         // 低太陽偏暖
  const nk = sstep(0.78, 0.93, T);                           // 入夜程度
  const sunC = lerpC('#fff7ec', '#ffad6b', warm);
  const sunI = 0.5 + 3.3 * sstep(0, 12, el);
  return {
    bg: lerpC(lerpC(d.bg, '#f3ece4', warm * 0.6), n.bg, nk), fog: '#ffffff', fogD: 0,
    sunAz: lerpAngle(az, n.sunAz, nk), sunEl: lerpN(el, n.sunEl, nk),
    sun: lerpC(sunC, n.sun, nk), sunI: lerpN(sunI, n.sunI, nk),
    sky: lerpC(d.sky, n.sky, nk), gnd: lerpC(d.gnd, n.gnd, nk), hemiI: lerpN(d.hemiI * (0.75 + 0.25 * (1 - warm)), n.hemiI, nk),
    rim: lerpC('#ffffff', '#8fb0ff', nk), rimI: lerpN(d.rimI, n.rimI, nk),
    env: lerpN(d.env, n.env, nk), exposure: lerpN(d.exposure, n.exposure, nk),
    fillI: lerpN(0.85 * sstep(18, 48, el), 0, nk), fillAz: az + 110,
    win: nk * 0.7, winFrac: 0.1, floorK: 1, shadowK: lerpN(0.4 + 0.6 * sstep(6, 30, el), 0.45, nk),   // 太陽很低時地上的長影淡一點
  };
}
function dayNightLook(st, t) {
  const d = st.day, n = st.night, o = {};
  for (const k of Object.keys(d)) {
    o[k] = typeof d[k] === 'number' ? lerpN(d[k], n[k], t) : lerpC(d[k], n[k], t);
  }
  o.sunAz = lerpAngle(d.sunAz, n.sunAz, t);
  o.winFrac = WINDOW.frac; o.shadowK = 1;
  return o;
}

let tNight = 0, tFrom = 0, tTo = 0, tStart = 0;            // 霧玻璃／樹脂的日夜過渡
let tTime = 0.4, tTimeTarget = 0.4;                         // 白色漂浮的時間（滑桿目標，畫面平滑追上）
let shellK = 1, shellTarget = 1;                            // 玻璃開關（0–1）
let floatOn = true;
const TRANS_MS = 1600;

function applyLook() {
  const st = current;
  const p = st.timeOfDay ? timeLook(st, tTime) : dayNightLook(st, tNight);
  scene.background.copy(new THREE.Color(p.bg));
  scene.fog.color.copy(new THREE.Color(p.fog));
  scene.fog.density = p.fogD;
  const az = THREE.MathUtils.degToRad(p.sunAz), el = THREE.MathUtils.degToRad(p.sunEl);
  const dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
  key.position.copy(dir.clone().multiplyScalar(8));
  key.target.position.set(0, 0, 0);
  key.color.copy(new THREE.Color(p.sun));
  key.intensity = p.sunI;
  rim.position.set(-dir.x * 5, 2.5, -dir.z * 5);
  rim.color.copy(new THREE.Color(p.rim));
  rim.intensity = p.rimI;
  if (p.fillI) {
    const fa = THREE.MathUtils.degToRad(p.fillAz), fe = THREE.MathUtils.degToRad(32);
    fill.position.set(Math.cos(fe) * Math.sin(fa) * 6, Math.sin(fe) * 6, -Math.cos(fe) * Math.cos(fa) * 6);
    fill.color.set('#eef2fa');
  }
  fill.intensity = p.fillI || 0;
  hemi.color.copy(new THREE.Color(p.sky));
  hemi.groundColor.copy(new THREE.Color(p.gnd));
  hemi.intensity = p.hemiI;
  scene.environmentIntensity = p.env;
  renderer.toneMappingExposure = p.exposure;
  windowUniforms.uNight.value = p.win;
  windowUniforms.uFrac.value = p.winFrac;
  if (!st.floor.shadowOnly) floor.material.color.copy(new THREE.Color(st.floor.color)).multiplyScalar(p.floorK);
  shadowFloor.material.opacity = (st.floor.shadow || 0.2) * p.shadowK;
  bakedShadow.material.opacity = (st.floor.shadow || 0.2) * p.shadowK;
  bakeFloorShadow();
  contact.material.opacity = (st.floor.contact || 0) * p.shadowK;
  const L = scene.background.r * 0.3 + scene.background.g * 0.59 + scene.background.b * 0.11;
  document.body.classList.toggle('light', L > 0.45);
  renderer.shadowMap.needsUpdate = true;
  dirty = true;
}

function applyShell() {
  const st = current, M = materialsFor(st);
  const k = st.shell?.toggle ? shellK : 1;
  const on = !!st.shell && k > 0.004;
  shell.visible = shellEdges.visible = on;
  if (!st.shell) return;
  shell.material = M.shell;
  if (st.shell.toggle) M.shell.opacity = st.shell.opacity * k;
  shellEdges.material.color.set(st.shell.edge);
  shellEdges.material.opacity = st.shell.edgeOp * k;
  dirty = true;
}

function setStyle(id) {
  current = STYLES.find((s) => s.id === id) || STYLES[0];
  const M = materialsFor(current);
  terrain.material = M.terrain;
  walls.material = M.wall;
  buildings.material = M.building;
  waterMesh.material = M.water;
  waterWall.material = M.waterWall;
  treeMat.color.copy(M.tree);
  if (M.base) base.material = M.base;
  floor.material = M.floor;
  floor.visible = !current.floor.shadowOnly;
  shadowFloor.visible = !!current.floor.shadowOnly && !current.floor.baked;
  contact.visible = !!current.floor.shadowOnly;
  bakedShadow.visible = !!current.floor.baked;
  key.shadow.radius = current.shadowRadius ?? 1.5;
  shadowFloor.receiveShadow = !current.floor.baked;
  ground.position.y = 0;
  document.querySelectorAll('#picker button').forEach((b) => b.classList.toggle('on', b.dataset.id === current.id));
  // 控制列：白色漂浮用時間滑桿＋玻璃＋浮動；其他風格用白天／晚上
  $('dayNight').style.display = current.timeOfDay ? 'none' : '';
  for (const r of ['timeRow', 'glassRow', 'floatRow']) $(r).style.display = current.timeOfDay ? '' : 'none';
  document.body.classList.toggle('seamless', !!current.float);
  layout();
  applyShell();
  applyLook();
}

function setNight(on, instant = false) {
  if (current.timeOfDay) { setTime(on ? 0.97 : 0.4, instant); return; }
  const target = on ? 1 : 0;
  document.querySelectorAll('#dayNight button').forEach((b) => b.classList.toggle('on', +b.dataset.v === target));
  if (instant) { tNight = tFrom = tTo = target; applyLook(); return; }
  tFrom = tNight; tTo = target; tStart = performance.now();
}
function clockLabel(T) {
  const h = T <= 0.8 ? 6 + (T / 0.8) * 12 : 18 + ((T - 0.8) / 0.2) * 6;
  const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
function setTime(T, instant = false) {
  tTimeTarget = T;
  $('time').value = T;
  $('timeLabel').textContent = clockLabel(T);
  if (instant) { tTime = T; applyLook(); }
}
function setGlass(on, instant = false) {
  shellTarget = on ? 1 : 0;
  $('glass').checked = on;
  if (instant) { shellK = shellTarget; applyShell(); }
}

function updateCredits() {
  const src = meta.sources || {};
  const date = meta.osm?.pbf_date ? '，' + meta.osm.pbf_date.slice(0, 10) : '';
  const est = (meta.estimates || []).map((e) => e.replace(/，見 water\.json 各塊 est/, '')).concat(meta.estimates ? [] : ['主幹道路幅、高架高度、101 竹節比例、水塔與加蓋（示意）']);
  $('credits').innerHTML = [
    meta.generator !== 'browser' ? `地形：內政部 20 m 數值地形模型（${src.dem?.label.match(/\d{4}/)?.[0] || ''}）`
      : /只有 GEBCO/.test(meta.height?.source || '') ? '地形：GEBCO 2025 全球海底地形（此處沒有 20 m 數值地形）'
      : '地形：內政部 20 m 數值地形模型（2024）＋GEBCO 2025 海底地形',
    // 官方建物（例：臺中市建物圖）照實列出；GBA＋OSM 只在模型裡還有它們的建物時列（舊資料包沒有 by_src，照舊列）
    ...Object.keys(src).filter((k) => k.startsWith('buildings_')).map((k) => `建物：${src[k].label}，${src[k].license}（可商用）`),
    src.buildings !== null ? `建物${Object.keys(src).some((k) => k.startsWith('buildings_')) ? '（其餘）' : ''}：GlobalBuildingAtlas（TUM）＋OpenStreetMap，CC BY-NC 4.0（非商用）／ODbL` : null,
    '樹冠高：Meta × WRI Global Canopy Height v2（CC BY 4.0）',
    `道路、高架、綠地、水面、廟宇：© OpenStreetMap contributors（ODbL${date}）`,
    src.sea ? `海底：${src.sea.label}` : null,
    `推估與示意：${est.join('、')}；路面下切 ${CURB_M} m；隧道不畫。`,
    `地形高程與建物高度為真實資料；垂直誇大 ${exag.toFixed(1)}×（地形、建物、樹同倍率）${BASE ? `；模型底部從海拔 ${BASE} m 起算` : ''}。`,
    ...(meta.missing || []).map((m) => `未涵蓋：${m}。`),
    meta.generator === 'browser' ? `在這台瀏覽器生成（${meta.built}，${meta.build_seconds} 秒；高程用 z13 圖磚，約 17 m 一格）`
      : meta.build_seconds ? `資料包 ${meta.built}，建包 ${meta.build_seconds} 秒` : null,
  ].filter(Boolean).join('<br>');
}

// ---------- UI ----------
$('subText').innerHTML = `${meta.center.lat.toFixed(4)}°N ${meta.center.lon.toFixed(4)}°E　${(meta.size_m / 1000).toFixed(1)} km 見方<br>海拔 ${Math.max(0, meta.height.min_m).toFixed(0)}–${meta.height.max_m.toFixed(0)} m${meta.sea ? '　含海域' : ''}`;
$('titleText').textContent = meta.title;
document.title = `${meta.title}・微縮地景`;
const picker = $('picker');
for (const st of STYLES) {
  const b = document.createElement('button');
  b.dataset.id = st.id;
  b.textContent = st.name;
  b.title = st.en;
  b.onclick = () => setStyle(st.id);
  picker.appendChild(b);
}
document.querySelectorAll('#dayNight button').forEach((b) => (b.onclick = () => setNight(b.dataset.v === '1')));
$('autoRot').onchange = (e) => { controls.autoRotate = e.target.checked; dirty = true; };
$('exag').value = exag;
$('exag').oninput = (e) => { exag = +e.target.value; layout(); rebakeAO(); };
$('time').oninput = (e) => setTime(+e.target.value);
$('glass').onchange = (e) => setGlass(e.target.checked);
$('floatChk').onchange = (e) => { floatOn = e.target.checked; if (!floatOn) ground.position.y = 0; dirty = true; };

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  dirty = true;
});
controls.addEventListener('change', () => (dirty = true));

// ---------- 迴圈：靜止時不重繪 ----------
let dirty = true;
let frames = 0;
let perfRec = null;   // 量測中：每格的時間戳與 render() 的 CPU 毫秒
function frame(now) {
  requestAnimationFrame(frame);
  if (perfRec) { perfRec.t.push(now); perfRec.step?.(now); dirty = true; }
  if (tNight !== tTo) {
    const k = Math.min(1, (now - tStart) / TRANS_MS);
    tNight = k >= 1 ? tTo : tFrom + (tTo - tFrom) * (k * k * (3 - 2 * k));
    applyLook();
  }
  if (current.timeOfDay && Math.abs(tTime - tTimeTarget) > 1e-4) {
    tTime += (tTimeTarget - tTime) * 0.12;                 // 滑桿拉動時太陽平滑追上（資料 lerp，不是跳格）
    if (Math.abs(tTime - tTimeTarget) < 1e-3) tTime = tTimeTarget;
    applyLook();
  }
  if (Math.abs(shellK - shellTarget) > 1e-3) {
    shellK += (shellTarget - shellK) * 0.1;
    if (Math.abs(shellK - shellTarget) < 5e-3) shellK = shellTarget;
    applyShell();
  }
  // 白色漂浮：只移動地板與影子（模型與陰影貼圖不動），看起來像模型在緩慢上下浮動，不必每格重算陰影
  const bob = current.float && floatOn;
  if (bob) ground.position.y = 0.022 * Math.sin((now / 9000) * Math.PI * 2);
  const moved = controls.update();
  const treeGeo = camera.position.distanceTo(controls.target) > TREE_LOD_DIST * KS ? treeInst.userData.lod.far : treeInst.userData.lod.near;
  if (treeInst.geometry !== treeGeo) treeInst.geometry = treeGeo;
  if (!dirty && !moved && !controls.autoRotate && !bob) return;
  dirty = false;
  const c0 = performance.now();
  renderer.render(scene, camera);
  if (perfRec) perfRec.cpu.push(performance.now() - c0);
  frames++;
}

// 給截圖腳本用：立即設定風格、日夜／時間（跳過過渡）、玻璃、相機
window.__diorama = {
  ready: false,
  setStyle: (id) => (setStyle(id), 'ok'),
  style: () => current.id,
  setNight: (on, instant = true) => (setNight(on, instant), 'ok'),
  setTime: (T, instant = true) => (setTime(T, instant), 'ok'),
  setGlass: (on, instant = true) => (setGlass(on, instant), 'ok'),
  setFloat: (on) => ((floatOn = on), ($('floatChk').checked = on), (ground.position.y = 0), 'ok'),
  setView: (v = 'hero') => (setView(v), 'ok'),
  setCamera: (az, el, dist, target = [0, 0.06, 0]) => ((VIEWS._c = { az, el, dist, target }), setView('_c'), 'ok'),
  clean: (on = true) => (document.body.classList.toggle('clean', on), 'ok'),
  frames: () => frames,
  _dbg: () => ({ THREE, renderer, scene, camera, terrain, buildings, treeInst, walls, waterMesh, key, model, solid, ground }),   // 量測時開關個別物件用
  perf: (opt) => perfRun(opt).then((r) => JSON.stringify(r)),   // 量測：環繞 10 秒＋拉時間滑桿，回傳 JSON
  renderNow: () => { renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); return frames++; },
  // 效能概況：連續算 n 格的平均毫秒（含陰影重算時另計）
  bench: (n = 10) => {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) renderer.render(scene, camera);
    const t1 = performance.now();
    renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
    const t2 = performance.now();
    return JSON.stringify({ ms_per_frame: +((t1 - t0) / n).toFixed(1), ms_with_shadow: +(t2 - t1).toFixed(1),
      triangles: renderer.info.render.triangles, calls: renderer.info.render.calls });
  },
};

// ---------- 效能量測（scripts/perf_bench.sh 會呼叫；網址加 ?perf=1 顯示面板） ----------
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
  // 估計值：幾何緩衝＋貼圖（含 mipmap 約 ×1.33）＋離屏畫布＋陰影貼圖＋畫面緩衝（含 MSAA）
  let geo = 0, tex = 0; const seenG = new Set(), seenT = new Set();
  scene.traverse((o) => {
    const g = o.geometry; if (g && !seenG.has(g)) { seenG.add(g); for (const a of Object.values(g.attributes)) geo += a.array.byteLength; if (g.index) geo += g.index.array.byteLength;
      if (o.isInstancedMesh) geo += o.instanceMatrix.array.byteLength + (o.instanceColor?.array.byteLength || 0); }
    for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v?.isTexture && !seenT.has(v)) { seenT.add(v);
      const im = v.image; if (im?.width) tex += im.width * im.height * 4 * (v.generateMipmaps !== false ? 1.33 : 1); }
  });
  const rt = 5 * BAKE_N * BAKE_N * 8 + BAKE_N * BAKE_N * 4;
  const sm = key.shadow.mapSize.x * key.shadow.mapSize.y * 4;
  const px = renderer.domElement.width * renderer.domElement.height;
  const fb = px * 4 * (renderer.getContext().getContextAttributes().antialias ? 4 + 1 : 1) + px * 4 * 2;
  const MB = (b) => +(b / 1048576).toFixed(1);
  return { geometry: MB(geo), textures: MB(tex), bake_targets: MB(rt), shadow_map: MB(sm), framebuffer: MB(fb), total: MB(geo + tex + rt + sm + fb) };
}
async function perfRun({ orbitMs = 10000, sliderMs = 4000, dpr = null } = {}) {
  // dpr：量測時強制像素比（自動化瀏覽器固定 1，用 2 模擬 Retina 螢幕的實際負載）
  const dpr0 = renderer.getPixelRatio();
  if (dpr) { renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight); }
  const info = renderer.info;
  const v = VIEWS.float, el = THREE.MathUtils.degToRad(v.el), az0 = THREE.MathUtils.degToRad(v.az);
  setView('float');
  await record(500);   // 暖身
  info.reset(); info.autoReset = false;
  // 環繞：10 秒轉 90°（固定仰角、距離），每格都重畫
  const orbit = await record(orbitMs, (k) => {
    const az = az0 + k * Math.PI / 2, d = v.dist;
    camera.position.set(v.target[0] + d * Math.cos(el) * Math.sin(az), v.target[1] + d * Math.sin(el), v.target[2] - d * Math.cos(el) * Math.cos(az));
    camera.lookAt(...v.target);
  });
  // 同步量 GPU 每格成本：連畫 n 格後讀回 1 像素（強迫等 GPU 做完），不受螢幕更新率與視窗節流影響
  const gl = renderer.getContext(), px = new Uint8Array(4);
  const finish = () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const syncBench = (n, fn) => {
    fn(0); renderer.render(scene, camera); finish();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { fn(i / n); renderer.render(scene, camera); }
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
  // 拉時間滑桿：從 0.25 掃到 0.75（每格都重烘地面投影與陰影貼圖）
  const slider = current.timeOfDay ? await record(sliderMs, (k) => setTime(0.25 + 0.5 * k)) : null;
  if (slider) { slider.gpu_ms_per_frame = syncBench(30, (k) => setTime(0.25 + 0.5 * k, true)); slider.fps_gpu_bound = +(1000 / slider.gpu_ms_per_frame).toFixed(1); }
  if (slider) setTime(0.4, true);
  renderer.render(scene, camera);
  const mem = performance.memory;
  const gpuMem = gpuMemoryMB();
  if (dpr) { renderer.setPixelRatio(dpr0); renderer.setSize(innerWidth, innerHeight); }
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
  box.style.cssText = 'position:fixed;right:12px;top:60px;z-index:99;margin:0;padding:8px 10px;font:11px/1.4 ui-monospace,monospace;background:rgba(0,0,0,.6);color:#fff;pointer-events:none';
  document.body.appendChild(box);
  let last = performance.now(), n = 0;
  (function tick(now) { n++; if (now - last > 500) { const i = renderer.info.render; box.textContent = `${(n * 1000 / (now - last)).toFixed(0)} fps\n${(i.triangles / 1000).toFixed(0)}k tri  ${i.calls} calls\nheap ${performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(0) : '?'} MB`; n = 0; last = now; } requestAnimationFrame(tick); })(last);
}

rebakeAO(true);
setTime(0.4, true);
setStyle(new URLSearchParams(location.search).get('style') || 'white');   // ?style＝外層頁的分享連結帶進來
setView('float');
$('exagLabel').textContent = `${exag.toFixed(1)}×`;
$('loading').remove();
requestAnimationFrame((t) => { frame(t); T_READY = performance.now(); window.__diorama.ready = true; });
