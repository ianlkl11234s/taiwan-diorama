// What a landmark model actually stands on. Rings are x east, z south in metres.
export const contains = ([x, y], ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside;
  }
  return inside;
};

// Share of a ring's area that lies on any of the outlines, from a 9 x 9 grid.
export function overlap(ring, outlines) {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const w = Math.min(...xs), n = Math.min(...zs), dx = Math.max(...xs) - w, dz = Math.max(...zs) - n;
  let all = 0, hit = 0;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    const p = [w + (dx * (i + 0.5)) / 9, n + (dz * (j + 0.5)) / 9];
    if (!contains(p, ring)) continue;
    all++;
    if (outlines.some((o) => contains(p, o))) hit++;
  }
  return all ? hit / all : 0;
}

// Convex outline of everything that touches the lowest storey. Flat plinths are ignored.
export function footprint(group) {
  const points = [];
  group.updateMatrixWorld(true);
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { position: p, } = mesh.geometry.attributes, index = mesh.geometry.index, e = mesh.matrixWorld.elements;
    const count = index ? index.count : p.count;
    for (let t = 0; t < count; t += 3) {
      const tri = [0, 1, 2].map((k) => {
        const i = index ? index.getX(t + k) : t + k, x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
      });
      const ys = tri.map((v) => v[1]);
      if (Math.min(...ys) < 3 && Math.max(...ys) > 0.25) for (const [x, , z] of tri) points.push([x, z]);
    }
  });
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const q of list) { while (out.length > 1 && cross(out.at(-2), out.at(-1), q) <= 0) out.pop(); out.push(q); }
    return out.slice(0, -1);
  };
  return [...half(points), ...half([...points].reverse())].map((q) => q.map((v) => Math.round(v * 10) / 10 + 0));
}
