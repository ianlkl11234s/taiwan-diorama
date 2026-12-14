// 用生成時已裁好的步道加強標示，不改變地表與樹木。
import { Group } from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { surfaceHeight, S } from './geometry.js';

export function createHikingOverlay(trails, surf) {
  const { half } = surf;
  const byName = new Map(), surface = [];
  for (const trail of trails) {
    const name = trail.name?.trim() || '未命名步道';
    const pts = trail.pts;
    // 每段獨立，不跨越裁切缺口。只微抬避開 z-fighting，沿地形每 3 m 取樣。
    const positions = [];
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i - 1], vx = pts[i][0] - x, vy = pts[i][1] - y;
      const n = Math.ceil(Math.hypot(vx, vy) / 3);
      if (!n) continue;
      for (let j = 0; j <= n; j++) {
        const a = x + vx * j / n, b = y + vy * j / n;
        const h = Math.max(surf.seaLevel ?? -Infinity, surfaceHeight(surf, a, b));
        positions.push(a * S, (h + 0.24) * S, -b * S);
        if (j && j < n) positions.push(a * S, (h + 0.24) * S, -b * S);
      }
    }
    if (!positions.length) continue;
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(positions);
    if (!trail.routeOnly) surface.push(positions);
  }
  const group = new Group();
  // 全部路徑共用兩次繪製，外框讓亮色模型也看得清楚。
  const materials = [[0x56432f, 2.8], [0xf2c57f, 1.6]].map(([color, linewidth]) =>
    new LineMaterial({ color, linewidth, transparent: true, depthWrite: false, toneMapped: false }));
  function select(name) {
    group.children[0]?.geometry.dispose();
    group.clear();
    const positions = (name ? byName.get(name) : surface).flat();
    if (!positions?.length) return;
    const geometry = new LineSegmentsGeometry().setPositions(positions);
    materials.forEach((material, i) => {
      const line = new LineSegments2(geometry, material);
      line.renderOrder = 5 + i;
      group.add(line);
    });
  }
  return { group, names: [...byName.keys()].sort((a, b) => a.localeCompare(b, 'zh-TW')), select };
}
