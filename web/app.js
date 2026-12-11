// 微縮地景・外層頁面：選地點（MapLibre 淡色地圖＋可拖曳方框）→ 生成（進度）→ iframe 載入 viewer.html 看模型。
// 沒有後端時（GitHub Pages，backend.json 是 {api:false}）＝「靜態模式」：在瀏覽器的 Web Worker 裡生成（web/gen/，
// 只讀 R2 上的預烤圖磚），生成過的地點（參數＋縮圖）存在這台瀏覽器的 localStorage，模型每次重算。
// 本機開發時 scripts/serve.py 提供 /api，生成改走後端（Python 建包）。
// 分享連結：index.html?lon=&lat=&size=(km)&style= → 打開就直接生成。
// 所有網址都是相對路徑，網站放在子路徑（/taiwan-diorama/web/）底下也能用。
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

const $ = (id) => document.getElementById(id);
const API = '../api/';
let STATIC = false;
const asset = (u) => (!u || /^(\/|https?:|data:)/.test(u) ? u : '../' + u);   // 資料包裡的路徑以 repo 根目錄為基準
const PRESETS = [
  { name: 'xiangshan-xinyi', title: '象山・信義', lon: 121.5704, lat: 25.0306, size: 2.4 },
  { name: 'tamsui-estuary', title: '淡水河口', lon: 121.428, lat: 25.166, size: 3.0 },
  { name: 'jiufen', title: '九份', lon: 121.844, lat: 25.109, size: 2.4 },
  { name: 'sun-moon-lake', title: '日月潭', lon: 120.91, lat: 23.865, size: 2.4 },
];
const STAGES = ['高程', '水體', '道路與分區（OSM）', '建物', '樹', '寫出'];
const STAGE_LABEL = { '高程': '高程與海底', '水體': '海、河、湖', '道路與分區（OSM）': '道路與綠地', '建物': '建物', '樹': '樹', '寫出': '整理資料包' };
// 瀏覽器生成的階段（worker 回報的名稱 → 畫面文字）
const GEN_STAGES = ['下載圖磚', '高程', '水體', '道路與分區', '建物', '樹'];
const GEN_LABEL = { '下載圖磚': '下載資料', '高程': '高程與海底', '水體': '海、河、湖', '道路與分區': '道路與綠地', '建物': '建物', '樹': '樹' };
const SIZE_MIN = 0.8, SIZE_MAX = 3;
const PLACES_KEY = 'diorama.places';

const state = { lon: PRESETS[0].lon, lat: PRESETS[0].lat, size: 2.4, title: PRESETS[0].title, packs: [], current: null };
let map = null;

// ---------- 方框 ----------
function boxCoords(lon, lat, km) {
  const h = (km * 1000) / 2, dlat = h / 110574, dlon = h / (111320 * Math.cos((lat * Math.PI) / 180));
  return [[lon - dlon, lat - dlat], [lon + dlon, lat - dlat], [lon + dlon, lat + dlat], [lon - dlon, lat + dlat], [lon - dlon, lat - dlat]];
}
function boxGeo() {
  const c = boxCoords(state.lon, state.lat, state.size);
  return { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [c] } },
    { type: 'Feature', properties: { kind: 'c' }, geometry: { type: 'Point', coordinates: [state.lon, state.lat] } },
  ] };
}
function refresh() {
  map?.getSource('box')?.setData(boxGeo());
  $('sizeOut').textContent = `${state.size.toFixed(1)} km`;
  $('size').value = state.size;
  $('coords').textContent = `${state.lat.toFixed(4)}°N　${state.lon.toFixed(4)}°E${state.title ? '　' + state.title : ''}`;
  const hit = packFor(state);
  $('go').textContent = hit && !hit.local ? '開啟模型' : '生成模型';
  document.querySelectorAll('.card').forEach((c) => c.classList.toggle('on', c.dataset.name === hit?.name));
}
function packFor(s) {
  return allPacks().find((p) => p.center && Math.abs(p.center.lon - s.lon) < 1e-4 && Math.abs(p.center.lat - s.lat) < 1e-4 && Math.abs(p.size_m - s.size * 1000) < 1);
}
function fitBox(animate = true) {
  const c = boxCoords(state.lon, state.lat, state.size);
  const narrow = innerWidth < 700;
  map.fitBounds([c[0], c[2]], { padding: narrow ? { top: 40, bottom: innerHeight * 0.58, left: 30, right: 30 } : { top: 80, bottom: 80, left: 420, right: 80 }, duration: animate ? 900 : 0, maxZoom: 15 });
}

// ---------- 地圖 ----------
function makeMap() {
  try { buildMap(); } catch (e) {
    // 地圖建不起來（WebGL 不可用）時，面板仍可用：預設地點與收藏照樣能開模型
    console.warn('地圖沒建成', e); map = null;
    $('map').innerHTML = '<div style="position:absolute;right:30px;bottom:30px;font-size:11px;color:#8a877f">地圖無法顯示（這台瀏覽器的 WebGL 不可用）</div>';
  }
}
function buildMap() {
  map = new maplibregl.Map({
    container: 'map', style: 'https://tiles.openfreemap.org/styles/positron',
    center: [state.lon, state.lat], zoom: 12.5, attributionControl: { compact: true },
  });
  map.on('load', () => {
    map.addSource('box', { type: 'geojson', data: boxGeo() });
    map.addLayer({ id: 'box-fill', type: 'fill', source: 'box', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#2a2a28', 'fill-opacity': 0.06 } });
    map.addLayer({ id: 'box-line', type: 'line', source: 'box', filter: ['==', '$type', 'Polygon'], paint: { 'line-color': '#2a2a28', 'line-width': 1.2 } });
    map.addLayer({ id: 'box-c', type: 'circle', source: 'box', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 2.5, 'circle-color': '#2a2a28' } });
    fitBox(false);
  });
  // 拖曳方框：按在框內才拖框，否則照常拖地圖；點地圖其他地方＝把框移過去
  let drag = null, moved = false;
  const start = (e) => {
    e.preventDefault();
    drag = { lon: e.lngLat.lng - state.lon, lat: e.lngLat.lat - state.lat };
    moved = false;
    map.getCanvas().style.cursor = 'grabbing';
    map.dragPan.disable();
  };
  map.on('mousedown', 'box-fill', start);
  map.on('touchstart', 'box-fill', (e) => { if (e.points?.length === 1) start(e); });
  const move = (e) => {
    if (!drag) return;
    moved = true;
    state.lon = e.lngLat.lng - drag.lon; state.lat = e.lngLat.lat - drag.lat; state.title = null;
    refresh();
  };
  map.on('mousemove', move); map.on('touchmove', move);
  const end = () => { if (!drag) return; drag = null; map.dragPan.enable(); map.getCanvas().style.cursor = ''; };
  map.on('mouseup', end); map.on('touchend', end);
  map.on('mouseenter', 'box-fill', () => (map.getCanvas().style.cursor = 'grab'));
  map.on('mouseleave', 'box-fill', () => (map.getCanvas().style.cursor = ''));
  map.on('click', (e) => {
    if (moved) { moved = false; return; }
    if (map.queryRenderedFeatures(e.point, { layers: ['box-fill'] }).length) return;
    state.lon = e.lngLat.lng; state.lat = e.lngLat.lat; state.title = null;
    refresh();
  });
}

// ---------- 預設、搜尋、收藏 ----------
function renderPresets() {
  $('presets').innerHTML = '';
  for (const p of PRESETS) {
    const b = document.createElement('button');
    b.className = 'card'; b.dataset.name = p.name;
    const built = state.packs.some((q) => q.name === p.name);
    b.innerHTML = `<b>${p.title}</b><small>${p.lat.toFixed(3)}°N ${p.lon.toFixed(3)}°E${built ? '<i>●</i>' : ''}</small>`;
    b.onclick = () => { Object.assign(state, { lon: p.lon, lat: p.lat, size: p.size, title: p.title }); refresh(); fitBox(); };
    $('presets').appendChild(b);
  }
}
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
const placeKey = (lon, lat, km) => `g${lat.toFixed(4)}_${lon.toFixed(4)}_${Math.round(km * 1000)}`;
function rememberPlace(p) {
  const list = localPlaces().filter((q) => q.name !== p.name);
  list.unshift({ name: p.name, title: p.title, center: p.center, size_m: p.size_m, thumb: p.thumb, t: Date.now() });
  savePlaces(list.slice(0, 40));
}
const allPacks = () => (STATIC ? [...localPlaces(), ...state.packs] : state.packs);
function renderShelves() {
  const list = allPacks();
  for (const el of [$('shelf'), $('shelf2')]) {
    el.innerHTML = '';
    if (!list.length) el.innerHTML = '<span style="font-size:11px;color:var(--ink-soft)">還沒有生成過的地點</span>';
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
    fetch('./landmarks.json').then((r) => r.json()).catch(() => ({ landmarks: [] })),
    fetch('./placename-fame.json').then((r) => r.json()).catch(() => ({ rows: [] })),
  ]).then(([d, lm, fame]) => {
    // 地標表的地點（例如台北101；內政部地名沒有）也能搜到
    for (const l of lm.landmarks) d.rows.push([l.name, '', l.at[0], l.at[1], 'L', l.where || '', 'landmark', '']);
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
// 沒有名稱的方框：用最近的地名當標題（1.5 km 內；找不到就留空，顯示經緯度）
async function nearestName(lon, lat) {
  let d;
  try { d = await loadGaz(); } catch { return ''; }
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110574;
  let best = null, bd = 1500 ** 2;
  for (const r of d.rows) {
    const dd = ((r[2] - lon) * kx) ** 2 + ((r[3] - lat) * ky) ** 2;
    if (dd < bd) { bd = dd; best = r; }
  }
  return best ? `${best[0]}附近` : '';
}
let qTimer = null;
$('q').oninput = () => {
  clearTimeout(qTimer);
  qTimer = setTimeout(async () => {
    const q = $('q').value.trim();
    const box = $('results');
    if (!q) { box.classList.remove('on'); return; }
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
      d.innerHTML = '<span></span><small></small>';
      d.firstChild.textContent = r.name;
      d.lastChild.textContent = `${r.where ? r.where + '・' : ''}${TYPE_LABEL[r.type] || ''}`;
      d.onclick = () => { Object.assign(state, { lon: r.lon, lat: r.lat, title: r.name }); box.classList.remove('on'); $('q').value = r.name; refresh(); fitBox(); };
      box.appendChild(d);
    }
    if (!box.children.length) box.innerHTML = '<div><small>找不到這個地名（內政部地名資料＋OSM 行政區）</small></div>';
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
  const hit = packFor(state);
  if (hit) return openPack(hit);
  if (STATIC) return generate({ name: placeKey(state.lon, state.lat, state.size), title: state.title || '', center: { lon: state.lon, lat: state.lat }, size_m: Math.round(state.size * 1000), local: true });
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
async function generate(p) {
  if (window.__dioramaPacks[p.name]) return showPack(p);
  $('go').disabled = true;
  Object.assign(state, { lon: p.center.lon, lat: p.center.lat, size: p.size_m / 1000 });
  if (!p.title) p.title = await nearestName(p.center.lon, p.center.lat);
  const label = p.title || `${p.center.lat.toFixed(4)}°N ${p.center.lon.toFixed(4)}°E`;
  showProgress(label, GEN_STAGES, GEN_LABEL);
  const t0 = performance.now();
  const id = ++genSeq;
  const tick = setInterval(() => ($('elapsed').textContent = `已經 ${((performance.now() - t0) / 1000).toFixed(0)} 秒・通常 2–15 秒`), 500);
  try {
    const m = await new Promise((resolve) => {
      genWait.set(id, (m) => {
        if (m.type !== 'progress') { genWait.delete(id); resolve(m); return; }
        const idx = GEN_STAGES.indexOf(m.stage);
        document.querySelectorAll('#steps li').forEach((li, i) => (li.className = i < idx || m.stage === '完成' ? 'done' : i === idx ? 'cur' : ''));
        $('bar').firstElementChild.style.width = `${Math.max(4, m.frac * 100)}%`;
      });
      getWorker().postMessage({ id, params: { lon: p.center.lon, lat: p.center.lat, size_m: p.size_m, name: p.name, title: label } });
    });
    if (m.type === 'error') throw m;
    const keep = Object.keys(window.__dioramaPacks).slice(-1);
    window.__dioramaPacks = Object.fromEntries(keep.map((k) => [k, window.__dioramaPacks[k]]));
    window.__dioramaPacks[p.name] = m.pack;
    $('elapsed').textContent = `完成，用了 ${(m.pack.meta.timing_ms.total / 1000).toFixed(1)} 秒`;
    rememberPlace({ ...p, thumb: localPlaces().find((q) => q.name === p.name)?.thumb });
    renderShelves();
    setTimeout(() => { $('progress').classList.remove('on'); showPack(p); }, 400);
  } catch (e) {
    $('progress').classList.remove('on');
    refresh(); if (map) fitBox();
    // 安靜的提示：沒有陸地、網路失敗；其他錯誤才在進度框顯示細節
    if (e.code === 'sea' || e.code === 'size') hint(e.message, 4200);
    else if (e.code === 'network') hint('連不上資料來源（網路或資料伺服器問題），稍後再試一次。', 4200);
    else if (e.code === 'worker') hint('生成程式沒有載入成功，請重新整理頁面再試一次。', 5200);
    else { showProgress(label, GEN_STAGES, GEN_LABEL); $('err').style.display = 'block'; $('err').textContent = `生成失敗：${e.message || e}`; console.warn(e.stack || e); setTimeout(() => $('progress').classList.remove('on'), 6000); }
  } finally { clearInterval(tick); $('go').disabled = false; }
}
function shareURL(p, style) {
  const u = new URL(location.href.split('?')[0].split('#')[0]);
  u.search = new URLSearchParams({ lon: p.center.lon.toFixed(5), lat: p.center.lat.toFixed(5), size: (p.size_m / 1000).toFixed(1), ...(style ? { style } : {}) });
  return u.toString();
}
$('share').onclick = async () => {
  const p = state.current;
  if (!p) return;
  let style = null; try { style = $('viewer').contentWindow.__diorama?.style?.(); } catch { /* 跨來源讀不到就不帶 */ }
  const url = shareURL(p, style && style !== 'white' ? style : null);
  try { await navigator.clipboard.writeText(url); hint('已複製分享連結：打開就會在對方的瀏覽器生成同一塊模型。'); }
  catch { prompt('複製這個連結：', url); }
};
// 分享連結進站：?lon=&lat=&size=(km)&style=
function fromShareLink() {
  const q = new URLSearchParams(location.search);
  const lon = parseFloat(q.get('lon')), lat = parseFloat(q.get('lat'));
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  let km = parseFloat(q.get('size'));
  if (!Number.isFinite(km)) km = 2.4;
  if (km >= 100) km /= 1000;   // 也接受公尺（size=1800 → 1.8 km）；分享連結本身寫公里
  const clamped = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(km * 10) / 10));
  if (clamped !== km) setTimeout(() => hint(`邊長只能 ${SIZE_MIN}–${SIZE_MAX} km，已改成 ${clamped.toFixed(1)} km。`, 4200), 300);
  Object.assign(state, { lon, lat, size: clamped, title: null });
  state.style = q.get('style') || null;
  const hit = packFor(state);
  if (hit) openPack(hit);
  else generate({ name: placeKey(lon, lat, clamped), title: '', center: { lon, lat }, size_m: Math.round(clamped * 1000), local: true });
  return true;
}

// ---------- 看模型 ----------
let themeObs = null;
function openPack(p) {
  if (!p) return;
  if (p.local) return generate(p);
  showPack(p);
}
function showPack(p) {
  state.current = p;
  if (STATIC) history.replaceState(null, '', shareURL(p, state.style));   // 網址列就是分享連結
  Object.assign(state, { lon: p.center.lon, lat: p.center.lat, size: p.size_m / 1000, title: p.title });
  $('switcher').classList.remove('on');
  $('cTitle').textContent = p.title || p.name;
  document.body.classList.add('viewing');
  document.body.classList.remove('loaded');
  // 地圖整個拿掉之後才載入模型：兩個 WebGL 同時建立，軟體繪圖環境下模型那個會建不起來
  const f = $('viewer');
  f.src = 'about:blank';
  setTimeout(() => {
    if (map) { map.remove(); map = null; }
    f.src = `viewer.html?${p.local ? 'gen' : 'pack'}=${encodeURIComponent(p.name)}${state.style ? '&style=' + encodeURIComponent(state.style) : ''}`;
    state.style = null;
  }, map ? 650 : 0);
  clearInterval(openPack.wait);
  const wait = (openPack.wait = setInterval(() => {
    const w = f.contentWindow;
    if (w?.__diorama?.failed) { clearInterval(openPack.wait); backToMap(); hint(w.__diorama.failed, 6000); return; }
    // 確認已經是新的模型頁（換地點時舊頁的 ready 還在）
    if (!w?.__diorama?.ready || !w.location.search.includes(`${p.local ? 'gen' : 'pack'}=${encodeURIComponent(p.name)}`)) return;
    clearInterval(wait);
    document.body.classList.add('loaded');
    syncTheme(w.document.body);
    themeObs?.disconnect();
    themeObs = new MutationObserver(() => syncTheme(w.document.body));
    themeObs.observe(w.document.body, { attributes: true, attributeFilter: ['class'] });
    if (!p.thumb && (!STATIC || p.local)) setTimeout(() => saveThumb(p, w), 900);
    const miss = window.__dioramaPacks[p.name]?.meta.missing;
    if (p.local && miss?.length) hint(`未涵蓋：${miss.join('；')}。`, 7000);
  }, 250));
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
$('toMap2').onclick = backToMap;
// 選地點頁的大面板：可收成標題條＋方鈕（記在 localStorage）
function setPanelFolded(f) {
  $('panel').classList.toggle('mini', f);   // 不用 .folded（ui.css 的 .folded 是整個淡出）
  $('panelFold').textContent = f ? '＋' : '－';
  $('panelFold').title = f ? '展開面板' : '收合面板';
  localStorage.setItem('diorama.panelFolded', f ? '1' : '');
}
$('panelFold').onclick = () => setPanelFolded(!$('panel').classList.contains('mini'));
setPanelFolded(!!localStorage.getItem('diorama.panelFolded'));
$('toSwitch').onclick = () => {
  // 側邊版面時模型頁右側有控制面板：收藏面板改開在它左邊，不疊在一起
  $('switcher').classList.toggle('side', viewerUI()?.layout() === 'b');
  $('switcher').classList.toggle('on');
};
const viewerUI = () => { try { return $('viewer').contentWindow.__ui; } catch { return null; } };
// 右上角收合：只留一顆方形小鈕（記在 localStorage）
function setNavFolded(f) {
  for (const id of ['toSwitch', 'toMap', 'share', 'switcher']) $(id).classList.toggle('folded', f);
  $('navFold').textContent = f ? '＋' : '－';
  $('navFold').title = f ? '展開：換地點、回到地圖' : '收合右上角';
  localStorage.setItem('diorama.navFolded', f ? '1' : '');
  const ui = viewerUI();
  if (ui?.layout() === 'b') ui.fold(f);   // 側邊版面：模型頁的控制面板跟著收
}
$('navFold').onclick = () => setNavFolded(!$('toMap').classList.contains('folded'));
setNavFolded(!!localStorage.getItem('diorama.navFolded'));

// 給截圖腳本用
window.__app = { state, openPack: (name) => openPack(allPacks().find((p) => p.name === name)), backToMap, showProgress, loadPacks, generate, searchGaz: async (q) => searchGaz(await loadGaz(), q) };

loadPacks().then(() => { if (STATIC) fromShareLink(); });
makeMap();
