// 幾何：高程取樣、頂面地形、四面剖面側牆、建物、樹、水面、AO 預烤。
// 座標約定（全專案一致）：資料包是 x＝東、y＝北（公尺，原點在中心）。
// Three.js 世界：X＝東、Y＝上、Z＝南（所以 z = -y）。1 單位 = 1 km（S = 0.001）。
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const S = 0.001;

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
  // Catmull-Rom 雙三次上採樣（列由北到南）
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

// ---------- 程序化細節噪聲（只加在坡地，平地市區趨近 0） ----------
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

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function pointInPoly(x, y, rings) {
  if (!pointInRing(x, y, rings[0])) return false;
  for (let k = 1; k < rings.length; k++) if (pointInRing(x, y, rings[k])) return false;
  return true;
}

// ---------- 顯示用的表面網格 E（公尺，未誇大） ----------
// N 段 → (N+1)² 個頂點；E[i*(N+1)+j]，i 由北到南、j 由西到東。
export function buildSurface(grid, half, N, water, seaLevel = null) {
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
      const amp = Math.min(1, Math.max(0, (slope - 0.04) / 0.25)) * 2.2; // 平地 0、陡坡約 ±2 m
      E[k] = base[k] + amp * fbm(x / 35, y / 35) * 2;
    }
  }
  // 水面：資料包有水位（level）與池底（bottom）就用；沒有（舊資料包）就用邊界最低地面 −0.3 m、底再低 1.2 m。
  // 多邊形內的頂點壓到池底。用 canvas 逐塊點陣化（大河的多邊形上千個頂點，逐點判斷會卡住）。
  // WL：每個頂點的水位（沒水＝NaN），給剖面側牆畫水下那一截；海（seaLevel）以下的頂點也算有水。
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
    cg.lineWidth = 1.5; cg.stroke();   // 外擴半格：切到方框邊上的頂點（只蓋到一半）也算在水裡，側牆才畫得出水
    const img = cg.getImageData(j0, i0, bw, bh).data;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      if (img[((i - i0) * bw + (j - j0)) * 4 + 3] < 128) continue;
      const k = i * M + j;
      E[k] = Math.min(E[k], bot);
      WL[k] = Math.max(isNaN(WL[k]) ? -Infinity : WL[k], lvl);
    }
  }
  if (seaLevel !== null) for (let k = 0; k < M * M; k++) if (E[k] < seaLevel && !(WL[k] >= seaLevel)) WL[k] = seaLevel;
  return { E, N, M, step, half, waterLevels, WL, seaLevel };
}

// 道路下切：車道（遮罩 R≥0.8）比街廓低 depth 公尺，邊緣依遮罩反鋸齒自然成斜坡（路緣）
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
    let e = e0 - depth * k;
    if (sea !== null && e0 > sea + 0.3) e = Math.max(e, sea + 0.3);   // 海邊的路不要切到海平面以下
    E[i * M + j] = e;
  }
}

// 在表面網格上雙線性取樣（與三角網格一致到次公尺）
export function sampleE(E, half, N, x, y) {
  const M = N + 1, step = (2 * half) / N;
  const fj = Math.min(N - 1e-6, Math.max(0, (x + half) / step));
  const fi = Math.min(N - 1e-6, Math.max(0, (half - y) / step));
  const j = Math.floor(fj), i = Math.floor(fi), tx = fj - j, ty = fi - i;
  const a = E[i * M + j], b = E[i * M + j + 1], c = E[(i + 1) * M + j], d = E[(i + 1) * M + j + 1];
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

// ---------- 頂面地形 ----------
// ---------- 自適應三角網（RTIN，Martini 演算法） ----------
// 規則網格在平地上有大量用不到的小三角形；小三角形在高解析度螢幕上很貴（像素著色以 2×2 為單位、MSAA 再乘上去）。
// 依高程誤差把網格合併成大小不一的直角三角形：平地合成大塊，路面下切、坡度轉折、水岸保留原解析度。
// 頂點仍是原網格的頂點（只換 index），所以高程、坡度、法線都沿用原網格算的值；外框一圈強制全解析度，和側牆不會有縫。
// 網格邊長必須是 2^k（頂點 2^k+1）。
export function rtinIndex(E, M, maxErr) {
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
  // 每個頂點的誤差：拿掉它時高程差多少（子三角形的誤差往上傳）；外框頂點設成無限大＝一定保留
  const err = new Float32Array(M * M);
  for (let i = numTri - 1; i >= 0; i--) {
    const k = i * 4, ax = coords[k], ay = coords[k + 1], bx = coords[k + 2], by = coords[k + 3];
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx;
    const mid = my * M + mx;
    const e = (mx === 0 || my === 0 || mx === T || my === T) ? Infinity : Math.abs((E[ay * M + ax] + E[by * M + bx]) / 2 - E[mid]);
    err[mid] = Math.max(err[mid], e);
    if (i < numParent) err[mid] = Math.max(err[mid], err[((ay + cy) >> 1) * M + ((ax + cx) >> 1)], err[((by + cy) >> 1) * M + ((bx + cx) >> 1)]);
  }
  const out = [];
  const tri = (ax, ay, bx, by, cx, cy) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && err[my * M + mx] > maxErr) {
      tri(cx, cy, ax, ay, mx, my);
      tri(bx, by, cx, cy, mx, my);
    } else {
      // x＝欄 j（東）、y＝列 i（往南，世界 z 增加）；保持逆時針朝上
      const a = ay * M + ax, b = by * M + bx, c = cy * M + cx;
      if ((by - ay) * (cx - ax) - (bx - ax) * (cy - ay) > 0) out.push(a, b, c); else out.push(a, c, b);
    }
  };
  tri(0, 0, T, T, T, 0);
  tri(T, T, 0, 0, 0, T);
  return new Uint32Array(out);
}

export function terrainGeometry(surf, maxErr = 0) {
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
    // 北在 -z：a(西北) b(東北) c(西南) d(東南)，逆時針朝上
    idx[p++] = a; idx[p++] = c; idx[p++] = b;
    idx[p++] = b; idx[p++] = c; idx[p++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aElev', new THREE.BufferAttribute(elev, 1));
  g.setAttribute('aSlope', new THREE.BufferAttribute(slope, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();   // 法線用完整網格算（細節保留在法線上），再換成自適應的 index
  if (maxErr > 0) g.setIndex(new THREE.BufferAttribute(rtinIndex(E, M, maxErr), 1));
  // 環境遮蔽存成貼圖（每個網格點一個像素），不放在頂點色：三角形變大以後，建物腳下的暗部才不會被抹掉
  const ao = new THREE.DataTexture(new Uint8Array(M * M).fill(255), M, M, THREE.RedFormat, THREE.UnsignedByteType);
  ao.magFilter = ao.minFilter = THREE.LinearFilter;
  ao.needsUpdate = true;
  g.userData.aoTex = ao;
  return g;
}

// ---------- 四面剖面側牆 ----------
// 上緣直接取表面網格邊界那一排（與頂面共用同一批高程），下緣到 bottomY（世界單位，不隨誇大）。
// 每面一條帶狀網格；aSurf＝該欄地表的世界 y（給地層著色用），aU＝沿周長的公尺數。
export function wallGeometry(surf, exag, bottomY) {
  const { E, N, M, step, half } = surf;
  const sides = [
    // [名稱, 取第 k 個邊界頂點的 (i,j), 外法線]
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
      // 從外面看逆時針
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

// ---------- 剖面側牆上的水（水下那一截看得到） ----------
// 每面一條帶：下緣＝地表（河床、海床），上緣＝水位；沒水的地方上下緣相同（零高度，不會畫出東西）。往外推一點點免得和牆面打架。
export function waterWallGeometry(surf, exag) {
  const { E, N, M, step, half, WL } = surf;
  const sides = [
    [(k) => [N, k], [0, 0, 1]], [(k) => [N - k, N], [1, 0, 0]],
    [(k) => [0, N - k], [0, 0, -1]], [(k) => [k, 0], [-1, 0, 0]],
  ];
  const pos = [], nor = [], idx = [];
  let any = false;
  sides.forEach(([ij, n]) => {
    const start = pos.length / 3;
    for (let k = 0; k < M; k++) {
      const [i, j] = ij(k), q = i * M + j;
      const x = (-half + j * step) * S + n[0] * 0.0006, z = -(half - i * step) * S + n[2] * 0.0006;
      const bot = E[q] * S * exag, wl = WL[q];
      const top = !isNaN(wl) && wl > E[q] ? wl * S * exag : bot;
      if (top > bot) any = true;
      pos.push(x, top, z, x, bot, z); nor.push(...n, ...n);
    }
    for (let k = 0; k < N; k++) { const t0 = start + k * 2, b0 = t0 + 1, t1 = t0 + 2, b1 = t0 + 3; idx.push(b0, b1, t1, b0, t1, t0); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.userData.any = any;
  return g;
}

// ---------- 建物與其他實體（全部合成一個 mesh、同一個材質） ----------
// 每個頂點帶 aBid（建物編號，窗格亂數用）、aH（建物高，0＝不開窗）、aBase（窗格起算的地面高）。
// 內容：一般建物擠出、頂樓加蓋（on＝疊在父建物屋頂）、101 竹節造型、廟宇燕尾屋頂、高架橋面＋橋墩、頂樓水塔。
// 座標在這裡一律用「公尺、x 東 y 北 z 上」，push 時才轉成 Three.js（x, z, -y）× S。
class Solids {
  constructor() { this.P = []; this.N = []; this.B = []; this.H = []; this.G = []; }
  tri(a, b, c, bid, h, g) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    // 公尺座標下的法線（x 東、y 北、z 上）→ Three.js (x, z, -y)
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L; ny /= L; nz /= L;
    for (const q of [a, b, c]) {
      this.P.push(q[0] * S, q[2] * S, -q[1] * S);
      this.N.push(nx, nz, -ny);
      this.B.push(bid); this.H.push(h); this.G.push(g);
    }
  }
  // 逆時針（從外面看）四邊形
  quad(a, b, c, d, bid, h, g) { this.tri(a, b, c, bid, h, g); this.tri(a, c, d, bid, h, g); }
  // 方形斷面的截頭錐：中心 (cx,cy)、角度 ang、底寬 wb、頂寬 wt、z0→z1，含頂蓋與（可選）底蓋
  frustum(cx, cy, ang, wb, wt, z0, z1, bid, h, g, bottom = false) {
    const co = Math.cos(ang), si = Math.sin(ang);
    const sq = (w, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cx + (u * co - v * si) * w / 2, cy + (u * si + v * co) * w / 2, z]);
    const lo = sq(wb, z0), hi = sq(wt, z1);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(lo[i], lo[j], hi[j], hi[i], bid, h, g); }
    this.quad(hi[0], hi[1], hi[2], hi[3], bid, h, g);
    if (bottom) this.quad(lo[3], lo[2], lo[1], lo[0], bid, h, g);
  }
  // 沿 3D 折線掃一個矩形斷面（寬 w、厚 t，頂面在折線高度）；用在高架橋面與燕尾屋脊
  sweep(pts, w, t, bid, h, g) {
    const n = pts.length;
    const side = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
      return [-dy / L * w / 2, dx / L * w / 2];
    });
    const L = (i, z) => [pts[i][0] + side[i][0], pts[i][1] + side[i][1], z];
    const R = (i, z) => [pts[i][0] - side[i][0], pts[i][1] - side[i][1], z];
    for (let i = 0; i < n - 1; i++) {
      const t0 = pts[i][2], t1 = pts[i + 1][2], b0 = t0 - t, b1 = t1 - t;
      this.quad(R(i, t0), R(i + 1, t1), L(i + 1, t1), L(i, t0), bid, h, g);       // 頂
      this.quad(L(i, b0), L(i + 1, b1), R(i + 1, b1), R(i, b0), bid, h, g);       // 底
      this.quad(L(i, b0), L(i, t0), L(i + 1, t1), L(i + 1, b1), bid, h, g);       // 左側
      this.quad(R(i + 1, b1), R(i + 1, t1), R(i, t0), R(i, b0), bid, h, g);       // 右側
    }
    const e = (i, rev) => { const q = [L(i, pts[i][2] - t), R(i, pts[i][2] - t), R(i, pts[i][2]), L(i, pts[i][2])]; if (rev) q.reverse(); this.quad(...q, bid, h, g); };
    e(0, false); e(n - 1, true);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('aBid', new THREE.Float32BufferAttribute(this.B, 1));
    g.setAttribute('aH', new THREE.Float32BufferAttribute(this.H, 1));
    g.setAttribute('aBase', new THREE.Float32BufferAttribute(this.G, 1));
    return g;
  }
}

// 台北 101 竹節造型（推估比例，見 DECISIONS）：以塔樓最小外接矩形短邊 w0 為基準
//   （OSM 塔樓 part 約 88 m 見方，含外圍平台，所以實際量體取 0.86w0 起算）
//   基座 0–100 m 由 0.86w0 收到 0.66w0；8 節斗狀 100–372 m，每節 34 m、由 0.58w0 外張到 0.71w0；
//   頂部兩段 372–410、410–449 m 逐段收窄；尖塔 449–508 m。
export const T101 = { base: 100, module: 34, modules: 8, crown: [410, 449], spire: 508 };
function tower101(sol, b, bid, gmin, gmean) {
  const r = b.rect, w0 = Math.min(r.W, r.L), z = (m) => gmean + m;
  const ang = r.ang, cx = r.cx, cy = r.cy;
  sol.frustum(cx, cy, ang, 0.86 * w0, 0.66 * w0, gmin - 0.6, z(T101.base), bid, b.h, gmean);
  for (let i = 0; i < T101.modules; i++) {
    const z0 = T101.base + i * T101.module;
    sol.frustum(cx, cy, ang, 0.58 * w0, 0.71 * w0, z(z0), z(z0 + T101.module), bid, b.h, gmean, true);
  }
  const top8 = T101.base + T101.modules * T101.module;
  sol.frustum(cx, cy, ang, 0.52 * w0, 0.45 * w0, z(top8), z(T101.crown[0]), bid, b.h, gmean, true);
  sol.frustum(cx, cy, ang, 0.38 * w0, 0.30 * w0, z(T101.crown[0]), z(T101.crown[1]), bid, b.h, gmean, true);
  sol.frustum(cx, cy, ang, 0.07 * w0, 0.02 * w0, z(T101.crown[1]), z(T101.spire), bid, 0, gmean);
}

// 廟宇屋頂：在建物頂上加歇山式的四坡屋面（出簷 0.6 m）＋兩端起翹的燕尾屋脊
function templeRoof(sol, b, bid, top) {
  const r = b.rect, L = r.L, W = r.W, co = Math.cos(r.ang), si = Math.sin(r.ang);
  const at = (u, v, z) => [r.cx + u * co - v * si, r.cy + u * si + v * co, z];
  const o = 0.6, rise = Math.max(1.5, 0.32 * W), lr = L * 0.32;
  const e = [at(-L / 2 - o, -W / 2 - o, top), at(L / 2 + o, -W / 2 - o, top), at(L / 2 + o, W / 2 + o, top), at(-L / 2 - o, W / 2 + o, top)];
  const ra = at(-lr, 0, top + rise), rb = at(lr, 0, top + rise);
  sol.quad(e[0], e[1], rb, ra, bid, 0, top);      // 前坡
  sol.quad(e[2], e[3], ra, rb, bid, 0, top);      // 後坡
  sol.tri(e[1], e[2], rb, bid, 0, top);            // 兩端
  sol.tri(e[3], e[0], ra, bid, 0, top);
  // 燕尾：屋脊延伸到兩端並往上翹
  const ridge = [];
  const ext = L / 2 + o * 0.6, curl = Math.max(0.9, 0.18 * W);
  for (let k = 0; k <= 12; k++) {
    const u = -ext + (2 * ext * k) / 12;
    const t = Math.max(0, (Math.abs(u) - lr) / (ext - lr));
    ridge.push(at(u, 0, top + rise + 0.35 + curl * t * t));
  }
  sol.sweep(ridge, Math.max(0.35, 0.05 * W), Math.max(0.5, 0.06 * W), bid, 0, top);
}

export function buildingGeometry(blds, surf, feats = { elevated: [], tanks: [] }) {
  const { E, N, half } = surf;
  const lim = half - 0.25;
  const sol = new Solids();
  const tops = new Float32Array(blds.length);
  const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] * r[i][1] - r[i][0] * r[j][1]); return a / 2; };
  blds.forEach((b, bid) => {
    const rings = b.rings.map((r) => r.map(([x, y]) => [Math.max(-lim, Math.min(lim, x)), Math.max(-lim, Math.min(lim, y))]));
    let gmin = Infinity, gsum = 0, cnt = 0;
    for (const [x, y] of rings[0]) { const g = sampleE(E, half, N, x, y); gmin = Math.min(gmin, g); gsum += g; cnt++; }
    let gmean = gsum / cnt, zb = gmin - 0.6, zt = gmean + b.h;
    if (b.on !== undefined) { gmean = tops[b.on]; zb = tops[b.on] - 0.2; zt = tops[b.on] + b.h; }
    tops[bid] = zt;
    if (b.lm === '101') { tower101(sol, b, bid, gmin, gmean); tops[bid] = gmean + T101.spire; return; }
    const fixed = rings.map((r, k) => { const ccw = area(r) > 0; return (k === 0) === ccw ? r : [...r].reverse(); });
    for (const r of fixed) {
      for (let i = 0; i < r.length; i++) {
        const [px, py] = r[i], [qx, qy] = r[(i + 1) % r.length];
        if (Math.hypot(qx - px, qy - py) < 1e-3) continue;
        sol.quad([px, py, zb], [qx, qy, zb], [qx, qy, zt], [px, py, zt], bid, b.on !== undefined ? 0 : b.h, gmean);
      }
    }
    const contour = fixed[0].map(([x, y]) => new THREE.Vector2(x, y));
    const holes = fixed.slice(1).map((r) => r.map(([x, y]) => new THREE.Vector2(x, y)));
    const all = contour.concat(...holes);
    for (let [a, bb, c] of THREE.ShapeUtils.triangulateShape(contour, holes)) {
      const A = all[a], B = all[bb], C = all[c];
      if ((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) < 0) [bb, c] = [c, bb];
      sol.tri([all[a].x, all[a].y, zt], [all[bb].x, all[bb].y, zt], [all[c].x, all[c].y, zt], bid, b.h, gmean);
    }
    if (b.t && b.rect) templeRoof(sol, b, bid, zt);
  });

  // 高架：橋面（車道厚 1.6 m、步道厚 0.8 m；步道寬至少 4.5 m）＋橋墩（離地 > 2.5 m 才放）
  let nid = blds.length;
  for (const e of feats.elevated) {
    const bid = nid++;
    const pts = e.pts.map(([x, y, hr]) => [x, y, sampleE(E, half, N, x, y) + hr]);
    // 橋面不跟著谷底往下掉：像倒水一樣把凹處填平到兩側較低的那一邊（跨谷、跨河的橋面變成平的；坡道不受影響）
    {
      const n = pts.length, pre = new Float32Array(n), suf = new Float32Array(n);
      for (let i = 0; i < n; i++) pre[i] = Math.max(i ? pre[i - 1] : -Infinity, pts[i][2]);
      for (let i = n - 1; i >= 0; i--) suf[i] = Math.max(i < n - 1 ? suf[i + 1] : -Infinity, pts[i][2]);
      for (let i = 0; i < n; i++) pts[i][2] = Math.max(pts[i][2], Math.min(pre[i], suf[i]));
    }
    const w = e.foot ? Math.max(4.5, e.w) : e.w, t = e.foot ? 0.8 : 1.6;
    sol.sweep(pts, w, t, bid, 0, 0);
    const SP = e.foot ? 18 : 24, ps = e.foot ? 0.7 : 2.0;
    let acc = SP / 2;
    for (let i = 1; i < e.pts.length; i++) {
      const d = Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1]);
      acc += d;
      const [x, y] = e.pts[i], g = sampleE(E, half, N, x, y);
      if (acc >= SP && pts[i][2] - g > 2.5) {
        acc = 0;
        const dx = e.pts[i][0] - e.pts[i - 1][0], dy = e.pts[i][1] - e.pts[i - 1][1];
        sol.frustum(x, y, Math.atan2(dy, dx), ps, ps, g - 0.8, pts[i][2] - t + 0.05, bid, 0, g);
      }
    }
  }
  // 頂樓水塔：圓柱（10 邊）或方形，放在所在建物（或加蓋）的屋頂
  for (const [x, y, rr, hh, host, square] of feats.tanks) {
    const bid = nid++, z0 = tops[host];
    if (square) { sol.frustum(x, y, 0.3, 2 * rr, 2 * rr, z0 - 0.1, z0 + hh, bid, 0, z0); continue; }
    const K = 10, ring = (z) => Array.from({ length: K }, (_, k) => [x + rr * Math.cos((k / K) * 6.2832), y + rr * Math.sin((k / K) * 6.2832), z]);
    const lo = ring(z0 - 0.1), hi = ring(z0 + hh);
    for (let k = 0; k < K; k++) { const j = (k + 1) % K; sol.quad(lo[k], lo[j], hi[j], hi[k], bid, 0, z0); }
    for (let k = 1; k < K - 1; k++) sol.tri(hi[0], hi[k], hi[k + 1], bid, 0, z0);
  }
  const g = sol.geometry();
  g.userData.tops = tops;
  return g;
}

// ---------- 水面 ----------
export function waterGeometry(water, surf) {
  const P = [];
  if (surf.seaLevel !== null) {
    // 海：整個方框一張平面，陸地比它高的地方自然擋住
    const h = surf.half - 0.5, l = surf.seaLevel * S;
    const q = [[-h, -h], [h, -h], [h, h], [-h, -h], [h, h], [-h, h]];
    for (const [x, y] of q) P.push(x * S, l, -y * S);
  }
  water.forEach((w, wi) => {
    if (surf.seaLevel !== null && Math.abs(surf.waterLevels[wi] - surf.seaLevel) < 0.05) return;   // 和海同高的河面交給海平面
    const lvl = surf.waterLevels[wi] * S;
    const contour = w.rings[0].map(([x, y]) => new THREE.Vector2(x, y));
    const holes = w.rings.slice(1).map((r) => r.map(([x, y]) => new THREE.Vector2(x, y)));
    const all = contour.concat(...holes);
    for (let [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, holes)) {
      const A = all[a], B = all[b], C = all[c];
      if ((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) < 0) [b, c] = [c, b];
      for (const q of [all[a], all[b], all[c]]) P.push(q.x * S, lvl, -q.y * S);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  return g;
}

// ---------- 樹 ----------
// 每個點代表一格約 10 m 的樹冠：樹冠直徑約 8–11 m（示意），高度用 Meta 樹冠高。
export function treeMesh(trees, surf, material) {
  const n = trees.length / 3;
  // 樹冠：近看用 80 面的球、遠看用 20 面（main.js 依相機距離切換）。都合併共用頂點（原本每面各 3 個頂點，頂點數是 6 倍）
  const ico = (d) => { const g = new THREE.IcosahedronGeometry(1, d); g.deleteAttribute('uv'); return mergeVertices(g); };
  const geo = ico(1);
  const mesh = new THREE.InstancedMesh(geo, material, n);
  mesh.userData.lod = { near: geo, far: ico(0) };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  const { E, N, half } = surf;
  for (let k = 0; k < n; k++) {
    const x = trees[k * 3], y = trees[k * 3 + 1], h = trees[k * 3 + 2];
    const g = sampleE(E, half, N, x, y);
    const r = 4 + 1.5 * hash2(k, 7) + Math.min(1.5, h * 0.05);
    const crownH = Math.max(3, h * 0.45);
    p.set(x * S, (g + h - crownH) * S, -y * S);
    sc.set(r * S, crownH * S, r * S);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(k, 3) * 6.28);
    m.compose(p, q, sc);
    mesh.setMatrixAt(k, m);
    const v = 0.82 + 0.36 * hash2(k, 11);
    mesh.setColorAt(k, col.setRGB(v, v, v));
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

// ---------- AO 預烤（地形＋建物合成的高度場，水平角法） ----------
export function bakeTerrainAO(surf, blds, exag, strength, geo) {
  const { E, N, M, step, half } = surf;
  const H = Float32Array.from(E);
  // 建物柵格化到表面網格（格點中心在 footprint 內就抬到屋頂高）
  for (const b of blds) {
    if (b.on !== undefined) continue;
    const r = b.rings[0];
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const [x, y] of r) { xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
    const top = sampleE(E, half, N, r[0][0], r[0][1]) + b.h;
    const j0 = Math.max(0, Math.ceil((xmin + half) / step)), j1 = Math.min(N, Math.floor((xmax + half) / step));
    const i0 = Math.max(0, Math.ceil((half - ymax) / step)), i1 = Math.min(N, Math.floor((half - ymin) / step));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++)
      if (pointInPoly(-half + j * step, half - i * step, b.rings)) H[i * M + j] = Math.max(H[i * M + j], top);
  }
  const dirs = [];
  for (let d = 0; d < 8; d++) dirs.push([Math.cos((d * Math.PI) / 4), Math.sin((d * Math.PI) / 4)]);
  const dists = [1, 2, 4, 7, 12, 20, 32]; // 以格為單位
  const tex = geo.userData.aoTex, col = tex.image.data;   // 貼圖第 r 列＝網格第 N−r 列（貼圖 v 往北）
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
