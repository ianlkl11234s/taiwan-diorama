// 微縮地景・外層頁面：選地點（MapLibre 淡色地圖＋可拖曳方框）→ 後端建包（進度）→ iframe 載入 viewer.html 看模型。
// 後端是 scripts/serve.py（同一個 port 提供靜態檔與 /api）。
// 沒有後端時（例如 GitHub Pages）進「靜態模式」：只列 data/packs/index.json 裡內附的地點，不能自由選點生成。
// 所有網址都是相對路徑，網站放在子路徑（/taiwan-diorama/web/）底下也能用。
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
  $('go').textContent = hit ? '開啟模型' : STATIC ? '自由選地點即將推出' : '生成模型';
  $('go').disabled = !hit && STATIC;
  document.querySelectorAll('.card').forEach((c) => c.classList.toggle('on', c.dataset.name === hit?.name));
}
function packFor(s) {
  return state.packs.find((p) => p.center && Math.abs(p.center.lon - s.lon) < 1e-4 && Math.abs(p.center.lat - s.lat) < 1e-4 && Math.abs(p.size_m - s.size * 1000) < 1);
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
  map.on('mousedown', 'box-fill', (e) => { if (!STATIC) start(e); });
  map.on('touchstart', 'box-fill', (e) => { if (!STATIC && e.points?.length === 1) start(e); });
  const move = (e) => {
    if (!drag) return;
    moved = true;
    state.lon = e.lngLat.lng - drag.lon; state.lat = e.lngLat.lat - drag.lat; state.title = null;
    refresh();
  };
  map.on('mousemove', move); map.on('touchmove', move);
  const end = () => { if (!drag) return; drag = null; map.dragPan.enable(); map.getCanvas().style.cursor = ''; };
  map.on('mouseup', end); map.on('touchend', end);
  map.on('mouseenter', 'box-fill', () => (map.getCanvas().style.cursor = STATIC ? '' : 'grab'));
  map.on('mouseleave', 'box-fill', () => (map.getCanvas().style.cursor = ''));
  map.on('click', (e) => {
    if (moved) { moved = false; return; }
    if (map.queryRenderedFeatures(e.point, { layers: ['box-fill'] }).length) return;
    if (STATIC) { hint(); return; }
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
  const b = document.createElement('button');
  b.className = 'shelf-item';
  b.innerHTML = `<div class="th" style="${p.thumb ? `background-image:url('${asset(p.thumb)}')` : ''}"></div><span>${p.title || p.name}</span>`;
  b.title = `${p.title}　${p.center.lat.toFixed(4)}°N ${p.center.lon.toFixed(4)}°E　${(p.size_m / 1000).toFixed(1)} km`;
  b.onclick = () => openPack(p);
  return b;
}
async function loadPacks() {
  state.packs = [];
  try {
    // backend.json：靜態網站上是 {api:false}；本機後端會改回 {api:true}
    const be = await (await fetch('./backend.json', { cache: 'no-store' })).json();
    if (!be.api) throw new Error('static');
    state.packs = await (await fetch(API + 'packs')).json();
  } catch {
    // 沒有後端：讀內附地點的靜態清單
    STATIC = true;
    document.body.classList.add('static');
    try { state.packs = (await (await fetch('../data/packs/index.json')).json()).packs; } catch { state.packs = []; }
  }
  for (const el of [$('shelf'), $('shelf2')]) {
    el.innerHTML = '';
    if (!state.packs.length) el.innerHTML = '<span style="font-size:11px;color:var(--ink-soft)">還沒有生成過的地點</span>';
    state.packs.forEach((p) => el.appendChild(shelfItem(p)));
  }
  renderPresets();
  refresh();
}
let qTimer = null;
$('q').oninput = () => {
  clearTimeout(qTimer);
  qTimer = setTimeout(async () => {
    const q = $('q').value.trim();
    const box = $('results');
    if (!q) { box.classList.remove('on'); return; }
    const rows = await (await fetch(API + 'search?q=' + encodeURIComponent(q))).json();
    const seen = new Set();
    box.innerHTML = '';
    for (const r of rows) {
      const k = `${r.name}${r.lon.toFixed(3)}${r.lat.toFixed(3)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const d = document.createElement('div');
      d.innerHTML = `<span>${r.name}</span><small>${r.county}${r.town}・${r.type}</small>`;
      d.onclick = () => { Object.assign(state, { lon: r.lon, lat: r.lat, title: r.name }); box.classList.remove('on'); $('q').value = r.name; refresh(); fitBox(); };
      box.appendChild(d);
    }
    if (!box.children.length) box.innerHTML = '<div><small>找不到（只查本機的內政部地名資料）</small></div>';
    box.classList.add('on');
  }, 220);
};
$('size').oninput = (e) => { state.size = +e.target.value; refresh(); };
// 靜態模式：點地圖或按鈕時的提示（幾秒後自己消失）
let hintTimer = null;
function hint() {
  $('hint').classList.add('on');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => $('hint').classList.remove('on'), 2600);
}

// ---------- 生成 ----------
$('go').onclick = async () => {
  const hit = packFor(state);
  if (hit) return openPack(hit);
  if (STATIC) return hint();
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
function showProgress(title) {
  $('pTitle').textContent = title;
  $('pMeta').textContent = `${state.lat.toFixed(4)}°N ${state.lon.toFixed(4)}°E・${state.size.toFixed(1)} km 見方`;
  $('steps').innerHTML = STAGES.map((s) => `<li data-s="${s}">${STAGE_LABEL[s]}</li>`).join('');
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

// ---------- 看模型 ----------
let themeObs = null;
function openPack(p) {
  if (!p) return;
  state.current = p;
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
    f.src = `viewer.html?pack=${encodeURIComponent(p.name)}`;
  }, map ? 650 : 0);
  clearInterval(openPack.wait);
  const wait = (openPack.wait = setInterval(() => {
    const w = f.contentWindow;
    // 確認已經是新的模型頁（換地點時舊頁的 ready 還在）
    if (!w?.__diorama?.ready || !w.location.search.includes(`pack=${encodeURIComponent(p.name)}`)) return;
    clearInterval(wait);
    document.body.classList.add('loaded');
    syncTheme(w.document.body);
    themeObs?.disconnect();
    themeObs = new MutationObserver(() => syncTheme(w.document.body));
    themeObs.observe(w.document.body, { attributes: true, attributeFilter: ['class'] });
    if (!p.thumb && !STATIC) setTimeout(() => saveThumb(p, w), 900);
  }, 250));
}
function syncTheme(b) { document.body.classList.toggle('light', b.classList.contains('light')); }
async function saveThumb(p, w) {
  try {
    const src = w.document.getElementById('c');
    const c = document.createElement('canvas');
    c.width = 312; c.height = 224;
    const s = Math.min(src.width / 1.6, src.height / 1.15);   // 取中間偏上一塊（模型通常在畫面中央）
    c.getContext('2d').drawImage(src, (src.width - s * 1.393) / 2, (src.height - s) / 2, s * 1.393, s, 0, 0, 312, 224);
    await fetch(API + 'thumb/' + p.name, { method: 'POST', body: c.toDataURL('image/png') });
    loadPacks();
  } catch (e) { console.warn('縮圖沒存成', e); }
}
function backToMap() {
  themeObs?.disconnect();
  clearInterval(openPack.wait);
  document.body.classList.remove('viewing', 'loaded');
  document.body.classList.add('light');
  $('switcher').classList.remove('on');
  $('viewer').src = 'about:blank';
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
  for (const id of ['toSwitch', 'toMap', 'switcher']) $(id).classList.toggle('folded', f);
  $('navFold').textContent = f ? '＋' : '－';
  $('navFold').title = f ? '展開：換地點、回到地圖' : '收合右上角';
  localStorage.setItem('diorama.navFolded', f ? '1' : '');
  const ui = viewerUI();
  if (ui?.layout() === 'b') ui.fold(f);   // 側邊版面：模型頁的控制面板跟著收
}
$('navFold').onclick = () => setNavFolded(!$('toMap').classList.contains('folded'));
setNavFolded(!!localStorage.getItem('diorama.navFolded'));

// 給截圖腳本用
window.__app = { state, openPack: (name) => openPack(state.packs.find((p) => p.name === name)), backToMap, showProgress, loadPacks };

loadPacks();
makeMap();
