// 內陸水體的低成本補光：河川、湖泊與河口只在非海水、非魚塭水面下加入。
// 依賴 waterMaterial 已宣告的 varying／uniform（vMarine、vDepth、vShore、vWPos、
// farmWater、uFarmSun），因此必須在其 onBeforeCompile 的最後呼叫。
export function inlandWater(shader, daylight = '1.0') {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
    // 小尺度、隨光線變化的水紋只改變反射亮度，不改變幾何或深度排序。
    // 魚塭已有專用 pondColor／動態細節，啟用時完全保留其既有效果。
    if (vMarine < 0.5 && farmWater < 0.005) {
      vec2 inlandP = vWPos.xz * 1000.0;
      vec2 flow = normalize(vec2(uFarmSun.x, -uFarmSun.z) + vec2(0.002));
      float broad = vnoise2(inlandP * 0.016 + flow);
      float fine = vnoise2(inlandP * 0.075 - flow.yx);
      float ripple = (broad * 0.64 + fine * 0.36 - 0.5);
      float deepWater = smoothstep(0.18, 3.8, vDepth);
      float openWater = deepWater * (1.0 - smoothstep(0.42, 0.94, vShore));
      vec3 inlandEye = normalize(cameraPosition - vWPos);
      float grazing = pow(1.0 - max(0.0, inlandEye.y), 3.0);
      // 河口與湖心有較冷的天光反射，淺岸保留原本地表色，避免白邊斷裂。
      outgoingLight = mix(outgoingLight, outgoingLight + vec3(0.19, 0.28, 0.31) * (0.38 + grazing) + vec3(ripple) * 0.075, openWater * (0.34 + 0.42 * grazing) * ${daylight});   // 這是白天的天光，入夜要收掉
    }
    #include <opaque_fragment>`);
}

// Distance to the nearest dry grid cell in metres. The frame itself is not
// a shoreline. Only colour is interpolated, not lake extent or elevation.
export function lakeDistance({M,WL,step,seaLevel}) {
  const d=Float32Array.from(WL,v=>Number.isFinite(v) && v!==seaLevel ? 64 : 0);
  const diagonal=Math.SQRT2*step;
  for(const dir of [1,-1]){
    for(let i=dir>0?0:d.length-1;i>=0 && i<d.length;i+=dir){
      if(!d[i])continue;
      const x=i%M,prev=i-dir*M;
      if(x-dir>=0 && x-dir<M)d[i]=Math.min(d[i],d[i-dir]+step);
      if(prev<0 || prev>=d.length)continue;
      d[i]=Math.min(d[i],d[prev]+step,x?d[prev-1]+diagonal:64,x<M-1?d[prev+1]+diagonal:64);
    }
  }
  return Uint8Array.from(d,v=>Math.round(255*v/64));
}

// 湖岸在約 2 公尺的格網上是一道垂直的鋸齒牆，光一照就變成一排往下滴的直條。
// 把大湖岸邊幾公尺改成斜坡：水面、湖床、車道與離岸較遠的地形都不變，也不會墊高任何地方。
export function softBanks({ E, WL, M, step, half }, water, keep = () => false, reach = 7) {
  const levels = water.filter((w) => w.kind !== 'river' && w.area > 40000 && Number.isFinite(w.level)).map((w) => w.level);
  if (!levels.length) return 0;
  const far = reach + step, d = new Float32Array(M * M).fill(far), from = new Float32Array(M * M).fill(NaN);
  for (let k = 0; k < d.length; k++) if (levels.some((v) => Math.abs(WL[k] - v) < 0.01)) { d[k] = 0; from[k] = WL[k]; }
  const near = (k, j, extra) => { if (d[j] + extra < d[k]) { d[k] = d[j] + extra; from[k] = from[j]; } };
  for (const dir of [1, -1]) for (let k = dir > 0 ? 0 : d.length - 1; k >= 0 && k < d.length; k += dir) {
    if (!d[k]) continue;
    const x = k % M, prev = k - dir * M;
    if (x - dir >= 0 && x - dir < M) near(k, k - dir, step);
    if (prev < 0 || prev >= d.length) continue;
    near(k, prev, step); if (x) near(k, prev - 1, Math.SQRT2 * step); if (x < M - 1) near(k, prev + 1, Math.SQRT2 * step);
  }
  let changed = 0;
  for (let k = 0; k < d.length; k++) {
    if (!d[k] || d[k] >= reach || Number.isFinite(WL[k])) continue;
    const shore = from[k] + 0.35, rise = E[k] - shore;
    if (!(rise > 1) || keep(-half + (k % M) * step, half - Math.floor(k / M) * step)) continue;
    const t = d[k] / reach;
    E[k] = shore + rise * t * t * (3 - 2 * t); changed++;
  }
  return changed;
}

// 海床來自約 450 公尺解析度的水深圖，幾十公尺內的硬邊都是資料拼接的痕跡，水色會出現筆直的界線。
// 只在海裡取平均；靠岸處保留原值，岸線、陸地與低於海平面的魚塭不動。
export function softSeabed({ E, WL, M, step, seaLevel }, reach = 90) {
  if (seaLevel === null) return 0;
  const isSea = (k) => WL[k] === seaLevel && E[k] < seaLevel - 0.3;
  const q = Math.max(1, Math.round(8 / step)), C = Math.ceil(M / q), depth = new Float32Array(C * C), w = new Float32Array(C * C); let n = 0;
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) { const k = i * M + j; if (!isSea(k)) continue; const c = Math.floor(i / q) * C + Math.floor(j / q); depth[c] += seaLevel - E[k]; w[c]++; n++; }   // 在約 8 公尺的粗格上平均就夠
  if (n < 400) return 0;
  const r = Math.max(1, Math.round(reach / step / q / 3)), line = new Float32Array(C), full = q * q; for (let c = 0; c < C * C; c++) { depth[c] /= full; w[c] /= full; }
  const pass = (a, from, jump) => { for (let i = 0; i < C; i++) line[i] = a[from + i * jump]; let sum = 0; for (let i = 0; i < Math.min(r, C); i++) sum += line[i]; for (let i = 0; i < C; i++) { sum += (i + r < C ? line[i + r] : 0) - (i - r - 1 >= 0 ? line[i - r - 1] : 0); a[from + i * jump] = sum / (2 * r + 1); } };
  for (let t = 0; t < 3; t++) for (let i = 0; i < C; i++) { pass(depth, i * C, 1); pass(w, i * C, 1); }
  for (let t = 0; t < 3; t++) for (let j = 0; j < C; j++) { pass(depth, j, C); pass(w, j, C); }
  const at = (a, x, y) => { const X = Math.max(0, Math.min(C - 1.001, x)), Y = Math.max(0, Math.min(C - 1.001, y)), i = Math.floor(Y), j = Math.floor(X), u = X - j, v = Y - i, c = i * C + j; return (a[c] * (1 - u) + a[c + 1] * u) * (1 - v) + (a[c + C] * (1 - u) + a[c + C + 1] * u) * v; };
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
    const k = i * M + j; if (!isSea(k)) continue;
    const x = (j + 0.5) / q - 0.5, y = (i + 0.5) / q - 0.5, near = at(w, x, y); if (!(near > 0)) continue;
    const edge = Math.min(1, (Math.min(x, C - 1 - x) + r) / (3 * r)) * Math.min(1, (Math.min(y, C - 1 - y) + r) / (3 * r));   // 邊框外沒有資料，權重要扣掉
    const u = Math.max(0, Math.min(1, (near / Math.max(0.35, edge) - 0.60) / 0.32)), t = u * u * (3 - 2 * u);
    E[k] = Math.min(seaLevel - 0.31, E[k] + (seaLevel - at(depth, x, y) / near - E[k]) * t);
  }
  return n;
}
