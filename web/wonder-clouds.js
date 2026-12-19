// 連續、貼地的薄霧海。座標與 span 都是 model local 公里，不改動地景或 scene fog。
import * as THREE from 'three';

const PALETTES = [
  ['#c5d9e8', '#60758c'],
  ['#c7c2f1', '#665783'],
  ['#f0cba8', '#806775'],
];

function fogGeometry(span, terrainAt, lowPower) {
  const cells = lowPower ? 34 : 58;
  const layers = lowPower ? 3 : 5;
  const side = span * 0.503;
  const perLayer = (cells + 1) * (cells + 1);
  const positions = new Float32Array(perLayer * layers * 3);
  const local = new Float32Array(perLayer * layers * 3);
  const layer = new Float32Array(perLayer * layers);
  const indices = [];
  let at = 0;
  for (let k = 0; k < layers; k++) {
    for (let z = 0; z <= cells; z++)
      for (let x = 0; x <= cells; x++, at++) {
        const px = (x / cells - 0.5) * side * 2;
        const pz = (z / cells - 0.5) * side * 2;
        const sampled = Number(terrainAt?.(px, pz));
        const ground = Number.isFinite(sampled) ? sampled : 0;
        positions[at * 3] = px;
        positions[at * 3 + 1] = ground + 0.006 + (0.033 * k) / (layers - 1);
        positions[at * 3 + 2] = pz;
        local[at * 3] = px;
        local[at * 3 + 1] = ground;
        local[at * 3 + 2] = pz;
        layer[at] = k / Math.max(1, layers - 1);
      }
    const offset = k * perLayer;
    for (let z = 0; z < cells; z++)
      for (let x = 0; x < cells; x++) {
        const a = offset + z * (cells + 1) + x;
        indices.push(a, a + cells + 1, a + 1, a + 1, a + cells + 1, a + cells + 2);
      }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aLocal', new THREE.BufferAttribute(local, 3));
  geometry.setAttribute('aLayer', new THREE.BufferAttribute(layer, 1));
  geometry.setIndex(indices);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), side * 1.7);
  return geometry;
}

function fogMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uSoft: { value: 0 },
      uPreset: { value: 0 },
      uSpan: { value: 1 },
      uPoint: { value: new THREE.Vector2() },
      uHigh: { value: new THREE.Color(PALETTES[0][0]) },
      uLow: { value: new THREE.Color(PALETTES[0][1]) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aLocal;
      attribute float aLayer;
      uniform float uTime, uAmount;
      varying vec2 vXZ;
      varying float vLayer;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y);
      }
      void main() {
        vec3 p = position;
        vec2 wind = vec2(uTime * .004, -uTime * .0025) * (1. + aLayer * .35);
        p.y += aLayer*(uAmount-.52)*.017;
        p.y += (noise(aLocal.xz * 6. + wind * 2.) - .5) * .009 + sin(uTime * .28 + aLocal.x * 8. + aLocal.z * 5.) * .002;
        vXZ = aLocal.xz; vLayer = aLayer;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uAmount, uSoft, uPreset, uSpan;
      uniform vec2 uPoint;
      uniform vec3 uHigh, uLow;
      varying vec2 vXZ;
      varying float vLayer;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float n = noise(p) * .54; p = p * 2.03 + 17.1;
        n += noise(p) * .27; p = p * 2.01 + 9.2;
        n += noise(p) * .13; return n + noise(p * 2.04 + 4.7) * .06;
      }
      void main() {
        float cycle = mod(uTime, 24.) / 24.;
        vec2 wind = vec2(uTime * .018, -uTime * .011) * (1. + vLayer * .24);
        float broad = fbm(vXZ * 1.8 + wind);
        float detail = fbm(vXZ * 8.5 - wind * 2.4);
        float edge = 1. - smoothstep(.395,.50,max(abs(vXZ.x),abs(vXZ.y))/uSpan);
        float body = (.27+.73*smoothstep(.21,.74,broad)) * mix(.65, 1.08, detail);
        float timeMask;
        if (uPreset > .5) {
          float front = uSpan * mix(-.76, .92, smoothstep(.48,.99, cycle));
          float arrival = smoothstep(front - uSpan * .50, front + uSpan * .12, vXZ.x);
          timeMask = arrival * smoothstep(.02, .16, cycle) * (1. - smoothstep(.78, .99, cycle));
        } else {
          float nearPoint = 1. - smoothstep(uSpan * .21, uSpan * .81, length(vXZ - uPoint));
          timeMask = nearPoint * smoothstep(0., 2.4, uTime);
        }
        float alpha = body * edge * timeMask * uAmount * mix(.36,.195,vLayer) * mix(1., .7, uSoft);
        if (alpha < .008) discard;
        vec3 color = mix(uLow, uHigh, clamp(.28 + broad * .65 + vLayer * .13, 0., 1.));
        gl_FragColor = vec4(color, alpha);
      }`,
  });
}

export function createClouds({ model, scene, camera, lowPower = false, span = 1.6, terrainAt } = {}) {
  if (!model || !camera) throw new Error('createClouds requires model and camera');
  const width = Math.max(0.1, Number(span) || 1.6);
  const geometry = fogGeometry(width, terrainAt, lowPower);
  const material = fogMaterial();
  material.uniforms.uSpan.value = width;
  const cloud = new THREE.Mesh(geometry, material);
  cloud.name = 'wonder-clouds';
  cloud.frustumCulled = false;
  cloud.renderOrder = 5;
  cloud.visible = false;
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
    const requested = options.point?.isVector3 ? options.point : selected.set(0, 0, 0);
    if (!preset && (!lastPoint || now < lastManualTime || lastPoint.distanceToSquared(requested) > 1e-10)) {
      lastPoint = requested.clone();
      cueStart = now;
    }
    if (!preset) lastManualTime = now;
    selected.copy(requested);
    const duration = Math.max(1, Number(options.duration) || 24);
    const localTime = preset ? ((now % duration) / duration) * 24 : Math.max(0, now - cueStart);
    const colors = PALETTES[variant];
    material.uniforms.uTime.value = localTime;
    material.uniforms.uAmount.value = amount;
    material.uniforms.uPreset.value = preset ? 1 : 0;
    material.uniforms.uSoft.value = options.soft ? 1 : 0;
    material.uniforms.uPoint.value.set(selected.x, selected.z);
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
  void scene;
  return { render, clear, dispose };
}
