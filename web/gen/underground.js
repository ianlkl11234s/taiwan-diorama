// 象山站 R02。建物圖磚與舊象山包皆含被推估為地上三層的地下站體。
// 對照站體東西兩端與外框，避免刪除各自獨立的出入口及鄰棟。
import { bbox, inPoly } from './geom.js';

export function stationFootprint(projection, half) {
  const west = projection.fwd(121.56950, 25.03287);
  const east = projection.fwd(121.57052, 25.03287);
  if (Math.max(...west.map(Math.abs)) > half + 160) return () => false;
  return rings => {
    const [x0,y0,x1,y1] = bbox(rings);
    return Math.abs(x1-x0-144) < 5 && Math.abs(y1-y0-82) < 10 &&
      inPoly(...west, rings) && inPoly(...east, rings);
  };
}

export function isStationPOI(cat, name, lon, lat) {
  return cat === 'transit' && /^(捷運)?象山站?$/.test(name) &&
    Math.abs(lon-121.5700) < 0.0015 && Math.abs(lat-25.03285) < 0.0009;
}
