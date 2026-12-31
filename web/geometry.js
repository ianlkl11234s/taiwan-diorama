// 幾何：高程取樣、頂面地形、四面剖面側牆、索引化 TypedArray 建物合併網格、代表性地標與橋梁、深淺水體、樹、AO 預烤與 2D 建物快速點選。
// 座標約定（全專案一致）：資料包是 x＝東、y＝北（公尺，原點在中心）。
// Three.js 世界：X＝東、Y＝上、Z＝南（所以 z = -y）。1 單位 = 1 km（S = 0.001）。
import { arcadeWall } from './arcade.js';
import { lowRoof } from './lowroof.js';
import { waterSupport } from './gen/worldcover.js';
import * as THREE from 'three';
import { tileRoof } from './landmark-roofs.js';
import { LANDMARK_BUILDERS, BRIDGE_BUILDERS, T101, hexToRgb01 } from './landmarks-geo.js';
import {
  ensureCCW, subdivideRing, offsetRing, distToRing, ptInRing, clipRingToRect,
} from './shape-utils.js';

export const S = 0.001;
export { T101 };
const WHITE = [1, 1, 1];

// ---------- 高程網格（資料包 height.f32） ----------
export class HeightGrid {
  constructor(meta, buf) {
    const h = meta.height;
    this.n = h.n; this.res = h.res_m; this.ext = h.extent_m;
    this.data = new Float32Array(buf);
    if (this.data.length !== this.n * this.n) throw new Error('height.f32 尺寸不符');
  }
  at(r, c) {
    r = Math.min(this.n - 1, Math.max(0, r)); c = Math.min(this.n - 1, Math.max(0, c));
    return this.data[r * this.n + c];
  }
  bicubic(x, y) {
    const col = (x + this.ext) / this.res, row = (this.ext - y) / this.res;
    const c0 = Math.floor(col), r0 = Math.floor(row);
    const fc = col - c0, fr = row - r0;
    const cr = (p0, p1, p2, p3, t) =>
      p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
    const rows = [];
    for (let k = -1; k <= 2; k++) {
      const r = r0 + k;
      rows.push(cr(this.at(r, c0 - 1), this.at(r, c0), this.at(r, c0 + 1), this.at(r, c0 + 2), fc));
    }
    return cr(rows[0], rows[1], rows[2], rows[3], fr);
  }
}

function hash2(i, j) {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}
export function fbm(x, y) {
  let v = 0, a = 0.5, f = 1;
  for (let o = 0; o < 4; o++) { v += a * (vnoise(x * f, y * f) - 0.5); f *= 2.03; a *= 0.5; }
  return v;
}

export function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function pointInPoly(x, y, rings) {
  if (!pointInRing(x, y, rings[0])) return false;
  for (let k = 1; k < rings.length; k++) if (pointInRing(x, y, rings[k])) return false;
  return true;
}

// ---------- 顯示用的表面網格 E（公尺，未誇大） ----------
export function buildSurface(grid, half, N, water, seaLevel = null, shore = null, roads = [], buildings = [], marine = []) {
  const M = N + 1, step = (2 * half) / N;
  const E = new Float32Array(M * M);
  const base = new Float32Array(M * M);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) base[i * M + j] = grid.bicubic(-half + j * step, half - i * step);
  for (let i = 0; i < M; i++) {
    for (let j = 0; j < M; j++) {
      const k = i * M + j;
      const x = -half + j * step, y = half - i * step;
      const gx = (base[i * M + Math.min(M - 1, j + 1)] - base[i * M + Math.max(0, j - 1)]) / (2 * step);
      const gy = (base[Math.min(M - 1, i + 1) * M + j] - base[Math.max(0, i - 1) * M + j]) / (2 * step);
      const slope = Math.hypot(gx, gy);
      const amp = Math.min(1, Math.max(0, (slope - 0.04) / 0.25)) * 2.2;
      E[k] = base[k] + amp * fbm(x / 35, y / 35) * 2;
    }
  }
  const waterLevels = [];
  const WL = new Float32Array(M * M).fill(NaN);
  const cv = document.createElement('canvas');
  cv.width = cv.height = M;
  const cg = cv.getContext('2d', { willReadFrequently: true });
  for (const w of water) {
    let lvl = w.level, bot = w.bottom;
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const [x, y] of w.rings[0]) { xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
    if (lvl === undefined) {
      lvl = Infinity;
      for (const [x, y] of w.rings[0]) lvl = Math.min(lvl, sampleE(E, half, N, x, y));
      lvl -= 0.3; bot = lvl - 1.2;
    }
    waterLevels.push(lvl);
    const j0 = Math.max(0, Math.floor((xmin + half) / step) - 1), j1 = Math.min(N, Math.ceil((xmax + half) / step) + 1);
    const i0 = Math.max(0, Math.floor((half - ymax) / step) - 1), i1 = Math.min(N, Math.ceil((half - ymin) / step) + 1);
    const bw = j1 - j0 + 1, bh = i1 - i0 + 1;
    cg.clearRect(j0, i0, bw, bh);
    cg.beginPath();
    for (const r of w.rings) r.forEach(([x, y], k) => { const px = (x + half) / step, py = (half - y) / step; k ? cg.lineTo(px, py) : cg.moveTo(px, py); });
    cg.fillStyle = cg.strokeStyle = '#fff';
    cg.fill('evenodd');
    // 小池以像素覆蓋率過渡到池底，避免整格下挖在池埂外圍產生階梯。
    const smallPond = w.kind === 'pond' && w.area <= 20000;
    cg.lineWidth = smallPond ? 0.65 : 1.5;
    cg.stroke();
    const img = cg.getImageData(j0, i0, bw, bh).data;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const alpha = img[((i - i0) * bw + (j - j0)) * 4 + 3];
      if (alpha < (smallPond ? 1 : 128)) continue;
      const k = i * M + j;
      // Keep a raised dry rim on shallow anonymous ponds. The same terrain
      // occludes the water triangles, including when the sea plane is active.
      if(shore && !w.name && (w.kind==='pond' || w.kind==='water') && Math.abs(lvl)<=5 && base[k]>-4){
        const support=waterSupport(shore,j/N,i/N);
        if(support!==null && support<.76){
          E[k]=Math.max(E[k],lvl+.22);
          continue;
        }
      }
      E[k] += Math.min(0, bot - E[k]) * (smallPond ? alpha / 255 : 1);
      if (alpha < 128) continue;
      WL[k] = Math.max(isNaN(WL[k]) ? -Infinity : WL[k], lvl);
    }
  }
  if (seaLevel !== null) for (let k = 0; k < M * M; k++) {
    if(E[k]>=seaLevel || WL[k]>=seaLevel)continue;
    if(shore && base[k]>-4 && !Number.isFinite(WL[k])){
      const support=waterSupport(shore,(k%M)/N,Math.floor(k/M)/N);
      if(support!==null && support<.74){
        E[k]=seaLevel+.32;
        continue;
      }
    }
    WL[k]=seaLevel;
  }
  const surface={ E, N, M, step, half, waterLevels, WL, seaLevel };
  tidalBanks(cg,water,roads,buildings,surface,shore,marine);
  return surface;
}

// Only the tidal plane can extend beyond the mapped polygon. Keep the
// original river outline as a seed and stop at dry banks and obstacles.
export function connectTidalMargin(E,WL,M,level,margin,shore) {
  const queue=new Int32Array(margin.length);
  let head=0,tail=0;
  for(let i=0;i<margin.length;i++){
    if((margin[i]===2 || margin[i]===3) && WL[i]===level){
      margin[i]=0;
      queue[tail++]=i;
    }
  }
  let added=0;
  while(head<tail){
    const i=queue[head++],c=i%M;
    for(const j of [i-M,i+M,c?i-1:-1,c<M-1?i+1:-1]){
      const outside=margin[j]===3;
      if(!outside && margin[j]!==1)continue;
      margin[j]=0;
      if(WL[j]===level){queue[tail++]=j;continue}
      if(Number.isFinite(WL[j]) || !(E[j]>=level && E[j]<=level+(outside?5:1.5)))continue;
      const u=(j%M)/(M-1),v=Math.floor(j/M)/(M-1);
      const col=Math.min(shore.n-1,Math.floor(u*shore.n)),row=Math.min(shore.n-1,Math.floor(v*shore.n));
      if(!shore.clear[row*shore.n+col] || waterSupport(shore,u,v)<.91)continue;
      added++;
      E[j]=level-.65;
      WL[j]=level;
      queue[tail++]=j;
    }
  }
  margin.fill(0);
  for(let i=0;i<tail;i++)margin[queue[i]]=1;
  return added;
}

function tidalBanks(cg,water,roads,buildings,surf,shore,marine) {
  const {E,WL,M,half,step,seaLevel}=surf;
  if(!shore?.recent || !shore.clear || seaLevel===null)return;
  const rivers=water.filter(w=>w.level===seaLevel && ['river','riverbank','tidal'].includes(w.kind));
  if(!rivers.length && !marine.length)return;
  const path=(points,closed)=>{
    for(const [i,[x,y]] of points.entries()){
      const u=(half+x)/step,v=(half-y)/step;
      if(i)cg.lineTo(u,v);else cg.moveTo(u,v);
    }
    if(closed)cg.closePath();
  };
  const shape=rings=>{
    cg.beginPath();
    for(const ring of rings)path(ring,true);
    cg.fill('evenodd');
  };
  cg.clearRect(0,0,M,M);
  cg.lineJoin='round';
  cg.lineWidth=80/step;
  // Blue marks only the seaward side of a closed OSM coastline.
  cg.fillStyle='#00f';
  for(const rings of marine)shape(rings);
  cg.strokeStyle='#800000';
  cg.fillStyle='#fff';
  for(const w of rivers){
    cg.beginPath();path(w.rings[0],true);cg.stroke();
  }
  for(const w of rivers)shape(w.rings);
  cg.fillStyle=cg.strokeStyle='#000';
  for(const w of rivers)for(const hole of w.rings.slice(1))shape([hole]);
  for(const w of water)if(!rivers.includes(w))shape(w.rings);
  for(const b of buildings)if(b.on===undefined && b.rings)shape(b.rings);
  for(const r of roads)if(!r.b){
    cg.beginPath();path(r.pts,false);
    cg.lineWidth=(r.w||4)/step+1;cg.stroke();
  }
  const data=cg.getImageData(0,0,M,M).data,margin=new Uint8Array(M*M);
  for(let i=0;i<margin.length;i++)if(data[i*4+3]>=128)margin[i]=data[i*4+1]>=128?2:data[i*4]>=120?1:data[i*4+2]>=128?3:0;
  connectTidalMargin(E,WL,M,seaLevel,margin,shore);
  surf.tidalMargin={n:M,cells:margin};
}

// depth 可為函式：山路與鄉間道路沒有人行道，下切會在約 2 公尺的格網上形成鋸齒深溝。
export function cutRoads(surf, mask, depth) {
  const { E, M, step, half, WL } = surf, W = mask.width, d = mask.data;
  const sea = surf.seaLevel;
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
    const x = -half + j * step, y = half - i * step;
    const px = Math.min(W - 1, Math.max(0, Math.round(((x + half) / (2 * half)) * W)));
    const py = Math.min(W - 1, Math.max(0, Math.round(((half - y) / (2 * half)) * W)));
    const r = d[(py * W + px) * 4] / 255;
    const k = Math.min(1, Math.max(0, (r - 0.62) / 0.3));
    if (k <= 0 || !isNaN(WL[i * M + j])) continue;
    const e0 = E[i * M + j];
    let e = e0 - (typeof depth === 'function' ? depth(x, y) : depth) * k;
    if (sea !== null && e0 > sea + 0.3) e = Math.max(e, sea + 0.3);
    E[i * M + j] = e;
  }
}

export function sampleE(E, half, N, x, y) {
  const M = N + 1, step = (2 * half) / N;
  const fj = Math.min(N - 1e-6, Math.max(0, (x + half) / step));
  const fi = Math.min(N - 1e-6, Math.max(0, (half - y) / step));
  const j = Math.floor(fj), i = Math.floor(fi), tx = fj - j, ty = fi - i;
  const a = E[i * M + j], b = E[i * M + j + 1], c = E[(i + 1) * M + j], d = E[(i + 1) * M + j + 1];
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

// 快速掃描線柵格化多邊形到 M×M 網格（< 2 ms）
function rasterizeRingMask(ring, half, N) {
  const M = N + 1, step = (2 * half) / N;
  const mask = new Uint8Array(M * M);
  const len = ring.length, xs = [];
  for (let i = 0; i < M; i++) {
    const y = half - i * step;
    xs.length = 0;
    for (let a = 0, b = len - 1; a < len; b = a++) {
      const y1 = ring[a][1], y2 = ring[b][1];
      if ((y1 > y) !== (y2 > y)) xs.push(ring[a][0] + ((y - y1) * (ring[b][0] - ring[a][0])) / (y2 - y1));
    }
    if (xs.length < 2) continue;
    xs.sort((u, v) => u - v);
    const row = i * M;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const j0 = Math.max(0, Math.ceil((xs[k] + half) / step));
      const j1 = Math.min(N, Math.floor((xs[k + 1] + half) / step));
      for (let j = j0; j <= j1; j++) mask[row + j] = 1;
    }
  }
  return mask;
}

// 雙線性取樣 3 分量向量屬性（供裁切邊界插值平滑法線）
function sampleVec3(arr, half, N, x, y) {
  const M = N + 1, step = (2 * half) / N;
  const fj = Math.min(N - 1e-6, Math.max(0, (x + half) / step));
  const fi = Math.min(N - 1e-6, Math.max(0, (half - y) / step));
  const j = Math.floor(fj), i = Math.floor(fi), tx = fj - j, ty = fi - i;
  const ka = (i * M + j) * 3, kb = ka + 3, kc = ((i + 1) * M + j) * 3, kd = kc + 3;
  const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
  const nx = arr[ka] * w00 + arr[kb] * w10 + arr[kc] * w01 + arr[kd] * w11;
  const ny = arr[ka + 1] * w00 + arr[kb + 1] * w10 + arr[kc + 1] * w01 + arr[kd + 1] * w11;
  const nz = arr[ka + 2] * w00 + arr[kb + 2] * w10 + arr[kc + 2] * w01 + arr[kd + 2] * w11;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

// ---------- 自適應三角網（RTIN，Martini 演算法；支援任意裁切邊界強制全解析無 T-junction） ----------
export function rtinIndex(E, M, maxErr, forceVerts = null, keepTri = null, splits = null) {
  const T = M - 1;
  if ((T & (T - 1)) !== 0) throw new Error(`RTIN 需要 2^k+1 個頂點，現在是 ${M}`);
  const numTri = T * T * 2 - 2, numParent = numTri - T * T;
  const coords = new Uint16Array(numTri * 4);
  for (let i = 0; i < numTri; i++) {
    let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) { bx = by = cx = T; } else { ax = ay = cy = T; }
    while ((id >>= 1) > 1) {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; }
      cx = mx; cy = my;
    }
    coords.set([ax, ay, bx, by], i * 4);
  }
  const err = new Float32Array(M * M);
  for (let i = numTri - 1; i >= 0; i--) {
    const k = i * 4, ax = coords[k], ay = coords[k + 1], bx = coords[k + 2], by = coords[k + 3];
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx;
    const mid = my * M + mx;
    const forced = forceVerts && (forceVerts[mid] || forceVerts[ay * M + ax] || forceVerts[by * M + bx] || forceVerts[cy * M + cx]);
    const e = (forced || mx === 0 || my === 0 || mx === T || my === T) ? Infinity : Math.abs((E[ay * M + ax] + E[by * M + bx]) / 2 - E[mid]);
    err[mid] = Math.max(err[mid], e);
    if (i < numParent) err[mid] = Math.max(err[mid], err[((ay + cy) >> 1) * M + ((ax + cx) >> 1)], err[((by + cy) >> 1) * M + ((bx + cx) >> 1)]);
  }
  const out = [];
  const tri = (ax, ay, bx, by, cx, cy) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && err[my * M + mx] > maxErr) {
      if (splits) splits[my * M + mx] = 1;
      tri(cx, cy, ax, ay, mx, my);
      tri(bx, by, cx, cy, mx, my);
    } else {
      if (keepTri && !keepTri(ax, ay, bx, by, cx, cy)) return;
      const a = ay * M + ax, b = by * M + bx, c = cy * M + cx;
      if ((by - ay) * (cx - ax) - (bx - ax) * (cy - ay) > 0) out.push(a, b, c); else out.push(a, c, b);
    }
  };
  tri(0, 0, T, T, T, 0);
  tri(T, T, 0, 0, 0, T);
  return new Uint32Array(out);
}

// 沿建模時保留的分割點找出實際畫出的三角面，避免簡化後的地形與原高程相差數十公分。
export function surfaceHeight(surf, x, y) {
  const { half, N, E, splits } = surf;
  if (!splits) return sampleE(E, half, N, x, y);
  const u = (x + half) * N / (2 * half), v = (half - y) * N / (2 * half), m = N + 1;
  let ax = 0, ay = 0, bx = N, by = N, cx = N, cy = 0;
  if (u < v) { ax = ay = N; bx = by = cx = 0; cy = N; }
  for (;;) {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    const a = (u - cx) * (ax - cx) + (v - cy) * (ay - cy);
    const b = (u - cx) * (bx - cx) + (v - cy) * (by - cy);
    const d = (ax - cx) ** 2 + (ay - cy) ** 2;
    if (d === 1 || !splits[my * m + mx]) {
      return (a * E[ay*m+ax] + b * E[by*m+bx] + (d-a-b) * E[cy*m+cx]) / d;
    }
    if (a >= b) { bx = ax; by = ay; ax = cx; ay = cy; }
    else { ax = bx; ay = by; bx = cx; by = cy; }
    cx = mx; cy = my;
  }
}

// 地形網格為了效能會併成大三角形，低角度的陽光下折面很明顯。法線改用原始高程逐像素取樣。
export function groundNormalTexture({ E, M, N, step }) {
  const data = new Uint16Array(M * M * 2), half = THREE.DataUtils.toHalfFloat, at = (i, j) => E[Math.min(N, Math.max(0, i)) * M + Math.min(N, Math.max(0, j))];
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
    const o = ((M - 1 - i) * M + j) * 2, x = (at(i, j - 1) - at(i, j + 1)) / (2 * step), z = (at(i - 1, j) - at(i + 1, j)) / (2 * step);
    data[o] = half(x); data[o + 1] = half(z);
  }
  const t = new THREE.DataTexture(data, M, M, THREE.RGFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
export function terrainGeometry(surf, maxErr = 0, clipRing = null) {
  const { E, N, M, step, half } = surf;
  const pos = new Float32Array(M * M * 3), elev = new Float32Array(M * M), slope = new Float32Array(M * M);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
    const k = i * M + j;
    pos[k * 3] = (-half + j * step) * S;
    pos[k * 3 + 1] = E[k] * S;
    pos[k * 3 + 2] = -(half - i * step) * S;
    elev[k] = E[k];
    const gx = (E[i * M + Math.min(N, j + 1)] - E[i * M + Math.max(0, j - 1)]) / (2 * step);
    const gy = (E[Math.min(N, i + 1) * M + j] - E[Math.max(0, i - 1) * M + j]) / (2 * step);
    slope[k] = Math.hypot(gx, gy);
  }
  const idx = new Uint32Array(N * N * 6);
  let p = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const a = i * M + j, b = a + 1, c = a + M, d = c + 1;
    idx[p++] = a; idx[p++] = c; idx[p++] = b;
    idx[p++] = b; idx[p++] = c; idx[p++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aElev', new THREE.BufferAttribute(elev, 1));
  g.setAttribute('aSlope', new THREE.BufferAttribute(slope, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();

  surf.splits = maxErr > 0 || clipRing?.length >= 3 ? new Uint8Array(M * M) : null;
  if (!clipRing || clipRing.length < 3) {
    if (maxErr > 0) g.setIndex(new THREE.BufferAttribute(rtinIndex(E, M, maxErr, surf.gradeVerts, null, surf.splits), 1));
    const ao = new THREE.DataTexture(new Uint8Array(M * M).fill(255), M, M, THREE.RedFormat, THREE.UnsignedByteType);
    ao.magFilter = ao.minFilter = THREE.LinearFilter;
    ao.needsUpdate = true;
    g.userData.aoTex = ao;
    return g;
  }

  // 任意輪廓精確幾何裁切（支援圓形／多邊形／凹曲線，無鋸齒、無 T-junction、可直接 3D 列印）
  const ring = ensureCCW(clipRing);
  const fullNor = g.attributes.normal.array;
  const inV = rasterizeRingMask(ring, half, N);
  const cellState = new Uint8Array(N * N); // 0=OUT 1=IN 2=EDGE
  const forceV = surf.gradeVerts ? new Uint8Array(surf.gradeVerts) : new Uint8Array(M * M);

  // 先依 4 角分類，再把輪廓邊界經過的網格都標為 EDGE（確保微小突角不漏掉）
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const s = inV[i * M + j] + inV[i * M + j + 1] + inV[(i + 1) * M + j] + inV[(i + 1) * M + j + 1];
    cellState[i * N + j] = s === 0 ? 0 : s === 4 ? 1 : 2;
  }
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length];
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
    const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    const j0 = Math.max(0, Math.floor((x0 + half) / step) - 1);
    const j1 = Math.min(N - 1, Math.ceil((x1 + half) / step) + 1);
    const i0 = Math.max(0, Math.floor((half - y1) / step) - 1);
    const i1 = Math.min(N - 1, Math.ceil((half - y0) / step) + 1);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      if (cellState[i * N + j] !== 2) {
        const cx0 = -half + j * step, cx1 = cx0 + step, cy1 = half - i * step, cy0 = cy1 - step;
        if (x1 >= cx0 && x0 <= cx1 && y1 >= cy0 && y0 <= cy1) cellState[i * N + j] = 2;
      }
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    if (cellState[i * N + j] === 2) {
      forceV[i * M + j] = forceV[i * M + j + 1] = forceV[(i + 1) * M + j] = forceV[(i + 1) * M + j + 1] = 1;
    }
  }

  // 內部三角形走 RTIN（零額外開銷）；邊界格全細分至 1×1 後由精確多邊形裁切接縫
  const rtin = rtinIndex(E, M, maxErr > 0 ? maxErr : 0.25, forceV, (ax, ay, bx, by, cx, cy) => {
    const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx);
    const minY = Math.min(ay, by, cy), maxY = Math.max(ay, by, cy);
    if (maxX - minX <= 1 && maxY - minY <= 1) {
      return cellState[minY * N + minX] === 1;
    }
    const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3;
    return inV[Math.round(my) * M + Math.round(mx)] === 1;
  }, surf.splits);

  // 邊界格（僅 ~1,000–1,600 格）做精確四邊形-多邊形交集並三角化
  const exPos = [], exNor = [], exElev = [], exSlope = [], exIdx = [];
  let nextV = M * M;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    if (cellState[i * N + j] !== 2) continue;
    const x0 = -half + j * step, x1 = x0 + step;
    const y1 = half - i * step, y0 = y1 - step;
    const poly = clipRingToRect(ring, x0, y0, x1, y1);
    if (poly.length < 3) continue;
    const contour = poly.map(([x, y]) => new THREE.Vector2(x, y));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    if (!tris.length) continue;
    const baseV = nextV;
    for (const [x, y] of poly) {
      const z = sampleE(E, half, N, x, y);
      const n3 = sampleVec3(fullNor, half, N, x, y);
      const sl = sampleE(slope, half, N, x, y);
      exPos.push(x * S, z * S, -y * S);
      exNor.push(n3[0], n3[1], n3[2]);
      exElev.push(z);
      exSlope.push(sl);
      nextV++;
    }
    for (let [a, b, c] of tris) {
      const A = poly[a], B = poly[b], C = poly[c];
      if ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) < 0) [b, c] = [c, b];
      exIdx.push(baseV + a, baseV + b, baseV + c);
    }
  }

  const totV = M * M + exElev.length;
  const fPos = new Float32Array(totV * 3); fPos.set(pos); fPos.set(exPos, M * M * 3);
  const fNor = new Float32Array(totV * 3); fNor.set(fullNor); fNor.set(exNor, M * M * 3);
  const fElev = new Float32Array(totV); fElev.set(elev); fElev.set(exElev, M * M);
  const fSlope = new Float32Array(totV); fSlope.set(slope); fSlope.set(exSlope, M * M);
  const fIdx = new Uint32Array(rtin.length + exIdx.length);
  fIdx.set(rtin); fIdx.set(exIdx, rtin.length);

  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
  cg.setAttribute('normal', new THREE.BufferAttribute(fNor, 3));
  cg.setAttribute('aElev', new THREE.BufferAttribute(fElev, 1));
  cg.setAttribute('aSlope', new THREE.BufferAttribute(fSlope, 1));
  cg.setIndex(new THREE.BufferAttribute(fIdx, 1));
  const ao = new THREE.DataTexture(new Uint8Array(M * M).fill(255), M, M, THREE.RedFormat, THREE.UnsignedByteType);
  ao.magFilter = ao.minFilter = THREE.LinearFilter;
  ao.needsUpdate = true;
  cg.userData.aoTex = ao;
  g.dispose();
  return cg;
}

// ---------- 剖面側牆（支援方形四面與任意圓形／多邊形／曲線雕塑側牆＋底面封蓋） ----------
export function wallGeometry(surf, exag, bottomY, clipRing = null) {
  const { E, N, M, step, half } = surf;
  if (!clipRing || clipRing.length < 3) {
    const sides = [
      ['south', (k) => [N, k], [0, 0, 1]],
      ['east', (k) => [N - k, N], [1, 0, 0]],
      ['north', (k) => [0, N - k], [0, 0, -1]],
      ['west', (k) => [k, 0], [-1, 0, 0]],
    ];
    const nV = 4 * M * 2;
    const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3);
    const aSurf = new Float32Array(nV), aU = new Float32Array(nV);
    const idx = [];
    let v = 0;
    sides.forEach(([, ij, n], s) => {
      const start = v;
      for (let k = 0; k < M; k++) {
        const [i, j] = ij(k);
        const x = (-half + j * step) * S, z = -(half - i * step) * S;
        const top = E[i * M + j] * S * exag;
        for (const y of [top, bottomY]) {
          pos.set([x, y, z], v * 3); nor.set(n, v * 3);
          aSurf[v] = top; aU[v] = s * 2 * half + k * step;
          v++;
        }
      }
      for (let k = 0; k < N; k++) {
        const t0 = start + k * 2, b0 = t0 + 1, t1 = t0 + 2, b1 = t0 + 3;
        idx.push(b0, b1, t1, b0, t1, t0);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aSurf', new THREE.BufferAttribute(aSurf, 1));
    g.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    g.setIndex(idx);
    return g;
  }

  // 任意輪廓雕塑側牆（依細分頂點緊貼地表高程；圓與曲線採平滑法線、銳角自動折面＋底面封蓋）
  const ring = subdivideRing(ensureCCW(clipRing), Math.min(4.0, step * 0.8));
  const n = ring.length;
  const edgeN = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    // 世界座標 (x, -y) 下 CCW 的外法線為 (dy, 0, dx)
    edgeN[i] = [dy / l, 0, dx / l];
  }
  const pos = [], nor = [], aSurf = [], aU = [], idx = [];
  let uAcc = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const en = edgeN[i], pn = edgeN[(i - 1 + n) % n], nn = edgeN[(i + 1) % n];
    const smoothA = en[0] * pn[0] + en[2] * pn[2] > 0.84;
    const smoothB = en[0] * nn[0] + en[2] * nn[2] > 0.84;
    const na = smoothA ? (() => { const sx = en[0] + pn[0], sz = en[2] + pn[2], l = Math.hypot(sx, sz) || 1; return [sx / l, 0, sz / l]; })() : en;
    const nb = smoothB ? (() => { const sx = en[0] + nn[0], sz = en[2] + nn[2], l = Math.hypot(sx, sz) || 1; return [sx / l, 0, sz / l]; })() : en;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // 沿任意曲線切開水體時，往內微偏移 0.6 格取水底高程，避免貼邊雙線性插值混入輪廓外陸地高程產生鋸齒
    const sampleRimE = (pt, n3) => {
      const ix = pt[0] - n3[0] * step * 0.6, iy = pt[1] + n3[2] * step * 0.6;
      const gj = Math.min(N, Math.max(0, Math.round((ix + half) / step)));
      const gi = Math.min(N, Math.max(0, Math.round((half - iy) / step)));
      return !isNaN(surf.WL[gi * M + gj]) ? sampleE(E, half, N, ix, iy) : sampleE(E, half, N, pt[0], pt[1]);
    };
    const topA = sampleRimE(a, na) * S * exag;
    const topB = sampleRimE(b, nb) * S * exag;
    const base = pos.length / 3;
    pos.push(
      a[0] * S, topA, -a[1] * S,
      a[0] * S, bottomY, -a[1] * S,
      b[0] * S, topB, -b[1] * S,
      b[0] * S, bottomY, -b[1] * S,
    );
    nor.push(...na, ...na, ...nb, ...nb);
    aSurf.push(topA, topA, topB, topB);
    aU.push(uAcc, uAcc, uAcc + segLen, uAcc + segLen);
    idx.push(base + 1, base + 3, base + 2, base + 1, base + 2, base);
    uAcc += segLen;
  }

  // 水密底蓋（浮動視角與未來 STL 3D 列印必備）
  const capRing = ensureCCW(clipRing);
  const capBase = pos.length / 3;
  const contour = capRing.map(([x, y]) => new THREE.Vector2(x, y));
  for (const [x, y] of capRing) {
    pos.push(x * S, bottomY, -y * S);
    nor.push(0, -1, 0);
    aSurf.push(bottomY + 0.35);
    aU.push(0);
  }
  for (let [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
    const A = capRing[a], B = capRing[b], C = capRing[c];
    // 朝下法線（從上方看順時針）
    if ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0) [b, c] = [c, b];
    idx.push(capBase + a, capBase + b, capBase + c);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aSurf', new THREE.Float32BufferAttribute(aSurf, 1));
  g.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1));
  g.setIndex(idx);
  return g;
}

// ---------- 剖面側牆上的水（支援方形與任意曲線剖面水牆） ----------
export function waterWallGeometry(surf, exag, clipRing = null) {
  const { E, N, M, step, half, WL } = surf;
  const pos = [], nor = [], dep = [], marine = [], idx = [];
  let any = false;

  if (!clipRing || clipRing.length < 3) {
    const sides = [
      [(k) => [N, k], [0, 0, 1]], [(k) => [N - k, N], [1, 0, 0]],
      [(k) => [0, N - k], [0, 0, -1]], [(k) => [k, 0], [-1, 0, 0]],
    ];
    sides.forEach(([ij, n]) => {
      const start = pos.length / 3;
      for (let k = 0; k < M; k++) {
        const [i, j] = ij(k), q = i * M + j;
        const x = (-half + j * step) * S + n[0] * 0.0006, z = -(half - i * step) * S + n[2] * 0.0006;
        const bot = E[q] * S * exag, wl = WL[q];
        const d = !isNaN(wl) && wl > E[q] ? wl - E[q] : 0;
        const top = d > 0 ? wl * S * exag : bot;
        if (top > bot) any = true;
        pos.push(x, top, z, x, bot, z); nor.push(...n, ...n);
        dep.push(0, d);
        const ocean = wl === surf.seaLevel ? 1 : 0;
        marine.push(ocean, ocean);
      }
      for (let k = 0; k < N; k++) { const t0 = start + k * 2, b0 = t0 + 1, t1 = t0 + 2, b1 = t0 + 3; idx.push(b0, b1, t1, b0, t1, t0); }
    });
  } else {
    const ring = subdivideRing(ensureCCW(clipRing), Math.min(4.0, step * 0.8));
    const n = ring.length;
    const sampleWL = (x, y) => {
      const j = Math.min(N, Math.max(0, Math.round((x + half) / step)));
      const i = Math.min(N, Math.max(0, Math.round((half - y) / step)));
      return WL[i * M + j];
    };
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      const nx = dy / l, nz = dx / l;
      const iax = a[0] - nx * step * 0.6, iay = a[1] + nz * step * 0.6;
      const ibx = b[0] - nx * step * 0.6, iby = b[1] + nz * step * 0.6;
      const wa = sampleWL(iax, iay), wb = sampleWL(ibx, iby);
      const ea = !isNaN(wa) ? sampleE(E, half, N, iax, iay) : sampleE(E, half, N, a[0], a[1]);
      const eb = !isNaN(wb) ? sampleE(E, half, N, ibx, iby) : sampleE(E, half, N, b[0], b[1]);
      const da = !isNaN(wa) && wa > ea ? wa - ea : 0;
      const db = !isNaN(wb) && wb > eb ? wb - eb : 0;
      if (da <= 0 && db <= 0) continue;
      any = true;
      const base = pos.length / 3;
      const ax = a[0] * S + nx * 0.0007, az = -a[1] * S + nz * 0.0007;
      const bx = b[0] * S + nx * 0.0007, bz = -b[1] * S + nz * 0.0007;
      const topA = (da > 0 ? wa : ea) * S * exag, botA = ea * S * exag;
      const topB = (db > 0 ? wb : eb) * S * exag, botB = eb * S * exag;
      pos.push(ax, topA, az, ax, botA, az, bx, topB, bz, bx, botB, bz);
      nor.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
      dep.push(0, da, 0, db);
      const ocean = wa === surf.seaLevel || wb === surf.seaLevel ? 1 : 0;
      marine.push(ocean, ocean, ocean, ocean);
      idx.push(base + 1, base + 3, base + 2, base + 1, base + 2, base);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
  if (surf.seaLevel !== null) g.setAttribute('aMarine', new THREE.Float32BufferAttribute(marine, 1));
  g.setIndex(idx);
  g.userData.any = any;
  return g;
}

// ---------- 任意輪廓雕塑底座與展示玻璃外殼（圓柱玻璃罩／多邊形／有機曲線） ----------
export function shapePrismGeometry(clipRing, padM, bottomY, topY, includeBottom = true) {
  const ring = offsetRing(ensureCCW(clipRing), padM);
  const n = ring.length;
  const pos = [], nor = [], idx = [];
  const edgeN = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    edgeN[i] = [dy / l, 0, dx / l];
  }
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const en = edgeN[i], pn = edgeN[(i - 1 + n) % n], nn = edgeN[(i + 1) % n];
    const smoothA = en[0] * pn[0] + en[2] * pn[2] > 0.84;
    const smoothB = en[0] * nn[0] + en[2] * nn[2] > 0.84;
    const na = smoothA ? (() => { const sx = en[0] + pn[0], sz = en[2] + pn[2], l = Math.hypot(sx, sz) || 1; return [sx / l, 0, sz / l]; })() : en;
    const nb = smoothB ? (() => { const sx = en[0] + nn[0], sz = en[2] + nn[2], l = Math.hypot(sx, sz) || 1; return [sx / l, 0, sz / l]; })() : en;
    const base = pos.length / 3;
    pos.push(
      a[0] * S, topY, -a[1] * S,
      a[0] * S, bottomY, -a[1] * S,
      b[0] * S, topY, -b[1] * S,
      b[0] * S, bottomY, -b[1] * S,
    );
    nor.push(...na, ...na, ...nb, ...nb);
    idx.push(base + 1, base + 3, base + 2, base + 1, base + 2, base);
  }
  const contour = ring.map(([x, y]) => new THREE.Vector2(x, y));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  // 頂面
  const topBase = pos.length / 3;
  for (const [x, y] of ring) { pos.push(x * S, topY, -y * S); nor.push(0, 1, 0); }
  for (let [a, b, c] of tris) {
    const A = ring[a], B = ring[b], C = ring[c];
    if ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) < 0) [b, c] = [c, b];
    idx.push(topBase + a, topBase + b, topBase + c);
  }
  // 底面
  if (includeBottom) {
    const botBase = pos.length / 3;
    for (const [x, y] of ring) { pos.push(x * S, bottomY, -y * S); nor.push(0, -1, 0); }
    for (let [a, b, c] of tris) {
      const A = ring[a], B = ring[b], C = ring[c];
      if ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0) [b, c] = [c, b];
      idx.push(botBase + a, botBase + b, botBase + c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

export function shapeEdgesGeometry(clipRing, padM, bottomY, topY) {
  const ring = offsetRing(ensureCCW(clipRing), padM);
  const n = ring.length;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], prev = ring[(i - 1 + n) % n];
    // 頂緣環與底緣環
    pts.push(a[0] * S, topY, -a[1] * S, b[0] * S, topY, -b[1] * S);
    pts.push(a[0] * S, bottomY, -a[1] * S, b[0] * S, bottomY, -b[1] * S);
    // 僅在銳角轉折處加垂直稜線（圓柱玻璃罩乾淨無雜亂豎線）
    const d1x = a[0] - prev[0], d1y = a[1] - prev[1], l1 = Math.hypot(d1x, d1y) || 1;
    const d2x = b[0] - a[0], d2y = b[1] - a[1], l2 = Math.hypot(d2x, d2y) || 1;
    if ((d1x * d2x + d1y * d2y) / (l1 * l2) < 0.84) {
      pts.push(a[0] * S, bottomY, -a[1] * S, a[0] * S, topY, -a[1] * S);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
}

// ---------- 索引化 TypedArray 建物合併網格（Phase 5 效能升級） ----------
// 每個四邊形只存 4 個頂點＋6 個索引（原本非索引 6 頂點），記憶體少 ~33%、大市區零 GC 卡頓。
// 頂點屬性：position(3)、normal(3)、aBid(1)、aH(1)、aBase(1)、aColor(3，地標原色，預設 1,1,1)。
export class Solids {
  constructor(initVerts = 32768) {
    this.vCap = initVerts;
    this.iCap = initVerts * 2;
    this.vLen = 0;
    this.iLen = 0;
    this.P = new Float32Array(this.vCap * 3);
    this.N = new Float32Array(this.vCap * 3);
    this.C = new Float32Array(this.vCap * 3);
    this.B = new Float32Array(this.vCap);
    this.H = new Float32Array(this.vCap);
    this.G = new Float32Array(this.vCap);
    this.I = new Uint32Array(this.iCap);
  }
  _growV(need) {
    if (this.vLen + need <= this.vCap) return;
    let cap = this.vCap;
    while (cap < this.vLen + need) cap *= 2;
    const grow = (a, stride) => { const b = new Float32Array(cap * stride); b.set(a.subarray(0, this.vLen * stride)); return b; };
    this.P = grow(this.P, 3); this.N = grow(this.N, 3); this.C = grow(this.C, 3);
    this.B = grow(this.B, 1); this.H = grow(this.H, 1); this.G = grow(this.G, 1);
    this.vCap = cap;
  }
  _growI(need) {
    if (this.iLen + need <= this.iCap) return;
    let cap = this.iCap;
    while (cap < this.iLen + need) cap *= 2;
    const b = new Uint32Array(cap); b.set(this.I.subarray(0, this.iLen));
    this.I = b; this.iCap = cap;
  }
  _pushVert(q, nx, ny, nz, bid, h, g, col) {
    const v = this.vLen++;
    const v3 = v * 3;
    this.P[v3] = q[0] * S; this.P[v3 + 1] = q[2] * S; this.P[v3 + 2] = -q[1] * S;
    this.N[v3] = nx; this.N[v3 + 1] = nz; this.N[v3 + 2] = -ny;
    this.C[v3] = col[0]; this.C[v3 + 1] = col[1]; this.C[v3 + 2] = col[2];
    this.B[v] = bid; this.H[v] = h; this.G[v] = g;
    return v;
  }
  tri(a, b, c, bid, h, g, col = WHITE) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L; ny /= L; nz /= L;
    this._growV(3); this._growI(3);
    const i0 = this._pushVert(a, nx, ny, nz, bid, h, g, col);
    const i1 = this._pushVert(b, nx, ny, nz, bid, h, g, col);
    const i2 = this._pushVert(c, nx, ny, nz, bid, h, g, col);
    this.I[this.iLen++] = i0; this.I[this.iLen++] = i1; this.I[this.iLen++] = i2;
  }
  quad(a, b, c, d, bid, h, g, col = WHITE) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L; ny /= L; nz /= L;
    this._growV(4); this._growI(6);
    const i0 = this._pushVert(a, nx, ny, nz, bid, h, g, col);
    const i1 = this._pushVert(b, nx, ny, nz, bid, h, g, col);
    const i2 = this._pushVert(c, nx, ny, nz, bid, h, g, col);
    const i3 = this._pushVert(d, nx, ny, nz, bid, h, g, col);
    this.I[this.iLen++] = i0; this.I[this.iLen++] = i1; this.I[this.iLen++] = i2;
    this.I[this.iLen++] = i0; this.I[this.iLen++] = i2; this.I[this.iLen++] = i3;
  }
  // 方形斷面的截頭錐
  frustum(cx, cy, ang, wb, wt, z0, z1, bid, h, g, bottom = false, col = WHITE) {
    const co = Math.cos(ang), si = Math.sin(ang);
    const sq = (w, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cx + (u * co - v * si) * w / 2, cy + (u * si + v * co) * w / 2, z]);
    const lo = sq(wb, z0), hi = sq(wt, z1);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(lo[i], lo[j], hi[j], hi[i], bid, h, g, col); }
    this.quad(hi[0], hi[1], hi[2], hi[3], bid, h, g, col);
    if (bottom) this.quad(lo[3], lo[2], lo[1], lo[0], bid, h, g, col);
  }
  // 任意旋轉矩形盒（地標用）
  boxRot(cx, cy, ang, L, W, z0, z1, bid, h, g, col = WHITE) {
    const co = Math.cos(ang), si = Math.sin(ang);
    const rect = (z) => [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2]]
      .map(([u, v]) => [cx + u * co - v * si, cy + u * si + v * co, z]);
    const lo = rect(z0), hi = rect(z1);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(lo[i], lo[j], hi[j], hi[i], bid, h, g, col); }
    this.quad(hi[0], hi[1], hi[2], hi[3], bid, h, g, col);
  }
  // 正 N 邊形柱／截頭錐（圓柱橋墩、中正紀念堂八角頂、高流六角塔用）
  ngonFrustum(cx, cy, ang, K, rb, rt, z0, z1, bid, h, g, col = WHITE) {
    const ring = (r, z) => Array.from({ length: K }, (_, k) => {
      const a = ang + (k / K) * Math.PI * 2;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a), z];
    });
    const lo = ring(rb, z0), hi = ring(rt, z1);
    for (let k = 0; k < K; k++) { const j = (k + 1) % K; this.quad(lo[k], lo[j], hi[j], hi[k], bid, h, g, col); }
    if (rb > 1e-3) for (let k = 1; k < K - 1; k++) this.tri(lo[0], lo[k + 1], lo[k], bid, h, g, col);
    if (rt > 1e-3) for (let k = 1; k < K - 1; k++) this.tri(hi[0], hi[k], hi[k + 1], bid, h, g, col);
  }
  // 球體（北藝中心巨球等）
  sphere(cx, cy, cz, r, nLon, nLat, bid, h, g, col = WHITE) {
    const rings = [];
    for (let j = 0; j <= nLat; j++) {
      const phi = -Math.PI / 2 + (j / nLat) * Math.PI;
      const rr = Math.cos(phi) * r, zz = cz + Math.sin(phi) * r;
      const pts = [];
      for (let i = 0; i < nLon; i++) {
        const th = (i / nLon) * Math.PI * 2;
        pts.push([cx + Math.cos(th) * rr, cy + Math.sin(th) * rr, zz]);
      }
      rings.push(pts);
    }
    for (let j = 0; j < nLat; j++) {
      for (let i = 0; i < nLon; i++) {
        const i1 = (i + 1) % nLon;
        this.quad(rings[j][i], rings[j][i1], rings[j + 1][i1], rings[j + 1][i], bid, h, g, col);
      }
    }
  }
  // 兩點間圓管（橋梁鋼索、吊索、拱橋斜撐用）
  tube(a, b, r, segs, bid, col = WHITE) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz);
    if (L < 0.05) return;
    const ux = dx / L, uy = dy / L, uz = dz / L;
    // 找垂直於 u 的兩正交基底 v, w
    let rx = Math.abs(uz) < 0.9 ? 0 : 1, ry = 0, rz = Math.abs(uz) < 0.9 ? 1 : 0;
    let vx = uy * rz - uz * ry, vy = uz * rx - ux * rz, vz = ux * ry - uy * rx;
    const vl = Math.hypot(vx, vy, vz) || 1;
    vx /= vl; vy /= vl; vz /= vl;
    const wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx;
    const lo = [], hi = [];
    for (let k = 0; k < segs; k++) {
      const th = (k / segs) * Math.PI * 2, cs = Math.cos(th) * r, sn = Math.sin(th) * r;
      const ox = vx * cs + wx * sn, oy = vy * cs + wy * sn, oz = vz * cs + wz * sn;
      lo.push([a[0] + ox, a[1] + oy, a[2] + oz]);
      hi.push([b[0] + ox, b[1] + oy, b[2] + oz]);
    }
    for (let k = 0; k < segs; k++) { const j = (k + 1) % segs; this.quad(lo[k], lo[j], hi[j], hi[k], bid, 0, 0, col); }
  }
  // 沿 3D 折線掃一個矩形斷面
  sweep(pts, w, t, bid, h, g, col = WHITE, top = h) {
    const n = pts.length;
    if (n < 2) return;
    const side = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
      return [-dy / L * w / 2, dx / L * w / 2];
    });
    const L = (i, z) => [pts[i][0] + side[i][0], pts[i][1] + side[i][1], z];
    const R = (i, z) => [pts[i][0] - side[i][0], pts[i][1] - side[i][1], z];
    for (let i = 0; i < n - 1; i++) {
      const t0 = pts[i][2], t1 = pts[i + 1][2], b0 = t0 - t, b1 = t1 - t;
      this.quad(R(i, t0), R(i + 1, t1), L(i + 1, t1), L(i, t0), bid, top, g, col);
      this.quad(L(i, b0), L(i + 1, b1), R(i + 1, b1), R(i, b0), bid, h, g, col);
      this.quad(L(i, b0), L(i, t0), L(i + 1, t1), L(i + 1, b1), bid, h, g, col);
      this.quad(R(i + 1, b1), R(i + 1, t1), R(i, t0), R(i, b0), bid, h, g, col);
    }
    const e = (i, rev) => { const q = [L(i, pts[i][2] - t), R(i, pts[i][2] - t), R(i, pts[i][2]), L(i, pts[i][2])]; if (rev) q.reverse(); this.quad(...q, bid, h, g, col); };
    e(0, false); e(n - 1, true);
  }
  geometry() {
    // 建造時容量倍增，完成後只保留有效頂點和索引，避免 subarray 長期引用整份預留空間。
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, this.vLen * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, this.vLen * 3), 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.C.slice(0, this.vLen * 3), 3));
    g.setAttribute('aBid', new THREE.BufferAttribute(this.B.slice(0, this.vLen), 1));
    g.setAttribute('aH', new THREE.BufferAttribute(this.H.slice(0, this.vLen), 1));
    g.setAttribute('aBase', new THREE.BufferAttribute(this.G.slice(0, this.vLen), 1));
    g.setIndex(new THREE.BufferAttribute(this.I.slice(0, this.iLen), 1));
    return g;
  }
}

// 廟宇屋頂：凹曲歇山屋面、起翹簷角與燕尾脊；深長的廟沿縱深分殿。形制依臺灣廟宇通例，非逐座查證。
const TEMPLE = { tile: [0.43, 0.098, 0.047], ridge: [0.055, 0.17, 0.15], trim: [0.62, 0.40, 0.13], gable: [0.62, 0.50, 0.36] };
function templeHall(sol, at, L, W, top, bid) {
  const o = Math.min(0.9, W * 0.08), rise = Math.min(5.2, Math.max(1.5, 0.34 * W)), hip = 0.42;
  const U = L / 2 + o, V = W / 2 + o, inset = Math.min(V * hip, L * 0.2), curl = Math.min(0.9, 0.05 * W + 0.2);
  const hu = (t) => U - inset * Math.min(1, t / hip), hv = (t) => V * (1 - t);
  const lift = (q, t) => curl * Math.max(0, (Math.abs(q) - 0.6) / 0.4) ** 2 * Math.max(0, 1 - t / hip);
  const z = (t) => top + rise * (0.62 * t + 0.38 * t * t);
  const T = [0, 0.2, hip, 0.7, 1], Q = [-1, -0.8, -0.6, 0.6, 0.8, 1];
  for (let i = 0; i < 4; i++) {
    const t0 = T[i], t1 = T[i + 1];
    for (let k = 0; k < 5; k++) {
      const a = Q[k], b = Q[k + 1];
      for (const f of [-1, 1]) sol.quad(at(-f * a * hu(t0), f * hv(t0), z(t0) + lift(a, t0)), at(-f * b * hu(t0), f * hv(t0), z(t0) + lift(b, t0)),
        at(-f * b * hu(t1), f * hv(t1), z(t1) + lift(b, t1)), at(-f * a * hu(t1), f * hv(t1), z(t1) + lift(a, t1)), bid, 0, top, TEMPLE.tile);
      if (i < 2) for (const f of [-1, 1]) sol.quad(at(f * hu(t0), f * a * hv(t0), z(t0) + lift(a, t0)), at(f * hu(t0), f * b * hv(t0), z(t0) + lift(b, t0)),
        at(f * hu(t1), f * b * hv(t1), z(t1) + lift(b, t1)), at(f * hu(t1), f * a * hv(t1), z(t1) + lift(a, t1)), bid, 0, top, TEMPLE.tile);
    }
  }
  const lr = hu(1);
  for (const f of [-1, 1]) {
    const g = (t, side) => at(f * lr, f * side * hv(t), z(t));
    sol.quad(g(hip, -1), g(hip, 1), g(0.7, 1), g(0.7, -1), bid, 0, top, TEMPLE.gable);
    sol.tri(g(0.7, -1), g(0.7, 1), at(f * lr, 0, z(1)), bid, 0, top, TEMPLE.gable);
    for (const v of [-1, 1]) sol.sweep([[1, 0.72], [0.7, 0.7], [hip, hip]].map(([t]) => at(f * (lr - 0.1), v * hv(t), z(t) + 0.3)).concat([[0.2], [0]].map(([t]) => at(f * hu(t), v * hv(t), z(t) + lift(1, t) + 0.3))), 0.3, 0.32, bid, 0, top, TEMPLE.ridge);
  }
  // 主脊：彩色脊身，兩端向上翹成燕尾。
  const line = (h) => Array.from({ length: 13 }, (_, k) => {
    const u = (k / 6 - 1) * (lr + 0.7), e = Math.max(0, (Math.abs(u) / (lr + 0.7) - 0.55) / 0.45);
    return at(u, 0, z(1) + h + Math.min(2.2, 0.1 * L + 0.4) * e * e);
  });
  sol.sweep(line(0.55), 0.42, 0.6, bid, 0, top, TEMPLE.trim);
  sol.sweep(line(0.78), 0.56, 0.24, bid, 0, top, TEMPLE.ridge);
}
function templeRoof(sol, b, bid, top) {
  const r = b.rect, co = Math.cos(r.ang), si = Math.sin(r.ang);
  const at = (u, v, z) => [r.cx + u * co - v * si, r.cy + u * si + v * co, z];
  // 佔地很大的廟多半是平頂大樓上立主殿與前殿，不會整片鋪滿瓦頂。
  if (r.L * r.W > 900) {
    const hall = (cv, L, W) => templeHall(sol, (u, v, z) => at(u, v + cv, z), L, W, top, bid);
    hall(r.W * 0.14, Math.min(34, r.L * 0.6), Math.min(20, r.W * 0.36));
    hall(-r.W * 0.26, Math.min(24, r.L * 0.4), Math.min(12, r.W * 0.2));
    return;
  }
  // 深長的平面：殿沿縱深排列，屋脊與正面平行；其餘沿短邊並列。
  const deep = r.L > r.W * 1.3 && r.W >= 9, span = deep ? r.L : r.W, wide = deep ? r.W : r.L;
  const n = Math.max(1, Math.min(4, Math.round(span / Math.max(11, Math.min(16, wide * 0.7))))), depth = span / n;
  for (let i = 0; i < n; i++) {
    const c = (i + 0.5) * depth - span / 2;
    templeHall(sol, deep ? (u, v, z) => at(c - v, u, z) : (u, v, z) => at(u, v + c, z), wide, depth, top, bid);
  }
  // 較高的殿身加一圈下簷。
  if (b.h > 8.5) {
    const z = top - b.h + 5.5, out = 1.5, H = [r.L / 2, r.W / 2], C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const inner = C.map(([x, y]) => at(x * H[0], y * H[1], z + 0.95)), outer = C.map(([x, y]) => at(x * (H[0] + out), y * (H[1] + out), z));
    const under = outer.map(([x, y, q]) => [x, y, q - 0.22]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      sol.quad(outer[i], outer[j], inner[j], inner[i], bid, 0, z, TEMPLE.tile);
      sol.quad(under[i], under[j], outer[j], outer[i], bid, 0, z, TEMPLE.trim);
      sol.quad(under[j], under[i], at(C[i][0] * H[0], C[i][1] * H[1], z - 0.22), at(C[j][0] * H[0], C[j][1] * H[1], z - 0.22), bid, 0, z, TEMPLE.gable);
    }
  }
}

// 計算單棟建物外接矩形（fallback：若資料包未帶 rect，現場計算 OBB 近似）
function ensureRect(b) {
  if (b.rect) return b.rect;
  const ring = b.rings[0];
  let best = null;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i], c = ring[(i + 1) % n];
    const ang = Math.atan2(c[1] - a[1], c[0] - a[0]);
    const co = Math.cos(-ang), si = Math.sin(-ang);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of ring) {
      const u = x * co - y * si, v = x * si + y * co;
      if (u < u0) u0 = u; if (u > u1) u1 = u;
      if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) {
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      const co2 = Math.cos(ang), si2 = Math.sin(ang);
      best = { area, cx: cu * co2 - cv * si2, cy: cu * si2 + cv * co2, L: u1 - u0, W: v1 - v0, ang };
    }
  }
  b.rect = best || { cx: ring[0][0], cy: ring[0][1], L: 20, W: 20, ang: 0 };
  if (b.rect.W > b.rect.L) { [b.rect.L, b.rect.W] = [b.rect.W, b.rect.L]; b.rect.ang += Math.PI / 2; }
  return b.rect;
}

// 非建物裝飾物（高架橋、地標橋梁、水塔）統一使用高 bid（>= 65000），避免被建物單色或 POI 貼圖覆蓋
const DECOR_BID_BASE = 65000;
const CARRIAGEWAY = -0.5;   // aH 標記：橋面行車道，微縮街景風格改用路面色

// 騎樓所在的牆以兩端座標比對，輪廓反向或裁切後仍找得到同一面。
const same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-6;
const onArcade = ({ p, q }, a, b) => (same(p, a) && same(q, b)) || (same(p, b) && same(q, a));
export function buildingGeometry(blds, surf, feats = { elevated: [], tanks: [], bridges: [] }) {
  const { E, N, half } = surf;
  const lim = half - 0.25;
  const estVerts = Math.max(32768, blds.length * 24);
  const sol = new Solids(estVerts);
  // tops 是最高點（含機房），roofZ 是屋面；水塔、設備與加蓋要站在屋面上。
  const tops = new Float32Array(blds.length), roofZ = new Float32Array(blds.length);
  const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] * r[i][1] - r[i][0] * r[j][1]); return a / 2; };

  blds.forEach((b, bid) => {
    const rings = b.rings.map((r) => r.map(([x, y]) => [Math.max(-lim, Math.min(lim, x)), Math.max(-lim, Math.min(lim, y))]));
    let gmin = Infinity, gsum = 0, cnt = 0;
    for (const [x, y] of rings[0]) { const g = sampleE(E, half, N, x, y); gmin = Math.min(gmin, g); gsum += g; cnt++; }
    let gmean = gsum / cnt, zb = gmin - 0.6, zt = gmean + b.h;
    if (b.min_h > 0) zb = gmean + b.min_h;
    if (b.on !== undefined) { gmean = roofZ[b.on]; zb = roofZ[b.on] - 0.2; zt = roofZ[b.on] + b.h; }
    tops[bid] = roofZ[bid] = zt;

    // 模組化代表性建築地標（台北 101、高雄 85、大巨蛋、中正紀念堂、陶朱隱園、國父紀念館、北藝、歌劇院、高流…）
    if (b.lm && LANDMARK_BUILDERS[b.lm]) {
      ensureRect(b);
      const accent = b.lm_color ? hexToRgb01(b.lm_color) : undefined;
      tops[bid] = roofZ[bid] = LANDMARK_BUILDERS[b.lm](sol, b, bid, gmin, gmean, accent);
      return;
    }

    const fixed = rings.map((r, k) => { const ccw = area(r) > 0; return (k === 0) === ccw ? r : [...r].reverse(); });
    const zw = b.low ? zt - b.low.low : zt;   // 斜屋頂的牆只到屋簷
    for (const r of fixed) {
      for (let i = 0; i < r.length; i++) {
        const [px, py] = r[i], [qx, qy] = r[(i + 1) % r.length];
        if (Math.hypot(qx - px, qy - py) < 1e-3) continue;
        if (b.arcade && r === fixed[0] && onArcade(b.arcade, r[i], r[(i + 1) % r.length])) { arcadeWall(sol, r[i], r[(i + 1) % r.length], zb, zt, b.arcade, bid, b.h, gmean); continue; }
        sol.quad([px, py, zb], [qx, qy, zb], [qx, qy, zw], [px, py, zw], bid, b.on !== undefined ? 0 : b.h, gmean, b.wall ? b.wall.map((v) => v - 2) : undefined);
      }
    }
    if (b.low) { lowRoof(sol, b.low, zt, bid, b.h, gmean); return; }
    const flatTint = b.tint ? b.tint.map((v) => v - 2) : undefined;
    if (b.hip) {   // 四坡瓦頂：屋面由判讀流程算好
      const { V, T } = b.hip; let top = 0;
      for (const p of V) top = Math.max(top, p[2]);
      for (let i = 0; i < T.length; i += 3) {
        let [p, q, r] = [V[T[i]], V[T[i + 1]], V[T[i + 2]]]; if ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 0) [q, r] = [r, q];
        sol.tri([p[0], p[1], zt + p[2]], [q[0], q[1], zt + q[2]], [r[0], r[1], zt + r[2]], bid, b.h, gmean, flatTint);
      }
      tops[bid] = zt + top; return;
    }
    const contour = fixed[0].map(([x, y]) => new THREE.Vector2(x, y));
    const holes = fixed.slice(1).map((r) => r.map(([x, y]) => new THREE.Vector2(x, y)));
    const all = contour.concat(...holes);
    // 低矮又帶中庭、或佔地很大的廟：整片鋪瓦頂，中庭留空；其餘照原本的殿宇屋頂。
    const tiled = b.t && b.rect && b.h <= 14 && (holes.length > 0 || Math.abs(area(fixed[0])) > 900);
    if (tiled) tileRoof(sol, b, bid, zt, gmean);
    else for (let [a, bb, c] of THREE.ShapeUtils.triangulateShape(contour, holes)) {
      const A = all[a], B = all[bb], C = all[c];
      if ((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) < 0) [bb, c] = [c, bb];
      sol.tri([all[a].x, all[a].y, zt], [all[bb].x, all[bb].y, zt], [all[c].x, all[c].y, zt], bid, b.h, gmean, flatTint);
    }
    if (b.t && b.rect && b.h <= 28 && b.rect.L * b.rect.W <= Math.abs(area(fixed[0])) * 1.45 &&
        pointInPoly(b.rect.cx,b.rect.cy,fixed)) templeRoof(sol, b, bid, zt);

    // 真實建築屋頂細節：中高樓（≥ 24 m、面積 ≥ 220 m²）補上電梯機房／空調核心＋超高樓屋頂冠架（固定雜湊，同地點每次一致）
    if (!b.t && !b.lm && b.on === undefined && b.h >= 24) {
      const a0 = Math.abs(area(fixed[0]));
      if (a0 >= 220) {
        const rr = ensureRect(b);
        const h1 = hash2(Math.round(rr.cx), Math.round(rr.cy));
        const h2 = hash2(Math.round(rr.cx) + 19, Math.round(rr.cy) - 31);
        const pL = Math.max(5.5, Math.min(22, rr.L * (0.28 + 0.14 * h1)));
        const pW = Math.max(4.5, Math.min(18, rr.W * (0.26 + 0.14 * h2)));
        // 確認機房中心及四周落在多邊形內（避免凹形中庭大樓把機房放進天井）
        const fits = (x,y,length,width) => {
          const c = Math.cos(rr.ang), s = Math.sin(rr.ang);
          for (const u of [-length/2,0,length/2]) for (const v of [-width/2,0,width/2]) {
            if (!pointInPoly(x+u*c-v*s,y+u*s+v*c,fixed)) return false;
          }
          return true;
        };
        if (fits(rr.cx,rr.cy,pL,pW)) {
          const pH = b.h >= 85 ? (5.0 + 3.2 * h1) : (3.0 + 2.4 * h1);
          sol.boxRot(rr.cx, rr.cy, rr.ang, pL, pW, zt - 0.15, zt + pH, bid, 0, zt);
          // 60 m 以上商辦再加一小組冷卻塔／空調機箱
          if (b.h >= 60 && rr.L >= 28 && rr.W >= 18) {
            const co = Math.cos(rr.ang), si = Math.sin(rr.ang);
            const ox = rr.cx + (pL * 0.42 + 2.8) * co, oy = rr.cy + (pL * 0.42 + 2.8) * si;
            if (fits(ox,oy,3.6,3.2)) {
              sol.boxRot(ox, oy, rr.ang, 3.6, 3.2, zt - 0.1, zt + 2.6, bid, 0, zt);
            }
          }
          tops[bid] = zt + pH;
        }
      }
    }
  });

  // 高架與橋梁（升級為帶兩側精細護欄＋圓柱橋墩的箱梁，呼應圖 3 弧形高架質感）
  const piers = [];
  let nid = DECOR_BID_BASE;
  const decks = (feats.elevated || []).map((e) => {
    const pts = e.pts.map(([x, y, hr]) => [x, y, sampleE(E, half, N, x, y) + hr]);
    {
      const n = pts.length, pre = new Float32Array(n), suf = new Float32Array(n);
      for (let i = 0; i < n; i++) pre[i] = Math.max(i ? pre[i - 1] : -Infinity, pts[i][2]);
      for (let i = n - 1; i >= 0; i--) suf[i] = Math.max(i < n - 1 ? suf[i + 1] : -Infinity, pts[i][2]);
      for (let i = 0; i < n; i++) pts[i][2] = Math.max(pts[i][2], Math.min(pre[i], suf[i]));
    }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), r = e.w / 2;
    return { e, pts, r, box: [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r] };
  });
  // 同向匝道匯入時，落在另一片車道上的護欄不畫；對向車道之間保留中央護欄。
  const onDeck = (own, [x, y, z], [ux, uy]) => decks.some((d) => {
    if (d === own || d.e.foot || x < d.box[0] || y < d.box[1] || x > d.box[2] || y > d.box[3]) return false;
    for (let i = 1; i < d.pts.length; i++) {
      const [ax, ay, az] = d.pts[i - 1], [bx, by, bz] = d.pts[i], dx = bx - ax, dy = by - ay;
      if (ux * dx + uy * dy < -0.7 * Math.hypot(dx, dy)) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) < d.r - 0.7 && Math.abs(az + (bz - az) * t - z) < 1.3) return true;
    }
    return false;
  });
  for (const deck of decks) {
    const { e, pts } = deck, bid = nid++;
    const w = e.foot ? Math.max(3.2, e.w) : e.w, t = e.foot ? 0.55 : 1.5;
    sol.sweep(pts, w, t, bid, 0, 0, WHITE, e.foot ? 0 : CARRIAGEWAY);
    // 細緻雙側護欄（車道高架高出橋面 1.0 m、寬 0.6 m）
    if ((e.foot || w >= 6) && pts.length >= 2) {
      const railOff = w / 2 - (e.foot ? 0.08 : 0.35), rail = e.foot ? [0.12, 1.1] : [0.55, 0.95];
      const side = pts.map((_, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
        return [-dy / L * railOff, dx / L * railOff];
      });
      for (const k of [1, -1]) {
        let run = [];
        const flush = () => { if (run.length > 1) sol.sweep(run, rail[0], rail[1], bid, 0, 0); run = []; };
        pts.forEach((p, i) => {
          const x = p[0] + k * side[i][0], y = p[1] + k * side[i][1];
          if (!e.foot && onDeck(deck, [x, y, p[2]], [side[i][1] / railOff, -side[i][0] / railOff])) flush(); else run.push([x, y, p[2] + rail[1]]);
        });
        flush();
      }
    }
    // 若此段 OSM 橋梁本身帶結構標記（arch/cable_stayed/truss）則自動加上結構
    if (e.structure && BRIDGE_BUILDERS[e.structure]) {
      const col = e.color ? hexToRgb01(e.color) : WHITE;
      BRIDGE_BUILDERS[e.structure](sol, pts, w, bid, col);
    }
    // 圓柱橋墩（8 邊圓柱，比方柱更有建築模型精緻感）
    const SP = e.foot ? 18 : 26, pr = e.foot ? 0.42 : 1.05;
    let acc = SP / 2;
    for (let i = 1; i < e.pts.length; i++) {
      const d = Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1]);
      acc += d;
      const [x, y] = e.pts[i], g = sampleE(E, half, N, x, y);
      if (acc >= SP && pts[i][2] - g > 2.5) {
        acc = 0;
        piers.push([x, y, pr]);
        sol.ngonFrustum(x, y, 0, 8, pr, pr * 0.92, g - 1.2, pts[i][2] - t + 0.05, bid, 0, g);
      }
    }
  }

  // 臺灣代表性橋梁地標（關渡大橋、大直橋、淡江大橋、社子大橋、西螺大橋…）
  for (const br of feats.bridges || []) {
    const fn = BRIDGE_BUILDERS[br.kind];
    if (!fn || !br.pts || br.pts.length < 2) continue;
    const bid = nid++;
    const col = br.color ? hexToRgb01(br.color) : WHITE;
    // 取橋面統一高程：取水面／橋岸最高值加上橋梁淨高
    const pts = br.pts.map(([x, y]) => {
      const g = sampleE(E, half, N, x, y);
      return [x, y, Math.max(g, br.water_z ?? 0) + (br.deck_h || 12)];
    });
    const maxZ = Math.max(...pts.map((p) => p[2]));
    for (const p of pts) p[2] = maxZ;
    // 橋面主梁＋圓柱橋墩＋特色橋梁上構（拱肋／斜張塔／桁架；aH 記 -2 供夜景投光）
    sol.sweep(pts, br.width || 18, 1.8, bid, -2, 0, WHITE, CARRIAGEWAY);
    const vStart = sol.vLen;
    fn(sol, pts, br.width || 18, bid, col);
    for (let vi = vStart; vi < sol.vLen; vi++) sol.H[vi] = -2;
    // 主跨支承橋墩
    const pierFracs = br.kind === 'guandu' ? [0.05, 0.31, 0.69, 0.95] : [0.15, 0.5, 0.85];
    const total = pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
    for (const f of pierFracs) {
      const idxP = Math.min(pts.length - 1, Math.round(f * (pts.length - 1)));
      const [px, py, pz] = pts[idxP];
      const g = sampleE(E, half, N, px, py);
      if (pz - g > 2) {
        piers.push([px, py, 2.6]);
        sol.ngonFrustum(px, py, 0, 10, 2.6, 2.2, g - 2.0, pz - 1.6, bid, 0, g);
      }
    }
    void total;
  }

  // 頂樓水塔（圓柱 10 邊或方形）
  for (const [x, y, rr, hh, host, square] of feats.tanks || []) {
    const bid = nid++, z0 = roofZ[host];
    if (square) { sol.frustum(x, y, 0.3, 2 * rr, 2 * rr, z0 - 0.1, z0 + hh, bid, 0, z0); continue; }
    // 不鏽鋼水塔：帶一點冷灰與深淺差，上面有淺錐頂。
    const k = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1, steel = k < 0.86 ? [0.40 + 0.16 * k, 0.43 + 0.16 * k, 0.455 + 0.16 * k] : [0.50, 0.48, 0.42];
    sol.ngonFrustum(x, y, 0, 10, rr, rr, z0 - 0.1, z0 + hh, bid, 0, z0, steel);
    sol.ngonFrustum(x, y, 0, 10, rr * 0.97, rr * 0.22, z0 + hh, z0 + hh + rr * 0.34, bid, 0, z0, steel.map((v) => v * 1.12));
  }

  const g = sol.geometry();
  g.userData.tops = tops;
  g.userData.roofZ = roofZ;
  g.userData.piers = piers;
  return g;
}

// 僅平滑送入 shader 的色彩水深。權重依公尺距離衰減，故 64 格水面網格隨
// 選框改變時，不會把同樣兩格誤當成同樣的實體距離。原 gridZ 的零值（乾格）
// 與超深樣本維持原值；這只在建造 geometry 時執行。
export function smoothWaterColourDepth(gridZ, pitch, step) {
  const raw = gridZ.slice();
  const radius = 120;
  const directions = [[0,-1],[0,1],[-1,0],[1,0]];
  const nearWeight = 2 * Math.exp(-((step / radius) ** 2));
  const farWeight = Math.exp(-(((2 * step) / radius) ** 2));
  for (let i = 0; i < pitch; i++) for (let j = 0; j < pitch; j++) {
    const k = i * pitch + j, d = raw[k];
    if (!d || d > 45) continue;
    let sum = 4 * d, weight = 4;
    for (const [di, dj] of directions) {
      const i1 = i + di, j1 = j + dj;
      if (i1 < 0 || i1 >= pitch || j1 < 0 || j1 >= pitch) continue;
      const d1 = raw[i1 * pitch + j1];
      if (!(d1 > 0)) continue;
      sum += nearWeight * d1; weight += nearWeight;
      const i2 = i + 2 * di, j2 = j + 2 * dj;
      if (i2 < 0 || i2 >= pitch || j2 < 0 || j2 >= pitch) continue;
      const d2 = raw[i2 * pitch + j2];
      if (d2 > 0) { sum += farWeight * d2; weight += farWeight; }
    }
    gridZ[k] = sum / weight;
  }
}

// ---------- 深淺與岸緣感知水體（支援圖 1 翡翠半透明漸層、圖 2 細白岸線、圖 4 深霧面樹脂） ----------
export function waterGeometry(water, surf, clipRing = null) {
  const { E, N, half } = surf;
  const P = [], D = [], SH = [];
  const ring = clipRing && clipRing.length >= 3 ? ensureCCW(clipRing) : null;
  // 與海岸的淺灘相同，內陸水也以實際水深淡出岸緣效果；不能把整片三角網
  // 固定當成岸邊，否則寬河與湖心會顯得不自然地發白。
  const shoreFactor = (depth) => Math.max(0, 1 - depth / 2.6);
  if (surf.seaLevel !== null) {
    // 海平面用 64×64 細分網格，並依任意輪廓精確裁切邊界格
    const G = 64, h = half - 0.5, step = (2 * h) / G, lvl = surf.seaLevel;
    const gridZ = new Float32Array((G + 1) * (G + 1));
    for (let i = 0; i <= G; i++) for (let j = 0; j <= G; j++) {
      const x = -h + j * step, y = h - i * step;
      gridZ[i * (G + 1) + j] = Math.max(0, lvl - sampleE(E, half, N, x, y));
    }
    // Filter only the depth used for surface colour. Dry samples never
    // contribute, so water coverage and the sampled seabed remain unchanged.
    smoothWaterColourDepth(gridZ, G + 1, step);
    const sh = shoreFactor;
    for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
      const x0 = -h + j * step, x1 = x0 + step, y0 = h - i * step, y1 = y0 - step;
      const d00 = gridZ[i * (G + 1) + j], d10 = gridZ[i * (G + 1) + j + 1];
      const d01 = gridZ[(i + 1) * (G + 1) + j], d11 = gridZ[(i + 1) * (G + 1) + j + 1];
      if (d00 <= 0 && d10 <= 0 && d01 <= 0 && d11 <= 0) continue;
      if (!ring) {
        P.push(x0 * S, lvl * S, -y0 * S, x0 * S, lvl * S, -y1 * S, x1 * S, lvl * S, -y0 * S);
        D.push(d00, d01, d10); SH.push(sh(d00), sh(d01), sh(d10));
        P.push(x1 * S, lvl * S, -y0 * S, x0 * S, lvl * S, -y1 * S, x1 * S, lvl * S, -y1 * S);
        D.push(d10, d01, d11); SH.push(sh(d10), sh(d01), sh(d11));
      } else {
        const cIn = (ptInRing(x0, y0, ring) ? 1 : 0) + (ptInRing(x1, y0, ring) ? 1 : 0) + (ptInRing(x0, y1, ring) ? 1 : 0) + (ptInRing(x1, y1, ring) ? 1 : 0);
        const nearEdge = distToRing((x0 + x1) * 0.5, (y0 + y1) * 0.5, ring) < step * 1.15;
        if (cIn === 4 && !nearEdge) {
          P.push(x0 * S, lvl * S, -y0 * S, x0 * S, lvl * S, -y1 * S, x1 * S, lvl * S, -y0 * S);
          D.push(d00, d01, d10); SH.push(sh(d00), sh(d01), sh(d10));
          P.push(x1 * S, lvl * S, -y0 * S, x0 * S, lvl * S, -y1 * S, x1 * S, lvl * S, -y1 * S);
          D.push(d10, d01, d11); SH.push(sh(d10), sh(d01), sh(d11));
        } else {
          const poly = clipRingToRect(ring, x0, y1, x1, y0);
          if (poly.length < 3) continue;
          const contour = poly.map(([x, y]) => new THREE.Vector2(x, y));
          for (let [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
            const A = poly[a], B = poly[b], C = poly[c];
            if ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) < 0) [b, c] = [c, b];
            for (const q of [poly[a], poly[b], poly[c]]) {
              const dep = Math.max(0, lvl - sampleE(E, half, N, q[0], q[1]));
              const onCut = distToRing(q[0], q[1], ring) < 3.0;
              P.push(q[0] * S, lvl * S, -q[1] * S);
              D.push(dep);
              SH.push(onCut ? 0 : sh(dep));
            }
          }
        }
      }
    }
  }

  const seaVertices = D.length;
  const lakeRanges=[];
  water.forEach((w, wi) => {
    if (surf.seaLevel !== null && Math.abs(surf.waterLevels[wi] - surf.seaLevel) < 0.05) return;
    const lvl = surf.waterLevels[wi];
    const first=D.length;
    const contour = w.rings[0].map(([x, y]) => new THREE.Vector2(x, y));
    const holes = w.rings.slice(1).map((r) => r.map(([x, y]) => new THREE.Vector2(x, y)));
    const all = contour.concat(...holes);
    const vertex = q => {
      const edge = ring ? distToRing(q.x, q.y, ring) < 3 : Math.abs(q.x) > half - 2 || Math.abs(q.y) > half - 2;
      const depth = Math.max(0, lvl - sampleE(E, half, N, q.x, q.y));
      P.push(q.x * S, lvl * S, -q.y * S);
      D.push(depth);
      SH.push(edge ? 0 : shoreFactor(depth));
    };
    // 耳切法的頂點都在岸邊。大水面額外採樣共用邊的中點，讓湖心也能讀到深度。
    const refine = w.kind !== 'pond' && w.area > 10000 && all.length < 3000;
    for (let [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, holes)) {
      const A = all[a], B = all[b], C = all[c];
      if ((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) < 0) [b, c] = [c, b];
      const u = all[b], v = all[c];
      if (refine) {
        const ab = A.clone().lerp(u, 0.5), bc = u.clone().lerp(v, 0.5), ca = v.clone().lerp(A, 0.5);
        [A,ab,ca, ab,u,bc, ca,bc,v, ab,bc,ca].forEach(vertex);
      } else [A,u,v].forEach(vertex);
    }
    if(w.area>=10000 && ['lake','reservoir','basin','river','water'].includes(w.kind)){
      lakeRanges.push([first,D.length]);
    }
  });

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(D, 1));
  g.setAttribute('aShore', new THREE.Float32BufferAttribute(SH, 1));
  if(lakeRanges.length){
    const lake=new Uint8Array(D.length);
    for(const [a,b] of lakeRanges)lake.fill(1,a,b);
    g.setAttribute('aInland',new THREE.BufferAttribute(lake,1));
  }
  g.userData.seaVertices = seaVertices;
  g.computeVertexNormals();
  return g;
}

// ---------- 2D 建物空間點選索引（毫秒級精準命中 bid，免跑全網格 3D Raycast） ----------
export class BuildingPicker {
  constructor(blds, cellM = 40) {
    this.blds = blds;
    this.cell = cellM;
    this.grid = new Map();
    this.centers = new Float32Array(blds.length * 2);
    this.box = new Float64Array(blds.length * 4);
    for (let i = 0; i < blds.length; i++) {
      const b = blds[i];
      if (b.on !== undefined || !b.rings?.[0]?.length) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, sx = 0, sy = 0;
      const r = b.rings[0];
      for (const [x, y] of r) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        sx += x; sy += y;
      }
      this.box.set([x0, y0, x1, y1], i * 4);
      this.centers[i * 2] = sx / r.length;
      this.centers[i * 2 + 1] = sy / r.length;
      const cx0 = Math.floor(x0 / cellM), cx1 = Math.floor(x1 / cellM);
      const cy0 = Math.floor(y0 / cellM), cy1 = Math.floor(y1 / cellM);
      for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) {
        const k = cx * 65536 + cy;
        let a = this.grid.get(k);
        if (!a) this.grid.set(k, (a = []));
        a.push(i);
      }
    }
  }
  // 先精確查落入 footprint，未中則找 maxDistM 內最近的一棟（點選超順手）
  pick(x, y, maxDistM = 35) {
    const cx = Math.floor(x / this.cell), cy = Math.floor(y / this.cell), { box, blds } = this;
    // A footprint is listed in every cell its box touches, so one cell is enough.
    let bestHit = -1, bestHitH = -1;
    for (const i of this.grid.get(cx * 65536 + cy) || []) {
      const o = i * 4;
      if (x < box[o] || x > box[o + 2] || y < box[o + 1] || y > box[o + 3] || blds[i].h <= bestHitH) continue;
      if (pointInPoly(x, y, blds[i].rings)) { bestHit = i; bestHitH = blds[i].h; }
    }
    if (bestHit >= 0 || !(maxDistM > 0)) return bestHit;
    let best = -1, bd2 = maxDistM * maxDistM;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of this.grid.get((cx + dx) * 65536 + cy + dy) || []) {
      const ddx = this.centers[i * 2] - x, ddy = this.centers[i * 2 + 1] - y;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < bd2) { bd2 = d2; best = i; }
    }
    return best;
  }
}

// ---------- AO 預烤（主執行緒快速掃描線 fallback，當 Worker 不可用時使用） ----------
export function bakeTerrainAO(surf, blds, exag, strength, geo) {
  const { E, N, M, step, half } = surf;
  const H = Float32Array.from(E);
  for (const b of blds) {
    if (b.on !== undefined || !b.rings?.[0]?.length) continue;
    const r = b.rings[0], len = r.length;
    if (len < 3) continue;
    const top = sampleE(E, half, N, r[0][0], r[0][1]) + b.h;
    let ymin = Infinity, ymax = -Infinity;
    for (let k = 0; k < len; k++) { const y = r[k][1]; if (y < ymin) ymin = y; if (y > ymax) ymax = y; }
    const i0 = Math.max(0, Math.ceil((half - ymax) / step)), i1 = Math.min(N, Math.floor((half - ymin) / step));
    const xs = [];
    for (let i = i0; i <= i1; i++) {
      const y = half - i * step;
      xs.length = 0;
      for (let a = 0, c = len - 1; a < len; c = a++) {
        const y1 = r[a][1], y2 = r[c][1];
        if ((y1 > y) !== (y2 > y)) xs.push(r[a][0] + ((y - y1) * (r[c][0] - r[a][0])) / (y2 - y1));
      }
      if (xs.length < 2) continue;
      xs.sort((u, v) => u - v);
      const row = i * M;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const j0 = Math.max(0, Math.ceil((xs[k] + half) / step)), j1 = Math.min(N, Math.floor((xs[k + 1] + half) / step));
        for (let j = j0; j <= j1; j++) if (top > H[row + j]) H[row + j] = top;
      }
    }
  }
  const dirs = [];
  for (let d = 0; d < 8; d++) dirs.push([Math.cos((d * Math.PI) / 4), Math.sin((d * Math.PI) / 4)]);
  const dists = [1, 2, 4, 7, 12, 20, 32];
  const tex = geo.userData.aoTex, col = tex.image.data;
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
    const k = i * M + j, h0 = E[k] * exag;
    let occ = 0;
    for (const [dx, dy] of dirs) {
      let best = 0;
      for (const d of dists) {
        const ii = Math.round(i + dy * d), jj = Math.round(j + dx * d);
        if (ii < 0 || jj < 0 || ii > N || jj > N) break;
        const dh = H[ii * M + jj] * exag - h0;
        if (dh > 0) best = Math.max(best, dh / Math.hypot(dh, d * step));
      }
      occ += best;
    }
    const ao = Math.max(0.25, 1 - strength * (occ / 8));
    col[(N - i) * M + j] = Math.round(ao * 255);
  }
  tex.needsUpdate = true;
}

// 資料把短橋的中段一律墊高 9 公尺，山路上十幾公尺的小橋會摺成尖塔。
// 兩端都落地、60 公尺以內的車行橋改用行車坡度限制拱起；人行天橋、長橋與接到高架的路段照原值。載入時套用一次，橋面、標線與車輛共用同一份高度。
export function deckRise(e) {
  const rise = e.pts.map((p) => p[2] || 0), last = rise.length - 1;
  if (e.foot || last < 1 || rise[0] > 0.5 || rise[last] > 0.5) return rise;
  const at = [0]; for (let i = 1; i <= last; i++) at.push(at[i - 1] + Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1]));
  return at[last] > 60 ? rise : rise.map((h, i) => Math.min(h, 0.3 + 0.08 * Math.min(at[i], at[last] - at[i])));
}
