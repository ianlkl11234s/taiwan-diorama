// 依已載入的模型資料選擇通用場景；不以地名或額外圖資猜測地貌。
// view 使用 Three 世界座標（km）：[東, 高, 南]，可直接交給 main.js 的 setView 邏輯。

const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;

function ringArea(ring = []) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (Array.isArray(a) && Array.isArray(b)) sum += b[0] * a[1] - a[0] * b[1];
  }
  return Math.abs(sum) / 2;
}

function polygonArea(rings) {
  if (!Array.isArray(rings)) return 0;
  return rings.reduce((sum, ring, i) => sum + (i ? -ringArea(ring) : ringArea(ring)), 0);
}

function centroid(rings) {
  const ring = rings?.[0];
  if (!Array.isArray(ring) || ring.length < 3) return null;
  let crossSum = 0, x = 0, y = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    if (!Array.isArray(a) || !Array.isArray(b)) continue;
    const cross = a[0] * b[1] - b[0] * a[1];
    crossSum += cross; x += (a[0] + b[0]) * cross; y += (a[1] + b[1]) * cross;
  }
  if (Math.abs(crossSum) < 1e-6) return null;
  return [x / (3 * crossSum), y / (3 * crossSum)];
}

function weightedCentre(features) {
  let x = 0, y = 0, weight = 0;
  for (const feature of features) {
    const area = feature.area ?? polygonArea(feature.rings);
    const c = centroid(feature.rings);
    if (!c || !Number.isFinite(area) || area <= 0) continue;
    x += c[0] * area; y += c[1] * area; weight += area;
  }
  return weight ? [x / weight, y / weight] : null;
}

function surfaceStats(surf) {
  const E = surf?.E;
  if (!E?.length) return { relief: 0, seaCover: 0, heightAt: () => 0 };
  let low = Infinity, high = -Infinity, sea = 0, east = 0, north = 0, edgeLand = 0;
  for (let i = 0; i < E.length; i++) {
    const z = E[i];
    if (!Number.isFinite(z)) continue;
    low = Math.min(low, z); high = Math.max(high, z);
    if (surf.seaLevel !== null && surf.seaLevel !== undefined && Math.abs(surf.WL?.[i] - surf.seaLevel) < 0.001) {
      sea++;
      east += i % surf.M - surf.N/2;
      north += surf.N/2 - Math.floor(i/surf.M);
    }
    else if (i < surf.M || i >= E.length - surf.M || i % surf.M === 0 || i % surf.M === surf.N) edgeLand++;
  }
  const half = finite(surf.half, 0), N = finite(surf.N, 0), M = finite(surf.M, N + 1);
  const heightAt = (x, y) => {
    if (!half || !N || !M) return 0;
    const col = Math.max(0, Math.min(N, Math.round(((x + half) / (2 * half)) * N)));
    const row = Math.max(0, Math.min(N, Math.round(((half - y) / (2 * half)) * N)));
    return finite(E[row * M + col]);
  };
  // 海面集中在單側時從海向陸看，環島或分布對稱時沿用預設方位。
  const seaAz = Math.hypot(east,north) > sea * N * .06 ? Math.atan2(east,north)*180/Math.PI : null;
  return { seaAz, enclosed: edgeLand < surf.N * 0.25 && sea < E.length, relief: Math.max(0, high - low), seaCover: sea / E.length, heightAt };
}

const kindInfo = {
  urban: ['都市', 'city'], farm: ['農村', 'city'], pond: ['魚塭', 'city'],
  forest: ['山林', 'moss'], coast: ['海岸', 'slate'], island: ['島嶼', 'resin'], mixed: ['混合地景', 'white'],
};

/**
 * 由可見模型分布選出保守的場景類型與構圖。缺失資料會降低分類信心，最後回落 mixed。
 */
export function sceneProfile({ meta = {}, blds = [], landuse = [], water = [], trees = [], surf, clipRing } = {}) {
  const size = finite(meta.size_m, finite(surf?.half, 1200) * 2);
  const extent = Math.max(1, clipRing ? polygonArea([clipRing]) : size * size);
  const terrain = surfaceStats(surf);
  const land = { farm: [], forest: [] }, ponds = [], allWater = [];
  for (const item of landuse || []) {
    const k = String(item?.k || '').toLowerCase();
    if (['farmland', 'farm', 'orchard', 'vineyard', 'plant_nursery', 'allotments'].includes(k)) land.farm.push(item);
    if (['wood', 'forest', 'scrub', 'heath', 'grass'].includes(k)) land.forest.push(item);
  }
  for (const item of water || []) {
    allWater.push(item);
    if (item?.kind === 'pond' && !item.name) ponds.push(item);
  }
  const farmArea = land.farm.reduce((n, v) => n + polygonArea(v.rings), 0);
  const forestArea = land.forest.reduce((n, v) => n + polygonArea(v.rings), 0);
  const pondArea = ponds.reduce((n, v) => n + finite(v.area, polygonArea(v.rings)), 0);
  const validBuildings = (blds || []).filter(b => b?.on === undefined && Array.isArray(b?.rings));
  const tall = validBuildings.reduce((n, b) => Math.max(n, finite(b.h)), 0);
  const density = validBuildings.length / (extent / 1e6);
  const hasSea = meta.sea?.level_m !== undefined || surf?.seaLevel !== null && surf?.seaLevel !== undefined;

  let kind;
  if (ponds.length >= 10 && pondArea >= extent * 0.035) kind = 'pond';
  else if (hasSea && terrain.enclosed && terrain.seaCover >= 0.42 && density < 180) kind = 'island';
  else if (farmArea / extent >= 0.18 && density < 700) kind = 'farm';
  else if ((forestArea / extent >= 0.35 || trees.length / 3 > extent * 0.001) && terrain.relief >= 45 && density < 500) kind = 'forest';
  else if (hasSea && terrain.seaCover >= 0.08) kind = 'coast';
  else if (density >= 850 || tall >= 100 && density >= 250) kind = 'urban';
  else kind = 'mixed';

  const subject = kind === 'urban' ? validBuildings : kind === 'farm' ? land.farm : kind === 'pond' ? ponds :
    kind === 'forest' ? land.forest : kind === 'coast' || kind === 'island' ? allWater : [];
  const [x = 0, y = 0] = weightedCentre(subject) || [0, 0];
  const scale = size / 2400;
  const views = {
    urban: [132, 27, 5.8], farm: [142, 34, 6.2], pond: [138, 39, 6.4],
    forest: [150, 34, 6.8], coast: [142, 30, 6.7], island: [150, 35, 7.2], mixed: [140, 30, 6.3],
  };
  let [az, el, distance] = views[kind];
  if (kind === 'coast' && terrain.seaAz != null) az = terrain.seaAz;
  // 由河道外環的主軸順流域取景。短小、近圓形的水面沒有可靠方向。
  const rivers = allWater.filter(w => w.kind === 'river' || w.kind === 'canal');
  if (['mixed','urban','farm'].includes(kind) && rivers.length) {
    let xx=0, yy=0, xy=0;
    const [cx,cy] = weightedCentre(rivers) || [0,0];
    for (const w of rivers) for (const [px,py] of w.rings?.[0] || []) {
      xx += (px-cx)**2; yy += (py-cy)**2; xy += (px-cx)*(py-cy);
    }
    if (Math.hypot(xx-yy,2*xy) > .65*(xx+yy) &&
        rivers.reduce((sum,w) => sum+polygonArea(w.rings),0) > extent*.035) {
      az = 102 - Math.atan2(2*xy,xx-yy)*90/Math.PI;
    }
  }
  const targetHeight = Math.max(terrain.heightAt(x, y), surf?.seaLevel ?? -Infinity) / 1000;
  // Keep the mixed label. Where several mapped layers are present, a
  // white study model hides field edges, runways and industrial roofs.
  const [label, defaultStyle] = kindInfo[kind];
  const style = kind==='mixed' && meta.satellite?.valid &&
    (density>=30 || farmArea>extent*.03 || meta.pondPlain?.area>extent*.1) ? 'city' : defaultStyle;
  return { kind, label, style, seaCover:terrain.seaCover, seaAz:terrain.seaAz, view: { az, el, dist: distance * scale, target: [x / 1000, targetHeight, -y / 1000] } };
}
