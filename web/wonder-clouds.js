// 夜景用的輕量雲海：單一 Points draw call，以 shader 畫出分層的柔霧球。
// 座標與 span 均為 model local 的公里單位；不讀寫地景、水體或 scene fog。
import * as THREE from 'three';

const PALETTES = [
  // 0: 月白藍灰，適合一般夜景；1: 靛紫霓虹反射；2: 暖琥珀的街燈低雲。
  ['#b9d2ed', '#526986'],
  ['#a9a6ef', '#514477'],
  ['#f0c39c', '#735c69'],
];

function hash(n) {
  const x = Math.sin(n * 127.1 + 91.7) * 43758.5453123;
  return x - Math.floor(x);
}

function pointsGeometry(count, span) {
  const position = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // 低頻分布加上少量帶狀方向性，避免均勻的棉花糖格網。
    const a = hash(i * 7 + 1) * Math.PI * 2;
    const r = Math.pow(hash(i * 7 + 2), 0.56) * span * 0.68;
    position[i * 3] = Math.cos(a) * r + (hash(i * 7 + 3) - 0.5) * span * 0.16;
    position[i * 3 + 1] = (hash(i * 7 + 4) - 0.5) * 0.026;
    position[i * 3 + 2] = Math.sin(a) * r * 0.63 + (hash(i * 7 + 5) - 0.5) * span * 0.11;
    seed[i * 4] = hash(i * 11 + 1); // phase
    seed[i * 4 + 1] = hash(i * 11 + 2); // size
    seed[i * 4 + 2] = hash(i * 11 + 3); // depth / reveal order
    seed[i * 4 + 3] = hash(i * 11 + 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), span * 1.3);
  return geometry;
}

function cloudMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uSoft: { value: 0 },
      uPreset: { value: 0 },
      uSpan: { value: 1 },
      uPoint: { value: new THREE.Vector3() },
      uHigh: { value: new THREE.Color(PALETTES[0][0]) },
      uLow: { value: new THREE.Color(PALETTES[0][1]) },
      uPixels: { value: 900 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uAmount, uSoft, uPreset, uSpan, uPixels;
      uniform vec3 uPoint;
      varying float vAlpha, vLight, vGrain;
      void main() {
        float cycle = mod(uTime, 24.0) / 24.0;
        float drift = uTime * mix(.0025, .006, aSeed.x) * uSpan;
        vec3 p = position + uPoint;
        // 手動雲從選點冒出；預設則是一道橫越街區、逐步抬高的雲潮。
        float arrival;
        if (uPreset > .5) {
          float front = mix(-.52, .42, smoothstep(.03, .98, cycle)) * uSpan;
          p.x += front + (aSeed.x - .5) * uSpan * .26;
          p.z += sin(uTime * .22 + aSeed.w * 8.) * uSpan * .045;
          p.y += mix(.008, .10, aSeed.z) * uAmount;
          arrival = smoothstep(aSeed.z * .46, aSeed.z * .46 + .23, cycle)
            * (1. - smoothstep(.72 + aSeed.z * .20, .99, cycle));
        } else {
          float burst = smoothstep(.0, .22, uTime) * (1. - smoothstep(9.0, 18.0, uTime));
          p.xz -= position.xz * (1. - mix(.065, .62, smoothstep(0., 10., uTime)));
          p.x += drift + (aSeed.x - .5) * uTime * .006;
          p.z += sin(uTime * .45 + aSeed.w * 9.) * .012;
          p.y += (.006 + aSeed.z * .05) * smoothstep(0., 3.4, uTime);
          arrival = burst * smoothstep(aSeed.z * .18, aSeed.z * .18 + .22, uTime);
        }
        float size = uSpan * mix(.033, .102, aSeed.y) * mix(.62, 1.12, uAmount) * mix(1., .78, uSoft);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(size * uPixels * projectionMatrix[1][1] / max(.10, -mv.z), 2.0, 180.0);
        vAlpha = arrival * uAmount * mix(.9, .58, uSoft) * mix(.38, 1., aSeed.z);
        vLight = aSeed.y * .65 + aSeed.w * .35;
        vGrain = aSeed.x;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHigh, uLow;
      varying float vAlpha, vLight, vGrain;
      void main() {
        vec2 q = gl_PointCoord - .5;
        float r = dot(q, q) * 4.0;
        float body = exp(-r * mix(2.5, 5.5, vGrain));
        float halo = exp(-r * .92) * .25;
        float a = (body + halo) * vAlpha * (1. - smoothstep(.42,1.,r));
        if (a < .012) discard;
        vec3 col = mix(uLow, uHigh, smoothstep(.08, .95, vLight + q.y * .30));
        gl_FragColor = vec4(col, a);
      }`,
  });
}

export function createClouds({ model, scene, camera, lowPower = false, span = 1.6 } = {}) {
  if (!model || !camera) throw new Error('createClouds requires model and camera');
  const width = Math.max(0.1, Number(span) || 1.6);
  const count = lowPower ? 150 : 340;
  const geometry = pointsGeometry(count, width);
  const material = cloudMaterial();
  const center = new THREE.Vector3(0, 0.025, 0);
  const cloud = new THREE.Points(geometry, material);
  cloud.name = 'wonder-clouds';
  cloud.frustumCulled = false;
  cloud.renderOrder = 5;
  cloud.visible = false;
  cloud.onBeforeRender = (renderer) => {
    material.uniforms.uPixels.value = renderer.domElement.height;
  };
  model.add(cloud);

  const selected = new THREE.Vector3();
  let lastPoint = null;
  let cueStart = 0;
  let lastManualTime = -Infinity;
  let disposed = false;

  function render(kind, t, options = {}) {
    if (disposed || kind !== 'cloud') return;
    const now = Number.isFinite(t) ? t : 0;
    const preset = !!options.preset;
    const amount = THREE.MathUtils.clamp(Number(options.amount ?? 1), 0, 1);
    const variant = THREE.MathUtils.clamp(Math.round(Number(options.variant ?? 0)), 0, 2);
    const soft = options.soft ? 1 : 0;
    const duration = Math.max(1, Number(options.duration) || 24);
    const requested = options.point && options.point.isVector3 ? options.point : center;
    // UI 點擊會把傳入 t 歸零；即使重點同一座屋頂，也必須重新開始冒煙段。
    if (!preset && (!lastPoint || now < lastManualTime || lastPoint.distanceToSquared(requested) > 1e-10)) {
      lastPoint = requested.clone();
      cueStart = now; // 新的手動選點必然從 t=0 的冒煙段開始。
    }
    if (!preset) lastManualTime = now;
    selected.copy(requested);
    const localTime = preset ? ((now % duration) / duration) * 24 : Math.max(0, now - cueStart);
    const colors = PALETTES[variant];
    material.uniforms.uTime.value = localTime;
    material.uniforms.uAmount.value = amount;
    material.uniforms.uPreset.value = preset ? 1 : 0;
    material.uniforms.uSoft.value = soft;
    material.uniforms.uPoint.value.copy(selected);
    material.uniforms.uHigh.value.set(colors[0]);
    material.uniforms.uLow.value.set(colors[1]);
    cloud.visible = amount > 0;
  }

  function clear() {
    cloud.visible = false;
    material.uniforms.uAmount.value = 0;
    lastPoint = null;
    lastManualTime = -Infinity;
  }

  function dispose() {
    if (disposed) return;
    clear();
    model.remove(cloud);
    geometry.dispose();
    material.dispose();
    disposed = true;
  }

  // scene 保留在契約中供呼叫端一致傳入；本效果刻意不改變全域 scene 狀態。
  void scene;
  return { render, clear, dispose };
}
