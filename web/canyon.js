// 街谷的天空遮蔽。把建物高度攤成平滑的「周圍屋高」底圖，牆面和屋頂各取樣一次：
// 夾在樓群裡的低處較暗，獨立的屋子和高過鄰居的樓層保持明亮。只影響環境光，不改直射日光。
import * as THREE from 'three';

export const CANYON_RANGE = 90;   // 貼圖一格的最大平均屋高（公尺）

export function canyonField(blds, half, cell = 6) {
  const n = Math.max(32, Math.min(640, Math.round(2 * half / cell))), step = 2 * half / n;
  const H = new Float32Array(n * n), xs = [];
  for (const b of blds) {
    const ring = b.rings?.[0];
    if (!ring || ring.length < 3 || b.on !== undefined || !(b.h > 0)) continue;
    let lo = Infinity, hi = -Infinity;
    for (const [, y] of ring) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    // 每格取四條掃描線，保留小房子的覆蓋比例。
    const sub = 4, a = Math.max(0, Math.floor((lo + half) / step * sub)), z = Math.min(n * sub - 1, Math.ceil((hi + half) / step * sub));
    for (let s = a; s <= z; s++) {
      const y = (s + 0.5) / sub * step - half, row = Math.floor(s / sub) * n;
      xs.length = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[i], [x2, y2] = ring[j];
        if ((y1 > y) !== (y2 > y)) xs.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const l = (xs[k] + half) / step, r = (xs[k + 1] + half) / step;
        for (let c = Math.max(0, Math.floor(l)); c <= Math.min(n - 1, Math.floor(r)); c++) {
          H[row + c] += b.h / sub * Math.max(0, Math.min(r, c + 1) - Math.max(l, c));
        }
      }
    }
  }
  // 三次方框模糊接近高斯，半徑約 18 公尺，等於一條街加兩側建物的尺度。
  const radius = Math.max(1, Math.round(18 / step / 1.6)), tmp = new Float32Array(n * n), width = 2 * radius + 1;
  const pass = (src, dst, stride, jump) => {
    for (let r = 0; r < n; r++) {
      let sum = 0;
      const at = (i) => src[r * jump + Math.max(0, Math.min(n - 1, i)) * stride];
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < n; i++) { dst[r * jump + i * stride] = sum / width; sum += at(i + radius + 1) - at(i - radius); }
    }
  };
  for (let i = 0; i < 3; i++) { pass(H, tmp, 1, n); pass(tmp, H, n, 1); }
  return { data: H, n, step };
}

export function canyonTexture(blds, half, cell) {
  const { data, n } = canyonField(blds, half, cell), bytes = new Uint8Array(n * n);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.round(Math.min(1, data[i] / CANYON_RANGE) * 255);
  const tex = new THREE.DataTexture(bytes, n, n, THREE.RedFormat);
  tex.unpackAlignment = 1;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// height：離地高度；normalXZ：外牆法線。牆面往外退半條街取樣，避免讀到自己的屋高。
export const CANYON_GLSL = /* glsl */`
  float canyonSky(sampler2D field, float halfM, vec2 xz, vec2 normalXZ, float height) {
    vec2 at = (xz + normalXZ * 9.0) * vec2(1.0, -1.0);
    float around = texture2D(field, 0.5 + at / (2.0 * halfM)).r * ${CANYON_RANGE.toFixed(1)};
    float hidden = clamp((around * 1.5 - height) / (around * 1.5 + 5.0), 0.0, 1.0);
    return 1.0 - hidden;
  }
`;
