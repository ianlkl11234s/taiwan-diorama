// Mini Taiwan Pulse 公開「全台步道」。瀏覽器建包與舊包補載共用相同的線形和樹冠留白。
import { readVector } from './sources.js';
import { clipLine, distSeg, Grid } from './geom.js';
import { clipLineToRing } from '../shape-utils.js';

export async function readHiking(center, half, P, clipRing) {
  const dy = half * 1.08 / 110574, dx = half * 1.08 / (111320 * Math.cos(center.lat * Math.PI / 180));
  const bb = [center.lon - dx, center.lat - dy, center.lon + dx, center.lat + dy];
  try {
    const { hiking_trails } = await readVector('hiking', ['hiking_trails'], bb, 13);
    const trails = [];
    for (const features of hiking_trails.values()) for (const { properties: p, geometry } of features) {
      const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
      for (const line of lines) {
        const local = line.map(([lon, lat]) => P.fwd(lon, lat));
        const pieces = clipRing ? clipLineToRing(local, clipRing) : clipLine(local, half - 1);
        for (const pts of pieces) {
          if (pts.length >= 2) trails.push({ name: p.name, source: p.source, id: p.source_id, pts });
        }
      }
    }
    return trails;
  } catch (err) {
    console.warn('步道圖磚讀取失敗', err);
    return null;
  }
}

// Pulse 的 z13 線形已簡化。以同一 OSM way 的 z14 道路取代，避免一道山徑出現兩條中心線。
// 行程和沿既有山徑的 GPX 仍可單獨標示，但不再沿軌跡另闢林間空地。
export function prepareTrails(trails, roads) {
  if (!trails?.length) return trails;
  const ways = new Map();
  for (const road of roads) {
    if (!road._way) continue;
    if (!ways.has(road._way)) ways.set(road._way, []);
    ways.get(road._way).push(road.pts);
  }
  const used = new Set();
  const paths = trails.flatMap(t => {
    const lines = t.source === 'B_osm' && ways.get(t.id);
    if (!lines) return [t];
    if (used.has(t.id)) return [];
    used.add(t.id);
    return lines.map(pts => ({ ...t, pts }));
  });
  const local = paths.filter(t => t.source === 'B_osm' && t.id?.startsWith('way/'));
  const near = segmentIndex(local, 24);
  for (const t of paths) {
    if (t.source === 'D_taipei_grand' || /縱走|旅遊路線/.test(t.name)) {
      t.routeOnly = true;
    } else if (t.source === 'D_newtaipei' || t.id?.startsWith('relation/')) {
      const matches = t.pts.filter(([x, y]) => near(x, y)).length;
      if (matches >= t.pts.length * 0.5) t.routeOnly = true;
    }
  }
  return paths;
}

function segmentIndex(trails, r) {
  const grid = new Grid(24);
  for (const { pts } of trails) for (let i = 1; i < pts.length; i++) {
    const [a, b] = pts[i - 1], [c, d] = pts[i];
    grid.insert([Math.min(a, c) - r, Math.min(b, d) - r, Math.max(a, c) + r, Math.max(b, d) + r], [a, b, c, d]);
  }
  return (x, y) => {
    for (const segment of grid.query([x, y, x, y])) {
      if (distSeg(x, y, ...segment) < r) return true;
    }
    return false;
  };
}

// 模型樹冠半徑約 4–7 m。只剔除壓到步道的樹，保留其他樹的原始座標和高度。
export function clearTrailTrees(trees, trails) {
  if (!trails?.length || !trees.length) return trees;
  const near = segmentIndex(trails.filter(t => !t.routeOnly), 5);
  const kept = [];
  for (let i = 0; i < trees.length; i += 3) {
    const x = trees[i], y = trees[i + 1];
    if (!near(x, y)) kept.push(x, y, trees[i + 2]);
  }
  return new Float32Array(kept);
}
