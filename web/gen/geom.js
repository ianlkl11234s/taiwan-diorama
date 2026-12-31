// 生成器用的幾何小工具：橫麥卡托投影、面積、重心、點在多邊形內、距離、簡化、格網索引。
// 座標一律是局部公尺（x＝東、y＝北，原點在方框中心），與 01_build_pack.py 相同。

// ---------- 橫麥卡托（WGS84，k0＝1）：與 Python 的 +proj=tmerc +lat_0 +lon_0 +k=1 相同 ----------
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), EP2 = E2 / (1 - E2);
const E4 = E2 * E2, E6 = E4 * E2;
const M1 = 1 - E2 / 4 - 3 * E4 / 64 - 5 * E6 / 256, M2 = 3 * E2 / 8 + 3 * E4 / 32 + 45 * E6 / 1024;
const M3 = 15 * E4 / 256 + 45 * E6 / 1024, M4 = 35 * E6 / 3072;
const rad = Math.PI / 180;
const merid = (p) => A * (M1 * p - M2 * Math.sin(2 * p) + M3 * Math.sin(4 * p) - M4 * Math.sin(6 * p));

export function tmerc(lon0, lat0) {
  const p0 = lat0 * rad, l0 = lon0 * rad, Mo = merid(p0);
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  function fwd(lon, lat) {
    const p = lat * rad, l = lon * rad;
    const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p);
    const N = A / Math.sqrt(1 - E2 * s * s), T = t * t, C = EP2 * c * c, Aa = (l - l0) * c;
    const x = N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5 / 120);
    const y = merid(p) - Mo + N * t * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24
      + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6 / 720);
    return [x, y];
  }
  function inv(x, y) {
    const M = Mo + y, mu = M / (A * M1);
    const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
      + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const s = Math.sin(p1), c = Math.cos(p1), t = Math.tan(p1);
    const C1 = EP2 * c * c, T1 = t * t, N1 = A / Math.sqrt(1 - E2 * s * s), R1 = A * (1 - E2) / (1 - E2 * s * s) ** 1.5, D = x / N1;
    const lat = p1 - (N1 * t / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4 / 24
      + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6 / 720);
    const lon = l0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5 / 120) / c;
    return [lon / rad, lat / rad];
  }
  return { fwd, inv };
}

// ---------- 多邊形：rings＝[外環, 洞…]，每環是 [[x,y],…]（可閉合可不閉合） ----------
export function ringArea(r) {
  let s = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
export const polyArea = (rings) => Math.abs(ringArea(rings[0])) - rings.slice(1).reduce((t, r) => t + Math.abs(ringArea(r)), 0);

export function centroid(rings) {
  let cx = 0, cy = 0, aa = 0;
  rings.forEach((r, k) => {
    const sgn = (k === 0 ? 1 : -1) * Math.sign(ringArea(r) || 1);
    for (let i = 0, n = r.length; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n], f = a[0] * b[1] - b[0] * a[1];
      cx += sgn * (a[0] + b[0]) * f; cy += sgn * (a[1] + b[1]) * f; aa += sgn * f;
    }
  });
  if (Math.abs(aa) < 1e-9) { const p = rings[0][0]; return [p[0], p[1]]; }
  return [cx / (3 * aa), cy / (3 * aa)];
}

export function inRing(x, y, r) {
  let ins = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
export const inPoly = (x, y, rings) => inRing(x, y, rings[0]) && !rings.slice(1).some((h) => inRing(x, y, h));

export function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
export function distRings(px, py, rings) {
  let d = Infinity;
  for (const r of rings) for (let i = 0, n = r.length; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n];
    d = Math.min(d, distSeg(px, py, a[0], a[1], b[0], b[1]));
  }
  return d;
}

export function bbox(rings) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
}

// Douglas–Peucker（線）
export function simplifyLine(pts, tol) {
  if (pts.length <= 2) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [i, j] = st.pop();
    let dm = -1, k = -1;
    for (let m = i + 1; m < j; m++) {
      const d = distSeg(pts[m][0], pts[m][1], pts[i][0], pts[i][1], pts[j][0], pts[j][1]);
      if (d > dm) { dm = d; k = m; }
    }
    if (dm > tol) { keep[k] = 1; st.push([i, k], [k, j]); }
  }
  return pts.filter((_, i) => keep[i]);
}
// 環：去掉閉合點後，從離第一點最遠的點切兩段做 DP；少於 3 點回傳 null
export function simplifyRing(r, tol) {
  let pts = r.slice();
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 4) return pts.length >= 3 ? pts : null;
  let far = 0, dm = -1;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > dm) { dm = d; far = i; } }
  const a = simplifyLine(pts.slice(0, far + 1), tol), b = simplifyLine(pts.slice(far).concat([pts[0]]), tol);
  const out = a.concat(b.slice(1, -1));
  return out.length >= 3 ? out : null;
}
export function simplifyPoly(rings, tol) {
  const outer = simplifyRing(rings[0], tol);
  if (!outer || Math.abs(ringArea(outer)) < 1e-6) return null;
  const holes = rings.slice(1).map((h) => simplifyRing(h, tol)).filter((h) => h && Math.abs(ringArea(h)) > 1e-6);
  return [outer, ...holes];
}

export function lineLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}
export function interpolate(pts, t) {
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (t <= l || i === pts.length - 1) {
      const f = l ? Math.min(1, t / l) : 0;
      return [pts[i - 1][0] + f * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + f * (pts[i][1] - pts[i - 1][1])];
    }
    t -= l;
  }
  return pts[pts.length - 1];
}

// 線裁到方框 [-h,h]²（Liang–Barsky 逐段），回傳連續片段
export function clipLine(pts, h) {
  const out = []; let cur = null;
  for (let i = 1; i < pts.length; i++) {
    let [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0; let ok = true;
    for (const [p, q] of [[-dx, x0 + h], [dx, h - x0], [-dy, y0 + h], [dy, h - y0]]) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
    }
    if (!ok) { cur = null; continue; }
    const a = [x0 + t0 * dx, y0 + t0 * dy], b = [x0 + t1 * dx, y0 + t1 * dy];
    if (cur && t0 === 0) cur.push(b); else { cur = [a, b]; out.push(cur); }
    if (t1 < 1) cur = null;
  }
  return out;
}

// 最小外接矩形（旋轉卡尺，凸包上逐邊試）：回傳 {cx, cy, L, W, ang}，與 shapely minimum_rotated_rectangle 同義
export function minRect(rings) {
  const P = rings[0].map((p) => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of P.slice().reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const H = lo.slice(0, -1).concat(up.slice(0, -1));
  let best = null;
  for (let i = 0; i < H.length; i++) {
    const a = H[i], b = H[(i + 1) % H.length], th = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const c = Math.cos(th), s = Math.sin(th);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of H) { const u = p[0] * c + p[1] * s, v = -p[0] * s + p[1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) {
      const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      const lu = u1 - u0, lv = v1 - v0;
      best = { area, cx: um * c - vm * s, cy: um * s + vm * c, L: Math.max(lu, lv), W: Math.min(lu, lv), ang: lu >= lv ? th : th + Math.PI / 2 };
    }
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  let ang = best.ang; while (ang > Math.PI) ang -= 2 * Math.PI; while (ang <= -Math.PI) ang += 2 * Math.PI;
  return { cx: r1(best.cx), cy: r1(best.cy), L: r1(best.L), W: r1(best.W), ang: Math.round(ang * 1e4) / 1e4 };
}

// ---------- 格網索引（依 bbox 放進格子） ----------
export class Grid {
  constructor(cell = 50) { this.c = cell; this.m = new Map(); }
  key(i, j) { return i * 100003 + j; }
  insert(b, item) {
    const c = this.c;
    for (let i = Math.floor(b[0] / c); i <= Math.floor(b[2] / c); i++)
      for (let j = Math.floor(b[1] / c); j <= Math.floor(b[3] / c); j++) {
        const k = this.key(i, j); let a = this.m.get(k); if (!a) this.m.set(k, (a = [])); a.push(item);
      }
  }
  query(b) {
    const c = this.c, out = new Set();
    for (let i = Math.floor(b[0] / c); i <= Math.floor(b[2] / c); i++)
      for (let j = Math.floor(b[1] / c); j <= Math.floor(b[3] / c); j++) { const a = this.m.get(this.key(i, j)); if (a) for (const x of a) out.add(x); }
    return out;
  }
}

// 與 Python 相同的亂數：mulberry32＋FNV-1a 字串雜湊
export function mulberry32(a) {
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function fnv1a(s) {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
}
export const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

// 有固定基地的地標只在完整輪廓上建模。裁到基地或只選到隔壁建物時沿用原形。
export function fitsLandmark(lm, rings, x, y, half, clipRing) {
  if (!lm.site) return true;
  const [radius, minArea, maxArea] = lm.site;
  if (Math.max(Math.abs(x),Math.abs(y)) + radius > half) return false;
  if (clipRing && (!inRing(x,y,clipRing) || distRings(x,y,[clipRing]) < radius)) return false;
  const area = polyArea(rings);
  return area >= minArea && area <= maxArea && inPoly(x,y,rings);
}
