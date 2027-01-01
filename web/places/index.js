// Tiny spatial index. Keep geometry imports behind the selection check.
import { newPlaces } from './catalog.js';
export const locations = {
  ...Object.fromEntries(Object.entries(newPlaces).map(([key, v]) => [key, v.center])),
  port: [120.29005, 22.5959],
  luce: [120.600546, 24.178893],
  depot: [120.54017, 24.08544],
  lanyang: [121.832633, 24.868688],
  wheel: [121.55746, 25.0833],
  daxi: [121.28269, 24.88501],
  sun: [120.46902, 23.48128],
  shoe: [120.14878, 23.37781],
  bay: [120.4548, 22.4492],
  arches: [121.41274, 23.12363],
  pavilion: [118.31904, 24.42499],
  redhouse: [121.50683, 25.04201],
  fort: [121.4329, 25.17539],
  ladder: [120.59784, 23.55914],
  lover: [121.4108, 25.18304],
  neiwan: [121.18254, 24.70533],
  xiangshan: [120.90212, 23.8515],
  chihkan: [120.20253, 22.99732],
  shengxing: [120.781971, 24.387972],
  taichung: [120.685266, 24.136915],
  beimen: [120.45467, 23.48762],
  hsinchu: [120.971641, 24.801596],
  chaotian: [120.304675, 23.568081],
  dongyin: [120.510345, 26.365758],
  keelung: [121.747748, 25.155407],
  gate: [120.970256, 24.804211],
  lukang: [120.431415, 24.059333],
  wenwu: [120.927657, 23.86995],
  qijin: [120.264972, 22.615167],
  school: [120.492813, 22.678875],
  qilai: [121.643847, 24.01596],
  xiyu: [119.469083, 23.562555],
  dongju: [119.985753, 25.96769],
  rainbow: [121.76872, 25.15255],
  bulowan: [121.569704, 24.17364],
  penghu: [119.546977, 23.648894],
  residence: [121.749538, 24.755331],
  guanshan: [121.1647, 23.04668],
  zhuwei: [121.248362, 25.118109],
  chen: [121.07646, 24.82819],
  longteng: [120.77385, 24.35842],
  huwei: [120.438277, 23.703871],
  anping: [120.16054, 23.00114],
  deyue: [118.29847, 24.40968],
  smelter: [121.8646, 25.118938],
};
// project(lon,lat) returns [east,north] in local metres. The caller confirms
// replacement of existing buildings/bridge decks and supplies the base height.
export async function loadPlaces({
  project,
  addition,
  localModels = new Map(),
  inside,
  base,
  accept,
  night = false,
  monochrome,
  style,
  departure = false,
  events = {},
  peak = false,
  turnaround = false,
  terrain,
}) {
  const active = [];
  function dispose() {
    for (const { group } of active) {
      group.removeFromParent();
      const assets = new Set();
      group.traverse((m) => {
        if (m.isMesh) {
          assets.add(m.geometry);
          assets.add(m.material);
        }
      });
      for (const a of assets) a.dispose();
    }
    active.length = 0;
  }
  try {
    const entries = addition ? [[addition.id, addition.model.center]] : Object.entries(locations);
    for (const [id,model] of localModels) if (!Object.hasOwn(locations,id)) entries.push([id,model.center]);
    for (const [id, center] of entries) {
      const [east, north] = project(...center);
      if (!inside(east, north) || !accept(id)) continue;
      const height = base(id, east, north);
      if (!Number.isFinite(height)) continue;
      const site = addition ? addition.model : localModels.has(id) ? localModels.get(id) : newPlaces[id]
        ? await resolvePlace(id)
        : id === 'port'
          ? await import('./port.js')
          : (await import('./landmarks.js')).sites[id];
      const { finish } = await import('./finish.js');
      const operations =
        turnaround &&
        !events[id] &&
        newPlaces[id]?.kind === 'airfield' &&
        id !== 'RCKW'
          ? (await import('./turnaround.js')).operations
          : null;
      const obj = site.create({ night, departure, peak, operations, event: events[id],
        ground: terrain && ((x,z) => terrain(east+x,north-z)-height) });
      obj.group.userData.placeId=id;
      if (newPlaces[id]?.kind === 'campus' && events[id]) {
        const { attachFlyover } = await import('./flyover.js');
        await attachFlyover(obj, site.span, events[id], night);
      }
      finish(obj.group, { style, monochrome, night });
      active.push(obj);
      const g = obj.group;
      g.position.add({ x: east, y: height, z: -north }).multiplyScalar(0.001);
      g.scale.multiplyScalar(0.001);
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    groups: active.map((o) => o.group),
    seek(seconds) {
      for (const obj of active) obj.seek(seconds);
    },
    dispose,
  };
}

export async function resolvePlace(id) {
  if (newPlaces[id]?.kind === 'campus') return (await import('./campuses.js')).campuses[id];
  if (newPlaces[id]?.kind === 'airfield') return (await import('./airfields.js')).airfield(id);
  throw Error('Unknown place ' + id);
}
