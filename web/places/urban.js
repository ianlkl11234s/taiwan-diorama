// Add only to the existing city-details batch. Units are east/north metres.
// Real roofs, water tanks, road markings and shopfronts belong to the host.
import { pointInPoly } from '../geometry.js';
import { random } from './district.js';

export function urbanDetails({
  blds,
  tops,
  feats,
  lowPower,
  inside,
  picker,
  claimed,
  streetClear,
  nearRoad,
  ground,
}) {
  const rows = [];
  const stats = { roofs: 0, fronts: 0 };
  if (!tops || !picker) return { rows, stats };
  const busy = new Set((feats?.tanks || []).map((t) => t[4]));
  for (const b of blds) if (b.on !== undefined) busy.add(b.on);
  const candidates = [];
  for (const [i, b] of blds.entries()) {
    if (
      b.lm ||
      b.t ||
      b.split ||
      b.on !== undefined ||
      b.min_h > 0 ||
      b.h < 6 ||
      b.h >= 24 ||
      b.rings?.length !== 1 ||
      !Number.isFinite(tops[i])
    )
      continue;
    const ring = b.rings[0];
    if (ring.length < 3 || ring.length > 32) continue;
    const [x, y] = ring[0];
    const jitter = random(x, y);
    candidates.push({ i, rank: Math.hypot(x, y) * (1 + jitter * 0.55), jitter });
  }
  candidates.sort((a, b) => a.rank - b.rank);
  const limit = lowPower ? 950 : 4100;
  for (const { i, jitter } of candidates) {
    if (rows.length + 16 > limit) break;
    const b = blds[i],
      r = b.rings[0],
      top = tops[i];
    if (!r.every(([x, y]) => inside(x, y, 0.45))) continue;
    const edges = [];
    for (let j = 0; j < r.length; j++) {
      const [x, y] = r[j],
        [u, v] = r[(j + 1) % r.length],
        len = Math.hypot(u - x, v - y);
      if (len < 5.5 || len > 55) continue;
      const dx = (u - x) / len,
        dy = (v - y) / len,
        cx = (x + u) / 2,
        cy = (y + v) / 2;
      const sign = pointInPoly(cx - dy * 0.3, cy + dx * 0.3, b.rings) ? -1 : 1;
      const nx = -dy * sign,
        ny = dx * sign;
      const add = (offset, out, z, sx, sy, sz, color) =>
        rows.push({
          x: cx + offset * dx + out * nx,
          y: cy + offset * dy + out * ny,
          z,
          sx,
          sy,
          sz,
          color,
          yaw: Math.atan2(dy, dx),
        });
      edges.push({ cx, cy, nx, ny, dx, dy, len, add });
    }
    edges.sort((a, b) => b.len - a.len);
    if (!busy.has(i) && edges.length && edges.length <= 8) {
      let placed = false;
      for (const { cx, cy, nx, ny, dx, dy, len, add } of edges) {
        if (
          ![-0.46, 0, 0.46].every((k) =>
            pointInPoly(cx + dx * k * len - nx * 0.22, cy + dy * k * len - ny * 0.22, b.rings),
          )
        )
          continue;
        add(0, -0.16, top + 0.23, len - 0.28, 0.26, 0.48, 0xd7d2c5);
        placed = true;
      }
      if (placed) stats.roofs++;
    }
    if (claimed.has(i)) continue;
    for (const { cx, cy, nx, ny, dx, dy, len, add } of edges) {
      if (!nearRoad(cx, cy)) continue;
      const w = Math.min(len - 1, 10);
      const clear = [-0.5, -0.25, 0, 0.25, 0.5].every((k) => {
        const x = cx + dx * k * w,
          y = cy + dy * k * w;
        if (picker.pick(x - nx * 0.24, y - ny * 0.24, 0) !== i) return false;
        for (const reach of [0.28, 1.22]) {
          const a = x + nx * reach,
            c = y + ny * reach;
          if (
            !inside(a, c, 0.24) ||
            picker.pick(a, c, 0) >= 0 ||
            !streetClear(a, c, 0.25) ||
            ground(a, c) > top - b.h + 1.6
          )
            return false;
        }
        return true;
      });
      if (!clear) continue;
      const base = top - b.h;
      const tone = [0x6e8983, 0xab8060, 0x849199, 0xb8af9d][Math.floor(jitter * 4)];
      if (b.h < 16) {
        add(0, 0.54, base + 3.42, w, 1.17, 0.18, tone);
        add(0, 1.08, base + 3.28, w, 0.12, 0.22, tone);
      } else {
        for (let z = base + 4; z < top - 1; z += 3.45) add(0, 0.31, z, w * 0.78, 0.71, 0.17, 0xd5ccbd);
      }
      if (!lowPower && jitter > 0.34) {
        const x = (jitter > 0.66 ? 1 : -1) * (w / 2 - 0.72);
        add(x, 0.23, top - 1.62, 1.12, 0.53, 0.76, 0xd7d4c8);
        add(x, 0.51, top - 1.62, 0.79, 0.06, 0.51, 0x748286);
      }
      stats.fronts++;
      break;
    }
  }
  return { rows, stats };
}
