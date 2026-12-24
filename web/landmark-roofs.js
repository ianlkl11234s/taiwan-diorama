// 沿真實輪廓長出來的大屋面：體育館、體育場、高鐵站、衛武營、南山廣場。
// 只用建物自己的輪廓造形，不會超出圖資範圍；高度見 landmarks.json 的 h，標 est 的是推估。
import { ShapeUtils, Vector2 } from 'three';
import { joinSections, localPoint } from './landmark-parts.js';
import { clipRingToRect, distToRing, ensureCCW, ptInRing } from './shape-utils.js';

const WHITE = [1, 1, 1];
const hexToRgb01 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const STEEL = [0.78, 0.8, 0.82];

const area2 = (q) => Math.abs(q.reduce((t, [x, y], i) => { const [u, v] = q[(i + 1) % q.length]; return t + x * v - u * y; }, 0));

const toLocal = (r, ring) => {
  const c = Math.cos(r.ang), s = Math.sin(r.ang);
  return ring.map(([x, y]) => [(x - r.cx) * c + (y - r.cy) * s, (y - r.cy) * c - (x - r.cx) * s]);
};

// 中庭或球場用一條縫接進外圈，變成單一輪廓才能一起切格。
function joinHoles(out, holes) {
  let ring = out;
  for (const h of holes) {
    const hole = [...ensureCCW(h)].reverse();
    let best = [Infinity, 0, 0];
    ring.forEach(([x, y], i) => hole.forEach(([u, v], j) => { const d = Math.hypot(x - u, y - v); if (d < best[0]) best = [d, i, j]; }));
    const [, i, j] = best;
    ring = [...ring.slice(0, i + 1), ...hole.slice(j), ...hole.slice(0, j + 1), ...ring.slice(i)];
  }
  return ring;
}

// 把輪廓切成小格鋪出曲面，頂點用連續法向，光影才不會一塊一塊。
function surface(sol, r, ring, zAt, step, bid, base, color) {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  const nx = Math.max(1, Math.ceil((x1 - x0) / step)), ny = Math.max(1, Math.ceil((y1 - y0) / step));
  const c = Math.cos(r.ang), s = Math.sin(r.ang), e = 0.4;
  const put = ([u, v]) => {
    const gu = (zAt(u + e, v) - zAt(u - e, v)) / (2 * e), gv = (zAt(u, v + e) - zAt(u, v - e)) / (2 * e), k = Math.hypot(gu, gv, 1);
    sol._growV(1);
    return sol._pushVert(localPoint(r, u, v, zAt(u, v)), (-gu * c + gv * s) / k, (-gu * s - gv * c) / k, 1 / k, bid, 0, base, color);
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const a = x0 + (x1 - x0) * i / nx, b = x0 + (x1 - x0) * (i + 1) / nx, p = y0 + (y1 - y0) * j / ny, q = y0 + (y1 - y0) * (j + 1) / ny;
    const poly = ensureCCW(clipRingToRect(ring, a, p, b, q));
    if (poly.length < 3) continue;
    const ids = poly.map(put);
    for (const t of ShapeUtils.triangulateShape(poly.map((m) => new Vector2(...m)), [])) {
      const [A, B, C] = t.map((k) => poly[k]), up = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(up) < 1e-6) continue;
      sol._growI(3);
      for (const k of up > 0 ? t : [t[0], t[2], t[1]]) sol.I[sol.iLen++] = ids[k];
    }
  }
}

function wall(sol, r, ring, z0, z1, bid, h, base, color) {
  const at = (z) => ring.map(([u, v]) => localPoint(r, u, v, z));
  joinSections(sol, at(z0), at(z1), bid, h, base, true, color);
}

// ---------- 拱形屋面：巨蛋、體育場看臺棚、高鐵站 ----------
export function buildVault(sol, b, bid, gmin, gmean, accent = STEEL, open = false) {
  const r = b.rect, ring = ensureCCW(toLocal(r, b.rings[0])), eave = b.h * (b.lm_eave ?? 0.45), rise = b.h - eave;
  let half = 0;
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), step = Math.max(2.5, Math.min(5, Math.max(r.L, r.W) / 60));
  for (let u = Math.min(...xs); u < Math.max(...xs); u += step) for (let v = Math.min(...ys); v < Math.max(...ys); v += step) if (ptInRing(u, v, ring)) half = Math.max(half, distToRing(u, v, ring));
  const zAt = (u, v) => gmean + eave + rise * Math.sin(Math.min(1, distToRing(u, v, ring) / half) * Math.PI / 2);
  wall(sol, r, ring, gmin - 0.6, gmean + eave, bid, open ? 0 : eave, gmean, open ? STEEL : WHITE);
  surface(sol, r, ring, zAt, step, bid, gmean, accent);
  return gmean + b.h;
}

// 體育場看臺：外側是素面構架，沒有窗格。
export const buildStand = (sol, b, bid, gmin, gmean, accent) => buildVault(sol, b, bid, gmin, gmean, accent, true);

// ---------- 棒球場看臺：沿內圈往外一路升高，中間的球場留空 ----------
export function buildBowl(sol, b, bid, gmin, gmean, accent = STEEL) {
  const r = b.rect, out = ensureCCW(toLocal(r, b.rings[0]));
  const inner = b.rings.slice(1).map((q) => ensureCCW(toLocal(r, q))).sort((p, q) => area2(q) - area2(p))[0];
  if (!inner) return buildStand(sol, b, bid, gmin, gmean, accent);
  const hole = [...inner].reverse(), ring = joinHoles(out, [inner]);
  const zAt = (u, v) => { const a = distToRing(u, v, inner), e = distToRing(u, v, out); return gmean + 2.5 + (b.h - 2.5) * a / Math.max(0.1, a + e); };
  wall(sol, r, out, gmin - 0.6, gmean + b.h, bid, 0, gmean, STEEL);
  wall(sol, r, hole, gmin - 0.6, gmean + 2.5, bid, 0, gmean, STEEL);
  surface(sol, r, ring, zAt, 3.5, bid, gmean, accent);
  return gmean + b.h;
}

// ---------- 帳篷屋面：放射折面，中央收在桅頂 ----------
export function buildTent(sol, b, bid, gmin, gmean, accent = WHITE) {
  const r = b.rect, ring = ensureCCW(b.rings[0]), eave = b.h * 0.55, N = 40, top = gmean + b.h;
  const R = Math.min(r.L, r.W) / 2, at = (a, k, z) => [r.cx + Math.cos(a) * R * k, r.cy + Math.sin(a) * R * k, z];
  joinSections(sol, ring.map(([x, y]) => [x, y, gmin - 0.6]), ring.map(([x, y]) => [x, y, gmean + eave]), bid, eave, gmean);
  const rings = [1, 0.75, 0.5, 0.25, 0.04].map((k) => Array.from({ length: N }, (_, i) =>
    at(i / N * Math.PI * 2, k, gmean + eave + (b.h - eave) * (1 - k) ** 1.25 + (i % 2 ? 1.6 * k : -0.4))));
  for (let k = 0; k < 4; k++) joinSections(sol, rings[k], rings[k + 1], bid, 0, gmean, true, accent);
  sol.ngonFrustum(r.cx, r.cy, 0, 12, R * 0.045, R * 0.03, top - 0.8, top + 1.8, bid, 0, gmean, STEEL);
  return top + 1.8;
}

// ---------- 衛武營：一整片起伏屋頂，西南側落到地面成為戶外劇場 ----------
export function buildBanyan(sol, b, bid, gmin, gmean, accent = STEEL) {
  const r = b.rect, ring = ensureCCW(toLocal(r, b.rings[0])), top = gmean + b.h;
  const [du, dv] = toLocal(r, [[r.cx - 60, r.cy - 55]])[0];
  const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const zAt = (u, v) => {
    const roof = top - 2.2 + 1.4 * Math.sin(u / 21) * Math.cos(v / 17) + 0.8 * Math.sin((u + v) / 13);
    return gmean + 1 + (roof - gmean - 1) * ease((Math.hypot((u - du) / 38, (v - dv) / 25) - 0.28) / 0.72);
  };
  // 屋緣上下起伏，底下縮進去，角落以喇叭狀曲牆落地。
  const edge = [];
  ring.forEach(([u, v], i) => {
    const [x, y] = ring[(i + 1) % ring.length], n = Math.max(1, Math.round(Math.hypot(x - u, y - v) / 5));
    for (let k = 0; k < n; k++) edge.push([u + (x - u) * k / n, v + (y - v) * k / n]);
  });
  const lip = (z) => edge.map(([u, v]) => localPoint(r, u, v, z(u, v)));
  const under = (u, v) => Math.min(zAt(u, v) - 1, gmean + b.h * 0.55 + 3.6 * Math.sin(u / 17 + v / 23));
  joinSections(sol, lip(under), lip(zAt), bid, 0, gmean, true, accent);
  const shrink = (k, z) => edge.map(([u, v]) => localPoint(r, u * k, v * k, z(u, v)));
  joinSections(sol, shrink(0.86, () => gmean + b.h * 0.3), lip(under), bid, 0, gmean, true, accent);
  joinSections(sol, shrink(0.8, () => gmin - 0.6), shrink(0.86, () => gmean + b.h * 0.3), bid, b.h * 0.3, gmean);
  for (const [u, v] of [[-0.38, -0.36], [0.38, -0.36], [0.38, 0.36], [-0.38, 0.36], [0.1, -0.38], [0, 0.38]]) {
    const [x, y] = localPoint(r, u * r.L, v * r.W, 0);
    if (Math.hypot(u * r.L - du, v * r.W - dv) > 45) sol.ngonFrustum(x, y, r.ang, 20, 9, 17, gmin - 0.6, gmean + b.h * 0.6, bid, 0, gmean, accent);
  }
  surface(sol, r, ring, zAt, 4, bid, gmean, accent);
  return top;
}

// ---------- 南山廣場：兩片往上收窄的塔身，中間留一道直縫 ----------
export function buildFoldedTower(sol, b, bid, gmin, gmean) {
  const r = b.rect, seam = 1.4;
  const slab = (s, h, lean) => {
    const inner = s * seam / 2, out = s * r.L / 2, half = r.W / 2;
    const sect = (k, z) => {
      const o = inner + (out - inner) * (1 - lean * k), w = half * (1 - 0.3 * k);
      const q = [[inner, -w], [o, -w * 0.92], [o, w * 0.92], [inner, w]];
      return (s > 0 ? q : q.reverse()).map(([u, v]) => localPoint(r, u, v, z));
    };
    const lo = sect(0, gmin - 0.6), mid = sect(0.12, gmean + h * 0.3), hi = sect(1, gmean + h);
    joinSections(sol, lo, mid, bid, h, gmean);
    joinSections(sol, mid, hi, bid, h, gmean);
    sol.quad(...hi, bid, 0, gmean);
  };
  slab(-1, b.h, 0.5);
  slab(1, b.h * 0.95, 0.5);
  return gmean + b.h;
}

// ---------- 用方塊與圓環組成的建物：尺寸寫在 landmarks.json 的 parts，單位公尺，以登記點為原點 ----------
export function buildParts(sol, b, bid, gmin, gmean) {
  const [ox, oy] = b.lm_at || [b.rect.cx, b.rect.cy], rad = Math.PI / 180;
  for (const p of b.lm_parts || []) {
    const x = ox + p.at[0], y = oy + p.at[1], z0 = p.z[0] ? gmean + p.z[0] : gmin - 0.6, z1 = gmean + p.z[1];
    const color = p.c ? hexToRgb01(p.c) : WHITE, h = p.c ? 0 : p.z[1];   // 沒指定顏色的有窗格
    if (!p.ring) { sol.boxRot(x, y, (p.turn || 0) * rad, ...p.size, z0, z1, bid, h, gmean, color); continue; }
    const [r0, r1] = p.ring, [a0, a1] = p.arc || [0, 360], n = Math.ceil((a1 - a0) / 7.5);
    const at = (r, i, z) => { const a = (a0 + (a1 - a0) * i / n) * rad; return [x + r * Math.cos(a), y + r * Math.sin(a), z]; };
    for (let i = 0; i < n; i++) {
      sol.quad(at(r1, i, z0), at(r1, i + 1, z0), at(r1, i + 1, z1), at(r1, i, z1), bid, h, gmean, color);
      sol.quad(at(r0, i + 1, z0), at(r0, i, z0), at(r0, i, z1), at(r0, i + 1, z1), bid, h, gmean, color);
      sol.quad(at(r0, i, z1), at(r1, i, z1), at(r1, i + 1, z1), at(r0, i + 1, z1), bid, 0, gmean, color);
    }
    for (const [i, s] of [[0, 1], [n, -1]]) { const q = [at(r0, i, z0), at(r1, i, z0), at(r1, i, z1), at(r0, i, z1)]; sol.quad(...(s > 0 ? q : q.reverse()), bid, 0, gmean, color); }
  }
  return gmean + b.h;
}

// ---------- 樓閣式寶塔：基座照輪廓，塔身逐層內縮、每層一圈出簷 ----------
const GILT = [0.4, 0.23, 0.07];
export function buildPagoda(sol, b, bid, gmin, gmean, accent = [0.62, 0.55, 0.42]) {
  const r = b.rect, out = ensureCCW(toLocal(r, b.rings[0])), base = Math.min(5, b.h * 0.14), tiers = 7, side = Math.min(r.L, r.W) * 0.27;
  wall(sol, r, out, gmin - 0.6, gmean + base, bid, 0, gmean, accent);
  surface(sol, r, joinHoles(out, []), () => gmean + base, 8, bid, gmean, accent);
  const sq = (k, z) => [[-k, -k], [k, -k], [k, k], [-k, k]].map(([u, v]) => localPoint(r, u, v, gmean + z));
  const body = b.h * 0.9 - base, H = body / tiers;
  for (let i = 0; i < tiers; i++) {
    const k = side * (1 - 0.055 * i), z = base + H * i, last = i === tiers - 1;
    joinSections(sol, sq(k, z), sq(k, z + H * 0.72), bid, 0, gmean, true, accent);
    joinSections(sol, sq(k, z + H * 0.66), sq(k * 1.36, z + H * 0.7), bid, 0, gmean, true, GILT);
    joinSections(sol, sq(k * 1.36, z + H * 0.7), sq(last ? 0.3 : k * 0.94, last ? b.h * 0.96 : z + H), bid, 0, gmean, true, GILT);
  }
  joinSections(sol, sq(0.3, b.h * 0.955), sq(0.05, b.h), bid, 0, gmean, true, [0.75, 0.5, 0.12]);
  return gmean + b.h;
}

// ---------- 坐佛：臺座照輪廓，佛身是一圈圈橢圓截面 ----------
// 每一列是（高度比例、左右半寬、前後半深、往前移），以佛身高度為 1。
const SEATED = [[0, 0.37, 0.31, 0.03], [0.1, 0.4, 0.33, 0.04], [0.2, 0.36, 0.27, 0.03], [0.27, 0.25, 0.18, 0], [0.42, 0.22, 0.15, 0], [0.56, 0.255, 0.15, 0], [0.64, 0.22, 0.13, 0], [0.685, 0.09, 0.08, 0.01],
  [0.72, 0.09, 0.09, 0.015], [0.78, 0.115, 0.115, 0.02], [0.86, 0.115, 0.115, 0.015], [0.92, 0.085, 0.09, 0.01], [0.95, 0.05, 0.05, 0], [0.98, 0.035, 0.035, 0], [1, 0.004, 0.004, 0]];
export function buildBuddha(sol, b, bid, gmin, gmean, accent = [0.72, 0.42, 0.08]) {
  const r = b.rect, out = ensureCCW(toLocal(r, b.rings[0])), { terrace, seat, half, face } = b.lm_parts[0], [ox, oy] = b.lm_at, a = face * Math.PI / 180;
  wall(sol, r, out, gmin - 0.6, gmean + terrace, bid, 0, gmean, [0.5, 0.42, 0.28]);
  surface(sol, r, out, () => gmean + terrace, 8, bid, gmean, [0.5, 0.42, 0.28]);
  sol.boxRot(ox, oy, a, half * 2, half * 2, gmean + terrace, gmean + seat, bid, seat, gmean, [0.6, 0.52, 0.38]);
  const H = b.h - seat, n = 28;
  const ring = ([z, w, d, f]) => Array.from({ length: n }, (_, i) => {
    const t = i / n * 2 * Math.PI, u = (f + d * Math.cos(t)) * H, v = w * Math.sin(t) * H;
    return [ox + u * Math.cos(a) - v * Math.sin(a), oy + u * Math.sin(a) + v * Math.cos(a), gmean + seat + z * H];
  });
  for (let i = 1; i < SEATED.length; i++) joinSections(sol, ring(SEATED[i - 1]), ring(SEATED[i]), bid, 0, gmean, true, accent);
  return gmean + b.h;
}

// ---------- 瓦頂：從每一道外牆往內起坡，中庭留空 ----------
const TILE = [0.43, 0.098, 0.047];
export function tileRoof(sol, b, bid, z, base, color = TILE) {
  const r = b.rect, [out, ...holes] = b.rings.map((q) => ensureCCW(toLocal(r, q))), all = [out, ...holes];
  const step = Math.max(1.1, Math.sqrt(area2(out) / 2 / 5000));
  // 離外牆很遠的內部不留大平頂，改成一排排屋脊。
  const zAt = (u, v) => {
    const d = Math.min(...all.map((q) => distToRing(u, v, q))), row = Math.abs(((v / 13) % 1 + 1) % 1 - 0.5) * 2;
    return z + 0.1 + 0.46 * Math.min(5.5, d) + Math.min(1, Math.max(0, d - 5.5) / 3) * 2.6 * (row - 0.4);
  };
  let top = z;
  surface(sol, r, joinHoles(out, holes), (u, v) => { const q = zAt(u, v); top = Math.max(top, q); return q; }, step, bid, base, color);
  return top;
}

// 古宅與官廟：低牆加瓦頂。
export function buildCompound(sol, b, bid, gmin, gmean, accent = TILE) {
  b.rings.forEach((q, i) => {
    const ring = i ? [...ensureCCW(q)].reverse() : ensureCCW(q);
    joinSections(sol, ring.map(([x, y]) => [x, y, gmin - 0.6]), ring.map(([x, y]) => [x, y, gmean + b.h]), bid, b.h, gmean);
  });
  return tileRoof(sol, b, bid, gmean + b.h, gmean, accent);
}

// ---------- 礮臺城垣：素面夯土牆，頂上是草 ----------
// 細長的牆（城牆）頂面是走道，土臺的頂面才長草。
export function buildRampart(sol, b, bid, gmin, gmean, accent = [0.42, 0.38, 0.32]) {
  const r = b.rect, [out, ...holes] = b.rings.map((q) => ensureCCW(toLocal(r, q)));
  for (const q of [out, ...holes.map((h) => [...h].reverse())]) wall(sol, r, q, gmin - 0.6, gmean + b.h, bid, 0, gmean, accent);
  const edge = [out, ...holes].reduce((t, q) => t + q.reduce((d, p, i) => d + Math.hypot(p[0] - q[(i + 1) % q.length][0], p[1] - q[(i + 1) % q.length][1]), 0), 0);
  const thin = (area2(out) - holes.reduce((t, q) => t + area2(q), 0)) / edge < 6;
  surface(sol, r, joinHoles(out, holes), () => gmean + b.h, 6, bid, gmean, thin ? accent.map((v) => v * 1.35) : [0.2, 0.3, 0.09]);
  return gmean + b.h;
}
