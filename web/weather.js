// 互動天氣系統：晴朗（clear）／多雲（cloudy）／細雨（drizzle）／驟雨（rain）／飄雪（snow）／雪晴（snowsun）。雪的部分在 snow.js。
// 內容：
//   1. 3D 體積立體積雲／雨雲（14 組三層雲團 × 14 層立體棉絮 = 196 實例，單一 draw call）
//      — 依底盤陰影層→中層雲腹→高聳迎光雲頂的真實 3D 結構堆疊，結合太陽方向與 fBm 法線擾動，
//        呈現強烈立體起伏、暖白迎光面、銀邊散射與冷灰藍雲底陰影。
//   2. 超細緻抗鋸齒微縮雨絲（3,600 道面向相機的極細漸變雨絲四邊形，單一 draw call）
//      — 取代粗糙 1px 硬線，以微米感針細寬度、亮點雨頭與柔霧尾跡呈現自然細雨／驟雨層次。
//   3. 地表與水面微濺水花（850 組精準貼合真實地形高程的細小水花微光環，單一 draw call）。
//   4. 雨幕微霧薄紗（10 道斜向飄移柔霧雨簾，營造真實微縮雨景空氣深度與濕度）。
//   5. 共用天氣 uniforms（uCloud／uRain／uWeatherTime），驅動地表雲影、濕潤積水反光、細緻水面漣漪。
import * as THREE from 'three';
import { ptInRing } from './shape-utils.js';
import { snowState, createSnowfall } from './snow.js';

const S = 0.001;

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// 1) 超細緻抗鋸齒雨絲實例幾何（3,600 道極細漸變雨絲；嚴格裁切於 clipRing 輪廓內）
function makeRainFilaments(halfM, count = 3600, clipRing = null) {
  const pts = [];
  const span = halfM * 1.94;
  let tries = 0;
  while (pts.length < count && tries < count * 10) {
    const xM = (hash(tries * 3 + 11) - 0.5) * span;
    const yM = (hash(tries * 3 + 17) - 0.5) * span;
    tries++;
    if (clipRing && clipRing.length >= 3 && !ptInRing(xM, yM, clipRing)) continue;
    pts.push([
      xM * S,
      -yM * S,
      hash(tries * 5 + 23),              // phase [0..1]
      0.78 + 0.54 * hash(tries * 7 + 31), // speed [0.78..1.32]
      hash(tries * 11 + 41),             // depth / tier [0..1]
      0.72 + 0.58 * hash(tries * 13 + 53), // length/width jitter
    ]);
  }
  const n = pts.length;
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;

  const aDropPos = new Float32Array(n * 2);
  const aDropSeed = new Float32Array(n * 4); // [phase, speed, tier, sizeJitter]
  for (let i = 0; i < n; i++) {
    const [x, z, ph, sp, tier, sz] = pts[i];
    aDropPos[i * 2 + 0] = x;
    aDropPos[i * 2 + 1] = z;
    aDropSeed[i * 4 + 0] = ph;
    aDropSeed[i * 4 + 1] = sp;
    aDropSeed[i * 4 + 2] = tier;
    aDropSeed[i * 4 + 3] = sz;
  }
  geo.setAttribute('aDropPos', new THREE.InstancedBufferAttribute(aDropPos, 2));
  geo.setAttribute('aDropSeed', new THREE.InstancedBufferAttribute(aDropSeed, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), halfM * S * 2.6);
  return geo;
}

// 2) 地表與水面微濺水花（850 個極小水平微光濺環，精準落在真實高程上）
function makeSplashGeometry(halfM, count = 850, clipRing = null, sampleElevM = null) {
  const pts = [];
  const span = halfM * 1.90;
  let tries = 0;
  while (pts.length < count && tries < count * 10) {
    const xM = (hash(tries * 5 + 101) - 0.5) * span;
    const yM = (hash(tries * 5 + 107) - 0.5) * span;
    tries++;
    if (clipRing && clipRing.length >= 3 && !ptInRing(xM, yM, clipRing)) continue;
    const elevM = sampleElevM ? Math.max(0.2, sampleElevM(xM, yM)) : 0.2;
    pts.push([
      xM * S,
      elevM * S,
      -yM * S,
      hash(tries * 7 + 113),              // phase
      0.85 + 0.55 * hash(tries * 11 + 127), // speed
      hash(tries * 13 + 131),             // tier
      0.7 + 0.6 * hash(tries * 17 + 137), // radius scale
    ]);
  }
  const n = pts.length;
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  baseQuad.rotateX(-Math.PI / 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;

  const aSplPos = new Float32Array(n * 3);
  const aSplSeed = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const [x, y, z, ph, sp, tier, rad] = pts[i];
    aSplPos[i * 3 + 0] = x;
    aSplPos[i * 3 + 1] = y;
    aSplPos[i * 3 + 2] = z;
    aSplSeed[i * 4 + 0] = ph;
    aSplSeed[i * 4 + 1] = sp;
    aSplSeed[i * 4 + 2] = tier;
    aSplSeed[i * 4 + 3] = rad;
  }
  geo.setAttribute('aSplPos', new THREE.InstancedBufferAttribute(aSplPos, 3));
  geo.setAttribute('aSplSeed', new THREE.InstancedBufferAttribute(aSplSeed, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), halfM * S * 2.4);
  return geo;
}

export function createWeather(halfM, maxTopM, clipRing = null, sampleElevM = null) {
  const group = new THREE.Group();
  const uniforms = {
    uCloud: { value: 0 },
    uRain: { value: 0 },
    uWeatherTime: { value: 0 },
    uWinter: { value: 0 },   // 積雪程度，給不積雪的水面調冷色
  };
  const scaleK = halfM / 1200;

  // ---------- 1. 三層立體雕塑感積雲／雨雲（14 座雲團 × 14 層立體雲體 = 196 實例，1 draw call） ----------
  // 繪製順序由底盤陰影→中層雲腹→高聳迎光雲頂，結合真實太陽方向法線打光，呈現明顯體積厚度與層次
  const N_GROUPS = 14;
  const PUFFS_PER = 14; // 0..4 底層陰影基座, 5..9 中層飽滿雲腹, 10..13 高聳迎光雲頂
  const TOTAL_PUFFS = N_GROUPS * PUFFS_PER;

  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseQuad.index;
  instGeo.attributes.position = baseQuad.attributes.position;
  instGeo.attributes.uv = baseQuad.attributes.uv;

  const aCenter = new Float32Array(TOTAL_PUFFS * 3);
  const aSize = new Float32Array(TOTAL_PUFFS * 2);
  const aMeta = new Float32Array(TOTAL_PUFFS * 4); // [seed, shadeBias(0=base,1=crown), edgeAlpha, rot]

  const puffDefs = [];
  const span = halfM * 2.15 * S;
  for (let g = 0; g < N_GROUPS; g++) {
    const gx0 = (hash(g * 17 + 1) - 0.5) * span;
    const gz0 = (hash(g * 17 + 2) - 0.5) * span * 0.92;
    const gy0 = 0.14 + 0.13 * hash(g * 17 + 3);
    const gScale = (0.82 + 0.56 * hash(g * 17 + 4)) * scaleK;
    const gSpeed = 0.015 + 0.013 * hash(g * 17 + 5);
    const gStretch = 1.28 + 0.55 * hash(g * 17 + 6);

    for (let p = 0; p < PUFFS_PER; p++) {
      const idx = g * PUFFS_PER + p;
      let ox, oy, oz, w, h, shadeBias;
      if (p < 5) {
        // 底層寬闊平坦雲基（承接冷灰藍雲底陰影）
        const ang = (p / 5) * Math.PI * 2 + hash(idx * 13 + 7) * 0.7;
        const rad = (0.10 + 0.21 * hash(idx * 13 + 8)) * gScale;
        ox = Math.cos(ang) * rad * gStretch;
        oz = Math.sin(ang) * rad * 0.82;
        oy = (-0.018 + 0.022 * hash(idx * 13 + 9)) * gScale;
        w = (0.36 + 0.22 * hash(idx * 13 + 10)) * gScale;
        h = (0.12 + 0.06 * hash(idx * 13 + 11)) * gScale;
        shadeBias = 0.06 + 0.16 * hash(idx * 19 + 3);
      } else if (p < 10) {
        // 中層飽滿雲腹（塑造水平蓬鬆量體）
        const k = p - 5;
        const ang = (k / 5) * Math.PI * 2 + 0.45 + hash(idx * 13 + 7) * 0.65;
        const rad = (0.06 + 0.16 * hash(idx * 13 + 8)) * gScale;
        ox = Math.cos(ang) * rad * gStretch * 0.88;
        oz = Math.sin(ang) * rad * 0.78;
        oy = (0.026 + 0.044 * hash(idx * 13 + 9)) * gScale;
        w = (0.31 + 0.20 * hash(idx * 13 + 10)) * gScale;
        h = (0.17 + 0.09 * hash(idx * 13 + 11)) * gScale;
        shadeBias = 0.42 + 0.22 * hash(idx * 19 + 3);
      } else {
        // 頂層高聳積雲穹頂（立體感核心：較高、較圓、直接承接陽光與銀邊高光）
        const k = p - 10;
        const ang = (k / 4) * Math.PI * 2 + 0.25 + hash(idx * 13 + 7) * 0.7;
        const rad = (k === 0 ? 0.015 : 0.045 + 0.095 * hash(idx * 13 + 8)) * gScale;
        ox = Math.cos(ang) * rad * gStretch * 0.72;
        oz = Math.sin(ang) * rad * 0.68;
        oy = (0.072 + (k === 0 ? 0.052 : 0.036 * hash(idx * 13 + 9))) * gScale;
        w = (0.24 + 0.14 * hash(idx * 13 + 10)) * gScale;
        h = (0.20 + 0.10 * hash(idx * 13 + 11)) * gScale;
        shadeBias = 0.78 + 0.22 * hash(idx * 19 + 3);
      }
      const seed = hash(idx * 19 + 12) * 60.0;
      const rot = (hash(idx * 19 + 14) - 0.5) * 0.36;
      puffDefs.push({ gx0, gz0, gy0, gSpeed, ox, oy, oz, w, h, seed, shadeBias, rot, tier: p < 5 ? 0 : (p < 10 ? 1 : 2) });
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
      uMidCol: { value: new THREE.Color('#dfe6ef') },
      uBotCol: { value: new THREE.Color('#8e9fb6') },
      uSunDir: { value: new THREE.Vector3(0.45, 0.82, 0.35) },
      uFocus: { value: new THREE.Vector4(0, 0, 0, 0) },
    },
    vertexShader: /* glsl */`
      attribute vec3 aCenter;
      attribute vec2 aSize;
      attribute vec4 aMeta;
      uniform vec3 uSunDir;
      uniform vec4 uFocus;
      varying vec2 vUv;
      varying vec4 vMeta;
      varying vec3 vViewSun;
      void main() {
        vUv = uv;
        vMeta = aMeta;
        // 雲像棉花擺在模型周圍：擋在鏡頭與主體之間的淡到幾乎看不見，貼近鏡頭的完全退場。
        if (uFocus.w > 0.5) {
          vec3 toFocus = uFocus.xyz - cameraPosition, r = aCenter - cameraPosition;
          float reach = max(0.05, length(toFocus)); vec3 v = toFocus / reach;
          float along = dot(r, v), aside = length(r - v * along) / max(0.05, along);
          float front = 1.0 - smoothstep(0.86, 1.10, along / reach);
          vMeta.z *= mix(1.0, smoothstep(0.34, 0.50, aside), front) * smoothstep(0.20, 0.36, along / reach);   // 不留一抹半透明的髒霧
        }
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        // 混合世界向上軸，俯視模型時保留高聳積雲的立體厚度
        vec3 upAxis = normalize(mix(camUp, vec3(0.0, 1.0, 0.0), 0.32));
        float ca = cos(aMeta.w), sa = sin(aMeta.w);
        vec2 lp = vec2(position.x * ca - position.y * sa, position.x * sa + position.y * ca) * aSize;
        vec3 wp = aCenter + camRight * lp.x + upAxis * lp.y;
        vViewSun = normalize((viewMatrix * vec4(normalize(uSunDir), 0.0)).xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uCloud, uRain, uNight;
      uniform vec3 uTopCol, uMidCol, uBotCol;
      varying vec2 vUv;
      varying vec4 vMeta;
      varying vec3 vViewSun;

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
        // 雲底平緩、雲頂圓潤飽滿的積雲遮罩
        float botFlat = mix(1.42, 1.12, vMeta.y);
        vec2 eq = vec2(q.x * 0.96, q.y < 0.0 ? q.y * botFlat : q.y * 0.98);
        float rad = length(eq);
        if (rad > 1.08) discard;

        vec2 np = vUv * vec2(3.3, 2.7) + vec2(vMeta.x, vMeta.x * 0.67) + vec2(uTime * 0.020, -uTime * 0.007);
        float n1 = fbm(np);
        float n2 = fbm(np * 2.25 + vec2(4.2, 1.7));
        // 以 fBm 有限差分求取雲朵棉絮起伏梯度，塑造真實 3D 凹凸立體感
        float eps = 0.055;
        float nx = fbm(np + vec2(eps, 0.0)) - n1;
        float ny = fbm(np + vec2(0.0, eps)) - n1;

        float shapeD = rad + (n1 - 0.5) * 0.54 + (n2 - 0.5) * 0.20;
        float falloff = 1.0 - smoothstep(0.14, 1.02, shapeD);
        float density = smoothstep(0.12, 0.86, falloff * (0.72 + 0.54 * n1));
        if (density < 0.015) discard;

        // 偽 3D 半球雲體法線＋fBm 凹凸擾動 → 與真實太陽方向點積
        float domeZ = sqrt(max(0.05, 1.0 - min(0.95, dot(eq, eq))));
        vec3 N = normalize(vec3(eq.x * 0.85 - nx * 2.6, eq.y * 0.95 - ny * 2.6, domeZ));
        vec3 sunV = normalize(vec3(vViewSun.x, max(0.35, vViewSun.y), max(0.22, vViewSun.z * 0.6 + 0.4)));
        float ndl = clamp(dot(N, sunV) * 0.55 + 0.45, 0.0, 1.0);

        // 結合雲團高度層級（vMeta.y）＋3D 迎光面＋棉絮內部自我遮蔽（凹處偏冷暗、凸起迎光亮）
        float aoCrease = smoothstep(0.20, 0.82, n1 * 0.72 + n2 * 0.28);
        float lit = clamp(ndl * 0.56 + vMeta.y * 0.34 + vUv.y * 0.18 + (aoCrease - 0.5) * 0.22, 0.0, 1.0);

        // 三段體積色階：冷藍灰雲底陰影 → 柔灰中調 → 亮白雲頂高光
        vec3 col = mix(uBotCol, uMidCol, smoothstep(0.08, 0.56, lit));
        col = mix(col, uTopCol, smoothstep(0.48, 0.92, lit));

        // 雲頂邊緣銀邊前向散射（多雲晴光時立體輪廓最鮮明）
        float rimMask = smoothstep(0.18, 0.62, 1.0 - density) * smoothstep(0.32, 0.92, lit);
        float silver = rimMask * (1.0 - uRain * 0.55) * (1.0 - uNight * 0.85);
        col += vec3(0.18, 0.19, 0.20) * silver;

        // 夜間城市燈火從下方柔和映照雲底
        float underGlow = (1.0 - smoothstep(0.0, 0.62, vUv.y)) * (1.0 - vMeta.y * 0.55) * uNight * (0.34 + 0.32 * uRain);
        col += vec3(0.32, 0.20, 0.11) * underGlow;

        // 保留雲的量體但降低中段不透明面積；模型地標仍能透出，而雲緣維持體積感。
        float tierOp = mix(0.42, 0.56, vMeta.y);
        float alpha = density * uCloud * vMeta.z * (tierOp + 0.07 * uRain) * (1.0 - 0.14 * uNight);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.76));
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

  // ---------- 2. 超細緻抗鋸齒雨絲（3,600 道極細漸變雨絲，1 draw call） ----------
  const rainGeo = makeRainFilaments(halfM, 3600, clipRing);
  const rainMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRain: uniforms.uRain,
      uOpacity: { value: 0 },
      uTopY: { value: 0.9 },
      uBotY: { value: -0.02 },
      uColor: { value: new THREE.Color('#d2e2f5') },
      uHeadColor: { value: new THREE.Color('#f4f9ff') },
      uWind: { value: new THREE.Vector2(0.10, 0.045) },
      // 實際 drawing-buffer 高度；由 onBeforeRender 更新，讓雨絲以螢幕像素而非世界單位限幅。
      uViewportHeight: { value: 900 },
    },
    vertexShader: /* glsl */`
      attribute vec2 aDropPos;
      attribute vec4 aDropSeed; // [phase, speed, tier, sizeJitter]
      uniform float uTime, uRain, uTopY, uBotY, uViewportHeight;
      uniform vec2 uWind;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        vUv = uv;
        // 細雨保留稀疏空隙；驟雨才逐步填滿整個雨場，避免低雨量看成均勻雨牆。
        float rainDensity = mix(0.30, 1.0, smoothstep(0.34, 1.0, uRain));
        float isOn = smoothstep(aDropSeed.z - 0.12, aDropSeed.z + 0.08, rainDensity);
        if (isOn < 0.01) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vFade = 0.0;
          return;
        }
        float t = fract(aDropSeed.x + uTime * aDropSeed.y);
        float hSpan = max(0.28, uTopY - uBotY);
        float yCenter = uTopY - t * hSpan;

        // 每根雨絲承接一致主風、不同相位的陣風與微小橫擺，避免整片平行移動。
        float gust = 0.72 + 0.28 * sin(uTime * (0.75 + aDropSeed.y * 0.18) + aDropSeed.x * 18.0);
        vec2 wind = uWind * gust * mix(0.58, 1.15, uRain);
        wind += vec2(-wind.y, wind.x) * (aDropSeed.z - 0.5) * 0.18;
        vec3 velDir = normalize(vec3(wind.x, -1.0, wind.y));
        vec3 center = vec3(
          aDropPos.x + (uTopY - yCenter) * velDir.x * (0.18 + 0.08 * gust),
          yCenter,
          aDropPos.y + (uTopY - yCenter) * velDir.z * (0.18 + 0.08 * gust)
        );

        // 以中心點的投影比例反推世界尺寸：900px 高畫面中，細雨約 3–6px、驟雨約 7–12px，
        // 極端 jitter 也不超過約 15px。這會隨相機距離縮小世界尺寸，消除前景大白線。
        float viewDepth = max(0.001, -(modelViewMatrix * vec4(center, 1.0)).z);
        float pxPerWorld = 0.5 * uViewportHeight * projectionMatrix[1][1] / viewDepth;
        float tierScale = mix(0.76, 1.0, aDropSeed.z);
        float jitter = clamp((aDropSeed.w - 0.72) / 0.58, 0.0, 1.0);
        float intensity = smoothstep(0.3, 1.0, uRain);
        float lenPx = mix(5.0, 11.8, intensity) * mix(0.82, 1.22, jitter) * tierScale;
        lenPx = min(lenPx, 15.0);
        // 保留至少一個像素的取樣範圍，靠透明度表達細度，避免小於像素時閃爍。
        float widPx = mix(1.55, 2.05, intensity);
        float len = lenPx / max(1.0, pxPerWorld);
        float wid = widPx / max(1.0, pxPerWorld);

        vec3 toCam = normalize(cameraPosition - center);
        vec3 side = normalize(cross(velDir, toCam));
        // uv.y = 0 在雨滴底端（雨頭），uv.y = 1 在上端（尾跡）
        vec3 wp = center + side * (position.x * wid) - velDir * (position.y * len);

        float env = smoothstep(0.0, 0.10, t) * (1.0 - smoothstep(0.86, 1.0, t));
        float cameraFade = smoothstep(0.16, 0.42, length(cameraPosition - center));
        vFade = env * isOn * cameraFade * (0.34 + 0.18 * jitter);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uOpacity;
      uniform vec3 uColor, uHeadColor;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        if (vFade < 0.01) discard;
        // 橫向極柔高斯抗鋸齒剖面（無 1px 硬鋸齒）
        float cx = abs(vUv.x - 0.5) * 2.0;
        float across = exp(-cx * cx * 7.5);
        // 縱向雨滴頭亮、尾端漸淡成霧絲
        // GLSL pow 的負底數可能產生 NaN，會沿景深取樣擴散。
        float dy = (vUv.y - 0.16) * 4.5;
        float head = smoothstep(0.0, 0.14, vUv.y) * exp(-dy * dy);
        float tail = smoothstep(0.0, 0.12, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.45);
        float a = across * (tail * 0.72 + head * 0.48) * vFade * uOpacity;
        if (a < 0.008) discard;
        vec3 col = mix(uColor, uHeadColor, clamp(head * 1.2, 0.0, 1.0));
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rain = new THREE.Mesh(rainGeo, rainMat);
  rain.visible = false;
  rain.frustumCulled = false;
  rain.renderOrder = 6;
  const drawSize = new THREE.Vector2();
  rain.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(drawSize);
    rainMat.uniforms.uViewportHeight.value = Math.max(1, drawSize.y);
  };
  group.add(rain);

  // ---------- 3. 地表與水面微濺水花（850 組極小濺落水光環，1 draw call） ----------
  const splashGeo = makeSplashGeometry(halfM, 850, clipRing, sampleElevM);
  const splashMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uWeatherTime,
      uRain: uniforms.uRain,
      uExag: { value: 1.0 },
      uOpacity: { value: 0 },
      uScale: { value: scaleK },
      uColor: { value: new THREE.Color('#dce9f8') },
    },
    vertexShader: /* glsl */`
      attribute vec3 aSplPos;
      attribute vec4 aSplSeed; // [phase, speed, tier, radScale]
      uniform float uTime, uRain, uExag, uScale;
      varying vec2 vUv;
      varying float vPhase;
      varying float vVis;
      void main() {
        vUv = uv;
        float rainDensity = mix(0.22, 1.0, smoothstep(0.34, 1.0, uRain));
        float isOn = smoothstep(aSplSeed.z - 0.15, aSplSeed.z + 0.10, rainDensity);
        float cyc = fract(aSplSeed.x + uTime * aSplSeed.y * 2.15);
        // 僅在週期前 42% 綻放小水花，其餘時間靜止，避免整片同時閃爍
        float life = cyc / 0.42;
        if (isOn < 0.01 || life > 1.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vVis = 0.0;
          vPhase = 1.0;
          return;
        }
        vPhase = life;
        vVis = isOn;
        // 微縮雨景只留下落點的細小水光，避免地表水花變成顯眼白圈。
        float r = (0.0023 + 0.0032 * life) * aSplSeed.w * max(0.7, uScale);
        vec3 wp = vec3(
          aSplPos.x + position.x * r,
          aSplPos.y * uExag + 0.0018,
          aSplPos.z + position.z * r
        );
        gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vPhase;
      varying float vVis;
      void main() {
        if (vVis < 0.01) discard;
        float d = length((vUv - 0.5) * 2.0);
        // 極細小水花環＋瞬間落點中心微光點
        float dr = (d - vPhase * 0.85) / 0.14;
        float ring = exp(-dr * dr) * (1.0 - vPhase);
        float dotC = exp(-d * d * 18.0) * (1.0 - smoothstep(0.0, 0.35, vPhase));
        float a = (ring * 0.72 + dotC * 0.55) * vVis * uOpacity;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const splashes = new THREE.Mesh(splashGeo, splashMat);
  splashes.visible = false;
  splashes.frustumCulled = false;
  splashes.renderOrder = 5;
  group.add(splashes);

  // ---------- 4. 雨幕柔霧薄紗（10 道斜向飄移雨簾，營造真實微縮雨景空氣感） ----------
  const N_VEILS = 10;
  const veilGeo = new THREE.InstancedBufferGeometry();
  veilGeo.index = baseQuad.index;
  veilGeo.attributes.position = baseQuad.attributes.position;
  veilGeo.attributes.uv = baseQuad.attributes.uv;
  const aVCenter = new Float32Array(N_VEILS * 3);
  const aVSize = new Float32Array(N_VEILS * 2);
  const aVSeed = new Float32Array(N_VEILS * 2); // [seed, edgeAlpha]
  const veilDefs = [];
  for (let i = 0; i < N_VEILS; i++) {
    veilDefs.push({
      x0: (hash(i * 23 + 1) - 0.5) * halfM * 1.8 * S,
      z0: (hash(i * 23 + 2) - 0.5) * halfM * 1.7 * S,
      speed: 0.018 + 0.014 * hash(i * 23 + 3),
      w: (0.48 + 0.36 * hash(i * 23 + 4)) * scaleK,
      h: (0.34 + 0.16 * hash(i * 23 + 5)) * scaleK,
      seed: hash(i * 23 + 6) * 40.0,
    });
    aVSeed[i * 2 + 0] = veilDefs[i].seed;
    aVSeed[i * 2 + 1] = 1.0;
  }
  veilGeo.setAttribute('aVCenter', new THREE.InstancedBufferAttribute(aVCenter, 3));
  veilGeo.setAttribute('aVSize', new THREE.InstancedBufferAttribute(aVSize, 2));
  veilGeo.setAttribute('aVSeed', new THREE.InstancedBufferAttribute(aVSeed, 2));
  veilGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), halfM * S * 2.8);

  const veilMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uWeatherTime,
      uRain: uniforms.uRain,
      uNight: { value: 0 },
      uColor: { value: new THREE.Color('#c8d5e4') },
    },
    vertexShader: /* glsl */`
      attribute vec3 aVCenter;
      attribute vec2 aVSize;
      attribute vec2 aVSeed;
      varying vec2 vUv;
      varying vec2 vSeed;
      void main() {
        vUv = uv;
        vSeed = aVSeed;
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 wp = aVCenter + camRight * (position.x * aVSize.x) + vec3(0.0, position.y * aVSize.y, 0.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uRain, uNight;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec2 vSeed;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float vn(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x),
                   mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        // 細長斜向雨霧條紋，上下與左右極度柔化無接縫
        float envX = smoothstep(0.0, 0.35, vUv.x) * (1.0 - smoothstep(0.65, 1.0, vUv.x));
        float envY = smoothstep(0.0, 0.30, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
        vec2 su = vec2(vUv.x * 7.5 + vUv.y * 0.75 + vSeed.x, vUv.y * 1.8 + uTime * 0.42);
        float streak = 0.55 + 0.45 * vn(su);
        float a = envX * envY * streak * uRain * vSeed.y * mix(0.055, 0.036, uNight);
        if (a < 0.004) discard;
        vec3 col = mix(uColor, vec3(0.24, 0.32, 0.46), uNight);
        // 夜間貼近地面處微微承接城市暖霧反光
        col += vec3(0.18, 0.12, 0.07) * uNight * (1.0 - smoothstep(0.0, 0.55, vUv.y));
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rainVeil = new THREE.Mesh(veilGeo, veilMat);
  rainVeil.visible = false;
  rainVeil.frustumCulled = false;
  rainVeil.renderOrder = 3;
  group.add(rainVeil);

  // ---------- 5. 飄雪（單一 draw call） ----------
  const snowfall = createSnowfall(halfM, clipRing);
  group.add(snowfall.mesh);

  // ---------- 狀態與更新 ----------
  let mode = 'clear'; // 'clear' | 'cloudy' | 'drizzle' | 'rain'
  let cloudK = 0, cloudTarget = 0;
  let rainK = 0, rainTarget = 0;
  let coverK = 0, coverTarget = 0, fallK = 0, fallTarget = 0;   // 積雪與正在下的雪
  let lastUpdateMs = null;

  // 日間立體積雲（亮白雲頂 → 珍珠灰中調 → 鮮明冷藍灰雲底陰影）
  const cDayTop = new THREE.Color('#ffffff');
  const cDayMid = new THREE.Color('#e1e7f0');
  const cDayBot = new THREE.Color('#8e9fb6');
  // 雨天積雨雲（銀灰頂 → 煙藍灰中層 → 深石板藍雲底）
  const cRainTop = new THREE.Color('#b6c2d1');
  const cRainMid = new THREE.Color('#808fa3');
  const cRainBot = new THREE.Color('#4d5b70');
  // 夜間雲層（月光藍灰頂 → 沉靜夜靛底）
  const cNightTop = new THREE.Color('#2c3a54');
  const cNightMid = new THREE.Color('#1d273c');
  const cNightBot = new THREE.Color('#101726');
  const tmpTop = new THREE.Color(), tmpMid = new THREE.Color(), tmpBot = new THREE.Color();

  function setMode(m, instant = false) {
    mode = ['cloudy', 'drizzle', 'rain', 'afterrain', 'mist', 'snow', 'snowsun'].includes(m) ? m : 'clear';
    const snowy = mode === 'snow' || mode === 'snowsun';
    // 雪晴仍飄著零星細雪；離開雪景時積雪逐漸融掉。
    coverTarget = snowy ? 1 : 0; fallTarget = mode === 'snow' ? 1 : mode === 'snowsun' ? 0.10 : 0;
    // 多雲與細雨維持可辨識的天空空隙，驟雨才形成較完整的積雨雲。
    cloudTarget = mode === 'afterrain' ? .26 : mode === 'mist' ? .16 : mode === 'clear' ? 0 : (mode === 'cloudy' ? 0.78 : (mode === 'drizzle' ? 0.72 : mode === 'snow' ? 0.60 : mode === 'snowsun' ? 0.10 : 0.92));
    rainTarget = mode === 'rain' ? 1.0 : (mode === 'drizzle' ? 0.45 : 0);
    if (instant) {
      cloudK = cloudTarget;
      rainK = rainTarget;
      coverK = coverTarget; fallK = fallTarget;
      uniforms.uCloud.value = cloudK;
      uniforms.uRain.value = rainK;
    }
  }

  // 資料回放直接給雲雨強度與風的去向；look 為 null 時交還示意模式。
  let dataWind = null;
  function applyReplay(look, instant = true) {
    dataWind = look?.windDir && look.windAmp !== null ? [look.windDir[0] * look.windAmp, look.windDir[1] * look.windAmp] : null;
    if (!look) return;
    mode = 'replay'; coverTarget = coverK = fallTarget = fallK = 0;
    cloudTarget = Math.max(look.cloud ?? 0, look.rain ? 0.72 : 0); rainTarget = look.rain;
    if (instant) { cloudK = cloudTarget; rainK = rainTarget; uniforms.uCloud.value = cloudK; uniforms.uRain.value = rainK; }
  }

  // Use the uncalibrated Himawari image-tone signal only for scene lighting
  // and cloud shadow.  It deliberately never enables precipitation effects.
  function applySatelliteObservation(observation, instant = false) {
    const strength = observation?.sceneCloudStrength;
    if (!Number.isFinite(strength)) return false;
    mode = 'satellite'; coverTarget = fallTarget = 0;
    cloudTarget = Math.max(0.08, Math.min(0.80, strength));
    rainTarget = 0;
    if (instant) {
      cloudK = cloudTarget;
      rainK = 0;
      uniforms.uCloud.value = cloudK;
      uniforms.uRain.value = rainK;
    }
    return true;
  }

  let focus = null;   // 鏡頭注視的點；雲層據此讓開視線
  function update(nowMs, exag, nightK = 0, sunDir = null, phase = null) {
    if (focus) cloudMat.uniforms.uFocus.value.set(focus.x, focus.y, focus.z, 1);
    // 雨後、薄霧使用城市時間，暫停不重繪，48 秒接點的速度連續。
    const tied = phase !== null && (mode === 'afterrain' || mode === 'mist');
    const tSec = tied ? 6 * Math.sin(phase*Math.PI/24) : nowMs * 0.001;
    const dt = lastUpdateMs === null ? (1 / 60) : Math.min(0.1, Math.max(0, (nowMs - lastUpdateMs) * 0.001));
    lastUpdateMs = nowMs;
    uniforms.uWeatherTime.value = tSec;
    let animating = false;
    if (Math.abs(cloudK - cloudTarget) > 0.002) {
      cloudK += (cloudTarget - cloudK) * (1 - Math.exp(-2.7 * dt));
      if (Math.abs(cloudK - cloudTarget) < 0.002) cloudK = cloudTarget;
      animating = true;
    }
    if (Math.abs(rainK - rainTarget) > 0.002) {
      rainK += (rainTarget - rainK) * (1 - Math.exp(-3.6 * dt));
      if (Math.abs(rainK - rainTarget) < 0.002) rainK = rainTarget;
      animating = true;
    }
    uniforms.uCloud.value = cloudK;
    uniforms.uRain.value = rainK;
    // 積雪慢慢堆高、融得快一些；雪片的數量變化較快。
    if (coverK !== coverTarget) {
      const step = dt / (coverTarget > coverK ? 5.5 : 2.6);
      coverK = coverTarget > coverK ? Math.min(coverTarget, coverK + step) : Math.max(coverTarget, coverK - step);
      animating = true;
    }
    if (Math.abs(fallK - fallTarget) > 0.004) fallK += (fallTarget - fallK) * (1 - Math.exp(-1.8 * dt)); else fallK = fallTarget;
    snowState.k = uniforms.uWinter.value = coverK; snowState.falling = fallK; snowState.night = nightK;
    if (sunDir) snowState.sun.copy(sunDir);
    if (snowfall.update(dt, fallK, nightK, Math.max(0.52, maxTopM * S * exag + 0.30) + 0.10)) animating = true;

    // 保持在最高建築上方的安全間距，降低雲層掠過台北 101 的視覺遮擋。
    const topY = Math.max(0.52, maxTopM * S * exag + 0.30);
    clouds.visible = cloudK > 0.01;
    if (clouds.visible) {
      if (!tied) animating = true;
      tmpTop.copy(cDayTop).lerp(cRainTop, rainK * 0.85).lerp(cNightTop, nightK * 0.86);
      tmpMid.copy(cDayMid).lerp(cRainMid, rainK * 0.88).lerp(cNightMid, nightK * 0.86);
      tmpBot.copy(cDayBot).lerp(cRainBot, rainK * 0.90).lerp(cNightBot, nightK * 0.88);
      cloudMat.uniforms.uTopCol.value.copy(tmpTop);
      cloudMat.uniforms.uMidCol.value.copy(tmpMid);
      cloudMat.uniforms.uBotCol.value.copy(tmpBot);
      cloudMat.uniforms.uNight.value = nightK;
      if (sunDir) cloudMat.uniforms.uSunDir.value.copy(sunDir).normalize();

      const wrapW = halfM * 2.4 * S;
      const centerAttr = instGeo.attributes.aCenter;
      const sizeAttr = instGeo.attributes.aSize;
      const metaAttr = instGeo.attributes.aMeta;
      const rainExpand = 1.0 + 0.22 * rainK;

      for (let i = 0; i < TOTAL_PUFFS; i++) {
        const d = puffDefs[i];
        let gx = d.gx0 + tSec * d.gSpeed;
        gx = ((((gx + wrapW / 2) % wrapW) + wrapW) % wrapW) - wrapW / 2;
        const edgeFade = 1 - Math.pow(Math.min(1, Math.abs(gx) / (wrapW * 0.46)), 2.4);
        centerAttr.array[i * 3 + 0] = gx + d.ox * rainExpand;
        centerAttr.array[i * 3 + 1] = topY + d.gy0 + d.oy * (1 + 0.08 * (1 - rainK));
        centerAttr.array[i * 3 + 2] = d.gz0 + d.oz * rainExpand;
        sizeAttr.array[i * 2 + 0] = d.w * rainExpand;
        sizeAttr.array[i * 2 + 1] = d.h * (1.0 + 0.14 * rainK);
        metaAttr.array[i * 4 + 2] = edgeFade;
      }
      centerAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      metaAttr.needsUpdate = true;
    }

    const raining = rainK > 0.01;
    rain.visible = raining;
    splashes.visible = raining;
    rainVeil.visible = raining;
    if (raining) {
      animating = true;
      // 放慢落下循環，細雨與驟雨都保留可追蹤但不急促的節奏。
      rainMat.uniforms.uTime.value += dt * (0.42 + 0.28 * rainK);
      rainMat.uniforms.uTopY.value = topY + 0.16;
      rainMat.uniforms.uBotY.value = -0.01;
      rainMat.uniforms.uOpacity.value = Math.min(1, rainK * 5) * (0.15 + 0.35 * Math.pow(rainK, 1.12)) * (1.0 + 0.20 * nightK);
      const windPhase = Math.sin(tSec * 0.19);
      rainMat.uniforms.uWind.value.set(0.075 + rainK * 0.065 + windPhase * 0.018, 0.025 + rainK * 0.045 - windPhase * 0.010);
      if (dataWind) rainMat.uniforms.uWind.value.set(dataWind[0] * 0.13, dataWind[1] * 0.13).multiplyScalar(1 + windPhase * 0.12);
      rainMat.uniforms.uColor.value.set(nightK > 0.45 ? '#96b8e8' : '#c6d6e8');
      rainMat.uniforms.uHeadColor.value.set(nightK > 0.45 ? '#d9ebff' : '#ffffff');

      splashMat.uniforms.uExag.value = exag;
      splashMat.uniforms.uOpacity.value = Math.min(1, rainK * 5) * (0.24 + 0.26 * rainK) * (1.0 - 0.48 * nightK);
      splashMat.uniforms.uColor.value.set(nightK > 0.45 ? '#8fb2de' : '#ebf3fc');

      const wrapV = halfM * 2.1 * S;
      const vc = veilGeo.attributes.aVCenter;
      const vs = veilGeo.attributes.aVSize;
      const vd = veilGeo.attributes.aVSeed;
      const veilY = topY * 0.52;
      for (let i = 0; i < N_VEILS; i++) {
        const d = veilDefs[i];
        let x = d.x0 + tSec * d.speed;
        x = ((((x + wrapV / 2) % wrapV) + wrapV) % wrapV) - wrapV / 2;
        const edgeFade = 1 - Math.pow(Math.min(1, Math.abs(x) / (wrapV * 0.45)), 2.2);
        vc.array[i * 3 + 0] = x;
        vc.array[i * 3 + 1] = veilY;
        vc.array[i * 3 + 2] = d.z0;
        vs.array[i * 2 + 0] = d.w;
        vs.array[i * 2 + 1] = Math.max(d.h, topY * 0.95);
        vd.array[i * 2 + 1] = edgeFade;
      }
      vc.needsUpdate = true;
      vs.needsUpdate = true;
      vd.needsUpdate = true;
      veilMat.uniforms.uNight.value = nightK;
    }
    return animating;
  }

  return { group, uniforms, follow: (target) => { focus = target; snowfall.follow(target); }, setMode, applyReplay, applySatelliteObservation, update, mode: () => mode, active: () => cloudTarget > 0 || rainTarget > 0 || coverTarget > 0 };
}
