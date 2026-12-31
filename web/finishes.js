// 建物色系推估。既有判讀色、寺廟瓦頂、地標與 POI 著色仍由原本的材質優先處理。
import { BufferAttribute, Color } from 'three';
import { centroid, polyArea } from './gen/geom.js';
import { seed } from './vernacular.js';

// 美術色票以 sRGB 編輯；GPU 的 aFinish 與既有 vPaint、vRoof 都用線性亮度。
const colours = {
  cement: '#cbc8be', stone: '#b6b6ae', cream: '#e1cfab', buff: '#c9ab90', white: '#e6e3d8',
  brick: '#b4795f', salt: '#d4dcd4', glass: '#89aeb4', metal: '#b7c1c2', green: '#819b87',
  zinc: '#a8b0ac', blue: '#698fa0', tile: '#aa5940', felt: '#646365', slab: '#bbb7ac',
};
const paint = Object.fromEntries(Object.entries(colours).map(([key, hex]) => [key, new Color(hex)]));
const families = [
  ['stone', 'cement', 'white', 'cream'], ['cream', 'buff', 'white', 'cement'],
  ['buff', 'cream', 'cement', 'brick'], ['white', 'stone', 'cement', 'salt'],
];
function grade(key, palette, shade) {
  const {r, g, b} = paint[key], y = .2126*r + .7152*g + .0722*b;
  let c;
  if (palette === 'original') c = [1.12*r-.12*y, 1.12*g-.12*y, 1.12*b-.12*y];
  else if (palette === 'memory') {
    // 老相紙。保留暗處的褐色，壓低亮面和深色之間的對比。
    c = [.38*r + .52*y + .111, .35*g + .38*y + .071, .30*b + .26*y + .036];
  } else {
    c = [.72*r + .25*y + .031, .72*g + .25*y + .030, .72*b + .25*y + .029];
  }
  return c.map(v => Math.min(255, Math.max(0, Math.round(255 * v * shade))));
}

// POI 與用途優先。無用途欄的寬跨低樓、帷幕大樓只用量體推估，不更動圖資。
function occupancy(b) {
  if (b.kind === 'industrial' || b.kind === 'warehouse') return 2;
  if (b.poi === 'comm' || b.kind === 'office' || b.kind === 'commercial' || b.kind === 'retail') return 1;
  if (b.kind === 'residential' || b.kind === 'apartments' || b.t || b.school || b.poi || b.lm) return 0;
  if (b.h < 15 && polyArea(b.rings) > (b.h < 8 ? 700 : 2600)) return 2;
  return b.window === 4 || (b.window == null && b.h > 75) ? 1 : 0;
}

export function estimateFinish(b, { project, surf, palette }, rural) {
  const [x, y] = centroid(b.rings);
  // 同一地點重載、切換品質、建物順序改變都不會重抽。街廓約 140 × 155 公尺。
  const [lon, lat] = project.inv(x, y);
  const east = Math.round(lon * 100000), north = Math.round(lat * 100000);
  const block = seed(Math.floor(east / 140), Math.floor(north / 140), 23);
  const pick = seed(east, north, 24), cover = seed(east, north, 25), light = seed(east, north, 26);
  const {half, step, N, M, E, seaLevel} = surf;
  const index = (v) => Math.max(0, Math.min(N, Math.round((v + half) / step)));
  const z = (u, v) => E[index(-v) * M + index(u)];
  const hill = Math.hypot(z(x + 18, y) - z(x - 18, y), z(x, y + 18) - z(x, y - 18)) > 5;
  const coast = Number.isFinite(seaLevel) && z(x, y) < seaLevel + 26;
  const use = occupancy(b), family = families[Math.floor(4 * block)];
  let wall = family[Math.floor(4 * pick)];
  if (use === 2) wall = pick < .58 ? 'metal' : 'white';
  else if (use === 1 && b.h > 35) wall = 'glass';
  else if (b.h > 30 || b.school) wall = pick < .6 ? 'white' : 'stone';
  else if (coast && pick < .6) wall = 'salt';
  else if (hill && pick < .52) wall = 'stone';
  else if (rural && pick < .42) wall = 'buff';

  // 從上空觀看時，屋面的底灰和烤漆浪板也要服從同一街廓的冷暖。
  let roof = block < .25 ? 'stone' : block < .75 ? 'slab' : 'cement', sheet = false;
  if (b.low?.cover === 1) roof = 'felt';
  else if (b.low?.cover === 2 || b.t) roof = 'tile';
  else if (b.low || use === 2 || rural || b.h < 20 && cover < .24) {
    sheet = true;
    const k = .76 * seed(east, north, 27) + .24 * block;
    if (!b.low && hill && k < .32) roof = 'felt';
    else if (use !== 2 && k > .74) roof = 'tile';
    else roof = k < (coast || rural || use === 2 ? .42 : .23) ? 'blue' : 'zinc';
  } else if (cover > .77 && b.h < 38) roof = 'green';
  else if (b.h > 45) roof = 'metal';
  const shade = .83 + .24 * light + .08 * block;
  return {
    // 超高層商辦保留地標本身的日間色票，夜間採商業作息。
    use: ['101','85sky','folded'].includes(b.lm) ? 1 : use,
    block, sheet, wall: grade(wall, palette, shade),
    roof: grade(roof, palette, .77 + .34 * cover + .09 * block),
  };
}

// 每個三角面只需一個色值。第 4 byte 共用街廓種子、用途與鐵皮紋理。
// 不新增貼圖、draw call 或另一份幾何。模型換樓高時重新套用。
export function paintDistrict(geometry, buildings, context) {
  const { aBid, aShop, normal } = geometry.attributes;
  const previous = geometry.getAttribute('aFinish');
  const data = previous?.array || new Uint8Array(aBid.count * 4);
  const paints = buildings.map((b, i) => estimateFinish(b, context, context.finishes?.[i] < 0));
  for (let i = 0; i < aBid.count; i++) {
    const p = paints[aBid.getX(i)];
    if (!p) continue;
    const c = normal.getY(i) > .5 || aShop.getX(i) < -33.5 ? p.roof : p.wall;
    const j = i * 4;
    data[j] = c[0]; data[j+1] = c[1]; data[j+2] = c[2];
    data[j+3] = Math.floor(p.block * 32) + 32 * p.use + (p.sheet ? 128 : 0);
  }
  if (previous) previous.needsUpdate = true;
  else geometry.setAttribute('aFinish', new BufferAttribute(data, 4));
}
