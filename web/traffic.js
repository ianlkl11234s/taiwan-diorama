// 微縮動態細節：完整 OSM 折線上的 GPU 車流（零 CPU 逐格運算）。
// 每輛車沿一條道路的累積里程前進，而非在每個 OSM 小線段重生；兩盞小燈分別表示車頭與車尾。
import * as THREE from 'three';
import { sampleE, S } from './geometry.js';

const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'motorway_link', 'trunk_link']);
const MAX_CARS = 420;
const MAX_RENDER_SEGMENTS = 30000;

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function makeLane(points, laneOff, surf) {
  const clean = [];
  for (const p of points) {
    const last = clean[clean.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.25) clean.push(p);
  }
  if (clean.length < 2) return null;

  const lane = [];
  for (let i = 0; i < clean.length; i++) {
    const prev = clean[Math.max(0, i - 1)], next = clean[Math.min(clean.length - 1, i + 1)];
    const dx = next[0] - prev[0], dy = next[1] - prev[1];
    const d = Math.hypot(dx, dy);
    if (!d) continue;
    // 以相鄰頂點的切線推導法線，轉彎處平滑地維持在同一車道。
    const x = clean[i][0] + (dy / d) * laneOff;
    const y = clean[i][1] - (dx / d) * laneOff;
    lane.push([x, sampleE(surf.E, surf.half, surf.N, x, y) + 1.45, y]);
  }
  if (lane.length < 2) return null;

  const u = [0];
  let len = 0;
  for (let i = 1; i < lane.length; i++) {
    len += Math.hypot(lane[i][0] - lane[i - 1][0], lane[i][2] - lane[i - 1][2]);
    u.push(len);
  }
  return len >= 18 ? { points: lane, u, len } : null;
}

// 跨年示意區採保守邊界。逐段裁切，保留伸出管制區的道路；另留車道偏移空間。
export function outsideFestival(roads) {
  const result=[];
  for(const road of roads) {
    if(!MAJOR.has(road.c) && road.c!=='tertiary') continue;
    let pts=[];
    const flush=()=>{ if(pts.length>1) result.push({...road,pts}); pts=[]; };
    for(let i=1;i<road.pts.length;i++) {
      const [x,y]=road.pts[i-1], [u,v]=road.pts[i];
      const cuts=[0,1];
      for(const t of [(-155-x)/(u-x),(85-y)/(v-y)]) if(t>0 && t<1) cuts.push(t);
      cuts.sort((a,b)=>a-b);
      const at=t=>[x+(u-x)*t,y+(v-y)*t];
      for(let j=1;j<cuts.length;j++) {
        const [mx,my]=at((cuts[j-1]+cuts[j])/2);
        if(mx < -155 && my>85) { flush(); continue; }
        if(!pts.length) pts.push(at(cuts[j-1]));
        pts.push(at(cuts[j]));
      }
    }
    flush();
  }
  return result;
}

export function createTrafficOverlay(roads, surf, local=false) {
  const group = new THREE.Group();
  const uniforms = { uTime: { value: 0 }, uNight: { value: 0 }, uOpacity: { value: 0 } };
  if (!roads || !roads.length) return { group, uniforms, count: 0 };

  // 每條 road 保持完整折線；正反向各取其行車方向右側的車道。
  const routes = [];
  for (const r of roads) {
    if ((!MAJOR.has(r.c) && !(local && r.c==='tertiary')) || !r.pts || r.pts.length < 2) continue;
    const laneOff = Math.min(4.2, Math.max(1.8, (r.w || 12) * 0.22));
    const speedBase = r.c === 'motorway' ? 28 : r.c === 'trunk' ? 22 : r.c === 'primary' ? 17 : r.c === 'tertiary' ? 9 : 13;
    const forward = makeLane(r.pts, laneOff, surf);
    const reverse = makeLane([...r.pts].reverse(), laneOff, surf);
    if (forward) routes.push({ ...forward, speedBase });
    if (reverse) routes.push({ ...reverse, speedBase });
  }
  if (!routes.length) return { group, uniforms, count: 0 };

  const totalLen = routes.reduce((sum, route) => sum + route.len, 0);
  const density = Math.min(0.018, MAX_CARS / Math.max(1, totalLen));
  const cars = [];
  let seed = 1;
  for (const route of routes) {
    const nCars = Math.max(1, Math.min(5, Math.round(route.len * density)));
    for (let i = 0; i < nCars && cars.length < MAX_CARS; i++) {
      const speed = route.speedBase * (0.78 + 0.44 * hash(seed++)) / route.len;
      cars.push({ route, speed, phase: hash(seed++), carU: 4.6 / route.len });
    }
  }

  // 每車兩盞燈、每盞燈沿折線各段各有一個候選 line；shader 僅讓目前所在段可見。
  const candidates = [];
  let n = 0;
  for (const car of cars) {
    const { route } = car;
    if (candidates.length + 2 * (route.points.length - 1) > MAX_RENDER_SEGMENTS) continue;
    n++;
    for (let i = 0; i + 1 < route.points.length; i++) {
      const u0 = route.u[i] / route.len, u1 = route.u[i + 1] / route.len;
      if (u1 - u0 < 0.00001) continue;
      candidates.push({ car, a: route.points[i], b: route.points[i + 1], u0, u1, tail: 0 });
      candidates.push({ car, a: route.points[i], b: route.points[i + 1], u0, u1, tail: 1 });
    }
    if (candidates.length >= MAX_RENDER_SEGMENTS) break;
  }
  if (!candidates.length) return { group, uniforms, count: n };

  const vertexCount = candidates.length * 2;
  const aStart = new Float32Array(vertexCount * 3);
  const aEnd = new Float32Array(vertexCount * 3);
  // [phase, normalized speed, segment start-u, segment end-u]
  const aMeta = new Float32Array(vertexCount * 4);
  // [tail offset-u, 0=headlight/1=taillight, 0=streak rear/1=light front]
  const aLight = new Float32Array(vertexCount * 3);
  const dummyPos = new Float32Array(vertexCount * 3);
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    for (let end = 0; end < 2; end++) {
      const v = i * 2 + end, k3 = v * 3, k4 = v * 4;
      aStart[k3] = c.a[0] * S; aStart[k3 + 1] = c.a[1] * S; aStart[k3 + 2] = -c.a[2] * S;
      aEnd[k3] = c.b[0] * S; aEnd[k3 + 1] = c.b[1] * S; aEnd[k3 + 2] = -c.b[2] * S;
      dummyPos[k3] = aStart[k3]; dummyPos[k3 + 1] = aStart[k3 + 1]; dummyPos[k3 + 2] = aStart[k3 + 2];
      aMeta[k4] = c.car.phase; aMeta[k4 + 1] = c.car.speed; aMeta[k4 + 2] = c.u0; aMeta[k4 + 3] = c.u1;
      aLight[v * 3] = c.car.carU;
      aLight[v * 3 + 1] = c.tail;
      aLight[v * 3 + 2] = end;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
  geo.setAttribute('aStart', new THREE.BufferAttribute(aStart, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(aEnd, 3));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(aMeta, 4));
  geo.setAttribute('aLight', new THREE.BufferAttribute(aLight, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), surf.half * S * 2.2);

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      attribute vec3 aStart, aEnd, aLight;
      attribute vec4 aMeta;
      uniform float uTime, uNight;
      varying float vTail, vGlow, vVisible;
      void main() {
        float carU = fract(aMeta.x + uTime * aMeta.y);
        float lightU = carU - aLight.x * aLight.y;
        float segmentU = aMeta.w - aMeta.z;
        // 往行車方向後方拉出短而柔的光絲；全程採同一累積里程，不會在折線節點跳動。
        float streak = aLight.x * mix(0.44, 1.24, uNight) * (0.65 + 0.35 * aLight.y);
        float drawU = lightU - (1.0 - aLight.z) * streak;
        float localU = clamp((drawU - aMeta.z) / segmentU, 0.0, 1.0);
        vec3 p = mix(aStart, aEnd, localU);
        vTail = aLight.y;
        vGlow = 1.0 - clamp((lightU - mix(aMeta.z, aMeta.w, localU)) / streak, 0.0, 1.0);
        vVisible = smoothstep(0.0, 0.035, carU) * (1.0 - smoothstep(0.94, 1.0, carU));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uNight, uOpacity;
      varying float vTail, vGlow, vVisible;
      void main() {
        vec3 head = mix(vec3(0.95, 0.84, 0.62), vec3(1.65, 1.43, 1.06), uNight);
        vec3 tail = mix(vec3(0.82, 0.13, 0.08), vec3(1.75, 0.20, 0.12), uNight);
        vec3 col = mix(head, tail, vTail);
        float core = mix(0.24, 1.0, vGlow);
        float alpha = vVisible * core * uOpacity * mix(0.48, 0.92, uNight);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.renderOrder = 4;
  group.add(lines);
  group.visible = false;
  return { group, uniforms, count: n, dispose: () => { geo.dispose(); mat.dispose(); } };
}
