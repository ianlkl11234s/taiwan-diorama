// 程序化騎樓店面。座標以 glTF 公尺計：Y 向上，正 Z 面向街道。
import * as THREE from 'three';

// 顏色已是 linear RGB；所有面刻意展開，讓店面保有紙模型般的銳利折線。
function builder() {
  const position = [], normal = [], color = [], glow = [];
  const put = (p, n, c, g) => {
    position.push(...p); normal.push(...n); color.push(...c); glow.push(g);
  };
  const tri = (a, b, c, col, lit = 0) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const d = Math.hypot(nx, ny, nz) || 1, n = [nx / d, ny / d, nz / d];
    put(a, n, col, lit); put(b, n, col, lit); put(c, n, col, lit);
  };
  const quad = (a, b, c, d, col, lit = 0) => { tri(a, b, c, col, lit); tri(a, c, d, col, lit); };
  const box = (x0, y0, z0, x1, y1, z1, col, lit = 0) => {
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, lit);
    quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, lit);
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, lit);
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, lit);
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col, lit);
    quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, lit);
  };
  const cylinder = (x, y0, z, r, h, col, sides = 8, lit = 0) => {
    for (let i = 0; i < sides; i++) {
      const a = i / sides * Math.PI * 2, b = (i + 1) / sides * Math.PI * 2;
      const p0 = [x + Math.cos(a) * r, y0, z + Math.sin(a) * r];
      const p1 = [x + Math.cos(b) * r, y0, z + Math.sin(b) * r];
      const p2 = [p1[0], y0 + h, p1[2]], p3 = [p0[0], y0 + h, p0[2]];
      quad(p0, p3, p2, p1, col, lit);
      tri([x, y0 + h, z], p2, p3, col, lit);
    }
  };
  const sphere = (x, y, z, r, col) => {
    const sides = 8, bands = 3;
    for (let j = 0; j < bands; j++) for (let i = 0; i < sides; i++) {
      const point = (u, v) => {
        const phi = u * Math.PI * 2, theta = v * Math.PI;
        return [x + r * Math.sin(theta) * Math.cos(phi), y + r * Math.cos(theta), z + r * Math.sin(theta) * Math.sin(phi)];
      };
      const a = point(i / sides, j / bands), b = point((i + 1) / sides, j / bands);
      const c = point((i + 1) / sides, (j + 1) / bands), d = point(i / sides, (j + 1) / bands);
      if (j > 0) tri(a, b, c, col);
      if (j < bands - 1) tri(a, c, d, col);
    }
  };
  return { box, quad, cylinder, sphere, finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  } };
}

function arcade(b, palette, signWidth) {
  const { wall, concrete, dark, metal, light } = palette;
  // 背牆維持 z=0；上層量體、兩柱與前挑雨棚組成可通行的騎樓。
  b.box(-3, 0, 0, 3, 3.6, 0.18, wall);
  b.box(-3, 2.58, 0.12, 3, 3.6, 1.12, wall);
  b.box(-2.82, 0, 1.83, -2.42, 2.72, 2.25, concrete);
  b.box(2.42, 0, 1.83, 2.82, 2.72, 2.25, concrete);
  b.box(-3, 2.52, 0.95, 3, 2.75, 2.4, concrete);
  b.box(-3, 2.75, 1.96, 3, 2.88, 2.4, dark);
  // 招牌框架與無字發光底板；文字由呼叫端覆蓋。
  b.box(-signWidth / 2 - 0.12, 2.91, 2.20, signWidth / 2 + 0.12, 3.59, 2.31, metal);
  b.box(-signWidth / 2, 3.02, 2.315, signWidth / 2, 3.48, 2.34, light, 0.92);
  b.box(-2.67, 2.35, 2.26, 2.67, 2.41, 2.39, light, 0.45);
}

function teaStore() {
  const b = builder();
  const p = { wall: [0.53, 0.47, 0.39], concrete: [0.34, 0.32, 0.28], dark: [0.08, 0.10, 0.09], metal: [0.19, 0.27, 0.25], light: [0.46, 0.78, 0.65] };
  arcade(b, p, 3.55);
  // 深色內凹吧台，與透明飲品杯構成飲料店辨識點。
  b.box(-2.34, 0, 0.19, 2.34, 2.47, 0.55, p.dark);
  b.box(-2.22, 0.70, 1.53, 1.45, 1.29, 2.22, [0.22, 0.30, 0.27]);
  b.box(-2.32, 1.22, 1.45, 1.55, 1.36, 2.34, [0.68, 0.63, 0.48]);
  b.box(1.58, 0.40, 1.20, 2.24, 1.75, 2.14, [0.18, 0.23, 0.21]);
  b.box(1.67, 0.52, 1.28, 2.15, 1.55, 2.20, [0.28, 0.43, 0.38]);
  for (let i = 0; i < 5; i++) {
    const x = -1.85 + i * 0.58;
    b.cylinder(x, 1.36, 1.88, 0.13, 0.38, [0.43, 0.69, 0.57], 8, 0.10);
    b.cylinder(x, 1.74, 1.88, 0.025, 0.25, [0.16, 0.20, 0.18], 6);
  }
  b.box(-2.18, 1.72, 0.60, 0.90, 2.15, 0.68, [0.30, 0.47, 0.39]);
  b.box(-2.08, 1.82, 0.685, 0.80, 2.05, 0.70, [0.38, 0.74, 0.58], 0.30);
  return b.finish();
}

function fruitStore() {
  const b = builder();
  const p = { wall: [0.61, 0.51, 0.37], concrete: [0.40, 0.35, 0.27], dark: [0.12, 0.13, 0.10], metal: [0.31, 0.24, 0.16], light: [0.93, 0.56, 0.25] };
  arcade(b, p, 3.85);
  b.box(-2.34, 0, 0.19, 2.34, 2.43, 0.48, p.dark);
  // 水果店的斜層木箱、低檯與暖色帆布條紋，和飲料店的吧台語彙不同。
  b.box(-2.22, 0.22, 1.30, 2.22, 0.77, 2.24, [0.38, 0.25, 0.13]);
  for (let i = 0; i < 3; i++) {
    const x = -1.72 + i * 1.18;
    b.box(x - 0.48, 0.78, 1.52, x + 0.48, 1.32, 2.19, [0.48, 0.31, 0.16]);
    for (let k = 0; k < 5; k++) {
      const fx = x - 0.30 + (k % 3) * 0.29, fz = 1.70 + Math.floor(k / 3) * 0.25;
      b.sphere(fx, 1.37 + (k % 2) * 0.06, fz, 0.15, k % 3 === 0 ? [0.78, 0.28, 0.12] : k % 3 === 1 ? [0.82, 0.64, 0.12] : [0.31, 0.56, 0.16]);
    }
  }
  for (let i = 0; i < 7; i++) {
    const x0 = -2.35 + i * 0.67, x1 = x0 + 0.34;
    b.quad([x0, 2.48, 2.4], [x0 - 0.16, 2.13, 2.4], [x1 - 0.16, 2.13, 2.4], [x1, 2.48, 2.4], i % 2 ? [0.82, 0.34, 0.18] : [0.86, 0.70, 0.39]);
  }
  b.box(1.58, 1.00, 1.93, 2.15, 1.12, 2.22, [0.70, 0.66, 0.48]);
  b.cylinder(1.86, 1.12, 2.07, 0.14, 0.08, [0.24, 0.28, 0.20], 8);
  return b.finish();
}

/** 回傳未索引、單一 mesh 的店面幾何；kind 僅接受 tea 或 fruit。 */
export function makeStore(kind) {
  if (kind === 'tea') return teaStore();
  if (kind === 'fruit') return fruitStore();
  throw new Error(`Unknown store kind: ${kind}`);
}
