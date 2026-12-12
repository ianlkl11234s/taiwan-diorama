// 任意形狀模型裁切與輪廓優化工具（方形／圓形／多邊形／手繪曲線）。
// 座標約定：多邊形環 ring 為局部公尺座標 [[x, y], ...]（x＝東、y＝北，逆時針 CCW，首尾不重複）。
// 演算法：Douglas-Peucker 去抖 → 面積／繞向正規化 → Chaikin 曲線平滑（手繪）→ 等距重採樣 → 精確網格邊界裁切。

export function ringSignedArea(ring) {
  let a = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % n];
    a += x1 * y2 - x2 * y1;
  }
  return a * 0.5;
}

export function ensureCCW(ring) {
  return ringSignedArea(ring) < 0 ? [...ring].reverse() : ring;
}

export function ringPerimeter(ring) {
  let len = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return len;
}

export function ringBBox(ring) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ring) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

// 圓形輪廓（逆時針 CCW，預設 96 段，平滑無折角）
export function makeCircleRing(radius, segs = 96) {
  const ring = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    ring.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }
  return ring;
}

// 經緯度圓形（供 MapLibre 地圖預覽用，首尾閉合）
export function circleCoordsLL(lon, lat, km, segs = 96) {
  const r = (km * 1000) / 2;
  const dlat = r / 110574;
  const dlon = r / (111320 * Math.cos((lat * Math.PI) / 180));
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([lon + Math.cos(a) * dlon, lat + Math.sin(a) * dlat]);
  }
  return pts;
}

// 去除過近重複點與近共線微抖動點
function dedupeRing(ring, minDist) {
  const out = [];
  for (const p of ring) {
    if (!out.length || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) >= minDist) {
      out.push([p[0], p[1]]);
    }
  }
  while (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < minDist) {
    out.pop();
  }
  return out;
}

// 閉合環 Douglas-Peucker 簡化（保留主要轉折，去除手繪顫抖）
function dpClosed(ring, eps) {
  if (ring.length <= 4 || eps <= 0) return ring;
  const pts = [...ring, ring[0]];
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const ax = pts[s][0], ay = pts[s][1], bx = pts[e][0], by = pts[e][1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let best = -1, bd2 = eps * eps;
    for (let i = s + 1; i < e; i++) {
      const px = pts[i][0], py = pts[i][1];
      let d2;
      if (l2 < 1e-12) d2 = (px - ax) ** 2 + (py - ay) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
        d2 = (px - (ax + t * dx)) ** 2 + (py - (ay + t * dy)) ** 2;
      }
      if (d2 > bd2) { bd2 = d2; best = i; }
    }
    if (best >= 0) { keep[best] = 1; stack.push([s, best], [best, e]); }
  }
  const out = [];
  for (let i = 0; i < ring.length; i++) if (keep[i]) out.push(ring[i]);
  return out.length >= 3 ? out : ring;
}

// Chaikin 閉合曲線平滑（每輪在每段 25% 與 75% 處切角，3 輪即得雕塑級有機曲線）
export function chaikinSmooth(ring, iterations = 3) {
  let cur = ring;
  for (let it = 0; it < iterations; it++) {
    const next = [], n = cur.length;
    if (n < 3) break;
    for (let i = 0; i < n; i++) {
      const a = cur[i], b = cur[(i + 1) % n];
      next.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      next.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    cur = next;
  }
  return cur;
}

// 等距弧長重採樣（讓自由曲線側牆頂點均勻分佈、法線順滑）
export function resampleRingUniform(ring, targetCount = 128) {
  const total = ringPerimeter(ring);
  if (total < 1e-6 || ring.length < 3) return ring;
  const step = total / targetCount;
  const out = [];
  let acc = 0, idx = 0, n = ring.length;
  let a = ring[0], b = ring[1];
  let segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let k = 0; k < targetCount; k++) {
    const target = k * step;
    while (acc + segLen < target && idx < n) {
      acc += segLen;
      idx++;
      a = ring[idx % n];
      b = ring[(idx + 1) % n];
      segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    const t = segLen > 1e-9 ? Math.max(0, Math.min(1, (target - acc) / segLen)) : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

// 細分長邊（保留直線多邊形的俐落銳角，同時確保側牆每 <= maxStepM 公尺有一點貼合地形高度）
export function subdivideRing(ring, maxStepM = 5.0) {
  const out = [];
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / maxStepM));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

// 去除微弱自交（2-opt 簡易解結：若邊 i 與邊 j 相交，反轉區段消除扭結）
function segIntersect(a, b, c, d) {
  const ccw = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = ccw(a, b, c), d2 = ccw(a, b, d), d3 = ccw(c, d, a), d4 = ccw(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}
export function untangleRing(ring, maxIter = 8) {
  const pts = ring.map((p) => [p[0], p[1]]);
  const n = pts.length;
  if (n < 4) return pts;
  for (let iter = 0; iter < maxIter; iter++) {
    let swapped = false;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = pts[j], d = pts[(j + 1) % n];
        if (segIntersect(a, b, c, d)) {
          // 反轉 i+1 .. j
          let l = i + 1, r = j;
          while (l < r) { const tmp = pts[l]; pts[l] = pts[r]; pts[r] = tmp; l++; r--; }
          swapped = true;
        }
      }
    }
    if (!swapped) break;
  }
  return pts;
}

// 輪廓優化主入口（輸入局部公尺座標環與種類，回傳乾淨、無自交、逆時針、平滑優化的輪廓環）
export function optimizeContour(rawRing, kind = 'freehand') {
  if (!rawRing || rawRing.length < 3) return null;
  const [x0, y0, x1, y1] = ringBBox(rawRing);
  const span = Math.max(x1 - x0, y1 - y0);
  if (span < 20) return null;

  let r = dedupeRing(rawRing, Math.max(2, span * 0.004));
  if (r.length < 3) return null;

  if (kind === 'freehand') {
    r = dpClosed(r, Math.max(8, span * 0.015));
    r = untangleRing(r);
    r = chaikinSmooth(r, 3);
    r = resampleRingUniform(r, Math.min(160, Math.max(84, Math.round(ringPerimeter(r) / 36))));
  } else if (kind === 'polygon') {
    r = dpClosed(r, Math.max(4, span * 0.004));
    r = untangleRing(r);
  }
  r = ensureCCW(r);
  return r.length >= 3 ? r : null;
}

// 輪廓外擴（供底座與展示玻璃箱使用；採限幅斜接法線，避免銳角爆衝）
export function offsetRing(ring, distM) {
  const n = ring.length;
  if (n < 3 || Math.abs(distM) < 1e-6) return ring.map((p) => [p[0], p[1]]);
  const ccw = ensureCCW(ring);
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = ccw[(i - 1 + n) % n], cur = ccw[i], next = ccw[(i + 1) % n];
    const e1x = cur[0] - prev[0], e1y = cur[1] - prev[1];
    const e2x = next[0] - cur[0], e2y = next[1] - cur[1];
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1;
    // CCW 環的外法線為 (dy, -dx)
    const n1x = e1y / l1, n1y = -e1x / l1;
    const n2x = e2y / l2, n2y = -e2x / l2;
    let mx = n1x + n2x, my = n1y + n2y;
    const ml = Math.hypot(mx, my);
    if (ml < 1e-5) {
      out.push([cur[0] + n1x * distM, cur[1] + n1y * distM]);
    } else {
      mx /= ml; my /= ml;
      const dot = Math.max(0.35, mx * n1x + my * n1y); // 限幅斜接倍數 <= ~2.85x
      const d = distM / dot;
      out.push([cur[0] + mx * d, cur[1] + my * d]);
    }
  }
  return out;
}

// 點到輪廓邊界的最小距離（公尺，用於水體岸緣與切口判定）
export function distToRing(x, y, ring) {
  let best = Infinity;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % n];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    const d2 = (x - (ax + t * dx)) ** 2 + (y - (ay + t * dy)) ** 2;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

// 點在多邊形內（射線法）
export function ptInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// 將任意多邊形（含凹多邊形）裁切到軸對齊矩形 [x0, y0, x1, y1]（Sutherland-Hodgman 四半平面精確裁切）
export function clipRingToRect(ring, x0, y0, x1, y1) {
  let pts = ring;
  const clipHalf = (input, inside, intersect) => {
    const n = input.length;
    if (!n) return [];
    const out = [];
    let prev = input[n - 1], prevIn = inside(prev);
    for (let i = 0; i < n; i++) {
      const cur = input[i], curIn = inside(cur);
      if (curIn) {
        if (!prevIn) out.push(intersect(prev, cur));
        out.push(cur);
      } else if (prevIn) {
        out.push(intersect(prev, cur));
      }
      prev = cur; prevIn = curIn;
    }
    return out;
  };
  pts = clipHalf(pts, (p) => p[0] >= x0, (a, b) => [x0, a[1] + ((x0 - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]);
  pts = clipHalf(pts, (p) => p[0] <= x1, (a, b) => [x1, a[1] + ((x1 - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]);
  pts = clipHalf(pts, (p) => p[1] >= y0, (a, b) => [a[0] + ((y0 - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y0]);
  pts = clipHalf(pts, (p) => p[1] <= y1, (a, b) => [a[0] + ((y1 - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y1]);
  return pts.length >= 3 ? pts : [];
}

// 將折線精確裁切到任意多邊形 ring 內部（回傳多段折線 [[x,y], ...]）
export function clipLineToRing(pts, ring) {
  const out = [];
  let cur = [];
  const flush = () => { if (cur.length >= 2) out.push(cur); cur = []; };
  const nR = ring.length;

  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const ax = a[0], ay = a[1], bx = b[0], by = b[1];
    const dx = bx - ax, dy = by - ay;
    // 收集此線段與輪廓所有交點參數 t ∈ (0, 1)
    const ts = [0, 1];
    for (let j = 0; j < nR; j++) {
      const c = ring[j], d = ring[(j + 1) % nR];
      const ex = d[0] - c[0], ey = d[1] - c[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-10) continue;
      const t = ((c[0] - ax) * ey - (c[1] - ay) * ex) / den;
      const u = ((c[0] - ax) * dy - (c[1] - ay) * dx) / den;
      if (t > 1e-6 && t < 1 - 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) ts.push(t);
    }
    ts.sort((u, v) => u - v);
    for (let k = 0; k + 1 < ts.length; k++) {
      const t0 = ts[k], t1 = ts[k + 1];
      if (t1 - t0 < 1e-6) continue;
      const tm = (t0 + t1) * 0.5;
      if (ptInRing(ax + dx * tm, ay + dy * tm, ring)) {
        const p0 = [ax + dx * t0, ay + dy * t0];
        const p1 = [ax + dx * t1, ay + dy * t1];
        if (!cur.length || Math.hypot(cur[cur.length - 1][0] - p0[0], cur[cur.length - 1][1] - p0[1]) > 1e-3) {
          flush();
          cur.push(p0);
        }
        cur.push(p1);
      } else {
        flush();
      }
    }
  }
  flush();
  return out;
}

// =========================================================================
// 三次貝茲曲線（Cubic Bezier）節點編輯與採樣工具
// 節點格式：{ p: [lon, lat], hi: [dlon, dlat], ho: [dlon, dlat], mode: 'smooth'|'corner', auto?: boolean }
// hi / ho 為相對於錨點 p 的切線偏移向量（拖曳 p 時兩側把手同步平移，零漂移）
// =========================================================================

export function evalCubicBezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const u2 = u * u, t2 = t * t;
  const b0 = u2 * u, b1 = 3 * u2 * t, b2 = 3 * u * t2, b3 = t2 * t;
  return [
    b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0],
    b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1],
  ];
}

export function sampleBezierSegment(a, b, steps = 22) {
  const p0 = a.p;
  const p1 = [a.p[0] + a.ho[0], a.p[1] + a.ho[1]];
  const p2 = [b.p[0] + b.hi[0], b.p[1] + b.hi[1]];
  const p3 = b.p;
  const out = [];
  for (let i = 0; i < steps; i++) out.push(evalCubicBezier(p0, p1, p2, p3, i / steps));
  return out;
}

// 將貝茲節點陣列採樣為高解析折線／閉合環（閉合時首尾不重複；開放時包含最後一個節點）
export function sampleBezierRing(nodes, closed = true, segSteps = 22) {
  const n = nodes?.length || 0;
  if (n < 2) return nodes ? nodes.map((nd) => [...nd.p]) : [];
  const segCount = closed ? n : n - 1;
  const out = [];
  for (let i = 0; i < segCount; i++) {
    const a = nodes[i], b = nodes[(i + 1) % n];
    const pts = sampleBezierSegment(a, b, segSteps);
    for (const p of pts) out.push(p);
  }
  if (!closed) out.push([...nodes[n - 1].p]);
  return out;
}

// de Casteljau 精準細分：在曲線段 t 處插入新節點，原曲線幾何形狀 100% 不變形
export function splitBezierSegment(a, b, t = 0.5) {
  const lerp = (u, v) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
  const p0 = a.p;
  const p1 = [a.p[0] + a.ho[0], a.p[1] + a.ho[1]];
  const p2 = [b.p[0] + b.hi[0], b.p[1] + b.hi[1]];
  const p3 = b.p;
  const q0 = lerp(p0, p1), q1 = lerp(p1, p2), q2 = lerp(p2, p3);
  const r0 = lerp(q0, q1), r1 = lerp(q1, q2);
  const s = lerp(r0, r1);
  return {
    aHo: [q0[0] - p0[0], q0[1] - p0[1]],
    mid: {
      p: s,
      hi: [r0[0] - s[0], r0[1] - s[1]],
      ho: [r1[0] - s[0], r1[1] - s[1]],
      mode: 'smooth',
      auto: false,
    },
    bHi: [q2[0] - p3[0], q2[1] - p3[1]],
  };
}

// 計算單一節點的 Catmull-Rom 柔和切線把手（含經緯度 cos(lat) 比例修正，不產生過衝尖環）
export function computeSmoothHandlesFor(nodes, idx, closed = true, tension = 0.28) {
  const n = nodes.length;
  if (n < 2) return { hi: [0, 0], ho: [0, 0] };
  const cur = nodes[idx].p;
  const prev = closed ? nodes[(idx - 1 + n) % n].p : (idx > 0 ? nodes[idx - 1].p : cur);
  const next = closed ? nodes[(idx + 1) % n].p : (idx < n - 1 ? nodes[idx + 1].p : cur);
  const cosLat = Math.max(0.2, Math.cos((cur[1] * Math.PI) / 180));
  const dist = (a, b) => Math.hypot((b[0] - a[0]) * cosLat, b[1] - a[1]);
  const dPrev = dist(prev, cur);
  const dNext = dist(cur, next);
  let tx = (next[0] - prev[0]) * cosLat;
  let ty = next[1] - prev[1];
  const tl = Math.hypot(tx, ty);
  if (tl < 1e-10) return { hi: [0, 0], ho: [0, 0] };
  tx /= tl; ty /= tl;
  const ux = tx / cosLat, uy = ty;
  return {
    hi: [-ux * dPrev * tension, -uy * dPrev * tension],
    ho: [ux * dNext * tension, uy * dNext * tension],
  };
}

// 自動平滑節點把手；onlyAuto=true 時只補算未手動拉過把手的點
export function autoSmoothBezierNodes(nodes, closed = true, tension = 0.28, onlyAuto = false) {
  const n = nodes.length;
  if (n < 2) return nodes;
  for (let i = 0; i < n; i++) {
    const nd = nodes[i];
    if (onlyAuto && !nd.auto) continue;
    const h = computeSmoothHandlesFor(nodes, i, closed, tension);
    nd.hi = h.hi;
    nd.ho = h.ho;
    nd.mode = 'smooth';
  }
  return nodes;
}

// 建立 n 節點完美圓形三次貝茲環（使用精準 kappa = (4/3)*tan(pi / (2n))）
export function makeCircleBezierNodes(lon, lat, km, count = 6) {
  const r = (km * 1000) / 2;
  const dlat = r / 110574;
  const dlon = r / (111320 * Math.cos((lat * Math.PI) / 180));
  const kappa = (4 / 3) * Math.tan(Math.PI / (2 * count));
  const nodes = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    // 逆時針切線 (-sin a, cos a)
    const tx = -sa * dlon * kappa, ty = ca * dlat * kappa;
    nodes.push({
      p: [lon + ca * dlon, lat + sa * dlat],
      hi: [-tx, -ty],
      ho: [tx, ty],
      mode: 'smooth',
      auto: false,
    });
  }
  return nodes;
}

// 將手繪原始軌跡自動擬合為 5–10 個乾淨可調的三次貝茲節點
export function fitFreehandToBezier(rawLL, maxNodes = 9) {
  if (!rawLL || rawLL.length < 3) return null;
  const [x0, y0, x1, y1] = ringBBox(rawLL);
  const span = Math.max(x1 - x0, y1 - y0);
  if (span < 1e-4) return null;
  let r = dedupeRing(rawLL, span * 0.02);
  if (r.length < 3) return null;
  // 自適應 Douglas-Peucker 容差，讓錨點數落在 5..maxNodes 之間，手繪完最好調
  let eps = span * 0.035;
  let simp = dpClosed(r, eps);
  let guard = 0;
  while (simp.length > maxNodes && guard < 10) {
    eps *= 1.32;
    simp = dpClosed(r, eps);
    guard++;
  }
  while (simp.length < 4 && eps > span * 0.005 && guard < 16) {
    eps *= 0.65;
    simp = dpClosed(r, eps);
    guard++;
  }
  simp = ensureCCW(untangleRing(simp));
  if (simp.length < 3) return null;
  const nodes = simp.map((pt) => ({ p: [pt[0], pt[1]], hi: [0, 0], ho: [0, 0], mode: 'smooth', auto: true }));
  autoSmoothBezierNodes(nodes, true, 0.28, false);
  nodes.forEach((nd) => { nd.auto = false; });
  return nodes;
}
