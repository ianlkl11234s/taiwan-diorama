// 程序化貼圖（全部用 canvas 畫，不載外部圖檔）。
// 注意：不用 canvas filter blur（會讓 Chrome 改走 GPU 畫布，在軟體 WebGL 下可能掉 context），柔光一律用徑向漸層或疊線。
import * as THREE from 'three';

// 地層色帶：1×512 的條狀貼圖。bands＝[[顏色, 相對厚度], ...]，由上往下排，會重複。
export function strataTexture(bands, jitter = 0.04, seed = 1) {
  const W = 512, c = document.createElement('canvas');
  c.width = 4; c.height = W;
  const g = c.getContext('2d');
  const total = bands.reduce((s, b) => s + b[1], 0);
  let y = 0, rnd = seed;
  const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  for (const [col, t] of bands) {
    const h = (t / total) * W;
    g.fillStyle = col; g.fillRect(0, y, 4, h + 1);
    for (let k = 0; k < h; k += 2) {
      g.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${jitter * rand()})`;
      g.fillRect(0, y + k, 4, 2);
    }
    y += h;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 接觸陰影：中央深、往外淡的柔邊方形（白色漂浮的地面只有影子）
export function contactShadowTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = Math.abs(x / (size - 1) * 2 - 1), v = Math.abs(y / (size - 1) * 2 - 1);
    const d = Math.hypot(Math.max(0, u - 0.55), Math.max(0, v - 0.55)) + Math.min(0, Math.max(u - 0.55, v - 0.55));
    // 1.7 倍寬的陰影平面上，約 0.60 是框腳。壓出窄接觸帶，疊上大面柔影。
    const soft = Math.max(0, 1 - Math.max(0, d + 0.1) / 0.45);
    const foot = Math.max(0, 1 - Math.max(0, d - 0.034) / 0.088);
    const k = (y * size + x) * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = 0;
    img.data[k + 3] = Math.round(255 * (0.58 * soft * soft + 0.42 * foot * foot));
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

// ---------- 地面遮罩（OSM 道路、綠地、鋪面烘進頂面材質） ----------
// R＝道路（車道 1.0、步道／階梯 0.55）、G＝綠地、B＝鋪面（停車場、廣場）。
export const TRAILS = new Set(['footway', 'path', 'steps', 'cycleway', 'track', 'bridleway']);
export const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link']);

// 沒有圖資分類的地面改看衛星土地覆蓋：林地、灌叢、草地與溼地畫成綠地，避免整片山谷變成都市地面的米色。
const COVER_GREEN = { 10: 1, 20: 0.95, 30: 0.9, 40: 0.55, 90: 0.9, 95: 1, 100: 0.7 };
// 山村的「建成區」夾著菜園與草地；全區建成比例低時讓空地帶綠，貼著房子的院子另外畫。都市維持鋪面。
export function villageGreen(samples) {
  let built = 0; for (const v of samples) if (v === 50) built++;
  const t = Math.min(1, Math.max(0, (built / samples.length - 0.12) / 0.26));
  return 0.62 * (1 - t * t * (3 - 2 * t));
}
// 每格地面帶多少綠。散在樹林裡的建成格（廢墟、零星農舍）幾乎全綠，成片的街區才露出鋪面；都市不變。
export function coverGreen(samples, n) {
  const village = villageGreen(samples), out = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    if (samples[i] !== 50) { out[i] = COVER_GREEN[samples[i]] || 0; continue; }
    if (!village) continue;
    const r = Math.floor(i / n), q = i % n; let same = 0, all = 0;
    for (let a = Math.max(0, r - 2); a <= Math.min(n - 1, r + 2); a++) for (let b = Math.max(0, q - 2); b <= Math.min(n - 1, q + 2); b++) { all++; if (samples[a * n + b] === 50) same++; }
    const t = Math.min(1, Math.max(0, (same / all - 0.25) / 0.45));
    out[i] = village * (1 + 0.45 * (1 - t * t * (3 - 2 * t)));
  }
  return out;
}
function coverLayer(cover) {
  // samples 在林地與房屋交界處是 0（九宮格不一致）；改看每格原始分類，交界才不會變成一圈鋪面。
  const { n, cells } = cover, samples = cells?.length === n * n ? cells : cover.samples, green = coverGreen(samples, n), c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), image = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const k = green[i]; image.data[i * 4 + 1] = 255; image.data[i * 4 + 3] = Math.round(255 * k); }
  g.putImageData(image, 0, 0);
  return c;
}
// 每棟房子七公尺內有幾棟鄰房（以外框估計，最多數到三）。
export function company(list, reach = 7) {
  const cell = 40, grid = new Map(), count = new Uint8Array(list.length);
  const box = list.map((b) => { const xs = b.rings[0].map((p) => p[0]), ys = b.rings[0].map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  const cells = ([a, b, c, d], pad, use) => { for (let u = Math.floor((a - pad) / cell); u <= Math.floor((c + pad) / cell); u++) for (let v = Math.floor((b - pad) / cell); v <= Math.floor((d + pad) / cell); v++) use(u + ',' + v); };
  box.forEach((q, i) => cells(q, 0, (k) => { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }));
  box.forEach((q, i) => {
    const near = new Set();
    cells(q, reach, (k) => { for (const j of grid.get(k) || []) { const o = box[j]; if (j !== i && near.size < 3 && o[0] < q[2] + reach && o[2] > q[0] - reach && o[1] < q[3] + reach && o[3] > q[1] - reach) near.add(j); } });
    count[i] = near.size;
  });
  return count;
}
export function groundMaskTexture(roads, land, half, W = 2048, trails = [], blds = [], cover = null) {
  const c = document.createElement('canvas');
  c.width = c.height = W;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
  const k = W / (2 * half);
  const px = (x) => (x + half) * k, py = (y) => (half - y) * k;
  if (cover?.samples) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(coverLayer(cover), 0, 0, W, W); }
  const poly = (rings) => {
    g.beginPath();
    for (const r of rings) r.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
    g.closePath();
    g.fill('evenodd');
  };
  if (cover?.samples) { g.fillStyle = '#000'; for (const l of land) if (l.c === 'paved') poly(l.rings); }   // 鋪面範圍以圖資為準
  g.globalCompositeOperation = 'lighter';
  for (const l of land) { g.fillStyle = l.c === 'green' ? 'rgb(0,255,0)' : 'rgb(0,0,255)'; poly(l.rings); }
  // Maximum, not sum: two crossing footpaths must not add up to a carriageway.
  g.globalCompositeOperation = 'lighten';
  g.lineCap = g.lineJoin = 'round';
  // Yards and alleys: the few metres around a building are paved, so close
  // neighbours share one hard surface while open fields keep their soil.
  // 四周沒有鄰房的屋子只踩出窄窄一圈，否則草坡上每棟房子都套著一個淡色光環。
  const homes = blds.filter((b) => b.on === undefined && !(b.min_h > 0) && b.rings[0].length > 2), close = company(homes);
  for (const [lo, hi, blue, width] of [[0, 0, 82, 2.8], [1, 1, 105, 4.2], [2, 2, 128, 5.6], [3, 1e9, 150, 7]]) {
    g.strokeStyle = `rgb(0,0,${blue})`; g.lineWidth = width * k; g.beginPath();
    homes.forEach((b, n) => {
      if (close[n] < lo || close[n] > hi) return;
      b.rings[0].forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
      g.closePath();
    });
    g.stroke();
  }
  const sorted = [...roads].sort((a, b) => TRAILS.has(b.c) - TRAILS.has(a.c));
  for (const r of sorted) {
    const trail = TRAILS.has(r.c);
    const steps = r.c === 'steps';
    g.strokeStyle = trail ? (steps ? 'rgb(170,0,0)' : 'rgb(140,0,0)') : 'rgb(255,0,0)';
    g.lineWidth = Math.max(trail ? 1.1 : 1.6, (steps ? Math.max(r.w, 3) : r.w) * k);
    g.beginPath();
    r.pts.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
    g.stroke();
  }
  // A＝登山步道。以獨立遮罩合併重疊路段，避免加色後被當成車道下切或打光。
  const image = g.getImageData(0, 0, W, W);
  g.clearRect(0, 0, W, W);
  if (trails?.length) {
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = '#fff';
    // 窄路面外緣淡出，保留地表紋理。
    g.beginPath();
    for (const { pts, routeOnly } of trails) if (!routeOnly) pts.forEach(([x, y], i) => i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y)));
    g.lineWidth = Math.max(1.6, 3.6 * k);
    g.globalAlpha = 0.28;
    g.stroke();
    g.lineWidth = Math.max(1.1, 2.1 * k);
    g.globalAlpha = 1;
    g.stroke();
  }
  const mask = trails?.length && g.getImageData(0, 0, W, W).data;
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = mask ? mask[i] : 0;
  const tex = new THREE.DataTexture(new Uint8Array(image.data.buffer), W, W);
  tex.flipY = true;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  tex.userData.image = image;
  return tex;
}

// 複合道路紋理貼圖（節省貼圖槽）：
//   R＝夜間路燈光點（逼真針點燈芯＋平方反比柔光暈，採 max 混合防雙向道與路口過曝）
//   G＝細緻道路刻線／車道線（給日落壓克力細白路網、紙質／暖光模型與純白建築微細街景線用）
//   B＝極柔和街道底光暈（給暖光模型底層柔散光與雨夜微弱反光用，採 max 混合絕不堆成亮黃帶）
// pools 為真時，街道底光改成逐盞路燈的光池：燈高約 8 公尺，照度隨距離平滑下降，兩盞之間自然變暗。
// 燈籠街的光：每顆燈籠在地上暈開約 9 公尺，相鄰的疊成一條連續的光帶。回傳北面在上、逐列的 0–255 強度。
export function lanternGlow(points, half, W) {
  const k = W / (2 * half), reach = Math.max(2, 9 * k), sum = new Float32Array(W * W), out = new Uint8ClampedArray(W * W);
  for (const [x, y] of points) {
    const cx = (x + half) * k - 0.5, cy = (half - y) * k - 0.5;
    for (let i = Math.max(0, Math.ceil(cy - reach)); i <= Math.min(W - 1, cy + reach); i++) for (let j = Math.max(0, Math.ceil(cx - reach)); j <= Math.min(W - 1, cx + reach); j++) {
      const d = Math.hypot(i - cy, j - cx) / reach;
      if (d < 1) sum[i * W + j] += 0.42 * (1 - d * d) ** 2;
    }
  }
  for (let i = 0; i < out.length; i++) if (sum[i]) out[i] = 255 * (1 - Math.exp(-sum[i]));
  return out;
}
// 有燈籠街時，把光帶放進路燈光圖的第四通道；沒有時沿用原本的貼圖。
export function withLanterns(tex, points, half) {
  if (!points?.length) return tex;
  const W = tex.image.width, src = tex.image.getContext('2d').getImageData(0, 0, W, W).data, glow = lanternGlow(points, half, W), data = new Uint8Array(W * W * 4);
  for (let r = 0; r < W; r++) for (let c = 0; c < W; c++) { const i = (r * W + c) * 4, o = ((W - 1 - r) * W + c) * 4; data[o] = src[i]; data[o + 1] = src[i + 1]; data[o + 2] = src[i + 2]; data[o + 3] = glow[r * W + c]; }
  const lit = new THREE.DataTexture(data, W, W, THREE.RGBAFormat);
  lit.magFilter = THREE.LinearFilter; lit.minFilter = THREE.LinearMipmapLinearFilter; lit.generateMipmaps = true; lit.anisotropy = 8; lit.colorSpace = THREE.NoColorSpace; lit.needsUpdate = true;
  return lit;
}

export function streetLightTexture(roads, half, W = 1536, pools = false, plan = null) {
  const c = document.createElement('canvas');
  c.width = c.height = W;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
  const k = W / (2 * half);
  const px = (x) => (x + half) * k, py = (y) => (half - y) * k;

  // 各通道獨立離屏繪製（以 'lighten' 取最大值，避免雙向道與交叉路口加總過曝），最後合成 R/G/B
  const makeCh = () => {
    const ch = document.createElement('canvas');
    ch.width = ch.height = W;
    const cg = ch.getContext('2d');
    cg.fillStyle = '#000'; cg.fillRect(0, 0, W, W);
    cg.lineCap = cg.lineJoin = 'round';
    return [ch, cg];
  };

  // 1) B 通道：低調柔和街道底光暈（max 混合，絕不疊爆成螢光黃帶）
  const [cB, gB] = makeCh();
  gB.globalCompositeOperation = 'lighten';
  for (const r of roads) {
    if (TRAILS.has(r.c)) continue;
    const isMaj = MAJOR.has(r.c);
    const w0 = Math.max(1.8, r.w * k);
    const layers = isMaj ? [[w0 * 2.1, 24], [w0 * 1.3, 46], [w0 * 0.7, 78]] : [[w0 * 1.4, 16], [w0 * 0.8, 34]];
    for (const [lw, v] of layers) {
      gB.strokeStyle = `rgb(0,0,${Math.round(pools ? v * 0.42 : v)})`;
      gB.lineWidth = lw;
      gB.beginPath();
      r.pts.forEach(([x, y], i) => (i ? gB.lineTo(px(x), py(y)) : gB.moveTo(px(x), py(y))));
      gB.stroke();
    }
  }

  // 2) G 通道：細緻道路刻線（所有車道細線＋主幹道線）
  const [cG, gG] = makeCh();
  gG.globalCompositeOperation = 'lighten';
  for (const r of roads) {
    if (TRAILS.has(r.c)) continue;
    const isMaj = MAJOR.has(r.c);
    gG.strokeStyle = isMaj ? 'rgb(0,210,0)' : 'rgb(0,105,0)';
    gG.lineWidth = isMaj ? Math.max(1.1, 1.25 * (W / 1536)) : Math.max(0.7, 0.8 * (W / 1536));
    gG.beginPath();
    r.pts.forEach(([x, y], i) => (i ? gG.lineTo(px(x), py(y)) : gG.moveTo(px(x), py(y))));
    gG.stroke();
  }

  // 3) R 通道：寫實針點路燈（平方反比衰減光暈＋自然錯落間距與亮度微差，避免一串大黃圓點）
  const [cR, gR] = makeCh();
  gR.globalCompositeOperation = 'lighten';
  const dotR = 2.8 * (W / 1024); // 約 4.2 m 柔光半徑，中心燈芯 < 1.2 m
  const makeLampGrad = (peak) => {
    const gr = gR.createRadialGradient(0, 0, 0, 0, 0, dotR);
    gr.addColorStop(0.0, `rgba(255,0,0,${peak.toFixed(2)})`);
    gr.addColorStop(0.22, `rgba(255,0,0,${(peak * 0.42).toFixed(2)})`);
    gr.addColorStop(0.55, `rgba(255,0,0,${(peak * 0.12).toFixed(2)})`);
    gr.addColorStop(1.0, 'rgba(255,0,0,0)');
    return gr;
  };
  const grads = [0.58, 0.72, 0.86, 0.98].map(makeLampGrad);
  // 地面照度 ∝ (1 + (d/h)²)^-1.5，畫到 3 倍燈高為止。
  const poolR = 24 * k, poolGrads = [150, 118].map((peak) => {
    const gr = gB.createRadialGradient(0, 0, 0, 0, 0, poolR);
    for (let i = 0; i <= 10; i++) { const d = i / 10 * 3, v = i === 10 ? 0 : (1 + d * d) ** -1.5 - 10 ** -1.5; gr.addColorStop(i / 10, `rgba(0,0,255,${(peak / 255 * v / (1 - 10 ** -1.5)).toFixed(4)})`); }
    return gr;
  });
  let rnd = 1337;
  const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);

  for (const r of roads) {
    if (TRAILS.has(r.c)) continue;
    const isMaj = MAJOR.has(r.c);
    const isRes = r.c === 'residential' || r.c === 'unclassified';
    if (!isMaj && !isRes) continue;
    const SP = isMaj ? 36 : 48;
    // 寬路兩側錯開配置（交錯而非並排一對圓點），窄路單側配置
    const bothSides = isMaj && r.w >= 14;
    const off = Math.max(2.2, r.w * 0.44);
    let carry = SP * (0.25 + 0.6 * rand());
    let idx = 0;
    for (let i = 1; i < r.pts.length; i++) {
      const [x0, y0] = r.pts[i - 1], [x1, y1] = r.pts[i];
      const L = Math.hypot(x1 - x0, y1 - y0);
      if (L < 1e-3) continue;
      const nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
      for (let d = carry; d < L; d += SP) {
        const x = x0 + ((x1 - x0) * d) / L, y = y0 + ((y1 - y0) * d) / L;
        // 偶爾微調亮度與輕微留白，模擬真實城市行道樹遮蔽與燈具差異
        if (rand() < 0.12) { idx++; continue; }
        const side = bothSides ? (idx % 2 === 0 ? 1 : -1) : (rand() < 0.5 ? 1 : -1);
        const core = grads[Math.floor(rand() * (isMaj ? 4 : 2))];
        // A deck is lit in its own local coordinates. Never stamp it onto
        // the surface street directly below. Keep the RNG sequence stable.
        if (plan?.fallback && (r.b || r.tunnel || r.elevated)) { idx++; continue; }
        if (plan?.covered(x + side * nx * off, y + side * ny * off, 23)) { idx++; continue; }
        plan?.fallback?.push([x + side * nx * off, y + side * ny * off, isMaj ? 2 : 1]);
        gR.fillStyle = core;
        gR.setTransform(1, 0, 0, 1, px(x + side * nx * off), py(y + side * ny * off));
        gR.fillRect(-dotR, -dotR, dotR * 2, dotR * 2);
        if (pools) {
          gB.fillStyle = poolGrads[isMaj ? 0 : 1];
          gB.setTransform(1, 0, 0, 1, px(x + side * nx * off * 0.6), py(y + side * ny * off * 0.6));
          gB.fillRect(-poolR, -poolR, poolR * 2, poolR * 2);
        }
        idx++;
      }
      carry = carry >= L ? carry - L : carry + SP * Math.ceil((L - carry) / SP) - L;
    }
  }
  // A small fixture has a tighter pool. The strongest sample wins at
  // overlaps, so a row of lights never accumulates to white.
  function place(x, y, level, fill) {
    const size = fill ? .78 : [.46,.67,.88][level];
    const core = fill ? .84 : [.54,.72,.88][level];
    gR.setTransform(core,0,0,core,px(x),py(y));
    gR.fillStyle = grads[fill ? 2 : level];
    gR.fillRect(-dotR,-dotR,2*dotR,2*dotR);
    gB.setTransform(size,0,0,size,px(x),py(y));
    gB.fillStyle = poolGrads[fill ? 0 : 1];
    gB.fillRect(-poolR,-poolR,2*poolR,2*poolR);
  }
  if (plan) {
    for (const [x,y,level] of plan.fixtures) place(x,y,level,false);
    for (const [x,y] of plan.fills) place(x,y,1,true);
  }
  gR.setTransform(1, 0, 0, 1, 0, 0); gB.setTransform(1, 0, 0, 1, 0, 0);

  // 三通道正交合成（R、G、B 互不干擾，lighter 等同精確位元合併）
  g.globalCompositeOperation = 'lighter';
  g.drawImage(cR, 0, 0);
  g.drawImage(cG, 0, 0);
  g.drawImage(cB, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

// 海面斜率貼圖。整數頻率能無縫平鋪，波向略為交錯，縮遠時由 mipmap 濾掉細紋。
export function swellTexture() {
  // 最細的波每張圖 35 個週期；128 格時一個波不到 4 格，放大後會變成十字格紋，所以用 256 格。
  const n = 256, data = new Uint8Array(n * n * 2);
  const waves = [[2,5],[1,8],[-3,9],[5,11],[1,14],[-6,17],[9,23],[-2,27],[4,31],[-13,35]];
  const table = Float32Array.from({ length: n }, (_, i) => Math.sin(i * Math.PI * 2 / n));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let dx = 0, dz = 0;
    for (let i = 0; i < waves.length; i++) {
      const [u, v] = waves[i];
      const q = table[(x * u + y * v + i * i * 17) & (n - 1)];
      dx += q * u / v;
      dz += q;
    }
    const j = (y * n + x) * 2;
    data[j] = 128 + 26 * dx;
    data[j + 1] = 128 + 12 * dz;
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// 海岸距離只需數十公尺。以格網向前、向後各掃一次，自訂切塊邊緣不會起浪。
export function coastTexture({ E, M, step, seaLevel, half }, water = [], features = []) {
  const distance = Uint8Array.from(E, h => h > seaLevel ? 0 : 255);
  for (const sign of [1, -1]) {
    for (let i = sign > 0 ? 0 : M - 1; i >= 0 && i < M; i += sign) {
      for (let j = sign > 0 ? 0 : M - 1; j >= 0 && j < M; j += sign) {
        const k = i * M + j;
        if (!distance[k]) continue;
        const previous = k - M * sign;
        const edge = j - sign < 0 || j - sign >= M;
        distance[k] = Math.min(distance[k], edge ? 255 : distance[k - sign] + 8,
          (distance[previous] ?? 255) + 8,
          j ? (distance[previous - 1] ?? 255) + 11 : 255,
          j < M - 1 ? (distance[previous + 1] ?? 255) + 11 : 255);
      }
    }
  }
  for (let i = 0; i < distance.length; i++) distance[i] = Math.min(255, distance[i] * step);
  // 同一張貼圖的 G 通道只在有河流面時建立。沿實際河面柔化交界，不增加每幀取樣。
  const rivers = water.filter(w => ['river','riverbank','tidal'].includes(w.kind) && Math.abs(w.level-seaLevel) < 1);
  // B 為濕地、A 為港池之外的開放度。Red/RG 紋理未提供的 BA 預設是 0、1。
  const wet = features.filter(f => f.rings && ['wetland','mangrove','mud','salt_pond'].includes(f.kind));
  const ports = features.filter(f => f.rings && ['harbour','marina'].includes(f.kind));
  // 接海港池常只出現在基礎水體。basin 也可能是滯洪池，只在海平面視為靜水。
  for (const w of water) if (w.kind==='harbour' || w.kind==='marina' ||
      (w.kind==='basin' && Math.abs(w.level-seaLevel)<0.05)) ports.push(w);
  const channels = wet.length || ports.length ? 4 : rivers.length ? 2 : 1;
  const bytes = channels === 1 ? distance : new Uint8Array(distance.length * channels);
  if (channels > 1) {
    for (let i=0; i<distance.length; i++) {
      bytes[i*channels] = distance[i];
      if (channels === 4) bytes[i*4+3] = 255;
    }
    const c = document.createElement('canvas');
    c.width = c.height = M;
    const g = c.getContext('2d',{willReadFrequently:true});
    const scale = M/(2*half);
    function paint(list,channel,metres) {
      if (!list.length || !g) return;
      g.clearRect(0,0,M,M);
      g.save();
      g.setTransform(scale,0,0,-scale,M/2,M/2);
      for (const f of list) {
        g.beginPath();
        for (const ring of f.rings) {
          g.moveTo(...ring[0]);
          for (let i=1; i<ring.length; i++) g.lineTo(...ring[i]);
          g.closePath();
        }
        g.fill('evenodd');
      }
      g.resetTransform();
      g.filter = 'blur(' + Math.min(32, metres*scale) + 'px)';
      g.globalCompositeOperation = 'copy';
      g.drawImage(c,0,0);
      g.restore();
      const mask = g.getImageData(0,0,M,M).data;
      for (let i=0; i<distance.length; i++) {
        const value = mask[i*4+3];
        bytes[i*channels+channel] = channel===3 ? 255-value : value;
      }
    }
    paint(rivers,1,32);
    paint(wet,2,14);
    paint(ports,3,24);
  }
  const format = channels===4 ? THREE.RGBAFormat : channels===2 ? THREE.RGFormat : THREE.RedFormat;
  const tex = new THREE.DataTexture(bytes,M,M,format);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
