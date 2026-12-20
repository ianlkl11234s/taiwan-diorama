import * as THREE from 'three';

// Deliberately small allowlist: these are the only verified fixed-centre samples
// exposed by this integration.  They are additive; they never replace generated
// buildings, water, or source geometry.
export const PLACE_SAMPLES = Object.freeze({
  airport: [121.551, 25.069],
  port: [120.29005, 22.5959],
  luce: [120.600546, 24.178893],
  depot: [120.54017, 24.08544],
  lanyang: [121.832633, 24.868688],
});

// Conservative radial margins in local metres, derived from B's widest emitted
// geometry.  Airport includes runway/apron; the others include their full site.
export const PLACE_FOOTPRINT_RADII_M = Object.freeze({ airport: 1370, port: 390, luce: 100, depot: 400, lanyang: 460 });

const productionPlaces = import.meta.glob('./places/index.js');
const previewPlaces = import.meta.env.DEV ? import.meta.glob('../work/city-direction/b-preview/web/places/index.js') : {};

function inRing(x, y, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return true;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distanceToRing(x, y, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return Infinity;
  let nearest = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j], [bx, by] = ring[i];
    const dx = bx - ax, dy = by - ay, span = dx * dx + dy * dy;
    const t = span ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / span)) : 0;
    nearest = Math.min(nearest, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return nearest;
}

async function placesModule() {
  const source = Object.keys(productionPlaces)[0] || Object.keys(previewPlaces)[0];
  if (!source) throw new Error('Places samples are unavailable (no production module or local B preview).');
  const loader = productionPlaces[source] || previewPlaces[source];
  return { source, ...(await loader()) };
}

/**
 * Optional, additive bridge for B's isolated place samples.
 * project(lon,lat) -> [local east, local north] in metres; ground/sea are metres
 * relative to the current model base.  It intentionally does not inspect or
 * subtract existing buildings: overlap is surfaced as a warning instead.
 */
export function mountPlaces({ model, project, half, clipRing, ground, sea, theme, attachCityLayer, redraw, panel } = {}) {
  if (!model?.add || typeof project !== 'function' || !Number.isFinite(half) || typeof ground !== 'function') {
    throw new TypeError('mountPlaces requires model, project, half, and ground.');
  }
  if (typeof attachCityLayer !== 'function') throw new TypeError('mountPlaces requires attachCityLayer.');
  const root = new THREE.Group();
  root.name = 'places-adapter';
  const eligible = new Set(), skipped = {};
  for (const [id, lonLat] of Object.entries(PLACE_SAMPLES)) {
    const [x, y] = project(...lonLat), radius = PLACE_FOOTPRINT_RADII_M[id];
    // The runway assembly is offset (+151, -80) m in B's local X/Z.
    // Ground extents measured from 33217c4: X -1213..1509, Z -219..537.
    const cx=id==='airport'?x+151:x, cy=id==='airport'?y+80:y;
    const fits=Number.isFinite(cx) && Number.isFinite(cy) && Math.abs(cx)+radius<=half &&
      Math.abs(cy)+radius<=half && inRing(cx,cy,clipRing) && distanceToRing(cx,cy,clipRing)>=radius;
    if (!fits || (id==='port' && !Number.isFinite(sea)) || (id==='airport' && clipRing)) skipped[id]='outside usable footprint';
    else eligible.add(id);
  }
  const state = { enabled: false, loading: false, source: null, active: [], skipped, warnings: [], night: 0 };
  const materials = [];
  const moving=[];
  const pos=new THREE.Vector3();
  let loaded = null, detach = null, disposed = false, serial = 0, ui = null;

  const note = (message) => {
    state.warnings.push(message);
    console.warn(`[places] ${message}`);
  };
  const renderState = () => {
    if (!ui) return;
    ui.status.textContent = state.loading ? '載入中…' : state.enabled ? `已載入：${state.active.map(id=>({airport:'松山機場',port:'高雄港',luce:'路思義教堂',depot:'彰化扇形車庫',lanyang:'蘭陽博物館'})[id]).join('、') || '本視野無樣本'}` : '未載入';
    ui.warning.hidden = !state.warnings.length;
    ui.warning.textContent = state.warnings.at(-1) || '';
  };
  const clear = () => {
    detach?.(); detach = null;
    loaded?.dispose?.(); loaded = null;
    root.removeFromParent();
    materials.length = moving.length = 0;
    state.loading=false;
    state.active = [];
    redraw?.();
  };
  const updateLighting = (nightAmount) => {
    state.night = Math.max(0, Math.min(1, Number(nightAmount) || 0));
    for (const { material, base } of materials) material.emissiveIntensity = base * state.night;
  };
  const seek = (seconds, nightAmount = 0) => {
    loaded?.seek?.(Number.isFinite(seconds) ? seconds : 0);
    for(const obj of moving) {
      pos.copy(obj.position).applyMatrix4(obj.parent.matrix);
      const margin=half-Math.max(Math.abs(pos.x),Math.abs(pos.z))*1000;
      obj.visible=obj.visible && margin>30;
    }
    updateLighting(nightAmount);
  };
  const layer = { group: root, seek };
  const start = async () => {
    if (disposed || loaded) return;
    state.loading = true; state.warnings = []; renderState();
    const ticket = ++serial;
    try {
      const mod = await placesModule();
      if (disposed || ticket !== serial || !state.enabled) return;
      state.source = mod.source;
      if (eligible.size) note('本機試景 · 保留原建物，局部可能重疊。');
      const seaLevel = Number.isFinite(sea) ? sea : null;
      const elevated = new Set();
      const next = await mod.loadPlaces({
        project,
        inside: (x, y) => Math.abs(x) <= half && Math.abs(y) <= half && inRing(x, y, clipRing),
        accept: (id) => eligible.has(id),
        base: (id, x, y) => {
          const elevation = id === 'port' ? seaLevel : ground(x, y);
          if (Number.isFinite(elevation)) elevated.add(id);
          return elevation;
        },
        night: true,
        style: theme?.(),
      });
      if (disposed || ticket !== serial || !state.enabled) { next.dispose(); return; }
      loaded=next;
      if (elevated.has('airport')) {
        const airport=loaded.groups[0];
        airport.updateMatrix();
        // Aircraft, touchdown smoke and the moving ground shadow.
        moving.push(...airport.children.slice(1,4));
      }
      for (const group of loaded.groups || []) root.add(group);
      root.traverse((node) => {
        if (!node.isMesh) return;
        for (const material of [node.material].flat()) {
          if (material?.emissive && Number.isFinite(material.emissiveIntensity)) materials.push({ material, base: material.emissiveIntensity });
        }
      });
      model.add(root);
      detach = attachCityLayer(layer);
      state.active = [...elevated];
      updateLighting(state.night);
    } catch (error) {
      if (ticket!==serial) return;
      clear();
      state.enabled = false;
      if (ui) ui.enable.checked = false;
      note(`樣本未載入：${error?.message || error}`);
    } finally {
      if (ticket === serial) { state.loading = false; renderState(); }
    }
  };
  const setEnabled = (enabled) => {
    if (disposed) return;
    state.enabled = Boolean(enabled);
    if (!state.enabled) { serial++; clear(); renderState(); return; }
    start();
  };
  if (typeof HTMLElement !== 'undefined' && panel instanceof HTMLElement) {
    const box = document.createElement('section');
    box.className = 'places-adapter';
    box.innerHTML = '<label><input type="checkbox" data-places-enable> 顯示場景試作</label><button type="button" data-places-close>關閉並卸載</button><small data-places-status>未載入</small><small data-places-warning hidden></small>';
    panel.append(box);
    panel.hidden = !eligible.size || !(Object.keys(productionPlaces).length || Object.keys(previewPlaces).length);
    ui = { box, enable: box.querySelector('[data-places-enable]'), close: box.querySelector('[data-places-close]'), status: box.querySelector('[data-places-status]'), warning: box.querySelector('[data-places-warning]') };
    ui.enable.addEventListener('change', () => setEnabled(ui.enable.checked));
    ui.close.addEventListener('click', () => { ui.enable.checked = false; setEnabled(false); });
  }
  return {
    dispose() { if (disposed) return; disposed = true; serial++; clear(); ui?.box.remove(); },
    state: () => ({ ...state, active: [...state.active], skipped: { ...state.skipped }, warnings: [...state.warnings] }),
    setProgress(k) { root.visible=k>.84; },
    restyle() { if(state.enabled) {serial++;clear();start();} },
    setEnabled,
    seek,
  };
}
