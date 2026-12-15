// 僅標記高度來源較弱、且與周遭聚落及農／池地景明顯不一致的建物；不改寫原始高度。
import pc from 'polygon-clipping';
import { bbox, centroid, Grid, minRect, polyArea } from './geom.js';

const LOW_CONFIDENCE = new Set(['ours2', 'ov_shi_gba', 'ov_osm_gba', 'gba', 'ov_est']);
const RADIUS_M = 200;
const MIN_NEIGHBORS = 8;
const MIN_HEIGHT_M = 30;
const MIN_COVER = 0.25;
// 稀疏農漁區仍可能出現孤立的錯誤高樓；樣本少時只收極端且覆蓋明確者。
const MIN_SPARSE_NEIGHBORS = 4;
const MIN_SPARSE_HEIGHT_M = 45;
const MIN_SPARSE_RATIO = 4;
const MIN_SPARSE_COVER = 0.6;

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
    if (nearby.length < MIN_SPARSE_NEIGHBORS) continue;
    const med = median(nearby);
    const sparse = nearby.length < MIN_NEIGHBORS;
    if (!(med > 0) || building.h < med * (sparse ? MIN_SPARSE_RATIO : 3) ||
        (sparse && building.h < MIN_SPARSE_HEIGHT_M)) continue;
    const cover = coverageAt(x, y, coverIndex);
    if (cover <= (sparse ? MIN_SPARSE_COVER : MIN_COVER)) continue;
    building.review = { height: round(med * 1.5), median: round(med), neighbors: nearby.length, cover: round(cover, 2) };
    marked++;
  }
  return marked;
}

// 只供城市風格著色。負值與既有店面標記共用一個 byte，不推定建物用途。
export function ruralFinishes(buildings, cover, water = []) {
  if (!cover) return null;
  const { n, cells, half, step } = cover;
  const ponds = new Grid(180);
  for (const w of water) if (w.kind === 'pond' && !w.name && w.area >= 200 && w.area <= 20000) {
    const [x,y] = centroid(w.rings);
    ponds.insert([x,y,x,y],[x,y]);
  }
  if (!ponds.m.size && !cells.includes(40)) return null;
  const tags = new Int8Array(buildings.length);
  buildings.forEach((b,i) => {
    if (!(b.h >= 2 && b.h <= 12) || !b.rings || excluded(b)) return;
    const [x,y] = centroid(b.rings);
    const c = Math.floor((x+half)/step), r = Math.floor((half-y)/step);
    let farm=0, wet=0, urban=0;
    for (let j=Math.max(0,r-3); j<=Math.min(n-1,r+3); j++)
      for (let k=Math.max(0,c-3); k<=Math.min(n-1,c+3); k++) {
        const t=cells[j*n+k];
        if (t===40) farm++;
        if (t===80) wet++;
        if (t===50) urban++;
      }
    if (urban>20) return;
    if (farm<18) {
      if (wet<15) return;
      let count=0;
      for (const [u,v] of ponds.query([x-180,y-180,x+180,y+180]))
        if ((u-x)**2+(v-y)**2<=180**2 && ++count>=3) break;
      if (count<3) return;
    }
    const area=polyArea(b.rings);
    if (area<20) return;
    tags[i]=-1;
    if (area<100 || b.h>9 || b.rings.length!==1) return;
    const {L,W,ang}=minRect(b.rings);
    if (W>=5 && L>=1.65*W && area>=L*W*.75)
      tags[i]=-2-Math.round((ang+Math.PI)*32/Math.PI)%32;
  });
  return tags;
}
