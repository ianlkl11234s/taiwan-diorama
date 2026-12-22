// 精選地點清單：首頁面板與 /places/ 舊連結共用。只含座標與名稱，不載入模型。
import { newPlaces } from './catalog.js';
import { locations } from './index.js';
import labels from './labels.json';
import { airportLimit } from './limits.js';

const sizeFor = (span) => Math.max(.8, Math.ceil(span / 100) / 10);
// 卡片空間有限：拿掉括號內的別名，完整名稱留在 name。
const shortName = (name) => name.replace(/[（(].*$/, '').replace(/ˍ/g, '');
export const featured = [];
const add = (id, name, category, span) => {
  const center = locations[id];
  if (!Array.isArray(center) || center.length !== 2) return;
  featured.push({ id, name, short: shortName(name), category, lon: center[0], lat: center[1], span,
    size: category === '機場' && span > 3000 ? airportLimit(...center) : sizeFor(span) });
};
for (const [id, place] of Object.entries(newPlaces)) add(id, place.name, place.kind === 'airfield' ? '機場' : '校園', place.span);
add('port', '高雄港', '港口', 900);
for (const [id, name] of Object.entries(labels)) add(id, name, '地標', id === 'penghu' ? 3000 : 1200);
