// 積雪與飄雪。
// 積雪寫進 three 共用的打光片段：任何打光材質只要朝上就會蓋雪，樹、車站、水塔、招牌都不必逐一處理。
// 個別材質用 defines 調整：
//   NO_SNOW        不積雪（水面、玻璃罩、桌面、行人）
//   SNOW_MASK 變數 該材質自己算好的積雪比例（地表的車道、屋簷下）
//   SNOW_ADD 變數  與朝向無關、額外要蓋的雪（牆頂與窗台的雪邊）
//   SNOW_LEVEL 數值 整體打折（路面標線、欄杆）
//   SNOW_NORMAL 變數 積雪改看這個法線（樹冠：葉簇的細碎法線會讓雪變成一格一格）
//   SNOW_MOVING    會移動的東西，不用世界座標的雜訊，否則雪斑會在車頂上滑動
import * as THREE from 'three';
import { ptInRing } from './shape-utils.js';
import { mulberry32 } from './gen/geom.js';

const S = 0.001;

// 全場共用的一個狀態。uniform 以物件參照傳入，改這裡就會反映到所有材質。
export const snowState = { k: 0, night: 0, falling: 0, sun: new THREE.Vector3(0.4, 0.5, 0.4) };

const PARS = /* glsl */`
#ifndef NO_SNOW
struct SnowState { float k; float night; float falling; vec3 sun; };
uniform SnowState uSnow;
float snowHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float snowNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(snowHash(i), snowHash(i + vec2(1.0, 0.0)), f.x), mix(snowHash(i + vec2(0.0, 1.0)), snowHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
#endif
`;
const cover = (physical) => /* glsl */`
#ifndef NO_SNOW
if (uSnow.k > 0.003) {
  #ifdef SNOW_NORMAL
  vec3 snowV = normalize(SNOW_NORMAL);
  #else
  vec3 snowV = normal;
  #endif
  vec3 snowN = normalize((vec4(snowV, 0.0) * viewMatrix).xyz);
  vec3 snowP = (cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz) * 1000.0;
  float snowPx = max(length(dFdx(snowP)), length(dFdy(snowP)));
  #ifdef SNOW_MOVING
  float snowCover = smoothstep(0.55, 0.95, snowN.y) * smoothstep(0.2, 0.9, uSnow.k) * 0.78, drift = 0.5;
  #else
  // 大片的厚薄起伏、中等的露土，加上近看才有的碎邊。
  float drift = snowNoise(snowP.xz * 0.045) * 0.55 + snowNoise(snowP.xz * 0.21 + 7.3) * 0.45;
  float crumb = (snowNoise(snowP.xz * 1.6 + snowP.y * 0.7) - 0.5) * (1.0 - smoothstep(0.4, 1.6, snowPx));
  float reach = snowN.y + (drift - 0.5) * 0.34 + crumb * 0.30;
  float snowCover = smoothstep(mix(1.05, 0.40, uSnow.k), mix(1.25, 0.66, uSnow.k), reach);
  #endif
  #ifdef SNOW_MASK
  snowCover *= SNOW_MASK;
  #endif
  #ifdef SNOW_LEVEL
  snowCover *= SNOW_LEVEL;
  #endif
  #ifdef SNOW_ADD
  snowCover = max(snowCover, SNOW_ADD * smoothstep(0.1, 0.8, uSnow.k));
  #endif
  // 新雪偏白、低處偏藍；入夜跟著其他材質一起壓暗，燈光才襯得出來。
  vec3 snowC = mix(vec3(0.84, 0.88, 0.94), vec3(0.95, 0.96, 0.975), smoothstep(0.15, 0.75, drift));
  #ifdef SNOW_SHADE
  snowC *= SNOW_SHADE;
  #endif
  snowC *= mix(vec3(1.0), vec3(0.50, 0.53, 0.60), uSnow.night);
  diffuseColor.rgb = mix(diffuseColor.rgb, snowC, snowCover);
  #ifdef SNOW_NORMAL
  normal = normalize(mix(normal, snowV, 0.9 * snowCover));   // 雪蓋住葉簇的凹凸
  #endif
  ${physical ? `roughnessFactor = mix(roughnessFactor, 0.86, snowCover);
  metalnessFactor *= 1.0 - snowCover;
  // 近看時雪面偶爾有冰晶閃光，只在陽光下。
  if (snowPx < 0.22 && uSnow.night < 0.5) {
    vec2 cell = floor(snowP.xz * 5.0);
    vec3 facet = normalize(vec3(snowHash(cell) - 0.5, 0.9, snowHash(cell + 19.7) - 0.5));
    vec3 halfway = normalize(uSnow.sun + normalize(cameraPosition * 1000.0 - snowP));
    totalEmissiveRadiance += vec3(1.0, 0.97, 0.90) * smoothstep(0.9965, 0.9995, dot(facet, halfway)) * snowCover * (1.0 - uSnow.night) * (1.0 - uSnow.falling) * (1.0 - smoothstep(0.10, 0.22, snowPx)) * 0.55;
  }` : ''}
}
#endif
`;

// 必須在第一個材質編譯之前呼叫一次。
export function installSnow(chunk = THREE.ShaderChunk, lib = THREE.ShaderLib) {
  if (chunk.lights_physical_fragment.includes('uSnow')) return;
  chunk.lights_physical_pars_fragment = PARS + chunk.lights_physical_pars_fragment;
  chunk.lights_lambert_pars_fragment = PARS + chunk.lights_lambert_pars_fragment;
  chunk.lights_physical_fragment = cover(true) + chunk.lights_physical_fragment;
  chunk.lights_lambert_fragment = cover(false) + chunk.lights_lambert_fragment;
  for (const id of ['standard', 'physical', 'lambert']) lib[id].uniforms.uSnow = { value: snowState };
}

// 建好材質後標記積雪方式。編譯前呼叫才有效。
export function snowRule(material, rule, value = 1) {
  material.defines = { ...material.defines, [rule]: value };
  return material;
}

// 車道位置圖：每格存「離路中心的有號距離」與路寬，輪胎痕才能順著車道走。
// 距離在直路上是線性的，內插後仍準確，所以一格一公尺多也畫得出半公尺寬的痕跡。
// R＝有號距離（128 為中心，一階 0.125 m）、G＝路寬（一階 0.125 m）、B＝路口（另一條路也經過）。
export function laneMap(roads, half, W = 1024) {
  const data = new Uint8Array(W * W * 4), best = new Float32Array(W * W).fill(Infinity), owner = new Int32Array(W * W).fill(-1), cell = 2 * half / W;
  roads.forEach((r, id) => {
    if (r.t || r.b || !(r.w >= 3) || !r.pts || /^(footway|path|steps|pedestrian|cycleway|track|bridleway|corridor)$/.test(r.c)) return;
    const reach = Math.min(15.5, r.w / 2 + 2 * cell);
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
      if (L < 0.01) continue;
      const col = (x) => Math.floor((x + half) / cell), row = (y) => Math.floor((half - y) / cell), lim = (n) => Math.min(W - 1, Math.max(0, n));
      const j0 = col(Math.min(ax, bx) - reach), j1 = col(Math.max(ax, bx) + reach), i0 = row(Math.max(ay, by) + reach), i1 = row(Math.min(ay, by) - reach);
      if (j1 < 0 || i1 < 0 || j0 >= W || i0 >= W) continue;
      for (let v = lim(i0); v <= lim(i1); v++) for (let u = lim(j0); u <= lim(j1); u++) {
        const x = (u + 0.5) * cell - half - ax, y = half - (v + 0.5) * cell - ay, t = Math.min(1, Math.max(0, (x * dx + y * dy) / L / L)), far = Math.hypot(x - t * dx, y - t * dy);
        if (far > reach) continue;
        const k = v * W + u, o = 4 * k, side = (dx * y - dy * x) / L;
        if (owner[k] >= 0 && owner[k] !== id && far < r.w / 2) {
          // 只有交叉的路才算路口；同一條路被切成兩段、頭尾相接的不算。
          const c = r.pts, ends = Math.min(Math.hypot(x + ax - c[0][0], y + ay - c[0][1]), Math.hypot(x + ax - c.at(-1)[0], y + ay - c.at(-1)[1]));
          if (ends > r.w * 0.6 || roads[owner[k]].c !== r.c) data[o + 2] = 255;
        }
        if (far >= best[k]) continue;
        best[k] = far; owner[k] = id;
        data[o] = Math.round(Math.min(255, Math.max(0, 128 + 8 * side))); data[o + 1] = Math.min(255, Math.round(8 * r.w)); data[o + 3] = 255;
      }
    }
  });
  const tex = new THREE.DataTexture(data, W, W, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.flipY = false; tex.needsUpdate = true;
  return tex;
}

// 飄雪：一批面向鏡頭的雪片，範圍跟著取景距離縮放，看整座城市或一條街都有雪。
export function createSnowfall(halfM, clipRing = null, count = 7500) {
  const N = 64, mask = new Uint8Array(N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = ((j + 0.5) / N * 2 - 1) * halfM, y = (1 - (i + 0.5) / N * 2) * halfM;
    mask[i * N + j] = !clipRing || clipRing.length < 3 || ptInRing(x, y, clipRing) ? 255 : 0;
  }
  const site = new THREE.DataTexture(mask, N, N, THREE.RedFormat);
  site.minFilter = site.magFilter = THREE.LinearFilter; site.needsUpdate = true;

  const quad = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index; geo.attributes.position = quad.attributes.position; geo.attributes.uv = quad.attributes.uv;
  const seeds = new Float32Array(count * 4);
  const random = mulberry32(20261225);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  const uniforms = {
    uTime: { value: 0 }, uAmount: { value: 0 }, uNight: { value: 0 }, uTop: { value: 0.8 }, uSpan: { value: 1 }, uHalf: { value: halfM * S },
    uFocus: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector2(0.05, 0.02) }, uView: { value: 900 }, uSite: { value: site },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 aSeed;
      uniform float uTime, uAmount, uTop, uSpan, uHalf, uView;
      uniform vec3 uFocus; uniform vec2 uWind; uniform sampler2D uSite;
      varying vec2 vUv; varying float vAlpha, vSoft;
      void main() {
        vUv = uv; vAlpha = 0.0; vSoft = 0.0;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        if (aSeed.w > uAmount) return;
        float tall = min(uTop, uSpan * 0.85), low = max(0.0, uFocus.y - tall * 0.42), pace = 0.055 + 0.055 * aSeed.z;
        float scale = clamp(uSpan / 1.4, 0.16, 1.0);   // 取景越近，世界座標裡落得越慢，畫面上的速度才一致
        float t = uTime * scale;
        vec3 p;
        p.y = low + tall * fract(aSeed.y - t * pace / tall);
        vec2 sway = vec2(sin(uTime * (0.7 + aSeed.z) + aSeed.x * 40.0), cos(uTime * (0.6 + aSeed.x) + aSeed.z * 40.0)) * 0.010 * scale;
        // 雪片固定在世界座標，平移鏡頭時不會跟著走。
        p.xz = uFocus.xz + (fract((aSeed.xz * uSpan + uWind * t - uFocus.xz) / uSpan) - 0.5) * uSpan + sway;
        if (max(abs(p.x), abs(p.z)) > uHalf || texture2D(uSite, p.xz / (2.0 * uHalf) + 0.5).r < 0.5) return;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float depth = -mv.z;
        if (depth < 0.01) return;
        float px = 0.5 * uView * projectionMatrix[1][1] / depth;
        float want = mix(2.1, 5.0, aSeed.w / max(0.02, uAmount) * aSeed.x) * uView / 900.0;
        // 離鏡頭很近的少數雪片放大成散景。
        float near = 1.0 - smoothstep(0.10, 0.42, depth / uSpan);
        want *= 1.0 + 2.4 * near * near;
        vSoft = near;
        mv.xy += position.xy * want / px;
        vAlpha = smoothstep(0.0, 0.08, (p.y - low) / tall + step(low, 0.001)) * (1.0 - smoothstep(0.88, 1.0, (p.y - low) / tall)) * mix(0.92, 0.34, near) * smoothstep(0.02, 0.10, depth / uSpan);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uNight; varying vec2 vUv; varying float vAlpha, vSoft;
      void main() {
        float d = length(vUv - 0.5) * 2.0, a = (1.0 - smoothstep(mix(0.25, 0.05, vSoft), 1.0, d)) * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(mix(vec3(0.97, 0.985, 1.0), vec3(0.66, 0.74, 0.90), uNight), a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material), size = new THREE.Vector2();
  mesh.name = 'snowfall'; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 6;
  let focus = null;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    uniforms.uView.value = Math.max(1, renderer.getDrawingBufferSize(size).y);
    if (focus) uniforms.uFocus.value.copy(focus);
    const reach = camera.position.distanceTo(uniforms.uFocus.value);
    uniforms.uSpan.value = Math.min(halfM * S * 2.05, Math.max(0.05, reach * 1.7));
  };
  return {
    mesh, follow: (target) => { focus = target; },
    update(dt, amount, night, top) {
      mesh.visible = amount > 0.01;
      if (!mesh.visible) return false;
      uniforms.uTime.value += dt; uniforms.uAmount.value = amount; uniforms.uNight.value = night; uniforms.uTop.value = top;
      return true;
    },
  };
}
