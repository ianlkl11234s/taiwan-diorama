// Wall frames for the city facade shader: where a pixel sits along its own wall,
// so windows are centred between corners instead of on a world grid.
// Styles are chosen by building number, height and footprint. They illustrate
// common Taiwanese types and do not record the real elevation of an address.
import * as THREE from 'three';
import { S } from './geometry.js';

const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a / 2); };
export const WALL = { plain: 0, party: 1, temple: 2, shed: 3 };

export function wallFrames(geometry, blds, picker) {
  const { aBid, aH, position, normal } = geometry.attributes, frame = new Int16Array(aBid.count * 4);
  const info = blds.map((b) => {
    if (b.lm) return null;
    const ring = b.rings[0];
    let best = 0, angle = 0;
    ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length], d = Math.hypot(u - x, v - y); if (d > best) { best = d; angle = Math.atan2(v - y, u - x); } });
    return { angle: Math.round(angle * 1000), kind: b.t ? WALL.temple : b.h < 15 && area(ring) > (b.h < 8 ? 700 : 2600) ? WALL.shed : WALL.plain };
  });
  for (let i = 0; i < aBid.count; i++) {
    const id = aBid.getX(i), b = info[id];
    if (!b) continue;
    frame[i * 4 + 2] = b.kind; frame[i * 4 + 3] = b.angle;
    if (i + 3 >= aBid.count || !(aH.getX(i) > 0) || Math.abs(normal.getY(i)) > 0.01 || aBid.getX(i + 3) !== id) continue;
    const x = position.getX(i), z = position.getZ(i), x1 = position.getX(i + 1), z1 = position.getZ(i + 1);
    // Solids writes a wall as bottom-left, bottom-right, top-right, top-left.
    if (Math.abs(position.getX(i + 3) - x) + Math.abs(position.getZ(i + 3) - z) > 1e-6 || position.getY(i + 3) <= position.getY(i)) continue;
    const length = Math.hypot(x1 - x, z1 - z) / S, L = Math.min(32000, Math.round(length * 10));
    let kind = b.kind;
    if (kind === WALL.plain && length < 45) {
      const px = (x + x1) / 2 / S + normal.getX(i) * 0.9, py = -(z + z1) / 2 / S - normal.getZ(i) * 0.9;
      const hit = picker.pick(px, py, 0);
      // 騎樓內退縮的店面後方仍是自己的輪廓，不算貼著鄰房。
      if (hit >= 0 && !(hit === id && blds[id].arcade)) kind = WALL.party;
    }
    // 由街屋規則選定的窗型寫在同一格，著色器先讀它，沒有才用建物編號抽選。
    if (kind === WALL.plain && blds[id].window != null) kind += 8 * (blds[id].window + 1);
    for (let k = 0; k < 4; k++) { const o = (i + k) * 4; frame[o] = k === 1 || k === 2 ? L : 0; frame[o + 1] = L; frame[o + 2] = kind; frame[o + 3] = b.angle; }
    i += 3;
  }
  geometry.setAttribute('aWall', new THREE.BufferAttribute(frame, 4));
}

// Colours and window type are fixed per building, so they are picked per vertex.
export const FACADE_VERTEX = /* glsl */`
uniform float uRoofAge; attribute vec4 aWall; varying float vU; flat varying vec3 vWall, vPaint; flat varying vec4 vRoof; flat varying float vKind;
float fHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float wallKind(float bid, float h) {
  float pick = fHash(vec3(bid, 4.4, 2.2));
  // Towers: flats with balconies or punched windows, the rest curtain wall (4).
  if (h > 46.0) return pick < (h > 80.0 ? 0.20 : 0.40) ? 1.0 : pick < (h > 80.0 ? 0.28 : 0.58) ? 3.0 : 4.0;
  return h > 15.0 ? (pick < 0.30 ? 0.0 : pick < 0.58 ? 1.0 : pick < 0.78 ? 2.0 : 3.0) : (pick < 0.46 ? 0.0 : pick < 0.72 ? 1.0 : pick < 0.86 ? 2.0 : 3.0);
}
vec3 wallPaint(float bid, float h) {
  float k = fHash(vec3(bid, 12.6, 9.1)), v = fHash(vec3(bid, 3.1, 6.7));
  // Small tiles in cream, grey, buff, brick and pale green; bare white is rare.
  vec3 c = k < 0.20 ? vec3(0.74, 0.69, 0.58) : k < 0.38 ? vec3(0.66, 0.65, 0.61) : k < 0.53 ? vec3(0.56, 0.37, 0.28)
    : k < 0.67 ? vec3(0.67, 0.54, 0.43) : k < 0.78 ? vec3(0.52, 0.51, 0.49) : k < 0.87 ? vec3(0.72, 0.61, 0.41)
    : k < 0.94 ? vec3(0.51, 0.59, 0.55) : (h > 15.0 ? vec3(0.36, 0.37, 0.38) : vec3(0.62, 0.42, 0.35));
  return c * (0.93 + 0.12 * v);
}
vec4 roofTint(float bid, float h) {
  float k = fHash(vec3(bid, 7.7, 1.9)), v = fHash(vec3(bid, 2.6, 8.8));
  float sheet = 0.0;
  vec3 c = mix(vec3(0.42, 0.41, 0.39), vec3(0.63, 0.60, 0.55), v);
  if (h < 21.0 && k < 0.34) {
    sheet = 1.0;
    c = k < 0.11 ? vec3(0.50, 0.19, 0.12) : k < 0.20 ? vec3(0.20, 0.42, 0.46) : k < 0.27 ? vec3(0.62, 0.65, 0.65) : vec3(0.36, 0.46, 0.38);
    // 日曬褪色的烤漆浪板：明度降下來、彩度收斂，每棟深淺不同。
    if (uRoofAge > 0.5) c = (k < 0.09 ? vec3(0.33, 0.150, 0.105) : k < 0.15 ? vec3(0.135, 0.235, 0.265) : k < 0.27 ? vec3(0.43, 0.445, 0.435) : vec3(0.205, 0.285, 0.235)) * (0.78 + 0.50 * v);
  } else if (k > 0.86) c = uRoofAge > 0.5 ? mix(vec3(0.215, 0.315, 0.255), vec3(0.335, 0.41, 0.35), v) : mix(vec3(0.30, 0.47, 0.37), vec3(0.42, 0.55, 0.46), v);
  return vec4(c, sheet);
}`;
export const FACADE_VERTEX_MAIN = 'vU = aWall.x * 0.1; vWall = vec3(aWall.y * 0.1, mod(aWall.z, 8.0), aWall.w * 0.001); vPaint = wallPaint(aBid, aH); vRoof = roofTint(aBid, aH); vKind = aWall.z > 7.5 ? floor(aWall.z / 8.0) - 1.0 : wallKind(aBid, aH);';

export const FACADE_GLSL = /* glsl */`
varying float vU; flat varying vec3 vWall, vPaint; flat varying vec4 vRoof; flat varying float vKind;
float bar(float d, float half_, float aa) { return 1.0 - smoothstep(half_ - aa, half_ + aa, abs(d)); }
// Bay and storey under this pixel; both divide the wall exactly.
struct Bay { vec2 cell; vec2 p; vec2 size; float kind; float count; };
Bay bayAt(float u, float len, float y, float h, float bid) {
  Bay b;
  b.kind = vKind;
  float wide = b.kind < 0.5 ? 3.5 : b.kind < 1.5 ? 4.3 : b.kind < 2.5 ? 3.0 : b.kind < 3.5 ? 2.5 : 3.0;
  b.count = max(1.0, floor(len / wide + 0.5));
  b.size = vec2(len / b.count, h / max(1.0, floor(h / 3.3 + 0.35)));
  vec2 q = vec2(u, y) / b.size;
  b.cell = min(floor(q), vec2(b.count - 1.0, 999.0));
  b.p = (q - b.cell - vec2(0.5, 0.0)) * b.size;
  return b;
}
// Half width, sill and head of the opening in one bay.
vec3 opening(Bay b) {
  float w = b.size.x;
  if (b.kind < 0.5) return vec3(min(1.15, w * 0.33), 0.95, 2.45);
  if (b.kind < 1.5) return vec3(w * 0.41, 1.02, 2.72);
  if (b.kind < 2.5) return vec3(w * 0.47, 0.95, 2.5);
  if (b.kind > 3.5) return vec3(w * 0.49, 0.62, b.size.y - 0.12);
  return vec3(w * 0.27, 0.42, 2.78);
}
float windowMask(Bay b, vec2 aa) {
  vec3 o = opening(b);
  return bar(b.p.x, o.x, aa.x) * bar(b.p.y - (o.y + o.z) * 0.5, (o.z - o.y) * 0.5, aa.y);
}
uniform float uRoofAge;
vec3 roofPaint(float bid, float h, vec2 p, out float sheet) {
  vec3 c = vRoof.rgb;
  sheet = vRoof.a;
  float span = max(fwidth(p.x), fwidth(p.y));
  if (sheet > 0.5) {
    if (uRoofAge > 0.5) { float run = vnoise2(p * vec2(0.85, 0.10) + bid), patch_ = vnoise2(p * 0.16 + bid * 0.7); c *= 0.80 + 0.26 * run + 0.16 * patch_; c = mix(c, vec3(0.27, 0.165, 0.11), 0.38 * smoothstep(0.66, 0.92, run * 0.6 + patch_ * 0.4)); }
    c *= 1.0 + 0.10 * cos(p.x * 8.0) * (1.0 - smoothstep(0.12, 0.4, span)) - 0.12 * smoothstep(0.46, 0.49, abs(fract(p.y / 6.0) - 0.5)) * (1.0 - smoothstep(0.3, 1.2, span));
  } else {
    float worn = vnoise2(p * 0.32 + bid);
    c *= 0.90 + 0.18 * worn;
    vec2 joint = abs(fract(p / vec2(4.2, 4.2)) - 0.5);
    c *= 1.0 - 0.10 * smoothstep(0.475, 0.495, max(joint.x, joint.y)) * (1.0 - smoothstep(0.12, 0.5, span));
  }
  return c;
}
vec3 signPaint(float k) {
  return k < 0.2 ? vec3(0.66, 0.16, 0.12) : k < 0.36 ? vec3(0.86, 0.68, 0.22) : k < 0.5 ? vec3(0.13, 0.36, 0.29)
    : k < 0.64 ? vec3(0.15, 0.31, 0.49) : k < 0.84 ? vec3(0.88, 0.86, 0.80) : vec3(0.78, 0.40, 0.16);
}
// Full wall colour. fw is the pixel size in metres along and up the wall.
// 坡地上露出的基座：六成是亂石砌，其餘是帶水痕的混凝土。石塊小於像素時改成平均色。
uniform float uPlinth;
vec3 plinthPaint(vec3 wall, float u, float z, float above, float bid, vec2 fw) {
  float k = 1.0 - smoothstep(-0.10, 0.12, above);
  if (k <= 0.0) return wall;
  float pick = hsh(vec3(bid, 8.3, 4.1)), px = max(fw.x, fw.y), row = floor(z / 0.46), shift = hsh(vec3(row, 3.0, bid)) * 0.7;
  vec2 cell = vec2((u + shift) / 0.72, z / 0.46), at = abs(fract(cell) - 0.5);
  float tone = hsh(vec3(floor(cell), bid)), joint = smoothstep(0.40, 0.49, max(at.x, at.y)) * (1.0 - smoothstep(0.10, 0.34, px));
  vec3 stone = mix(vec3(0.235, 0.225, 0.20), vec3(0.40, 0.375, 0.325), mix(0.5, tone, 1.0 - smoothstep(0.14, 0.5, px))) * (1.0 - 0.45 * joint);
  float run = px > 1.6 ? 0.5 : vnoise2(vec2(u * 1.1 + bid, z * 0.22));
  vec3 cement = vec3(0.41, 0.395, 0.36) * (0.70 + 0.46 * run);
  return mix(wall, mix(cement, stone, step(pick, 0.62)), k);
}
vec3 facadePaint(vec3 base, float u, float y, float h, float bid, float street, vec2 fw) {
  float len = vWall.x, kind = vWall.y;
  vec2 aa = max(fw * 0.75, vec2(0.02));
  float near = 1.0 - smoothstep(0.05, 0.22, max(fw.x, fw.y));
  // Skip any pattern finer than the pixel; its mean is used instead.
  float px = max(fw.x, fw.y);
  float rain = px > 1.6 ? 0.5 : vnoise2(vec2(u * 1.3 + bid, y * 0.14));
  vec3 c = base * (0.93 + 0.12 * rain);
  if (kind > 2.5) {
    // Long low halls: profiled sheet, a high strip window and roller doors.
    c = mix(c, vec3(0.70, 0.71, 0.68), 0.55) * (1.0 + 0.07 * cos(u * 7.0) * (1.0 - smoothstep(0.12, 0.45, fw.x)));
    float strip = bar(y - (h - 1.7), 0.55, aa.y) * bar(fract(u / 6.0) * 6.0 - 3.0, 2.6, aa.x);
    c = mix(c, vec3(0.27, 0.36, 0.39), strip * 0.85);
    float gate = step(0.62, hsh(vec3(floor(u / 9.0), bid, 5.0))) * bar(fract(u / 9.0) * 9.0 - 4.5, 2.1, aa.x) * bar(y - 1.8, 1.9, aa.y) * step(6.0, h + 2.0);
    return mix(c, vec3(0.50, 0.55, 0.56) * (1.0 + 0.10 * cos(y * 22.0) * near), gate * 0.9);
  }
  if (kind > 1.5) {
    // Temple halls: stone plinth, vermilion wall, dark doors and a painted frieze.
    float n = max(1.0, floor(len / 3.4 + 0.5)), w = len / n, x = fract(u / w) * w - w * 0.5, tall = min(h, 5.2);
    c = mix(vec3(0.70, 0.36, 0.26), vec3(0.76, 0.66, 0.52), step(0.55, hsh(vec3(bid, 6.0, 3.0))));
    float door = bar(x, w * 0.29, aa.x) * bar(y - tall * 0.40, tall * 0.29, aa.y);
    c = mix(c, vec3(0.25, 0.10, 0.08), door);
    c = mix(c, vec3(0.62, 0.15, 0.10), bar(abs(x) - w * 0.5, 0.24, aa.x));
    c = mix(c, mix(vec3(0.16, 0.40, 0.42), vec3(0.80, 0.62, 0.28), step(0.5, fract(u / 1.1))), bar(y - (h - 0.55), 0.38, aa.y) * 0.8);
    return mix(c, vec3(0.62, 0.60, 0.55), 1.0 - smoothstep(0.9 - aa.y, 0.9 + aa.y, y));
  }
  if (kind > 0.5) return c * (0.90 + 0.05 * rain) * (1.0 - 0.10 * bar(fract(y / 3.3) * 3.3, 0.06, aa.y));

  Bay b = bayAt(u, len, y, h, bid);
  vec3 o = opening(b);
  if (px > 3.2) return mix(c, b.kind > 3.5 ? vec3(0.27, 0.42, 0.47) : vec3(0.42, 0.45, 0.45), 1.6 * o.x * (o.z - o.y) / (b.size.x * b.size.y) * step(y, h - 0.5));
  float cellA = hsh(vec3(b.cell, bid)), cellB = hsh(vec3(b.cell + 7.3, bid));
  float mask = windowMask(b, aa);
  // Aluminium frame, then glass with a sky gradient and the odd drawn curtain.
  float edge = bar(b.p.x, o.x + 0.10, aa.x) * bar(b.p.y - (o.y + o.z) * 0.5, (o.z - o.y) * 0.5 + 0.10, aa.y);
  vec3 frame = b.kind > 2.5 ? vec3(0.33, 0.34, 0.34) : vec3(0.84, 0.84, 0.80);
  float up = clamp((b.p.y - o.y) / (o.z - o.y), 0.0, 1.0);
  vec3 glass = mix(vec3(0.20, 0.27, 0.30), vec3(0.42, 0.51, 0.54), up * 0.55 + cellA * 0.35);
  glass = mix(glass, vec3(0.72, 0.68, 0.59), step(0.80, cellB) * 0.75);
  if (b.kind > 3.5) glass = mix(vec3(0.17, 0.27, 0.31), vec3(0.40, 0.52, 0.56), 0.25 + 0.45 * hsh(vec3(bid, 5.1, 2.0)) + 0.14 * cellA + 0.16 * up);
  glass *= 1.0 - 0.35 * bar(b.p.y - o.z, 0.20, aa.y);
  float mullion = bar(b.kind > 3.5 || b.kind > 1.5 && b.kind < 2.5 ? fract(u / 1.5) * 1.5 - 0.75 : b.p.x, 0.035, aa.x);
  glass = mix(glass, frame, mullion * 0.8);
  float slab = bar(b.p.y, 0.09, aa.y);
  if (b.kind < 0.5) {
    c *= 1.0 - 0.20 * slab;
    // Projecting window cages, common on older flats; not on every window.
    if (cellA < 0.52) {
      vec3 cage = cellB < 0.3 ? vec3(0.33, 0.46, 0.41) : vec3(0.80, 0.80, 0.77);
      float bars = near < 0.01 ? 0.0 : max(bar(fract(b.p.x / 0.17) * 0.17 - 0.085, 0.018, aa.x), bar(fract(b.p.y / 0.55) * 0.55 - 0.275, 0.022, aa.y));
      glass = mix(glass, cage, mix(0.30, bars * 0.9, near));
      c *= 1.0 - 0.22 * bar(b.p.y - o.y + 0.22, 0.14, aa.y) * bar(b.p.x, o.x + 0.15, aa.x);
    } else if (cellB < 0.45) {
      // Air conditioner under the sill.
      float ac = bar(b.p.x - o.x * 0.4, 0.40, aa.x) * bar(b.p.y - 0.55, 0.27, aa.y);
      c = mix(c, vec3(0.83, 0.83, 0.79) * (1.0 - 0.45 * near * (1.0 - smoothstep(0.14, 0.2, length(vec2(b.p.x - o.x * 0.4 + 0.1, b.p.y - 0.55))))), ac);
    }
  } else if (b.kind < 1.5) {
    // Balconies: solid parapet below a shaded recess.
    c = mix(c, min(c * 1.13, vec3(0.94)), bar(b.p.y - 0.5, 0.5, aa.y) * bar(b.p.x, o.x + 0.12, aa.x));
    glass = mix(glass * 0.72, vec3(0.80, 0.78, 0.72), step(cellA, 0.24) * 0.6);
    c *= 1.0 - 0.28 * slab;
  } else if (b.kind < 2.5 || b.kind > 3.5) c *= 1.0 - 0.12 * slab;
  else c = mix(c, c * 0.80, bar(b.p.x, o.x + 0.34, aa.x) * (1.0 - bar(b.p.y, 0.16, aa.y)) * 0.55);
  float upper = step(1.0, b.cell.y) * step(y, h - 0.5);
  if (h < 5.5) upper = 1.0;
  // From far away a whole storey is smaller than a pixel: fade to the mean.
  float far = smoothstep(0.9, 3.2, max(fw.x, fw.y));
  float cover = 2.0 * o.x * (o.z - o.y) / (b.size.x * b.size.y);
  vec3 windowed = mix(mix(c, frame, edge * 0.8), glass, mask);
  c = mix(c, mix(windowed, mix(c, b.kind > 3.5 ? vec3(0.27, 0.42, 0.47) : vec3(0.42, 0.45, 0.45), cover * 0.8), far), upper);
  if (h >= 5.5 && y < b.size.y) {
    float shops = smoothstep(0.10, 0.55, street), g = hsh(vec3(b.cell.x, bid, 0.4)), top = b.size.y;
    float w = b.size.x, inner = bar(b.p.x, w * 0.5 - 0.22, aa.x);
    vec3 front;
    if (g < 0.34) front = vec3(0.62, 0.63, 0.60) * (1.0 + 0.10 * cos(y * 34.0) * near);
    else if (g < 0.78) front = mix(vec3(0.29, 0.32, 0.325), vec3(0.52, 0.49, 0.41), hsh(vec3(b.cell.x, bid, 8.1)) * 0.6) * (0.84 + 0.28 * y / top);
    else front = vec3(0.30, 0.285, 0.255) * (0.88 + 0.22 * y / top);   // 敞開的店面：再暗的話，陰影裡會像一個洞
    front = mix(front, frame, bar(fract(b.p.x / 1.3) * 1.3 - 0.65, 0.03, aa.x) * step(0.34, g) * step(g, 0.78) * near);
    float board = bar(y - (top - 0.42), 0.40, aa.y);
    vec3 paint = signPaint(hsh(vec3(b.cell.x, bid, 3.3)));
    // Unreadable strokes stand in for lettering: no real shop is named.
    float ink = near < 0.01 ? 0.0 : step(0.42, hsh(vec3(floor(b.p.x / 0.42), b.cell.x, bid))) * bar(y - (top - 0.42), 0.19, aa.y) * bar(b.p.x, w * 0.32, aa.x) * bar(fract(b.p.x / 0.42) - 0.5, 0.34, 0.08);
    paint = mix(paint, paint.r + paint.g > 1.3 ? vec3(0.30, 0.16, 0.12) : vec3(0.93, 0.90, 0.82), ink * near * 0.85);
    vec3 shop = mix(c, front, inner * bar(y - (top - 0.9) * 0.5, (top - 0.9) * 0.5, aa.y));
    shop = mix(shop, paint, board * step(hsh(vec3(b.cell.x, bid, 6.1)), 0.72) * inner);
    // Away from a street the ground floor is a plain wall with doors and windows.
    float door = step(0.72, g) * bar(b.p.x, 0.55, aa.x) * bar(y - 1.1, 1.1, aa.y);
    vec3 house = mix(mix(mix(c, frame, edge * 0.8), glass, mask * step(g, 0.72)), vec3(0.36, 0.31, 0.27), door);
    c = mix(house, shop, shops);
  }
  return c;
}`;
