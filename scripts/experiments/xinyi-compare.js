// 獨立開發頁。原始建包、相機與光照共用，只切換通過比對的建物和對應的示意立面。
const $ = id => document.getElementById(id);
const start = performance.now();
const elapsed = () => Math.round(performance.now() - start);
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const test = window.comparison = { timing: {}, ready: false };
const query = new URLSearchParams(location.search);
const baseline = query.has('baseline');
$('fold').onclick = () => {
  $('fold').textContent = document.querySelector('aside').classList.toggle('collapsed') ? '＋' : '−';
};

function run(worker, message, progress) {
  return new Promise(resolve => {
    const finish = result => { worker.terminate(); resolve(result); };
    worker.onerror = e => finish({ error: e.message });
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') return progress?.(data);
      finish(data.type === 'error' ? { error: data.message } : data);
    };
    if (message) worker.postMessage(message);
  });
}

function install(viewer, cases) {
  const { THREE, buildings, model } = viewer._dbg();
  const bids = new Set(cases.map(c => c.bid));
  const levels = new Map();
  const swaps = [buildings, model.getObjectByName('facades')].filter(Boolean).map(mesh => {
    const { index, attributes: { aBid, aBase, aH } } = mesh.geometry;
    const kept = [];
    for (let j = 0; j < index.count; j += 3) {
      const i = index.array[j], id = aBid.getX(i);
      if (!bids.has(id)) kept.push(index.array[j], index.array[j+1], index.array[j+2]);
      else if (mesh === buildings && aH.getX(i) > 0) levels.set(id, aBase.getX(i));
    }
    return { mesh, original: index, filtered: new THREE.Uint32BufferAttribute(kept, 1) };
  });
  const points = [], ids = [], heights = [], bases = [];
  for (const c of cases) {
    const base = levels.get(c.bid);
    if (!Number.isFinite(base)) throw new Error('缺少原建物地面高程');
    for (const { h, tris } of c.pieces) {
      for (let i = 0; i < tris.length; i += 3) {
        const z = tris[i+2];
        // 公尺、東北高 → 公里、東上南。負向延伸底面，避免地形採樣造成細縫。
        points.push(tris[i]*0.001, (base + (z < 0.12 ? -0.6 : z))*0.001, -tris[i+1]*0.001);
        ids.push(c.bid); heights.push(h); bases.push(base);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(new Float32Array(points.length).fill(1), 3));
  for (const [name, values] of [['aBid',ids], ['aH',heights], ['aBase',bases]]) {
    g.setAttribute(name, new THREE.Float32BufferAttribute(values, 1));
  }
  g.computeVertexNormals();
  const official = new THREE.Mesh(g, buildings.material);
  official.name = 'i3s-study';
  official.castShadow = official.receiveShadow = true;
  official.visible = false;
  model.add(official);
  test.triangles = { added: points.length / 9, removed: swaps.reduce((n,s) => n + (s.original.count - s.filtered.count)/3, 0) };
  const toggle = enabled => {
    for (const s of swaps) s.mesh.geometry.setIndex(enabled ? s.filtered : s.original);
    official.visible = enabled;
    viewer.renderNow();
  };
  toggle.dispose = () => {
    toggle(false);
    model.remove(official);
    g.dispose();
  };
  return toggle;
}

async function init() {
  const sites = {
    banqiao: [25.0138,121.4647], taichung: [24.1614,120.6468], kaohsiung: [22.6123,120.3004],
    core: [25.0337,121.5648], north: [25.045,121.572], east: [25.039,121.581],
    south: [25.023,121.567], station: [25.0478,121.517],
  };
  const form = document.forms[0].elements;
  const site = query.get('site') || 'core';
  const [lat,lon] = site === 'custom' ? [+query.get('lat'),+query.get('lon')] : sites[site] || sites.core;
  form.site.value = site;
  form.lat.value = lat;
  form.lon.value = lon;
  form.size.value = query.get('size') || '1600';
  form.site.onchange = () => { $('coords').hidden = form.lat.disabled = form.lon.disabled = form.site.value !== 'custom'; };
  form.site.onchange();
  if (!form.site.value || !form.size.value || !document.forms[0].checkValidity()) throw new Error('請檢查選區座標與邊長');
  const input = test.input = { lat, lon, size_m: +form.size.value, title: form.site.selectedOptions[0].text, name: 'study' };
  $('area').textContent = input.title + '　' + input.size_m / 1000 + ' km 見方';
  if (site !== 'core') {
    $('view').options[0].remove();
    $('view').value = 'district';
  }
  const localOnly = ['banqiao','taichung','kaohsiung'].includes(site);
  const useCity = !baseline && !localOnly;
  const source = site === 'taichung' ? '專案 v4 · 含臺中市政府 114 年建物圖' : '專案 v4 建物圖磚';
  if (!useCity) {
    $('geometry').hidden = true;
    $('notes').textContent = '使用既有建物圖磚，僅切換光影，不讀取台北白模。';
    $('source').hidden = true;
    if (localOnly) $('source').after(source + '　');
  }
  const base = new Worker('/web/gen/worker.js', { type: 'module' });
  const work = run(base, { id: 1, params: input });
  const { pack, error } = await work;
  if (error || !pack?.buildings.length) throw new Error(error || '沒有基準建物');
  test.timing.basePack = elapsed();
  test.timing.worker = pack.meta.timing_ms;
  test.buildings = pack.buildings.length;
  let preview;
  const load = async lock => {
    if (!lock) return { error: '其他分頁正在讀取市府白模，請稍後再試' };
    const city = new Worker('/scripts/experiments/xinyi-worker.js');
    const result = await run(city, { input, buildings: pack.buildings, tanks: pack.features.tanks }, data => {
      if (!test.timing.baseFirst) return;
      if (data.preview.length) {
        preview = install(viewer, data.preview);
        preview(true);
        test.timing.preview = elapsed();
        test.previewCount = data.preview.length;
      }
      $('status').textContent = (preview ? '已預覽 ' + test.previewCount + ' 棟' : '現有版已就緒') +
        ' · 核對白模 ' + data.done + ' / ' + data.total;
    });
    test.timing.i3sReady = elapsed();
    return result;
  };
  const check = useCity && (navigator.locks ?
    navigator.locks.request('taipei-i3s', { ifAvailable: true }, load) : load(true));
  window.__dioramaPacks = { study: pack };
  const iframe = $('scene');
  iframe.src = '/web/viewer.html?gen=study&style=ink&glass=0&time=0.32';
  while (!iframe.contentWindow.__diorama?.ready) {
    if (elapsed() > 45000) throw new Error('地景啟動逾時');
    await frame();
  }
  const viewer = iframe.contentWindow.__diorama;
  viewer.clean();
  viewer.setTraffic(false);
  let toggle, rows = [];
  test.sources = pack.meta.buildings.by_src;
  const view = $('view');
  const lighting = photo => {
    viewer.setStyle(photo ? 'atelier' : 'ink');
    const { model, buildings } = viewer._dbg();
    const mesh = model.getObjectByName('i3s-study');
    if (mesh) mesh.material = buildings.material;
    viewer.setDof(photo && $('focusBlur').checked);
    $('lens').hidden = !photo;
    $('photo').setAttribute('aria-pressed', photo);
    $('ink').setAttribute('aria-pressed', !photo);
    viewer.renderNow();
  };
  $('photo').onclick = () => lighting(true);
  $('ink').onclick = () => lighting(false);
  $('focusBlur').onchange = () => { viewer.setDof($('focusBlur').checked); viewer.renderNow(); };
  $('ink').disabled = $('photo').disabled = false;
  lighting(query.get('style') !== 'ink');
  if (localOnly) view.value = 'street';
  const landmark = viewer._dbg().blds.find(b => ['101','85sky','opera'].includes(b.lm) && b.rect);
  if (landmark) {
    view.add(new Option('地標近景 · ' + landmark.lm_name, 'landmark'));
    if (query.get('view') === 'landmark') view.value = 'landmark';
  }
  const describe = () => {
    const row = view.value === 'focus'
      ? rows.find(r => Math.hypot(r.x - 270, r.y - 78) < 10)
      : rows.find(r => r.bid === +view.value);
    if (view.value === 'landmark') {
      $('metric').textContent = '外觀依基地定位，細部為程序化近似';
      return;
    }
    $('metric').textContent = row
      ? '原高 ' + row.original + ' m → ' + row.count + ' 個構件\n' +
        Math.min(...row.pieces.map(p => p.h)).toFixed(1) + '–' + row.max.toFixed(1) +
        ' m　覆蓋 ' + (100 * row.coverage).toFixed(1) + '%'
      : ['district','street'].includes(view.value) ? test.buildings + ' 筆建物 · 地標沿用原模型' : '';
  };
  const choose = () => {
    describe();
    if (view.value === 'stand') viewer.standView();
    else if (view.value === 'landmark') viewer.landmarkView();
    else if (view.value === 'district') viewer.setCamera(152, 43, input.size_m * 0.00185, [0,0.09,0]);
    else if (view.value === 'street') {
      const az = { kaohsiung: 207, taichung: 104, banqiao: 122 }[site] ?? 132;
      const tower = site === 'core';
      viewer.setCamera(az, 24, Math.max(tower ? 1.45 : 0, input.size_m * 0.000965), [0,tower ? 0.17 : 0.067,0]);
    } else if (view.value === 'focus') viewer.setCamera(132, 41, 0.82, [0.26,0.134,-0.077]);
    else {
      const row = rows.find(r => r.bid === +view.value);
      viewer.setCamera(145, 46, Math.max(0.36, row.max*0.0025), [row.x/1000,row.max/2100,-row.y/1000]);
    }
    viewer.renderNow();
  };
  const studio = $('studio');
  studio.onchange = () => {
    const frame = studio.value;
    viewer.setStudio(frame, frame === 'walnut' ? 'side' : 'soft', {off:50, oak:50, walnut:85, black:35}[frame]);
    view.querySelector('[value="stand"]').hidden = frame === 'off';
    view.value = frame === 'off' ? 'district' : 'stand';
    choose();
  };
  studio.disabled = false;
  view.onchange = choose;
  view.disabled = false;
  if (['oak','walnut','black'].includes(query.get('studio'))) {
    studio.value = query.get('studio');
    studio.onchange();
  } else choose();
  iframe.style.visibility = 'visible';
  await frame(); await frame();
  test.timing.baseFirst = elapsed();
  $('status').textContent = '現有版已就緒，正在核對官方構件…';
  if (!useCity) {
    $('poster').hidden = false;
    $('poster').onclick = async () => {
      $('poster').disabled = true;
      try { await viewer.exportPoster(); }
      catch { $('status').textContent = '海報匯出失敗'; }
      finally { $('poster').disabled = false; }
    };
    $('status').textContent = localOnly ? source + ' · 光影對照' : '僅測量現有版';
    const count = test.sources.tc114 || 0;
    $('report').textContent = '首幀 ' + test.timing.baseFirst + ' ms。' +
      (count ? '其中 ' + count + ' 筆標記為臺中市官方建物。' : '建物含推估高度與示意屋頂。');
    test.ready = true;
    return;
  }
  const result = await check;
  preview?.dispose();
  if (result.error) throw new Error(result.error);
  rows = result.cases.filter(c => c.accept);
  describe();
  test.stats = result.stats;
  test.eligible = result.eligible;
  test.cases = result.cases.map(({pieces, ...r}) => ({ ...r, heights: pieces.map(p => p.h) }));
  test.features = result.features;
  test.invalid = result.invalid;
  test.timing.i3s = result.ms;
  const s = result.stats;
  $('report').textContent = s.selected + '/' + s.leaves + ' 個候選節點 · ' + result.features + ' 個構件 · ' +
    result.eligible + ' 筆可比對建物 · ' + result.cases.length + ' 組多構件候選。' +
    s.requests + ' 次讀取（含快取），回應內容 ' + (s.bytes/1e6).toFixed(2) + ' MB。';
  if (!rows.length) throw new Error('未找到符合條件的建物');
  const before = performance.now();
  toggle = install(viewer, rows);
  test.timing.prepare = Math.round(performance.now() - before);
  const count = rows.reduce((n,r) => n + r.count, 0);
  for (const row of rows) {
    view.add(new Option('原高 ' + row.original + ' m　·　' + row.count + ' 個構件', row.bid));
  }
  const show = on => {
    toggle(on);
    test.active = on ? 'B' : 'A';
    $('a').setAttribute('aria-pressed', !on);
    $('b').setAttribute('aria-pressed', on);
    $('status').textContent = on ? '已將 ' + rows.length + ' 個輪廓換成 ' + count + ' 個官方構件。' : '現有版 · 未套用官方構件';
  };
  $('a').onclick = () => show(false);
  $('b').onclick = () => show(true);
  show(true);
  await frame(); await frame();
  test.timing.comparisonFirst = elapsed();
  $('a').disabled = $('b').disabled = false;
  $('report').textContent += '現有版首幀 ' + test.timing.baseFirst + ' ms，分段版首幀 ' + test.timing.comparisonFirst + ' ms。';
  if (s.selected < s.leaves) $('area').textContent += ' · 部分覆蓋';
  test.ready = true;
}
init().catch(e => {
  test.error = e.message;
  $('status').textContent = (test.timing.baseFirst ? '保留現有版' : '比較未完成') + ' · ' + e.message;
  console.error(e);
});
