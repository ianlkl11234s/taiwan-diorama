// 低矮房屋的斜屋頂。
// 觀測：輪廓與高度。推論：屋脊沿長邊、坡度隨面寬、屋簷外挑。示意：鐵皮、瓦或油毛氈的顏色與板紋。
// 資料高度當成屋頂的平均高：屋簷降一點、屋脊升一點，量體不變。輪廓不方正、和鄰房共用屋頂或已有專用模型時保留平頂。
import { seed } from './vernacular.js';

const PUBLIC = new Set(['edu', 'med', 'temple', 'transit', 'civic', 'safety', 'park']);
const signed = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };

// 只收「四個角落在外接矩形上」的房子：每面牆不是平行長邊就是平行短邊，且輪廓填滿矩形九成。
export function fitRect(ring) {
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1.5) continue;
    const c = (b[0] - a[0]) / L, s = (b[1] - a[1]) / L;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of ring) { const u = x * c + y * s, v = -x * s + y * c; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, c, s, u0, u1, v0, v1 };
  }
  if (!best) return null;
  let { c, s, u0, u1, v0, v1 } = best;
  if (v1 - v0 > u1 - u0) { [c, s] = [-s, c]; [u0, u1, v0, v1] = [v0, v1, -u1, -u0]; }   // 讓 u 沿長邊
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  return { cx: cu * c - cv * s, cy: cu * s + cv * c, c, s, L: u1 - u0, W: v1 - v0, fill: Math.abs(signed(ring)) / best.area };
}

// 不方正但外凸的房子（影像判讀的外框多半如此）改用四坡頂：每面牆各長一片屋面，高度等於到最近一面牆的距離乘坡度。
// 回傳逆時針外框，以及各面牆往內的法線與偏移。
export function convexRing(ring) {
  const ccw = signed(ring) > 0 ? ring : [...ring].reverse(), pts = [];
  for (let i = 0; i < ccw.length; i++) {                                 // 去掉幾乎共線或重複的點
    const a = pts.at(-1) || ccw.at(-1), b = ccw[i], c = ccw[(i + 1) % ccw.length], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]], L = Math.hypot(...u) * Math.hypot(...v);
    if (Math.hypot(...u) < 0.4 || L < 1e-6) continue;
    const turn = (u[0] * v[1] - u[1] * v[0]) / L; if (turn < -0.02) return null; if (turn > 0.06) pts.push(b);
  }
  if (pts.length < 3 || pts.length > 8) return null;
  const edges = pts.map((a, i) => { const b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; return { a, b, L, nx, ny, k: nx * a[0] + ny * a[1] }; });
  return { pts, edges };
}
// 最尖的牆角（度）。尖角上的四坡頂，簷口會沿兩面牆的交點拉成一根長刺。
export const sharpest = ({ edges }) => Math.min(...edges.map((e, i) => { const p = edges.at(i - 1); return 180 - Math.acos(Math.max(-1, Math.min(1, e.nx * p.nx + e.ny * p.ny))) * 180 / Math.PI; }));
const inset = (e, x, y) => e.nx * x + e.ny * y - e.k;
const clip = (poly, f) => { const out = []; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], a = f(p), b = f(q); if (a <= 1e-9) out.push(p); if (a < -1e-9 && b > 1e-9 || a > 1e-9 && b < -1e-9) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } return out; };
// 每面牆的屋面：外挑後的外框裡，離這面牆最近的那一塊。
export function hipFaces({ edges }, eaves) {
  const n = edges.length, far = 400;
  return edges.map((e, i) => {
    let poly = [[-far, -far], [far, -far], [far, far], [-far, far]].map(([x, y]) => [e.a[0] + x, e.a[1] + y]);
    for (let j = 0; j < n && poly.length; j++) poly = clip(poly, ([x, y]) => -inset(edges[j], x, y) - eaves[j]);
    for (let j = 0; j < n && poly.length; j++) if (j !== i) poly = clip(poly, ([x, y]) => inset(e, x, y) - inset(edges[j], x, y));
    return poly;
  });
}

export const COVER = { sheet: 0, tar: 1, tile: 2 };
// 每棟的屋頂計畫；不適合時回傳 null 與原因。hill 為真時（坡地聚落）多用深色油毛氈。
export function planRoof(b, { hill = false, stacked = false } = {}) {
  const ring = b.rings?.[0];
  if (!ring || b.rings.length > 1 || b.lm || b.t || b.on !== undefined || b.min_h > 0 || b.school || PUBLIC.has(b.poi)) return null;
  if (!(b.h >= 2 && b.h <= (b.tone ? 9.9 : 8.2)) || stacked) return null;
  const r = fitRect(ring), convex = r && r.fill < 0.9 ? convexRing(ring) : null, size = Math.abs(signed(ring));
  if (!r || r.fill < 0.9 && !convex || r.W < 3 || r.W > 17 || size < 16 || size >= 320) return null;   // 大屋頂另有設備層
  const k = seed(ring[0][0], ring[0][1], 61), k2 = seed(ring[0][0], ring[0][1], 62);
  // 影像看得到色系的房子：深色多為油毛氈或黑瓦的斜屋頂，淺色水泥多為平頂。其餘仍有一部分是平頂。
  if (b.tone ? k > ({ dark: 0.74, grey: 0.46, pale: 0.05 }[b.tone] ?? 0.86) : b.h > 5.6 && k > 0.55 || k > 0.9) return null;
  const pitch = (hill ? 0.30 : 0.25) + 0.12 * k2, rise = Math.min(1.9, r.W / 2 * pitch * 1.15);
  const cover = b.tone ? (b.tone === 'dark' ? (k2 < 0.62 ? COVER.tar : COVER.tile) : b.tone === 'red' ? COVER.tile : COVER.sheet) : hill ? (k2 < 0.52 ? COVER.tar : k2 < 0.9 ? COVER.sheet : COVER.tile) : (k2 < 0.74 ? COVER.sheet : k2 < 0.86 ? COVER.tar : COVER.tile);
  if (convex) {
    if (sharpest(convex) < 48) return null;
    const eaves = convex.edges.map(() => 0.4), faces = hipFaces(convex, eaves.map(() => 0));
    const peak = Math.max(...faces.flatMap((f, i) => f.map(([x, y]) => inset(convex.edges[i], x, y)))), slope = Math.min(pitch * 1.25, 1.9 / peak);
    if (!(peak > 1.1)) return null;
    return { ...r, hip: convex, slope, rise: slope * peak, low: slope * peak * 0.4, eaves, cover };          // 錐狀屋頂的平均高約為最高點的四成
  }
  const plan = { ...r, rise, low: rise * 0.55, eaves: [0.34, 0.34, 0.42, 0.42], cover };   // 外挑：兩端山牆、兩側屋簷
  return plan;
}

// 著色器用的標籤：材質種類與板紋方向（沿屋簷排列、順坡而下）。-2～-33 是既有的農漁村屋頂，這裡接在後面。
// Int8 只到 -128，最後一個瓦片方向併入相鄰一格（差 5.6 度）。
export const coverTag = (p) => Math.max(-128, -34 - 32 * p.cover - Math.round((Math.atan2(p.s, p.c) + Math.PI * 1.5) * 32 / Math.PI) % 32);

// 整批決定：坡地聚落、緊貼鄰房、屋頂已有水塔或加蓋的房子各有不同處理。
export function planRoofs(blds, { picker, slope = () => 0, tanks = [], reserved = () => false }) {
  // 水塔是依規則擺放的示意，坡地聚落讓位給斜屋頂；平地街屋保留水塔與平頂。
  const topped = new Set(), tank = new Set(tanks.map((t) => t[4])); let n = 0;
  for (const b of blds) if (b.on !== undefined) topped.add(b.on);
  blds.forEach((b, id) => {
    delete b.low;
    const ring = b.rings?.[0];
    if (!ring || !(b.h >= 2 && b.h <= (b.tone ? 9.9 : 8.2)) || b.arcade || reserved(...ring[0])) return;
    const hill = slope(ring[0][0], ring[0][1]) > 0.14, plan = planRoof(b, { hill, stacked: topped.has(id) || !hill && tank.has(id) });
    if (!plan) return;
    // 貼著鄰房的那一面與牆齊平，屋簷才不會插進隔壁。
    const { cx, cy, c, s, L, W } = plan, other = (x, y) => { const hit = picker.pick(x, y, 0); return hit >= 0 && hit !== id; }, busy = (u, v) => other(cx + u * c - v * s, cy + u * s + v * c);
    if (plan.hip) plan.eaves = plan.hip.edges.map((e, k) => { for (const t of [-0.04, 0.15, 0.35, 0.5, 0.65, 0.85, 1.04]) for (const d of [0.15, 0.5]) if (other(e.a[0] + (e.b[0] - e.a[0]) * t - e.nx * d, e.a[1] + (e.b[1] - e.a[1]) * t - e.ny * d)) return 0; return plan.eaves[k]; });
    else
    plan.eaves = plan.eaves.map((o, k) => { const side = k & 1 ? 1 : -1; for (const t of [-0.5, -0.25, 0, 0.25, 0.5]) for (const d of [0.15, 0.5]) if (k < 2 ? busy(side * (L / 2 + d), t * (W + 0.6)) : busy(t * (L + 0.6), side * (W / 2 + d))) return 0; return o; });
    if (b.tint) plan.tint = b.tint.map((v) => v - 2);   // 負值代表觀測色系，著色器會還原
    b.low = plan; n++;
  });
  return n;
}

// 牆頂降到屋簷高，兩端補三角山牆，再蓋兩片斜屋面。山牆寫成共用頂點的四邊形，牆面座標照舊可讀。
// 屋面的頂點範圍記在 p.at，之後由 markFrontages 標上材質。
export function lowRoof(sol, p, zt, bid, h, base) {
  const start = sol.iLen, z = roof(sol, p, zt, bid, h, base);
  p.span = [start, sol.iLen];
  return z;
}
function roof(sol, p, zt, bid, h, base) {
  const ze = zt - p.low, zr = ze + p.rise, hl = p.L / 2, hw = p.W / 2, up = 0.14;
  const at = (u, v, z) => [p.cx + u * p.c - v * p.s, p.cy + u * p.s + v * p.c, z];
  p.at = [];
  if (p.hip) {
    const { edges } = p.hip, top = 0.14, z = (e, [x, y]) => ze + p.slope * inset(e, x, y);
    hipFaces(p.hip, p.eaves).forEach((poly, i) => {
      if (poly.length < 3) return;
      const e = edges[i], from = sol.vLen, P = poly.map((q) => [q[0], q[1], z(e, q) + top]);
      for (let k = 1; k < P.length - 1; k += 2) sol.quad(P[0], P[k], P[k + 1], P[Math.min(k + 2, P.length - 1)], bid, h, base, p.tint);
      const rim = poly.map((q, k) => [q, poly[(k + 1) % poly.length]]).find(([a, b]) => Math.abs(inset(e, ...a) + p.eaves[i]) < 1e-4 && Math.abs(inset(e, ...b) + p.eaves[i]) < 1e-4 && Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.05);
      if (rim) { const [a, b] = rim, za = z(e, a), zb = z(e, b); sol.quad([...a, za], [...b, zb], [...b, zb + top], [...a, za + top], bid, h, base, p.tint); }
      p.at.push(from, sol.vLen, coverTag({ cover: p.cover, s: e.nx, c: -e.ny }));
    });
    return ze;
  }
  for (const e of [1, -1]) {
    const a = at(e * hl, -e * hw, ze), b = at(e * hl, e * hw, ze), top = at(e * hl, 0, zr);
    sol.quad(a, b, top, top, bid, h, base);
    // 斜屋面、屋簷立面、兩端封邊。u0、u1 為這一面由左到右的兩端。
    const from = sol.vLen, o = p.eaves[e > 0 ? 2 : 3], u0 = -e * (hl + p.eaves[e > 0 ? 0 : 1]), u1 = e * (hl + p.eaves[e > 0 ? 1 : 0]);
    const V = -e * (hw + o), low = ze - o * p.rise / hw;
    const A = at(u0, V, low + up), B = at(u1, V, low + up), C = at(u1, 0, zr + up), D = at(u0, 0, zr + up);
    sol.quad(A, B, C, D, bid, h, base, p.tint);
    sol.quad(at(u0, V, low), at(u1, V, low), B, A, bid, h, base, p.tint);
    sol.quad(at(u1, V, low), at(u1, 0, zr), C, B, bid, h, base, p.tint);
    sol.quad(at(u0, 0, zr), at(u0, V, low), A, D, bid, h, base, p.tint);
    p.at.push(from, sol.vLen, coverTag(p));
  }
  return ze;
}
