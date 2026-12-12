// 全臺真實軌道光帶（捷運／輕軌／高鐵／臺鐵）：
// 讀取預烤的 rail_z14.pmtiles（官方標準路線色），裁切到目前模型方框或任意輪廓（圓／多邊／手繪），
// 以單一合併立體光帶網格貼合地形／高架，白天呈現俐落建築模型路線色帶、夜間化為柔和發光光軌並帶緩慢流動列車脈衝。
import * as THREE from 'three';
import { readVectorOptional } from './gen/sources.js';
import { clipLine } from './gen/geom.js';
import { clipLineToRing } from './shape-utils.js';
import { sampleE, S } from './geometry.js';

export async function loadRailForBox({ center, half, P, clipRing = null }) {
  const lat = center.lat, lon = center.lon;
  const dlat = (half * 1.08) / 110574;
  const dlon = (half * 1.08) / (111320 * Math.cos((lat * Math.PI) / 180));
  const bb = [lon - dlon, lat - dlat, lon + dlon, lat + dlat];
  const raw = await readVectorOptional('rail', ['rail_lines'], bb);
  const map = raw.rail_lines;
  if (!map || !map.size) return [];

  const out = [];
  for (const fs of map.values()) {
    const props = fs[0]?.properties || {};
    const sys = props.sys || 'MRT';
    const name = props.name || '軌道';
    const color = props.color || '#e3002c';
    const tier = +(props.tier || 1);
    for (const f of fs) {
      const g = f.geometry;
      if (!g) continue;
      const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      for (const ll of lines) {
        if (ll.length < 2) continue;
        const local = ll.map(([lo, la]) => P.fwd(lo, la));
        const pieces = clipRing ? clipLineToRing(local, clipRing) : clipLine(local, half - 1);
        for (const pts of pieces) {
          if (pts.length >= 2) out.push({ sys, name, color, tier, pts });
        }
      }
    }
  }
  return out;
}

// 重採樣折線每 <= stepM 公尺一點，確保軌道光帶平順貼合起伏山坡與橋面
function resampleLine(pts, stepM = 14) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / stepM));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

export function createRailOverlay(rails, surf) {
  const group = new THREE.Group();
  const uniforms = {
    uNight: { value: 0 },
    uTime: { value: 0 },
    uOpacity: { value: 1 },
  };

  if (!rails || !rails.length) {
    return { group, uniforms, lines: [], visible: false };
  }

  const { E, N, half } = surf;
  const pos = [], col = [], flow = [], edge = [], idx = [];
  const tmpC = new THREE.Color();
  const legendMap = new Map();

  for (const r of rails) {
    if (!legendMap.has(r.name)) legendMap.set(r.name, { name: r.name, color: r.color, sys: r.sys });
    const pts = resampleLine(r.pts, 12);
    if (pts.length < 2) continue;
    tmpC.set(r.color);
    // 寬度：高鐵／臺鐵 11 m、捷運 9.5 m、輕軌 7.5 m（微縮比例清晰俐落不喧賓奪主）
    const halfW = (r.sys === 'THSR' ? 5.8 : r.sys === 'TRA' ? 5.0 : r.sys === 'LRT' ? 3.8 : 4.8) * S;
    // 略微浮於地表（捷運／高鐵微抬以在街廓與地底穿越段依然清晰辨識）
    const liftM = r.sys === 'THSR' ? 5.5 : r.sys === 'MRT' ? 4.4 : 4.8;

    let accDist = 0;
    const baseV = pos.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i > 0) accDist += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(pts.length - 1, i + 1)];
      let tx = pNext[0] - pPrev[0], ty = pNext[1] - pPrev[1];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl; ty /= tl;
      // 左法線（世界座標 X=x, Z=-y）
      const nx = -ty, nz = -tx;
      const gZ = Math.max(surf.seaLevel ?? -1e9, sampleE(E, half, N, p[0], p[1]));
      const y = (gZ + liftM) * S;
      const cx = p[0] * S, cz = -p[1] * S;

      pos.push(cx + nx * halfW, y, cz + nz * halfW);
      pos.push(cx - nx * halfW, y, cz - nz * halfW);
      col.push(tmpC.r, tmpC.g, tmpC.b, tmpC.r, tmpC.g, tmpC.b);
      flow.push(accDist * 0.004, accDist * 0.004);
      edge.push(-1, 1);

      if (i + 1 < pts.length) {
        const v0 = baseV + i * 2;
        idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 1));
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
  geo.setIndex(idx);

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      attribute vec3 aColor;
      attribute float aFlow, aEdge;
      varying vec3 vColor;
      varying float vFlow, vEdge;
      void main() {
        vColor = aColor;
        vFlow = aFlow;
        vEdge = aEdge;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uNight, uTime, uOpacity;
      varying vec3 vColor;
      varying float vFlow, vEdge;
      void main() {
        float dist = abs(vEdge);
        // 中心亮芯＋邊緣羽化光暈（像建築展覽模型的光纖導光條）
        float core = 1.0 - smoothstep(0.18, 0.72, dist);
        float halo = 1.0 - smoothstep(0.45, 1.0, dist);
        // 沿路線緩慢流動的微縮列車光脈衝（夜間較明顯，白天低調優雅）
        float pulse = pow(0.5 + 0.5 * sin(vFlow * 7.5 - uTime * 2.2), 6.0);
        vec3 dayCol = mix(vColor, vec3(1.0), core * 0.24);
        vec3 nightCol = mix(vColor * 1.45, vec3(1.0, 0.98, 0.94), core * 0.42 + pulse * 0.45);
        vec3 c = mix(dayCol, nightCol, uNight);
        c += vColor * pulse * (0.25 + 1.15 * uNight);
        float a = (halo * 0.88 + core * 0.12) * uOpacity;
        if (a < 0.02) discard;
        gl_FragColor = vec4(c, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  group.add(mesh);
  group.visible = false;

  return {
    group,
    uniforms,
    lines: [...legendMap.values()],
    dispose: () => { geo.dispose(); mat.dispose(); },
  };
}
