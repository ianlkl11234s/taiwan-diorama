// 水湳洞選煉廠遺址（十三層遺址）。
// 平面位置量自 2024 年正射影像（0.27 m／像素）；高度由兩張實景照片反算相機後求得，再對齊地形。
// 影像與照片都看不清楚的部分標「推估」。座標：u 沿長牆向東、v 朝上坡（南），高度為海拔公尺。
import * as T from 'three';
import { place, turn } from './kit.js';

const angle = -0.18638, origin = [-4.63, 24.57];
const at = turn(...origin, angle);
const ringUV = (ring) => ring.map(([u, v]) => at(u, v));
const boxUV = (u0, u1, v0, v1) => ringUV([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);

// ---------- 量測值 ----------
export const BAYS = 18, HALF = 46.3, BAY = (2 * HALF) / BAYS;
const TOP = 124.6, SILL = TOP - 4.95, BASE = TOP - 12.6, CELL = 6;
// 駁坎由上而下：[牆面 v, 牆頂高, 西端 u, 東端 u]。最上一道有三處斷口（照片可見）。
export const terraces = [
  { v: -20.5, top: 106, runs: [[-47.7, -28.8], [-23.8, 13.9], [18, 36.4], [40.5, 48.5]] },
  { v: -26.5, top: 101.4, runs: [[-46, 47.5]] },
  { v: -33.5, top: 98, runs: [[-47, 48.5]] },
  { v: -44, top: 92.7, runs: [[-47.5, 50]] },
];
// 斜牆：頂線 v＝-51.5，坡角 48 度，西段退後一公尺並隔一道槽。
export const slope = { v: -51.5, top: 88.8, angle: 48, drop: 13.5, runs: [[-36, 48, 0], [-50, -37.6, 1.1]] };
// 山腳的梯田矮牆：[西端, 東端, v, 牆高]。牆高由影子寬度換算。
export const lowWalls = [
  [-50, -17, -73.5, 1.7], [-25, 30, -90, 2.5], [-12, 58, -100, 2.3], [-10, 46, -108.5, 1.8], [-28, 42, -118, 2.2],
  [3, 42, -126, 1.7], [-5, 36, -134.5, 1.8], [0, 24, -157, 1.7],
  [-75, -38, -101, 4.4], [-68, -42, -119.3, 3.8], [-60, -40, -129.5, 1.7], [-78, -32, -170.5, 3], // 最末道西端另有民宅，到此為止
];
// 斜牆下方步道的燈，位置取自影像上的白點。
const pathLamps = [[-54.6, -68.3], [-50.8, -68.1], [-46.9, -68.3], [-41.8, -68], [-37.7, -67.4], [-33.8, -67], [-29.6, -66.3], [-25.2, -66], [-20.5, -66.4], [-15.8, -67.8], [-11.3, -67.9], [-6.9, -67.2], [-1.8, -66.9], [3, -65.4], [8.1, -64.2], [13.2, -63.9], [18.8, -63.4], [24, -62.6], [29.7, -62.1], [33.2, -63.7]];
// 長仁路從長牆與方格框架之間穿過（場景道路資料），平台上補一段路面接起兩端。
const road = [[-5.4, 36], [-8, 25], [-6, 17], [-1, 13.2], [5, 11], [23, 11], [34, 12], [37, 17], [39.4, 28], [41.6, 38]];

// 地形對照點：[u, v, 海拔]。只用來求模型與場景地形的整體高差。
const survey = [[0, -60, 79.1], [20, -50, 85.9], [-20, -40, 91.2], [0, -30, 97.3], [20, -20, 101.9], [-20, -10, 107.9], [20, 30, 124.6], [0, 40, 124.7], [40, -30, 98]];
const SEA = 100.3; // 模型中心的地面海拔

// ---------- 小工具 ----------
const fract = (x) => x - Math.floor(x);
const hash = (a, b = 0) => fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), a = step(0, 1, x - i), b = step(0, 1, y - j);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}
const spread = (n, a, b) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

// 同一材質收成一批三角形。每個頂點帶明暗倍率與夜間受光量，材質數量因此固定。
function sheet() {
  const p = [], c = [], g = [], w = [], parts = {};
  const at1 = (x, i) => (Array.isArray(x) ? x[i] : x);
  return {
    p, c, g, parts,
    wash: null, // 目前這批面的投光座標 (u, 高度, v) → [跨, 離牆腳高度, 是否偏橘]；null 表示不走投光
    // 記下一個構件的頂點範圍，供檢查程式核對。
    part(name, draw) { const from = p.length / 3; draw(); parts[name] = [from, p.length / 3]; },
    // 點為 [u, 高度, v]；k 明暗、glow 夜間受光，可給單值或逐點。
    poly(pts, k = 1, glow = 0) {
      // 平面與斜面一律正面朝上：陰影取樣會沿法線外推，面朝下時受光面會自己遮自己、出現網紋。
      const n = [0, 0, 0];
      pts.forEach((q, i) => { const r = pts[(i + 1) % pts.length]; for (const a of [0, 1, 2]) { const b = (a + 1) % 3, c = (a + 2) % 3; n[a] += (q[b] - r[b]) * (q[c] + r[c]); } });
      const down = n[1] < -0.3 * Math.hypot(...n);
      for (let i = 2; i < pts.length; i++) for (const j of down ? [0, i, i - 1] : [0, i - 1, i]) {
        const [u, y, v] = pts[j], [x, z] = at(u, v), s = at1(k, j);
        p.push(x, y, z); c.push(s, s, s); g.push(at1(glow, j)); w.push(...(this.wash ? this.wash(u, y, v) : [0, -99, 0]));
      }
    },
    geometry() {
      const o = new T.BufferGeometry();
      o.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      o.setAttribute('color', new T.Float32BufferAttribute(c, 3));
      o.setAttribute('glow', new T.Float32BufferAttribute(g, 1));
      o.setAttribute('wash', new T.Float32BufferAttribute(w, 3));
      o.computeVertexNormals();
      return o;
    },
  };
}
// 箱體。y0 可給 [西, 東] 兩端不同的牆腳；glow 為 [牆腳, 牆頂]，只打在朝海面，side 為其餘立面的比例。
function block(m, [u0, u1], y0, y1, [v0, v1], { k = 1, cap = 1.12, glow = 0, side = 0.3, lid = true, back = true } = {}) {
  const [a, b] = Array.isArray(y0) ? y0 : [y0, y0], [g0, g1] = Array.isArray(glow) ? glow : [glow, glow];
  const wall = (p, q, s) => m.poly([[p[0], p[2], p[1]], [q[0], q[2], q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], k, [g0 * s, g0 * s, g1 * s, g1 * s]);
  wall([u1, v0, b], [u0, v0, a], 1);
  wall([u1, v1, b], [u1, v0, b], side);
  wall([u0, v0, a], [u0, v1, a], side);
  if (back) wall([u0, v1, a], [u1, v1, b], 0);
  if (lid) m.poly([[u0, y1, v0], [u0, y1, v1], [u1, y1, v1], [u1, y1, v0]], k * cap, g1 * 0.35);
}
// 草坡：格網起伏，頂點法線平滑。y 回傳高度，或 [u, 高度, v] 讓草垂出牆緣。
function turf(s, color, us, vs, y, k, glow) {
  const g = new T.BufferGeometry(), p = [], c = [], l = [], index = [];
  for (const v of vs) for (const u of us) {
    const h = y(u, v), [a, e, b] = Array.isArray(h) ? h : [u, h, v], [x, z] = at(a, b), t = k(u, v);
    p.push(x, e, z); c.push(t, t, t); l.push(glow(u, v));
  }
  const n = us.length;
  for (let j = 0; j + 1 < vs.length; j++) for (let i = 0; i + 1 < n; i++) {
    const a = j * n + i;
    index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
  }
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
  g.setAttribute('glow', new T.Float32BufferAttribute(l, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  // 三角形一律正面朝上，理由同 sheet().poly。
  if (g.attributes.normal.array.reduce((t, y, i) => (i % 3 === 1 ? t + y : t), 0) < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    g.setIndex(index);
    g.computeVertexNormals();
  }
  return s.mesh(g, color);
}

// 叢的外形都以底圓半徑 1、高 1 為準。顏色只記明暗：根部暗、頂端亮。
function shape(verts, index) {
  const g = new T.BufferGeometry(), pick = (a, b) => new T.Float32BufferAttribute(verts.flatMap((q) => q.slice(a, b)), b - a);
  g.setAttribute('position', pick(0, 3)); g.setAttribute('normal', pick(3, 6));
  g.setAttribute('color', new T.Float32BufferAttribute(verts.flatMap((q) => [q[6], q[6], q[6]]), 3));
  return g.setIndex(index);
}
// 矮灌叢：一大三小的圓丘擠在一起（63 面）。
function shrubShape() {
  const p = [], index = [];
  [[0, 0.05, 0.72, 1.12], [0.5, 0.3, 0.56, 0.8], [-0.52, 0.22, 0.54, 0.7], [0.02, -0.52, 0.52, 0.62]].forEach(([cx, cz, r, h], n) => {
    const from = p.length, m = n ? 5 : 6;
    for (const [w, y, k] of [[1, -0.1, 0.42], [0.9, 0.56, 0.88]]) for (let j = 0; j < m; j++) {
      const t = (j * 2 * Math.PI) / m + n + y, e = r * w * (0.84 + 0.36 * hash(j + n * 7, w)), l = Math.hypot(1, 0.35 + y);
      p.push([cx + e * Math.cos(t), h * y * (0.85 + 0.35 * hash(n, j)), cz + e * Math.sin(t), Math.cos(t) / l, (0.35 + y) / l, Math.sin(t) / l, k]);
    }
    p.push([cx, h * 0.88, cz, 0, 1, 0, 1.04]);
    for (let j = 0; j < m; j++) { const a = from + j, b = from + ((j + 1) % m); index.push(a, a + m, b, b, a + m, b + m, a + m, from + 2 * m, b + m); }
  });
  return shape(p, index);
}
// 芒草叢：二十片由內往外散開的細葉，中間直立、外圈彎垂（40 面）。
function reedShape() {
  const p = [], index = [];
  for (let i = 0; i < 20; i++) {
    const q = (i + 0.5) / 20, t = i * 2.4 + 0.5 * hash(i, 1), [c, d] = [Math.cos(t), Math.sin(t)], root = 0.5 * Math.sqrt(q), lean = 0.08 + 0.52 * q + 0.14 * hash(i, 2), tall = 1.04 - 0.42 * q * q - 0.16 * hash(i, 3), w = 0.1 + 0.05 * hash(i, 4), from = p.length;
    const dot = (out, y, side, k) => p.push([c * out - d * side, y, d * out + c * side, c * 0.4 * q, 0.92, d * 0.4 * q, k]);
    dot(root, -0.08, 0, 0.45); dot(root + lean * 0.45, tall * 0.6, -w, 0.78 + 0.14 * hash(i, 5)); dot(root + lean * 0.45, tall * 0.6, w, 0.78 + 0.14 * hash(i, 6)); dot(root + lean, tall, 0, 1.04);
    index.push(from, from + 1, from + 2, from + 1, from + 3, from + 2);
  }
  return shape(p, index);
}

// 尖拱輪廓：寬 w、起拱高 h、拱高 r，由左下繞到右下。
function arch(w, h, r, n = 5) {
  const R = (r * r + (w * w) / 4) / w, c = R - w / 2, end = Math.acos(c / R), out = [[-w / 2, 0]];
  for (let i = 0; i <= n; i++) { const t = (end * i) / n; out.push([c - R * Math.cos(t), h + R * Math.sin(t)]); }
  for (let i = n - 1; i >= 0; i--) { const t = (end * i) / n; out.push([R * Math.cos(t) - c, h + R * Math.sin(t)]); }
  out.push([w / 2, 0]);
  return out;
}
const upper = arch(2.3, 1.15, 1.45), lower = arch(1.85, 1.05, 1.2);

// 夜間投光：一跨一盞，燈在牆腳往上照。s 是以跨為單位的沿牆位置，h 是離牆腳的高度（公尺）。
// 牆腳最亮，六公尺高剩兩成；光束往上散開，跨與跨之間有明暗，各盞亮度也略有不同。著色器用同一組數字。
const PITCH = 5.15;
export function pool(s, h) {
  const w = 1.05 + 0.34 * h;
  let t = 0;
  for (const k of [-1, 0, 1]) { const b = Math.floor(s) + k, d = (s - b - 0.5) * PITCH; t += (0.66 + 0.5 * hash(b, 7)) * Math.exp((-d * d) / (2 * w * w)); }
  return (t * (0.09 + 0.91 * Math.exp(-h / 2.3))) / (1 + 0.04 * h);
}

// ---------- 材質：雨水痕、模板線與夜間洗光，全部由座標算出，不用貼圖 ----------
const stone = 0xa09a8a, leaf = 0x7c8a60, rust = 0x8a5f4a, amber = 0xffdb92, gold = 0xffaa24, dusk = 0xffeda0;
function weather(mat, kind, night) {
  mat.vertexColors = true;
  if (night) mat.emissive.set(kind === 'leaf' ? dusk : gold);
  mat.customProgramCacheKey = () => 'smelter-' + kind;
  mat.onBeforeCompile = (s) => {
    // 掛載端會在 main 開頭用 position 算裁切範圍；叢是 InstancedMesh，要先換成各叢自己的位置，邊緣才切得對。
    const stony = kind !== 'leaf';
    s.vertexShader = `${stony ? 'attribute vec3 wash;\nvarying vec3 vWash;\n' : 'varying vec2 vLit;\n'}attribute float glow;
varying float vGlow;
varying vec3 vSite;
varying float vClump;
#ifdef USE_INSTANCING
vec3 sitePlace(){ return (instanceMatrix*vec4(position,1.)).xyz; }
#endif
` + s.vertexShader.replace('void main() {', `#ifdef USE_INSTANCING
#define position sitePlace()
#endif
void main() {
#ifdef USE_INSTANCING
#undef position
#endif
`).replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vGlow=glow; vSite=sitePlace(); vClump=1.;
#else
vGlow=glow; vSite=position; vClump=0.;
#endif
${stony ? 'vWash=wash;' : `// 叢的哪一側朝牆（上坡方向），以及離葉尖多近。
#ifdef USE_INSTANCING
{ mat3 m=mat3(instanceMatrix); vec2 hill=vec2(-.1853,.98268);
 vec3 n=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
 vLit=vec2(.55*dot((m*vec3(position.x,0.,position.z)).xz,hill)/length(m[0])+.45*dot(n.xz,hill),color.r); }
#else
vLit=vec2(0.);
#endif`}
`);
    s.fragmentShader = `${stony ? `varying vec3 vWash;
float siteHash(vec2 p);
float sitePool(){
 if(vWash.y<-50.) return 1.;
 float h=max(vWash.y,0.), w=1.05+.34*h, t=0.;
 for(int k=-1;k<=1;k++){ float b=floor(vWash.x)+float(k), d=(vWash.x-b-.5)*${PITCH}; t+=(.66+.5*siteHash(vec2(b,7.)))*exp(-d*d/(2.*w*w)); }
 return t*(.09+.91*exp(-h/2.3))/(1.+.04*h);
}
` : 'varying vec2 vLit;\nvec3 siteLeaf=vec3(1.);\n'}varying float vGlow;
varying vec3 vSite;
varying float vClump;
float siteWear=1.;
float siteHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float siteNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(siteHash(i),siteHash(i+vec2(1.,0.)),f.x),mix(siteHash(i+vec2(0.,1.)),siteHash(i+vec2(1.,1.)),f.x),f.y); }
` + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n{' + (kind === 'leaf' ? `
 vec2 q=vSite.xz;
 float px=length(fwidth(q)), near=1.-smoothstep(.35,1.6,px), fine=1.-smoothstep(.1,.5,px);
 siteWear=min(1.12,.76+.44*siteNoise(q*.55)+near*.46*(siteNoise(q*2.3+vSite.y*.9)-.5)+fine*.34*(siteNoise(q*6.5+vSite.y*2.)-.5));
 // 只有綠色主題才混入枯黃與墨綠，單色主題維持單色。
 float green=step(diffuse.r,diffuse.g)*step(diffuse.b,diffuse.g)*smoothstep(.3,.5,(diffuse.g-diffuse.b)/max(diffuse.g,.001));
 float tip=vClump*smoothstep(.93,1.03,vLit.y), dry=clamp(siteNoise(q*.21+40.)*.75+siteNoise(q*1.3)*.5-.12+.3*tip,0.,1.);
 diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.86,.93,.9),vec3(1.16,1.02,.84),dry),green);
 // 夜裡（emissive 亮起時）草的底色壓暗，只留受光處。
 siteLeaf=diffuseColor.rgb*siteWear;
 diffuseColor.rgb*=1.-.5*clamp(emissive.r*1.8,0.,1.);` : `
 vec3 n=normalize(cross(dFdx(vSite),dFdy(vSite)));
 vec2 along=vec2(.98268,.1853);
 float u=dot(vSite.xz,along), v=dot(vSite.xz,vec2(-.1853,.98268));
 float s=abs(dot(n.xz,along))>.6 ? v : u;
 float up=abs(n.y), wall=1.-smoothstep(.8,.92,up), tilt=step(.4,up);
 float px=length(fwidth(vec2(s,vSite.y)));
 float mid=1.-smoothstep(.5,2.2,px), near=1.-smoothstep(.16,.62,px);
 // 大小兩層污斑為主，水痕斷續，避免整面直條像木板。
 siteWear=.79+.26*siteNoise(vec2(s*.16,vSite.y*.2))+mid*.22*(siteNoise(vec2(s*.5+11.,vSite.y*.62+3.))-.2);
 float streak=siteNoise(vec2(s*.95,vSite.y*.12+7.))*(.5+.75*siteNoise(vec2(s*.31,vSite.y*.42+19.)));
 float drip=siteNoise(vec2(s*3.3,vSite.y*.24+31.));
 siteWear*=1.-wall*mid*(1.-.6*tilt)*(.34*smoothstep(.44,.8,streak)+.12*smoothstep(.62,.9,drip));
 siteWear*=1.+near*.16*(siteNoise(vec2(s,vSite.y)*2.9)-.5);
 // 模板線：每 0.92 m 一道，斜牆較明顯，各層深淺略有不同。
 float row=vSite.y/.92, lift=abs(fract(row)-.5);
 siteWear*=1.+wall*mid*(.05+.03*tilt)*(siteHash(vec2(floor(row),3.))*2.-1.);
 siteWear*=1.-wall*near*(.1+.24*tilt)*smoothstep(.42,.49,lift);
 float panel=abs(fract(s/4.9)-.5);
 siteWear*=1.-wall*mid*tilt*.08*smoothstep(.476,.494,panel);`) + `
 diffuseColor.rgb*=siteWear;
}`)
      // 細葉兩面都用朝上的法線，背面才不會發黑。
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif(vClump>.5) normal=normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
 totalEmissiveRadiance*=vGlow*${stony ? 'siteWear*siteWear*sitePool()*mix(vec3(1.),vec3(1.,.68,.42),vWash.z)' : '1.2*siteLeaf*(vClump>.5 ? min(1.,smoothstep(-.1,.6,vLit.x)+.75*smoothstep(.89,1.03,vLit.y)) : .75)'};`);
  };
  return mat;
}

// ---------- 建模 ----------
function smelter(s, night, ground) {
  const raw = (u, v) => ground(...at(u, v));
  const lift = survey.reduce((t, [u, v, h]) => t + raw(u, v) - (h - SEA), 0) / survey.length;
  const Y = (e) => e - SEA + lift;            // 海拔 → 模型高度
  const G = raw;
  const foot = (u, v, d = 1.6) => Math.min(G(u, v), G(u, v - 0.8)) - d;
  const con = sheet(), iron = sheet(), lamp = sheet();
  const bulb = (u, y, v, r = 0.3) => block(lamp, [u - r, u + r], y - r, y + r, [v - r, v + r]);

  // 沿 u 走的牆：牆腳逐段貼地；含壁柱、壓頂與兩端收頭。
  function run(u0, u1, v, top, { thick = 0.6, rib = 2.6, glow = [0.6, 0.34], ribs = true, back = 0, k = 1, cope = 0.32 } = {}) {
    const n = Math.max(2, Math.round((u1 - u0) / rib)), us = spread(n, u0, u1), feet = us.map((u) => foot(u, v));
    for (let i = 0; i < n; i++) {
      const patch = 0.72 + 0.5 * noise(us[i] * 0.13 + v, 3.7), g = glow.map((x) => x * patch);
      block(con, [us[i], us[i + 1]], [feet[i], feet[i + 1]], top, [v, v + thick], { k, glow: g, back: false });
      if (ribs) block(con, [us[i] - 0.16, us[i] + 0.16], feet[i], top - 0.2, [v - 0.17, v], { k: k * 1.06, glow: g, lid: false, back: false });
    }
    if (cope) block(con, [u0 - 0.1, u1 + 0.1], top - cope, top + 0.06, [v - 0.24, v + 0.3], { k: k * 0.98, cap: 0.92, glow: glow[1] * 0.8 });
    if (back) for (const [u, q] of [[u0, 1], [u1, -1]]) {
      const w = q > 0 ? [u - 0.03, u + thick] : [u - thick, u + 0.03];
      block(con, w, Math.min(foot(u, v), foot(u, v + back / 2)), top - 0.03, [v + 0.05, v + back], { k: k * 0.96, glow: glow[1] * 0.3, side: 1 });
    }
  }

  // 1. 長牆：18 開間、上下兩排尖拱，洞後是六公尺深的料槽。
  con.part('wall', () => {
    const yt = Y(TOP), ys = Y(SILL), yb = Y(BASE);
    const panel = new T.Shape([[0, yb], [BAY, yb], [BAY, yt], [0, yt]].map((q) => new T.Vector2(...q)));
    const open = (shape, y) => shape.map(([x, h]) => [BAY / 2 + x, y + h]);
    const holes = [open(upper, ys), open(lower, yb + 0.02)];
    panel.holes = holes.map((h) => new T.Path(h.map((q) => new T.Vector2(...q))));
    const flat = new T.ShapeGeometry(panel), fp = flat.attributes.position, fi = flat.index;
    const foot0 = (u, y) => [(u + HALF) / BAY, y - yb, 0], inner = () => [0, -99, 1];   // 洞內透出較暗的橘光
    con.wash = foot0;
    for (let b = 0; b < BAYS; b++) {
      const u0 = -HALF + b * BAY, east = b === BAYS - 1;
      for (let i = 0; i < fi.count; i += 3) {
        const tri = [0, 1, 2].map((j) => { const q = fi.getX(i + j); return [u0 + fp.getX(q), fp.getY(q), 0]; });
        con.poly(tri, 1, 1);
      }
      holes.forEach((hole, row) => {
        // 洞壁厚 0.8 m；下排是淺龕，最東的上排拱被磚封住（照片）。
        const buried = row && G(u0 + BAY / 2, 1.4) > yb - 0.2, deep = buried ? 0.55 : row ? 2.2 : east ? 0.45 : 0.8, seal = row || east;
        for (let i = 0; i + 1 < hole.length; i++) {
          const [a, b2] = [hole[i], hole[i + 1]];
          con.poly([[u0 + a[0], a[1], 0], [u0 + b2[0], b2[1], 0], [u0 + b2[0], b2[1], deep], [u0 + a[0], a[1], deep]], [0.72, 0.72, 0.2, 0.2], [0.5, 0.5, 0.1, 0.1]);
        }
        const [l, r] = [hole[0], hole.at(-1)];
        con.poly([[u0 + l[0], l[1], 0], [u0 + r[0], r[1], 0], [u0 + r[0], r[1], deep], [u0 + l[0], l[1], deep]], [0.7, 0.7, 0.2, 0.2], 0);
        con.wash = inner;
        if (seal) con.poly(hole.map(([x, y]) => [u0 + x, y, deep]), east && !row ? 0.42 : 0.07, hole.map(([, y]) => 0.2 - 0.05 * (y - hole[0][1])));
        con.wash = foot0;
        // 拱圈線腳。
        const outer = arch(row ? 2.45 : 2.95, row ? 1.05 : 1.15, row ? 1.55 : 1.83).map(([x, y]) => [BAY / 2 + x, (row ? yb : ys) + y]);
        for (let i = 0; i + 1 < hole.length; i++) {
          const [a, b2, c, d] = [hole[i], hole[i + 1], outer[i + 1], outer[i]].map(([x, y]) => [u0 + x, y]);
          con.poly([[...a, -0.2], [...b2, -0.2], [...c, -0.2], [...d, -0.2]], 1.16, 1.1);
          con.poly([[...d, -0.2], [...c, -0.2], [...c, 0], [...d, 0]], 0.8, 0.5);
          con.poly([[...a, -0.2], [...b2, -0.2], [...b2, 0], [...a, 0]], 0.7, 0.4);
        }
      });
    }
    flat.dispose();
    // 壁柱、窗台線與壓頂。
    for (let i = 0; i <= BAYS; i++) {
      const u = -HALF + i * BAY;
      block(con, [u - 0.2, u + 0.2], yb, yt - 0.45, [-0.26, 0.05], { k: 1.08, glow: 1.05, side: 0.8, back: false });
      // 窗台下的殘存牛腿，東半較完整（照片）。
      const stub = [0, 0.5, 0.5, 0.55, 0.5, 0.6, 0.6, 1, 1, 1, 1, 0, 0.6, 0.6, 0, 1, 1, 0.3, 0][i];
      if (stub) block(con, [u - 0.52 * stub, u + 0.52 * stub], ys - 0.45 - 1.45 * stub, ys - 0.4, [-0.62, 0], { k: 0.4, glow: 0.7 });
    }
    block(con, [-HALF, HALF], ys - 0.24, ys - 0.02, [-0.34, 0], { k: 1.1, glow: 1.1, back: false });
    block(con, [-HALF, HALF], ys - 0.42, ys - 0.24, [-0.05, 0], { k: 0.35, back: false, lid: false });
    for (let i = 0; i < BAYS; i++) {
      const h = yt + (hash(i, 5) - 0.6) * 0.16;
      block(con, [-HALF + i * BAY - (i ? 0 : 0.2), -HALF + (i + 1) * BAY + (i === BAYS - 1 ? 0.2 : 0)], yt - 0.45, h, [-0.3, 0.45], { k: 1.1, cap: 1.25, glow: 1 });
    }
    con.wash = inner;
    // 料槽隔牆與後牆。由上往下看是一排方格，內壁往下漸暗。
    const pit = Y(TOP - 7.4);
    for (let i = 0; i <= BAYS; i++) {
      const u = -HALF + i * BAY, w = i % BAYS ? 0.2 : 0.35, end = i === 0 || i === BAYS;
      const lo = end ? Math.min(foot(u, 0), foot(u, CELL)) : pit;
      for (const q of [-1, 1]) {
        const outside = end && q === (i ? 1 : -1);
        con.poly([[u + q * w, lo, 0.4], [u + q * w, lo, CELL], [u + q * w, yt, CELL], [u + q * w, yt, 0.4]], outside ? 0.98 : [0.08, 0.08, 0.5, 0.5], outside ? 0.03 : [0.1, 0.06, 0, 0]);
      }
      con.poly([[u - w, yt, 0.4], [u - w, yt, CELL], [u + w, yt, CELL], [u + w, yt, 0.4]], 1.2);
    }
    con.poly([[-HALF, pit, 0.8], [HALF, pit, 0.8], [HALF, pit, CELL], [-HALF, pit, CELL]], 0.07);
    con.poly([[-HALF, pit, CELL - 0.05], [HALF, pit, CELL - 0.05], [HALF, yt, CELL - 0.05], [-HALF, yt, CELL - 0.05]], [0.05, 0.05, 0.34, 0.34], [0.34, 0.34, 0, 0]);
    con.poly([[-HALF, yb, 0.82], [HALF, yb, 0.82], [HALF, ys, 0.82], [-HALF, ys, 0.82]], 0.08);
    for (let i = 0; i < BAYS; i++) {
      const [a, b] = [-HALF + i * BAY, -HALF + (i + 1) * BAY];
      block(con, [a, b], [Math.min(G(a, CELL), G(a, 8)) - 1.6, Math.min(G(b, CELL), G(b, 8)) - 1.6], yt - 0.1, [CELL + 0.05, CELL + 0.45], { cap: 1 });
    }
    // 牆腳的大基座，頂面在下排拱洞底。燈與長牆錯開半跨。
    const ledgeFoot = (u) => Math.max(G(u, -2.5), Y(terraces[0].top));
    con.wash = (u, y, v) => (v > -2.1 && y > yb - 0.1 ? foot0(u, y) : [(u + HALF) / BAY + 0.5, y - ledgeFoot(u), 0]);
    const us = spread(20, -49, 50.5);
    for (let i = 0; i < 20; i++) {
      const g = 0.5 + 0.5 * noise(us[i] * 0.2, 9);
      block(con, [us[i], us[i + 1]], [foot(us[i], -2.2), foot(us[i + 1], -2.2)], yb, [-2.2, 0.1], { k: 0.9, glow: 0.55 + 0.3 * g, back: i === 0 || i === 19 });
    }
    con.wash = null;
    // 東側折牆：沿山坡往上，中間向東錯開 1.9 m（兩張照片）。
    for (const [u, v0, v1] of [[HALF, 0.5, 8.3], [48.2, 8.3, 15], [48.2, 15, 22]]) {
      const lo = Math.min(foot(u + 1, v0), foot(u + 1, v1));
      block(con, [u - 0.7, u + 0.1], lo, yt + 0.25, [v0, v1], { k: 0.94, glow: [0.05, 0.02], side: 1, back: false });
    }
    block(con, [HALF, 48.3], foot(47.5, 8.1), yt + 0.25, [8.1, 8.8], { glow: [0.5, 0.1], back: false });
  });

  // 2. 長牆後方的方格框架：無屋頂，5.3 m 一格的梁，外圍是帶壁柱的牆板。
  const FRAME = { u0: 5.7, u1: 30.1, v0: 16.5, v1: 42.3 };
  con.part('frame', () => {
    const { u0, u1, v0, v1 } = FRAME, lo = Y(TOP) - 0.5, hi = Y(TOP + 10.3), us = [u0, 9.6, 13.7, 17.6, 21.6, 25.6, u1], vs = [v0, 21.8, 26.8, 31.7, 37, v1];
    const base = Math.min(foot(u0, v0), foot(u1, v0), foot(u0, v1), foot(u1, v1));
    const face = (n, p, inward, seg) => {
      // p(t, y, d)：沿牆 t、向內 d。牆板內縮，壁柱與上緣橫帶外凸。
      const g = 0.016;
      for (let i = 0; i + 1 < seg.length; i++) {
        const [a, b] = [seg[i], seg[i + 1]], top = hi - (n === 'n' && i === 0 ? 0.55 : 0);
        con.poly([p(a, base, 0.3), p(b, base, 0.3), p(b, hi - 1.5, 0.3), p(a, hi - 1.5, 0.3)], 0.88, [g * 2, g * 2, g, g]);
        con.poly([p(a, hi - 1.5, 0.3), p(b, hi - 1.5, 0.3), p(b, hi - 1.5, 0), p(a, hi - 1.5, 0)], 0.5);
        con.poly([p(a, hi - 1.5, 0), p(b, hi - 1.5, 0), p(b, top, 0), p(a, top, 0)], 1.02, g);
        con.poly([p(a, top, 0), p(b, top, 0), p(b, top, 0.5), p(a, top, 0.5)], 1.25);
        con.poly([p(a, lo, 0.5), p(b, lo, 0.5), p(b, top, 0.5), p(a, top, 0.5)], [0.12, 0.12, 0.6, 0.6]);
      }
      for (const t of seg) {
        const [a, b] = [t - 0.3, t + 0.3];
        con.poly([p(a, base, -0.08), p(b, base, -0.08), p(b, hi - 0.9, -0.08), p(a, hi - 0.9, -0.08)], 1.05, g);
        for (const q of [a, b]) con.poly([p(q, base, -0.08), p(q, base, 0.3), p(q, hi - 0.9, 0.3), p(q, hi - 0.9, -0.08)], 0.8, g);
      }
    };
    face('n', (t, y, d) => [t, y, v0 + d], 1, us);
    face('s', (t, y, d) => [t, y, v1 - d], -1, us);
    face('e', (t, y, d) => [u1 - d, y, t], -1, vs);
    face('w', (t, y, d) => [u0 + d, y, t], 1, vs);
    con.poly([[u0, lo + 0.1, v0], [u1, lo + 0.1, v0], [u1, lo + 0.1, v1], [u0, lo + 0.1, v1]], 0.13);
    // 梁格。南端兩格只剩縱梁（影像）。
    for (const u of us.slice(1, -1)) block(con, [u - 0.28, u + 0.28], hi - 1, hi - 0.05, [v0 + 0.5, v1 - 0.5], { k: 0.72, cap: 1.75 });
    for (const v of vs.slice(1, 4)) block(con, [u0 + 0.5, u1 - 0.5], hi - 1, hi - 0.05, [v - 0.28, v + 0.28], { k: 0.72, cap: 1.75 });
    for (const u of us.slice(1, -1)) for (const v of vs.slice(1, 4)) block(con, [u - 0.3, u + 0.3], lo, hi - 1, [v - 0.3, v + 0.3], { k: 0.42, lid: false });
  });

  // 3. 駁坎平台。
  // 每道牆的燈在牆腳平台上，各層錯開位置。
  const phase = (i) => 0.37 * (i + 1);
  const washAt = (i) => { const floor = Y((terraces[i + 1] || slope).top); return (u, y) => [u / PITCH + phase(i), y - floor, 0]; };
  con.part('terraces', () => { terraces.forEach(({ v, top, runs }, i) => runs.forEach(([u0, u1]) => {
    con.wash = washAt(i);
    run(u0, u1, v, Y(top), { back: i ? 5.5 : 3, glow: [0.95, 0.95] });
    if (v === -44) for (const u of [-31, 27.5]) block(con, [u - 0.55, u + 0.55], G(u, v), Y(top) - 1.5, [v - 0.2, v], { k: 0.12 });
  })); });
  con.wash = washAt(0);
  // 最上層的斜撐殘塊：影像上三到四片一組，照片可見往下斜。
  for (const u of [-34.4, -32.3, -30, -27.8, -16.7, -14.9, -13.1, 0.9, 3.3, 5.6, 7, 15.2, 17, 45.4, 46.9]) {
    const y = Y(106.2), [a, b] = [u - 0.24, u + 0.24], lo = Math.min(foot(u, -23.6), y - 4);
    const side = [[-18.2, y], [-20.2, y], [-23.9, y - 4.3], [-23.9, lo], [-18.2, lo]];
    for (const w of [a, b]) con.poly(side.map(([v, h]) => [w, h, v]), 0.92, 0.7);
    con.poly([[a, y, -18.2], [b, y, -18.2], [b, y, -20.2], [a, y, -20.2]], 1.35, 0.2);
    con.poly([[a, y, -20.2], [b, y, -20.2], [b, y - 4.3, -23.9], [a, y - 4.3, -23.9]], 1.25, 1);
  }
  con.wash = null;

  // 4. 斜牆：橫貫全寬的混凝土坡面，模板線由材質畫出。
  const rad = (slope.angle * Math.PI) / 180, dv = Math.cos(rad) * slope.drop, dy = Math.sin(rad) * slope.drop;
  // 斜牆沒入地面的位置（0 為牆頂、1 為牆底），燈就在這條線上；坡面長，衰減放慢一倍。
  const toes = Array.from({ length: 105 }, (_, i) => { for (let t = 0.3; t < 1; t += 0.03) if (Y(slope.top) - dy * t < G(i - 52, slope.v - dv * t)) return t; return 1; });
  const toe = (u) => { const q = clamp(u + 52, 0, 103.99), i = Math.floor(q); return toes[i] + (toes[i + 1] - toes[i]) * (q - i); };
  con.part('slope', () => {
    con.wash = (u, y, v) => [u / PITCH + 0.2, Math.max(0, toe(u) - (slope.v - v) / dv) * slope.drop * 0.5, 0];
    for (const [u0, u1, set] of slope.runs) {
      const top = Y(slope.top) - set * 0.3, v = slope.v + set, n = Math.round((u1 - u0) / 3), us = spread(n, u0, u1), ts = [0, 0.12, 0.3, 0.55, 0.8, 1];
      const q = (u, t) => [u, top - dy * t, v - dv * t];
      for (let i = 0; i < n; i++) for (let j = 0; j + 1 < ts.length; j++) {
        const [a, b, c, d] = [[us[i], ts[j]], [us[i + 1], ts[j]], [us[i + 1], ts[j + 1]], [us[i], ts[j + 1]]];
        con.poly([a, d, c, b].map(([u, t]) => q(u, t)), [a, d, c, b].map(([u, t]) => 1.02 - 0.2 * t + 0.12 * (noise(u * 0.21, t * 3) - 0.5)), 0.9);
      }
      // 端牆與頂緣。
      for (const u of [u0, u1]) con.poly([q(u, 0), q(u, 1), [u, top - dy, v + 1.6], [u, top, v + 1.6]], 0.86, 0.12);
      block(con, [u0, u1], top - 0.5, top + 0.12, [v - 0.12, v + 0.7], { k: 1.08, cap: 1.1, glow: 0.8 });
    }
    con.wash = null;
    // 兩段之間的凹槽與東端墩座（照片）。
    con.poly([[-37.6, Y(slope.top) - 0.4, slope.v + 1.5], [-36, Y(slope.top) - 0.4, slope.v + 1.5], [-36, Y(slope.top) - dy, slope.v - dv + 1.5], [-37.6, Y(slope.top) - dy, slope.v - dv + 1.5]], 0.3);
    block(con, [48, 51.5], foot(50, -51), Y(slope.top) + 0.5, [-51.2, -45.5], { glow: [0.1, 0.03] });
  });

  // 5. 山腳矮牆：逐段貼地，牆頂留草。
  const benches = [];
  con.part('lowWalls', () => { for (const [u0, u1, v, h] of lowWalls) {
    const n = Math.max(1, Math.round((u1 - u0) / 11)), us = spread(n, u0, u1);
    for (let i = 0; i < n; i++) {
      const [a, b] = [us[i], us[i + 1]], top = Math.max(G(a, v), G((a + b) / 2, v), G(b, v)) + h * 0.86;
      run(a, b, v, top, { rib: 3.7, glow: [0.03, 0.015], cope: 0.26, thick: 0.5, back: 2.4, k: 0.86 });
      benches.push([a, b, v, top]);
    }
  } });
  // 步道矮緣與燈。
  for (let i = 0; i + 1 < pathLamps.length; i++) {
    const [[a, va], [b, vb]] = [pathLamps[i], pathLamps[i + 1]], v = (va + vb) / 2, y = Math.max(G(a, v), G(b, v)) + 0.45;
    block(con, [a, b], y - 1.6, y, [v - 0.2, v + 0.2], { glow: 0.5 });
  }
  for (const [u, v] of pathLamps) bulb(u, G(u, v) + 0.95, v, 0.2);

  con.part('west', () => west({ con, iron, block, foot, G, Y }));

  // ---------- 草 ----------
  function bench(v) {
    if (v > -2.2) return -Infinity;
    for (const w of terraces) if (v > w.v) return Y(w.top);
    return v > slope.v ? Y(slope.top) : -Infinity;
  }
  // 草面只有牆腳前受光：一公尺半外快速變暗，2.2 公尺外全暗。
  const feet = [[0, 0], [-2.2, 0.5], ...terraces.map((w, i) => [w.v, phase(i)])];
  const glowOn = (u, v) => {
    if (u < -48 || u > 48.8) return 0;
    let t = 0;
    for (const [w, k] of [...feet, [slope.v - dv * toe(u), 0.2]]) { const d = w - v; if (d > -0.01 && d < 2.2) t = Math.max(t, (1 - step(0.4, 2.2, d)) * pool(u / PITCH + k, Math.max(0, d) * 0.8)); }
    return 0.55 * t;
  };
  // 垂草掛在牆頂，離牆腳的燈三、四公尺。
  const hung = (i) => (u) => 0.5 * pool(u / PITCH + (i < terraces.length ? phase(i) : 0.2), i < terraces.length ? 3.6 : 5);
  const clump = (u, v, big = 1) => (0.12 + 1.1 * noise(u * 0.36, v * 0.42) ** 1.5 + 0.5 * noise(u * 1.1, v * 1.2)) * big;
  const shade = (u, v) => 0.6 + 0.32 * Math.min(1.25, clump(u, v));   // 草叢低處暗、頂端亮
  const meshes = [];
  // 牆緣垂草：每 0.5 公尺一束、長短不齊的草簾，成段出現，其餘露出混凝土壓頂。
  const fringe = (u0, u1, v, topAt, drop, keep, glow) => meshes.push(turf(s, leaf, spread(Math.round((u1 - u0) / 0.5), u0, u1), [v + 0.4, v + 0.02, v - 0.3, v - 0.36], (u, w) => {
    const m = step(1 - keep, 1.22 - keep, 0.7 * noise(u * 0.19, v * 1.7) + 0.3 * noise(u * 0.8, v)), t = topAt(u), long = drop * m * (0.25 + 0.75 * noise(u * 0.43, v + 4)) * (0.55 + 0.7 * hash(u, v));
    if (w > v + 0.1) return t + 0.05 + 0.22 * m;
    if (w > v - 0.1) return t - 0.06 + 0.32 * m;
    return w > v - 0.33 ? [u, t - 0.12 + 0.2 * m - 0.3 * long, v + 0.12 - 0.44 * m] : [u, t - 0.14 - long, v + 0.1 - 0.46 * m];
  }, (u, w) => (w > v - 0.1 ? 0.95 : w > v - 0.33 ? 0.84 : 0.56) * (0.85 + 0.2 * hash(u, 5)), glow));
  // 各層平台。
  const fronts = [...terraces.map((w) => [w.v, Y(w.top), 1.7]), [slope.v, Y(slope.top), 0.25]];
  const ENDS = [-46.8, 48.6], beyond = (u) => Math.max(ENDS[0] - u, u - ENDS[1], 0), corner = (i) => (i ? 5 : 2.6);
  // 端部草坡往外伸的距離：落差越大伸得越遠，靠近上一道牆處收窄。
  const spill = (i, u, v) => {
    const fall = fronts[i][1] - G(u < 0 ? ENDS[0] - 3.8 : ENDS[1] + 3.8, v), hi = i ? fronts[i - 1][0] : -2.3;
    return 3.8 * (1 + 1.2 * clamp((fall - 3) / 6, 0, 1)) * (0.4 + 0.6 * step(hi, hi - 2, v));
  };
  fronts.forEach(([lo, flat, drop], i) => {
    const hi = i ? fronts[i - 1][0] : -2.3, n = Math.max(3, Math.round((hi - lo - 0.7) / 1.25)), big = i ? 0.95 : 1.45;
    const runs = i < terraces.length ? terraces[i].runs : slope.runs.map(([a, b]) => [a, b]);
    for (const [a, b] of runs) fringe(a, b, lo, () => flat, drop, 0.62, hung(i));
    const lay = (u, v) => {
      if (v < lo + 0.3) return flat + 0.1 + 0.3 * clump(u, v);
      const rear = i ? step(hi, hi - 0.9, v) : 1;
      return Math.max(flat + 0.12 + clump(u, v, big) * (0.45 + 0.55 * rear), G(u, v) + 0.2 + clump(u, v, big * 0.8));
    };
    // 轉角牆後面，平台兩端順著山坡落到地面，草皮才不會像薄片懸著。
    meshes.push(turf(s, leaf, [ENDS[0] - 3.8, ENDS[0] - 1.4, ...spread(72, ...ENDS), ENDS[1] + 1.4, ENDS[1] + 3.8], [hi, hi - 0.6, ...spread(n, hi, lo + 0.75).slice(1), lo + 0.28], (u, v) => {
      const out = beyond(u);
      if (!out) return lay(u, v);
      const e = u < 0 ? ENDS[0] : ENDS[1], y = lay(e, v);
      if (v < lo + corner(i)) return [e, y, v];
      // 靠近轉角牆時收攏成圓角，正面才不會留下一道看得到背面的開口。
      const x = e + ((u - e) / 3.8) * spill(i, u, v) * step(lo + corner(i) - 0.4, lo + corner(i) + 3.6, v), g = G(x, v);
      return [x, out > 2 ? g - 0.5 : Math.max(g + 0.15, y + (g - y) * 0.4), v];
    }, shade, glowOn));
  });
  // 最上層斷口：土石坡接到下一層平台。
  const [first] = terraces;
  const ramp = (v) => { const hi = Y(first.top) + 0.25, lo = Y(terraces[1].top) + 0.4; return hi + (lo - hi) * step(first.v + 0.7, first.v - 4.4, v); };
  first.runs.slice(1).forEach(([b], i) => {
    const a = first.runs[i][1];
    meshes.push(turf(s, leaf, spread(4, a + 0.1, b - 0.1), spread(5, first.v + 0.9, first.v - 4.6), (u, v) => ramp(v) + clump(u, v, 0.55) - 0.3, shade, glowOn));
  });
  // 中段草坡蓋上大基座，遮住下排拱洞的下半（照片）。
  meshes.push(turf(s, leaf, spread(34, -45, 14), [0.3, -0.7, -1.6, -2.5], (u, v) => {
    const g = G(u, v), t = step(-0.5, 0.4, g - Y(BASE));
    const y = Math.max(g + 0.18, Y(BASE) - 0.5) + clump(u, v, 0.55) * t;
    return v < -2 ? [u, y, -2 - 0.5 * t] : y;   // 地面不夠高的地方，前緣縮回基座裡
  }, shade, glowOn));

  // 長牆與方格框架之間的平台：路面穿過，其餘長草，四周順回山坡。
  const roadGap = (u, v) => {
    let d = Infinity;
    for (let i = 0; i + 1 < road.length; i++) {
      const [[a, b], [c, e]] = [road[i], road[i + 1]], t = clamp(((u - a) * (c - a) + (v - b) * (e - b)) / ((c - a) ** 2 + (e - b) ** 2), 0, 1);
      d = Math.min(d, Math.hypot(u - a - t * (c - a), v - b - t * (e - b)));
    }
    return d;
  };
  const level = (u, v) => step(-40, -22, u) * (1 - step(24, 38, v)) * (1 - step(14, 19, v) * (1 - step(-14, -6, u))) * (1 - step(38, 46, u) * step(18, 22, v));
  const deck = (u, v) => { const g = G(u, v); return g + (Y(TOP) - 0.4 - g) * level(u, v); };
  meshes.push(turf(s, leaf, spread(58, -45.5, 47.4), [CELL + 0.45, 7.2, 8.4, 9.8, 11.4, 13, 14.6, 16.2, 18, 20, 22.5, 25, 28, 31, 35, 39], (u, v) => {
    if (u > FRAME.u0 - 0.4 && u < FRAME.u1 + 0.4 && v > FRAME.v0 + 0.8) return Y(TOP) - 2;
    const verge = 1 - step(1.2, 2.6, v - CELL), w = level(u, v), clear = step(3.3, 5, roadGap(u, v));
    return deck(u, v) - 0.9 * (1 - step(0, 0.2, w)) - 0.25 * (1 - clear) + clump(u, v, 0.4 + 0.3 * verge) * Math.max(clear, verge);
  }, shade, () => 0.02));
  {
    const mid = road.slice(1).flatMap(([u, v], i) => { const [a, b] = road[i], n = Math.ceil(Math.hypot(u - a, v - b) / 2.4); return Array.from({ length: n }, (_, k) => [a + ((u - a) * k) / n, b + ((v - b) * k) / n]); });
    mid.push(road.at(-1));
    for (let r = 0; r < 3; r++) for (let i = 1; i + 1 < mid.length; i++) mid[i] = [0, 1].map((k) => (mid[i - 1][k] + 2 * mid[i][k] + mid[i + 1][k]) / 4);
    const rim = mid.map(([u, v], i) => { const [a, b] = mid[Math.max(0, i - 1)], [c, d] = mid[Math.min(mid.length - 1, i + 1)], l = Math.hypot(c - a, d - b); return [-3.5, 3.5].map((w) => [u - ((d - b) / l) * w, v + ((c - a) / l) * w]); });
    for (let i = 0; i + 1 < rim.length; i++) con.poly([rim[i][0], rim[i][1], rim[i + 1][1], rim[i + 1][0]].map(([u, v]) => [u, Math.max(deck(u, v), G(u, v) + 0.12) + 0.3, v]), 0.62);
  }
  // 被草木填滿的料槽（影像西半約五格）。
  meshes.push(turf(s, leaf, spread(22, -26.5, -3), spread(5, 0.9, CELL), (u, v) => Y(TOP) - 0.9 + clump(u, v, 1.25), shade, () => 0.02));

  // 山腳矮牆頂的草帶：前緣垂出牆外，後緣沒入山坡。
  for (const [u0, u1, v] of lowWalls) {
    const segs = benches.filter((w) => w[2] === v && w[0] > u0 - 0.1 && w[1] < u1 + 0.1), topAt = (u) => (segs.find((w) => u <= w[1]) || segs.at(-1))[3];
    fringe(u0, u1, v, topAt, 1, 0.66, () => 0);
    meshes.push(turf(s, leaf, spread(Math.round((u1 - u0) / 1.9), u0, u1), [v + 6, v + 4.2, v + 2.4, v + 0.9, v + 0.28], (u, w) => {
      const top = topAt(u);
      if (w < v + 0.3) return top + 0.1 + 0.28 * clump(u, w);
      return Math.max(top - 0.02, G(u, w) + 0.12) + clump(u, w, 0.6) - 1.7 * step(v + 2.6, v + 6, w + 2.4 * (noise(u * 0.3, v) - 0.5));
    }, shade, () => 0));
  }
  // 斜牆下方步道兩側的草坡，夜裡被步道燈照亮。
  const lampGlow = (u, v) => pathLamps.reduce((t, [a, b]) => t + Math.exp(-((u - a) ** 2 + (v - b) ** 2) / 3.2), 0);
  meshes.push(turf(s, leaf, spread(95, 0, pathLamps.length - 1), [2.3, 1.9, 0.9, 0.3, -0.3, -0.8, -1.4, -1.8], (i, o) => {
    const k = Math.min(pathLamps.length - 2, Math.floor(i)), [[a, b], [c, d]] = [pathLamps[k], pathLamps[k + 1]], u = a + (c - a) * (i - k), v = b + (d - b) * (i - k) + o * (0.7 + 0.6 * noise(i * 1.3, o > 0 ? 3 : 8)) * (0.15 + 0.85 * step(0, 1.2, Math.min(i, pathLamps.length - 1 - i))), edge = o > 2 || o < -1.6;
    return [u, G(u, v) + (edge ? -0.45 : 0.12 + clump(u, v, 0.45) * (1 - Math.abs(o) / 2.4)), v];
  }, (i, o) => 0.8 + 0.22 * noise(i * 2.1, o), (i, o) => 0.5 * (0.12 + 0.88 * Math.exp(-16 * (i - Math.round(i)) ** 2)) * (1 - Math.abs(o) / 2.9)));

  // 圓槽下坡側的草坡土堤（推估：空照圖上槽外全被樹叢包住，看不到筒身）。
  const brims = new Map(PONDS.map((p) => [p, pondLevel(G, ...p)]));
  const berm = (p, x, z) => { const d = Math.hypot(x - p[0], z - p[1]) - p[2]; return d < 0 ? -Infinity : brims.get(p) - 1.9 - 0.95 * d; };
  // 槽內是平靜的暗色水面（影像）。
  for (const p of PONDS) meshes.push(turf(s, leaf, spread(28, 0, 2 * Math.PI), [p[2] - 0.45, p[2] * 0.55, 1.4], (t, d) => [p[0] + d * Math.cos(t), brims.get(p), p[1] + d * Math.sin(t)], () => 0.36, () => 0));
  for (const p of PONDS) meshes.push(turf(s, leaf, spread(32, 0, 2 * Math.PI), [0.5, 1.6, 3, 5, 7.6], (t, d) => {
    const x = p[0] + (p[2] + d) * Math.cos(t), z = p[1] + (p[2] + d) * Math.sin(t), y = berm(p, x, z), g = G(x, z);
    return [x, Math.max(y, g - 0.9) + (y > g ? clump(x, z, 0.6) : 0), z];
  }, (t, d) => 0.95 * shade(p[0] + (p[2] + d) * Math.cos(t), p[1] + (p[2] + d) * Math.sin(t)) + 0.01 * d, () => 0.02));

  // ---------- 灌叢與芒草叢 ----------
  // 兩種叢各一個 InstancedMesh；位置、大小都由固定雜湊決定，每次載入相同。
  const plants = { shrub: [], reed: [] };
  const inGap = (u) => first.runs.slice(1).some(([b], i) => u > first.runs[i][1] - 0.6 && u < b + 0.6);
  const floorAt = (u, v) => {
    const g = G(u, v);
    if (v < -100 && PONDS.some((p) => Math.hypot(u - p[0], v - p[1]) < p[2] + 8)) return Math.max(g, ...PONDS.map((p) => berm(p, u, v)));
    if (v < first.v + 0.8 && v > first.v - 4.5 && inGap(u)) return ramp(v);
    if (u > -46.8 && u < 48.6 && v < -2.2 && v > slope.v) return Math.max(g + 0.2, bench(v) + 0.12) + 0.55 * clump(u, v, 0.95);
    const out = beyond(u), k = v < -2.2 && v > slope.v && out > 0 && out < 8.4 ? fronts.findIndex(([lo]) => v > lo) : -1;
    if (k >= 0 && v > fronts[k][0] + corner(k) + 1.3) return g + Math.max(0, fronts[k][1] - 0.2 - g) * Math.max(0, 1 - out / (0.9 * spill(k, u, v)));
    if (v > CELL + 0.3 && v < 24 && u > -40 && u < 47) return Math.max(g, deck(u, v)) + 0.3 * clump(u, v);
    const w = benches.reduce((best, q) => (u >= q[0] && u <= q[1] && v > q[2] && v < q[2] + 6 && (!best || q[2] > best[2]) ? q : best), null);
    return w ? Math.max(g, w[3]) : g;
  };
  // 場景既有民宅與道路不種。
  const taken = (u, v) => (u > -97 && u < -78 && v > -172 && v < -151) || roadGap(u, v) < 3.8;
  const plant = (kind, u, v, r, h, id) => { if (!taken(u, v)) plants[kind].push([u, floorAt(u, v) - 0.12, v, Math.min(2, Math.max(r, kind === 'shrub' ? 0.82 * h : 0.6 * h)), h, hash(id, 77)]); };
  let id = 0;
  const pick = () => { id++; return [1, 2, 3, 4, 5].map((k) => hash(id, k * 13)); };
  // 沿線成片：每 gap 公尺一處，noise 低於門檻就留白，露出牆面。
  const along = (kind, [u0, u1], v, gap, keep, size, tall, depth = 0.6, skip) => {
    for (let u = u0; u < u1; u += gap) {
      const [a, b, c, d] = pick(), x = Math.min(u1, u + a * gap), dense = noise(x * 0.16, v * 0.37 + (kind === 'reed' ? 40 : 0));
      if (dense < 1 - keep || skip?.(x)) continue;
      plant(kind, x, v + (b - 0.5) * depth, size[0] + (size[1] - size[0]) * c, tall[0] + (tall[1] - tall[0]) * (0.4 * d + 0.6 * dense), id);
    }
  };
  // 面狀成片：格距小於叢徑、門檻高，長成一塊一塊而不是平均灑開；片內靠邊的叢較矮。
  const scatter = ([u0, u1], [v0, v1], cell, keep, reeds, size, tall, skip) => {
    for (let u = u0; u < u1; u += cell) for (let v = v0; v < v1; v += cell) {
      const [a, b, c, d, e] = pick(), x = u + a * cell, y = v + b * cell;
      const dense = 0.72 * noise(x * 0.1 + 60, y * 0.15) + 0.28 * noise(x * 0.31, y * 0.36 + 17), core = step(1 - keep, 1.2 - keep, dense);
      if (dense < 1 - keep || skip?.(x, y)) continue;
      plant(noise(x * 0.17 + 5, y * 0.2 + 31) * 0.7 + 0.3 * e < reeds ? 'reed' : 'shrub', x, y, size[0] + (size[1] - size[0]) * c, tall[0] + (tall[1] - tall[0]) * (0.45 * d + 0.55 * core), id);
    }
  };
  // 平台：牆腳灌叢、前緣芒草、平台中間成片。
  const levels = [-2.2, ...terraces.map((w) => w.v)], rims = [...terraces.map((w) => w.v), slope.v];
  levels.forEach((v, i) => {
    const next = rims[i], low = i === 2 || i === 4 ? 0.75 : 1;
    along('shrub', [-46.5, 48], v - 0.75, 2.1, 0.6, [0.85, 1.75], [0.7 * low, 2 * low]);
    along('reed', [-46.5, 48], v - 1.1, 2.3, 0.55, [0.75, 1.3], [0.7 * low, 1.7 * low], 1);
    along('reed', [-46.5, 48], next + 0.55, 1.35, 0.72, [0.75, 1.35], [0.6, 1.35], 0.5, i ? null : inGap);
    along('shrub', [-46.5, 48], next + 0.95, 3.4, 0.5, [0.75, 1.3], [0.6, 1.15], 0.5, i ? null : inGap);
    if (v - next > 6.2) scatter([-46, 47.5], [next + 1.8, v - 2.2], 2.7, 0.45, 0.6, [0.9, 1.9], [0.6, i ? 1.5 : 2.1]);
  });
  first.runs.slice(1).forEach(([b], i) => { const a = first.runs[i][1]; for (let k = 0; k < 5; k++) { const [p, q, r, t] = pick(); plant(k % 2 ? 'reed' : 'shrub', a + (b - a) * (0.1 + 0.8 * p), first.v - 0.2 - 3.8 * q, 0.75 + 0.7 * r, 0.6 + 0.9 * t, id); } });
  // 斜牆腳、步道旁、遺址東西兩側。
  along('shrub', [-51, 49], slope.v - 10, 2, 0.66, [0.8, 2], [0.7, 2.1], 3.4);
  along('reed', [-56, 34], -65, 1.7, 0.6, [0.7, 1.3], [0.6, 1.3], 2.2);
  along('shrub', [-56, 34], -70, 2.4, 0.6, [0.8, 1.8], [0.6, 1.7], 3.6);
  scatter([49.6, 61], [-62, 14], 2.8, 0.54, 0.6, [0.75, 2], [0.6, 2.2]);
  scatter([-61, -49.2], [-62, 6], 2.8, 0.54, 0.6, [0.75, 2], [0.6, 2.2]);
  // 山腳矮牆：牆腳、牆頂與各道之間。
  for (const [a, b, v, h] of lowWalls) {
    along('shrub', [a - 1, b + 1], v - 1.3, 2.3, 0.6, [0.7, 1.8], [0.6, Math.min(2, 0.4 + 0.6 * h)], 2.2);
    along('reed', [a, b], v + 0.6, 1.8, 0.66, [0.75, 1.3], [0.6, 1.4], 0.6);
  }
  scatter([-88, 58], [-180, -73], 3, 0.39, 0.55, [1.05, 2], [0.7, 2.1], (u, v) => lowWalls.some(([a, b, w]) => u > a - 1 && u < b + 1 && Math.abs(v - w) < 1.6) || PONDS.some(([a, b, r]) => Math.hypot(u - a, v - b) < r + 1));
  // 兩座圓槽外圈。
  for (const [u, v, r] of PONDS) for (let i = 0; i < 58; i++) {
    const [a, b, c, d, e] = pick(), t = ((i + 0.8 * a) / 58) * Math.PI * 6, out = r + 0.9 + (i % 3) * 1.9 + b, x = u + out * Math.cos(t), y = v + out * Math.sin(t);
    if (PONDS.every(([p, q, w]) => Math.hypot(x - p, y - q) > w + 0.7)) plant(e < 0.35 ? 'reed' : 'shrub', x, y, 0.95 + c, 0.9 + 1.3 * d, id);
  }
  // 長牆頂緣、方格框架腳、東側折牆腳、大廠房外緣。
  along('reed', [-34, 47], CELL + 1, 1.3, 0.8, [0.7, 1.25], [0.6, 1.3], 0.7);
  along('shrub', [-36, 47], CELL + 1.5, 3.6, 0.55, [0.8, 1.4], [0.7, 1.5], 0.6);
  along('shrub', [FRAME.u0, FRAME.u1], FRAME.v0 - 0.5, 2.4, 0.6, [0.8, 1.3], [0.7, 1.5], 0.3);
  scatter([FRAME.u1 + 0.6, FRAME.u1 + 5], [18, 42], 2.8, 0.7, 0.3, [0.9, 1.8], [0.9, 2.2]);
  scatter([FRAME.u0 - 6, FRAME.u0 - 0.6], [16, 42], 2.8, 0.7, 0.3, [0.9, 1.8], [0.9, 2.2]);
  for (let v = 1; v < 21; v += 2) { const [a, b, c] = pick(); plant('shrub', (v < 8 ? HALF : 48.2) + 0.9 + 0.6 * a, v + b, 1 + 0.8 * c, 1 + 1.2 * a, id); }
  along('shrub', [-262, -140], HALLS.north.v[0] - 1.2, 3.2, 0.5, [1.1, 2], [0.8, 2.2], 1);
  along('shrub', [-228, -140], HALLS.south.v[1] + 1.4, 3.4, 0.45, [1, 1.9], [0.7, 1.8], 1);
  for (let v = -183; v < -142; v += 2.6) { const [a, b, c, d] = pick(); if (d > 0.3) plant('shrub', HALLS.north.u[1] + 1.4 + a, v + b, 1 + c, 0.9 + 1.2 * a, id); }

  // 西側廠房、小屋與矮牆的牆腳：沿外框一圈，斷續成片。
  const skirt = ([u0, u1], [v0, v1], keep = 0.55) => {
    const ring = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    ring.forEach(([a, b], i) => {
      const [c, d] = ring[(i + 1) % 4], l = Math.hypot(c - a, d - b), [nx, ny] = [(d - b) / l, (a - c) / l];
      for (let t = 0.8; t < l; t += 2.5) {
        const [p, q, r, w, e] = pick(), off = 0.7 + 0.8 * q, x = a + ((c - a) * (t + p)) / l + nx * off, y = b + ((d - b) * (t + p)) / l + ny * off;
        if (noise(x * 0.21 + 7, y * 0.23) > 1 - keep) plant(e < 0.5 ? 'reed' : 'shrub', x, y, 0.85 + r, 0.65 + 1.3 * w, id);
      }
    });
  };
  for (const [u, v] of [[[-142, -128.4], [-63.5, -33.5]], [[-124.8, -89], [-50.4, -39.3]], ...HUTS.map(([a, b, c, d]) => [[a, b], [c, d]]), ...RUINED.map(([a, b, c]) => [[a, b], [c, c + 0.6]]), [[PIT[0] - 5.6, PIT[0] + 5.6], [PIT[1] - 5.6, PIT[1] + 5.6]], ...SILOS.map(([a, b]) => [[a - 2.4, a + 2.4], [b - 2.4, b + 2.4]])]) skirt(u, v);

  const clumps = new T.Group();
  for (const [kind, shape] of [['shrub', shrubShape()], ['reed', reedShape()]]) {
    const list = plants[kind], m = new T.InstancedMesh(shape, meshes[0].material, list.length), pose = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), tint = new T.Color(), lit = [];
    list.forEach(([u, y, v, r, h, seed], i) => {
      const [x, z] = at(u, v), k = kind === 'reed' ? 0.72 + 0.2 * seed : 0.62 + 0.28 * seed;
      m.setMatrixAt(i, pose.compose(new T.Vector3(x, y, z), q.setFromAxisAngle(up, seed * 40), new T.Vector3(r, h, r * (0.8 + 0.4 * hash(seed, 3)))));
      m.setColorAt(i, tint.setRGB(k, k, k));
      lit.push(clamp(glowOn(u, v) + 0.32 * lampGlow(u, v), 0, 0.7));
    });
    shape.setAttribute('glow', new T.InstancedBufferAttribute(new Float32Array(lit), 1));
    m.name = 'smelter-' + kind;
    m.castShadow = m.receiveShadow = true;
    clumps.add(m);
  }

  const mesh = (sh, color) => sh.p.length && s.mesh(sh.geometry(), color);
  const body = mesh(con, stone);
  body.parent.userData.parts = con.parts;
  body.parent.add(clumps); // 子群組不進 bake，保留 InstancedMesh
  weather(body.material, 'stone', night).name = 'concrete';
  weather(mesh(iron, rust).material, 'stone', night);
  weather(meshes[0].material, 'leaf', night).name = 'greenery';
  mesh(lamp, amber);
}

// 6. 西北側廠區：雙排大廠房、小塔、中段殘跡、圓槽與 L 形建物。
export const HALLS = { north: { u: [-267.5, -138.6], v: [-184.3, -163.6], top: 45.5, floor: 34.5 }, south: { u: [-237, -138.6], v: [-163.6, -141], top: 50.5, floor: 41 } };
// 中段小屋 [西, 東, 北, 南, 高]（第一棟是鏽色屋面）與殘牆 [西, 東, v, 高]。
const HUTS = [[-161, -143.3, -109.8, -101, 3.4], [-190, -180.8, -121.5, -115, 2.6], [-178.5, -170.5, -111.3, -102.5, 2], [-133, -126, -95, -85, 2.6], [-129.5, -123.5, -121, -116, 2.4]];
const RUINED = [[-197, -181, -131, 2.6], [-164, -137, -131, 2.6], [-158, -138.5, -115.8, 3.2], [-181, -141, -100.4, 1.4]];
const PIT = [-166.5, -89], SILOS = [[-234.5, -95.8], [-234.5, -88.7], [-234.5, -81.8]], PONDS = [[-35, -189, 10.5], [-6, -188.5, 12]];
// 廠房地坪：沿長邊水平、順坡分五階，每一階取該段地形的最高處。照地形起伏時會和牆面交成弧線，像蓋了一塊布。
export function hallLevels(h, G, Y) {
  const [u0, u1] = h.u, vs = spread(5, ...h.v), n = Math.ceil((u1 - u0) / 2);
  return Array.from({ length: 5 }, (_, j) => Math.max(Y(h.floor), ...Array.from({ length: n + 1 }, (_, i) => u0 + ((u1 - u0) * i) / n).flatMap((u) => [0, 0.25, 0.5, 0.75, 1].map((k) => G(u, vs[j] + (vs[j + 1] - vs[j]) * k) + 0.12))));
}
// 圓槽水面：以周圍最高處為準，上坡側剛好與地面齊平。
const pondLevel = (G, u, v, r) => Math.max(...Array.from({ length: 16 }, (_, i) => G(u + r * Math.cos((i * Math.PI) / 8), v + r * Math.sin((i * Math.PI) / 8))));
function west({ con, iron, block, foot, G, Y }) {
  const lowest = (u0, u1, v0, v1) => Math.min(foot(u0, v0), foot(u1, v0), foot(u0, v1), foot(u1, v1));
  // 屋頂已不存（2024 影像）：四面高牆、兩排窗、成列壁柱，地坪外露。
  const skin = ([u0, v0], [u1, v1], top, floor, { low = 0.6, open = true } = {}) => {
    const len = Math.hypot(u1 - u0, v1 - v0), n = Math.max(2, Math.round(len / 5.4)), [du, dv] = [(u1 - u0) / len, (v1 - v0) / len], w = 0.32;
    const p = (t, y, d) => [u0 + du * t - dv * d, y, v0 + dv * t + du * d];
    for (let i = 0; i < n; i++) {
      const [a, b] = [(len * i) / n, (len * (i + 1)) / n], [fa, fb] = [p(a, 0, 0), p(b, 0, 0)].map((q) => Math.min(foot(q[0], q[2]), floor - 0.6));
      for (const d of [-w, w]) {
        con.poly([p(a, fa, d), p(b, fb, d), p(b, top, d), p(a, top, d)], 1.12, 0);
        if (open) for (const y of [top - 2.9, top - 6.1]) con.poly([p(a + 1.1, y, d * 1.1), p(b - 1.1, y, d * 1.1), p(b - 1.1, y + 1.5, d * 1.1), p(a + 1.1, y + 1.5, d * 1.1)], 0.2);
        con.poly([p(a - 0.25, fa, d * 1.7), p(a + 0.25, fa, d * 1.7), p(a + 0.25, top + low, d * 1.7), p(a - 0.25, top + low, d * 1.7)], 1.2);
      }
      for (const e of [-0.25, 0.25]) con.poly([p(a + e, fa, -w * 1.7), p(a + e, fa, w * 1.7), p(a + e, top + low, w * 1.7), p(a + e, top + low, -w * 1.7)], 1);
      con.poly([p(a - 0.25, top + low, -w * 1.7), p(a + 0.25, top + low, -w * 1.7), p(a + 0.25, top + low, w * 1.7), p(a - 0.25, top + low, w * 1.7)], 1.4);
      con.poly([p(a, top, -w), p(b, top, -w), p(b, top, w), p(a, top, w)], 1.42);
    }
  };
  for (const [name, h] of Object.entries(HALLS)) {
    const [u0, u1] = h.u, [v0, v1] = h.v, top = Y(h.top), floor = Y(h.floor), us = spread(18, u0, u1), vs = spread(5, v0, v1);
    const y = hallLevels(h, G, Y);
    for (let i = 0; i < 18; i++) for (let j = 0; j < 5; j++) {
      const q = [[us[i], vs[j]], [us[i], vs[j + 1]], [us[i + 1], vs[j + 1]], [us[i + 1], vs[j]]], v = vs[j + 1];
      con.poly(q.map(([u, w]) => [u, y[j], w]), 1.08 + 0.14 * noise(i * 0.7, j));
      if (j < 4 && Math.abs(y[j + 1] - y[j]) > 0.05) con.poly([[us[i], y[j], v], [us[i + 1], y[j], v], [us[i + 1], y[j + 1], v], [us[i], y[j + 1], v]], 0.8);
    }
    if (name === 'north') {
      skin([u0, v0], [u1 - 2.6, v0], top, floor);
      skin([u1 - 2.6, v0], [u1, v0 + 6], top, floor, { open: false });
      skin([u1, v0 + 6], [u1, v1], top, floor);
      skin([u0, v0], [u0, v1], top, floor);
      skin([u0, v1], [HALLS.south.u[0], v1], top, floor);
    } else {
      skin([u0, v0], [u1, v0], top, floor);
      skin([u0, v1], [u1, v1], top, floor);
      skin([u1, v0], [u1, v1], top, floor);
      skin([u0, v0], [u0, v1], top, floor);
    }
  }
  // 西端小塔（平頂、女兒牆）與坡道旁的斜屋。
  block(con, [-261.5, -244], lowest(-261.5, -244, -163, -151), Y(51), [-163, -151], { k: 0.98, cap: 0.86 });
  for (const [u, v] of [[[-261.7, -243.8], [-163.2, -162.7]], [[-261.7, -243.8], [-151.3, -150.8]], [[-261.7, -261.2], [-163.2, -150.8]], [[-244.3, -243.8], [-163.2, -150.8]]]) block(con, u, Y(50.8), Y(51.7), v, { cap: 1.4 });
  block(con, [-252.5, -249.5], Y(51), Y(53.2), [-161.5, -158.5], { k: 0.8 });
  for (const y of [42.5, 46.5]) for (let u = -259.5; u < -245; u += 3.6) block(con, [u, u + 1.6], Y(y), Y(y + 1.5), [-163.15, -163], { k: 0.2 });
  {
    const a = [[-262, -149], [-251.5, -146], [-262.5, -112.5], [-272.5, -112.5]], y = a.map(([u, v]) => G(u, v) + 3.4), lo = a.map(([u, v]) => foot(u, v));
    con.poly(a.map(([u, v], i) => [u, y[i], v]), 0.95);
    a.forEach(([u, v], i) => { const j = (i + 1) % 4, [p, q] = a[j]; con.poly([[u, lo[i], v], [p, lo[j], q], [p, y[j], q], [u, y[i], v]], 0.85); });
  }
  // 中段殘跡：擋土牆、獨立牆片、鏽色屋面與小屋（高度推估）。
  const hut = (u0, u1, v0, v1, h, m = con, k = 1) => {
    const lo = lowest(u0, u1, v0, v1), y = Math.max(G(u0, v1), G(u1, v1)) + h;
    block(con, [u0, u1], lo, y, [v0, v1], { k: 0.92 });
    block(m, [u0 - 0.3, u1 + 0.3], y, y + 0.3, [v0 - 0.3, v1 + 0.3], { k, cap: 1.1 });
    for (let u = u0 + 1.3; u + 1.4 < u1; u += 3) block(con, [u, u + 1.4], y - 2, y - 0.8, [v0 - 0.08, v0], { k: 0.2 });
  };
  for (const [u0, u1, v, h] of RUINED) {
    const lo = Math.min(foot(u0, v), foot(u1, v)), y = Math.max(G(u0, v), G(u1, v)) + h;
    block(con, [u0, u1], lo, y, [v, v + 0.6], { cap: 1.35 });
  }
  HUTS.forEach((q, i) => hut(...q, ...(i ? [] : [iron, 1.15])));
  // L 形建物：灰頂主屋、北端高墩，東翼剩鏽蝕屋架。
  {
    const lo = lowest(-141.5, -128.5, -56.5, -33.5), y = Y(84.5);
    block(con, [-141.5, -128.5], lo, y, [-56.5, -33.5], { k: 0.86, cap: 1.25 });
    block(con, [-142, -135.4], lowest(-142, -135.4, -63.5, -56.5), Y(87), [-63.5, -56.4], { k: 0.8, cap: 1.2 });
    block(con, [-141.8, -128.2], y - 0.2, y + 0.5, [-56.8, -56.3], { cap: 1.3 });
    for (const v of [-54, -49.5, -45, -40.5]) for (const h of [4, 8.6]) block(con, [-128.5, -128.38], y - h - 1.7, y - h, [v, v + 2], { k: 0.16 });
    for (const u of [-139.5, -135.5, -131.5]) for (const h of [4.2, 9]) block(con, [u - 0.9, u + 0.9], y - h - 1.8, y - h, [-56.64, -56.5], { k: 0.16 });
    const [a, b] = [-124.6, -89.2], roof = (u) => Math.max(Y(81.5), G(u, -39.5) + 2.6);
    for (const v of [-50.1, -39.6]) for (let i = 0; i < 6; i++) {
      const [p, q] = [a + ((b - a) * i) / 6, a + ((b - a) * (i + 1)) / 6];
      block(con, [p, q], [foot(p, v), foot(q, v)], roof(p) - 0.4, [v - 0.25, v + 0.25], { k: 0.84 });
    }
    for (let i = 0; i <= 14; i++) { const u = a + ((b - a) * i) / 14; block(iron, [u - 0.28, u + 0.28], roof(u) - 0.35, roof(u) + 0.1, [-50.4, -39.3], { cap: 1.2 }); }
    for (const v of [-48.6, -46.4, -43.6, -41.2]) block(iron, [a, b], roof(a) - 0.2, roof(b) + 0.16, [v - 0.42, v + 0.42], { cap: 0.95 });
  }
  // 圓坑、三個小圓槽、山腳兩個圓池。
  const drum = (m, u, v, r, y0, y1, n, { hole = 0, k = 1, water = 0 } = {}) => {
    const q = (i, w) => [u + w * Math.cos((i * 2 * Math.PI) / n), v + w * Math.sin((i * 2 * Math.PI) / n)];
    for (let i = 0; i < n; i++) {
      const [a, b] = [q(i, r), q(i + 1, r)];
      m.poly([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], k);
      if (!hole) continue;
      const [c, d] = [q(i, hole), q(i + 1, hole)];
      m.poly([[a[0], y1, a[1]], [b[0], y1, b[1]], [d[0], y1, d[1]], [c[0], y1, c[1]]], k * 1.4);
      m.poly([[c[0], water, c[1]], [d[0], water, d[1]], [d[0], y1, d[1]], [c[0], y1, c[1]]], k * 0.6);
      m.poly([[u, water, v], [c[0], water, c[1]], [d[0], water, d[1]]], 0.34);
    }
    return q;
  };
  { const g = G(...PIT); drum(con, ...PIT, 5.8, g - 3, g + 1.6, 24, { hole: 5.2, water: g + 0.5 }); }
  for (const [u, v] of SILOS) {
    const y = G(u, v), q = drum(con, u, v, 2.6, y - 1.6, y + 5.6, 14, { k: 1.25 });
    for (let i = 0; i < 14; i++) for (const [r, h, r2, h2] of [[2.6, 5.6, 1.7, 6.9], [1.7, 6.9, 0, 7.4]]) {
      const [a, b, c, d] = [q(i, r), q(i + 1, r), q(i + 1, r2), q(i, r2)];
      con.poly([[a[0], y + h, a[1]], [b[0], y + h, b[1]], [c[0], y + h2, c[1]], [d[0], y + h2, d[1]]], 1.5);
    }
  }
  for (const [u, v, r] of PONDS) {
    const y = pondLevel(G, u, v, r);
    drum(con, u, v, r, y - 10, y + 0.5, 28, { hole: r - 0.5, water: y - 2 });
    drum(con, u, v, 1.5, y - 2, y + 1.2, 10, { hole: 0.9, water: y + 0.2, k: 1.1 });
  }
}

// 只列模型實際蓋住的範圍；周圍房屋與樹林留在原地。
const circle = (u, v, r) => ringUV(Array.from({ length: 12 }, (_, i) => [u + r * Math.cos((i * Math.PI) / 6), v + r * Math.sin((i * Math.PI) / 6)]));
export const outlines = [
  boxUV(-49, 50.5, -2.2, 7.5), boxUV(46, 48.6, 6, 22), boxUV(5.4, 30.4, 16.2, 42.6), boxUV(-50, 51.5, -60.6, -2.2),
  ...lowWalls.map(([u0, u1, v]) => boxUV(u0, u1, v - 0.6, v + 3.6)),
  ...pathLamps.slice(1).map(([u, v], i) => boxUV(pathLamps[i][0], u, Math.min(v, pathLamps[i][1]) - 0.5, Math.max(v, pathLamps[i][1]) + 0.5)),
  boxUV(-268, -138, -185, -163.2), boxUV(-237.5, -138, -163.6, -140.4), boxUV(-262, -243.5, -163.5, -150.5),
  ringUV([[-262, -149], [-251.5, -146], [-262.5, -112.5], [-272.5, -112.5]]),
  ...HUTS.map(([a, b, c, d]) => boxUV(a, b, c, d)),
  boxUV(-142, -128.2, -63.5, -33.5), boxUV(-124.8, -89, -50.4, -39.3),
  circle(...PIT, 5.8), ...SILOS.map(([u, v]) => circle(u, v, 2.6)), ...PONDS.map((p) => circle(...p)),
];
export const ruins = {
  smelter: place({ index: 50, center: [121.8646, 25.118938], span: 420, level: false, outlines, build: smelter }),
};
