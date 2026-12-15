import { polyArea } from './gen/geom.js';

// 田園展示取景與配色，stage 僅表示藝術示意，不代表現地種植調查。
export const farmPresets = [
  { name: 'chishang', title: '池上金秋', lon: 121.212, lat: 23.097, size: 1.6, stage: 3 },
  { name: 'sanxing', title: '三星盛綠', lon: 121.672, lat: 24.676, size: 1.6, stage: 2 },
  { name: 'huwei', title: '虎尾田園', lon: 120.393, lat: 23.712, size: 1.6, stage: 0 },
  { name: 'annan', title: '安南魚塭', lon: 120.12068, lat: 23.0231, size: 1.6, stage: 0 },
];

// 只看已建好的模型，不為決定是否預載而額外抓圖磚。
export function farmLandscape(water, landuse, size, clipRing) {
  const extent = clipRing ? polyArea([clipRing]) : size*size;
  let ponds = 0, pondArea = 0, cropArea = 0;
  for (const w of water) {
    if (w.kind !== 'pond' || w.name || w.area < 350 || w.area > 20000) continue;
    ponds++;
    pondArea += w.area;
  }
  for (const l of landuse) if (l.k === 'farmland') cropArea += polyArea(l.rings);
  return (ponds >= 10 && pondArea >= extent*0.08) || cropArea >= extent*0.20;
}
