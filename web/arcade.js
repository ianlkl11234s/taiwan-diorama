// 騎樓的量體。獨立成檔，讓建物網格與街屋規則不互相引用。
// 把一面平牆換成騎樓：上半牆、退縮的店面、天花、兩側與柱列。底牆的樓高座標不變，窗與店面著色照舊。
export function arcadeWall(sol, p, q, zb, zt, arcade, bid, h, base) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]), tx = (q[0] - p[0]) / L, ty = (q[1] - p[1]) / L, nx = ty, ny = -tx, d = arcade.depth, zh = base + arcade.head;
  const P = [p[0] - nx * d, p[1] - ny * d], Q = [q[0] - nx * d, q[1] - ny * d], at = (c, z) => [c[0], c[1], z];
  sol.quad(at(p, zh), at(q, zh), at(q, zt), at(p, zt), bid, h, base);
  const first = sol.vLen;
  sol.quad(at(P, zb), at(Q, zb), at(Q, zh), at(P, zh), bid, h, base);
  sol.quad(at(P, zh), at(Q, zh), at(q, zh), at(p, zh), bid, 0, base);
  sol.quad(at(P, arcade.floor), at(p, arcade.floor), at(q, arcade.floor), at(Q, arcade.floor), bid, 0, base);
  sol.quad(at(p, zb), at(q, zb), at(q, arcade.floor), at(p, arcade.floor), bid, 0, base);
  sol.quad(at(p, zb), at(P, zb), at(P, zh), at(p, zh), bid, 0, base);
  sol.quad(at(Q, zb), at(q, zb), at(q, zh), at(Q, zh), bid, 0, base);
  const w = 0.24;
  for (let k = 0; k <= arcade.units; k++) {
    const u = Math.max(w, Math.min(L - w, L * k / arcade.units)), cx = p[0] + tx * u - nx * (w + 0.02), cy = p[1] + ty * u - ny * (w + 0.02);
    const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => [cx + (a * tx + b * nx) * w, cy + (a * ty + b * ny) * w]);
    for (let i = 0; i < 4; i++) sol.quad(at(c[i], arcade.floor), at(c[(i + 1) % 4], arcade.floor), at(c[(i + 1) % 4], zh), at(c[i], zh), bid, 0, base);
  }
  if (arcade.trackLighting) arcade.span = [first,sol.vLen];
}
