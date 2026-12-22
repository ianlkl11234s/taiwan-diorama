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
    const a = Math.max(0, 1 - Math.max(0, d + 0.1) / 0.45);
    const k = (y * size + x) * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = 0;
    img.data[k + 3] = Math.round(255 * a * a);
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

// ---------- 地面遮罩（OSM 道路、綠地、鋪面烘進頂面材質） ----------
// R＝道路（車道 1.0、步道／階梯 0.55）、G＝綠地、B＝鋪面（停車場、廣場）。
export const TRAILS = new Set(['footway', 'path', 'steps', 'cycleway', 'track', 'bridleway']);
export const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link']);

export function groundMaskTexture(roads, land, half, W = 2048, trails = [], blds = []) {
  const c = document.createElement('canvas');
  c.width = c.height = W;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
  const k = W / (2 * half);
  const px = (x) => (x + half) * k, py = (y) => (half - y) * k;
  g.globalCompositeOperation = 'lighter';
  const poly = (rings) => {
    g.beginPath();
    for (const r of rings) r.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
    g.closePath();
    g.fill('evenodd');
  };
  for (const l of land) { g.fillStyle = l.c === 'green' ? 'rgb(0,255,0)' : 'rgb(0,0,255)'; poly(l.rings); }
  // Maximum, not sum: two crossing footpaths must not add up to a carriageway.
  g.globalCompositeOperation = 'lighten';
  g.lineCap = g.lineJoin = 'round';
  // Yards and alleys: the few metres around a building are paved, so close
  // neighbours share one hard surface while open fields keep their soil.
  g.strokeStyle = 'rgb(0,0,150)';
  g.lineWidth = 7 * k;
  g.beginPath();
  for (const b of blds) if (b.on === undefined && !(b.min_h > 0) && b.rings[0].length > 2) {
    b.rings[0].forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
    g.closePath();
  }
  g.stroke();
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
export function streetLightTexture(roads, half, W = 1536) {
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
      gB.strokeStyle = `rgb(0,0,${v})`;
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
        gR.fillStyle = grads[Math.floor(rand() * (isMaj ? 4 : 2))];
        gR.setTransform(1, 0, 0, 1, px(x + side * nx * off), py(y + side * ny * off));
        gR.fillRect(-dotR, -dotR, dotR * 2, dotR * 2);
        idx++;
      }
      carry = carry >= L ? carry - L : carry + SP * Math.ceil((L - carry) / SP) - L;
    }
  }
  gR.setTransform(1, 0, 0, 1, 0, 0);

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
  const n = 128, data = new Uint8Array(n * n * 2);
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
