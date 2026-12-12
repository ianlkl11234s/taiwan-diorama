// 互動天氣系統：晴朗（clear）／多雲（cloudy）／下雨（rain）。
// 內容：
//   1. 自然柔霧立體雲層（Volumetric Soft fBm Billowed Cloud Shader，InstancedMesh 單一 draw call）
//      — 取代球狀幾何，用多層交疊柔邊棉絮雲片＋四階 fBm 雜訊繪製自然積雲／雨雲、頂部向光與底部陰影、夜間城市微反射。
//   2. GPU 頂點著色器動畫雨絲（2,400 道微斜透明雨線，1 draw call、零 CPU 逐格運算）
//   3. 共用天氣 uniforms（uCloud／uRain／uWeatherTime），驅動地表移動雲影、雨天濕潤反光路面、水面雨滴漣漪。
import * as THREE from 'three';
import { ptInRing } from './shape-utils.js';

const S = 0.001;

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// GPU 動畫雨絲幾何（2,400 條獨立線段；若有任意形狀裁切環則落雨範圍緊貼模型輪廓）
function makeRainGeometry(halfM, topM, count = 2400, clipRing = null) {
  const pts = [];
  const span = halfM * 1.94;
  let tries = 0;
  while (pts.length < count && tries < count * 8) {
    const xM = (hash(tries * 3 + 1) - 0.5) * span;
    const yM = (hash(tries * 3 + 2) - 0.5) * span;
    tries++;
    if (clipRing && clipRing.length >= 3 && !ptInRing(xM, yM, clipRing)) continue;
    pts.push([xM * S, -yM * S, hash(tries * 3 + 3), 0.75 + 0.55 * hash(tries * 7 + 5)]);
  }
  const n = pts.length;
  const pos = new Float32Array(n * 2 * 3);
  const seed = new Float32Array(n * 2 * 3); // [phase, speed, isTail(0=top,1=bottom)]
  for (let i = 0; i < n; i++) {
    const [x, z, ph, sp] = pts[i];
    const base = i * 6;
    pos[base] = x; pos[base + 1] = topM * S; pos[base + 2] = z;
    pos[base + 3] = x; pos[base + 4] = topM * S; pos[base + 5] = z;
    seed[base] = ph; seed[base + 1] = sp; seed[base + 2] = 0;
    seed[base + 3] = ph; seed[base + 4] = sp; seed[base + 5] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), halfM * S * 2.5);
  return g;
}

export function createWeather(halfM, maxTopM, clipRing = null) {
  const group = new THREE.Group();
  const uniforms = {
    uCloud: { value: 0 },
    uRain: { value: 0 },
    uWeatherTime: { value: 0 },
  };

  // ---------- 1. 自然柔霧多層體積感雲團（無硬球邊界、單一 InstancedMesh 1 draw call） ----------
  // 12 座飄移雲團 × 每團 9 層柔霧棉絮雲片 = 108 實例，水平寬闊扁平、邊緣 fBm 羽化、雲頂亮白／雲底灰藍陰影
  const N_GROUPS = 12;
  const PUFFS_PER = 9;
  const TOTAL_PUFFS = N_GROUPS * PUFFS_PER;

  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseQuad.index;
  instGeo.attributes.position = baseQuad.attributes.position;
  instGeo.attributes.uv = baseQuad.attributes.uv;

  const aCenter = new Float32Array(TOTAL_PUFFS * 3);
  const aSize = new Float32Array(TOTAL_PUFFS * 2);
  const aMeta = new Float32Array(TOTAL_PUFFS * 4); // [seed, shadeBias(0=base,1=top), edgeAlpha, rot]

  const puffDefs = [];
  const scaleK = halfM / 1200;
  const span = halfM * 2.1 * S;
  for (let g = 0; g < N_GROUPS; g++) {
    const gx0 = (hash(g * 17 + 1) - 0.5) * span;
    const gz0 = (hash(g * 17 + 2) - 0.5) * span * 0.9;
    const gy0 = 0.16 + 0.14 * hash(g * 17 + 3);
    const gScale = (0.85 + 0.55 * hash(g * 17 + 4)) * scaleK;
    const gSpeed = 0.016 + 0.014 * hash(g * 17 + 5);
    const gStretch = 1.25 + 0.65 * hash(g * 17 + 6);
    for (let p = 0; p < PUFFS_PER; p++) {
      const idx = g * PUFFS_PER + p;
      const ang = (p / PUFFS_PER) * Math.PI * 2 + hash(idx * 13 + 7) * 0.9;
      const rad = p === 0 ? 0.0 : (0.10 + 0.24 * Math.pow(hash(idx * 13 + 8), 0.7)) * gScale;
      const ox = Math.cos(ang) * rad * gStretch;
      const oz = Math.sin(ang) * rad * 0.85;
      // 雲底平緩、中心略微隆起成自然積雲輪廓
      const lift = Math.max(0, 1 - rad / (0.36 * gScale));
      const oy = (lift * 0.065 + (hash(idx * 13 + 9) - 0.35) * 0.032) * gScale;
      const w = (0.34 + 0.26 * hash(idx * 13 + 10) + 0.12 * lift) * gScale;
      const h = (0.14 + 0.10 * hash(idx * 13 + 11) + 0.05 * lift) * gScale;
      const seed = hash(idx * 19 + 12) * 50.0;
      const shadeBias = Math.min(1, Math.max(0, 0.30 + lift * 0.52 + (oy > 0.02 ? 0.22 : -0.15)));
      const rot = (hash(idx * 19 + 14) - 0.5) * 0.45;
      puffDefs.push({ gx0, gz0, gy0, gSpeed, ox, oy, oz, w, h, seed, shadeBias, rot });
      aMeta[idx * 4 + 0] = seed;
      aMeta[idx * 4 + 1] = shadeBias;
      aMeta[idx * 4 + 2] = 1.0;
      aMeta[idx * 4 + 3] = rot;
    }
  }
  instGeo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(aCenter, 3));
  instGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(aSize, 2));
  instGeo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(aMeta, 4));
  instGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), halfM * S * 3.0);

  const cloudMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uWeatherTime,
      uCloud: uniforms.uCloud,
      uRain: uniforms.uRain,
      uNight: { value: 0 },
      uTopCol: { value: new THREE.Color('#ffffff') },
      uBotCol: { value: new THREE.Color('#cfd6df') },
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4) },
    },
    vertexShader: /* glsl */`
      attribute vec3 aCenter;
      attribute vec2 aSize;
      attribute vec4 aMeta;
      varying vec2 vUv;
      varying vec4 vMeta;
      void main() {
        vUv = uv;
        vMeta = aMeta;
        // 水平柔霧雲片（部分朝向相機，保留透視俯視感而不翻轉變薄）
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        // 混入世界向上軸讓俯看時雲朵維持蓬鬆厚度
        vec3 upAxis = normalize(mix(camUp, vec3(0.0, 1.0, 0.0), 0.35));
        float ca = cos(aMeta.w), sa = sin(aMeta.w);
        vec2 lp = vec2(position.x * ca - position.y * sa, position.x * sa + position.y * ca) * aSize;
        vec3 wp = aCenter + camRight * lp.x + upAxis * lp.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uCloud, uRain, uNight;
      uniform vec3 uTopCol, uBotCol, uSunDir;
      varying vec2 vUv;
      varying vec4 vMeta;

      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float vn(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x),
                   mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p){
        float s = 0.0, a = 0.52;
        mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
        for (int i = 0; i < 4; i++) {
          s += a * vn(p);
          p = m * p;
          a *= 0.5;
        }
        return s;
      }

      void main() {
        vec2 q = (vUv - 0.5) * 2.0;
        // 底部平緩、頂部蓬鬆的雲形遮罩（非正圓、完全不見球感）
        vec2 eq = vec2(q.x * 0.96, q.y < 0.0 ? q.y * 1.48 : q.y * 1.08);
        float rad = length(eq);
        if (rad > 1.08) discard;

        vec2 np = vUv * vec2(3.1, 2.4) + vec2(vMeta.x, vMeta.x * 0.63) + vec2(uTime * 0.022, -uTime * 0.008);
        float n1 = fbm(np);
        float n2 = fbm(np * 2.1 + vec2(4.2, 1.7));

        // 柔霧邊緣棉絮雕刻
        float falloff = smoothstep(1.02, 0.16, rad + (n1 - 0.5) * 0.58 + (n2 - 0.5) * 0.22);
        float density = smoothstep(0.14, 0.88, falloff * (0.68 + 0.58 * n1));
        if (density < 0.015) discard;

        // 體積明暗：頂部迎光亮白、底部平緩陰影、雲朵邊緣微銀邊散射
        float topGrad = clamp(vUv.y * 0.72 + vMeta.y * 0.42 + (n1 - 0.45) * 0.32, 0.0, 1.0);
        float silverEdge = smoothstep(0.2, 0.65, 1.0 - density) * smoothstep(0.35, 0.9, vUv.y) * (1.0 - uRain * 0.65) * (1.0 - uNight * 0.85);
        vec3 col = mix(uBotCol, uTopCol, smoothstep(0.12, 0.88, topGrad));
        col += vec3(0.12, 0.12, 0.11) * silverEdge;

        // 夜間城市燈火從下方微染雲底（微妙暖棕微光，增加夜景真實感）
        float underGlow = (1.0 - smoothstep(0.0, 0.65, vUv.y)) * uNight * (0.28 + 0.25 * uRain);
        col += vec3(0.28, 0.18, 0.10) * underGlow;

        float alpha = density * uCloud * vMeta.z * (0.34 + 0.16 * uRain) * (1.0 - 0.18 * uNight);
        gl_FragColor = vec4(col, alpha);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const clouds = new THREE.Mesh(instGeo, cloudMat);
  clouds.visible = false;
  clouds.frustumCulled = false;
  clouds.renderOrder = 4;
  group.add(clouds);

  // ---------- 2. GPU 雨絲 ----------
  const rainGeo = makeRainGeometry(halfM, Math.max(420, maxTopM + 260), 2400, clipRing);
  const rainMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uWeatherTime,
      uOpacity: { value: 0 },
      uTopY: { value: 0.9 },
      uBotY: { value: -0.05 },
      uColor: { value: new THREE.Color('#c8daf0') },
    },
    vertexShader: /* glsl */`
      attribute vec3 aSeed;
      uniform float uTime, uTopY, uBotY;
      varying float vFade;
      void main() {
        float t = fract(aSeed.x + uTime * aSeed.y * 0.92);
        float hSpan = max(0.3, uTopY - uBotY);
        float yHead = uTopY - t * hSpan;
        float streakLen = 0.075 * aSeed.y;
        float windX = 0.016 * streakLen;
        vec3 p = vec3(
          position.x + aSeed.z * windX,
          yHead - aSeed.z * streakLen,
          position.z + aSeed.z * windX * 0.45
        );
        float env = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.84, 1.0, t));
        vFade = env * mix(0.35, 1.0, aSeed.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vFade;
      void main() {
        float a = vFade * uOpacity;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.visible = false;
  rain.frustumCulled = false;
  rain.renderOrder = 5;
  group.add(rain);

  // ---------- 狀態與更新 ----------
  let mode = 'clear'; // 'clear' | 'cloudy' | 'rain'
  let cloudK = 0, cloudTarget = 0;
  let rainK = 0, rainTarget = 0;
  const cDayTop = new THREE.Color('#ffffff');
  const cDayBot = new THREE.Color('#d2d8e0');
  const cRainTop = new THREE.Color('#aeb8c7');
  const cRainBot = new THREE.Color('#6f7b8e');
  const cNightTop = new THREE.Color('#27334a');
  const cNightBot = new THREE.Color('#141b2a');
  const tmpTop = new THREE.Color(), tmpBot = new THREE.Color();

  function setMode(m, instant = false) {
    mode = m === 'cloudy' || m === 'rain' ? m : 'clear';
    cloudTarget = mode === 'clear' ? 0 : 1;
    rainTarget = mode === 'rain' ? 1 : 0;
    if (instant) {
      cloudK = cloudTarget;
      rainK = rainTarget;
      uniforms.uCloud.value = cloudK;
      uniforms.uRain.value = rainK;
    }
  }

  function update(nowMs, exag, nightK = 0) {
    const tSec = nowMs * 0.001;
    uniforms.uWeatherTime.value = tSec;
    let animating = false;
    if (Math.abs(cloudK - cloudTarget) > 0.002) {
      cloudK += (cloudTarget - cloudK) * 0.08;
      if (Math.abs(cloudK - cloudTarget) < 0.004) cloudK = cloudTarget;
      animating = true;
    }
    if (Math.abs(rainK - rainTarget) > 0.002) {
      rainK += (rainTarget - rainK) * 0.08;
      if (Math.abs(rainK - rainTarget) < 0.004) rainK = rainTarget;
      animating = true;
    }
    uniforms.uCloud.value = cloudK;
    uniforms.uRain.value = rainK;

    const topY = Math.max(0.42, maxTopM * S * exag + 0.16);
    clouds.visible = cloudK > 0.01;
    if (clouds.visible) {
      animating = true;
      tmpTop.copy(cDayTop).lerp(cRainTop, rainK * 0.85).lerp(cNightTop, nightK * 0.85);
      tmpBot.copy(cDayBot).lerp(cRainBot, rainK * 0.88).lerp(cNightBot, nightK * 0.88);
      cloudMat.uniforms.uTopCol.value.copy(tmpTop);
      cloudMat.uniforms.uBotCol.value.copy(tmpBot);
      cloudMat.uniforms.uNight.value = nightK;

      const wrapW = halfM * 2.4 * S;
      const centerAttr = instGeo.attributes.aCenter;
      const sizeAttr = instGeo.attributes.aSize;
      const metaAttr = instGeo.attributes.aMeta;
      const rainExpand = 1.0 + 0.24 * rainK;

      for (let i = 0; i < TOTAL_PUFFS; i++) {
        const d = puffDefs[i];
        let gx = d.gx0 + tSec * d.gSpeed;
        gx = ((((gx + wrapW / 2) % wrapW) + wrapW) % wrapW) - wrapW / 2;
        const edgeFade = 1 - Math.pow(Math.min(1, Math.abs(gx) / (wrapW * 0.46)), 2.5);
        centerAttr.array[i * 3 + 0] = gx + d.ox * rainExpand;
        centerAttr.array[i * 3 + 1] = topY + d.gy0 + d.oy * (1 - 0.15 * rainK);
        centerAttr.array[i * 3 + 2] = d.gz0 + d.oz * rainExpand;
        sizeAttr.array[i * 2 + 0] = d.w * rainExpand;
        sizeAttr.array[i * 2 + 1] = d.h * (0.95 + 0.18 * rainK);
        metaAttr.array[i * 4 + 2] = edgeFade;
      }
      centerAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      metaAttr.needsUpdate = true;
    }

    rain.visible = rainK > 0.01;
    if (rain.visible) {
      animating = true;
      rainMat.uniforms.uTopY.value = topY + 0.22;
      rainMat.uniforms.uBotY.value = -0.04;
      rainMat.uniforms.uOpacity.value = rainK * (0.38 + 0.18 * nightK);
      rainMat.uniforms.uColor.value.set(nightK > 0.45 ? '#9cbbe6' : '#c6d6e8');
    }
    return animating;
  }

  return { group, uniforms, setMode, update, mode: () => mode, active: () => cloudTarget > 0 || rainTarget > 0 };
}
