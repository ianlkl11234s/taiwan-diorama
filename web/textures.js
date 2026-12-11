// 程序化貼圖（全部用 canvas 畫，不載外部圖檔）。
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
    // 層內細紋：一點點明暗顆粒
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
    // 圓角方形距離場：方塊本體在中間 60%，往外 20% 漸淡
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
// 用 'lighter' 疊色，三個通道互不干擾。v 方向：canvas 上＝北，CanvasTexture 預設 flipY，
// 所以 shader 裡 uv = ((x+half)/size, (y+half)/size)（y＝北）。
export const TRAILS = new Set(['footway', 'path', 'steps', 'cycleway', 'track', 'bridleway']);
export const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link']);

export function groundMaskTexture(roads, land, half, W = 2048) {
  const c = document.createElement('canvas');
  c.width = c.height = W;
  const g = c.getContext('2d');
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
  g.lineCap = g.lineJoin = 'round';
  // 先畫步道（較淡），再畫車道；同一像素疊加會飽和到 255，不會超過
  const sorted = [...roads].sort((a, b) => TRAILS.has(b.c) - TRAILS.has(a.c));
  for (const r of sorted) {
    const trail = TRAILS.has(r.c);
    // 階梯（象山步道）比一般步道寬一點、深一點，讓步道讀得出來
    const steps = r.c === 'steps';
    g.strokeStyle = trail ? (steps ? 'rgb(170,0,0)' : 'rgb(140,0,0)') : 'rgb(255,0,0)';
    g.lineWidth = Math.max(trail ? 1.1 : 1.6, (steps ? Math.max(r.w, 3) : r.w) * k);
    g.beginPath();
    r.pts.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;   // 遮罩是資料，不做 sRGB 轉換
  tex.userData.image = g.getImageData(0, 0, W, W);   // 給路面下切用（CPU 端讀）
  return tex;
}

// 夜間路燈：主要道路兩側每 28 m 一盞，暈開成淡淡的光點
export function streetLightTexture(roads, half, W = 1024) {
  const c = document.createElement('canvas');
  c.width = c.height = W;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
  const k = W / (2 * half);
  const px = (x) => (x + half) * k, py = (y) => (half - y) * k;
  g.globalCompositeOperation = 'lighter';
  // 不用 canvas filter（blur 會讓 Chrome 改走 GPU 畫布，在軟體 WebGL 下會弄丟 context）；用徑向漸層畫柔邊光點
  const dot = g.createRadialGradient(0, 0, 0, 0, 0, 2.6);
  dot.addColorStop(0, 'rgba(255,255,255,0.95)'); dot.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = dot;
  const SP = 28;
  for (const r of roads) {
    if (!MAJOR.has(r.c)) continue;
    const off = r.w / 2 - 1;
    let carry = SP / 2;
    for (let i = 1; i < r.pts.length; i++) {
      const [x0, y0] = r.pts[i - 1], [x1, y1] = r.pts[i];
      const L = Math.hypot(x1 - x0, y1 - y0);
      if (L < 1e-3) continue;
      const nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
      for (let d = carry; d < L; d += SP) {
        const x = x0 + ((x1 - x0) * d) / L, y = y0 + ((y1 - y0) * d) / L;
        for (const s of [-1, 1]) {
          g.setTransform(1, 0, 0, 1, px(x + s * nx * off), py(y + s * ny * off));
          g.fillRect(-2.6, -2.6, 5.2, 5.2);
        }
      }
      carry = carry >= L ? carry - L : carry + SP * Math.ceil((L - carry) / SP) - L;
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}
