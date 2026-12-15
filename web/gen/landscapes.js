// 地景補充層以來源 id 去除跨磚重複，沿模型裁切輪廓裁切，投影後均為公尺。
import pc from 'polygon-clipping';
import { clipLine, inRing, polyArea } from './geom.js';
import { clipLineToRing } from '../shape-utils.js';

export function localLandscapes(raw, P, half, clipRing) {
  const edge = clipRing || [[-half,-half],[half,-half],[half,half],[-half,half]];
  const result = [];
  const project = ([lon,lat]) => P.fwd(lon,lat);
  for (const [id, pieces] of raw) {
    const props = { ...pieces[0].properties, id };
    const polygons = [];
    for (const {geometry:g} of pieces) {
      if (g.type === 'Point') {
        const point = project(g.coordinates);
        if (inRing(...point,edge)) result.push({...props,point});
        break;
      }
      if (g.type.endsWith('LineString')) {
        for (const line of g.type === 'LineString' ? [g.coordinates] : g.coordinates) {
          const path = line.map(project);
          const parts = clipRing ? clipLineToRing(path,clipRing) : clipLine(path,half);
          for (const pts of parts) if (pts.length > 1) result.push({...props,pts});
        }
      } else if (g.type.endsWith('Polygon')) {
        // 先在經緯度合併共邊，避免投影造成磚界裂縫。
        polygons.push(...(g.type === 'Polygon' ? [g.coordinates] : g.coordinates));
      }
    }
    if (!polygons.length) continue;
    try {
      const merged = polygons.length > 1 ? pc.union(...polygons) : polygons;
      const projected = merged.map(poly => poly.map(ring => ring.map(project)));
      for (const closed of pc.intersection(projected,[edge])) {
        const rings = closed.map(r => r.slice(0,-1));
        if (polyArea(rings) > 2) result.push({...props,rings});
      }
    } catch {
      // 單一自交幾何不應拖垮其他圖層，也不能以未裁切的範圍代替。
      result.skipped = (result.skipped || 0) + 1;
    }
  }
  return result;
}
