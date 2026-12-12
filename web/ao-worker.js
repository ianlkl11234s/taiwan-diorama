// 非同步地形＋建物水平角 AO 預烤 Worker（Phase 5 效能優化）。
// 改用掃描線多邊形柵格化（取代主執行緒逐格 pointInPoly），並在背景算完 8 方向水平角遮蔽，避免開啟與拉動垂直誇大滑桿卡頓。

function sampleE(E, half, N, x, y) {
  const M = N + 1, step = (2 * half) / N;
  const fj = Math.min(N - 1e-6, Math.max(0, (x + half) / step));
  const fi = Math.min(N - 1e-6, Math.max(0, (half - y) / step));
  const j = Math.floor(fj), i = Math.floor(fi), tx = fj - j, ty = fi - i;
  const a = E[i * M + j], b = E[i * M + j + 1], c = E[(i + 1) * M + j], d = E[(i + 1) * M + j + 1];
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

// 掃描線填充多邊形外環（O(邊數 × 高度格數)，比逐點 pointInPoly 快 5–15 倍）
function rasterPoly(H, M, N, half, step, ring, top) {
  const len = ring.length;
  if (len < 3) return;
  let ymin = Infinity, ymax = -Infinity;
  for (let k = 0; k < len; k++) {
    const y = ring[k][1];
    if (y < ymin) ymin = y;
    if (y > ymax) ymax = y;
  }
  const i0 = Math.max(0, Math.ceil((half - ymax) / step));
  const i1 = Math.min(N, Math.floor((half - ymin) / step));
  if (i0 > i1) return;
  const xs = [];
  for (let i = i0; i <= i1; i++) {
    const y = half - i * step;
    xs.length = 0;
    for (let a = 0, b = len - 1; a < len; b = a++) {
      const y1 = ring[a][1], y2 = ring[b][1];
      if ((y1 > y) !== (y2 > y)) {
        const x1 = ring[a][0], x2 = ring[b][0];
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((u, v) => u - v);
    const rowOff = i * M;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const j0 = Math.max(0, Math.ceil((xs[k] + half) / step));
      const j1 = Math.min(N, Math.floor((xs[k + 1] + half) / step));
      for (let j = j0; j <= j1; j++) {
        if (top > H[rowOff + j]) H[rowOff + j] = top;
      }
    }
  }
}

let cachedH = null;
let cachedN = 0;
let cachedStep = 0;
let cachedE = null;

self.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'init') {
    const { E, N, half, blds } = msg;
    const M = N + 1, step = (2 * half) / N;
    const H = Float32Array.from(E);
    for (let k = 0; k < blds.length; k++) {
      const b = blds[k];
      if (b.on !== undefined || !b.rings || !b.rings[0]?.length) continue;
      const r = b.rings[0];
      const top = sampleE(E, half, N, r[0][0], r[0][1]) + b.h;
      rasterPoly(H, M, N, half, step, r, top);
    }
    cachedE = E;
    cachedH = H;
    cachedN = N;
    cachedStep = step;
    self.postMessage({ type: 'ready' });
    return;
  }
  if (msg.type === 'bake') {
    if (!cachedH) return;
    const { id, exag, strength } = msg;
    const N = cachedN, M = N + 1, step = cachedStep, E = cachedE, H = cachedH;
    const dirs = [
      [1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071],
      [-1, 0], [-0.7071, -0.7071], [0, -1], [0.7071, -0.7071],
    ];
    const dists = [1, 2, 4, 7, 12, 20, 32];
    const out = new Uint8Array(M * M);
    for (let i = 0; i < M; i++) {
      const outRow = (N - i) * M;
      for (let j = 0; j < M; j++) {
        const h0 = E[i * M + j] * exag;
        let occ = 0;
        for (let d0 = 0; d0 < 8; d0++) {
          const dx = dirs[d0][0], dy = dirs[d0][1];
          let best = 0;
          for (let s = 0; s < 7; s++) {
            const dist = dists[s];
            const ii = Math.round(i + dy * dist), jj = Math.round(j + dx * dist);
            if (ii < 0 || jj < 0 || ii > N || jj > N) break;
            const dh = H[ii * M + jj] * exag - h0;
            if (dh > 0) {
              const v = dh / Math.hypot(dh, dist * step);
              if (v > best) best = v;
            }
          }
          occ += best;
        }
        const ao = Math.max(0.25, 1 - strength * (occ * 0.125));
        out[outRow + j] = (ao * 255 + 0.5) | 0;
      }
    }
    self.postMessage({ type: 'baked', id, data: out }, [out.buffer]);
  }
};
