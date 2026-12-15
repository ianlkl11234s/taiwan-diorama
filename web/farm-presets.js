import { polyArea } from './gen/geom.js';

// 田園展示取景與配色，stage 僅表示藝術示意，不代表現地種植調查。
export const farmPresets = [
  { name: 'chishang', title: '池上金秋', lon: 121.212, lat: 23.097, size: 1.6, stage: 3 },
  { name: 'sanxing', title: '三星盛綠', lon: 121.672, lat: 24.676, size: 1.6, stage: 2 },
  { name: 'huwei', title: '虎尾田園', lon: 120.393, lat: 23.712, size: 1.6, stage: 0 },
  { name: 'annan', title: '安南魚塭', lon: 120.12068, lat: 23.0231, size: 1.6, stage: 0 },
];

// 只看已建好的模型，不為決定是否預載而額外抓圖磚。
export function farmLandscape(water, landuse, size, clipRing, cover, plainArea=0) {
  const extent = clipRing ? polyArea([clipRing]) : size*size;
  if (!(extent>0)) return false;
  if (plainArea>extent*.10) return true;
  let ponds = 0, pondArea = 0, cropArea = 0;
  for (const w of water) {
    if (w.kind !== 'pond' || w.name || w.area < 350 || w.area > 20000) continue;
    ponds++;
    pondArea += w.area;
  }
  for (const l of landuse) if (l.k === 'farmland') cropArea += polyArea(l.rings);
  // Water-rich lowlands without individual OSM pond boundaries. This only
  // requests the optional evidence layer, it never changes the flood fill.
  if (cover?.valid && cover.valid*cover.step**2 > extent*.8) {
    // Satellite crop cover may request FTW, but never serves as a field polygon.
    if (cover.samples.reduce((a,v)=>a+(v===40),0)>cover.valid*.16 &&
        cover.cells.reduce((a,v)=>a+(v===40),0)>cover.valid*.25) return true;
    const mapped = water.reduce((a,w)=>a+polyArea(w.rings),0);
    if (mapped < extent*.4 && cover.samples.reduce((a,v)=>a+(v===80),0) > cover.valid*.65) return true;
  }
  // Count density uses the clipped area. Require multiple independent ponds
  // even in a small circular cutout.
  const minimum=Math.max(4,Math.min(10,Math.ceil(extent/180000)));
  return (ponds >= minimum && pondArea >= extent*0.08) || cropArea >= extent*0.20;
}
