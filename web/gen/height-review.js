// 僅標記高度來源較弱、且與周遭聚落及農／池地景明顯不一致的建物；不改寫原始高度。
import pc from 'polygon-clipping';
import { bbox, centroid, Grid, polyArea } from './geom.js';

const LOW_CONFIDENCE = new Set(['ours2', 'ov_shi_gba', 'ov_osm_gba', 'gba', 'ov_est']);
const RADIUS_M = 200;
const MIN_NEIGHBORS = 8;
const MIN_HEIGHT_M = 30;
const MIN_COVER = 0.25;

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
const closed = (ring) => ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
  ? ring : [...ring, ring[0]];
const toMP = (polys) => polys.map((rings) => rings.map(closed));
const round = (n, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;
const median = (values) => {
  const a = [...values].sort((x, y) => x - y), n = a.length;
  return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
};
const circle = (x, y, r = RADIUS_M) => [Array.from({ length: 48 }, (_, i) => {
  const a = i * Math.PI * 2 / 48;
  return [x + Math.cos(a) * r, y + Math.sin(a) * r];
})];
const geometry = (building) => building._g || building.rings;
const center = (building) => building._reviewCenter || centroid(geometry(building));

function excluded(building) {
  // POI、地標、廟宇、拆分量體及工商用途高度皆可能真實地偏離住宅鄰棟。
  return !!(building.lm || building.t || building.poi || building.special || building.split || building.on !== undefined ||
    ['industrial', 'commercial', 'retail', 'warehouse'].includes(building.kind));
}

export function isHeightReviewCandidate(building) {
  return LOW_CONFIDENCE.has(building.src) && !excluded(building) && Number.isFinite(building.h) && building.h >= MIN_HEIGHT_M;
}

function coverageAt(x, y, coverIndex) {
  const ring = circle(x, y);
  const hits = [...coverIndex.query([x - RADIUS_M, y - RADIUS_M, x + RADIUS_M, y + RADIUS_M])];
  if (!hits.length) return 0;
  // 先合併命中的池塘／農地，避免圖磚切片或相疊圖徵重複計算覆蓋率。
  const merged = safe(() => pc.union(...toMP(hits)), []);
  const overlap = safe(() => pc.intersection([closed(ring[0])], merged), []);
  const area = overlap.reduce((sum, rings) => sum + Math.abs(polyArea(rings.map((r) => closed(r).slice(0, -1)))), 0);
  return Math.max(0, Math.min(1, area / (Math.PI * RADIUS_M * RADIUS_M)));
}

// buildings 為選框內成品；neighbors 是同次圖磚取得、含外框的原始建物。
// 因此靠選框邊界的候選仍可取得完整 200m 鄰棟樣本，且不會再發出請求。
export function reviewHeights(buildings, neighbors, coverPolys = []) {
  const neighborIndex = new Grid(200), coverIndex = new Grid(200);
  for (const building of neighbors || []) {
    if (!Number.isFinite(building.h) || building.h <= 0) continue;
    if (building._reviewCenter) {
      const [x, y] = building._reviewCenter;
      neighborIndex.insert([x, y, x, y], building);
    } else {
      const g = geometry(building);
      if (!g) continue;
      neighborIndex.insert(bbox(g), building);
    }
  }
  for (const rings of coverPolys || []) if (rings?.[0]?.length >= 3) coverIndex.insert(bbox(rings), rings);

  let marked = 0;
  for (const building of buildings || []) {
    if (!isHeightReviewCandidate(building)) continue;
    const [x, y] = center(building);
    const nearby = [];
    for (const other of neighborIndex.query([x - RADIUS_M, y - RADIUS_M, x + RADIUS_M, y + RADIUS_M])) {
      if (other === building || (building.id != null && other.id === building.id)) continue;
      const [ox, oy] = center(other);
      if ((ox - x) ** 2 + (oy - y) ** 2 <= RADIUS_M ** 2) nearby.push(other.h);
    }
    if (nearby.length < MIN_NEIGHBORS) continue;
    const med = median(nearby);
    if (!(med > 0) || building.h < med * 3) continue;
    const cover = coverageAt(x, y, coverIndex);
    if (!(cover > MIN_COVER)) continue;
    building.review = { height: round(med * 1.5), median: round(med), neighbors: nearby.length, cover: round(cover, 2) };
    marked++;
  }
  return marked;
}
