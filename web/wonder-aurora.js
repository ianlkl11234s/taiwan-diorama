// 模型座標中的極光光簾。它刻意不讀取 camera：啟動時給定的 yaw 是唯一朝向，
// 所以繞城移動時能看見實際的側面與層間視差，而不是一張追著鏡頭的背景卡片。
import * as THREE from 'three';

const clamp01 = (value) => THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
const optionNumber = (value, fallback) => (value == null || !Number.isFinite(Number(value)) ? fallback : Number(value));
const palettes = [
  [new THREE.Color('#2467e1'), new THREE.Color('#44e8de'), new THREE.Color('#b18cff')],
  [new THREE.Color('#075a58'), new THREE.Color('#20d58d'), new THREE.Color('#b7f58a')],
  [new THREE.Color('#53247e'), new THREE.Color('#d64d9c'), new THREE.Color('#ffc3e6')],
];

function curtainMaterial(layer, lowPower) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uSoft: { value: 0 },
      uLayer: { value: layer },
      uWave: { value: 1 },
      uFlow: { value: 1 },
      uColorA: { value: palettes[0][0].clone() },
      uColorB: { value: palettes[0][1].clone() },
      uColorC: { value: palettes[0][2].clone() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uAmount, uLayer, uWave, uFlow;
      varying vec2 vUv;
      varying float vFold, vThread, vDepth;
      void main() {
        vUv = uv;
        float t = uTime * uFlow * (.16 + uLayer * .019);
        float x = position.x;
        float phase = x * (5.4 + uLayer * .53) + t + uLayer * 2.17;
        float broad = (sin(phase) * .075 + sin(x * 12.7 - t * .72 + uLayer) * .027) * uWave;
        float pleat = sin(x * (30. + uLayer * 3.) + t * 1.55) * .018 * uWave;
        float threads = sin(x * (74. + uLayer * 4.) - t * 1.25) * .007 * uWave;
        // 頂端相對穩定，底端拉成不同長度的細絲與折褶。
        float hanging = pow(1. - vUv.y, 1.6);
        float hem = .13 * (.5 + .5 * sin(x * 9. + t * .72 + uLayer * 4.));
        float lower = hanging * (.028 + hem*.46 + .008 * sin(x * 37. - t));
        vec3 p = position;
        p.y -= lower;
        p.z += broad * (.28 + .72 * vUv.y) + pleat + threads;
        p.x += sin(t * .43 + x * 8.) * hanging * .012;
        vFold = broad + pleat;
        vThread = threads;
        vDepth = p.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uAmount, uSoft, uLayer, uWave, uFlow;
      uniform vec3 uColorA, uColorB, uColorC;
      varying vec2 vUv;
      varying float vFold, vThread, vDepth;
      void main() {
        float t = uTime * uFlow * (.16 + uLayer * .019);
        float edge = smoothstep(.0, .105, vUv.x) * (1. - smoothstep(.82, 1., vUv.x));
        float yy=vUv.y-.085*sin(vUv.x*10.+t+uLayer*.54)-.024*sin(vUv.x*27.+t*.6);
        float top = smoothstep(.07,.19,yy)*smoothstep(.01,.075,vUv.y);
        float rim=exp(-abs(yy-.195)*36.);
        float thread=.73+.27*sin(vUv.x*317.+sin(vUv.x*55.+t)*4.+t);
        float base = 1. - smoothstep(.24,.97,vUv.y);
        float ribbon = .50 + .50 * sin(vUv.x * (46. + uLayer * 5.) + t * 1.45 + sin(vUv.y * 9. - t));
        float filaments = pow(ribbon, lowPower ? 2.4 : 4.2);
        float body = .35 + .65 * (.5 + .5 * sin(vUv.x * 12. + t + uLayer));
        float shimmer = .76 + .24 * sin(vUv.y * 21. - t * 1.7 + vUv.x * 7.);
        float foldLight = .72 + .28 * sin(vFold * 43. + vThread * 90.);
        float alpha = edge * top * base * (.13 + body * .16 + filaments * .37 + rim*.43) * thread * shimmer * foldLight;
        // 每層較淡，交疊後形成有厚度的霧狀體積，而非舞台燈柱。
        alpha *= uAmount * mix(.48, .9, 1. - uLayer / 5.) * mix(1., .67, uSoft);
        vec3 col = mix(uColorA, uColorB, smoothstep(.08, .76, vUv.y));
        col = mix(col, uColorC, filaments * .34 + smoothstep(.05, .16, abs(vFold)) * .15);
        col *= .58 + .42 * foldLight;
        if (alpha < .006) discard;
        gl_FragColor = vec4(col * (.64 + alpha*1.25), alpha);
      }`,
  });
  // GLSL ES does not permit a JS boolean in source; keep the low-power branch
  // compile-time by replacing the one expression above.
  material.fragmentShader = material.fragmentShader.replace('lowPower ? 2.4 : 4.2', lowPower ? '2.4' : '4.2');
  return material;
}

function curtainGeometry(span, layer, lowPower) {
  const across = lowPower ? 44 : 92;
  const down = lowPower ? 16 : 30;
  const width = span * (1.18 - layer * 0.055);
  const height = span * (0.32 + layer * 0.012);
  const geometry = new THREE.PlaneGeometry(width, height, across, down);
  // 每層有固定的實際前後距離；此差距是環繞觀看時的主要視差來源。
  geometry.translate(0, -height * 0.08 + layer * span * 0.011, -layer * span * 0.018);
  return geometry;
}

/**
 * 建立懸在模型城市上方的固定朝向極光。
 * opts.anchor 為 model local km；opts.yaw 是初始觀眾方向的 atan2(delta.x, delta.z)。
 */
export function createAurora({ model, span = 1.6, lowPower = false } = {}) {
  if (!model) throw new Error('createAurora requires model');
  const width = Math.max(0.1, Math.abs(Number(span) || 1.6));
  const root = new THREE.Group();
  root.name = 'wonder-aurora-3d';
  root.visible = false;
  root.frustumCulled = false;
  const layers = [];
  const count = lowPower ? 3 : 5;
  for (let i = 0; i < count; i++) {
    const material = curtainMaterial(i, lowPower);
    const mesh = new THREE.Mesh(curtainGeometry(width, i, lowPower), material);
    mesh.name = `aurora-curtain-${i}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4 + i;
    root.add(mesh);
    layers.push(mesh);
  }
  model.add(root);

  const fallbackAnchor = new THREE.Vector3(0, width * 0.35, width * 0.34);
  let disposed = false;

  function render(kind, t = 0, options = {}) {
    if (disposed || kind !== 'aurora') return;
    const amount = clamp01(options.amount ?? 1);
    const preset = !!options.preset;
    const duration = Math.max(0.1, Number(options.duration) || 24);
    const rawTime = Number.isFinite(t) ? t : 0;
    // modulo works in both directions and makes timeline seek fully deterministic.
    const localTime = preset ? ((rawTime % duration) + duration) % duration : rawTime;
    const phase = localTime / duration;
    const envelope = preset
      ? THREE.MathUtils.smoothstep(phase, 0.045, 0.18) * (1 - THREE.MathUtils.smoothstep(phase, 0.81, 0.98))
      : 1;
    const variant = THREE.MathUtils.clamp(Math.round(Number(options.variant) || 0), 0, 2);
    const colors = palettes[variant];
    const anchor = options.anchor?.isVector3 ? options.anchor : fallbackAnchor;
    const auroraHeight = THREE.MathUtils.clamp(optionNumber(options.auroraHeight, 0), -0.12, 0.12);
    const auroraWidth = THREE.MathUtils.clamp(optionNumber(options.auroraWidth, 1), 0.5, 1.4);
    const wave = THREE.MathUtils.clamp(optionNumber(options.wave, 1), 0.2, 2);
    const flow = THREE.MathUtils.clamp(optionNumber(options.flow, 1), 0, 2);
    root.position.copy(anchor);
    root.position.y += width * auroraHeight;
    root.scale.set(auroraWidth, 1, 1);
    // Rotation is deliberately only driven by caller-provided yaw, never camera pose per frame.
    root.rotation.set(0, Number.isFinite(options.yaw) ? options.yaw : 0, 0);
    for (const mesh of layers) {
      const uniforms = mesh.material.uniforms;
      uniforms.uTime.value = localTime;
      uniforms.uAmount.value = amount * envelope;
      uniforms.uSoft.value = options.soft ? 1 : 0;
      uniforms.uWave.value = wave;
      uniforms.uFlow.value = flow;
      uniforms.uColorA.value.copy(colors[0]);
      uniforms.uColorB.value.copy(colors[1]);
      uniforms.uColorC.value.copy(colors[2]);
    }
    root.visible = amount * envelope > 0.001;
  }

  function clear() {
    root.visible = false;
    for (const mesh of layers) mesh.material.uniforms.uAmount.value = 0;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    model.remove(root);
    for (const mesh of layers) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    layers.length = 0;
  }

  return { render, clear, dispose };
}
