// Local x east, z south. Input dimensions and baked vertex coordinates must be metres.
import * as T from 'three';
export const random = (x, z) => T.MathUtils.euclideanModulo(Math.sin(x * 37.91 + z * 9.17) * 43758.5453, 1);
export function roofDetails({ box, cyl }, p, h, equipment = true) {
  const [x, z] = p[0];
  if (equipment && h > 8 && p.length >= 4 && p.length <= 20) {
    // Keep rooftop equipment away from edges and off narrow footprints.
    const cx = p.reduce((v, q) => v + q[0], 0) / p.length,
      cz = p.reduce((v, q) => v + q[1], 0) / p.length;
    let min = Infinity,
      inside = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [a, b] = p[j],
        [u, v] = p[i],
        dx = u - a,
        dz = v - b;
      const t = T.MathUtils.clamp(((cx - a) * dx + (cz - b) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      min = Math.min(min, Math.hypot(cx - a - t * dx, cz - b - t * dz));
      if (b > cz !== v > cz && cx < ((u - a) * (cz - b)) / (v - b) + a) inside = !inside;
    }
    if (inside && min > 3.5) {
      const k = random(x, z);
      if (k > 0.33) box(0xc3beb0, cx, h + 0.87, cz, 3.4, 1.74, 3.1);
      if (k > 0.64) cyl(0x999d97, cx, h + 2.55, cz, 1.01, 1.65, 10);
      if (min > 7 && k < 0.55) box(0xa5aaa4, cx - 4, h + 0.55, cz, 1.7, 1.1, 3.1);
    }
  }
  // Parapets stay on the source footprint. Small frontage skips microgeometry.
  if (h < 5 || p.length > 40) return;
  for (let j = 1; j < p.length; j++) {
    const [a, b] = p[j - 1],
      [u, v] = p[j],
      l = Math.hypot(u - a, v - b);
    if (l < 8) continue;
    box(0xd4d4c8, (a + u) / 2, h + 0.23, (b + v) / 2, l, 0.5, 0.4).rotation.y = -Math.atan2(v - b, u - a);
  }
}

// All road features are derived from the line itself. No viewer or time dependency.
export function streetDetails({ box, cyl }, a, b, kind, night = false) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 1) return;
  const dx = (b[0] - a[0]) / length,
    dz = (b[1] - a[1]) / length;
  const width = streetWidth(kind);
  function strip(offset, w, y, color, from = 0, len = length) {
    const d = from + len / 2;
    box(color, a[0] + dx * d - dz * offset, y, a[1] + dz * d + dx * offset, len, 0.027, w).rotation.y =
      -Math.atan2(dz, dx);
  }
  if (width < 6 || length < 14) return;
  for (const side of [-1, 1]) {
    strip(side * (width / 2 - 0.3), 0.13, 0.021, 0xf4f0da, 2, length - 4);
    if (length > 22) strip(side * (width / 2 + 0.48), 0.9, 0.038, 0xcac6b9, 3, length - 6);
  }
  if (width > 7) {
    for (let d = 5; d < length - 6; d += 8) strip(0, 0.17, 0.022, 0xe9d8a0, d, 3.5);
    for (let d = 19; d < length - 8; d += 38) {
      const x = a[0] + dx * d - dz * (width / 2 + 0.57),
        z = a[1] + dz * d + dx * (width / 2 + 0.57);
      cyl(0x747a77, x, 2.7, z, 0.095, 5.4, 6);
      box(night ? 0xffdb92 : 0xbdb9ab, x, 5.4, z, 0.66, 0.21, 0.66);
    }
  }
}
export function streetWidth(kind) {
  return (
    {
      primary: 10,
      secondary: 8,
      tertiary: 6.5,
      path: 1.8,
      footway: 1.8,
      cycleway: 2.1,
      steps: 1.6,
      pedestrian: 3.5,
      service: 3.8,
    }[kind] ?? 5
  );
}
