// 臺灣代表性建築與橋梁地標程序化幾何庫（第二波精修：真實比例與建築細節）。
// 所有函式接收 Solids 實例 sol，座標單位公尺（x 東、y 北、z 上）。
// accent 參數為 [r, g, b]（0..1），開啟「地標色」時呈現，關閉或切單色／POI 時自動融入模型色。

const WHITE = [1, 1, 1];

export function hexToRgb01(hex) {
  if (!hex || typeof hex !== 'string') return WHITE;
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  if (!Number.isFinite(n)) return WHITE;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// ---------- 1. 台北 101（8 節斗狀竹節＋轉角雙折線＋古錢如意浮雕＋冠層觀景台） ----------
export const T101 = { base: 100, module: 34, modules: 8, crown: [410, 449], spire: 508 };
export function buildTower101(sol, b, bid, gmin, gmean) {
  const r = b.rect, w0 = Math.max(66, Math.min(r.W, r.L)), z = (m) => gmean + m;
  const ang = r.ang, cx = r.cx, cy = r.cy;
  const co = Math.cos(ang), si = Math.sin(ang);
  const at = (u, v) => [cx + u * co - v * si, cy + u * si + v * co];

  // 基座（0–100 m 梯形收分＋底層裙座）
  sol.frustum(cx, cy, ang, 0.88 * w0, 0.84 * w0, gmin - 0.6, z(24), bid, b.h, gmean);
  sol.frustum(cx, cy, ang, 0.83 * w0, 0.65 * w0, z(24), z(T101.base), bid, b.h, gmean);

  // 四面古錢圓徽（約 94 m 高處）
  const coinR = 0.14 * w0;
  for (const [u, v] of [[0, 0.34 * w0], [0, -0.34 * w0], [0.34 * w0, 0], [-0.34 * w0, 0]]) {
    const [px, py] = at(u, v);
    sol.boxRot(px, py, ang, u === 0 ? coinR * 2 : 3.2, v === 0 ? coinR * 2 : 3.2, z(86), z(101), bid, 0, gmean);
  }

  // 8 節倒梯形竹節（每節上緣挑簷＋四角翼鰭結構）
  for (let i = 0; i < T101.modules; i++) {
    const z0 = T101.base + i * T101.module;
    const z1 = z0 + T101.module;
    sol.frustum(cx, cy, ang, 0.58 * w0, 0.70 * w0, z(z0), z(z1), bid, b.h, gmean, true);
    // 每節頂端挑簷線（形成清晰陰影折線）
    sol.frustum(cx, cy, ang, 0.70 * w0, 0.725 * w0, z(z1 - 2.6), z(z1), bid, 0, gmean, false);
    // 節間暗凹槽
    sol.frustum(cx, cy, ang, 0.55 * w0, 0.58 * w0, z(z0 - 1.8), z(z0 + 1.2), bid, 0, gmean, false);
  }
  const top8 = T101.base + T101.modules * T101.module;
  // 觀景台冠層（三層逐級內縮）＋尖塔
  sol.frustum(cx, cy, ang, 0.53 * w0, 0.45 * w0, z(top8), z(T101.crown[0]), bid, b.h, gmean, true);
  sol.frustum(cx, cy, ang, 0.38 * w0, 0.29 * w0, z(T101.crown[0]), z(T101.crown[1]), bid, b.h, gmean, true);
  sol.frustum(cx, cy, ang, 0.16 * w0, 0.09 * w0, z(T101.crown[1]), z(T101.crown[1] + 12), bid, 0, gmean, true);
  sol.frustum(cx, cy, ang, 0.068 * w0, 0.016 * w0, z(T101.crown[1] + 12), z(T101.spire), bid, 0, gmean);
  return z(T101.spire);
}

// ---------- 2. 高雄 85 大樓（徹底重修：還原真實厚實「高」字雙塔貫穿＋寬橫眉＋收分冠頂） ----------
export function build85Sky(sol, b, bid, gmin, gmean) {
  const r = b.rect;
  // 真實高雄 85 大樓寬厚尺規（基座 ~104×72 m，雙翼厚實穩重、門洞方正）
  const L = Math.max(98, Math.min(118, Math.max(r.L, r.W)));
  const W = Math.max(66, Math.min(82, Math.min(r.L, r.W)));
  const co = Math.cos(r.ang), si = Math.sin(r.ang);
  const cx = r.cx, cy = r.cy;
  const z = (m) => gmean + m;
  const hRoof = 347.5, spireTop = 378;
  const at = (u, v) => [cx + u * co - v * si, cy + u * si + v * co];

  // 1) 厚實階梯裙樓基座（0–46 m）
  sol.boxRot(cx, cy, r.ang, L * 1.04, W * 1.02, gmin - 0.6, z(24), bid, hRoof, gmean);
  sol.boxRot(cx, cy, r.ang, L * 0.96, W * 0.92, z(24), z(46), bid, hRoof, gmean);

  // 2) 左右厚實雙翼塔（「高」字雙腿，46–158 m；每側寬 33%L，中間留 30%L 乾淨方正門洞）
  const legW_u = L * 0.33, legW_v = W * 0.78;
  const legOff = L * 0.315;
  for (const s of [-1, 1]) {
    const [x1, y1] = at(s * legOff, 0);
    // 下段（46–104 m）
    sol.boxRot(x1, y1, r.ang, legW_u, legW_v, z(46), z(104), bid, hRoof, gmean);
    // 上段略微內收（104–158 m，外緣階梯收分）
    const [x2, y2] = at(s * (legOff - L * 0.015), 0);
    sol.boxRot(x2, y2, r.ang, legW_u * 0.92, legW_v * 0.94, z(104), z(158), bid, hRoof, gmean);
    // 外側建築階梯肩翼（60 m 處裝飾折階）
    const [xs, ys] = at(s * (legOff + legW_u * 0.48), 0);
    sol.boxRot(xs, ys, r.ang, L * 0.06, W * 0.56, z(46), z(82), bid, hRoof, gmean);
  }

  // 3) 寬闊懸挑空中大廳橫樑（「高」字大橫眉，158–206 m，橫跨雙塔並微微外張）
  sol.boxRot(cx, cy, r.ang, L * 0.94, W * 0.76, z(158), z(188), bid, hRoof, gmean);
  sol.boxRot(cx, cy, r.ang, L * 0.86, W * 0.72, z(188), z(208), bid, hRoof, gmean);
  // 門洞正上方挑簷腰帶線
  sol.boxRot(cx, cy, r.ang, L * 0.96, W * 0.79, z(156), z(162), bid, 0, gmean);

  // 4) 中央收分主塔身（208–304 m，四面經典階梯式立面退縮）
  sol.boxRot(cx, cy, r.ang, L * 0.64, W * 0.66, z(208), z(252), bid, hRoof, gmean);
  sol.boxRot(cx, cy, r.ang, L * 0.54, W * 0.58, z(252), z(286), bid, hRoof, gmean);
  sol.boxRot(cx, cy, r.ang, L * 0.45, W * 0.50, z(286), z(308), bid, hRoof, gmean);
  // 前後立面中央垂直主肋（強化「高」字垂直雕塑感）
  sol.boxRot(cx, cy, r.ang, L * 0.30, W * 0.70, z(208), z(296), bid, hRoof, gmean);

  // 5) 三階金字塔冠頂（308–347.5 m）＋細長避雷天線尖塔（347.5–378 m）
  const crownW = Math.min(L * 0.46, W * 0.52);
  sol.frustum(cx, cy, r.ang, crownW, crownW * 0.72, z(308), z(324), bid, hRoof, gmean, true);
  sol.frustum(cx, cy, r.ang, crownW * 0.72, crownW * 0.36, z(324), z(338), bid, hRoof, gmean, true);
  sol.frustum(cx, cy, r.ang, crownW * 0.36, 4.5, z(338), z(hRoof), bid, 0, gmean, true);
  sol.frustum(cx, cy, r.ang, 3.8, 0.85, z(hRoof), z(spireTop), bid, 0, gmean);
  return z(spireTop);
}

// ---------- 3. 臺北大巨蛋（平滑橢圓銀白穹頂＋雙層結構裙座＋放射肋線） ----------
export function buildDome(sol, b, bid, gmin, gmean, accent = WHITE) {
  const r = b.rect, rx = Math.max(r.L, r.W) * 0.49, ry = Math.min(r.L, r.W) * 0.47;
  const co = Math.cos(r.ang), si = Math.sin(r.ang);
  const cx = r.cx, cy = r.cy;
  const wallH = Math.max(20, Math.min(30, b.h * 0.44));
  const domeH = Math.max(28, Math.min(46, b.h * 0.72));
  const baseZ = gmin - 0.6, springZ = gmean + wallH;
  const at = (u, v, z) => [cx + u * co - v * si, cy + u * si + v * co, z];
  const NS = 36, NR = 10;

  const ringPts = (kScale, z) => Array.from({ length: NS }, (_, i) => {
    const a = (i / NS) * Math.PI * 2;
    return at(Math.cos(a) * rx * kScale, Math.sin(a) * ry * kScale, z);
  });
  // 入口玻璃裙座（微微外張）
  const bot = ringPts(1.03, baseZ), mid0 = ringPts(1.0, gmean + 9), mid = ringPts(0.98, springZ);
  for (let i = 0; i < NS; i++) {
    const j = (i + 1) % NS;
    sol.quad(bot[i], bot[j], mid0[j], mid0[i], bid, wallH, gmean);
    sol.quad(mid0[i], mid0[j], mid[j], mid[i], bid, wallH, gmean);
  }
  let prev = mid;
  for (let s = 1; s <= NR; s++) {
    const phi = (s / NR) * (Math.PI / 2);
    const k = Math.cos(phi) * 0.98;
    const z = springZ + Math.pow(Math.sin(phi), 0.88) * domeH;
    if (s === NR) {
      const apex = at(0, 0, springZ + domeH);
      for (let i = 0; i < NS; i++) sol.tri(prev[i], prev[(i + 1) % NS], apex, bid, 0, gmean, accent);
    } else {
      const cur = ringPts(k, z);
      for (let i = 0; i < NS; i++) {
        const j = (i + 1) % NS;
        sol.quad(prev[i], prev[j], cur[j], cur[i], bid, 0, gmean, accent);
      }
      prev = cur;
    }
  }
  for (let m = 0; m < 10; m++) {
    const a = (m / 10) * Math.PI;
    const pts = [];
    for (let k = -7; k <= 7; k++) {
      const t = (k / 7) * (Math.PI / 2);
      pts.push(at(Math.cos(a) * Math.sin(t) * rx * 0.99, Math.sin(a) * Math.sin(t) * ry * 0.99, springZ + Math.pow(Math.cos(t), 0.88) * domeH + 0.65));
    }
    sol.sweep(pts, 1.3, 1.0, bid, 0, gmean, accent);
  }
  return springZ + domeH;
}

// ---------- 4. 中正紀念堂（三層白玉階梯台基＋白牆堂體＋八角重簷藍瓦攢尖頂） ----------
export function buildCKS(sol, b, bid, gmin, gmean, accent) {
  const r = b.rect, S0 = Math.max(66, Math.min(r.L, r.W) * 0.92);
  const cx = r.cx, cy = r.cy, ang = r.ang;
  const z = (m) => gmean + m;
  const roofCol = accent || hexToRgb01('#2b4f80');

  sol.frustum(cx, cy, ang, S0 * 1.06, S0 * 0.98, gmin - 0.6, z(6), bid, 0, gmean);
  sol.frustum(cx, cy, ang, S0 * 0.90, S0 * 0.84, z(6), z(11), bid, 0, gmean);
  sol.frustum(cx, cy, ang, S0 * 0.78, S0 * 0.73, z(11), z(15.5), bid, 0, gmean);
  sol.frustum(cx, cy, ang, S0 * 0.64, S0 * 0.62, z(15.5), z(40), bid, 40, gmean);
  sol.ngonFrustum(cx, cy, ang + Math.PI / 8, 8, S0 * 0.50, S0 * 0.34, z(39), z(52), bid, 0, gmean, roofCol);
  sol.ngonFrustum(cx, cy, ang + Math.PI / 8, 8, S0 * 0.39, S0 * 0.04, z(51.5), z(71), bid, 0, gmean, roofCol);
  sol.ngonFrustum(cx, cy, ang, 8, S0 * 0.045, S0 * 0.015, z(70.5), z(76), bid, 0, gmean, hexToRgb01('#d4a942'));
  return z(76);
}

// ---------- 5. 陶朱隱園（90° 旋轉雙螺旋塔樓＋中央核心＋空中綠化露台） ----------
export function buildAgora(sol, b, bid, gmin, gmean) {
  const r = b.rect, L = Math.max(r.L, r.W) * 0.84, W = Math.min(r.L, r.W) * 0.44;
  const cx = r.cx, cy = r.cy, ang0 = r.ang;
  const floors = 21, fh = Math.max(3.9, b.h / floors);
  sol.ngonFrustum(cx, cy, ang0, 14, W * 0.56, W * 0.56, gmin - 0.6, gmean + floors * fh + 5, bid, b.h, gmean);
  for (let i = 0; i < floors; i++) {
    const a = ang0 + (i * 4.5 * Math.PI) / 180;
    const z0 = (i === 0 ? gmin - 0.6 : gmean + i * fh);
    const z1 = gmean + (i + 1) * fh - 0.55;
    sol.boxRot(cx, cy, a, L, W, z0, z1, bid, b.h, gmean);
  }
  return gmean + floors * fh + 5;
}

// ---------- 6. 國父紀念館（真實雙曲飛簷黃瓦大屋頂＋周圍柱廊） ----------
export function buildSweptRoof(sol, b, bid, gmin, gmean, accent) {
  const r = b.rect, L = r.L, W = r.W, co = Math.cos(r.ang), si = Math.sin(r.ang);
  const cx = r.cx, cy = r.cy;
  const z = (m) => gmean + m;
  const roofCol = accent || hexToRgb01('#caa043');
  const wallH = Math.max(15, Math.min(20, b.h * 0.62));
  const at = (u, v, zz) => [cx + u * co - v * si, cy + u * si + v * co, zz];

  // 台基＋主殿＋外廊柱列
  sol.boxRot(cx, cy, r.ang, L * 1.04, W * 1.04, gmin - 0.6, z(3.2), bid, 0, gmean);
  sol.boxRot(cx, cy, r.ang, L * 0.80, W * 0.78, z(3.2), z(wallH), bid, wallH, gmean);
  // 外圍柱列（長邊各 8 柱、短邊各 6 柱）
  for (let i = -3; i <= 3; i++) {
    for (const s of [-1, 1]) {
      const [px, py] = at((i / 3.5) * L * 0.45, s * W * 0.45);
      sol.boxRot(px, py, r.ang, 1.8, 1.8, z(3.2), z(wallH), bid, 0, gmean);
    }
  }
  // 曲線起翹屋頂（兩段曲面坡＋翹角出簷）
  const o = 6.2, midH = wallH + 5.8, topH = wallH + 12.2;
  const e0 = [
    at(-L / 2 - o, -W / 2 - o, z(wallH + 2.6)),
    at(L / 2 + o, -W / 2 - o, z(wallH + 2.6)),
    at(L / 2 + o, W / 2 + o, z(wallH + 2.6)),
    at(-L / 2 - o, W / 2 + o, z(wallH + 2.6)),
  ];
  const m1 = [
    at(-L * 0.36, -W * 0.28, z(midH)),
    at(L * 0.36, -W * 0.28, z(midH)),
    at(L * 0.36, W * 0.28, z(midH)),
    at(-L * 0.36, W * 0.28, z(midH)),
  ];
  const ra = at(-L * 0.22, 0, z(topH)), rb = at(L * 0.22, 0, z(topH));
  // 下層出簷＋曲坡
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    sol.quad(e0[i], e0[j], m1[j], m1[i], bid, 0, gmean, roofCol);
  }
  sol.quad(m1[0], m1[1], rb, ra, bid, 0, gmean, roofCol);
  sol.quad(m1[2], m1[3], ra, rb, bid, 0, gmean, roofCol);
  sol.tri(m1[1], m1[2], rb, bid, 0, gmean, roofCol);
  sol.tri(m1[3], m1[0], ra, bid, 0, gmean, roofCol);
  sol.sweep([at(-L * 0.26, 0, z(topH + 0.9)), at(L * 0.26, 0, z(topH + 0.9))], 1.6, 1.4, bid, 0, gmean, roofCol);
  return z(topH + 1.2);
}

// ---------- 7. 圓山大飯店（朱紅宮殿立面＋金黃重簷廡殿大屋頂） ----------
export function buildPalace(sol, b, bid, gmin, gmean, accent) {
  const r = b.rect, L = Math.max(76, Math.max(r.L, r.W)), W = Math.max(32, Math.min(r.L, r.W));
  const co = Math.cos(r.ang), si = Math.sin(r.ang);
  const cx = r.cx, cy = r.cy, z = (m) => gmean + m;
  const wallCol = accent || hexToRgb01('#b0322b');
  const goldRoof = hexToRgb01('#d19f34');
  const H = Math.max(58, b.h);
  const at = (u, v, zz) => [cx + u * co - v * si, cy + u * si + v * co, zz];

  sol.boxRot(cx, cy, r.ang, L * 1.06, W * 1.12, gmin - 0.6, z(12), bid, 12, gmean);
  sol.boxRot(cx, cy, r.ang, L * 0.94, W * 0.92, z(12), z(H), bid, H, gmean, wallCol);
  // 兩層飛簷金瓦宮殿頂
  const roofLayer = (scaleL, scaleW, z0, z1) => {
    const hl = L * scaleL / 2, hw = W * scaleW / 2;
    const e = [at(-hl, -hw, z(z0)), at(hl, -hw, z(z0)), at(hl, hw, z(z0)), at(-hl, hw, z(z0))];
    const ra = at(-hl * 0.58, 0, z(z1)), rb = at(hl * 0.58, 0, z(z1));
    sol.quad(e[0], e[1], rb, ra, bid, 0, gmean, goldRoof);
    sol.quad(e[2], e[3], ra, rb, bid, 0, gmean, goldRoof);
    sol.tri(e[1], e[2], rb, bid, 0, gmean, goldRoof);
    sol.tri(e[3], e[0], ra, bid, 0, gmean, goldRoof);
  };
  roofLayer(1.06, 1.10, H - 4, H + 5);
  roofLayer(0.92, 0.92, H + 4, H + 16);
  return z(H + 17);
}

// ---------- 8. 總統府（紅白辰野風格日字雙庭院＋中央 60 m 鐘塔） ----------
export function buildPresidential(sol, b, bid, gmin, gmean, accent) {
  const r = b.rect, L = Math.max(120, Math.max(r.L, r.W)), W = Math.max(70, Math.min(r.L, r.W));
  const co = Math.cos(r.ang), si = Math.sin(r.ang);
  const cx = r.cx, cy = r.cy, z = (m) => gmean + m;
  const brickCol = accent || hexToRgb01('#a44b3c');
  const at = (u, v) => [cx + u * co - v * si, cy + u * si + v * co];

  // 四周日字建築外框（前、後、左、右翼＋中翼）
  const wingH = 22;
  for (const [u, v, bl, bw] of [
    [0, -W * 0.42, L, W * 0.16],
    [0, W * 0.42, L, W * 0.16],
    [-L * 0.42, 0, L * 0.16, W * 0.84],
    [L * 0.42, 0, L * 0.16, W * 0.84],
    [0, 0, L * 0.16, W * 0.84],
  ]) {
    const [px, py] = at(u, v);
    sol.boxRot(px, py, r.ang, bl, bw, gmin - 0.6, z(wingH), bid, wingH, gmean, brickCol);
  }
  // 標誌性中央 60 m 高塔（逐級收分＋尖頂）
  const [tx, ty] = at(0, -W * 0.40);
  sol.boxRot(tx, ty, r.ang, 15, 15, z(wingH), z(44), bid, 44, gmean, brickCol);
  sol.frustum(tx, ty, r.ang, 12.5, 9.5, z(44), z(53), bid, 0, gmean, false, WHITE);
  sol.frustum(tx, ty, r.ang, 8.5, 1.4, z(53), z(60), bid, 0, gmean, false, hexToRgb01('#46525e'));
  return z(60);
}

// ---------- 9. 臺北車站（宏偉歇山大屋頂＋中央採光天窗） ----------
export function buildStationGable(sol, b, bid, gmin, gmean, accent) {
  const r = b.rect, L = Math.max(r.L, r.W), W = Math.min(r.L, r.W);
  const co = Math.cos(r.ang), si = Math.sin(r.ang);
  const cx = r.cx, cy = r.cy, z = (m) => gmean + m;
  const roofCol = accent || hexToRgb01('#4e5964');
  const wallH = 24, topH = 44;
  const at = (u, v, zz) => [cx + u * co - v * si, cy + u * si + v * co, zz];

  sol.boxRot(cx, cy, r.ang, L * 0.96, W * 0.94, gmin - 0.6, z(wallH), bid, wallH, gmean);
  const e = [at(-L * 0.52, -W * 0.52, z(wallH)), at(L * 0.52, -W * 0.52, z(wallH)), at(L * 0.52, W * 0.52, z(wallH)), at(-L * 0.52, W * 0.52, z(wallH))];
  const t = [at(-L * 0.28, -W * 0.24, z(topH)), at(L * 0.28, -W * 0.24, z(topH)), at(L * 0.28, W * 0.24, z(topH)), at(-L * 0.28, W * 0.24, z(topH))];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; sol.quad(e[i], e[j], t[j], t[i], bid, 0, gmean, roofCol); }
  sol.quad(t[0], t[1], t[2], t[3], bid, 0, gmean, WHITE);
  return z(topH);
}

// ---------- 10. 奇美博物館（新古典柱廊雙翼＋中央白色圓頂） ----------
export function buildClassicalDome(sol, b, bid, gmin, gmean, accent) {
  const r = b.rect, L = Math.max(r.L, r.W), W = Math.min(r.L, r.W);
  const cx = r.cx, cy = r.cy, z = (m) => gmean + m;
  const c0 = accent || WHITE;
  sol.boxRot(cx, cy, r.ang, L * 0.96, W * 0.72, gmin - 0.6, z(18), bid, 18, gmean, c0);
  sol.boxRot(cx, cy, r.ang, L * 0.36, W * 0.96, gmin - 0.6, z(22), bid, 22, gmean, c0);
  // 中央鼓座＋穹頂＋榮耀天使塔頂
  const dr = Math.min(L, W) * 0.20;
  sol.ngonFrustum(cx, cy, r.ang, 20, dr, dr, z(22), z(30), bid, 0, gmean, c0);
  sol.sphere(cx, cy, z(30), dr, 20, 10, bid, 0, gmean, c0);
  sol.ngonFrustum(cx, cy, r.ang, 8, dr * 0.14, dr * 0.05, z(30 + dr), z(30 + dr + 8), bid, 0, gmean, hexToRgb01('#d4a942'));
  return z(30 + dr + 8);
}

// ---------- 11. 高雄展覽館（雙波浪曲面海灣展館屋頂） ----------
export function buildWaveRoof(sol, b, bid, gmin, gmean, accent) {
  const r = b.rect, L = Math.max(r.L, r.W), W = Math.min(r.L, r.W);
  const co = Math.cos(r.ang), si = Math.sin(r.ang);
  const cx = r.cx, cy = r.cy, z = (m) => gmean + m;
  const roofCol = accent || hexToRgb01('#dce4ec');
  const at = (u, v, zz) => [cx + u * co - v * si, cy + u * si + v * co, zz];
  const NU = 20, NV = 6;
  const grid = [];
  for (let i = 0; i <= NU; i++) {
    const u = -L / 2 + (L * i) / NU;
    const f = i / NU;
    const wave = 13 + 12 * Math.sin(f * Math.PI * 2.15) * Math.sin(f * Math.PI) + 7 * Math.sin(f * Math.PI);
    const row = [];
    for (let j = 0; j <= NV; j++) {
      const v = -W / 2 + (W * j) / NV;
      const archV = 3.2 * Math.sin((j / NV) * Math.PI);
      row.push(at(u, v, z(wave + archV)));
    }
    grid.push(row);
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      sol.quad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1], bid, 0, gmean, roofCol);
    }
    // 兩側玻璃牆
    const a0 = grid[i][0], a1 = grid[i + 1][0], b0 = grid[i][NV], b1 = grid[i + 1][NV];
    sol.quad([a0[0], a0[1], gmin - 0.6], [a1[0], a1[1], gmin - 0.6], a1, a0, bid, 20, gmean);
    sol.quad([b1[0], b1[1], gmin - 0.6], [b0[0], b0[1], gmin - 0.6], b0, b1, bid, 20, gmean);
  }
  return z(31);
}

// ---------- 12. 臺北表演藝術中心 / 臺中國家歌劇院 / 高雄流行音樂中心 ----------
export function buildTPAC(sol, b, bid, gmin, gmean, accent) {
  const r = b.rect, L = Math.max(r.L, r.W), W = Math.min(r.L, r.W);
  const co = Math.cos(r.ang), si = Math.sin(r.ang);
  const cx = r.cx, cy = r.cy, z = (m) => gmean + m;
  const at = (u, v) => [cx + u * co - v * si, cy + u * si + v * co];
  const H = Math.max(b.h, 48);
  const spCol = accent || hexToRgb01('#d8dde3');
  sol.boxRot(cx, cy, r.ang, L * 0.52, W * 0.65, gmin - 0.6, z(H), bid, H, gmean);
  const [x1, y1] = at(-L * 0.26, 0);
  sol.boxRot(x1, y1, r.ang, L * 0.36, W * 0.48, z(10), z(H * 0.78), bid, H, gmean);
  const [x2, y2] = at(0, W * 0.24);
  sol.boxRot(x2, y2, r.ang, L * 0.34, W * 0.42, z(12), z(H * 0.72), bid, H, gmean);
  const [sx, sy] = at(L * 0.28, -W * 0.08);
  sol.sphere(sx, sy, z(24), Math.min(20, W * 0.34), 18, 12, bid, 0, gmean, spCol);
  return z(H);
}

export function buildOpera(sol, b, bid, gmin, gmean) {
  const r = b.rect, L = Math.max(r.L, r.W), W = Math.min(r.L, r.W);
  const cx = r.cx, cy = r.cy, z = (m) => gmean + m;
  const H = Math.max(b.h, 37.7);
  sol.boxRot(cx, cy, r.ang, L * 0.94, W * 0.92, gmin - 0.6, z(H * 0.88), bid, H, gmean);
  const co = Math.cos(r.ang), si = Math.sin(r.ang);
  const at = (u, v) => [cx + u * co - v * si, cy + u * si + v * co];
  for (const [u, v, rad, hh] of [[-L * 0.22, -W * 0.14, W * 0.26, H * 1.02], [L * 0.18, W * 0.12, W * 0.28, H * 1.05], [0, -W * 0.04, W * 0.22, H * 0.98]]) {
    const [px, py] = at(u, v);
    sol.ngonFrustum(px, py, r.ang, 14, rad, rad * 0.72, z(H * 0.72), z(hh), bid, 0, gmean);
  }
  return z(H * 1.05);
}

export function buildHexCluster(sol, b, bid, gmin, gmean) {
  const r = b.rect, L = Math.max(r.L, r.W), W = Math.min(r.L, r.W);
  const co = Math.cos(r.ang), si = Math.sin(r.ang);
  const cx = r.cx, cy = r.cy, z = (m) => gmean + m;
  const at = (u, v) => [cx + u * co - v * si, cy + u * si + v * co];
  const H = Math.max(b.h, 42);
  for (const [u, v, rad, hh] of [
    [-L * 0.22, 0, Math.min(L, W) * 0.38, H * 0.72],
    [L * 0.04, W * 0.08, Math.min(L, W) * 0.34, H * 1.08],
    [L * 0.26, -W * 0.1, Math.min(L, W) * 0.30, H * 0.56],
  ]) {
    const [px, py] = at(u, v);
    sol.ngonFrustum(px, py, r.ang, 6, rad, rad * 0.88, gmin - 0.6, z(hh), bid, hh, gmean);
  }
  return z(H * 1.08);
}

export const LANDMARK_BUILDERS = {
  '101': buildTower101,
  '85sky': build85Sky,
  dome: buildDome,
  cks: buildCKS,
  agora: buildAgora,
  swept_roof: buildSweptRoof,
  palace: buildPalace,
  presidential: buildPresidential,
  station_gable: buildStationGable,
  classical_dome: buildClassicalDome,
  wave_roof: buildWaveRoof,
  tpac: buildTPAC,
  opera: buildOpera,
  hex_cluster: buildHexCluster,
};

// =========================================================================
// 特色橋梁地標幾何庫
// =========================================================================
function samplePath(pts, dists, s) {
  const total = dists[dists.length - 1];
  const t = Math.max(0, Math.min(total, s));
  let lo = 0, hi = dists.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (dists[m] <= t) lo = m; else hi = m; }
  const span = dists[hi] - dists[lo] || 1;
  const f = (t - dists[lo]) / span;
  const a = pts[lo], b = pts[hi];
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  return {
    x: a[0] + dx * f, y: a[1] + dy * f, z: a[2] + (b[2] - a[2]) * f,
    tx: dx / L, ty: dy / L, nx: -dy / L, ny: dx / L,
  };
}
function pathDists(pts) {
  const d = [0];
  for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return d;
}

// 1. 關渡大橋（經典三跨連續繫桿紅鋼拱＋平滑 28 段拱肋＋斜撐＋吊索）
function buildGuanduArch(sol, pts, width, bid, col) {
  const dists = pathDists(pts), total = dists[dists.length - 1];
  if (total < 60) return;
  const hw = Math.max(7.5, width * 0.56);
  const spans = [
    [0.05, 0.31, Math.min(34, total * 0.064)],
    [0.31, 0.69, Math.min(48, total * 0.092)],
    [0.69, 0.95, Math.min(34, total * 0.064)],
  ];
  const ribR = Math.max(1.25, Math.min(2.1, total * 0.0036));
  const hangerR = Math.max(0.28, ribR * 0.24);
  const N = 28;

  for (const [f0, f1, rise] of spans) {
    const s0 = f0 * total, s1 = f1 * total;
    const leftPts = [], rightPts = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = samplePath(pts, dists, s0 + (s1 - s0) * u);
      const arch = Math.sin(Math.PI * u);
      const h = rise * Math.pow(arch, 0.92);
      const lean = hw * (1 - 0.18 * arch);
      const z = p.z + h;
      leftPts.push([p.x + p.nx * lean, p.y + p.ny * lean, z]);
      rightPts.push([p.x - p.nx * lean, p.y - p.ny * lean, z]);
    }
    sol.sweep(leftPts, ribR * 1.4, ribR * 1.6, bid, 0, 0, col);
    sol.sweep(rightPts, ribR * 1.4, ribR * 1.6, bid, 0, 0, col);
    for (let i = 2; i <= N - 2; i += 2) {
      const u = i / N;
      const p = samplePath(pts, dists, s0 + (s1 - s0) * u);
      const lp = leftPts[i], rp = rightPts[i];
      sol.tube([p.x + p.nx * hw, p.y + p.ny * hw, p.z], lp, hangerR, 5, bid, col);
      sol.tube([p.x - p.nx * hw, p.y - p.ny * hw, p.z], rp, hangerR, 5, bid, col);
      if (lp[2] - p.z > rise * 0.42) {
        sol.tube(lp, rp, ribR * 0.45, 5, bid, col);
        if (i + 2 <= N - 2 && leftPts[i + 2][2] - p.z > rise * 0.42) {
          sol.tube(lp, rightPts[i + 2], ribR * 0.28, 4, bid, col);
          sol.tube(rp, leftPts[i + 2], ribR * 0.28, 4, bid, col);
        }
      }
    }
  }
}

function buildDazhiBridge(sol, pts, width, bid, col) {
  const dists = pathDists(pts), total = dists[dists.length - 1];
  if (total < 60) return;
  const hw = Math.max(7.5, width * 0.52);
  const towerS = total * 0.34;
  const base = samplePath(pts, dists, towerS);
  const H = Math.min(72, Math.max(46, total * 0.22));
  const curvePts = [], N = 16;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const fwd = H * 0.52 * (u * u * 0.85 + u * 0.15);
    curvePts.push([base.x + base.tx * fwd, base.y + base.ty * fwd, base.z - 2 + H * Math.sin(u * Math.PI * 0.56)]);
  }
  sol.sweep(curvePts, 3.6, 3.2, bid, 0, 0, col);
  const anchors = [0.45, 0.54, 0.63, 0.72, 0.81, 0.89, 0.96];
  for (let k = 0; k < anchors.length; k++) {
    const top = curvePts[Math.min(N, Math.round(anchors[k] * N))];
    const mainS = towerS + total * (0.12 + k * 0.075);
    if (mainS < total * 0.96) {
      const p = samplePath(pts, dists, mainS);
      for (const s of [-1, 1]) sol.tube(top, [p.x + p.nx * hw * s, p.y + p.ny * hw * s, p.z], 0.32, 4, bid, WHITE);
    }
    if (k < 4) {
      const backS = towerS - total * (0.07 + k * 0.06);
      if (backS > total * 0.04) {
        const p = samplePath(pts, dists, backS);
        for (const s of [-1, 1]) sol.tube(top, [p.x + p.nx * hw * s, p.y + p.ny * hw * s, p.z], 0.32, 4, bid, WHITE);
      }
    }
  }
}

function buildDanjiangBridge(sol, pts, width, bid, col) {
  const dists = pathDists(pts), total = dists[dists.length - 1];
  if (total < 120) return;
  const hw = Math.max(9.0, width * 0.54);
  const towerS = total * 0.52;
  const base = samplePath(pts, dists, towerS);
  const H = Math.min(185, Math.max(115, total * 0.21));
  const c0 = col || WHITE;
  for (const s of [-1, 1]) {
    const leg = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      const spread = hw * 0.75 * Math.pow(1 - u, 1.5);
      leg.push([base.x + base.nx * spread * s, base.y + base.ny * spread * s, base.z - 12 + (H * 0.58 + 12) * u]);
    }
    sol.sweep(leg, 4.4, 3.6, bid, 0, 0, c0);
  }
  sol.frustum(base.x, base.y, Math.atan2(base.ty, base.tx), 5.8, 2.2, base.z + H * 0.52, base.z + H, bid, 0, base.z, false, c0);
  for (let k = 0; k < 10; k++) {
    const f = k / 9;
    const top = [base.x, base.y, base.z + H * (0.48 + 0.46 * f)];
    for (const dir of [-1, 1]) {
      const ds = towerS + dir * total * (0.06 + (dir > 0 ? 0.43 : 0.34) * f);
      if (ds > total * 0.03 && ds < total * 0.97) {
        const p = samplePath(pts, dists, ds);
        for (const s of [-1, 1]) sol.tube(top, [p.x + p.nx * hw * s, p.y + p.ny * hw * s, p.z], 0.36, 4, bid, c0);
      }
    }
  }
}

function buildSheziBridge(sol, pts, width, bid, col) {
  const dists = pathDists(pts), total = dists[dists.length - 1];
  if (total < 80) return;
  const hw = Math.max(7.5, width * 0.52);
  const towerS = total * 0.38;
  const base = samplePath(pts, dists, towerS);
  const H = Math.min(95, Math.max(60, total * 0.24));
  const c0 = col || WHITE;
  const top = [base.x - base.tx * H * 0.34, base.y - base.ty * H * 0.34, base.z + H];
  sol.tube([base.x, base.y, base.z - 6], top, 2.4, 8, bid, c0);
  for (let k = 0; k < 7; k++) {
    const f = k / 6;
    const anc = [base.x + (top[0] - base.x) * (0.52 + 0.44 * f), base.y + (top[1] - base.y) * (0.52 + 0.44 * f), base.z + H * (0.52 + 0.44 * f)];
    const p1 = samplePath(pts, dists, Math.min(total * 0.95, towerS + total * (0.1 + 0.42 * f)));
    for (const s of [-1, 1]) sol.tube(anc, [p1.x + p1.nx * hw * s, p1.y + p1.ny * hw * s, p1.z], 0.3, 4, bid, c0);
    if (k < 4) {
      const p2 = samplePath(pts, dists, Math.max(total * 0.05, towerS - total * (0.08 + 0.2 * f)));
      for (const s of [-1, 1]) sol.tube(anc, [p2.x + p2.nx * hw * s, p2.y + p2.ny * hw * s, p2.z], 0.3, 4, bid, c0);
    }
  }
}

function buildTrussBridge(sol, pts, width, bid, col) {
  const dists = pathDists(pts), total = dists[dists.length - 1];
  if (total < 40) return;
  const hw = Math.max(5.5, width * 0.56);
  const nBays = Math.max(3, Math.round(total / 18));
  const H = Math.min(11, Math.max(7.5, width * 0.85));
  const c0 = col || hexToRgb01('#b83228');
  const topL = [], topR = [], botL = [], botR = [];
  for (let i = 0; i <= nBays; i++) {
    const p = samplePath(pts, dists, (i / nBays) * total);
    const archH = H * (0.75 + 0.25 * Math.sin((i % 4) / 4 * Math.PI));
    botL.push([p.x + p.nx * hw, p.y + p.ny * hw, p.z]);
    botR.push([p.x - p.nx * hw, p.y - p.ny * hw, p.z]);
    topL.push([p.x + p.nx * hw, p.y + p.ny * hw, p.z + archH]);
    topR.push([p.x - p.nx * hw, p.y - p.ny * hw, p.z + archH]);
  }
  sol.sweep(topL, 1.0, 1.0, bid, 0, 0, c0);
  sol.sweep(topR, 1.0, 1.0, bid, 0, 0, c0);
  for (let i = 0; i < nBays; i++) {
    sol.tube(botL[i], topL[i], 0.36, 4, bid, c0);
    sol.tube(botR[i], topR[i], 0.36, 4, bid, c0);
    sol.tube(topL[i], topR[i], 0.36, 4, bid, c0);
    sol.tube(botL[i], topL[i + 1], 0.36, 4, bid, c0);
    sol.tube(botR[i], topR[i + 1], 0.36, 4, bid, c0);
  }
}

function buildGenericArch(sol, pts, width, bid, col) {
  const dists = pathDists(pts), total = dists[dists.length - 1];
  if (total < 35) return;
  const hw = Math.max(5.5, width * 0.55);
  const rise = Math.min(32, Math.max(12, total * 0.16));
  const N = 18, c0 = col || WHITE;
  const L = [], R = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, p = samplePath(pts, dists, u * total);
    const z = p.z + rise * Math.sin(Math.PI * u);
    L.push([p.x + p.nx * hw, p.y + p.ny * hw, z]);
    R.push([p.x - p.nx * hw, p.y - p.ny * hw, z]);
  }
  sol.sweep(L, 1.4, 1.6, bid, 0, 0, c0);
  sol.sweep(R, 1.4, 1.6, bid, 0, 0, c0);
  for (let i = 2; i <= N - 2; i += 2) {
    const p = samplePath(pts, dists, (i / N) * total);
    sol.tube([p.x + p.nx * hw, p.y + p.ny * hw, p.z], L[i], 0.25, 4, bid, c0);
    sol.tube([p.x - p.nx * hw, p.y - p.ny * hw, p.z], R[i], 0.25, 4, bid, c0);
    if (L[i][2] - p.z > rise * 0.5) sol.tube(L[i], R[i], 0.5, 4, bid, c0);
  }
}

export const BRIDGE_BUILDERS = {
  guandu: buildGuanduArch,
  dazhi: buildDazhiBridge,
  danjiang: buildDanjiangBridge,
  shezi: buildSheziBridge,
  truss: buildTrussBridge,
  arch: buildGenericArch,
  cable_stayed: buildSheziBridge,
};
