// 只有開啟田園圖層時才載入。一次烘成地表貼圖，避免每塊田各自一個 mesh。
import { tmerc, fnv1a, minRect } from './geom.js';
import { buildFarmland, pondSurfaces } from './farmland.js';
import { readFarmland } from './farm-sources.js';

self.onmessage = async ({ data: { center, half, clipRing, size, basins, options } }) => {
  try {
    const { lon, lat } = center;
    const P = tmerc(lon, lat);
    const corners = [-1, 1].flatMap(x => [-1, 1].map(y => P.inv(x * (half + 25), y * (half + 25))));
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    const raw = await readFarmland([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    const farm = buildFarmland(raw, P, half, clipRing, options);
    const counts = Object.fromEntries(Object.entries(farm).map(([key, list]) => [key, list.length]));
    counts.fields = new Set(farm.fields.map(f => f.sourceId)).size;
    const missing = Object.keys(raw.missing || {});
    if (!Object.values(counts).some(Boolean)) return self.postMessage({ counts, missing });

    // R 田塊色差，G 長軸（半圈），B 魚塭或水渠，A 農路。
    const ctx = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
    const k = size / (2 * half);
    ctx.setTransform(k, 0, 0, k, size / 2, size / 2);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.fillStyle = '#000';
    ctx.fillRect(-half, -half, 2 * half, 2 * half);
    const draw = (points, closed) => {
      ctx.moveTo(...points[0]);
      for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
      if (closed) ctx.closePath();
    };
    function area(rings, color, width) {
      ctx.beginPath();
      // 只對貼圖做短圓角。原始幾何和裁切環都不改，長直線仍是直線。
      for (const ring of rings) {
        const radius = !options.natural ? 0 : width === 0 ? 7 : ring.length <= 5 ? 1.25 : 4;
        for (let j = 0; j < ring.length; j++) {
          const [x, y] = ring[j];
          const toward = ([a, b]) => {
            const t = Math.min(0.4, radius / Math.max(0.01, Math.hypot(a-x, b-y)));
            return [x + t * (a-x), y + t * (b-y)];
          };
          const first = toward(ring[(j + ring.length - 1) % ring.length]);
          if (j) ctx.lineTo(...first); else ctx.moveTo(...first);
          ctx.quadraticCurveTo(x, y, ...toward(ring[(j + 1) % ring.length]));
        }
        ctx.closePath();
      }
      ctx.fillStyle = color;
      ctx.fill('evenodd');
      if (!width) return;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (const { rings, id, angle } of farm.fields) {
      const orientation = Math.round(((angle / Math.PI + 1) % 1) * 255);
      // 同一片耕區共享生長進度。用經緯度錨定，移動選框時色帶不跟著鏡頭跑。
      const { cx, cy } = minRect(rings);
      const [lng, latitude] = P.inv(cx, cy);
      const x = lng * 101000, y = latitude * 111000;
      const cluster = Math.sin(x / 123 + Math.cos(y / 180)) + Math.sin(y / 82 + x / 160);
      const tone = Math.round(163 + 30 * cluster + (fnv1a(id) % 57) - 28);
      area(rings, `rgb(${tone},${orientation},0)`, 1.1);
    }
    function lines(list, color, width) {
      ctx.beginPath();
      for (const points of list) draw(points, false);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    lines(farm.canals, '#0000fc', 3);
    const pixels = ctx.getImageData(0, 0, size, size).data;
    ctx.clearRect(-half, -half, 2 * half, 2 * half);
    if (farm.ponds.length) {
      // B 由岸向內漸深。全區只模糊一次，避免逐口池加濾鏡或多傳一張 GPU 貼圖。
      ctx.fillStyle = '#000';
      ctx.fillRect(-half, -half, 2 * half, 2 * half);
      for (const rings of options.natural ? pondSurfaces(farm.ponds, basins) : farm.ponds.map(p => p.rings)) {
        area(rings, `rgb(0,0,${204 + fnv1a(rings[0][0].join(',')) % 51})`, 0);
      }
      ctx.save();
      ctx.resetTransform();
      ctx.filter = `blur(${Math.min(5, 2.4 * k)}px)`;
      ctx.drawImage(ctx.canvas, 0, 0);
      ctx.restore();
      const pools = ctx.getImageData(0, 0, size, size).data;
      for (let i = 2; i < pixels.length; i += 4) {
        pixels[i] = Math.max(pixels[i], pools[i]);
      }
      ctx.clearRect(-half, -half, 2 * half, 2 * half);
    }
    lines(farm.farmRoads, '#fff', 3.5);
    const paths = ctx.getImageData(0, 0, size, size).data;
    for (let i = 3; i < pixels.length; i += 4) pixels[i] = paths[i];
    self.postMessage({ counts, missing, pixels: pixels.buffer, size }, [pixels.buffer]);
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
