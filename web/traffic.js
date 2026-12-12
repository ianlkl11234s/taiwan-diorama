// 微縮動態細節：GPU 頂點著色器驅動的主幹道雙向車流光點（1 draw call，零 CPU 逐格運算）
// 特色：暖白頭燈（前進向）＋暗紅尾燈（對向）依真實 OSM 主幹道線段平滑行駛，夜景與雨夜特別迷人；可隨時一鍵開關。
import * as THREE from 'three';
import { sampleE, S } from './geometry.js';

const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'motorway_link', 'trunk_link']);

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function createTrafficOverlay(roads, surf) {
  const group = new THREE.Group();
  const uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uOpacity: { value: 0 },
  };

  if (!roads || !roads.length) return { group, uniforms, count: 0 };

  const { E, N, half } = surf;
  // 篩出足夠長的主幹道線段（每個線段配置 1–4 輛雙向流動光點）
  const segs = [];
  for (const r of roads) {
    if (!MAJOR.has(r.c) || !r.pts || r.pts.length < 2) continue;
    const laneOff = Math.min(4.2, Math.max(1.8, (r.w || 12) * 0.22));
    const speedBase = r.c === 'motorway' ? 28 : r.c === 'trunk' ? 22 : r.c === 'primary' ? 17 : 13;
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const a = r.pts[i], b = r.pts[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 16) continue;
      segs.push({ a, b, len, laneOff, speedBase });
    }
  }
  if (!segs.length) return { group, uniforms, count: 0 };

  // 建立最多 720 輛微縮車流光點（雙向車道各一半：暖白頭燈＋紅寶石尾燈）
  const cars = [];
  const MAX_CARS = 720;
  let seedIdx = 1;
  // 依長度加權分派，確保長幹道（信義路、忠孝東路、高架快速道）車流均勻不聚堆
  const totalLen = segs.reduce((s, g) => s + g.len, 0);
  const density = Math.min(0.022, MAX_CARS / Math.max(1, totalLen));
  for (const g of segs) {
    const nCars = Math.max(1, Math.min(6, Math.round(g.len * density)));
    const dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1];
    const ux = dx / g.len, uy = dy / g.len;
    // 臺灣靠右行駛：右法線 (uy, -ux)
    const rx = uy, ry = -ux;
    for (let k = 0; k < nCars && cars.length < MAX_CARS; k++) {
      const dir = (k % 2 === 0) ? 1 : -1;
      const off = g.laneOff * dir;
      const ax = g.a[0] + rx * off, ay = g.a[1] + ry * off;
      const bx = g.b[0] + rx * off, by = g.b[1] + ry * off;
      const za = sampleE(E, half, N, ax, ay) + 1.4;
      const zb = sampleE(E, half, N, bx, by) + 1.4;
      const p0 = dir > 0 ? [ax, za, ay] : [bx, zb, by];
      const p1 = dir > 0 ? [bx, zb, by] : [ax, za, ay];
      const spd = (g.speedBase * (0.78 + 0.44 * hash(seedIdx++))) / g.len;
      const ph = hash(seedIdx++);
      const isTail = hash(seedIdx++) > 0.56 ? 1 : 0; // 56% 暖白頭燈、44% 紅寶石尾燈
      cars.push({ p0, p1, spd, ph, isTail });
    }
  }

  // 每輛車用一條極細光帶線段（2 頂點）表達微縮長曝光車軌質感
  const n = cars.length;
  const aStart = new Float32Array(n * 2 * 3);
  const aEnd = new Float32Array(n * 2 * 3);
  const aMeta = new Float32Array(n * 2 * 4); // [phase, speed, isHead(0=tail,1=head), isRed(0=warmWhite,1=red)]
  const dummyPos = new Float32Array(n * 2 * 3);

  for (let i = 0; i < n; i++) {
    const c = cars[i];
    for (let v = 0; v < 2; v++) {
      const k3 = (i * 2 + v) * 3;
      const k4 = (i * 2 + v) * 4;
      aStart[k3] = c.p0[0] * S; aStart[k3 + 1] = c.p0[1] * S; aStart[k3 + 2] = -c.p0[2] * S;
      aEnd[k3] = c.p1[0] * S;   aEnd[k3 + 1] = c.p1[1] * S;   aEnd[k3 + 2] = -c.p1[2] * S;
      dummyPos[k3] = aStart[k3]; dummyPos[k3 + 1] = aStart[k3 + 1]; dummyPos[k3 + 2] = aStart[k3 + 2];
      aMeta[k4] = c.ph;
      aMeta[k4 + 1] = c.spd;
      aMeta[k4 + 2] = v; // 0=尾端 1=車頭
      aMeta[k4 + 3] = c.isTail;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
  geo.setAttribute('aStart', new THREE.BufferAttribute(aStart, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(aEnd, 3));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(aMeta, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), half * S * 2.2);

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      attribute vec3 aStart, aEnd;
      attribute vec4 aMeta;
      uniform float uTime, uNight;
      varying float vIsHead, vIsRed, vEnv;
      void main() {
        float t = fract(aMeta.x + uTime * aMeta.y);
        // 夜間車軌略拉長呈現微縮長曝光光絲感，日間保持精巧短光點
        float segLen = max(0.005, length(aEnd - aStart));
        float streakM = mix(0.010, 0.022, uNight);
        float dt = min(0.28, streakM / segLen);
        float tt = clamp(t - (1.0 - aMeta.z) * dt, 0.0, 1.0);
        vec3 p = mix(aStart, aEnd, tt);
        vIsHead = aMeta.z;
        vIsRed = aMeta.w;
        vEnv = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.92, 1.0, t));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uNight, uOpacity;
      varying float vIsHead, vIsRed, vEnv;
      void main() {
        vec3 headC = mix(vec3(0.95, 0.86, 0.65), vec3(1.55, 1.38, 1.05), uNight);
        vec3 tailC = mix(vec3(0.88, 0.26, 0.20), vec3(1.50, 0.34, 0.24), uNight);
        vec3 col = mix(headC, tailC, vIsRed);
        float a = vEnv * mix(0.22, 1.0, vIsHead) * uOpacity * mix(0.62, 0.96, uNight);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });

  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.renderOrder = 4;
  group.add(lines);
  group.visible = false;

  return {
    group,
    uniforms,
    count: n,
    dispose: () => { geo.dispose(); mat.dispose(); },
  };
}
