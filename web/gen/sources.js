// 生成器的資料來源：只抓框內的圖磚（PMTiles 用 HTTP Range），全部是靜態檔，不需要後端。
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import coverURL from '../../data/worldcover.pmtiles?url';
import waterURL from '../../data/watercover.pmtiles?url';
import { COVER_Z, localCover, localWater } from './worldcover.js';
import landscapeURL from '../../data/landscape.pmtiles?url';
import transitURL from '../../data/transit.pmtiles?url';
import hikingURL from '../../data/hiking_trails.pmtiles?url';

import { base as SRC_BASE, files as SRC_FILES } from '../data-sources.json';   // 具名匯入：說明文字不進打包

// 各檔版本在 web/data-sources.json；開發模式可用 VITE_DIORAMA_DATA 改讀本機檔（正式建置不會帶這段）
const BASE = (import.meta.env.DEV && import.meta.env.VITE_DIORAMA_DATA) || SRC_BASE;
export const dataURL = (k) => new URL(SRC_FILES[k], new URL(BASE, self.location.href)).href;
export const DATA = {
  watercover: new URL(waterURL,self.location.href).href,
  worldcover: new URL(coverURL,self.location.href).href,
  landscape: new URL(landscapeURL, self.location.href).href,
  transit: new URL(transitURL, self.location.href).href,
  hiking: new URL(hikingURL, self.location.href).href,
  buildings: dataURL('buildings'),
  osm: dataURL('osm'),
  canopy: dataURL('canopy'),
  poi: SRC_FILES.poi ? dataURL('poi') : null,
  rail: SRC_FILES.rail ? dataURL('rail') : null,
  bathy: (z, x, y) => `https://tiles.itsmigu.com/bathy/${z}/${x}/${y}.png`,
};

// Cloudflare 靜態資產有時忽略 Range。僅隨站打包、檔名帶 hash 的步道、地景與衛星分類檔
// 允許保留完整回應（單檔小於 6 MB）再切片，其他大型圖磚仍嚴格要求 Range。
function bundledSource(url) {
  let file;
  return {
    getKey: () => url,
    async getBytes(offset, length, signal) {
      if (!file) {
        if ((url === DATA.worldcover || url === DATA.watercover) && AbortSignal.timeout && AbortSignal.any) {
          const deadline = AbortSignal.timeout(3000);
          signal = signal ? AbortSignal.any([signal,deadline]) : deadline;
        }
        const res = await fetch(url, { signal, headers: { Range: `bytes=${offset}-${offset + length - 1}` } });
        if (res.status === 206) return { data: await res.arrayBuffer() };
        if (res.status !== 200) throw new Error(`內附圖磚 HTTP ${res.status}`);
        if (Number(res.headers.get('content-length')) > 6*1024*1024) {
          await res.body?.cancel();
          throw new Error('內附圖磚超過整檔下載上限');
        }
        file = res.arrayBuffer().catch(error => { file=null; throw error; });
      }
      return { data: (await file).slice(offset, offset + length) };
    },
  };
}

const pm = {};
const getPM = (k) => (pm[k] ||= new PMTiles(['transit','hiking','landscape','worldcover','watercover'].includes(k) ? bundledSource(DATA[k]) : DATA[k]));

// 建包會同時讀多種圖層；每種圖層又可能跨多張圖磚。以一個共享隊列限制實際讀取，
// 避免多位使用者或大範圍模型同時把瀏覽器、電池和圖磚來源塞滿。
const smallDevice = globalThis.navigator?.deviceMemory <= 4 || globalThis.navigator?.hardwareConcurrency <= 4;
const MAX_TILE_REQUESTS = smallDevice ? 3 : 6;
let activeTileRequests = 0;
// 同一檔案的各張圖磚會等同一份 PMTiles 目錄。輪流取不同圖層，
// 讓每個來源的第一張能及早啟動，不提高同時傳輸上限。
const queues = new Map();
function drainTiles() {
  while (activeTileRequests < MAX_TILE_REQUESTS && queues.size) {
    const [source, queue] = queues.entries().next().value;
    queues.delete(source);
    const { work, resolve, reject } = queue.shift();
    if (queue.length) queues.set(source, queue);
    activeTileRequests++;
    Promise.resolve().then(work).then(resolve, reject).finally(() => {
      activeTileRequests--;
      drainTiles();
    });
  }
}
function limitTileRequest(source, work) {
  return new Promise((resolve, reject) => {
    if (!queues.size) queueMicrotask(drainTiles);
    if (!queues.has(source)) queues.set(source, []);
    queues.get(source).push({ work, resolve, reject });
  });
}

// 只快取帶版本（或 Vite hash）的靜態圖磚。其他來源只共用尚在傳輸中的請求，
// 以免把未版本化資料的更新藏在瀏覽器記憶體裡。
const immutableTileKeys = new Set(['transit','hiking','landscape','worldcover','watercover', ...Object.keys(SRC_FILES)]);
const MAX_COMPLETED_TILES = smallDevice ? 12 : 24;
const inFlightTiles = new Map();
const completedTiles = new Map();
const byteBudget = (smallDevice ? 4 : 12) * 1024 * 1024;
let cachedBytes = 0;
function tileBytes(tile) {
  return tile?.data?.byteLength || 0;
}
function rememberTile(key, value) {
  const bytes = tileBytes(value);
  if (bytes > byteBudget) return;
  cachedBytes -= tileBytes(completedTiles.get(key));
  completedTiles.delete(key);
  completedTiles.set(key, value);
  cachedBytes += bytes;
  while (completedTiles.size > MAX_COMPLETED_TILES || cachedBytes > byteBudget) {
    const oldest = completedTiles.keys().next().value;
    cachedBytes -= tileBytes(completedTiles.get(oldest));
    completedTiles.delete(oldest);
  }
}
function loadTile(key, work, cache = false, source = 'terrain') {
  if (cache && completedTiles.has(key)) {
    const value = completedTiles.get(key);
    // LRU：常用的相鄰圖磚在重建或切換圖層時不重抓。
    rememberTile(key, value);
    return Promise.resolve(value);
  }
  let task = inFlightTiles.get(key);
  if (!task) {
    task = limitTileRequest(source, work);
    inFlightTiles.set(key, task);
    task.then(
      (value) => {
        if (cache) rememberTile(key, value);
        if (inFlightTiles.get(key) === task) inFlightTiles.delete(key);
      },
      () => { if (inFlightTiles.get(key) === task) inFlightTiles.delete(key); },
    );
  }
  return task;
}
function getZxy(key, z, x, y) {
  return loadTile(`pm:${key}:${z}/${x}/${y}`, async () => {
    const tile = await timed(getPM(key).getZxy(z, x, y));
    if (tile?.data) stats.bytes += tile.data.byteLength;
    return tile;
  }, immutableTileKeys.has(key), key);
}

export const lon2x = (lon, z) => ((lon + 180) / 360) * 2 ** z;
export const lat2y = (lat, z) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;

export function tilesFor(bb, z) {
  const [w, s, e, n] = bb, out = [];
  for (let x = Math.floor(lon2x(w, z)); x <= Math.floor(lon2x(e, z)); x++)
    for (let y = Math.floor(lat2y(n, z)); y <= Math.floor(lat2y(s, z)); y++) out.push([x, y]);
  return out;
}

export class NetError extends Error {}

// 下載量統計（給「下載／計算分開計時」用）
export const stats = { bytes: 0, requests: 0, ms: 0 };
async function timed(p) {
  const t0 = performance.now();
  try { return await p; } finally { stats.ms += performance.now() - t0; stats.requests++; }
}

// 向量圖層：回傳 { layer: Map(id → [GeoJSON feature,…]) }（同一 id 可能在多張圖磚出現）
export async function readCover(bb,P,half,clipRing) {
  const tiles = new Map();
  await Promise.all(tilesFor(bb,COVER_Z).map(async ([x,y]) => {
    const tile = await getZxy('worldcover',COVER_Z,x,y).catch(() => null);
    if(tile?.data) tiles.set(x+'/'+y,new Uint8Array(tile.data));
  }));
  const cover=localCover(tiles,P,half,clipRing);
  if(cover?.cells.includes(80)){
    const water=new Map();
    await Promise.all(tilesFor(bb,COVER_Z).map(async ([x,y])=>{
      const tile=await getZxy('watercover',COVER_Z,x,y).catch(()=>null);
      if(tile?.data)water.set(x+'/'+y,new Uint8Array(tile.data));
    }));
    cover.water=localWater(water,P,half,clipRing);
  }
  return cover;
}

export async function readVector(key, layers, bb, z = 14) {
  const out = Object.fromEntries(layers.map((l) => [l, new Map()]));
  // 先各自解碼，再依圖磚固定順序合併：輸出順序和圖磚抵達先後無關（同一地點每次結果一樣）
  const per = await Promise.all(tilesFor(bb, z).map(async ([x, y]) => {
    const got = [];
    let r;
    try { r = await getZxy(key, z, x, y); } catch (e) { delete pm[key]; throw new NetError(`${key} 圖磚下載失敗：${e.message || e}`); }
    if (!r || !r.data) return got;
    const vt = new VectorTile(new Pbf(new Uint8Array(r.data)));
    for (const l of layers) {
      const L = vt.layers[l];
      if (!L) continue;
      for (let i = 0; i < L.length; i++) {
        const f = L.feature(i);
        got.push([l, f.id ?? `${x}/${y}/${i}`, f.toGeoJSON(x, y, z)]);
      }
    }
    return got;
  }));
  for (const got of per) for (const [l, id, g] of got) { let a = out[l].get(id); if (!a) out[l].set(id, (a = [])); a.push(g); }
  return out;
}

// 選用向量圖層（如尚未上 R2 的 poi_z14.pmtiles）：404 或讀不到時安靜回空 Map，不中斷建包
export async function readVectorOptional(key, layers, bb, z = 14) {
  const empty = Object.fromEntries(layers.map((l) => [l, new Map()]));
  if (!DATA[key]) return empty;
  try {
    return await readVector(key, layers, bb, z);
  } catch {
    return empty;
  }
}

async function decodePNG(buf) {
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  try {
    ctx.drawImage(bmp, 0, 0);
    return { w: bmp.width, h: bmp.height, rgba: ctx.getImageData(0, 0, bmp.width, bmp.height).data };
  } finally { bmp.close(); }
}

// 樹冠高：z14 灰階 PNG → Map("x/y" → Uint8Array 256²)；沒有圖磚＝無資料／無樹
export async function readCanopy(bb, z = 14) {
  const out = new Map();
  await Promise.all(tilesFor(bb, z).map(async ([x, y]) => {
    let r;
    try { r = await getZxy('canopy', z, x, y); } catch (e) { delete pm.canopy; throw new NetError(`樹冠圖磚下載失敗：${e.message || e}`); }
    if (!r || !r.data) return;
    const { w, rgba } = await decodePNG(r.data);
    const a = new Uint8Array(w * w);
    for (let i = 0; i < a.length; i++) a[i] = rgba[i * 4];
    out.set(`${x}/${y}`, a);
  }));
  return { z, tiles: out };
}

// 高程：terrarium z13；404（純海）退到 z12 父圖磚的對應象限；RGB(0,0,0)＝無資料（NaN）
async function fetchBathy(z, x, y) {
  try {
    // 不可共用 Response：body 只能讀一次。去重工作須包含完整解碼，才可安全分享結果。
    return await loadTile(`bathy:${z}/${x}/${y}`, async () => {
      const res = await timed(fetch(DATA.bathy(z, x, y)));
      if (res.status === 404) return null;
      if (!res.ok) throw new NetError(`高程圖磚 HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      stats.bytes += buf.byteLength;
      const { w, rgba } = await decodePNG(buf);
      const d = new Float32Array(w * w);
      for (let i = 0; i < d.length; i++) {
        const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
        d[i] = r === 0 && g === 0 && b === 0 ? NaN : r * 256 + g + b / 256 - 32768;
      }
      return { w, d };
    });
  } catch (e) {
    if (e instanceof NetError) throw e;
    throw new NetError(`高程圖磚下載失敗：${e.message || e}`);
  }
}
// scripts/build_guishan.py 產出的 1 角秒格網。只有整個選區都在範圍內才取用。
async function readIsland() {
  const res = await timed(fetch(new URL('./guishan.bin', import.meta.url)));
  if (!res.ok) throw new NetError('龜山島高程讀取失敗');
  const buf = await res.arrayBuffer();
  if (buf.byteLength !== 257 * 257 * 2) throw new NetError('龜山島高程尺寸不符');
  stats.bytes += buf.byteLength;
  return { island: new Int16Array(buf), coarse: false, missing: 0 };
}

// Use only complete island patches in frames without detailed local terrain.
// The header holds west and north in arcseconds and the grid dimensions.
async function readRelief([west,south,east,north]){
  const {data}=await loadTile('dem:island-relief',async()=>{
    const response=await timed(fetch(new URL('./island-relief.bin',import.meta.url)));
    if(!response.ok)throw new NetError('離島地形補片未載入');
    const data=await response.arrayBuffer();
    stats.bytes+=data.byteLength;
    return {data};
  },true);
  const view=new DataView(data);
  const count=view.getInt32(0,true);
  let i=4;
  for(let k=0;k<count;k++){
    const x=view.getInt32(i,true),y=view.getInt32(i+4,true);
    const w=view.getInt32(i+8,true),h=view.getInt32(i+12,true);
    i+=16;
    if(w<2 || h<2 || i+2*w*h>data.byteLength)return null;
    if(west*3600>x && east*3600<x+w-1 && north*3600<y && south*3600>y-h+1){
      return {x,y,w,h,z:new Int16Array(data,i,w*h)};
    }
    i+=2*w*h;
  }
  return null;
}

export async function readDEM(bb, z = 13) {
  const [west, south, east, north] = bb;
  if (west > 121 + 3292 / 3600 && east < 121 + 3548 / 3600 &&
      north < 25 - 436 / 3600 && south > 25 - 692 / 3600) {
    try { return await loadTile('dem:guishan', readIsland); }
    catch { /* 補片不可用時沿用原有高程圖磚 */ }
  }
  const tiles = new Map(), missing = [];
  await Promise.all(tilesFor(bb, z).map(async ([x, y]) => {
    const t = await fetchBathy(z, x, y);
    if (t) tiles.set(`${x}/${y}`, { ...t, z, ox: x, oy: y, scale: 1 });
    else missing.push([x, y]);
  }));
  // 父圖磚（z12）當作純海格的替代：取樣時座標換算到父圖磚
  await Promise.all(missing.map(async ([x, y]) => {
    const t = await fetchBathy(z - 1, x >> 1, y >> 1);
    if (t) tiles.set(`${x}/${y}`, { ...t, z: z - 1, ox: x >> 1, oy: y >> 1, scale: 0.5 });
  }));
  // 陸地像素幾乎全是整數公尺＝只有 GEBCO（20 m DTM 解出來帶小數）
  let land = 0, frac = 0;
  for (const t of tiles.values()) for (const v of t.d) if (v > 0) { land++; if (v !== Math.round(v)) frac++; }
  const coarse=land>200 && frac<.02*land;
  const relief=coarse ? await readRelief(bb).catch(()=>null) : null;
  return { z, tiles, missing:missing.length, land_px:land, coarse, relief };
}
// 在 (lon, lat) 取高程（雙線性；跨圖磚時逐點各自取）
export function sampleDEM(dem, lon, lat) {
  if (dem.island) {
    const x = (lon - 121) * 3600 - 3292, y = (25 - lat) * 3600 - 436;
    const c = Math.floor(x), r = Math.floor(y), u = x - c, v = y - r, i = r * 257 + c;
    const a = dem.island;
    return ((a[i] * (1-u) + a[i+1] * u) * (1-v) + (a[i+257] * (1-u) + a[i+258] * u) * v) / 10;
  }
  const z = dem.z, X = lon2x(lon, z) * 256 - 0.5, Y = lat2y(lat, z) * 256 - 0.5;
  const coarseTile = (ox, oy, fallback) => {
    // 粗圖磚以四個 z13 子格之一存放；跨父磚邊界時優先取已讀到的相鄰父磚。
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const t = dem.tiles.get(`${ox * 2 + dx}/${oy * 2 + dy}`);
      if (t?.scale === 0.5 && t.ox === ox && t.oy === oy) return t;
    }
    return fallback;
  };
  const coarsePixel = (fallback, gx, gy) => {
    const ox = Math.floor(gx / 256), oy = Math.floor(gy / 256);
    const t = coarseTile(ox, oy, fallback);
    const x = Math.min(255, Math.max(0, gx - t.ox * 256));
    const y = Math.min(255, Math.max(0, gy - t.oy * 256));
    return t.d[y * 256 + x];
  };
  const coarseBilinear = (t, x, y) => {
    // z13 像素中心映到 z12：((i + 0.5) / 2 - 0.5)，再以父像素中心雙線性取樣。
    const X = (x + 0.5) / 2 - 0.5, Y = (y + 0.5) / 2 - 0.5;
    const x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0;
    const a = coarsePixel(t, x0, y0), b = coarsePixel(t, x0 + 1, y0);
    const c = coarsePixel(t, x0, y0 + 1), d = coarsePixel(t, x0 + 1, y0 + 1);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
  const px = (ix, iy) => {
    const tx = Math.floor(ix / 256), ty = Math.floor(iy / 256);
    const t = dem.tiles.get(`${tx}/${ty}`);
    if (!t) return NaN;
    if (t.scale === 1) return t.d[(iy - ty * 256) * 256 + (ix - tx * 256)];
    return coarseBilinear(t, ix, iy);
  };
  const x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0;
  const a = px(x0, y0), b = px(x0 + 1, y0), c = px(x0, y0 + 1), d = px(x0 + 1, y0 + 1);
  const original=(a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+d*fx)*fy;
  if(!dem.relief)return original;
  const {x,y,w,h,z:heights}=dem.relief;
  const col=lon*3600-x,row=y-lat*3600;
  if(col<0 || row<0 || col>=w-1 || row>=h-1)return original;
  const j=Math.floor(col),i=Math.floor(row),u=col-j,v=row-i,k=i*w+j;
  const height=((heights[k]*(1-u)+heights[k+1]*u)*(1-v)+
    (heights[k+w]*(1-u)+heights[k+w+1]*u)*v)/10;
  // Preserve the regional seabed away from the shoreline.
  if(height>=0 || !Number.isFinite(original))return height;
  const blend=Math.min(1,Math.max(0,(-height-2)/22));
  return height+(Math.min(height*.55,original)-height)*blend;
}
