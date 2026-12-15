// 內陸水體的低成本補光：河川、湖泊與河口只在非海水、非魚塭水面下加入。
// 依賴 waterMaterial 已宣告的 varying／uniform（vMarine、vDepth、vShore、vWPos、
// farmWater、uFarmSun），因此必須在其 onBeforeCompile 的最後呼叫。
export function inlandWater(shader) {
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
      outgoingLight = mix(outgoingLight, outgoingLight + vec3(0.19, 0.28, 0.31) * (0.38 + grazing) + vec3(ripple) * 0.075, openWater * (0.34 + 0.42 * grazing));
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
