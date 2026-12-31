// 模型上的接觸陰影補強。沿外牆取樣、橋墩對照實際幾何位置，
// 同一格只取最強遮蔽。貼圖解析度不足時淡出，不放大全城的髒邊。
export function contactMask({ N, M, half, step }, buildings, piers) {
  const mask = new Uint8Array(M * M);
  const dot = (x, y, radius, depth) => {
    const u = (x + half) / step, v = (y + half) / step;
    const r = Math.max(1.1, Math.min(5, radius / step)), k = depth * Math.min(1, radius / step);
    for (let j = Math.max(0, Math.ceil(v-r)); j <= Math.min(N, v+r); j++) {
      for (let i = Math.max(0, Math.ceil(u-r)); i <= Math.min(N, u+r); i++) {
        const a = 1 - ((u-i)**2 + (v-j)**2) / (r*r);
        if (a > 0) mask[j*M+i] = Math.max(mask[j*M+i], Math.round(a*a*k));
      }
    }
  };
  for (const b of buildings) {
    if (b.on != null || b.min_h > 0 || b.arcade) continue;
    const ring = b.rings[0];
    const radius = b.lm ? 3.5 : 2.3;
    for (let i = 0; i < ring.length; i++) {
      const [x,y] = ring[i], [u,v] = ring[(i + 1) % ring.length];
      const n = Math.ceil(Math.hypot(u-x, v-y) / Math.max(.8 * step, .48 * radius));
      for (let t = 0; t < n; t++) dot(x + (u-x)*t/n, y + (v-y)*t/n, radius, 41);
    }
  }
  for (const [x, y, r] of piers) dot(x, y, r + 3.2, 80);
  return mask;
}

// 既有 AO 與樹冠陰影相乘時，茂林處可能降到全黑。柔和地抬起暗部腳點。
export function applyContact(ao, mask) {
  for (let i = 0; i < ao.length; i++) {
    const a = ao[i] * (1 - mask[i] / 255);
    ao[i] = Math.round(a < 88 ? 44 + a*a/176 : a);
  }
}

// 牆角與頂緣分別估計覆蓋像素。側視時牆寬投影很小，仍可保留頂線。
export const BEVEL_NORMAL = /* glsl */`
  if (uBevel > 0.0 && vWall.x > 0.0 && vON.y < 0.5 && isBld > 0.5 && vH > 2.5) {
    vec2 px = fwidth(vec2(vU, above));
    vec2 r = clamp(px * 1.22, vec2(.15), vec2(1.1));
    vec2 keep = uBevel * (1.0 - smoothstep(vec2(.52), vec2(1.15), px));
    float side = smoothstep(0.0, r.x, vU) - smoothstep(0.0, r.x, vWall.x - vU);
    float lip = 1.0 - smoothstep(0.0, r.y, abs(vH - above));
    vec3 bent = vON + vec3(vON.z, 0.0, -vON.x) * side * keep.x * .78 + vec3(0.0, lip * keep.y * .84, 0.0);
    normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);
  }
`;

// 表面顆粒固定在模型局部座標，依公尺尺度決定頻率；投影小於像素就回到平均色。
// 霧面石膏有粉粒、白卡紙有纖維與紙芯、暖樹脂有磨砂透亮的邊。
export function grainShader(surface) {
  if (!surface) return '';
  const texture = surface === 'paper' ? `
    float fibre = vnoise2(sheet * vec2(.68, 4.2)) - .5;
    float tooth = vnoise2(sheet * .84) - .5;
    float edge = 1.0 - smoothstep(.10, .48 + fwidth(above), abs(vH - above));
    diffuseColor.rgb *= 1.0 + .15 * fibre * (1.0 - smoothstep(.08, .36, px)) + .12 * tooth * visibleGrain;
    diffuseColor.rgb *= 1.0 - vec3(.10, .16, .26) * edge * (1.0 - isRoof) * (1.0 - smoothstep(.9, 2.7, px));
  ` : surface === 'plaster' ? `
    float chalk = vnoise2(sheet * 1.75) - .5;
    float pores = vnoise2(sheet * 5.0) - .5;
    diffuseColor.rgb *= 1.0 + .096 * chalk * visibleGrain + .14 * pores * (1.0 - smoothstep(.06, .26, px));
  ` : `
    float frost = vnoise2(sheet * 1.3) - .5;
    float edge = 1.0 - clamp(abs(dot(normalize(cameraPosition - vWP), vWN)), 0.0, 1.0);
    diffuseColor.rgb *= 1.0 + .08 * frost * visibleGrain;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, .91, .76), .34 * edge * edge);
  `;
  return `{
    vec2 sheet = mix(vec2(dot(vLP.xz, vec2(-vON.z, vON.x)), above), vLP.xz, isRoof);
    float px = length(fwidth(sheet)), visibleGrain = 1.0 - smoothstep(.24, 1.0, px);
    ${texture}
  }`;
}
