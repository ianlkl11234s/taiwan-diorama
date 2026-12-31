import { galleryAt } from './places/landmark-studio/edition.js';
import { editionArgs, compareLandmark } from './places/landmark-studio/compare.js';
import { initAnalytics, measure } from './analytics.js';
import landmarks from './landmarks.json';
import { farmPresets } from './farm-presets.js';
// 微縮地景・外層頁面：選地點（MapLibre 淡色地圖＋可拖曳方框）→ 生成（進度）→ iframe 載入 viewer.html 看模型。
// 沒有後端時（GitHub Pages，backend.json 是 {api:false}）＝「靜態模式」：在瀏覽器的 Web Worker 裡生成（web/gen/，
// 只讀 R2 上的預烤圖磚），生成過的地點（參數＋縮圖）存在這台瀏覽器的 localStorage，模型每次重算。
// 本機開發時 scripts/serve.py 提供 /api，生成改走後端（Python 建包）。
// 分享連結：index.html?lon=&lat=&size=(km)&style= → 打開就直接生成。
// 所有網址都是相對路徑，網站放在子路徑（/taiwan-diorama/web/）底下也能用。
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  circleCoordsLL, optimizeContour, ringBBox, ensureCCW, untangleRing,
  evalCubicBezier, sampleBezierRing, splitBezierSegment,
  autoSmoothBezierNodes, computeSmoothHandlesFor,
  makeCircleBezierNodes, fitFreehandToBezier,
} from './shape-utils.js';
import { airportLimit } from './places/limits.js';
import { featured } from './places/featured.js';
import { guishan, nearGuishan } from './gen/guishan.js';
import { tmerc } from './gen/geom.js';

const $ = (id) => document.getElementById(id);
initAnalytics();
const API = '../api/';
let STATIC = false;
const asset = (u) => (!u || /^(\/|https?:|data:)/.test(u) ? u : '../' + u);   // 資料包裡的路徑以 repo 根目錄為基準
const PRESETS = [
  { name: 'taipei-101', title: '台北 101', lon: 121.5648, lat: 25.0337, size: 2.0 },
  { name: 'guandu-bridge', title: '關渡大橋', lon: 121.4572, lat: 25.1255, size: 2.4 },
  { name: 'tamsui-estuary', title: '淡水河口', lon: 121.428, lat: 25.166, size: 3.0 },
  guishan,
  { name: 'alishan', title: '阿里山林道', lon: 120.81, lat: 23.515, size: 1.6 },
  { name: 'yushan', title: '玉山與排雲', lon: 120.9549, lat: 23.4671, size: 1.6 },
  ...farmPresets,
  { name: 'gaomei', title: '高美海岸', lon: 120.5403, lat: 24.3105, size: 2.8 },
  { name: 'taichung-station', title: '臺中車站', lon: 120.6847, lat: 24.1372, size: 1.8 },
  { name: 'kaohsiung-85', title: '高雄亞灣', lon: 120.296, lat: 22.614, size: 2.4 },
  { name: 'sun-moon-lake', title: '日月潭', lon: 120.91, lat: 23.865, size: 2.4 },
];
const STAGES = ['高程', '水體', '道路與分區（OSM）', '建物', '樹', '寫出'];
const STAGE_LABEL = { '高程': '高程與海底', '水體': '海、河、湖', '道路與分區（OSM）': '道路與綠地', '建物': '建物', '樹': '樹', '寫出': '整理資料包' };
// 瀏覽器生成的階段（worker 回報的名稱 → 畫面文字）
const GEN_STAGES = ['下載圖磚', '高程', '水體', '道路與分區', '建物', '樹'];
const GEN_LABEL = { '下載圖磚': '下載資料', '高程': '高程與海底', '水體': '海、河、湖', '道路與分區': '道路、步道與綠地', '建物': '建物', '樹': '樹' };
const SIZE_MIN = 0.8, SIZE_MAX = 3;
const PLACES_KEY = 'diorama.places';

const state = {
  lon: PRESETS[0].lon, lat: PRESETS[0].lat, size: PRESETS[0].size, title: PRESETS[0].title,
  shapeKind: 'square', // 'square' | 'circle' | 'polygon' | 'freehand'
  ringLL: null,        // 優化閉合後的自訂輪廓 [[lon, lat], ...]（不重複首尾）
  drawPts: [],         // 多邊形／手繪描邊中的原始點 [[lon, lat], ...]
  bezierNodes: [],     // 貝茲節點 [{ p:[lo,la], hi:[dlo,dla], ho:[dlo,dla], mode:'smooth'|'corner', auto?:bool }]
  bezierClosed: false, // 貝茲曲線是否已閉合（閉合後即可自由拖曳節點與切線把手）
  bezierSel: -1,       // 目前選中的貝茲節點索引
  bezierTool: 'pen',   // 'pen'（鋼筆點擊/拖拉把手）| 'sketch'（手繪圈畫轉貝茲節點）
  bezierSpanM: 0,      // 目前貝茲輪廓外接跨距（公尺）
  packs: [], current: null,
};
let map = null;
let freehandDown = false;
let hoverLL = null;
let bezDrag = null;
let suppressClick = false;

// ---------- 裁切輪廓（方形／圓形／多邊形／貝茲曲線） ----------
function boxCoords(lon, lat, km) {
  const h = (km * 1000) / 2, dlat = h / 110574, dlon = h / (111320 * Math.cos((lat * Math.PI) / 180));
  return [[lon - dlon, lat - dlat], [lon + dlon, lat - dlat], [lon + dlon, lat + dlat], [lon - dlon, lat + dlat], [lon - dlon, lat - dlat]];
}
function activeContourCoords() {
  if (state.shapeKind === 'circle') return circleCoordsLL(state.lon, state.lat, state.size, 96);
  if ((state.shapeKind === 'polygon' || state.shapeKind === 'freehand') && state.ringLL?.length >= 3) {
    return [...state.ringLL, state.ringLL[0]];
  }
  if (state.shapeKind === 'square') return boxCoords(state.lon, state.lat, state.size);
  return null;
}
function bezierHandleDist(v) {
  return Math.hypot(v[0], v[1]);
}
function boxGeo() {
  const features = [];
  const c = activeContourCoords();
  const isBezClosed = state.shapeKind === 'freehand' && state.bezierClosed && state.bezierNodes.length >= 3;
  if (c) {
    features.push({ type: 'Feature', properties: { kind: 'poly' }, geometry: { type: 'Polygon', coordinates: [c] } });
    if (!isBezClosed) {
      features.push({ type: 'Feature', properties: { kind: 'c' }, geometry: { type: 'Point', coordinates: [state.lon, state.lat] } });
    }
  }
  // 多邊形與手繪描邊預覽
  if (state.drawPts.length) {
    const linePts = state.shapeKind === 'polygon' && hoverLL ? [...state.drawPts, hoverLL] : state.drawPts;
    if (linePts.length >= 2) {
      features.push({ type: 'Feature', properties: { kind: 'draft' }, geometry: { type: 'LineString', coordinates: linePts } });
    }
    if (state.shapeKind === 'polygon') {
      state.drawPts.forEach((pt, idx) => {
        features.push({ type: 'Feature', properties: { kind: idx === 0 ? 'pt0' : 'pt' }, geometry: { type: 'Point', coordinates: pt } });
      });
    }
  }
  // 貝茲曲線繪製中＆編輯中（切線桿、控制把手、中點加點提示、錨點節點）
  if (state.shapeKind === 'freehand' && state.bezierNodes.length) {
    const nodes = state.bezierNodes;
    const n = nodes.length;
    if (!state.bezierClosed) {
      if (n >= 2) {
        const sampled = sampleBezierRing(nodes, false, 18);
        if (sampled.length >= 2) {
          features.push({ type: 'Feature', properties: { kind: 'bez-draft' }, geometry: { type: 'LineString', coordinates: sampled } });
        }
      }
      // 鋼筆即時預覽最後一段到游標（靠近起點時自動吸附預覽閉合弧）
      if (state.bezierTool === 'pen' && hoverLL && !bezDrag) {
        const last = nodes[n - 1];
        let targetP = hoverLL, targetHi = [0, 0];
        if (n >= 3 && map) {
          const p0 = map.project(nodes[0].p), ph = map.project(hoverLL);
          if (Math.hypot(ph.x - p0.x, ph.y - p0.y) <= 16) {
            targetP = nodes[0].p;
            targetHi = nodes[0].hi;
          }
        }
        const p0 = last.p;
        const p1 = [last.p[0] + last.ho[0], last.p[1] + last.ho[1]];
        const p2 = [targetP[0] + targetHi[0], targetP[1] + targetHi[1]];
        const prevPts = [];
        for (let i = 0; i <= 18; i++) prevPts.push(evalCubicBezier(p0, p1, p2, targetP, i / 18));
        features.push({ type: 'Feature', properties: { kind: 'draft' }, geometry: { type: 'LineString', coordinates: prevPts } });
      }
    } else if (n >= 3) {
      // 閉合後：每段曲線中點放一顆半透明加點小圓（點擊或拖曳即以 de Casteljau 插入節點）
      for (let i = 0; i < n; i++) {
        const a = nodes[i], b = nodes[(i + 1) % n];
        const mp = evalCubicBezier(
          a.p,
          [a.p[0] + a.ho[0], a.p[1] + a.ho[1]],
          [b.p[0] + b.hi[0], b.p[1] + b.hi[1]],
          b.p,
          0.5,
        );
        features.push({ type: 'Feature', properties: { kind: 'bez-mid', idx: i }, geometry: { type: 'Point', coordinates: mp } });
      }
    }
    // 切線桿＋控制把手
    for (let i = 0; i < n; i++) {
      const nd = nodes[i];
      const isSel = i === state.bezierSel;
      const showHandles = state.bezierClosed || isSel || i === n - 1 || !nd.auto;
      if (showHandles) {
        for (const side of ['hi', 'ho']) {
          const h = nd[side];
          if (bezierHandleDist(h) > 1e-6) {
            const tip = [nd.p[0] + h[0], nd.p[1] + h[1]];
            features.push({
              type: 'Feature',
              properties: { kind: isSel ? 'bez-arm-sel' : 'bez-arm' },
              geometry: { type: 'LineString', coordinates: [nd.p, tip] },
            });
            features.push({
              type: 'Feature',
              properties: { kind: isSel ? 'bez-h-sel' : 'bez-h', idx: i, side },
              geometry: { type: 'Point', coordinates: tip },
            });
          }
        }
      }
      // 錨點節點（起點在未閉合時以紅色大點標示）
      let nKind = 'bez-n';
      if (!state.bezierClosed && i === 0) nKind = 'bez-n-start';
      else if (nd.mode === 'corner') nKind = isSel ? 'bez-n-corner-sel' : 'bez-n-corner';
      else if (isSel) nKind = 'bez-n-sel';
      features.push({ type: 'Feature', properties: { kind: nKind, idx: i }, geometry: { type: 'Point', coordinates: nd.p } });
    }
  }
  return { type: 'FeatureCollection', features };
}

function syncBezierToRing(clampForBuild = false) {
  if (!state.bezierClosed || state.bezierNodes.length < 3) {
    state.ringLL = null;
    state.bezierSpanM = 0;
    return false;
  }
  const sampledLL = sampleBezierRing(state.bezierNodes, true, 22);
  if (sampledLL.length < 3) return false;
  let minLo = Infinity, maxLo = -Infinity, minLa = Infinity, maxLa = -Infinity;
  for (const [lo, la] of sampledLL) {
    if (lo < minLo) minLo = lo; if (lo > maxLo) maxLo = lo;
    if (la < minLa) minLa = la; if (la > maxLa) maxLa = la;
  }
  const cLon = (minLo + maxLo) * 0.5, cLat = (minLa + maxLa) * 0.5;
  const P = tmerc(cLon, cLat);
  let local = sampledLL.map(([lo, la]) => P.fwd(lo, la));
  const [x0, y0, x1, y1] = ringBBox(local);
  const spanM = Math.max(x1 - x0, y1 - y0);
  state.bezierSpanM = spanM;
  if (spanM < 30) return false;
  if (clampForBuild && spanM > 2950) {
    const sc = 2850 / spanM;
    const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5;
    local = local.map(([x, y]) => [cx + (x - cx) * sc, cy + (y - cy) * sc]);
    // 同步等比縮放節點與把手，讓地圖上的輪廓與生成結果完全一致
    for (const nd of state.bezierNodes) {
      const [nx, ny] = P.fwd(nd.p[0], nd.p[1]);
      nd.p = P.inv(cx + (nx - cx) * sc, cy + (ny - cy) * sc);
      nd.hi = [nd.hi[0] * sc, nd.hi[1] * sc];
      nd.ho = [nd.ho[0] * sc, nd.ho[1] * sc];
    }
    state.bezierSpanM = 2850;
    hint('範圍超過 3.0 km 上限，已自動縮小到 2.9 km', 4000);
  }
  local = ensureCCW(untangleRing(local, 4));
  const [ox0, oy0, ox1, oy1] = ringBBox(local);
  const shiftX = (ox0 + ox1) * 0.5, shiftY = (oy0 + oy1) * 0.5;
  const [newLon, newLat] = P.inv(shiftX, shiftY);
  const P2 = tmerc(newLon, newLat);
  const finalLocal = local.map(([x, y]) => [x - shiftX, y - shiftY]);
  const [fx0, fy0, fx1, fy1] = ringBBox(finalLocal);
  const sizeKm = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.ceil((Math.max(fx1 - fx0, fy1 - fy0) + 60) / 100) / 10));

  state.lon = newLon;
  state.lat = newLat;
  state.size = sizeKm;
  state.title = null;
  state.ringLL = finalLocal.map(([x, y]) => P2.inv(x, y));
  return true;
}

function closeBezierCurve() {
  if (state.bezierNodes.length < 3) { hint('至少要 3 個點才能完成', 2600); return false; }
  // 幫還沒手動拉過切線把手的節點自動補上平滑 Catmull-Rom 把手
  autoSmoothBezierNodes(state.bezierNodes, true, 0.28, true);
  state.bezierNodes.forEach((nd) => { nd.auto = false; });
  state.bezierClosed = true;
  state.bezierSel = 0;
  hoverLL = null;
  state.drawPts = [];
  if (!syncBezierToRing(false) || state.bezierSpanM < 180) {
    state.bezierClosed = false;
    state.ringLL = null;
    hint('輪廓範圍太小（需 ≥ 200 m），請把節點拉開一點再閉合', 3200);
    refresh();
    return false;
  }
  refresh();
  return true;
}

function startCircleBezier() {
  const km = Math.min(2.2, Math.max(1.0, state.size * 0.85));
  state.bezierNodes = makeCircleBezierNodes(state.lon, state.lat, km, 6);
  state.bezierClosed = true;
  state.bezierSel = 0;
  state.drawPts = [];
  hoverLL = null;
  syncBezierToRing(false);
  refresh();
  hint('已放好一個圓：拖白點移動、拖紅點改弧度、點邊緣加點', 3600);
}

function shiftCustomShape(dLon, dLat) {
  if (state.ringLL) state.ringLL = state.ringLL.map(([lo, la]) => [lo + dLon, la + dLat]);
  if (state.bezierNodes.length) {
    state.bezierNodes.forEach((nd) => { nd.p = [nd.p[0] + dLon, nd.p[1] + dLat]; });
  }
}

function finalizeCustomShape(rawLL, kind = state.shapeKind) {
  if (kind === 'freehand') {
    const fitted = fitFreehandToBezier(rawLL, 9);
    if (!fitted) { hint('繪製範圍太小，請放大一點再畫一次', 3200); return false; }
    state.bezierNodes = fitted;
    state.bezierClosed = true;
    state.bezierSel = 0;
    state.drawPts = [];
    hoverLL = null;
    if (!syncBezierToRing(false) || state.bezierSpanM < 180) {
      state.bezierNodes = [];
      state.bezierClosed = false;
      state.ringLL = null;
      hint('裁切範圍至少需要 200 m 以上，請重畫一次', 3200);
      refresh();
      return false;
    }
    refresh();
    hint('範圍已完成，拖曳上面的點可以微調', 3200);
    return true;
  }
  if (!rawLL || rawLL.length < 3) { hint('至少需要 3 個頂點才能閉合輪廓', 2800); return false; }
  let minLo = Infinity, maxLo = -Infinity, minLa = Infinity, maxLa = -Infinity;
  for (const [lo, la] of rawLL) {
    if (lo < minLo) minLo = lo; if (lo > maxLo) maxLo = lo;
    if (la < minLa) minLa = la; if (la > maxLa) maxLa = la;
  }
  const cLon = (minLo + maxLo) * 0.5, cLat = (minLa + maxLa) * 0.5;
  const P = tmerc(cLon, cLat);
  const rawLocal = rawLL.map(([lo, la]) => P.fwd(lo, la));
  const opt = optimizeContour(rawLocal, kind);
  if (!opt || opt.length < 3) { hint('繪製範圍太小，請放大一點再畫一次', 3200); return false; }
  const [x0, y0, x1, y1] = ringBBox(opt);
  const spanM = Math.max(x1 - x0, y1 - y0);
  if (spanM < 180) { hint('裁切範圍至少需要 200 m 以上，請重畫一次', 3200); return false; }
  if (spanM > 2950) {
    // 超過上限時等比縮放到 2.9 km 內並保留形狀與中心，友善提示
    const sc = 2850 / spanM;
    const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5;
    for (let i = 0; i < opt.length; i++) {
      opt[i] = [cx + (opt[i][0] - cx) * sc, cy + (opt[i][1] - cy) * sc];
    }
    hint('輪廓超過 3.0 km 上限，已自動等比縮放並平滑優化至 2.9 km', 4200);
  }
  const [ox0, oy0, ox1, oy1] = ringBBox(opt);
  const shiftX = (ox0 + ox1) * 0.5, shiftY = (oy0 + oy1) * 0.5;
  const [newLon, newLat] = P.inv(shiftX, shiftY);
  const P2 = tmerc(newLon, newLat);
  const finalLocal = opt.map(([x, y]) => [x - shiftX, y - shiftY]);
  const [fx0, fy0, fx1, fy1] = ringBBox(finalLocal);
  const sizeKm = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.ceil((Math.max(fx1 - fx0, fy1 - fy0) + 60) / 100) / 10));

  state.lon = newLon;
  state.lat = newLat;
  state.size = sizeKm;
  state.title = null;
  state.ringLL = finalLocal.map(([x, y]) => P2.inv(x, y));
  state.drawPts = [];
  hoverLL = null;
  refresh();
  return true;
}
function setShapeKind(kind) {
  state.shapeKind = kind;
  state.drawPts = [];
  state.bezierNodes = [];
  state.bezierClosed = false;
  state.bezierSel = -1;
  state.bezierSpanM = 0;
  hoverLL = null;
  freehandDown = false;
  bezDrag = null;
  state.ringLL = null;
  const custom = kind === 'polygon' || kind === 'freehand';
  document.querySelectorAll('#shapePick button').forEach((b) => b.classList.toggle('on', b.dataset.sh === (custom ? 'custom' : kind)));
  document.querySelectorAll('#customPick button').forEach((b) => b.classList.toggle('on', b.dataset.sh === kind));
  syncDrawUI();
  refresh();
}
function updateBezierHintText() {
  if (state.shapeKind !== 'freehand') return;
  const hasRing = state.bezierClosed && state.ringLL?.length >= 3;
  $('drawHint').title = hasRing ? '雙擊一個點可切換尖角與平滑；按住 Alt 拖紅點可分開調整兩側' : '';
  if (hasRing) {
    const spanKm = (state.bezierSpanM / 1000).toFixed(2);
    const over = state.bezierSpanM > 2950 ? '（生成時將等比縮放至 2.9 km）' : '';
    const selNd = state.bezierSel >= 0 ? state.bezierNodes[state.bezierSel] : null;
    const selTag = selNd ? `・已選第 ${state.bezierSel + 1} 點` : '';
    $('drawHint').textContent = `${spanKm} km${over}${selTag}。拖白點移動、拖紅點改弧度、點邊緣加點。`;
  } else if (state.bezierTool === 'sketch') {
    $('drawHint').textContent = '按住滑鼠圈出範圍，放開就完成。';
  } else {
    $('drawHint').textContent = state.bezierNodes.length
      ? `已放 ${state.bezierNodes.length} 點。3 點以上可點回起點，或按「完成」。`
      : '點地圖放點，按住拖曳可以拉出弧度。';
  }
}
function syncDrawUI() {
  const k = state.shapeKind;
  const isCustom = k === 'polygon' || k === 'freehand';
  const hasRing = isCustom && state.ringLL?.length >= 3;
  $('drawCtrl').classList.toggle('on', isCustom);
  $('sizeWrap').style.display = isCustom ? 'none' : '';
  $('sizeLabel').textContent = k === 'circle' ? '圓形直徑' : '方框邊長';
  $('map').classList.toggle('draw-cursor', isCustom && !hasRing);
  if (map) {
    if (k === 'freehand' && !hasRing) map.dragPan.disable();
    else if (!freehandDown && !bezDrag) map.dragPan.enable();
  }
  const show = (id, vis) => { $(id).style.display = vis ? '' : 'none'; };
  if (k === 'polygon') {
    $('drawHint').textContent = hasRing
      ? `範圍 ${state.size.toFixed(1)} km，可以拖曳移動，或直接生成。`
      : (state.drawPts.length ? `已點 ${state.drawPts.length} 點。3 點以上可雙擊地圖，或按「完成」。` : '在地圖上依序點出邊界，至少 3 點。');
    show('drawToolMode', false);
    show('drawPreset', false);
    show('drawSmooth', false);
    show('drawCorner', false);
    show('drawDelNode', false);
    show('drawUndo', !hasRing && state.drawPts.length);
    show('drawFinish', !hasRing && state.drawPts.length >= 3);
    show('drawClear', hasRing || state.drawPts.length);
  } else if (k === 'freehand') {
    updateBezierHintText();
    show('drawToolMode', !hasRing);
    $('drawToolMode').textContent = state.bezierTool === 'sketch' ? '改用點畫' : '徒手圈畫';
    $('drawToolMode').classList.toggle('on', state.bezierTool === 'sketch');
    show('drawPreset', !hasRing && !state.bezierNodes.length);
    show('drawUndo', !hasRing && state.bezierTool === 'pen' && state.bezierNodes.length);
    show('drawFinish', !hasRing && state.bezierTool === 'pen' && state.bezierNodes.length >= 3);
    show('drawClear', hasRing || state.bezierNodes.length);
    show('drawSmooth', hasRing);
    const selNd = state.bezierSel >= 0 ? state.bezierNodes[state.bezierSel] : null;
    show('drawCorner', hasRing && selNd);
    $('drawCorner').textContent = selNd?.mode === 'corner' ? '轉為平滑' : '轉為尖角';
    show('drawDelNode', hasRing && selNd && state.bezierNodes.length > 3);
  }
}
document.querySelectorAll('#shapePick button, #customPick button').forEach((b) => (b.onclick = () => setShapeKind(b.dataset.sh === 'custom' ? 'polygon' : b.dataset.sh)));
$('drawToolMode').onclick = () => {
  state.bezierTool = state.bezierTool === 'pen' ? 'sketch' : 'pen';
  state.bezierNodes = [];
  state.drawPts = [];
  hoverLL = null;
  syncDrawUI();
  refresh();
};
$('drawPreset').onclick = () => startCircleBezier();
$('drawUndo').onclick = () => {
  if (state.shapeKind === 'freehand') {
    state.bezierNodes.pop();
    state.bezierSel = state.bezierNodes.length - 1;
    if (state.bezierNodes.length >= 2) autoSmoothBezierNodes(state.bezierNodes, false, 0.28, true);
  } else {
    state.drawPts.pop();
  }
  syncDrawUI();
  refresh();
};
$('drawFinish').onclick = () => {
  if (state.shapeKind === 'freehand') closeBezierCurve();
  else { finalizeCustomShape(state.drawPts, 'polygon'); syncDrawUI(); }
};
$('drawSmooth').onclick = () => {
  if (!state.bezierClosed || state.bezierNodes.length < 3) return;
  autoSmoothBezierNodes(state.bezierNodes, true, 0.28, false);
  syncBezierToRing(false);
  refresh();
};
function toggleSelectedBezierCorner() {
  if (!state.bezierClosed || state.bezierSel < 0 || state.bezierSel >= state.bezierNodes.length) return;
  const nd = state.bezierNodes[state.bezierSel];
  if (nd.mode === 'corner') {
    const h = computeSmoothHandlesFor(state.bezierNodes, state.bezierSel, true, 0.28);
    nd.hi = h.hi; nd.ho = h.ho; nd.mode = 'smooth';
  } else {
    nd.hi = [0, 0]; nd.ho = [0, 0]; nd.mode = 'corner';
  }
  nd.auto = false;
  syncBezierToRing(false);
  refresh();
}
function deleteSelectedBezierNode(idx = state.bezierSel) {
  if (!state.bezierClosed || idx < 0 || idx >= state.bezierNodes.length) return;
  if (state.bezierNodes.length <= 3) { hint('至少需保留 3 個節點', 2200); return; }
  state.bezierNodes.splice(idx, 1);
  state.bezierSel = Math.min(idx, state.bezierNodes.length - 1);
  syncBezierToRing(false);
  refresh();
}
$('drawCorner').onclick = () => toggleSelectedBezierCorner();
$('drawDelNode').onclick = () => deleteSelectedBezierNode();
$('drawClear').onclick = () => {
  state.ringLL = null; state.drawPts = [];
  state.bezierNodes = []; state.bezierClosed = false; state.bezierSel = -1; state.bezierSpanM = 0;
  hoverLL = null; bezDrag = null;
  syncDrawUI(); refresh();
};

function refresh() {
  const max = nearGuishan(state.lon, state.lat) ? guishan.size : airportLimit(state.lon,state.lat);
  $('size').max = max;
  state.size = Math.min(state.size, max);
  map?.getSource('box')?.setData(boxGeo());
  $('sizeOut').textContent = `${state.size.toFixed(1)} km`;
  $('size').value = state.size;
  const shTag = state.shapeKind === 'circle' ? '　圓形' : state.shapeKind === 'polygon' ? '　自訂範圍' : state.shapeKind === 'freehand' ? '　自訂範圍' : '';
  $('coords').textContent = `${state.lat.toFixed(4)}°N　${state.lon.toFixed(4)}°E${state.title ? '　' + state.title : ''}${shTag}`;
  const miniMeta = $('panelMiniMeta');
  if (miniMeta) miniMeta.textContent = `${state.title || `${state.lat.toFixed(2)}°N`} · ${state.size.toFixed(1)} km`;
  updateMapHud();
  const isCustom = state.shapeKind === 'polygon' || state.shapeKind === 'freehand';
  const readyShape = !isCustom || state.ringLL?.length >= 3;
  const hit = state.shapeKind === 'square' ? packFor(state) : null;
  $('go').disabled = !readyShape;
  $('go').textContent = !readyShape ? '請先在地圖畫出輪廓' : (hit && !hit.local ? '開啟模型' : '生成模型');
  const activePreset = presetList().find((p) => Math.hypot(p.lon - state.lon, p.lat - state.lat) < 0.002)?.name || hit?.name;
  document.querySelectorAll('.card').forEach((c) => c.classList.toggle('on', c.dataset.name === activePreset));
  updateQualityBadge();
  syncDrawUI();
}

// ---------- 全臺建物精細度分布圖層＋選框即時完整度提示 ----------
let qualityData = null;
let qualityLookup = new Map();
let qualityGeoCache = null;
let qualityOn = false;

function qTileBounds(z, x, y) {
  const n = 2 ** z;
  const w = (x / n) * 360 - 180, e = ((x + 1) / n) * 360 - 180;
  const latN = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const latS = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;
  return [w, latS, e, latN];
}
function llToQTile(lon, lat, z) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  return [x, y];
}
function qualityGeo() {
  if (qualityGeoCache) return qualityGeoCache;
  if (!qualityData) return { type: 'FeatureCollection', features: [] };
  const z = qualityData.z;
  const features = qualityData.cells.map(([x, y, tier, total, offPct, osmPct, osmHPct]) => {
    const [w, s, e, n] = qTileBounds(z, x, y);
    return {
      type: 'Feature',
      properties: { tier, total, offPct, osmPct, osmHPct },
      geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
    };
  });
  qualityGeoCache = { type: 'FeatureCollection', features };
  return qualityGeoCache;
}
function updateQualityBadge() {
  const dot = $('qbDot'), txt = $('qbTxt');
  if (!dot || !txt) return;
  if (!qualityData) { txt.textContent = '建物完整度載入中…'; return; }
  const [tx, ty] = llToQTile(state.lon, state.lat, qualityData.z);
  const cell = qualityLookup.get(`${tx}/${ty}`);
  if (!cell) {
    // 檢查鄰近 1 格，避免剛好在海邊／山邊切到空格
    let near = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = qualityLookup.get(`${tx + dx}/${ty + dy}`);
      if (c && (!near || c[2] > near[2])) near = c;
    }
    if (!near) {
      dot.style.background = '#c4c0b8';
      txt.innerHTML = '此處未涵蓋建物<small>僅地形與道路</small>';
      return;
    }
    const tInfo = qualityData.tiers.find((t) => t.id === near[2]) || qualityData.tiers[3];
    dot.style.background = tInfo.color;
    txt.innerHTML = `建物偏少／沿岸<small>鄰近：${tInfo.short}</small>`;
    return;
  }
  const [, , tier, total, offPct, osmPct, osmHPct] = cell;
  const tInfo = qualityData.tiers.find((t) => t.id === tier) || qualityData.tiers[3];
  dot.style.background = tInfo.color;
  let detail = '';
  if (tier === 3) detail = `官方逐棟 ${offPct}%・含實測樓層`;
  else if (tier === 2) detail = `OSM 精細 ${osmPct}%${osmHPct >= 8 ? '・含實標高度' : ''}`;
  else if (tier === 1) detail = `AI＋OSM 混合輪廓`;
  else detail = total < 60 ? '山區／建物較少' : '衛星推估為主';
  txt.innerHTML = `<b>${tInfo.name}</b><small>${detail}</small>`;
}
function syncQualityLayer() {
  if (!map || !qualityData) return;
  try {
    if (!map.getSource('quality')) map.addSource('quality', { type: 'geojson', data: qualityGeo() });
    const beforeId = map.getLayer('box-fill') ? 'box-fill' : undefined;
    if (!map.getLayer('quality-fill')) {
      map.addLayer({
        id: 'quality-fill', type: 'fill', source: 'quality',
        layout: { visibility: qualityOn ? 'visible' : 'none' },
        paint: {
          'fill-color': ['match', ['get', 'tier'], 3, '#268259', 2, '#2f78b8', 1, '#c98f2e', '#9b968c'],
          'fill-opacity': ['match', ['get', 'tier'], 3, 0.34, 2, 0.30, 1, 0.22, 0.14],
        },
      }, beforeId);
    } else {
      map.setLayoutProperty('quality-fill', 'visibility', qualityOn ? 'visible' : 'none');
    }
    if (!map.getLayer('quality-line')) {
      map.addLayer({
        id: 'quality-line', type: 'line', source: 'quality',
        layout: { visibility: qualityOn ? 'visible' : 'none' },
        paint: {
          'line-color': ['match', ['get', 'tier'], 3, '#1d6645', 2, '#225e94', 1, '#a6741f', '#858077'],
          'line-width': 0.7,
          'line-opacity': 0.38,
        },
      }, beforeId);
    } else {
      map.setLayoutProperty('quality-line', 'visibility', qualityOn ? 'visible' : 'none');
    }
  } catch { /* style 尚未就緒時由 style.load 補上 */ }
}
function setQualityOverlay(on, fitTaiwan = false) {
  qualityOn = !!on;
  $('qualityBtn')?.classList.toggle('on', qualityOn);
  $('qualityLegend')?.classList.toggle('on', qualityOn);
  if ($('qbToggle')) $('qbToggle').textContent = qualityOn ? '隱藏分布' : '看分布';
  syncQualityLayer();
  if (qualityOn && fitTaiwan && map) {
    const narrow = innerWidth < 700;
    map.fitBounds([[118.18, 21.85], [122.15, 26.42]], {
      padding: narrow ? { top: 60, bottom: innerHeight * 0.56, left: 20, right: 20 } : { top: 60, bottom: 40, left: 340, right: 290 },
      duration: 850,
    });
  }
}
function renderQualityLegend() {
  if (!qualityData) return;
  const list = $('qlList');
  if (list) {
    list.innerHTML = qualityData.tiers.map((t) =>
      `<div class="ql-row"><i style="background:${t.color}"></i><div><b>${t.name}・${t.short}</b><br><span>${t.desc}</span></div></div>`
    ).join('');
  }
  const picks = $('qlPicks');
  if (picks) {
    picks.innerHTML = '';
    for (const h of qualityData.highlights || []) {
      const tInfo = qualityData.tiers.find((t) => t.id === h.tier) || qualityData.tiers[1];
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `<i style="background:${tInfo.color}"></i><span>${h.title}</span>`;
      b.title = `${h.title}（${h.tag}）`;
      b.onclick = () => {
        const dLon = h.lon - state.lon, dLat = h.lat - state.lat;
        Object.assign(state, { lon: h.lon, lat: h.lat, size: h.size, title: h.title });
        shiftCustomShape(dLon, dLat);
        refresh();
        if (map) fitBox();
      };
      picks.appendChild(b);
    }
  }
}
fetch('./building-quality.json').then((r) => (r.ok ? r.json() : null)).then((d) => {
  if (!d?.cells) return;
  qualityData = d;
  qualityLookup = new Map(d.cells.map((c) => [`${c[0]}/${c[1]}`, c]));
  renderQualityLegend();
  updateQualityBadge();
  syncQualityLayer();
}).catch(() => {});
$('qualityBtn').onclick = () => setQualityOverlay(!qualityOn, !qualityOn);
$('qbToggle').onclick = () => setQualityOverlay(!qualityOn, !qualityOn);
$('qlFitTW').onclick = () => setQualityOverlay(true, true);
function packFor(s) {
  if (s.shapeKind && s.shapeKind !== 'square') return null;
  return allPacks().find((p) => {
    if (!p.center || (p.shape && p.shape.kind !== 'square')) return false;
    // A recent gallery visit must not shadow the user's own nearby square.
    if (p.gallery) return (!s.title || p.title === s.title) && p.center.lon === s.lon &&
      p.center.lat === s.lat && p.size_m === s.size * 1000;
    return Math.abs(p.center.lon - s.lon) < 1e-4 && Math.abs(p.center.lat - s.lat) < 1e-4 && Math.abs(p.size_m - s.size * 1000) < 1;
  });
}
function fitBox(animate = true) {
  const c = boxCoords(state.lon, state.lat, state.size);
  const narrow = innerWidth < 700;
  map.fitBounds([c[0], c[2]], { padding: narrow ? { top: 40, bottom: innerHeight * 0.58, left: 30, right: 30 } : { top: 72, bottom: 72, left: 345, right: 72 }, duration: animate ? 900 : 0, maxZoom: 15 });
}

// ---------- 地圖底圖切換（淡色／標準街道／臺灣通用電子地圖／衛星影像） ----------
const rasterStyle = (tiles, attribution, maxzoom = 19) => ({
  version: 8,
  sources: { r: { type: 'raster', tiles, tileSize: 256, maxzoom, attribution } },
  layers: [{ id: 'r', type: 'raster', source: 'r' }],
});
const BASEMAPS = {
  positron: { name: '淡色', dark: false, style: () => 'https://tiles.openfreemap.org/styles/positron' },
  liberty: { name: '街道', dark: false, style: () => 'https://tiles.openfreemap.org/styles/liberty' },
  emap: { name: '臺灣地圖', dark: false, style: () => rasterStyle(['https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}'], '© 內政部國土測繪中心 NLSC', 18) },
  satellite: { name: '衛星影像', dark: true, style: () => rasterStyle(['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], '© Esri, Maxar, Earthstar Geographics', 19) },
};
let basemapId = BASEMAPS[localStorage.getItem('diorama.basemap')] ? localStorage.getItem('diorama.basemap') : 'positron';
document.body.dataset.bm = basemapId;

function addBoxLayers() {
  if (!map) return;
  try {
    const dark = !!BASEMAPS[basemapId]?.dark;
    const stroke = dark ? '#ffe885' : '#2a2a28';
    const accent = dark ? '#ff8b78' : '#d93829';
    if (!map.getSource('box')) map.addSource('box', { type: 'geojson', data: boxGeo() });
    if (!map.getLayer('box-fill')) map.addLayer({ id: 'box-fill', type: 'fill', source: 'box', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': stroke, 'fill-opacity': dark ? 0.16 : 0.07 } });
    syncQualityLayer();
    if (!map.getLayer('box-line')) map.addLayer({ id: 'box-line', type: 'line', source: 'box', filter: ['==', '$type', 'Polygon'], paint: { 'line-color': stroke, 'line-width': dark ? 2.4 : 1.7 } });
    if (!map.getLayer('draw-line')) map.addLayer({ id: 'draw-line', type: 'line', source: 'box', filter: ['==', ['get', 'kind'], 'draft'], paint: { 'line-color': dark ? '#ffe885' : '#c44d34', 'line-width': 2.0, 'line-dasharray': [3, 2] } });
    if (!map.getLayer('bez-draft')) map.addLayer({ id: 'bez-draft', type: 'line', source: 'box', filter: ['==', ['get', 'kind'], 'bez-draft'], paint: { 'line-color': accent, 'line-width': 2.3 } });
    if (!map.getLayer('bez-arms')) map.addLayer({
      id: 'bez-arms', type: 'line', source: 'box',
      filter: ['in', ['get', 'kind'], ['literal', ['bez-arm', 'bez-arm-sel']]],
      paint: {
        'line-color': ['case', ['==', ['get', 'kind'], 'bez-arm-sel'], accent, stroke],
        'line-width': ['case', ['==', ['get', 'kind'], 'bez-arm-sel'], 1.6, 1.1],
        'line-opacity': ['case', ['==', ['get', 'kind'], 'bez-arm-sel'], 0.92, 0.45],
        'line-dasharray': [2.5, 2],
      },
    });
    if (!map.getLayer('box-c')) map.addLayer({ id: 'box-c', type: 'circle', source: 'box', filter: ['==', ['get', 'kind'], 'c'], paint: { 'circle-radius': 3.2, 'circle-color': stroke } });
    if (!map.getLayer('bez-mids')) map.addLayer({
      id: 'bez-mids', type: 'circle', source: 'box',
      filter: ['==', ['get', 'kind'], 'bez-mid'],
      paint: {
        'circle-radius': 3.6,
        'circle-color': '#ffffff',
        'circle-opacity': 0.85,
        'circle-stroke-width': 1.3,
        'circle-stroke-color': accent,
        'circle-stroke-opacity': 0.65,
      },
    });
    if (!map.getLayer('bez-handles')) map.addLayer({
      id: 'bez-handles', type: 'circle', source: 'box',
      filter: ['in', ['get', 'kind'], ['literal', ['bez-h', 'bez-h-sel']]],
      paint: {
        'circle-radius': ['case', ['==', ['get', 'kind'], 'bez-h-sel'], 4.8, 3.9],
        'circle-color': accent,
        'circle-opacity': ['case', ['==', ['get', 'kind'], 'bez-h-sel'], 1.0, 0.72],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': '#ffffff',
      },
    });
    if (!map.getLayer('bez-nodes')) map.addLayer({
      id: 'bez-nodes', type: 'circle', source: 'box',
      filter: ['in', ['get', 'kind'], ['literal', ['bez-n', 'bez-n-sel', 'bez-n-corner', 'bez-n-corner-sel', 'bez-n-start']]],
      paint: {
        'circle-radius': ['match', ['get', 'kind'], 'bez-n-sel', 6.4, 'bez-n-corner-sel', 6.4, 'bez-n-start', 6.8, 5.4],
        'circle-color': ['match', ['get', 'kind'], 'bez-n-corner', stroke, 'bez-n-corner-sel', accent, 'bez-n-start', accent, '#ffffff'],
        'circle-stroke-width': 2.0,
        'circle-stroke-color': ['match', ['get', 'kind'], 'bez-n-sel', accent, 'bez-n-corner', '#ffffff', 'bez-n-corner-sel', '#ffffff', 'bez-n-start', '#ffffff', stroke],
      },
    });
    if (!map.getLayer('draw-pts')) map.addLayer({ id: 'draw-pts', type: 'circle', source: 'box', filter: ['in', ['get', 'kind'], ['literal', ['pt', 'pt0']]], paint: { 'circle-radius': ['case', ['==', ['get', 'kind'], 'pt0'], 6, 4.2], 'circle-color': ['case', ['==', ['get', 'kind'], 'pt0'], '#d93829', stroke], 'circle-stroke-width': 1.5, 'circle-stroke-color': '#ffffff' } });
  } catch { /* style 尚未就緒時等 style.load 再補 */ }
}

function setBasemap(id) {
  if (!BASEMAPS[id]) return;
  basemapId = id;
  document.body.dataset.bm = id;
  localStorage.setItem('diorama.basemap', id);
  document.querySelectorAll('#basemapPick button').forEach((b) => b.classList.toggle('on', b.dataset.bm === id));
  if (!map) return;
  map.setStyle(BASEMAPS[id].style());
  map.once('styledata', addBoxLayers);
  map.once('style.load', addBoxLayers);
}
document.querySelectorAll('#basemapPick button').forEach((b) => {
  b.classList.toggle('on', b.dataset.bm === basemapId);
  b.onclick = () => setBasemap(b.dataset.bm);
});

// ---------- 地圖 ----------
// 地圖右下即時經緯度、縮放級別與真實比例尺條
const SCALE_STEPS_M = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
function updateMapHud() {
  const cEl = $('mhCoords'), zEl = $('mhZoom'), sEl = $('mhScaleTxt'), bEl = $('mhBar'), dEl = $('mhDist');
  if (!cEl) return;
  cEl.textContent = `${state.lat.toFixed(4)}°N ${state.lon.toFixed(4)}°E`;
  if (!map) return;
  const z = map.getZoom();
  const c = map.getCenter();
  const mpp = 156543.03392 * Math.cos((c.lat * Math.PI) / 180) / Math.pow(2, z);
  const rawDenom = mpp / 0.0002645833;
  const roundStep = rawDenom >= 100000 ? 5000 : rawDenom >= 20000 ? 1000 : rawDenom >= 5000 ? 500 : 100;
  const denom = Math.max(100, Math.round(rawDenom / roundStep) * roundStep);
  zEl.textContent = `Z ${z.toFixed(1)}`;
  sEl.textContent = `1 : ${denom.toLocaleString('en-US')}`;
  // 挑選讓比例尺條落在 46–96 px 之間的整數公尺／公里
  let distM = SCALE_STEPS_M[SCALE_STEPS_M.length - 1];
  for (const m of SCALE_STEPS_M) {
    const px = m / mpp;
    if (px >= 46 && px <= 104) { distM = m; break; }
    if (px > 104) { distM = m; break; }
  }
  const barPx = Math.max(28, Math.min(108, Math.round(distM / mpp)));
  bEl.style.width = `${barPx}px`;
  dEl.textContent = distM >= 1000 ? `${distM / 1000} km` : `${distM} m`;
}

function makeMap() {
  document.body.classList.remove('direct-entry');
  try { buildMap(); } catch (e) {
    // 地圖建不起來（WebGL 不可用）時，面板仍可用：預設地點與收藏照樣能開模型
    console.warn('地圖沒建成', e); map = null;
    $('map').innerHTML = '<div style="position:absolute;right:30px;bottom:30px;font-size:12px;color:#8a877f">地圖無法顯示（這台瀏覽器的 WebGL 不可用）</div>';
  }
}
function buildMap() {
  map = new maplibregl.Map({
    container: 'map', style: BASEMAPS[basemapId].style(),
    center: [state.lon, state.lat], zoom: 12.5, attributionControl: { compact: true },
  });
  map.on('style.load', addBoxLayers);
  map.on('load', () => {
    addBoxLayers();
    fitBox(false);
    updateMapHud();
  });
  map.on('move', updateMapHud);
  map.on('zoom', updateMapHud);
  // 像素空間精準命中測試：貝茲把手 → 錨點節點 → 曲線段中點加點
  const hitTestBezier = (pt) => {
    if (state.shapeKind !== 'freehand' || !state.bezierClosed || state.bezierNodes.length < 3) return null;
    const nodes = state.bezierNodes, n = nodes.length;
    // 1) 優先檢查切線控制把手（選中節點優先，避免與相鄰把手重疊時點錯）
    const order = [];
    if (state.bezierSel >= 0 && state.bezierSel < n) order.push(state.bezierSel);
    for (let i = 0; i < n; i++) if (i !== state.bezierSel) order.push(i);
    for (const i of order) {
      const nd = nodes[i];
      for (const side of ['ho', 'hi']) {
        const h = nd[side];
        if (bezierHandleDist(h) <= 1e-6) continue;
        const hp = map.project([nd.p[0] + h[0], nd.p[1] + h[1]]);
        if (Math.hypot(pt.x - hp.x, pt.y - hp.y) <= 12) return { type: 'handle', idx: i, side };
      }
    }
    // 2) 錨點節點
    for (const i of order) {
      const np = map.project(nodes[i].p);
      if (Math.hypot(pt.x - np.x, pt.y - np.y) <= 13) return { type: 'node', idx: i };
    }
    // 3) 曲線段中點加點提示
    for (let i = 0; i < n; i++) {
      const a = nodes[i], b = nodes[(i + 1) % n];
      const mpLL = evalCubicBezier(
        a.p, [a.p[0] + a.ho[0], a.p[1] + a.ho[1]],
        [b.p[0] + b.hi[0], b.p[1] + b.hi[1]], b.p, 0.5,
      );
      const mp = map.project(mpLL);
      if (Math.hypot(pt.x - mp.x, pt.y - mp.y) <= 11) return { type: 'mid', idx: i };
    }
    return null;
  };

  // 拖曳輪廓／多邊形點繪／貝茲曲線（鋼筆節點＋切線把手＋手繪圈畫）
  let drag = null, moved = false;
  const startDragShape = (e) => {
    if (bezDrag) return;
    if ((state.shapeKind === 'polygon' || state.shapeKind === 'freehand') && !state.ringLL) return;
    if (state.shapeKind === 'freehand' && state.bezierClosed && hitTestBezier(e.point)) return;
    e.preventDefault();
    drag = {
      lon: e.lngLat.lng - state.lon, lat: e.lngLat.lat - state.lat,
      prevLon: e.lngLat.lng, prevLat: e.lngLat.lat,
    };
    moved = false;
    map.getCanvas().style.cursor = 'grabbing';
    map.dragPan.disable();
  };
  map.on('mousedown', 'box-fill', startDragShape);
  map.on('touchstart', 'box-fill', (e) => { if (e.points?.length === 1) startDragShape(e); });

  // 貝茲曲線：編輯節點／把手／加點，或鋼筆點拖繪製／手繪圈畫
  map.on('mousedown', (e) => {
    if (e.originalEvent?.button && e.originalEvent.button !== 0) return;
    if (state.shapeKind !== 'freehand') return;

    // (A) 已閉合貝茲曲線：命中把手／錨點／中點加點
    if (state.bezierClosed) {
      const hit = hitTestBezier(e.point);
      if (!hit) return;
      e.preventDefault();
      map.dragPan.disable();
      if (hit.type === 'handle') {
        state.bezierSel = hit.idx;
        bezDrag = { type: 'handle', idx: hit.idx, side: hit.side };
        map.getCanvas().style.cursor = 'grabbing';
        syncDrawUI();
        map.getSource('box')?.setData(boxGeo());
      } else if (hit.type === 'node') {
        state.bezierSel = hit.idx;
        bezDrag = { type: 'node', idx: hit.idx, startPt: e.point, moved: false };
        map.getCanvas().style.cursor = 'grabbing';
        syncDrawUI();
        map.getSource('box')?.setData(boxGeo());
      } else if (hit.type === 'mid') {
        const n = state.bezierNodes.length;
        const a = state.bezierNodes[hit.idx], b = state.bezierNodes[(hit.idx + 1) % n];
        const sp = splitBezierSegment(a, b, 0.5);
        a.ho = sp.aHo; b.hi = sp.bHi;
        const ins = hit.idx + 1;
        state.bezierNodes.splice(ins, 0, sp.mid);
        state.bezierSel = ins;
        bezDrag = { type: 'node', idx: ins, startPt: e.point, moved: true };
        map.getCanvas().style.cursor = 'grabbing';
        syncBezierToRing(false);
        refresh();
      }
      return;
    }

    // (B) 尚未閉合 — 手繪圈畫轉貝茲節點
    if (state.bezierTool === 'sketch') {
      e.preventDefault();
      freehandDown = true;
      state.drawPts = [[e.lngLat.lng, e.lngLat.lat]];
      map.dragPan.disable();
      refresh();
      return;
    }

    // (C) 尚未閉合 — 鋼筆模式：點回起點閉合，或新增節點＋拖曳拉出切線把手
    e.preventDefault();
    if (state.bezierNodes.length >= 3) {
      const p0 = map.project(state.bezierNodes[0].p);
      if (Math.hypot(e.point.x - p0.x, e.point.y - p0.y) <= 16) {
        suppressClick = true;
        closeBezierCurve();
        setTimeout(() => { suppressClick = false; }, 80);
        return;
      }
    }
    const nd = { p: [e.lngLat.lng, e.lngLat.lat], hi: [0, 0], ho: [0, 0], mode: 'smooth', auto: true };
    state.bezierNodes.push(nd);
    state.bezierSel = state.bezierNodes.length - 1;
    if (state.bezierNodes.length >= 2) autoSmoothBezierNodes(state.bezierNodes, false, 0.28, true);
    bezDrag = { type: 'pen-pull', idx: state.bezierSel, startPt: e.point, pulled: false };
    map.dragPan.disable();
    refresh();
  });

  const move = (e) => {
    if (bezDrag) {
      const nd = state.bezierNodes[bezDrag.idx];
      if (!nd) return;
      if (bezDrag.type === 'pen-pull') {
        if (Math.hypot(e.point.x - bezDrag.startPt.x, e.point.y - bezDrag.startPt.y) > 5) {
          bezDrag.pulled = true;
          nd.auto = false;
          nd.mode = 'smooth';
          const dx = e.lngLat.lng - nd.p[0], dy = e.lngLat.lat - nd.p[1];
          nd.ho = [dx, dy];
          nd.hi = [-dx, -dy];
          map.getSource('box')?.setData(boxGeo());
        }
        return;
      }
      if (bezDrag.type === 'handle') {
        const dx = e.lngLat.lng - nd.p[0], dy = e.lngLat.lat - nd.p[1];
        nd[bezDrag.side] = [dx, dy];
        nd.auto = false;
        const opp = bezDrag.side === 'hi' ? 'ho' : 'hi';
        if (e.originalEvent?.altKey) {
          nd.mode = 'corner';
        } else if (nd.mode === 'smooth') {
          const cosLat = Math.max(0.2, Math.cos((nd.p[1] * Math.PI) / 180));
          const lenCur = Math.hypot(dx * cosLat, dy);
          const lenOpp = Math.hypot(nd[opp][0] * cosLat, nd[opp][1]);
          if (lenCur > 1e-7) {
            const k = lenOpp > 1e-7 ? lenOpp / lenCur : 1;
            nd[opp] = [-dx * k, -dy * k];
          }
        }
        syncBezierToRing(false);
        map.getSource('box')?.setData(boxGeo());
        updateBezierHintText();
        return;
      }
      if (bezDrag.type === 'node') {
        if (!bezDrag.moved && Math.hypot(e.point.x - bezDrag.startPt.x, e.point.y - bezDrag.startPt.y) > 3) {
          bezDrag.moved = true;
        }
        if (bezDrag.moved) {
          nd.p = [e.lngLat.lng, e.lngLat.lat];
          syncBezierToRing(false);
          map.getSource('box')?.setData(boxGeo());
          updateBezierHintText();
        }
        return;
      }
    }
    if (freehandDown) {
      const last = state.drawPts[state.drawPts.length - 1];
      const pt = [e.lngLat.lng, e.lngLat.lat];
      if (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) > 0.00018) {
        state.drawPts.push(pt);
        map.getSource('box')?.setData(boxGeo());
      }
      return;
    }
    if (state.shapeKind === 'freehand' && !state.bezierClosed && state.bezierTool === 'pen' && state.bezierNodes.length) {
      hoverLL = [e.lngLat.lng, e.lngLat.lat];
      map.getSource('box')?.setData(boxGeo());
      return;
    }
    if (state.shapeKind === 'polygon' && !state.ringLL && state.drawPts.length) {
      hoverLL = [e.lngLat.lng, e.lngLat.lat];
      map.getSource('box')?.setData(boxGeo());
      return;
    }
    if (drag) {
      moved = true;
      const dLon = e.lngLat.lng - drag.prevLon, dLat = e.lngLat.lat - drag.prevLat;
      drag.prevLon = e.lngLat.lng; drag.prevLat = e.lngLat.lat;
      state.lon += dLon; state.lat += dLat; state.title = null;
      shiftCustomShape(dLon, dLat);
      refresh();
      return;
    }
    // 閒置游標提示（貝茲節點／把手／加點）
    if (state.shapeKind === 'freehand' && state.bezierClosed) {
      const hit = hitTestBezier(e.point);
      if (hit) map.getCanvas().style.cursor = hit.type === 'mid' ? 'copy' : 'move';
      else if (map.queryRenderedFeatures(e.point, { layers: ['box-fill'] }).length) map.getCanvas().style.cursor = 'grab';
      else map.getCanvas().style.cursor = '';
    }
  };
  map.on('mousemove', move); map.on('touchmove', move);
  const end = () => {
    if (bezDrag) {
      const prev = bezDrag;
      bezDrag = null;
      if (prev.type === 'pen-pull') {
        if (!prev.pulled && state.bezierNodes.length >= 2) {
          autoSmoothBezierNodes(state.bezierNodes, false, 0.28, true);
        }
        refresh();
        return;
      }
      map.dragPan.enable();
      map.getCanvas().style.cursor = '';
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 60);
      refresh();
      return;
    }
    if (freehandDown) {
      freehandDown = false;
      if (state.drawPts.length >= 4) finalizeCustomShape(state.drawPts, 'freehand');
      else { state.drawPts = []; hint('請按住滑鼠圈出一塊區域', 2600); }
      syncDrawUI();
      refresh();
      return;
    }
    if (!drag) return;
    drag = null;
    if (!(state.shapeKind === 'freehand' && !state.ringLL)) map.dragPan.enable();
    map.getCanvas().style.cursor = '';
  };
  map.on('mouseup', end); map.on('touchend', end);
  window.addEventListener('mouseup', () => { if (bezDrag || freehandDown || drag) end(); });
  map.on('mouseenter', 'box-fill', () => { if (!freehandDown && !bezDrag && !(state.shapeKind === 'polygon' && !state.ringLL) && !(state.shapeKind === 'freehand' && !state.bezierClosed)) map.getCanvas().style.cursor = 'grab'; });
  map.on('mouseleave', 'box-fill', () => { if (!drag && !bezDrag) map.getCanvas().style.cursor = ''; });
  map.on('contextmenu', (e) => {
    if (state.shapeKind === 'freehand' && state.bezierClosed) {
      const hit = hitTestBezier(e.point);
      if (hit?.type === 'node') {
        e.preventDefault();
        deleteSelectedBezierNode(hit.idx);
      }
    }
  });
  map.on('dblclick', (e) => {
    if (state.shapeKind === 'freehand' && !state.bezierClosed && state.bezierTool === 'pen' && state.bezierNodes.length >= 3) {
      e.preventDefault();
      // 雙擊第二次 mousedown 可能在最後補了一顆重疊節點，自動移除再閉合
      const n = state.bezierNodes.length;
      if (n >= 4) {
        const a = map.project(state.bezierNodes[n - 2].p), b = map.project(state.bezierNodes[n - 1].p);
        if (Math.hypot(a.x - b.x, a.y - b.y) <= 14) state.bezierNodes.pop();
      }
      closeBezierCurve();
      return;
    }
    if (state.shapeKind === 'freehand' && state.bezierClosed) {
      const hit = hitTestBezier(e.point);
      if (hit?.type === 'node') {
        e.preventDefault();
        state.bezierSel = hit.idx;
        toggleSelectedBezierCorner();
        return;
      }
    }
    if (state.shapeKind === 'polygon' && !state.ringLL && state.drawPts.length >= 3) {
      e.preventDefault();
      finalizeCustomShape(state.drawPts, 'polygon');
      syncDrawUI();
    }
  });
  map.on('click', (e) => {
    if (suppressClick) { suppressClick = false; return; }
    if (moved) { moved = false; return; }
    if (state.shapeKind === 'polygon' && !state.ringLL) {
      // 點在起點附近（<= 16 px）即自動閉合
      if (state.drawPts.length >= 3) {
        const p0 = map.project(state.drawPts[0]);
        if (Math.hypot(e.point.x - p0.x, e.point.y - p0.y) <= 16) {
          finalizeCustomShape(state.drawPts, 'polygon');
          syncDrawUI();
          return;
        }
      }
      state.drawPts.push([e.lngLat.lng, e.lngLat.lat]);
      refresh();
      return;
    }
    if (state.shapeKind === 'freehand') {
      if (!state.bezierClosed) return;
      if (hitTestBezier(e.point) || map.queryRenderedFeatures(e.point, { layers: ['box-fill'] }).length) return;
      // 編輯貝茲曲線時點空白地圖只取消節點選取，避免誤點把整條曲線瞬移走
      if (state.bezierSel >= 0) { state.bezierSel = -1; refresh(); }
      return;
    }
    if (map.queryRenderedFeatures(e.point, { layers: ['box-fill'] }).length) return;
    const dLon = e.lngLat.lng - state.lon, dLat = e.lngLat.lat - state.lat;
    state.lon = e.lngLat.lng; state.lat = e.lngLat.lat; state.title = null;
    shiftCustomShape(dLon, dLat);
    refresh();
  });

  // 貝茲編輯快捷鍵（Delete/Backspace 刪節點或退回一點、Enter 閉合、Esc 取消選取）
  window.addEventListener('keydown', (e) => {
    if (document.body.classList.contains('viewing')) return;
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (state.shapeKind !== 'freehand') return;
    if (e.key === 'Backspace' || e.key === 'Delete') {
      if (state.bezierClosed && state.bezierSel >= 0) {
        e.preventDefault();
        deleteSelectedBezierNode();
      } else if (!state.bezierClosed && state.bezierNodes.length) {
        e.preventDefault();
        $('drawUndo').click();
      }
    } else if (e.key === 'Enter' && !state.bezierClosed && state.bezierNodes.length >= 3) {
      e.preventDefault();
      closeBezierCurve();
    } else if (e.key === 'Escape') {
      if (state.bezierClosed && state.bezierSel >= 0) { state.bezierSel = -1; refresh(); }
      else if (!state.bezierClosed && state.bezierNodes.length) { $('drawClear').click(); }
    }
  });
}

// ---------- 預設、搜尋、收藏 ----------
// 「推薦」是原本的精選選點；其餘分類來自 places/，和地圖選點共用同一組卡片。
const RECOMMENDED = '推薦';
let presetKind = RECOMMENDED;
const MOMENTS = '城市時刻';
const KINDS = { [RECOMMENDED]: null, 地標: ['地標'], 校園: ['校園'], 機場港口: ['機場', '港口'], 山城: ['山城'], [MOMENTS]: [] };
const presetList = () => presetKind === RECOMMENDED ? PRESETS : featured.filter((p) => KINDS[presetKind].includes(p.category))
  .map((p) => ({ name: `place-${p.id}`, title: p.short, full: p.name, lon: p.lon, lat: p.lat, size: p.size }));
function setPresetKind(kind) {
  if (kind === presetKind) return;
  presetKind = kind;
  $('presets').hidden = kind === MOMENTS;
  $('cityMoments').hidden = kind !== MOMENTS;
  history.replaceState(null, '', location.pathname + location.search + (kind === MOMENTS ? '#moments' : ''));
  renderPresets();
  $('presets').scrollTo(0, 0);
  refresh();
}
for (const kind of Object.keys(KINDS)) {
  const b = document.createElement('button');
  b.type = 'button'; b.dataset.kind = kind;
  b.textContent = kind;
  b.onclick = () => setPresetKind(kind);
  $('presetKinds').appendChild(b);
}
function renderPresets() {
  document.querySelectorAll('#presetKinds button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === presetKind)));
  $('presets').innerHTML = '';
  for (const p of presetList()) {
    const b = document.createElement('button');
    b.className = 'card'; b.dataset.name = p.name;
    const built = state.packs.some((q) => q.name === p.name);
    b.title = `${p.full || p.title}　${p.lat.toFixed(2)}°N ${p.lon.toFixed(2)}°E`;
    b.innerHTML = `<b>${p.title}</b>${built ? '<i>●</i>' : ''}`;
    b.onclick = () => {
      const dLon = p.lon - state.lon, dLat = p.lat - state.lat;
      Object.assign(state, { lon: p.lon, lat: p.lat, size: p.size, title: p.title });
      shiftCustomShape(dLon, dLat);
      refresh(); fitBox();
    };
    $('presets').appendChild(b);
  }
}
// 選點只移動地圖，保留自訂裁切，確認後才開始下載模型。
function choosePreset(index) {
  setPresetKind(RECOMMENDED);
  $('presets').children[index]?.click();
}
$('daily').onclick = () => choosePreset(Math.floor((Date.now()+8*3600000)/86400000) % PRESETS.length);
$('randomPlace').onclick = () => {
  const options = PRESETS.map((p,i) => i).filter(i => PRESETS[i].lon !== state.lon || PRESETS[i].lat !== state.lat);
  choosePreset(options[Math.floor(Math.random()*options.length)]);
};

const savedKey = 'diorama.savedViews';
function savedViews() {
  try {
    return JSON.parse(localStorage.getItem(savedKey) || '[]').filter(v => typeof v?.link === 'string' && v.link.startsWith('?lon='));
  } catch { return []; }
}
function updateViews(list) {
  try { localStorage.setItem(savedKey, JSON.stringify(list)); }
  catch {
    // 空間不足時只略過新縮圖，保留既有收藏。
    if (list[0]?.thumb) {
      const [first,...older]=list;
      try {
        localStorage.setItem(savedKey,JSON.stringify([{...first,thumb:undefined},...older]));
        renderViews(); return true;
      } catch { /* 私密瀏覽或配額不足 */ }
    }
    hint('瀏覽器無法儲存收藏，仍可複製分享連結。'); return false;
  }
  renderViews();
  return true;
}
function savedLink(a,link) {
  a.href=link;
  // 同地點改鏡頭只改了 hash，瀏覽器預設不會重新初始化檢視器。
  a.onclick=e=>{
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.search!==location.search) return;
    e.preventDefault();
    history.pushState(null,'',link);
    location.reload();
  };
}
function openGallery() {
  const dialog=$('artGallery'), grid=$('galleryGrid');
  grid.replaceChildren();
  const views=savedViews();
  $('galleryCount').textContent=views.length+' 件作品　／　本機收藏';
  for (const [i,v] of views.entries()) {
    const a=document.createElement('a');
    savedLink(a,v.link);
    const info=v.art;
    if (v.thumb?.startsWith?.('data:image/jpeg;base64,')) {
      const img=document.createElement('img');
      img.alt=info?.title || v.label;
      img.src=v.thumb;
      a.append(img);
    }
    const add=(tag,text)=>{
      const item=document.createElement(tag);
      item.textContent=text;
      a.append(item);
    };
    add('small',[String(views.length-i).padStart(2,'0'),info?.label,info?.edition,info?.time].filter(Boolean).join('　'));
    add('h3',info?.title || v.label);
    if (info) {
      add('small',info.coords);
      add('p',info.essay);
    }
    grid.append(a);
  }
  dialog.showModal();
}
$('openGallery').onclick=openGallery;
function renderViews() {
  const list = savedViews();
  $('openGallery').hidden=!list.length;
  for (const target of [$('savedMap'), $('savedViewer')]) {
    target.replaceChildren();
    if (!list.length) continue;
    const heading = document.createElement('div');
    heading.className = 'sec-t';
    heading.textContent = '我的畫面 · 本機';
    const gallery=document.createElement('button');
    gallery.type='button'; gallery.textContent='展覽模式'; gallery.onclick=openGallery;
    heading.append('　',gallery);
    target.append(heading);
    for (const view of list) {
      const row = document.createElement('div'), a = document.createElement('a'), del = document.createElement('button');
      row.className = 'saved-row';
      savedLink(a,view.link);
      a.textContent = view.label;
      del.textContent = '×';
      del.setAttribute('aria-label', '移除收藏 ' + view.label);
      del.onclick = () => updateViews(savedViews().filter(v => v.link !== view.link));
      row.append(a,del);
      target.append(row);
    }
  }
}
$('saveView').onclick = () => {
  const p = state.current, viewer = $('viewer').contentWindow.__diorama;
  if (!p || !viewer?.ready) return hint('模型就緒後即可收藏畫面。');
  const url = new URL(shareURL(p,viewer.style(),viewer.snapshot()));
  if (p.title) url.searchParams.set('title',p.title);
  const link = url.search + url.hash;
  const label = (p.title || p.name) + ' · ' + new Date().toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const list = savedViews().filter(v => v.link !== link);
  const view={link,label,art:viewer.artInfo?.()};
  try { view.thumb=viewer.artThumb?.(); } catch { /* 畫布不可讀時仍收藏鏡頭。 */ }
  if (updateViews([view,...list])) { measure('save_scene'); hint('已存到這台裝置，可在「換地點」找到我的畫面。'); }
};
renderViews();
function shelfItem(p) {
  const b = document.createElement('div');
  b.className = 'shelf-item';
  b.tabIndex = 0;
  b.innerHTML = `<div class="th${p.thumb ? '' : ' empty'}" style="${p.thumb ? `background-image:url('${asset(p.thumb)}')` : ''}">${p.thumb ? '' : `<i>${(p.size_m / 1000).toFixed(1)} km</i>`}</div><span></span>`;
  b.querySelector('span').textContent = p.title || `${p.center.lat.toFixed(3)}°N ${p.center.lon.toFixed(3)}°E`;
  b.title = `${p.title || ''}　${p.center.lat.toFixed(4)}°N ${p.center.lon.toFixed(4)}°E　${(p.size_m / 1000).toFixed(1)} km${p.local ? '\n（存在這台瀏覽器；點一下重新生成）' : ''}`;
  b.onclick = () => openPack(p);
  b.onkeydown = (e) => { if (e.key === 'Enter') openPack(p); };
  if (p.local) {
    const x = document.createElement('button');
    x.className = 'del'; x.textContent = '×'; x.title = '從這台瀏覽器刪掉';
    x.onclick = (e) => { e.stopPropagation(); savePlaces(localPlaces().filter((q) => q.name !== p.name)); renderShelves(); refresh(); };
    b.appendChild(x);
  }
  return b;
}
// ---------- 瀏覽器裡的收藏（localStorage：只放參數＋小縮圖，模型每次重算） ----------
function localPlaces() {
  try { return (JSON.parse(localStorage.getItem(PLACES_KEY)) || []).map((p) => ({ ...p, local: true })); } catch { return []; }
}
function savePlaces(list) {
  const clean = list.map(({ local, ...p }) => p);
  for (;;) {   // 存不下（容量滿）就丟最舊的縮圖
    try { localStorage.setItem(PLACES_KEY, JSON.stringify(clean)); return; } catch {
      const k = clean.findLastIndex((p) => p.thumb);
      if (k < 0) return;
      delete clean[k].thumb;
    }
  }
}
const placeKey = (lon, lat, km, shKind = 'square', ringLL = null) => {
  const tag = shKind === 'square' ? '' : `_${shKind}${ringLL ? '_' + Math.abs(Math.round(ringLL.reduce((a, [x, y]) => a + x * 1e4 + y * 1e4, 0))) % 9973 : ''}`;
  return `g${lat.toFixed(4)}_${lon.toFixed(4)}_${Math.round(km * 1000)}${tag}`;
};
function rememberPlace(p) {
  const list = localPlaces().filter((q) => q.name !== p.name);
  list.unshift({ name: p.name, title: p.title, gallery: p.gallery, center: p.center, size_m: p.size_m, shape: p.shape || null, thumb: p.thumb, t: Date.now() });
  savePlaces(list.slice(0, 40));
}
const allPacks = () => (STATIC ? [...localPlaces(), ...state.packs] : state.packs);
function renderShelves() {
  const list = allPacks();
  for (const el of [$('shelf'), $('shelf2')]) {
    el.innerHTML = '';
    if (!list.length) el.innerHTML = '<span style="font-size:12px;color:var(--ink-soft)">還沒有生成過的地點</span>';
    list.forEach((p) => el.appendChild(shelfItem(p)));
  }
}
async function loadPacks() {
  state.packs = [];
  try {
    // backend.json：靜態網站上是 {api:false}；本機後端會改回 {api:true}
    const be = await (await fetch('./backend.json', { cache: 'no-store' })).json();
    if (!be.api || new URLSearchParams(location.search).has('static')) throw new Error('static');   // ?static＝本機測靜態模式用
    state.packs = await (await fetch(API + 'packs')).json();
  } catch {
    // 沒有後端：讀內附地點的靜態清單
    STATIC = true;
    document.body.classList.add('static');
    try { state.packs = (await (await fetch('../data/packs/index.json')).json()).packs; } catch { state.packs = []; }
  }
  renderShelves();
  renderPresets();
  refresh();
}
// 地名搜尋：讀 R2 上的 placenames.json（內政部地名＋OSM 行政區，約 3.7 萬筆；第一次打字時才下載）
import { base as DATA_BASE, files as DATA_FILES } from './data-sources.json';
const PLACENAMES = DATA_BASE + DATA_FILES.placenames;   // 版本在 web/data-sources.json
const TYPE_LABEL = { L: '地標', S: '聚落', N: '自然', A: '行政區' };
const normName = (s) => (s || '').normalize('NFKC').replace(/\s+/g, '').replace(/台/g, '臺').toLowerCase();
let gaz = null;
function loadGaz() {
  return (gaz ||= Promise.all([
    fetch(PLACENAMES).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    landmarks,
    fetch('./placename-fame.json').then((r) => r.json()).catch(() => ({ rows: [] })),
  ]).then(([d, lm, fame]) => {
    // 地標表（建築＋橋梁）也能搜到
    for (const l of [...(lm.landmarks || []), ...(lm.bridges || [])]) d.rows.push([l.name, '', l.at[0], l.at[1], 'L', l.where || '', 'landmark', '']);
    d.keys = d.rows.map((r) => normName(r[7] || r[0]));
    // 知名度（同名地點排序用，scripts/p3/placename_fame.py 由 OSM 標籤算出）：以名稱＋座標對到列
    const fm = new Map(fame.rows.map(([n, lo, la, s]) => [`${n}|${lo}|${la}`, s]));
    d.fame = d.rows.map((r) => fm.get(`${r[0]}|${r[2]}|${r[3]}`) || 0);
    return d;
  }).catch((e) => { gaz = null; throw e; }));
}
// 排序：名稱完全相同 → 名稱前綴 → 別名前綴 → 名稱包含；名稱完全相同的同名地點依知名度（OSM 聚落等級、有維基條目）排，
// 其餘同級內行政區優先、名稱短者優先
function searchGaz(d, q, limit = 12) {
  const n = normName(q);
  if (!n) return [];
  const score = new Map();
  const put = (i, s) => { if (!score.has(i) || score.get(i) > s) score.set(i, s); };
  d.keys.forEach((k, i) => { if (k === n) put(i, 0); else if (k.startsWith(n)) put(i, 1); else if (n.length >= 2 && k.includes(n)) put(i, 3); });
  for (const [a, i] of d.alias_index) if (a.startsWith(n)) put(i, 2);
  return [...score].map(([i, s]) => [d.rows[i], s, d.fame[i]])
    .sort((x, y) => x[1] - y[1] || (x[1] === 0 ? y[2] - x[2] : 0) || (x[0][4] === 'A' ? 0 : 1) - (y[0][4] === 'A' ? 0 : 1) || x[0][0].length - y[0][0].length)
    .slice(0, limit).map(([r]) => ({ name: r[0], alias: r[1], lon: r[2], lat: r[3], type: r[4], where: r[5] }));
}
// 沒有名稱的方框：先看是否在機場、校園或地標範圍內，再看最近的車站，最後才用聚落與地物名
async function nearestName(lon, lat) {
  const [d, places, stations] = await Promise.all([
    loadGaz().catch(() => null), import('./place-names.js'),
    fetch('./station-names.json').then((r) => r.json()).catch(() => []),
  ]);
  return places.nameAt(lon, lat, { rows: d?.rows, fame: d?.fame, stations });
}
// 解析使用者輸入的經緯度（支援 "25.0337, 121.5648"、空白分隔、"121.5648, 25.0337"、Google Maps @lat,lon、度分秒）
function parseCoordInput(raw) {
  const s = (raw || '').trim();
  if (!s) return null;
  // 度分秒：25°02'01"N 121°33'53"E
  const dms = [...s.matchAll(/(\d{1,3})\s*[°度]\s*(\d{1,2})\s*[′'分]\s*(\d{1,2}(?:\.\d+)?)?\s*[″"秒]?\s*([NSEW北南東西])?/gi)];
  if (dms.length >= 2) {
    const toDec = (m) => {
      let v = +m[1] + +m[2] / 60 + (+(m[3] || 0)) / 3600;
      if (/[SW南西]/i.test(m[4] || '')) v = -v;
      return v;
    };
    let a = toDec(dms[0]), b = toDec(dms[1]);
    const [lon, lat] = (Math.abs(a) > 90 || /[EW東西]/i.test(dms[0][4] || '') || (a >= 114 && a <= 128 && b >= 18 && b <= 29)) ? [a, b] : [b, a];
    if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) return { lon, lat };
  }
  // Google Maps 連結 @lat,lon 或純數字配對
  const gUrl = s.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  const nums = gUrl ? [gUrl[1], gUrl[2]] : s.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 2) return null;
  // 確認不是帶中文字的地名（如「台北101」）
  if (!gUrl && /[\u4e00-\u9fff]/.test(s.replace(/[北南東西緯經度座標定位]/g, ''))) return null;
  const a = parseFloat(nums[0]), b = parseFloat(nums[1]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const [lon, lat] = (Math.abs(a) > 90 || (a >= 114 && a <= 128 && b >= 18 && b <= 29)) ? [a, b] : [b, a];
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lon, lat };
}

function locateCoord(lon, lat) {
  measure('search_place');
  const dLon = lon - state.lon, dLat = lat - state.lat;
  Object.assign(state, { lon, lat, title: null });
  shiftCustomShape(dLon, dLat);
  $('results').classList.remove('on');
  refresh();
  if (map) fitBox();
  hint(`已定位至 ${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E`, 2600);
}

let qTimer = null;
$('q').onkeydown = (e) => {
  if (e.key !== 'Enter') return;
  const q = $('q').value.trim();
  const coord = parseCoordInput(q);
  if (coord) { e.preventDefault(); locateCoord(coord.lon, coord.lat); return; }
  const first = $('results').querySelector('div[data-pick]');
  if (first) { e.preventDefault(); first.click(); }
};
$('q').oninput = () => {
  clearTimeout(qTimer);
  qTimer = setTimeout(async () => {
    const q = $('q').value.trim();
    const box = $('results');
    if (!q) { box.classList.remove('on'); return; }

    // 優先檢查經緯度輸入
    const coord = parseCoordInput(q);
    if (coord) {
      box.innerHTML = '';
      const d = document.createElement('div');
      d.dataset.pick = '1';
      d.innerHTML = '<span></span><small>座標定位・按 Enter</small>';
      d.firstChild.textContent = `${coord.lat.toFixed(5)}°N, ${coord.lon.toFixed(5)}°E`;
      d.onclick = () => locateCoord(coord.lon, coord.lat);
      box.appendChild(d);
      box.classList.add('on');
      return;
    }

    let rows;
    try { rows = searchGaz(await loadGaz(), q); } catch {
      box.innerHTML = '<div><small>地名資料下載失敗（網路），稍後再試</small></div>'; box.classList.add('on'); return;
    }
    if ($('q').value.trim() !== q) return;
    const seen = new Set();
    box.innerHTML = '';
    for (const r of rows) {
      const k = `${r.name}${r.lon.toFixed(3)}${r.lat.toFixed(3)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const d = document.createElement('div');
      d.dataset.pick = '1';
      d.innerHTML = '<span></span><small></small>';
      d.firstChild.textContent = r.name;
      d.lastChild.textContent = `${r.where ? r.where + '・' : ''}${TYPE_LABEL[r.type] || ''}`;
      d.onclick = () => {
        measure('search_place');
        const dLon = r.lon - state.lon, dLat = r.lat - state.lat;
        Object.assign(state, { lon: r.lon, lat: r.lat, title: r.name });
        shiftCustomShape(dLon, dLat);
        box.classList.remove('on'); $('q').value = r.name; refresh(); fitBox();
      };
      box.appendChild(d);
    }
    if (!box.children.length) box.innerHTML = '<div><small>找不到這個地名（支援內政部地名、OSM 行政區、地標或直接輸入經緯度）</small></div>';
    box.classList.add('on');
  }, 220);
};
$('size').oninput = (e) => { state.size = +e.target.value; refresh(); };
// 靜態模式：點地圖或按鈕時的提示（幾秒後自己消失）
let hintTimer = null;
function hint(text, ms = 3200) {
  $('hint').textContent = text;
  $('hint').classList.add('on');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => $('hint').classList.remove('on'), ms);
}

// ---------- 生成 ----------
$('go').onclick = async () => {
  if (state.shapeKind === 'freehand' && state.bezierClosed) {
    if (!syncBezierToRing(true) || state.bezierSpanM < 180) {
      hint('範圍至少要 200 m，請把點拉開再生成', 3200);
      return;
    }
    refresh();
  }
  const hit = packFor(state);
  if (hit) return openPack(hit);
  const shape = state.shapeKind === 'square'
    ? null
    : { kind: state.shapeKind, ring_ll: state.ringLL || null, optimized: !!state.ringLL };
  if (STATIC || shape || state.size > SIZE_MAX || nearGuishan(state.lon, state.lat)) {
    return generate({
      name: placeKey(state.lon, state.lat, state.size, state.shapeKind, state.ringLL),
      title: state.title || '',
      center: { lon: state.lon, lat: state.lat },
      size_m: Math.round(state.size * 1000),
      shape,
      local: true,
    });
  }
  $('go').disabled = true;
  const title = state.title || '';
  try {
    const r = await (await fetch(API + 'build', { method: 'POST', body: JSON.stringify({ lon: state.lon, lat: state.lat, size_m: Math.round(state.size * 1000), title }) })).json();
    if (r.error) throw new Error(r.error);
    if (r.cached) { await loadPacks(); return openPack(r.summary); }
    await watchJob(r.job, title || `${state.lat.toFixed(4)}°N ${state.lon.toFixed(4)}°E`);
  } catch (e) {
    showProgress(state.title || '生成失敗'); $('err').style.display = 'block'; $('err').textContent = String(e.message || e);
    setTimeout(() => $('progress').classList.remove('on'), 5000);
  } finally { $('go').disabled = false; }
};
function showProgress(title, stages = STAGES, labels = STAGE_LABEL) {
  $('progress').classList.remove('exhibit','slow');
  $('progress').style.removeProperty('--pan');
  proof.className = '';
  proof.style.removeProperty('--turn');
  $('pTitle').textContent = title;
  $('pMeta').textContent = `${state.lat.toFixed(4)}°N ${state.lon.toFixed(4)}°E・${state.size.toFixed(1)} km 見方`;
  $('steps').innerHTML = stages.map((s) => `<li data-s="${s}">${labels[s]}</li>`).join('');
  $('err').style.display = 'none';
  $('bar').firstElementChild.style.width = '0';
  $('elapsed').textContent = '排隊中';
  $('progress').classList.add('on');
}
function watchJob(id, title) {
  showProgress(title);
  return new Promise((resolve, reject) => {
    const tick = async () => {
      let j;
      try { j = await (await fetch(API + 'job/' + id)).json(); } catch (e) { return reject(e); }
      const idx = j.stage_index;
      document.querySelectorAll('#steps li').forEach((li, i) => { li.className = i < idx || j.state === 'done' ? 'done' : i === idx ? 'cur' : ''; });
      $('bar').firstElementChild.style.width = `${j.state === 'done' ? 100 : Math.max(4, ((idx + 0.5) / j.stage_count) * 100)}%`;
      $('elapsed').textContent = j.state === 'queued' ? '排隊中（一次只建一個）' : `已經 ${Math.round(j.elapsed_s)} 秒${j.state === 'running' ? '・通常 20–60 秒' : ''}`;
      if (j.state === 'error') { $('err').style.display = 'block'; $('err').textContent = j.error; return reject(new Error('建包失敗')); }
      if (j.state === 'done') {
        $('elapsed').textContent = `完成，用了 ${j.elapsed_s} 秒`;
        await loadPacks();
        setTimeout(() => { $('progress').classList.remove('on'); openPack(state.packs.find((p) => p.name === j.name)); resolve(); }, 700);
        return;
      }
      setTimeout(tick, 700);
    };
    tick();
  });
}

// ---------- 瀏覽器生成（Web Worker） ----------
// 比較候選版本用的開關（?lab=film:0）原樣交給模型頁。
const LAB_ARG = ((v) => (v ? '&lab=' + encodeURIComponent(v) : ''))(new URLSearchParams(location.search).get('lab'));
// 生成好的資料包放在 window.__dioramaPacks[name]，viewer.html?gen=name 從 parent 取（只留最近 2 個，省記憶體）
window.__dioramaPacks = {};
let worker = null, genSeq = 0;
const genWait = new Map();
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./gen/worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => { const m = e.data, w = genWait.get(m.id); if (w) w(m); };
  worker.onerror = (e) => { e.preventDefault?.(); for (const w of genWait.values()) w({ type: 'error', code: 'worker', message: e.message || '生成程式載入失敗' }); genWait.clear(); worker = null; };
  return worker;
}
const toolLayout=new URLSearchParams(location.search).get('ui') ?? 'work';
const study=/^(b|work|photo|min)$/.test(toolLayout) || (import.meta.env.DEV && /^[ac]$/.test(toolLayout));
if (study) document.body.classList.add('layout-study');
const roofReviewArg = new URLSearchParams(location.search).get('approvedRoofs') === '0' ? '&approvedRoofs=0' : '';
function viewerURL(p) {
  return `viewer.html?${p.local ? 'gen' : 'pack'}=${encodeURIComponent(p.name)}${state.style ? '&style=' + encodeURIComponent(state.style) : ''}${LAB_ARG}${roofReviewArg}${editionArgs(p)}${p.shot ? '#' + p.shot : ''}`;
}
// 直接沿用建包資料，在 WebGL 初始化前顯示可轉動的地形草圖。
const relief = $('relief'), proof = $('proof');
proof.onpointerdown = e => {
  proof.setPointerCapture(e.pointerId);
  const start = e.clientX, angle = parseFloat(proof.style.getPropertyValue('--turn') || '40');
  proof.onpointermove = move => {
    if (proof.hasPointerCapture(move.pointerId)) proof.style.setProperty('--turn', (angle + move.clientX - start) + 'deg');
  };
};
function previewTerrain({ heights, clipRing, size }) {
  const g = relief.getContext('2d');
  if (!g) return;
  proof.classList.add('land');
  g.resetTransform();
  g.clearRect(0, 0, 320, 320);
  g.save();
  g.setTransform(320 / size, 0, 0, -320 / size, 160, 160);
  if (clipRing) {
    g.beginPath();
    for (const [x,y] of clipRing) g.lineTo(x,y);
    g.clip();
  }
  g.resetTransform();
  heights.forEach((h, i) => {
    const slope = (i % 64 ? heights[i-1] - h : 0) + (i >= 64 ? heights[i-64] - h : 0);
    const light = Math.max(42, Math.min(88, 76 + (slope || 0) * 350 / size));
    g.fillStyle = !Number.isFinite(h) ? '#ddd9ce' : h <= 0 ? '#86b6bd' : 'hsl(82 23% ' + light + '%)';
    g.fillRect(i % 64 * 5, Math.floor(i / 64) * 5, 5, 5);
  });
  g.restore();
}
function previewFeatures(pack) {
  if (!proof.classList.contains('land')) return;
  const scale = 320 / pack.meta.size_m;
  const paths = $('rivers').getContext('2d'), roofs = $('roofs').getContext('2d');
  if (!paths || !roofs) return;
  for (const g of [paths,roofs]) {
    g.resetTransform();
    g.clearRect(0,0,320,320);
    g.setTransform(scale, 0, 0, -scale, 160, 160);
  }
  for (const [items, color] of [[pack.water, '#679ca5'], [pack.roads, '#ede7d8'], [pack.buildings, '#fffaf1']]) {
    const g = items === pack.buildings ? roofs : paths;
    g.strokeStyle = g.fillStyle = color;
    for (const item of items.slice(0, 1800)) {
      g.beginPath();
      for (const ring of item.rings || [item.pts]) {
        for (let i = 0; i < ring.length; i++) {
          if (i) g.lineTo(...ring[i]); else g.moveTo(...ring[i]);
        }
      }
      if (item.pts) { g.lineWidth = item.w; g.stroke(); } else g.fill('evenodd');
    }
  }
  proof.classList.add('detail');
}
async function generate(p) {
  if (window.__viewerPending) return;
  Object.assign(state, { lon: p.center.lon, lat: p.center.lat, size: p.size_m / 1000 });
  const cached = window.__dioramaPacks[p.name];
  if (cached) {
    const {n,pad_cells:pad} = cached.meta.height;
    const grid = new Float32Array(cached.height);
    const at = j => pad + Math.floor((j+.5)*(n-2*pad)/64);
    const heights = Float32Array.from({length:4096},(_,i) => grid[at(i>>6)*n + at(i%64)]);
    showProgress(p.title || '某處', GEN_STAGES, GEN_LABEL);
    $('progress').classList.add('exhibit');
    previewTerrain({heights, size:p.size_m, clipRing:cached.meta.clip?.ring});
    previewFeatures(cached);
    $('bar').firstElementChild.style.width = '88%';
    return showPack(p);
  }
  $('go').disabled = true;
  if (!p.title && nearGuishan(p.center.lon, p.center.lat)) p.title = guishan.title;
  const title = p.title || nearestName(p.center.lon, p.center.lat);
  const label = p.title || `${p.center.lat.toFixed(4)}°N ${p.center.lon.toFixed(4)}°E`;
  showProgress(p.title || '某處', GEN_STAGES, GEN_LABEL);
  $('progress').classList.add('exhibit');
  const preset = PRESETS.find(place => Math.hypot(place.lon-state.lon,place.lat-state.lat)<.00001);
  if (!p.title && preset) $('pTitle').textContent = preset.title;
  const started = performance.now();
  measure('generate_start');
  const id = ++genSeq;
  // 圖磚下載時先載入檢視器模組。地圖釋放 WebGL 後才允許模型初始化。
  let release;
  window.__viewerPending = { name: p.name, center: p.center, size_m: p.size_m, ready: new Promise(resolve => { release = resolve; }) };
  $('viewer').src = viewerURL(p);
  const tick = setTimeout(() => {
    $('elapsed').textContent = '仍在準備這片地景，請稍候';
    $('progress').classList.add('slow');
  }, 12000);
  try {
    const m = await new Promise((resolve) => {
      genWait.set(id, (m) => {
        if (m.type !== 'progress') { genWait.delete(id); resolve(m); return; }
        if (m.preview) previewTerrain(m.preview);
        const idx = GEN_STAGES.indexOf(m.stage);
        document.querySelectorAll('#steps li').forEach((li, i) => (li.className = i < idx || m.stage === '完成' ? 'done' : i === idx ? 'cur' : ''));
        $('bar').firstElementChild.style.width = `${Math.max(4, m.frac * 88)}%`;
      });
      getWorker().postMessage({ id, params: { lon: p.center.lon, lat: p.center.lat, size_m: p.size_m, name: p.name, title: label, shape: p.shape || null } });
    });
    if (m.type === 'error') throw m;
    previewFeatures(m.pack);
    p.title = await title;
    if (p.title) m.pack.meta.title = p.title;
    const keep = Object.keys(window.__dioramaPacks).slice(-1);
    window.__dioramaPacks = Object.fromEntries(keep.map((k) => [k, window.__dioramaPacks[k]]));
    window.__dioramaPacks[p.name] = m.pack;
    $('elapsed').textContent = '正在準備立體模型';
    rememberPlace({ ...p, thumb: localPlaces().find((q) => q.name === p.name)?.thumb });
    renderShelves();
    showPack(p, release, started);
  } catch (e) {
    measure('generate_error');
    $('viewer').src = 'about:blank';
    delete window.__viewerPending;
    release();
    $('progress').classList.remove('on');
    if (!map) makeMap();
    refresh(); if (map) fitBox();
    // 安靜的提示：沒有陸地、網路失敗；其他錯誤才在進度框顯示細節
    if (e.code === 'sea' || e.code === 'size') hint(e.message, 4200);
    else if (e.code === 'network') hint('連不上資料來源（網路或資料伺服器問題），稍後再試一次。', 4200);
    else if (e.code === 'worker') hint('生成程式沒有載入成功，請重新整理頁面再試一次。', 5200);
    else { showProgress(label, GEN_STAGES, GEN_LABEL); $('err').style.display = 'block'; $('err').textContent = `生成失敗：${e.message || e}`; console.warn(e.stack || e); setTimeout(() => $('progress').classList.remove('on'), 6000); }
  } finally { clearTimeout(tick); $('go').disabled = false; }
}
function shareURL(p, style, shot = p.shot) {
  const u = new URL(location.href.split('?')[0].split('#')[0]);
  u.search = new URLSearchParams({ lon: p.center.lon.toFixed(5), lat: p.center.lat.toFixed(5), size: (p.size_m / 1000).toFixed(1), ...(style ? { style } : {}) });
  const edition = editionArgs(p);
  if (edition || galleryAt(p)) {
    u.searchParams.set('lon',p.center.lon);
    u.searchParams.set('lat',p.center.lat);
    u.searchParams.set('title',p.title || '');
  }
  if (edition) {
    u.searchParams.set('landmark',p.landmark);
    if (p.original) u.searchParams.set('original','1');
  }
  if (shot) u.hash = shot;
  if (p.shape) {
    const hash = new URLSearchParams(u.hash.slice(1));
    hash.set('shape', p.shape.kind);
    if (p.shape.ring_ll) hash.set('ring', JSON.stringify(p.shape.ring_ll.map(pt => pt.map(x => +x.toFixed(7)))));
    u.hash = hash.toString();
  }
  return u.toString();
}
$('share').onclick = async () => {
  const p = state.current;
  if (!p) return;
  const viewer = $('viewer').contentWindow.__diorama;
  if (!viewer?.ready) return hint('模型就緒後即可分享畫面。');
  const url = shareURL(p, viewer.style(), viewer.snapshot());
  try { await navigator.clipboard.writeText(url); measure('share_scene'); hint('已複製分享連結：已包含構圖、光影與地景設定。'); }
  catch { prompt('複製這個連結：', url); }
};
// 分享連結進站：?lon=&lat=&size=(km)&style=；精選地點另外帶入 title。
function fromShareLink() {
  const q = new URLSearchParams(location.search);
  const lon = parseFloat(q.get('lon')), lat = parseFloat(q.get('lat'));
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  let km = parseFloat(q.get('size'));
  if (!Number.isFinite(km)) km = 2.4;
  if (km >= 100) km /= 1000;   // 也接受公尺（size=1800 → 1.8 km）；分享連結本身寫公里
  const max = nearGuishan(lon, lat) ? guishan.size : airportLimit(lon,lat);
  const clamped = Math.min(max, Math.max(SIZE_MIN, Math.round(km * 10) / 10));
  if (clamped !== km) setTimeout(() => hint(`邊長只能 ${SIZE_MIN}–${max} km，已改成 ${clamped.toFixed(1)} km。`, 4200), 300);
  const title = (q.get('title') || '').trim().slice(0, 80);
  Object.assign(state, { lon, lat, size: clamped, title: title || null });
  state.style = q.get('style') || null;
  const hash = new URLSearchParams(location.hash.slice(1));
  const kind = hash.get('shape');
  let shape = kind === 'circle' ? { kind } : null;
  if (['polygon','freehand'].includes(kind)) {
    try {
      const ring = JSON.parse(hash.get('ring'));
      if (!Array.isArray(ring) || ring.length < 3 || ring.length > 1024 ||
          !ring.every(pt => Array.isArray(pt) && pt.length === 2 && pt.every(Number.isFinite) &&
            Math.abs(pt[0]-lon)<0.05 && Math.abs(pt[1]-lat)<0.05)) throw Error();
      shape = { kind, ring_ll:ring, optimized:true };
    } catch { hint('分享的裁切範圍無效，改用方形選區。', 5000); }
  }
  hash.delete('shape'); hash.delete('ring');
  const shot = hash.get('v') === '1' && hash.toString().length < 2048 ? hash.toString() : '';
  const landmark = q.getAll('landmark').length === 1 ? q.get('landmark') : null;
  const place = { shape, shot, title, center:{lon,lat}, size_m:Math.round(clamped*1000), local:true };
  const edition = editionArgs({...place,landmark}) ? {landmark,original:q.get('original')==='1'} : {};
  const gallery = edition.landmark || galleryAt(place) || undefined;
  const hit = !gallery && !shape && packFor(state);
  if (hit) openPack({ ...hit, shot });
  else {
    // The normal key rounds to four decimals. Even a floating-point
    // equality check on hits cannot prevent overwriting a nearby entry.
    const name = placeKey(lon, lat, clamped, shape?.kind, shape?.ring_ll) + (gallery ? '_gallery_'+gallery : '');
    generate({ ...place, ...edition, name, gallery });
  }
  return true;
}

// ---------- 看模型 ----------
let themeObs = null;
function openPack(p) {
  if (!p) return;
  if (p.local) return generate(p);
  showPack(p);
}
function showPack(p, release, started) {
  state.current = p;
  $('landmarkCompare').hidden = true;
  if (STATIC) {
    const url=new URL(shareURL(p,state.style));
    if (study || toolLayout==='classic') {
      const params=new URLSearchParams(location.search);
      url.searchParams.set('ui',params.get('ui') || toolLayout);
      if(params.has('compare')) url.searchParams.set('compare','1');
      if(params.has('cars')) url.searchParams.set('cars',params.get('cars'));
    }
    history.replaceState(null,'',url);
  }
  Object.assign(state, { lon: p.center.lon, lat: p.center.lat, size: p.size_m / 1000, title: p.title });
  $('switcher').classList.remove('on');
  $('cTitle').textContent = p.title || p.name;
  if (!p.local) $('progress').classList.remove('on');
  document.body.classList.add('viewing');
  document.body.classList.remove('loaded');
  // 地圖整個拿掉之後才載入模型：兩個 WebGL 同時建立，軟體繪圖環境下模型那個會建不起來
  const f = $('viewer');
  const edition = editionArgs(p);
  if (!release) f.src = 'about:blank';
  clearTimeout(openPack.start);
  openPack.start = setTimeout(() => {
    if (map) { map.remove(); map = null; }
    if (release) {
      delete window.__viewerPending;
      release();
    } else if (edition) f.contentWindow.location.replace(viewerURL(p));
    else f.src = viewerURL(p);
    state.style = null;
  }, map ? 120 : release ? 32 : 0);
  clearInterval(openPack.wait);
  let readyAt = 0;
  const wait = (openPack.wait = setInterval(() => {
    const w = f.contentWindow;
    // Both gallery editions reuse the same gen key. A busy renderer may
    // still expose the previous frame's ready flag while navigation starts.
    if (edition && !w?.location.search.endsWith(edition)) return;
    if (w?.__diorama?.failed) { if (release) measure('generate_error'); clearInterval(openPack.wait); backToMap(); hint(w.__diorama.failed, 6000); return; }
    // 確認已經是新的模型頁（換地點時舊頁的 ready 還在）
    if (!w?.__diorama?.ready || !w.location.search.includes(`${p.local ? 'gen' : 'pack'}=${encodeURIComponent(p.name)}`)) return;
    if (!readyAt) {
      readyAt = performance.now();
      if (release) { measure('generate_success'); measure('generation_time', readyAt - started); }
      $('bar').firstElementChild.style.width = '95%';
    }
    // 路燈、車站、斑馬線要一口氣放上去，會卡住畫面半秒多，所以留在載入畫面裡做完。網路慢時不無限等。
    if (!w.__diorama.settled && performance.now() - readyAt < 6000) return;
    clearInterval(wait);
    $('bar').firstElementChild.style.width = '100%';
    // 預覽往檢視器留給作品的位置移動，側欄在同一段淡出中浮現。
    const dock = w.document.getElementById('dock');
    const offset = innerWidth > 700 && dock?.dataset.stage !== '1' ? (dock?.offsetWidth || 0)/2 : 0;
    $('progress').style.setProperty('--pan',offset+'px');
    compareLandmark(p,w.__diorama,(next,style)=>{
      state.style = style;
      generate(next);
    });
    document.body.classList.add('loaded');
    $('progress').classList.remove('on');
    syncTheme(w.document.body);
    themeObs?.disconnect();
    themeObs = new MutationObserver(() => syncTheme(w.document.body));
    themeObs.observe(w.document.body, { attributes: true, attributeFilter: ['class'] });
    if (!p.thumb && (!STATIC || p.local)) setTimeout(() => saveThumb(p, w), 900);
    const miss = window.__dioramaPacks[p.name]?.meta.missing;
    if (p.local && miss?.length) hint(`未涵蓋：${miss.join('；')}。`, 7000);
  }, 80));
}
function syncTheme(b) { document.body.classList.toggle('light', b.classList.contains('light')); }
// 縮圖幾乎是單一顏色＝模型還沒畫出來（canvas 尺寸 0、第一格還沒算好）：等一下再拍，最多 6 次
function isBlank(canvas) {
  const g = canvas.getContext('2d'), d = g.getImageData(0, 0, canvas.width, canvas.height).data;
  let mn = 255, mx = 0;
  for (let i = 0; i < d.length; i += 16) { const v = d[i] + d[i + 1] + d[i + 2]; if (v < mn) mn = v; if (v > mx) mx = v; }
  return mx - mn < 24;
}
async function saveThumb(p, w, tries = 0) {
  try {
    const src = w.document.getElementById('c');
    if (!src?.width || !src?.height) throw new Error('canvas 還沒有尺寸');
    w.__diorama?.renderSync?.();   // preserveDrawingBuffer=false：擷取縮圖當下同步繪製一格
    const c = document.createElement('canvas');
    c.width = 312; c.height = 224;
    const s = Math.min(src.width / 1.6, src.height / 1.15);   // 取中間偏上一塊（模型通常在畫面中央）
    c.getContext('2d').drawImage(src, (src.width - s * 1.393) / 2, (src.height - s) / 2, s * 1.393, s, 0, 0, 312, 224);
    if (isBlank(c)) throw new Error('畫面還是空的');
    if (p.local) {   // 瀏覽器收藏：縮小的 JPEG 存進 localStorage
      const d = document.createElement('canvas'); d.width = 156; d.height = 112;
      const g = d.getContext('2d'); g.fillStyle = '#f4f3f0'; g.fillRect(0, 0, 156, 112); g.drawImage(c, 0, 0, 156, 112);
      const list = localPlaces(), q = list.find((x) => x.name === p.name);
      if (q) { q.thumb = d.toDataURL('image/jpeg', 0.8); savePlaces(list); renderShelves(); console.debug(`縮圖存好（第 ${tries + 1} 次）`); }
      return;
    }
    await fetch(API + 'thumb/' + p.name, { method: 'POST', body: c.toDataURL('image/png') });
    loadPacks();
  } catch (e) {
    // 使用者已經離開這個模型就不再拍
    if (tries < 5 && state.current?.name === p.name && document.body.classList.contains('viewing')) setTimeout(() => saveThumb(p, w, tries + 1), 1000);
    else console.warn('縮圖沒存成', e);
  }
}
function backToMap() {
  $('progress').classList.remove('on');
  clearTimeout(openPack.start);
  delete window.__viewerPending;
  themeObs?.disconnect();
  clearInterval(openPack.wait);
  document.body.classList.remove('viewing', 'loaded');
  document.body.classList.add('light');
  $('switcher').classList.remove('on');
  $('viewer').src = 'about:blank';
  if (STATIC) history.replaceState(null, '', location.pathname);
  if (!map) makeMap();
  refresh();
}
$('toMap').onclick = backToMap;
// 選地點頁側欄：收成標題條（1）、一般（2）、加上完整度與最近生成（3），記在 localStorage。
function setPanelStage(st, remember = true) {
  const s = st === 1 || st === 3 ? st : 2;
  $('panel').dataset.stage = String(s);
  $('panel').classList.toggle('mini', s === 1);
  $('panelFold').textContent = s === 1 ? '展開' : '收合';
  $('panelFold').setAttribute('aria-expanded', String(s !== 1));
  $('panelMoreBtn').setAttribute('aria-expanded', String(s === 3));
  if (remember) localStorage.setItem('diorama.panelStage', String(s));
}
$('panelFold').onclick = () => setPanelStage($('panel').dataset.stage === '1' ? 2 : 1);
$('panelMoreBtn').onclick = () => setPanelStage($('panel').dataset.stage === '3' ? 2 : 3);
{
  const saved = +localStorage.getItem('diorama.panelStage');
  const legacyFold = localStorage.getItem('diorama.panelFolded') === '1';
  setPanelStage(saved === 1 || saved === 2 || saved === 3 ? saved : (legacyFold ? 1 : 2), false);
}
// 城市時刻的返回連結帶 #moments，直接打開那個分頁。
if (location.hash === '#moments') {
  if ($('panel').dataset.stage === '1') setPanelStage(2);
  setPresetKind(MOMENTS);
}
$('toSwitch').onclick = () => {
  // 側邊版面時模型頁右側有控制面板：收藏面板改開在它左邊，不疊在一起
  $('switcher').classList.toggle('side', viewerUI()?.layout() === 'b');
  $('switcher').classList.toggle('on');
};
const viewerUI = () => { try { return $('viewer').contentWindow.__ui; } catch { return null; } };
// 右上角收合：只留一顆方形小鈕（記在 localStorage）
function setNavFolded(f) {
  for (const id of ['toSwitch', 'saveView', 'openGallery', 'share', 'switcher']) $(id).classList.toggle('folded', f);
  $('navFold').textContent = f ? '＋' : '－';
  $('navFold').title = f ? '展開：換地點、收藏、分享' : '收合右上角';
  localStorage.setItem('diorama.navFolded', f ? '1' : '');
  const ui = viewerUI();
  if (ui?.layout() === 'b') ui.fold(f);   // 側邊版面：模型頁的控制面板跟著收
}
$('navFold').onclick = () => {
  if (study && matchMedia('(max-width:700px)').matches) {
    const open=$('nav').classList.toggle('open');
    $('navFold').setAttribute('aria-expanded',String(open));
  } else setNavFolded(!$('toSwitch').classList.contains('folded'));
};
if (study) $('navFold').setAttribute('aria-label','地點與分享選單');
setNavFolded(!!localStorage.getItem('diorama.navFolded'));

// 給截圖腳本用
window.__app = {
  state, openPack: (name) => openPack(allPacks().find((p) => p.name === name)), backToMap, showProgress, loadPacks, generate,
  setBasemap, parseCoordInput, setShapeKind, finalizeCustomShape, startCircleBezier, closeBezierCurve, setQualityOverlay,
  searchGaz: async (q) => searchGaz(await loadGaz(), q),
};

// 直達模型時避免先建立一張隨即銷毀的 WebGL 地圖。失敗或返回選點時才建立。
const query = new URLSearchParams(location.search);
const direct = ['lon', 'lat'].every(k => Number.isFinite(parseFloat(query.get(k))));
if (!direct) makeMap();
loadPacks().then(() => {
  if (direct && !(STATIC && fromShareLink())) makeMap();
});
