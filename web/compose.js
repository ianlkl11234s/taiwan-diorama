// 自動攝影構圖：輸入已載入的模型資料，輸出最多三個差異明顯的鏡位與一個保守全景。
// 純函式、不依賴 three，node 與瀏覽器都能跑；同輸入同輸出，時鐘只用來截止預算。
//
// 座標與 main.js 一致：資料 x 東、y 北、z 高（公尺，已扣 meta.base_m）；
// Three 為 X=x*S、Y=z*S*exag、Z=-y*S（公里）。az 是相機在主體的哪個方位（北起順時針）。
// shot.dist 是交給 setView 的值（setView 會再乘 lensScale 與窄畫幅係數），shot.distance 才是實際相機距離；
// shot.target[1] 不含 exag，由呼叫端乘。

export const S = 0.001;
const RAD = Math.PI / 180;
const MESH = 36;      // 地形粗格，只負責遮擋與輪廓
const DSM = 300;      // 表面高度與陰影格；2.4 km 模型約 8 m，一般透天的短影才量得到
const PIXELS = 5400;  // 約 96×56，隨畫幅改變長寬
const COARSE = 1900;  // 初評解析度；入選者再以 PIXELS 重評
const NEAR = 0.02;
const CLS = { out: 0, land: 1, green: 2, water: 3, road: 4, farm: 5 };
const TERRAIN = 1, SLAB = 1 << 14, BLD = 1 << 15;
// 介面安全框（0–1，左上為原點）：下緣約 9% 是工具列，左上是標題。
export const SAFE = { l: .04, r: .96, t: .07, b: .885 };
const TITLE = { r: .3, b: .12 };
// 白天可建議的時刻；避開日出落前後過暗與正午頂光。
const DAY_TIMES = [.1, .13, .17, .23, .57, .63, .67, .7];

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const num = (v, d = 0) => Number.isFinite(v) ? v : d;
const r3 = v => Math.round(v * 1000) / 1000;
const mod360 = a => ((a % 360) + 360) % 360;
const signed = (a, b) => mod360(a - b + 180) - 180;
const angDiff = (a, b) => Math.abs(signed(a, b));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// 梯形得分：a→b 上升、b–c 滿分、c→d 下降。
const band = (x, a, b, c, d) => x <= a || x >= d ? 0 : x < b ? (x - a) / (b - a) : x <= c ? 1 : (d - x) / (d - c);

export function defaultSunAt(T) {
  const s = Math.min(1, T / .8);
  return { az: 75 + 210 * s, el: Math.max(1.5, Math.min(62 * Math.sin(Math.PI * s), 36 + 14 * Math.sin(Math.PI * s))) };
}
const lensScale = fov => Math.tan(16 * RAD) / Math.tan(fov / 2 * RAD);
const narrow = aspect => Math.max(1, .85 / aspect);

// ---------- 場景：粗網格、建物盒、表面高度格 ----------
function cleanRing(ring) {
  if (!Array.isArray(ring)) return null;
  const pts = ring.filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length > 1 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1]) pts.pop();
  if (pts.length < 3) return null;
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  if (Math.abs(a) < 1) return null;
  return a > 0 ? pts : pts.reverse();
}

export function prepareScene(input = {}) {
  const meta = input.meta || {};
  const size = meta.size_m > 0 ? meta.size_m : 2400;
  const half = size / 2, ex = clamp(num(input.exag, 1), .2, 5), SY = S * ex;
  const sea = Number.isFinite(input.sea) ? input.sea : null;
  const raw = typeof input.heightAt === 'function' ? input.heightAt : () => 0;
  const heightAt = (x, y) => num(raw(x, y));
  const ring = cleanRing(input.clipRing);

  const M = MESH + 1, step = size / MESH;
  const hz = new Float32Array(M * M);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) hz[i * M + j] = heightAt(-half + j * step, half - i * step);
  const n = DSM, cell = size / n;
  const cls = new Uint8Array(n * n), gy = new Float32Array(n * n), top = new Float32Array(n * n);

  const xs = [];
  const scan = (rings, paint) => {
    let lo = Infinity, hi = -Infinity;
    for (const r of rings) for (const p of r) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
    const i0 = Math.max(0, Math.ceil((half - hi) / cell - .5)), i1 = Math.min(n - 1, Math.floor((half - lo) / cell - .5));
    for (let i = i0; i <= i1; i++) {
      const y = half - (i + .5) * cell;
      xs.length = 0;
      for (const r of rings) for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
        const ya = r[a][1], yb = r[b][1];
        if ((ya > y) !== (yb > y)) xs.push(r[a][0] + (y - ya) * (r[b][0] - r[a][0]) / (yb - ya));
      }
      if (xs.length > 2) xs.sort((p, q) => p - q);
      else if (xs.length === 2 && xs[0] > xs[1]) { const t = xs[0]; xs[0] = xs[1]; xs[1] = t; }
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const j0 = Math.max(0, Math.ceil((xs[k] + half) / cell - .5)), j1 = Math.min(n - 1, Math.floor((xs[k + 1] + half) / cell - .5));
        for (let j = j0; j <= j1; j++) paint(i * n + j);
      }
    }
  };
  const ringsOf = f => Array.isArray(f?.rings) ? f.rings.filter(r => Array.isArray(r) && r.length > 2) : [];

  if (ring) scan([ring], k => { cls[k] = CLS.land; });
  else cls.fill(CLS.land);
  for (let i = 0; i < n; i++) {
    const fi = clamp((i + .5) * MESH / n, 0, MESH - 1e-6), a = Math.floor(fi), u = fi - a;
    for (let j = 0; j < n; j++) {
      const fj = clamp((j + .5) * MESH / n, 0, MESH - 1e-6), b = Math.floor(fj), v = fj - b, k = a * M + b;
      const h = (hz[k] * (1 - v) + hz[k + 1] * v) * (1 - u) + (hz[k + M] * (1 - v) + hz[k + M + 1] * v) * u;
      const o = i * n + j;
      gy[o] = h * SY;
      if (sea !== null && h < sea - .02 && cls[o]) { cls[o] = CLS.water; gy[o] = sea * SY; }
    }
  }
  const greens = new Set(['wood', 'forest', 'scrub', 'heath', 'grass', 'park', 'nature_reserve', 'garden']);
  const farms = new Set(['farmland', 'farm', 'orchard', 'vineyard', 'plant_nursery', 'allotments']);
  for (const f of input.landuse || []) {
    const c = greens.has(f?.k) ? CLS.green : farms.has(f?.k) ? CLS.farm : 0;
    if (c) scan(ringsOf(f), k => { if (cls[k] === CLS.land) cls[k] = c; });
  }
  for (const w of input.water || []) {
    const rings = ringsOf(w);
    if (!rings.length) continue;
    let lvl = w.level;
    if (!Number.isFinite(lvl)) {
      lvl = Infinity;
      for (const [x, y] of rings[0]) lvl = Math.min(lvl, heightAt(clamp(x, -half, half), clamp(y, -half, half)));
      lvl -= .3;
    }
    scan(rings, k => { if (cls[k]) { cls[k] = CLS.water; gy[k] = lvl * SY; } });
  }
  const roads = [];
  for (const r of input.roads || []) {
    if (!Array.isArray(r?.pts) || r.pts.length < 2 || !(r.w >= 7)) continue;
    roads.push(r);
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], len = Math.hypot(bx - ax, by - ay), m = Math.ceil(len / cell);
      if (!(m < 4096)) continue;
      for (let q = 0; q <= m; q++) {
        const x = ax + (bx - ax) * q / (m || 1), y = ay + (by - ay) * q / (m || 1);
        const j = Math.floor((x + half) / cell), i2 = Math.floor((half - y) / cell);
        if (j < 0 || i2 < 0 || j >= n || i2 >= n) continue;
        const k = i2 * n + j;
        if (cls[k] && cls[k] !== CLS.water) cls[k] = CLS.road;
      }
    }
  }
  top.set(gy);
  const cellAt = (X, Z) => {
    const j = Math.floor((X / S + half) / cell), i = Math.floor((Z / S + half) / cell);
    return j < 0 || i < 0 || j >= n || i >= n ? -1 : i * n + j;
  };

  // 建物以最長邊定向的盒子近似；L 形等低填滿率者等比縮小，保住投影面積。
  const src = Array.isArray(input.blds) ? input.blds : [], cap = src.length;
  const box = new Float32Array(cap * 8), bh = new Float32Array(cap), barea = new Float32Array(cap), index = new Int32Array(cap);
  const topZ = new Float32Array(cap).fill(NaN);
  let nb = 0;
  for (let q = 0; q < cap; q++) {
    const b = src[q], r = b?.rings?.[0];
    if (!Array.isArray(r) || r.length < 3 || !Number.isFinite(b.h)) continue;
    let area = 0, best = -1, c = 1, s = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const dx = r[i][0] - r[j][0], dy = r[i][1] - r[j][1], l = dx * dx + dy * dy;
      area += r[j][0] * r[i][1] - r[i][0] * r[j][1];
      if (l > best) { best = l; c = dx; s = dy; }
    }
    area = Math.abs(area) / 2;
    const l = Math.sqrt(best);
    if (!(l > .1) || !(area > 1)) continue;
    c /= l; s /= l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of r) {
      const u = x * c + y * s, v = y * c - x * s;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2, x = um * c - vm * s, y = um * s + vm * c;
    const fill = clamp(area / Math.max(1, (u1 - u0) * (v1 - v0)), .2, 1), k = fill < .75 ? Math.sqrt(fill / .85) : 1;
    const home = cellAt(x * S, -y * S);
    if (home < 0 || !cls[home]) continue;
    // 與 buildingGeometry 相同：頂部＝地面平均＋樓高，牆腳落到最低處；坡地上半埋的房子才不會消失。最多取四個角。
    let low = Infinity, sum = 0, m = 0;
    for (let i = 0, e = Math.ceil(r.length / 4); i < r.length; i += e) { const g = heightAt(clamp(r[i][0], -half, half), clamp(r[i][1], -half, half)); sum += g; m++; if (g < low) low = g; }
    const ground = sum / m;
    const host = b.on !== undefined && Number.isFinite(topZ[b.on]) ? topZ[b.on] : null;
    let zt = input.tops?.[q];
    if (!Number.isFinite(zt)) zt = (host ?? ground) + b.h;
    topZ[q] = zt;
    const zb = host !== null ? host : b.min_h > 0 ? ground + b.min_h : low - .6;
    if (!(zt > zb)) continue;
    const o = nb * 8;
    box[o] = x * S; box[o + 1] = -y * S; box[o + 2] = (u1 - u0) / 2 * k * S; box[o + 3] = (v1 - v0) / 2 * k * S;
    box[o + 4] = c; box[o + 5] = s; box[o + 6] = zb * SY; box[o + 7] = zt * SY;
    bh[nb] = zt - ground; barea[nb] = area; index[nb] = q;
    const hx = box[o + 2] / S, hy = box[o + 3] / S, ax = Math.abs(c) * hx + Math.abs(s) * hy, ay = Math.abs(s) * hx + Math.abs(c) * hy;
    const j0 = Math.max(0, Math.ceil((x - ax + half) / cell - .5)), j1 = Math.min(n - 1, Math.floor((x + ax + half) / cell - .5));
    const i0 = Math.max(0, Math.ceil((half - y - ay) / cell - .5)), i1 = Math.min(n - 1, Math.floor((half - y + ay) / cell - .5));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const dx = -half + (j + .5) * cell - x, dy = half - (i + .5) * cell - y;
      if (Math.abs(dx * c + dy * s) <= hx && Math.abs(dy * c - dx * s) <= hy) {
        const g = i * n + j;
        if (cls[g] && zt * SY > top[g]) top[g] = zt * SY;
      }
    }
    nb++;
  }

  // 建物依位置分塊並存外接球；近景時整塊落在視錐外就不必逐棟計算。
  const BK = 12, blockOf = new Uint8Array(nb), start = new Int32Array(BK * BK + 1), perm = new Int32Array(nb), ball = new Float32Array(BK * BK * 4), rad = new Float32Array(nb);
  for (let q = 0; q < nb; q++) {
    const o = q * 8;
    rad[q] = Math.hypot(box[o + 2], box[o + 3], (box[o + 7] - box[o + 6]) / 2);
    blockOf[q] = clamp(Math.floor((box[o + 1] / S + half) / size * BK), 0, BK - 1) * BK + clamp(Math.floor((box[o] / S + half) / size * BK), 0, BK - 1);
    start[blockOf[q] + 1]++;
  }
  for (let b = 0; b < BK * BK; b++) start[b + 1] += start[b];
  const fillAt = start.slice();
  for (let q = 0; q < nb; q++) perm[fillAt[blockOf[q]]++] = q;
  for (let b = 0; b < BK * BK; b++) {
    const m = start[b + 1] - start[b];
    if (!m) continue;
    for (let e = start[b]; e < start[b + 1]; e++) { const o = perm[e] * 8; ball[b * 4] += box[o] / m; ball[b * 4 + 1] += (box[o + 6] + box[o + 7]) / 2 / m; ball[b * 4 + 2] += box[o + 1] / m; }
    for (let e = start[b]; e < start[b + 1]; e++) { const o = perm[e] * 8; ball[b * 4 + 3] = Math.max(ball[b * 4 + 3], rad[perm[e]] + Math.hypot(box[o] - ball[b * 4], (box[o + 6] + box[o + 7]) / 2 - ball[b * 4 + 1], box[o + 1] - ball[b * 4 + 2])); }
  }

  // 顯示網格：水域頂點抬到水面；三角面法線與平面常數每次構圖只算一次。
  const vy = new Float32Array(M * M);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
    const g = Math.min(n - 1, Math.floor(i * n / MESH)) * n + Math.min(n - 1, Math.floor(j * n / MESH));
    vy[i * M + j] = cls[g] === CLS.water ? gy[g] : hz[i * M + j] * SY;
  }
  const inside = new Uint8Array(MESH * MESH), tri = new Float32Array(MESH * MESH * 8), st = step * S;
  let cells = 0;
  for (let i = 0; i < MESH; i++) for (let j = 0; j < MESH; j++) {
    const g = Math.floor((i + .5) * n / MESH) * n + Math.floor((j + .5) * n / MESH), q = i * MESH + j;
    if (!cls[g]) continue;
    inside[q] = 1; cells++;
    const k = i * M + j, a = vy[k], b = vy[k + 1], c = vy[k + M], d = vy[k + M + 1];
    const X = (-half + j * step) * S, Z = (-half + i * step) * S;
    // 兩個三角面：NW-SW-NE 與 NE-SW-SE。
    for (const [t, gx, gz, px, pz, h] of [[0, (b - a) / st, (c - a) / st, X, Z, a], [4, (d - c) / st, (d - b) / st, X + st, Z + st, d]]) {
      const l = Math.hypot(gx, 1, gz), nx = -gx / l, ny = 1 / l, nz = -gz / l;
      tri[q * 8 + t] = nx; tri[q * 8 + t + 1] = ny; tri[q * 8 + t + 2] = nz; tri[q * 8 + t + 3] = nx * px + ny * h + nz * pz;
    }
  }

  let lo = Infinity, hm = 0, ux = 0, uy = 0;
  for (let k = 0; k < hz.length; k++) { if (hz[k] < lo) lo = hz[k]; hm += hz[k] / hz.length; }
  // 整體上坡方向：全景相機放在低的那一側。
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) { const v = hz[i * M + j] - hm; ux += v * (j - MESH / 2); uy += v * (MESH / 2 - i); }
  const uphill = ux || uy ? mod360(Math.atan2(ux, uy) / RAD) : 0;
  const bottom = sea === null ? -.22 : Math.min(-.22, lo * SY - .06);
  const outline = [];
  if (ring) {
    const every = Math.max(1, Math.ceil(ring.length / 96));
    for (let i = 0; i < ring.length; i += every) outline.push([clamp(ring[i][0], -half, half), clamp(ring[i][1], -half, half)]);
  } else for (const [ax, ay, bx, by] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
    for (let q = 0; q < 12; q++) outline.push([(ax + (bx - ax) * q / 12) * half, (ay + (by - ay) * q / 12) * half]);
  }
  const surfaceY = (x, y) => {
    const g = Math.min(n - 1, Math.floor((half - y) / cell)) * n + Math.min(n - 1, Math.floor((x + half) / cell));
    return cls[g] === CLS.water ? gy[g] : heightAt(x, y) * SY;
  };
  const slab = outline.map(([x, y]) => ({ X: x * S, Z: -y * S, Y: surfaceY(x, y) }));

  // 全景框入用的控制點：外框上下緣，加上分塊最高點。
  const hull = [];
  for (const p of slab) hull.push(p.X, p.Y, p.Z, p.X, bottom, p.Z);
  const bk = 15, w = n / bk;
  for (let a = 0; a < bk; a++) for (let b = 0; b < bk; b++) {
    let m = -1;
    for (let i = a * w; i < (a + 1) * w; i++) for (let j = b * w; j < (b + 1) * w; j++) {
      const k = i * n + j;
      if (cls[k] && (m < 0 || top[k] > top[m])) m = k;
    }
    if (m >= 0) hull.push((-half + (m % n + .5) * cell) * S, top[m], (-half + (Math.floor(m / n) + .5) * cell) * S);
  }
  let cx = 0, cz = 0, cy = 0, area = 0, water = 0;
  for (let i = 0; i < n; i += 3) for (let j = 0; j < n; j += 3) {
    const k = i * n + j;
    if (!cls[k]) continue;
    area++; cx += j; cz += i; cy += gy[k];
    if (cls[k] === CLS.water) water++;
  }
  if (!area) { area = 1; cx = cz = n / 2; }
  const centre = [(-half + (cx / area + .5) * cell) * S, cy / area, (-half + (cz / area + .5) * cell) * S];
  return { size, half, ex, SY, sea, KS: size / 2400, M, n, cell, hz, cls, gy, top, cellAt, heightAt, surfaceY, src, nb, box, bh, barea, index,
    vy, inside, tri, start, perm, ball, rad, uphill, bottom, ring, outline, slab, hull, centre, cells, waterShare: water / area, roads, input };
}

// ---------- 陰影：沿太陽方向一次掃過表面高度格，得到每格的影子上緣 ----------
function shadowField(scene, sun) {
  const { n, cell, cls, top } = scene, sh = new Float32Array(n * n).fill(-1e3);
  const az = sun.az * RAD, el = sun.el * RAD, hx = Math.sin(az), hz = -Math.cos(az);
  const alongX = Math.abs(hx) >= Math.abs(hz), lead = alongX ? hx : hz, side = (alongX ? hz : hx) / Math.abs(lead);
  const dir = lead > 0 ? 1 : -1, drop = cell * S * Math.hypot(1, side) * Math.tan(el);
  const si = alongX ? 1 : n, sj = alongX ? n : 1; // si：沿太陽方向；sj：橫向
  const ceil = scene.ceil ||= new Float32Array(n * n);
  for (let a = 0; a < n; a++) {
    // 沿數位直線傳遞，每格只有一個整數上游格；若在相鄰格間內插，矮房子的短影會被抹掉。
    const p = dir > 0 ? n - 1 - a : a, up = p + dir, shift = Math.round(a * side) - Math.round((a - 1) * side);
    for (let b = 0, k = p * si, h = up * si + shift * sj; b < n; b++, k += sj, h += sj) {
      const f = b + shift;
      if (a && f >= 0 && f < n) sh[k] = ceil[h] - drop;
      ceil[k] = Math.max(sh[k], cls[k] ? top[k] : -1e3);
    }
  }
  const ce = Math.cos(el);
  return { az: sun.az, el: sun.el, sh, lx: ce * hx, ly: Math.sin(el), lz: ce * hz };
}

// ---------- 相機 ----------
function cameraOf(view, aspect) {
  const a = view.az * RAD, e = view.el * RAD, sa = Math.sin(a), ca = Math.cos(a), se = Math.sin(e), ce = Math.cos(e);
  const d = [ce * sa, se, -ce * ca], ty = Math.tan(view.fov / 2 * RAD);
  return { d, r: [-ca, 0, -sa], u: [-sa * se, ce, ca * se], f: [-d[0], -d[1], -d[2]], ty, tx: ty * aspect,
    C: [view.T[0] + d[0] * view.D, view.T[1] + d[1] * view.D, view.T[2] + d[2] * view.D] };
}

function createRaster(scene, W, H) {
  const { M, vy, inside, tri, half, size, slab, bottom, box, start, perm, ball, rad } = scene;
  const iw = new Float32Array(W * H), id = new Int32Array(W * H);
  const va = new Float32Array(M * M), vb = new Float32Array(M * M), vw = new Float32Array(M * M);
  const ina = new Float64Array(8), inb = new Float64Array(8), inw = new Float64Array(8);
  const cla = new Float64Array(12), clb = new Float64Array(12), clw = new Float64Array(12);
  const qx = new Float64Array(12), qy = new Float64Array(12);
  let cam, X0, Y0, KX, KY;

  // 凸多邊形：平面在螢幕上的 1/w 是線性的，直接由法線求係數，不解方程也不會在側面退化。
  function poly(m, nr, nu, nf, den, code) {
    let a = ina, b = inb, w = inw, clip = false;
    for (let k = 0; k < m; k++) if (w[k] < NEAR) { clip = true; break; }
    if (clip) {
      let c = 0;
      for (let k = 0, p = m - 1; k < m; p = k++) {
        if ((w[k] >= NEAR) !== (w[p] >= NEAR)) {
          const t = (NEAR - w[p]) / (w[k] - w[p]);
          cla[c] = a[p] + (a[k] - a[p]) * t; clb[c] = b[p] + (b[k] - b[p]) * t; clw[c++] = NEAR;
        }
        if (w[k] >= NEAR) { cla[c] = a[k]; clb[c] = b[k]; clw[c++] = w[k]; }
      }
      if (c < 3) return;
      m = c; a = cla; b = clb; w = clw;
    }
    let y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < m; k++) {
      qx[k] = (a[k] / (w[k] * cam.tx) * .5 + .5) * W;
      const y = qy[k] = (.5 - b[k] / (w[k] * cam.ty) * .5) * H;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const i0 = Math.max(0, Math.ceil(y0 - .5)), i1 = Math.min(H - 1, Math.ceil(y1 - .5) - 1);
    if (i0 > i1) return;
    const A = (nf + X0 * nr + Y0 * nu) / den, Bx = KX * nr / den, By = KY * nu / den;
    for (let i = i0; i <= i1; i++) {
      const y = i + .5;
      let l = Infinity, r = -Infinity;
      for (let k = 0, p = m - 1; k < m; p = k++) {
        const ya = qy[k], yb = qy[p];
        if ((ya > y) !== (yb > y)) {
          const x = qx[k] + (y - ya) * (qx[p] - qx[k]) / (yb - ya);
          if (x < l) l = x; if (x > r) r = x;
        }
      }
      const j0 = Math.max(0, Math.ceil(l - .5)), j1 = Math.min(W - 1, Math.ceil(r - .5) - 1);
      let z = A + By * i + Bx * j0, o = i * W + j0;
      for (let j = j0; j <= j1; j++, o++, z += Bx) if (z > iw[o]) { iw[o] = z; id[o] = code; }
    }
  }

  function draw(view, aspect) {
    cam = cameraOf(view, aspect);
    iw.fill(0); id.fill(0);
    const { r, u, f, C, tx, ty } = cam;
    X0 = (1 / W - 1) * tx; KX = 2 / W * tx; Y0 = (1 - 1 / H) * ty; KY = -2 / H * ty;
    const st = size / MESH * S, h = half * S;
    for (let i = 0, k = 0; i < M; i++) for (let j = 0; j < M; j++, k++) {
      const x = -h + j * st - C[0], y = vy[k] - C[1], z = -h + i * st - C[2];
      va[k] = x * r[0] + z * r[2]; vb[k] = x * u[0] + y * u[1] + z * u[2]; vw[k] = x * f[0] + y * f[1] + z * f[2];
    }
    for (let i = 0; i < MESH; i++) for (let j = 0; j < MESH; j++) {
      const q = i * MESH + j;
      if (!inside[q]) continue;
      const k = i * M + j, k1 = k + 1, k2 = k + M, k3 = k2 + 1;
      const w0 = vw[k], w1 = vw[k1], w2 = vw[k2], w3 = vw[k3];
      if (w0 < NEAR && w1 < NEAR && w2 < NEAR && w3 < NEAR) continue;
      // 視錐外快速略過（四點都在同一側）。
      const a0 = va[k], a1 = va[k1], a2 = va[k2], a3 = va[k3], b0 = vb[k], b1 = vb[k1], b2 = vb[k2], b3 = vb[k3];
      if (a0 > w0 * tx && a1 > w1 * tx && a2 > w2 * tx && a3 > w3 * tx || a0 < -w0 * tx && a1 < -w1 * tx && a2 < -w2 * tx && a3 < -w3 * tx) continue;
      if (b0 > w0 * ty && b1 > w1 * ty && b2 > w2 * ty && b3 > w3 * ty || b0 < -w0 * ty && b1 < -w1 * ty && b2 < -w2 * ty && b3 < -w3 * ty) continue;
      for (let t = 0; t < 2; t++) {
        const o = q * 8 + t * 4, nx = tri[o], ny = tri[o + 1], nz = tri[o + 2];
        const den = tri[o + 3] - (nx * C[0] + ny * C[1] + nz * C[2]);
        if (den >= -1e-9) continue;
        if (t) { ina[0] = a1; inb[0] = b1; inw[0] = w1; ina[1] = a2; inb[1] = b2; inw[1] = w2; ina[2] = a3; inb[2] = b3; inw[2] = w3; }
        else { ina[0] = a0; inb[0] = b0; inw[0] = w0; ina[1] = a2; inb[1] = b2; inw[1] = w2; ina[2] = a1; inb[2] = b1; inw[2] = w1; }
        poly(3, nx * r[0] + nz * r[2], nx * u[0] + ny * u[1] + nz * u[2], nx * f[0] + ny * f[1] + nz * f[2], den, TERRAIN + q * 2 + t);
      }
    }
    for (let q = 0; q < slab.length; q++) {
      const p = slab[q], e = slab[(q + 1) % slab.length], dx = e.X - p.X, dz = e.Z - p.Z, l = Math.hypot(dx, dz);
      if (l < 1e-6) continue;
      const nx = -dz / l, nz = dx / l, den = nx * (p.X - C[0]) + nz * (p.Z - C[2]);
      if (den >= -1e-9) continue;
      let m = 0;
      for (const [P, Y] of [[p, p.Y], [e, e.Y], [e, bottom], [p, bottom]]) {
        const x = P.X - C[0], y = Y - C[1], z = P.Z - C[2];
        ina[m] = x * r[0] + z * r[2]; inb[m] = x * u[0] + y * u[1] + z * u[2]; inw[m++] = x * f[0] + y * f[1] + z * f[2];
      }
      poly(4, nx * r[0] + nz * r[2], nx * u[0] + nz * u[2], nx * f[0] + nz * f[2], den, SLAB + q);
    }
    const nx = 1 / Math.hypot(1, tx), ny = 1 / Math.hypot(1, ty);
    for (let g = 0; g + 1 < start.length; g++) {
      if (start[g] === start[g + 1]) continue;
      const gx = ball[g * 4] - C[0], gy = ball[g * 4 + 1] - C[1], gz = ball[g * 4 + 2] - C[2], R = ball[g * 4 + 3];
      const gw = gx * f[0] + gy * f[1] + gz * f[2];
      if (gw < NEAR - R || (Math.abs(gx * r[0] + gz * r[2]) - gw * tx) * nx > R || (Math.abs(gx * u[0] + gy * u[1] + gz * u[2]) - gw * ty) * ny > R) continue;
      for (let e = start[g]; e < start[g + 1]; e++) {
        const q = perm[e], o = q * 8, y0 = box[o + 6], y1 = box[o + 7];
        const x = box[o] - C[0], z = box[o + 1] - C[2], hy = (y1 - y0) / 2, y = y0 + hy - C[1];
        const w = x * f[0] + y * f[1] + z * f[2], wn = w - rad[q];
        if (w < NEAR) continue;
        const a = x * r[0] + z * r[2], b = x * u[0] + y * u[1] + z * u[2];
        const px = (a / (w * tx) * .5 + .5) * W, py = (.5 - b / (w * ty) * .5) * H;
        // 沒有任何像素中心落在外接範圍內就跳過；遠景多數小建物在此結束，統計仍無偏。
        if (wn > NEAR) {
          const m = rad[q] / (wn * ty) * .5 * H + .02;
          if (px + m < 0 || py + m < 0 || px - m > W || py - m > H || Math.ceil(px - m - .5) > Math.floor(px + m - .5) || Math.ceil(py - m - .5) > Math.floor(py + m - .5)) continue;
        }
        const hx = box[o + 2], hv = box[o + 3], c = box[o + 4], s = box[o + 5];
        // U=(c,0,-s)、V=(-s,0,-c) 在相機座標的分量。
        const Ua = c * r[0] - s * r[2], Ub = c * u[0] - s * u[2], Uw = c * f[0] - s * f[2];
        const Va = -s * r[0] - c * r[2], Vb = -s * u[0] - c * u[2], Vw = -s * f[0] - c * f[2];
        const near = w - Math.abs(Uw) * hx - Math.abs(Vw) * hv - Math.abs(f[1]) * hy;
        if (near < NEAR) continue;
        const rx = (Math.abs(Ua) * hx + Math.abs(Va) * hv) / (near * tx) * .5 * W + .02, ry = (Math.abs(Ub) * hx + Math.abs(Vb) * hv + u[1] * hy) / (near * ty) * .5 * H + .02;
        if (px + rx < 0 || py + ry < 0 || px - rx > W || py - ry > H || Math.ceil(px - rx - .5) > Math.floor(px + rx - .5) || Math.ceil(py - ry - .5) > Math.floor(py + ry - .5)) continue;
        const code = BLD + q * 8, UX = Ua * hx, UY = Ub * hx, UW = Uw * hx, VX = Va * hv, VY = Vb * hv, VW = Vw * hv, HY = u[1] * hy, HW = f[1] * hy;
        if (y + hy < 0) {
          ina[0] = a - UX - VX; inb[0] = b - UY - VY + HY; inw[0] = w - UW - VW + HW;
          ina[1] = a + UX - VX; inb[1] = b + UY - VY + HY; inw[1] = w + UW - VW + HW;
          ina[2] = a + UX + VX; inb[2] = b + UY + VY + HY; inw[2] = w + UW + VW + HW;
          ina[3] = a - UX + VX; inb[3] = b - UY + VY + HY; inw[3] = w - UW + VW + HW;
          poly(4, 0, u[1], f[1], y + hy, code);
        }
        const Uq = c * x - s * z, Vq = -s * x - c * z;
        for (let d = 0; d < 4; d++) {
          const sg = d & 1 ? -1 : 1, onU = d < 2, den = sg * (onU ? Uq : Vq) + (onU ? hx : hv);
          if (den >= -1e-9) continue;
          const A = onU ? UX : VX, B = onU ? UY : VY, G = onU ? UW : VW, A2 = onU ? VX : UX, B2 = onU ? VY : UY, G2 = onU ? VW : UW;
          const fa = a + sg * A, fb = b + sg * B, fw = w + sg * G;
          ina[0] = fa - A2; inb[0] = fb - B2 - HY; inw[0] = fw - G2 - HW;
          ina[1] = fa + A2; inb[1] = fb + B2 - HY; inw[1] = fw + G2 - HW;
          ina[2] = fa + A2; inb[2] = fb + B2 + HY; inw[2] = fw + G2 + HW;
          ina[3] = fa - A2; inb[3] = fb - B2 + HY; inw[3] = fw - G2 + HW;
          poly(4, sg * (onU ? Ua : Va), sg * (onU ? Ub : Vb), sg * (onU ? Uw : Vw), den, code + 1 + d);
        }
      }
    }
    return cam;
  }
  return { W, H, iw, id, draw };
}

// ---------- 主體 ----------
function axisOf(xx, yy, xy) { // 主軸方位（0–180，北起順時針）與細長度 0–1
  const t = Math.hypot(xx - yy, 2 * xy), sum = xx + yy;
  if (!(sum > 0)) return { az: 0, long: 0 };
  const ang = Math.atan2(2 * xy, xx - yy) / 2;
  return { az: mod360(90 - ang / RAD) % 180, long: t / sum };
}

export function findSubjects(scene) {
  const { size, half, src, nb, box, bh, barea, index, cls, n, cell, gy, hz, M, SY, ex, KS, heightAt } = scene;
  const out = [], guides = [];
  const G = 24, gs = size / G, mass = new Float64Array(G * G), foot = new Float64Array(G * G);
  let lmBox = -1, tallest = -1;
  for (let q = 0; q < nb; q++) {
    const b = src[index[q]];
    if (b.on !== undefined) continue;
    if (tallest < 0 || bh[q] > bh[tallest]) tallest = q;
    if (b.lm && (lmBox < 0 || bh[q] * barea[q] > bh[lmBox] * barea[lmBox])) lmBox = q;
  }
  let second = 0;
  for (let q = 0; q < nb; q++) if (q !== tallest && src[index[q]].on === undefined && Math.hypot(box[q * 8] - box[tallest * 8], box[q * 8 + 1] - box[tallest * 8 + 1]) > .06) second = Math.max(second, bh[q]);
  const lone = lmBox < 0 && tallest >= 0 && bh[tallest] >= 45 && bh[tallest] > second * 1.9 ? tallest : -1;
  for (let q = 0; q < nb; q++) {
    if (q === lmBox || q === lone || src[index[q]].on !== undefined) continue;
    const g = clamp(Math.floor((box[q * 8 + 1] / S + half) / gs), 0, G - 1) * G + clamp(Math.floor((box[q * 8] / S + half) / gs), 0, G - 1);
    mass[g] += bh[q] * barea[q] * Math.max(1, bh[q] / 3.2); // 高度 × 樓地板
    foot[g] += barea[q];
  }
  const blur = m => {
    const o = new Float64Array(G * G);
    for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
      let s = 0;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (i + a >= 0 && j + b >= 0 && i + a < G && j + b < G) s += m[(i + a) * G + j + b] * (a || b ? a && b ? .5 : .75 : 1);
      o[i * G + j] = s;
    }
    return o;
  };
  const massB = blur(mass), footB = blur(foot);
  const peak = Math.max(1, ...massB), footPeak = Math.max(1, ...footB);
  const builtAt = (x, y) => footB[clamp(Math.floor((half - y) / gs), 0, G - 1) * G + clamp(Math.floor((x + half) / gs), 0, G - 1)] / footPeak;

  const single = (q, kind, strength) => {
    const o = q * 8, b = src[index[q]], x = box[o] / S, y = -box[o + 1] / S;
    const R = Math.max(box[o + 2], box[o + 3]), y0 = box[o + 6], y1 = box[o + 7], pts = [];
    for (const [f, w] of [[.12, .5], [.4, 1], [.7, 1], [.96, 1]]) pts.push(box[o], y0 + (y1 - y0) * f, box[o + 1], Math.hypot(box[o + 2], box[o + 3]) + .012, w);
    out.push({ kind, name: b.lm_name || b.pn || (typeof b.t === 'string' ? b.t : null), at: [x, y], base: y0, top: y1, radius: R, strength, pts, own: new Set([q]) });
  };
  if (lmBox >= 0) single(lmBox, 'landmark', .75 + .25 * smooth(30, 160, bh[lmBox]));
  if (lone >= 0) single(lone, 'tower', .55 + .3 * smooth(45, 160, bh[lone]));

  // 高樓群；整區都是低樓時改取最密集聚落。
  const cluster = (grid, weight, kind) => {
    let g = -1;
    for (let k = 0; k < grid.length; k++) if (grid[k] > 0 && (g < 0 || grid[k] > grid[g])) g = k;
    if (g < 0) return null;
    let x = -half + (g % G + .5) * gs, y = half - (Math.floor(g / G) + .5) * gs, picks = [];
    for (let pass = 0; pass < 3; pass++) {
      let sx = 0, sy = 0, sw = 0;
      picks = [];
      for (let q = 0; q < nb; q++) {
        const bx = box[q * 8] / S, by = -box[q * 8 + 1] / S;
        if (q === lmBox || q === lone || src[index[q]].on !== undefined || Math.hypot(bx - x, by - y) > Math.max(150, .1 * size)) continue;
        const w = weight(q);
        sx += bx * w; sy += by * w; sw += w; picks.push(q);
      }
      if (!sw) return null;
      x = sx / sw; y = sy / sw;
    }
    let sw = 0, sr = 0, sh = 0, all = 0;
    for (const q of picks) { const w = weight(q); sw += w; sr += w * ((box[q * 8] / S - x) ** 2 + (-box[q * 8 + 1] / S - y) ** 2); sh += w * bh[q]; }
    for (let q = 0; q < nb; q++) if (src[index[q]].on === undefined && q !== lmBox && q !== lone) all += weight(q);
    picks.sort((a, b) => weight(b) - weight(a) || a - b);
    const chosen = picks.slice(0, 12), pts = [];
    let y0 = Infinity, y1 = -Infinity;
    for (const q of chosen) {
      const o = q * 8, w = weight(q) / sw;
      y0 = Math.min(y0, box[o + 6]); y1 = Math.max(y1, box[o + 7]);
      for (const f of [.45, .92]) pts.push(box[o], box[o + 6] + (box[o + 7] - box[o + 6]) * f, box[o + 1], Math.hypot(box[o + 2], box[o + 3]) + .012, w);
    }
    const tall = sh / sw, share = sw / all;
    return { kind, name: null, at: [x, y], base: y0, top: y1, radius: clamp(Math.sqrt(sr / sw) * 1.25, 70, .13 * size) * S, tall, count: picks.length, pts, own: new Set(chosen),
      strength: kind === 'towers' ? .3 + .45 * smooth(24, 90, tall) + .15 * smooth(.08, .4, share) : .25 + .35 * smooth(20, 160, picks.length) + .1 * smooth(.1, .5, share) };
  };
  const towers = cluster(massB, q => bh[q] * barea[q] * Math.max(1, bh[q] / 3.2), 'towers');
  if (towers && towers.tall >= 24 && !(out[0] && Math.hypot(towers.at[0] - out[0].at[0], towers.at[1] - out[0].at[1]) < .05 * size)) out.push(towers);
  else if (nb >= 12 && !(towers?.tall >= 24)) {
    const town = cluster(footB, q => barea[q], 'settlement');
    if (town && town.count >= 8) out.push(town);
  }

  let temple = -1;
  for (let q = 0; q < nb; q++) {
    const b = src[index[q]];
    if ((b.t || b.poi === 'temple') && b.on === undefined && (temple < 0 || barea[q] * bh[q] > barea[temple] * bh[temple])) temple = q;
  }
  if (temple >= 0 && barea[temple] >= 350) single(temple, 'temple', .3 + .35 * smooth(400, 2600, barea[temple]));

  // 水陸交界：取最大連通水體，再挑建物與中央性最高的岸點。
  const cs = 4, cn = Math.floor(n / cs), lab = new Int32Array(cn * cn), wet = k => cls[Math.floor(k / cn) * cs * n + cs / 2 * n + (k % cn) * cs + cs / 2] === CLS.water;
  let bigLab = 0, big = 0, next = 0, solid = 0;
  const queue = new Int32Array(cn * cn);
  for (let k = 0; k < cn * cn; k++) {
    if (cls[Math.floor(k / cn) * cs * n + cs / 2 * n + (k % cn) * cs + cs / 2]) solid++;
    if (lab[k] || !wet(k)) continue;
    let h = 0, t = 0; queue[t++] = k; lab[k] = ++next;
    while (h < t) {
      const p = queue[h++], c = p % cn;
      for (const q of [p - cn, p + cn, c ? p - 1 : -1, c < cn - 1 ? p + 1 : -1]) if (q >= 0 && q < cn * cn && !lab[q] && wet(q)) { lab[q] = next; queue[t++] = q; }
    }
    if (t > big) { big = t; bigLab = next; }
  }
  const share = solid ? big / solid : 0, pitch = cs * cell;
  const pos = k => [-half + (k % cn + .5) * pitch, half - (Math.floor(k / cn) + .5) * pitch];
  if (share > .012) {
    const shore = [];
    for (let k = 0; k < cn * cn; k++) {
      if (lab[k] === bigLab) continue;
      const c = k % cn, i = Math.floor(k / cn);
      if (!cls[i * cs * n + cs / 2 * n + c * cs + cs / 2] || lab[k] || !c || !i || c === cn - 1 || i === cn - 1) continue;
      if (lab[k - 1] === bigLab || lab[k + 1] === bigLab || lab[k - cn] === bigLab || lab[k + cn] === bigLab) shore.push(k);
    }
    let best = -1, bs = -1;
    for (const k of shore) {
      const [x, y] = pos(k), v = .6 * builtAt(x, y) + .4 * (1 - Math.hypot(x, y) / (half * 1.42));
      if (v > bs) { bs = v; best = k; }
    }
    if (best >= 0) {
      const [x, y] = pos(best), R = Math.max(220 * KS, 3 * pitch);
      let nx = 0, ny = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
      const near = shore.filter(k => { const p = pos(k); return Math.hypot(p[0] - x, p[1] - y) < R * 2.2; });
      for (const k of near) { const p = pos(k); sx += p[0]; sy += p[1]; }
      sx /= near.length; sy /= near.length;
      for (const k of near) { const p = pos(k); xx += (p[0] - sx) ** 2; yy += (p[1] - sy) ** 2; xy += (p[0] - sx) * (p[1] - sy); }
      const reach = Math.ceil(R / pitch), c = best % cn, r = Math.floor(best / cn);
      for (let i = Math.max(0, r - reach); i <= Math.min(cn - 1, r + reach); i++) for (let j = Math.max(0, c - reach); j <= Math.min(cn - 1, c + reach); j++) if (lab[i * cn + j] === bigLab) { nx += j - c; ny += r - i; }
      const line = near.map(pos), pts = [], Y = scene.surfaceY(x, y), ax = axisOf(xx, yy, xy);
      for (const p of line.filter((_, i) => i % Math.max(1, Math.ceil(line.length / 24)) === 0)) pts.push(p[0] * S, scene.surfaceY(p[0], p[1]) + .004, -p[1] * S, .05, 1);
      out.push({ kind: 'shore', name: null, at: [x, y], base: Y, top: Y + .03, radius: R * S * 1.15, strength: .25 + .5 * smooth(.012, .22, share), pts, own: new Set(), face: mod360(Math.atan2(nx, ny) / RAD), share });
      if (line.length >= 6 && ax.long > .55) guides.push({ kind: 'shore', az: ax.az, long: ax.long, line, at: [sx, sy], strength: .3 + .4 * smooth(.012, .2, share) });
    }
  }

  // 稜線與地形起伏。
  const zs = [];
  for (let i = 0; i < M; i += 2) for (let j = 0; j < M; j += 2) if (scene.inside[Math.min(MESH - 1, i) * MESH + Math.min(MESH - 1, j)]) zs.push(hz[i * M + j]);
  zs.sort((a, b) => a - b);
  const pct = f => zs.length ? zs[Math.floor((zs.length - 1) * f)] : 0, relief = pct(.98) - pct(.03);
  scene.relief = relief;
  if (relief * ex / size > .035) {
    const thr = pct(.8), step = size / MESH, hi = [];
    let sx = 0, sy = 0, sw = 0, xx = 0, yy = 0, xy = 0;
    for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
      const w = hz[i * M + j] - thr;
      if (w <= 0 || !scene.inside[Math.min(MESH - 1, i) * MESH + Math.min(MESH - 1, j)]) continue;
      const x = -half + j * step, y = half - i * step; hi.push([x, y, w]); sx += x * w; sy += y * w; sw += w;
    }
    sx /= sw; sy /= sw;
    for (const [x, y, w] of hi) { xx += w * (x - sx) ** 2; yy += w * (y - sy) ** 2; xy += w * (x - sx) * (y - sy); }
    const ax = axisOf(xx, yy, xy), dx = Math.sin(ax.az * RAD), dy = Math.cos(ax.az * RAD), line = [];
    const spread = Math.sqrt((xx + yy) / sw), bins = new Map();
    for (const [x, y, w] of hi) {
      const t = Math.round(((x - sx) * dx + (y - sy) * dy) / (step * 2));
      if (!bins.has(t) || bins.get(t)[2] < w) bins.set(t, [x, y, w]);
    }
    for (const t of [...bins.keys()].sort((a, b) => a - b)) line.push(bins.get(t));
    let crest = line[0];
    for (const p of line) if (p[2] > crest[2]) crest = p;
    const pts = [];
    for (const p of line) pts.push(p[0] * S, heightAt(p[0], p[1]) * SY + .01, -p[1] * S, .06, p[2]);
    // 低處方向：從稜線重心指向整體高度較低的一側，相機由低往高看。
    let lx = 0, ly = 0;
    for (let i = 0; i < M; i += 2) for (let j = 0; j < M; j += 2) if (hz[i * M + j] < pct(.45)) { lx += -half + j * step - sx; ly += half - i * step - sy; }
    out.push({ kind: 'ridge', name: null, at: [(sx + crest[0]) / 2, (sy + crest[1]) / 2], base: pct(.5) * SY, top: (thr + crest[2]) * SY, radius: clamp(spread, .1 * size, .3 * size) * S,
      strength: .25 + .5 * smooth(.035, .17, relief * ex / size), pts, own: new Set(), face: mod360(Math.atan2(lx, ly) / RAD), relief });
    if (ax.long > .45 && line.length >= 5) guides.push({ kind: 'ridge', az: ax.az, long: ax.long, line: line.map(p => [p[0], p[1]]), at: [sx, sy], strength: .3 + .35 * smooth(.035, .17, relief * ex / size) });
  }

  // 道路主軸：同名路段合併，取長、寬、直、兩側有建物者。
  const byName = new Map();
  scene.roads.forEach((r, i) => {
    const key = r.name || `#${i}`;
    let g = byName.get(key);
    if (!g) byName.set(key, g = { name: r.name || null, len: 0, c2: 0, s2: 0, w: 0, x: 0, y: 0, built: 0, pts: [] });
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
      if (!(l > 0) || Math.abs(ax) > half || Math.abs(ay) > half) continue;
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      g.len += l; g.c2 += (dx * dx - dy * dy) / l; g.s2 += 2 * dx * dy / l; g.w += r.w * l; g.x += mx * l; g.y += my * l; g.built += builtAt(mx, my) * l; g.pts.push([mx, my]);
    }
  });
  let street = null;
  for (const g of byName.values()) {
    if (g.len < .16 * size || g.pts.length < 3) continue;
    const straight = Math.hypot(g.c2, g.s2) / g.len, az = mod360(90 - Math.atan2(g.s2, g.c2) / 2 / RAD) % 180;
    const x = g.x / g.len, y = g.y / g.len, dx = Math.sin(az * RAD), dy = Math.cos(az * RAD);
    let t0 = Infinity, t1 = -Infinity;
    for (const p of g.pts) { const t = (p[0] - x) * dx + (p[1] - y) * dy; t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const reach = t1 - t0, score = smooth(.5, .97, straight) * Math.min(1, reach / (.6 * size)) * smooth(5, 22, g.w / g.len) * (.25 + .75 * g.built / g.len);
    if (straight < .8 || reach < .22 * size) continue;
    if (!street || score > street.score) street = { kind: 'street', name: g.name, az, long: straight, at: [x, y], score, reach,
      line: g.pts.map(p => [p, (p[0] - x) * dx + (p[1] - y) * dy]).sort((a, b) => a[1] - b[1]).map(p => p[0]) };
  }
  if (street) { street.strength = .2 + .6 * street.score; guides.push(street); }

  // 選區形狀主軸。
  let xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < n; i += 5) for (let j = 0; j < n; j += 5) if (cls[i * n + j]) {
    const x = -half + (j + .5) * cell - scene.centre[0] / S, y = half - (i + .5) * cell + scene.centre[2] / S; xx += x * x; yy += y * y; xy += x * y;
  }
  out.sort((a, b) => b.strength - a.strength);
  guides.sort((a, b) => b.strength - a.strength);
  return { subjects: out, guides, shape: axisOf(xx, yy, xy) };
}

// ---------- 鏡位幾何 ----------
// 四周控制點恰好落在安全框內的最近距離；閉式解，不必逐步逼近。
export function fitWhole(scene, az, el, fov, aspect, pad = 0) {
  const { hull, centre } = scene, a = az * RAD, e = el * RAD, sa = Math.sin(a), ca = Math.cos(a), se = Math.sin(e), ce = Math.cos(e);
  const ty = Math.tan(fov / 2 * RAD), tx = ty * aspect;
  const kx = (1 - 2 * (SAFE.l + pad)) * tx, kt = (1 - 2 * (SAFE.t + pad)) * ty, kb = (2 * (SAFE.b - pad) - 1) * ty;
  let ap = -Infinity, am = Infinity, bp = -Infinity, bm = Infinity;
  for (let i = 0; i < hull.length; i += 3) {
    const x = hull[i] - centre[0], y = hull[i + 1] - centre[1], z = hull[i + 2] - centre[2];
    const p = -x * ca - z * sa, q = -x * sa * se + y * ce + z * ca * se, c = x * ce * sa + y * se - z * ce * ca;
    ap = Math.max(ap, p + kx * c); am = Math.min(am, p - kx * c); bp = Math.max(bp, q + kt * c); bm = Math.min(bm, q - kb * c);
  }
  const dx = (ap - am) / (2 * kx), dy = (bp - bm) / (kt + kb), D = Math.max(dx, dy);
  const al = (ap + am) / 2, be = ((bp - kt * D) + (bm + kb * D)) / 2;
  const T = [centre[0] - ca * al - sa * se * be, centre[1] + ce * be, centre[2] - sa * al + ca * se * be];
  // 沿視線滑動目標不改變畫面：盡量貼近地面，但水平偏離中心不超過三成半徑，旋轉時才會繞著模型。
  const lim = .3 * scene.half * S, slide = (-be * se - clamp(-be / se, -lim, lim)) / ce;
  T[0] -= ce * sa * slide; T[1] -= se * slide; T[2] += ce * ca * slide;
  return { az, el, fov, D: D + slide, T };
}

// 讓主體中心落在畫面指定位置（NDC），目標與主體同深度，鏡頭對焦才會落在主體上。
function framePoint(P, az, el, fov, aspect, D, nx, ny) {
  const a = az * RAD, e = el * RAD, sa = Math.sin(a), ca = Math.cos(a), se = Math.sin(e), ce = Math.cos(e);
  const ty = Math.tan(fov / 2 * RAD), al = -nx * D * ty * aspect, be = -ny * D * ty;
  return { az, el, fov, D, T: [P[0] - ca * al - sa * se * be, P[1] + ce * be, P[2] - sa * al + ca * se * be] };
}

function lightPrior(az, sun) {
  return band(angDiff(az, sun.az), 25, 68, 122, 168) * (.55 + .45 * band(sun.el, 8, 19, 32, 62));
}

function candidates(scene, found, env) {
  const { aspect, fov, suns, prefer } = env, { KS, half } = scene, list = [];
  const wantAz = Number.isFinite(prefer?.az) ? [mod360(prefer.az)] : [], wantEl = Number.isFinite(prefer?.el) ? [clamp(prefer.el, 10, 75)] : [];
  const push = (intent, view, extra) => list.push({ id: `${intent}-${list.length}`, intent, view, ...extra });
  const bestTimes = az => {
    const v = suns.map((s, i) => [lightPrior(az, s) + (s.time === env.time ? .04 : 0), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const all = v.filter((p, i) => i < 4 && p[0] > v[0][0] - .4).map(p => p[1]);
    return { all, first: all.slice(0, v[1]?.[0] > v[0][0] - .15 ? 2 : 1) };
  };

  const turn = found.shape.long > .25 ? found.shape.az + 90 : 0;
  const steep = smooth(.03, .09, scene.relief * scene.ex / scene.size);
  const ways = Array.from({ length: 16 }, (_, k) => mod360(turn + 11.25 + k * 22.5))
    .map(az => [Math.max(...suns.map(s => lightPrior(az, s))) + .5 * steep * Math.cos((az - scene.uphill - 180) * RAD), az])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 10).sort((a, b) => a[1] - b[1]);
  // 直幅的寬度先到界，仰角提高才填得滿上下。
  for (const el of [...wantEl, ...(aspect < .8 ? [36, 50] : aspect < 1.25 ? [30, 42] : [26, 36])]) for (const [rank, az] of [...wantAz.map(a => [9, a]), ...ways]) {
    push('whole', fitWhole(scene, az, el, fov, aspect, aspect < 1 ? .03 : 0), {   // 直幅多留一點邊，底座不貼著紙邊
      times: bestTimes(az), subject: found.subjects[0] || null, rank });
  }

  const h = half * S;
  const onModel = (X, Z) => { const g = scene.cellAt(X, Z); return g >= 0 && scene.cls[g] > 0; };
  // 近景下緣若露出切塊邊，沿視線方向把目標往前推，讓近緣留在畫面外。
  const tuck = (v, lim) => {
    const { C, f, r, u, tx, ty } = cameraOf(v, aspect), fx = -Math.sin(v.az * RAD), fz = Math.cos(v.az * RAD), pts = [];
    for (const x of [-.85, 0, .85]) {
      const X = x * tx, Y = -.96 * ty, dy = f[1] + Y * u[1];
      if (dy >= 0) return v;
      const t = (v.T[1] - C[1]) / dy;
      pts.push([C[0] + t * (f[0] + X * r[0] + Y * u[0]), C[2] + t * (f[2] + X * r[2] + Y * u[2])]);
    }
    let best = -1, move = 0;
    for (let k = 0; k < 7; k++) {
      const m = lim * k / 6, ok = pts.reduce((c, p) => c + onModel(p[0] + fx * m, p[1] + fz * m), 0);
      if (ok > best) { best = ok; move = m; }
    }
    return { ...v, T: [v.T[0] + fx * move, v.T[1], v.T[2] + fz * move] };
  };
  // 引導鏡位若差一點就能容納整棟主地標，橫移到它完整入鏡；差太多就不勉強。
  const include = (v, s) => {
    if (s?.own.size !== 1) return v;
    const { C, f, r, tx } = cameraOf(v, aspect), dx = s.at[0] * S - C[0], dy = (s.base + s.top) / 2 - C[1], dz = -s.at[1] * S - C[2];
    const x = dx * r[0] + dz * r[2], w = dx * f[0] + dy * f[1] + dz * f[2], over = Math.abs(x) + s.radius - .88 * w * tx;
    if (!(w > NEAR) || over <= 0 || over > .3 * w * tx) return v;
    return { ...v, T: [v.T[0] + r[0] * Math.sign(x) * over, v.T[1], v.T[2] + r[2] * Math.sign(x) * over] };
  };
  // 相機背後與主體後方的模型縱深：後方太淺時背景會是空的。
  const behind = (P, az) => {
    const dx = -Math.sin(az * RAD), dz = Math.cos(az * RAD);
    let t = 0;
    while (t < h * 2.4) { const g = scene.cellAt(P[0] + dx * t, P[2] + dz * t); if (g < 0 || !scene.cls[g]) break; t += .05 * KS; }
    return t;
  };
  const ty = Math.tan(fov / 2 * RAD), tx = ty * aspect;
  found.subjects.slice(0, 4).forEach((s, rank) => {
    const tall = s.top - s.base, single = s.kind === 'landmark' || s.kind === 'tower' || s.kind === 'towers';
    const els = { landmark: [17, 27], tower: [17, 27], towers: [19, 29], temple: [30], settlement: [25, 36], shore: [21, 31], ridge: [15, 24] }[s.kind];
    const prior = [];
    for (let k = 0; k < 18; k++) {
      const az = k * 20 + 5;
      let p = Math.max(...suns.map(q => lightPrior(az, q))) + .8 * smooth(.2 * h, 1.1 * h, behind([s.at[0] * S, 0, -s.at[1] * S], az));
      if (s.kind === 'shore') p += .7 * Math.max(band(angDiff(az, s.face), -1, 0, 45, 85), .8 * band(angDiff(az, s.face + 180), -1, 0, 40, 75));
      if (s.kind === 'ridge') p += .8 * band(angDiff(az, s.face), -1, 0, 50, 100);
      prior.push([p, az]);
    }
    prior.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const keep = [...wantAz.map(a => [9, a]), ...prior.slice(0, rank ? 4 : 6)];
    for (const [p, az] of keep) for (const el of [...wantEl, ...els]) for (const loose of rank || !single ? [1] : [1, 1.65]) {
      const share = single ? .6 : s.kind === 'temple' ? .16 : .3;
      let D = Math.max(tall * Math.cos(el * RAD) / (share * 2 * ty), 2 * s.radius / ((single ? .55 : s.kind === 'temple' ? .34 : .78) * 2 * tx)) * loose;
      D = clamp(D, ({ landmark: .45, temple: .55, tower: .6, towers: .95, settlement: 1.3 }[s.kind] || 1.05) * KS, 3.4 * KS * narrow(aspect));
      const times = bestTimes(az), sun = suns[times.all[0]];
      // 影子落下的那側多留空間。
      const side = -Math.sign(Math.sin(signed(sun.az, az) * RAD)) || 1;
      const P = [s.at[0] * S, s.base + tall * (single ? .5 : .35), -s.at[1] * S];
      push('feature', tuck(framePoint(P, az, el, fov, aspect, D, side * (single ? .2 : .1), single ? .04 : .02), D * .16), { times, subject: s, side, rank: p + s.strength });
    }
  });

  const rise = found.subjects.reduce((v, s) => Math.max(v, s.top - s.base), 0); // 有高樓時目標往下放，頂端才留得住
  for (const g of found.guides.slice(0, 2)) {
    const L = g.line, m = L.length;
    for (const way of [0, 180]) for (const off of [-17, 17]) for (const el of [19, 28]) {
      const az = mod360(g.az + way + off), c = [Math.sin((g.az + way) * RAD), Math.cos((g.az + way) * RAD)];
      // 目標放在線的中段偏近，線從前景進入畫面往上三分之一延伸。
      let nt = -Infinity, ft = Infinity;
      for (const p of L) { const t = p[0] * c[0] + p[1] * c[1]; nt = Math.max(nt, t); ft = Math.min(ft, t); }
      const want = ft + (nt - ft) * .5;
      let at = L[m >> 1], bd = Infinity;
      for (const p of L) { const d = Math.abs(p[0] * c[0] + p[1] * c[1] - want); if (d < bd) { bd = d; at = p; } }
      const D = clamp((nt - ft) * S * .95, .95 * KS, 2.5 * KS * Math.sqrt(narrow(aspect)));
      const Y = scene.surfaceY(clamp(at[0], -half, half), clamp(at[1], -half, half));
      push('guide', include(tuck(framePoint([at[0] * S, Y, -at[1] * S], az, el, fov, aspect, D, 0, -clamp(.06 + .4 * rise / D, .06, .28)), D * .3), found.subjects[0]), { times: bestTimes(az), subject: found.subjects[0] || null, guide: g, rank: g.strength });
    }
  }
  return list;
}

function reject(scene, c, env) {
  const v = c.view, { KS, half, cls, top, n, cell } = scene;
  if (![v.D, v.az, v.el, ...v.T].every(Number.isFinite)) return '數值無效';
  if (v.el > 86 || v.el < 4) return '仰角超出範圍';
  if (v.D < .28 * KS) return '距離太近';
  if (v.D > 12 * narrow(env.aspect) * lensScale(v.fov) + 1e-9) return '超出最大距離';
  if (Math.hypot(v.T[0], v.T[2]) > half * S * 1.35) return '目標離模型太遠';
  const { C, d } = cameraOf(v, env.aspect);
  if (C[1] < scene.bottom + .05) return '相機在地面以下';
  const here = scene.cellAt(C[0], C[2]), rad = Math.ceil(70 * KS / cell);
  if (here >= 0) {
    const r = Math.floor(here / n), q = here % n;
    for (let i = Math.max(0, r - rad); i <= Math.min(n - 1, r + rad); i += 2) for (let j = Math.max(0, q - rad); j <= Math.min(n - 1, q + rad); j += 2) {
      const k = i * n + j;
      if (cls[k] && top[k] > C[1] - .025 * KS) return i === r && j === q ? '相機在地面以下' : '近處物體擋住鏡頭';
    }
  }
  // 只看地形：山體擋在相機與主體之間時，建物評分沒有意義。
  if (c.intent !== 'whole') {
    let block = 0;
    for (let q = 1; q < 40; q++) {
      const t = q / 40, g = scene.cellAt(C[0] - d[0] * v.D * t, C[2] - d[2] * v.D * t);
      if (g >= 0 && cls[g] && scene.gy[g] > C[1] - d[1] * v.D * t + .012 * KS && t < .9) block++;
    }
    if (block > 1) return '地形擋住主體';
  }
  return null;
}

// ---------- 量測 ----------
export function measureView(scene, raster, view, aspect, suns, subject = null, guide = null) {
  const cam = raster.draw(view, aspect), { W, H, iw, id } = raster, { C, f, r, u, tx, ty } = cam;
  const { n, cls, box, tri, half, cell, nb } = scene, N = W * H, K = suns.length;
  const acc = suns.map(() => ({ lit: 0, dark: 0, slabLit: 0, slabDark: 0, up: 0, cast: 0, road: 0, roadCast: 0, s1: 0, s2: 0, nt: 0, ownLit: 0, ownDark: 0, glow: 0, ng: 0, slabGlow: 0 }));
  const per = scene.per ||= new Int32Array(Math.max(1, nb));
  per.fill(0);
  let model = 0, water = 0, lowWater = 0, slabs = 0, topCut = 0, wmin = Infinity, wmax = 0, title = 0;
  const edge = { l: 0, r: 0, b: 0, t: 0 }; // 四邊沒有模型的比例；下緣連切塊側壁也算
  let hy = 0, hd = 0, hyd = 0, hdd = 0, hc = 0;
  const inv = 1 / (cell * S), off = cell * S;
  for (let i = 0, o = 0; i < H; i++) {
    const Y = (1 - (2 * i + 1) / H) * ty, high = (i + .5) / H < TITLE.b;
    for (let j = 0; j < W; j++, o++) {
      const code = id[o];
      if (!code) {
        if (j === 0) edge.l++; if (j === W - 1) edge.r++; if (i === H - 1) edge.b++; if (i === 0) edge.t++;
        continue;
      }
      model++;
      const w = 1 / iw[o], X = ((2 * j + 1) / W - 1) * tx;
      if (w < wmin) wmin = w; if (w > wmax) wmax = w;
      if (high && (j + .5) / W < TITLE.r) title++;
      let x = C[0] + w * (f[0] + X * r[0] + Y * u[0]), y = C[1] + w * (f[1] + Y * u[1]), z = C[2] + w * (f[2] + X * r[2] + Y * u[2]);
      let nx = 0, ny = 1, nz = 0, type = 0; // 0 朝上、1 建物牆、2 切塊側壁
      let own = false;
      if (code >= BLD) {
        const q = (code - BLD) >> 3, face = (code - BLD) & 7, c = box[q * 8 + 4], s = box[q * 8 + 5];
        per[q]++; own = subject?.own.has(q); if (!i) topCut++;
        if (face) {
          type = 1; ny = 0;
          const sg = face & 1 ? 1 : -1;
          if (face < 3) { nx = sg * c; nz = -sg * s; } else { nx = -sg * s; nz = -sg * c; }
          x += nx * off; z += nz * off;
        }
      } else if (code >= SLAB) {
        const q = code - SLAB, p = scene.slab[q], e = scene.slab[(q + 1) % scene.slab.length], l = Math.hypot(e.X - p.X, e.Z - p.Z);
        type = 2; slabs++; if (i === H - 1) edge.b++; nx = -(e.Z - p.Z) / l; ny = 0; nz = (e.X - p.X) / l;
      } else {
        const t = (code - TERRAIN) * 4; nx = tri[t]; ny = tri[t + 1]; nz = tri[t + 2];
      }
      const gj = Math.floor((x + half * S) * inv), gi = Math.floor((z + half * S) * inv);
      const g = gj < 0 || gi < 0 || gj >= n || gi >= n ? -1 : gi * n + gj, k = g < 0 ? 0 : cls[g];
      if (!type && code < SLAB) { hc++; hy += y; hd += w; hyd += y * w; hdd += w * w; }
      if (!type && code < SLAB && k === CLS.water) { water++; if (i > H * .5) lowWater++; }
      for (let q = 0; q < K; q++) {
        const sun = suns[q], A = acc[q], dot = nx * sun.lx + ny * sun.ly + nz * sun.lz;
        if (type === 2) { A.ng++; if (dot > .03) { A.slabLit++; A.slabGlow += dot; A.glow += dot; } else A.slabDark++; continue; }
        const shade = g >= 0 && y < sun.sh[g] - .0012;
        A.ng++; if (!shade && dot > 0) A.glow += dot;
        if (type) {
          const lit = dot > .03 && !shade;
          if (lit) { A.lit++; if (own) A.ownLit++; } else { A.dark++; if (own) A.ownDark++; }
          continue;
        }
        if (code < SLAB) { const v = shade ? 0 : Math.max(0, dot); A.s1 += v; A.s2 += v * v; A.nt++; }
        if (k === CLS.water && code < SLAB) continue;
        A.up++; if (shade || dot <= 0) A.cast++;
        if (k === CLS.road && code < SLAB) { A.road++; if (shade) A.roadCast++; }
      }
    }
  }
  // 深度分層：可見深度取對數後三等分的均勻度。
  const span = Math.log(wmax / wmin) || 1, layer = [0, 0, 0];
  for (let o = 0; o < N; o += 3) if (id[o]) layer[Math.min(2, Math.floor(Math.log(1 / iw[o] / wmin) / span * 3))]++;
  const sumL = layer[0] + layer[1] + layer[2] || 1;
  const layers = -layer.reduce((s, v) => s + (v ? v / sumL * Math.log(v / sumL) : 0), 0) / Math.log(3);

  // 天際線：每欄最高的模型像素，減掉平滑外框後的起伏。
  const sky = new Float32Array(W);
  let first = -1, last = -1;
  for (let j = 0; j < W; j++) {
    let i = 0;
    while (i < H && !id[i * W + j]) i++;
    sky[j] = i;
    if (i < H) { if (first < 0) first = j; last = j; }
  }
  let rough = 0;
  const reach = Math.round(W * .06);
  if (last - first > 8) {
    for (let j = first; j <= last; j++) {
      let s = 0, c = 0;
      for (let q = Math.max(first, j - reach); q <= Math.min(last, j + reach); q++) { s += Math.min(sky[q], H); c++; }
      rough += Math.abs(Math.min(sky[j], H) - s / c);
    }
    rough /= (last - first + 1) * H;
  }

  // 不重要的大屋頂：非主體的單棟建物佔畫面過多。
  let clutter = 0;
  for (let q = 0; q < nb; q++) if (per[q] > clutter && !subject?.own.has(q)) clutter = per[q];

  const project = (px, py, pz) => {
    const x = px - C[0], y = py - C[1], z = pz - C[2], w = x * f[0] + y * f[1] + z * f[2];
    if (w < NEAR) return null;
    return [.5 + .5 * (x * r[0] + z * r[2]) / (w * tx), .5 - .5 * (x * u[0] + y * u[1] + z * u[2]) / (w * ty), w];
  };
  const seen = (p, tol) => {
    if (!p || p[0] < 0 || p[1] < 0 || p[0] >= 1 || p[1] >= 1) return false;
    const d = iw[Math.floor(p[1] * H) * W + Math.floor(p[0] * W)];
    return !(d > 0) || 1 / d >= p[2] - tol;
  };
  let sub = null;
  if (subject) {
    const P = subject.pts;
    let tot = 0, vis = 0, safe = 0, sx = 0, sy = 0, ins = 0;
    for (let k = 0; k < P.length; k += 5) {
      const p = project(P[k], P[k + 1], P[k + 2]), w = P[k + 4];
      tot += w;
      if (seen(p, P[k + 3])) vis += w;
      const side = p && subject.own.size === 1 ? subject.radius / (2 * p[2] * tx) : 0; // 單棟要連寬度一起留在框內
      if (p && p[0] - side > SAFE.l && p[0] + side < SAFE.r && p[1] > SAFE.t && p[1] < SAFE.b && !(p[0] < TITLE.r && p[1] < TITLE.b)) safe += w;
      if (p) { sx += p[0] * w; sy += p[1] * w; ins += w; }
    }
    let px = 0;
    for (const q of subject.own) px += per[q];
    sub = { visible: vis / (tot || 1), safe: safe / (tot || 1), x: ins ? sx / ins : -1, y: ins ? sy / ins : -1, area: px / N,
      span: (subject.top - subject.base) * Math.cos(view.el * RAD) / (2 * view.D * ty), width: 2 * subject.radius / (2 * view.D * tx) };
  }
  let line = null;
  if (guide) {
    let inside = 0, vis = 0, lo = 1, hi = 0, x0 = 0, x1 = 0;
    for (const q of guide.line) {
      const p = project(q[0] * S, scene.surfaceY(clamp(q[0], -half, half), clamp(q[1], -half, half)) + .004, -q[1] * S);
      if (!p || p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1) continue;
      inside++;
      if (p[1] < lo) { lo = p[1]; x0 = p[0]; } if (p[1] > hi) { hi = p[1]; x1 = p[0]; }
      if (seen(p, .03)) vis++;
    }
    line = { inside: inside / guide.line.length, visible: inside ? vis / inside : 0, rise: Math.max(0, hi - lo), lean: Math.abs(x1 - x0) };
  }
  let rise = 0; // 由近到遠的地面抬升量，占全區高差的比例
  if (hc > 20) {
    const my = hy / hc, md = hd / hc, cov = hyd / hc - my * md, vd = hdd / hc - md * md;
    rise = vd > 0 ? cov / Math.sqrt(vd) / Math.max(.02, scene.relief * scene.SY) : 0;
  }
  const light = acc.map((A, q) => {
    const all = A.lit + A.dark, slab = A.slabLit + A.slabDark, mean = A.nt ? A.s1 / A.nt : 0;
    return { sunAz: suns[q].az, sunEl: suns[q].el, angle: angDiff(view.az, suns[q].az), wallLit: all ? A.lit / all : null, wallShare: all / Math.max(1, model),
      slabLit: slab ? A.slabLit / slab : null, slabShare: slab / Math.max(1, model), slabGlow: slab ? A.slabGlow / slab : 0, glow: A.ng ? A.glow / A.ng : 0, cast: A.up ? A.cast / A.up : 0, roadCast: A.road > 8 ? A.roadCast / A.road : null,
      relief: A.nt ? Math.sqrt(Math.max(0, A.s2 / A.nt - mean * mean)) : 0, ownLit: A.ownLit + A.ownDark > 3 ? A.ownLit / (A.ownLit + A.ownDark) : null };
  });
  return { cover: model / N, empty: { l: edge.l / H, r: edge.r / H, b: edge.b / W, t: edge.t / W }, title: title / N, water: water / N, lowWater: lowWater / N,
    slab: slabs / N, topCut: topCut / W, layers, rough, clutter: clutter / N, order: rise, light, subject: sub, line };
}

// ---------- 評分 ----------
// 側光、可見投影、明暗牆面三者並列；牆面少的山水場景改看地形明暗起伏。
function lightScore(l) {
  const wall = l.wallLit === null ? 0 : band(l.wallLit, .15, .42, .74, .98);
  const slab = l.slabLit === null ? 0 : band(l.slabLit, .02, .35, .85, 1.05);
  const cast = band(l.cast, .004, .13, .34, .6), relief = smooth(.03, .2, l.relief);
  const w = smooth(.03, .16, l.wallShare), c = smooth(.06, .2, l.slabShare);
  const angle = band(l.angle, 28, 58, 122, 145), glow = smooth(.15, .37, l.glow);
  const form = (w * wall + (1 - w) * relief + .6 * c * slab) / (1 + .6 * c);
  // 幾乎看不到影子就是平光，再亮也打折。
  return { score: (.28 * form + .36 * cast + .18 * angle + .18 * glow) * (.72 + .28 * smooth(.004, .05, l.cast)), form, cast, angle, glow };
}

function scoreView(scene, c, m, q, env) {
  const l = m.light[q], light = lightScore(l), s = m.subject;
  const sides = 1 - clamp(smooth(.12, .75, (m.empty.l + m.empty.r) / 2) + m.empty.b * .9, 0, 1), sky = band(1 - m.cover, -.01, 0, .22, .6);
  const skyline = smooth(.002, .02, m.rough), calm = (1 - smooth(.03, .1, m.clutter)) * (1 - smooth(0, .05, m.topCut));
  const parts = { light: light.score };
  let weights;
  if (c.intent === 'whole') {
    parts.fill = smooth(.24, .62, m.cover / env.wholeBest);
    parts.subject = s ? .55 * s.visible + .45 * band(s.y, .05, .2, .6, .95) : .5;
    // 前低後高：高差明顯時，低處在前、山在後；切塊側壁越大、越暗，扣得越多。
    const steep = smooth(.03, .09, scene.relief * scene.ex / scene.size);
    parts.order = .6 * (1 - steep) + steep * smooth(-.14, .2, m.order);
    parts.front = 1 - smooth(.08, .36, l.slabShare * (1.15 - Math.min(1, l.slabGlow / .65)));
    parts.water = m.water > .02 ? smooth(.2, .75, m.lowWater / m.water) : .5;
    parts.skyline = skyline;
    parts.safe = 1 - smooth(0, .03, m.title);
    weights = { light: .41, fill: .11 + env.tight, subject: .1, order: .13, front: .17, water: .03, skyline: .03, safe: .02 };
    const sum = 1 + env.tight; // 直幅全景本來就偏小，填滿度佔比提高
    for (const k in weights) weights[k] /= sum;
  } else {
    const size = s ? Math.max(band(s.span, .08, .38, .68, .95), band(s.width, .12, .34, .8, 1.3)) : 0;
    parts.edges = (.65 * sides + .35 * sky) * (1 - .85 * smooth(.004, .07, m.slab)) * (1 - .9 * smooth(.01, .12, m.empty.b)); // 近景不露出切塊側壁，下緣必須是地面
    // 上緣一半是山、一半是空，就是把山頂切掉了；整條都是地面（俯角大）則不算。
    parts.calm = calm * (1 - .55 * band(1 - m.empty.t, .02, .14, .6, .95));
    parts.layers = smooth(.45, .92, m.layers);
    parts.skyline = skyline;
    if (c.intent === 'feature') {
      const own = l.ownLit === null ? light.form : band(l.ownLit, .02, .28, .72, 1.0);
      parts.subject = s ? s.visible * (.4 + .6 * s.safe) * (.45 + .4 * size + .15 * own) * (.5 + .5 * c.subject.strength) : 0;
      if (c.subject.kind === 'shore') parts.subject *= .5 + .5 * band(m.water, .02, .12, .55, .85);
      weights = { light: .31, subject: .32, edges: .18, calm: .12, layers: .04, skyline: .03 };
    } else {
      parts.line = m.line.inside * .15 + m.line.visible * .35 + smooth(.2, .62, m.line.rise) * .35 + band(m.line.lean, .02, .12, .5, .9) * .15;
      parts.line *= .75 + .25 * c.guide.strength;
      if (c.guide.kind === 'shore') parts.line *= .4 + .6 * band(m.water, .02, .1, .5, .8);
      // 引導鏡位也要認得出是哪裡：最強的主體越重要，沒入鏡扣得越多。
      parts.place = s ? 1 - c.subject.strength * (1 - smooth(.05, .5, s.visible)) : .5;
      // 單一地標若入鏡就要完整，不能只切到半截；水岸與山稜本來就會延伸出畫面。
      if (s?.visible > .15 && c.subject.own.size === 1) parts.calm *= .35 + .65 * smooth(.55, 1, s.safe);
      weights = { light: .28, line: .27, place: .13, edges: .16, calm: .1, layers: .04, skyline: .02 };
    }
  }
  let score = 0;
  for (const k in weights) score += weights[k] * parts[k];
  // 高低差大的選區，近景容易被前方的切面擋住：切面佔畫面一成起總分打折，三成以上幾乎不會入選。
  if (c.intent !== 'whole') score *= 1 - .85 * smooth(.08, .3, m.slab);
  return { score, parts, light: l, weights };
}

// ---------- 說明文字 ----------
const DIR = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
export const dirName = az => DIR[Math.round(mod360(az) / 45) % 8];
const clockText = T => { const m = Math.round((6 + Math.min(1.2, T) * 15) * 12) * 5; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const pct = v => `${Math.round(v * 100)}%`;
const SUBJECT = { landmark: '地標', tower: '最高建物', towers: '高樓群', settlement: '聚落', temple: '廟宇', shore: '水岸', ridge: '山稜' };
const GUIDE = { shore: '水岸線', ridge: '稜線', street: '街道' };

function explain(c, m, l, T) {
  const d = signed(l.sunAz, c.view.az), side = Math.abs(d) < 60 ? '順光' : Math.abs(d) < 115 ? '側光' : Math.abs(d) < 155 ? '側逆光' : '逆光';
  const what = c.intent === 'whole' ? `完整模型${c.subject ? `，${SUBJECT[c.subject.kind]}可見 ${pct(m.subject.visible)}` : '，沒有明顯主體'}`
    : c.intent === 'feature' ? `${SUBJECT[c.subject.kind]}${c.subject.name ? `「${c.subject.name}」` : ''}特寫，可見 ${pct(m.subject.visible)}`
    : `沿${GUIDE[c.guide.kind]}${c.guide.name ? `「${c.guide.name}」` : ''}引導，線條可見 ${pct(m.line.visible)}`;
  const form = l.wallLit === null || l.wallShare < .03 ? '' : `；可見牆面 ${pct(l.wallLit)} 受光`;
  if (T > .76) return `從${dirName(c.view.az)}側看：${what}。夜間未評日照。`;
  return `從${dirName(c.view.az)}側看：${what}。${clockText(T)} 太陽在畫面${d < 0 ? '右' : '左'}${Math.abs(d) < 90 ? '後' : '前'}方，${side} ${Math.round(Math.abs(d))}°${form}；地面與屋頂 ${pct(l.cast)} 有影子。`;
}

const turned = (a, b) => angDiff(a.view.az, b.view.az) >= 35 || Math.abs(a.view.el - b.view.el) >= 14;
const distinct = (a, b) => turned(a, b) || Math.max(a.view.D / b.view.D, b.view.D / a.view.D) >= 1.7;

export function rasterFor(scene, aspect, pixels = PIXELS) {
  const W = Math.max(24, Math.round(Math.sqrt(pixels * aspect))), H = Math.max(24, Math.round(W / aspect));
  return createRaster(scene, W, H);
}
export function sunField(scene, sunAt, time) { return { ...shadowField(scene, sunAt(time)), time }; }

/**
 * 產生鏡位。time 是目前時刻：lockTime 為真時所有鏡位沿用它，否則會在白天範圍內一併建議時刻。
 * prefer:{az,el} 把指定方位或仰角加進候選（配合 parseShotRequest），仍須通過遮擋與評分。
 * budgetMs 只做截止（依固定順序評到哪算到哪）；不設就全部評完，結果與機器快慢無關。
 */
export function composeShots(input = {}) {
  const now = typeof performance === 'object' ? () => performance.now() : () => 0, t0 = now();
  const aspect = input.aspect > 0 && Number.isFinite(input.aspect) ? clamp(input.aspect, .3, 4) : 16 / 9;
  const fov = clamp(num(input.fov, 32), 24, 45), sunAt = input.sunAt || defaultSunAt;
  const time = Number.isFinite(input.time) ? clamp(input.time, 0, 1) : .4, budget = input.budgetMs > 0 ? input.budgetMs : Infinity;
  const scene = prepareScene(input), found = findSubjects(scene);
  const day = time >= .06 && time <= .74, times = input.lockTime ? [time] : [...new Set([...DAY_TIMES, ...(day ? [time] : [])])].sort((a, b) => a - b);
  // 夜間主光由風格決定、不是太陽；鎖定夜間時只用午後斜光評立體感，說明文字不提日照。
  const lit = T => sunAt(T > .76 ? .67 : T);
  const suns = times.map(T => sunField(scene, lit, T)), env = { aspect, fov, suns, time, prefer: input.prefer };
  const list = candidates(scene, found, env), rejected = [];

  // 全景填滿度的分母：同一輪廓在所有方位中最大的可能覆蓋，細長選區才不會被當成留白。
  env.wholeBest = 1; env.tight = 0;
  const valid = [];
  for (const c of list) {
    const why = reject(scene, c, env);
    if (why) rejected.push({ id: c.id, intent: c.intent, az: r3(c.view.az), el: c.view.el, dist: r3(c.view.D), reason: why }); else valid.push(c);
  }
  let done = 0, cut = false;
  // 三種意圖輪流、各自從事前分數高的開始評；只影響預算不足時評到哪些，不影響完整結果。
  const turnOf = new Map(), order = valid.map((c, i) => [c, i]).sort((a, b) => b[0].rank - a[0].rank || a[1] - b[1])
    .map(([c, i]) => { const k = turnOf.get(c.intent) || 0; turnOf.set(c.intent, k + 1); return [k, i, c]; }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const coarse = rasterFor(scene, aspect, COARSE);
  const measure = (c, R, use) => { c.used = use; c.m = measureView(scene, R, c.view, aspect, use.map(i => suns[i]), c.subject, c.guide); };
  for (const [, , c] of order) {
    if (budget !== Infinity && done > 6 && now() - t0 > budget) { cut = true; rejected.push({ id: c.id, intent: c.intent, az: r3(c.view.az), el: c.view.el, dist: r3(c.view.D), reason: '超出時間預算' }); continue; }
    measure(c, coarse, c.times.first);
    done++;
  }
  const scored = valid.filter(c => c.m);
  env.wholeBest = Math.max(.01, ...scored.filter(c => c.intent === 'whole').map(c => c.m.cover)) / .62;
  env.tight = .14 * (1 - smooth(.2, .42, env.wholeBest * .62));
  const grade = c => {
    let best = null;
    c.used.forEach((t, q) => {
      const s = scoreView(scene, c, c.m, q, env);
      s.score += times[t] === time ? .01 : 0; // 沒有明顯好處時不更動使用者的時間
      if (!best || s.score > best.score) best = { ...s, time: times[t] };
    });
    Object.assign(c, best);
  };
  scored.forEach(grade);

  // 第一張固定給完整模型：使用者剛框選完，先認得出自己框了哪裡；其後才是特寫與引導。
  const select = () => {
    scored.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
    const picks = [], take = (test, floor) => {
      let best = null, top = -1;
      for (const c of scored) {
        if (c.score < floor || c.score + .07 <= top || picks.includes(c) || !test(c) || !picks.every(p => distinct(p, c))) continue;
        // 分數接近時，挑與已選鏡位方向差較多的一張。
        const v = c.score + (picks.length ? .07 * smooth(20, 95, Math.min(...picks.map(p => angDiff(p.view.az, c.view.az)))) : 0);
        if (v > top) { top = v; best = c; }
      }
      if (best) picks.push(best);
      return !!best;
    };
    // 兩張近景只差遠近看起來仍像同一張，優先要求真的換方向或仰角。
    const fresh = c => picks.every(p => p.intent === 'whole' || turned(p, c));
    take(c => c.intent === 'whole', 0);
    take(c => c.intent === 'feature', .45);
    take(c => c.intent === 'guide' && fresh(c), .5);
    if (picks.length < 3) take(c => c.intent === 'feature' && fresh(c) && picks.every(p => p.intent === 'whole' || p.subject !== c.subject), .5);
    while (picks.length && picks.length < 3) {
      if (!take(c => c.intent !== 'whole' && fresh(c), .5) && !take(c => c.intent === 'whole' && picks.every(p => angDiff(p.view.az, c.view.az) >= 60), .3)) break;
    }
    return picks;
  };
  // 入選者以較高解析、較多時刻重評；名次因此改變就再選一次，直到入選名單都重評過。
  const raster = rasterFor(scene, aspect);
  let picks = select();
  for (let pass = 0; pass < 12 && picks.some(c => !c.fine); pass++) {
    for (const c of picks) if (!c.fine) { measure(c, raster, c.times.all); grade(c); c.fine = true; }
    picks = select();
  }

  const pack = c => {
    const v = c.view, l = c.light, k = narrow(aspect) * lensScale(v.fov);
    return { id: c.id, intent: c.intent, subject: c.intent === 'guide' ? `guide:${c.guide.kind}` : c.subject?.kind || 'none', name: (c.intent === 'guide' ? c.guide.name : c.subject?.name) || null,
      az: r3(v.az), el: r3(v.el), dist: v.D / k, distance: v.D, target: [v.T[0], v.T[1] / scene.ex, v.T[2]], fov: v.fov, focus: c.intent === 'feature' ? 'lens' : 'off', time: c.time, score: r3(c.score), refined: !!c.fine,
      breakdown: { ...Object.fromEntries(Object.entries(c.parts).map(([key, val]) => [key, r3(val)])), measured: { sunAngle: r3(l.angle), sunEl: r3(l.sunEl), wallLit: l.wallLit === null ? null : r3(l.wallLit), slabLit: l.slabLit === null ? null : r3(l.slabLit),
        glow: r3(l.glow), shadow: r3(l.cast), roadShadow: l.roadCast === null ? null : r3(l.roadCast), relief: r3(l.relief), cover: r3(c.m.cover), empty: Object.fromEntries(Object.entries(c.m.empty).map(([key, val]) => [key, r3(val)])),
        layers: r3(c.m.layers), skyline: r3(c.m.rough), clutter: r3(c.m.clutter), slab: r3(c.m.slab), order: r3(c.m.order), water: r3(c.m.water), ...(c.m.subject ? { subjectVisible: r3(c.m.subject.visible), subjectAt: [r3(c.m.subject.x), r3(c.m.subject.y)] } : {}), ...(c.m.line ? { lineVisible: r3(c.m.line.visible), lineRise: r3(c.m.line.rise) } : {}) } },
      reason: explain(c, c.m, l, c.time) };
  };

  // 保守全景：不看分數、不改時刻，任何資料缺漏都算得出來。
  const sun = sunAt(day ? time : .4);
  let safe = null;
  for (const off of [-95, 95, -75, 75]) { const v = fitWhole(scene, mod360(sun.az + off), 36, fov, aspect, .025); if (!safe || v.D < safe.D - 1e-9) safe = v; }
  const fc = { id: 'fallback', intent: 'whole', view: safe, subject: found.subjects[0] || null, time: day ? time : .4 };
  fc.m = measureView(scene, raster, safe, aspect, [sunField(scene, sunAt, fc.time)], fc.subject);
  Object.assign(fc, scoreView(scene, fc, fc.m, 0, env));
  return { shots: picks.map(pack), fallback: { ...pack(fc), fallback: true }, candidates: scored.map(pack), rejected,
    subjects: found.subjects.length ? found.subjects.map(s => ({ kind: s.kind, name: s.name, at: s.at.map(r3), strength: r3(s.strength), radius_m: Math.round(s.radius / S), height_m: Math.round((s.top - s.base) / scene.SY), ...(Number.isFinite(s.face) ? { face: r3(s.face) } : {}) })) : [{ kind: 'none' }],
    guides: found.guides.map(g => ({ kind: g.kind, name: g.name || null, az: r3(g.az), strength: r3(g.strength) })), shape: { az: r3(found.shape.az), long: r3(found.shape.long) },
    evaluated: done, cut, ms: now() - t0 };
}

// ---------- 自然語言攝影原型 ----------
// 查表加少量句型，離線、不執行任何輸入內容；輸出都有上下限，找不到的東西寫進 notes 而不是硬湊。
const TIME_WORDS = [[/清晨|日出|破曉/, .06], [/早晨|早上|上午/, .18], [/正午|中午/, .4], [/午後|下午/, .6], [/黃昏|夕陽|傍晚|日落/, .74], [/夜景|夜晚|晚上|夜色|入夜/, .95]];
const WEATHER_WORDS = [[/雪晴|雪停|雪後|冬陽|冬日暖陽/, 'snowsun'], [/雪/, 'snow'], [/細雨|毛毛雨/, 'drizzle'], [/大雨|驟雨|下雨|雨天|雨中/, 'rain'], [/多雲|陰天/, 'cloudy'], [/晴/, 'clear']];
const HEIGHT_WORDS = [[/正上方|垂直往下/, 75], [/俯瞰|鳥瞰|空拍|俯視/, 52], [/山坡|山上|半山|高處|山頂/, 24], [/平視|低角度|貼近地面/, 14], [/仰望|仰視/, 10]];
const FOV_WORDS = [[/廣角/, 42], [/長焦|望遠|壓縮感/, 24]];
const FOCUS_WORDS = [[/移軸|微縮感|模型感/, 'tilt'], [/(?:前景|背景|遠景|近景)?(?:微|稍微|有點)?(?:模糊|糊|柔焦)|淺景深|散景/, 'lens'], [/全清晰|都清楚|銳利/, 'off']];
const LIGHT_WORDS = [[/側逆光/, 125], [/逆光|剪影/, 160], [/側光/, 90], [/順光/, 35]];
const INTENT_WORDS = [[/全景|整塊|整個|完整/, 'whole'], [/特寫|近拍|拉近/, 'feature'], [/沿著|順著|沿/, 'guide']];
const TARGET_WORDS = [
  ['sea', '海', /海|港/, ['shore', 'guide:shore']], ['river', '河', /河|溪|江/, ['shore', 'guide:shore']], ['lake', '湖', /湖|潭/, ['shore', 'guide:shore']],
  ['landmark', '地標', /地標|高塔/, ['landmark', 'tower']], ['towers', '高樓', /高樓|大樓|天際線|摩天/, ['landmark', 'tower', 'towers']], ['temple', '廟', /廟|寺/, ['temple']],
  ['street', '街道', /街|大道|馬路/, ['guide:street']], ['settlement', '聚落', /聚落|老屋|村落|房子/, ['settlement', 'towers']], ['ridge', '山', /山|稜線|峰/, ['ridge', 'guide:ridge']],
];
const COMPASS = { 東北: 45, 東南: 135, 西南: 225, 西北: 315, 北: 0, 東: 90, 南: 180, 西: 270 };
const VIEW_VERB = '(?:眺望|遠眺|俯瞰|俯視|仰望|望向|看向|望|看|拍|往|朝|向)';

export function parseShotRequest(text, ctx = {}) {
  const t = String(text ?? '').slice(0, 200).replace(/\s+/g, ''), notes = [], subjects = (ctx?.subjects || []).filter(s => s && s.kind !== 'none');
  const guides = ctx?.guides || [], sunAt = ctx?.sunAt || defaultSunAt;
  const negated = m => /[不別沒無免勿]要?$/.test(t.slice(Math.max(0, m.index - 2), m.index));
  const has = re => { const m = re.exec(t); return m && !negated(m) ? m : null; };
  const pick = table => { for (const [re, v] of table) if (has(re)) return v; return null; };
  const time = pick(TIME_WORDS), weather = pick(WEATHER_WORDS), fov = pick(FOV_WORDS), intent = pick(INTENT_WORDS);
  const blur = FOCUS_WORDS[1][0].exec(t), focus = blur && negated(blur) ? 'off' : pick(FOCUS_WORDS);
  let elevation = pick(HEIGHT_WORDS), azimuth = null, targetHint = null;
  if (elevation === 10) notes.push('模型的相機不能低於地面，仰望改用最低的可用仰角。');

  // 「從 A 望 B」：A 是相機所在，B 是要看的東西；方位詞必須單獨成詞，地名裡的東西南北不算。
  const verb = new RegExp(`從(.{1,8}?)${VIEW_VERB}`).exec(t), from = verb?.[1] || '', after = verb ? t.slice(verb.index + verb[0].length) : t;
  const at = /^(東北|東南|西南|西北|北|東|南|西)(?:方|邊|側|面|岸|方向)?$/.exec(from);
  const toward = new RegExp(`${VIEW_VERB}(東北|東南|西南|西北|北|東|南|西)(?:方|邊|側|面|岸|方向)?(?:[^\\u4e00-\\u9fff]|$|看|望|拍|的)`).exec(t);
  if (at) azimuth = COMPASS[at[1]]; else if (toward) azimuth = mod360(COMPASS[toward[1]] + 180);

  // 主體：優先取觀看動詞之後的詞，「從山坡望海」要看的是海不是山；資料裡有的名稱也能直接指名。
  const shore = subjects.find(s => s.kind === 'shore'), afloat = /海上|水上|船上|河上|湖上|海面|水面/.test(from);
  const named = [...subjects, ...guides].find(s => s.name && s.name.length > 1 && t.includes(s.name));
  const words = TARGET_WORDS.find(([, , re]) => re.test(after)) || (verb ? null : TARGET_WORDS.find(([, , re]) => has(re)));
  let kinds = named ? [guides.includes(named) ? `guide:${named.kind}` : named.kind] : words?.[3] || (afloat && shore ? ['shore', 'guide:shore'] : null);
  if (named || words) targetHint = named ? named.name : words[0];
  const available = k => k.startsWith('guide:') ? guides.some(g => g.kind === k.slice(6)) : subjects.some(s => s.kind === k);
  if (targetHint === 'sea' && !Number.isFinite(ctx?.sea)) {
    if (shore) notes.push('這個選區沒有海，改看框內最大的水面。');
    else { notes.push('這個選區沒有海，也沒有夠大的水面；改用現有資料中評分較好的構圖。若要看海，請把框選範圍往海邊移。'); kinds = null; }
  } else if (kinds && (subjects.length || guides.length) && !kinds.some(available)) {
    notes.push(`選區內找不到明顯的${words?.[1] || '主體'}，改用評分較好的構圖。`); kinds = null;
  }
  // 沒有指定方位時由水陸方向推得：望水站在陸側，從水上看則站在水側。沿線引導的方向由線本身決定。
  if (azimuth === null && kinds?.includes('shore') && Number.isFinite(shore?.face) && intent !== 'guide' && verb) azimuth = mod360(shore.face + (afloat ? 0 : 180));
  const angle = pick(LIGHT_WORDS);
  let lit = null;
  if (angle !== null && azimuth !== null) {
    // 方向已定就挑時刻；使用者連時刻都指定時，只檢查兩者是否相容。
    const options = time !== null ? [time] : [...DAY_TIMES, .4], off = T => Math.abs(angDiff(azimuth, sunAt(T).az) - angle);
    lit = options.reduce((a, T) => off(T) < off(a) - 1e-9 ? T : a, options[0]);
    if (lit > .76) lit = null; else if (off(lit) > 40) notes.push(`這個方向配不出想要的光線，以方向為準（最接近時夾角約 ${Math.round(angDiff(azimuth, sunAt(lit).az))}°）。`);
  } else if (azimuth !== null && time !== null && time <= .76 && angDiff(azimuth, sunAt(time).az) < 35) notes.push('這個方向在此時接近順光，影子多半藏在物體後面；換個時間會更立體。');
  if (weather && weather !== 'clear' && (angle !== null || /影子|陰影/.test(t))) notes.push('雨天或多雲時影子會變淡。');

  // 從已評分的候選中找最接近的，不直接套未檢查過遮擋的角度。
  const pool = (ctx?.candidates?.length ? ctx.candidates : ctx?.shots) || [];
  let shot = null, low = Infinity;
  for (const c of pool) {
    const cost = (azimuth === null ? 0 : angDiff(azimuth, c.az) / 60) + (elevation === null ? 0 : Math.abs(elevation - c.el) / 40) + (intent && c.intent !== intent ? .9 : 0) +
      (kinds ? kinds.includes(c.subject) ? c.intent === 'whole' && !intent ? .5 : 0 : 1.1 : 0) - .9 * num(c.score) +
      (angle !== null && azimuth === null ? Math.abs((time === null ? num(c.breakdown?.measured?.sunAngle, 90) : angDiff(c.az, sunAt(time).az)) - angle) / 60 : 0);
    if (cost < low) { low = cost; shot = c; }
  }
  shot ||= ctx?.fallback || null;
  if (shot) {
    const f = fov ?? shot.fov;
    shot = { ...shot, fov: f, distance: shot.distance * lensScale(f) / lensScale(shot.fov), focus: focus ?? shot.focus, time: time ?? lit ?? shot.time };
    if (azimuth !== null && angDiff(azimuth, shot.az) > 40 || kinds && !kinds.includes(shot.subject)) notes.push(`候選中沒有同時符合方向與主體的鏡位，先用${dirName(shot.az)}側這張；以 prefer 重新構圖可再試一次。`);
  }
  if (!t) notes.push('沒有輸入描述，沿用推薦構圖。');
  else if ([time, weather, fov, focus, intent, elevation, azimuth, targetHint, angle, kinds].every(v => v === null)) notes.push('沒有讀到鏡頭、時間或主體的描述，沿用推薦構圖。');
  return { targetHint, azimuth: azimuth === null ? null : r3(azimuth), elevation: elevation === null ? null : clamp(elevation, 10, 75), fov: clamp(fov ?? 32, 24, 45), focus: focus ?? 'off', time: time ?? lit,
    weather, intent, shot, notes };
}
