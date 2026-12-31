// 日出與日落的光。白天與深夜維持原樣，只改太陽貼近地平線到天全黑的這一段：
// 金色斜照 → 太陽下山後沒有方向光的藍調時刻 → 夜。
//
// 原本米白背景直接混到深藍，中間必然經過灰褐；主光也在天黑途中從西邊一路掃到月光方向，傍晚因此又灰又濁。
import * as THREE from 'three';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// 各主題吃多少暮色。墨線圖沒有光；暖光、玉與樹脂本來就有自己的色調，少給一些。
const SHARE = { ink: 0, warm: 0.55, jade: 0.6, acrylic: 0.7, resin: 0.7, fog: 0.8, slate: 0.8, paper: 0.8, card: 0.9 };
const TONE = {
  gold: { bg: '#eac198', sun: '#ff9a50', sky: '#a5b8ea', gnd: '#c9976c' },
  // 清晨的空氣乾淨、天色偏冷，陽光是淡淡的玫瑰金，和黃昏分得出來。
  dawn: { bg: '#dcc9cf', sun: '#ffb184', sky: '#b4c8f2', gnd: '#c4a596' },
  blue: { bg: '#3f538c', sky: '#7492e8', gnd: '#46507e', glow: '#ff8d62' },
};
const color = Object.fromEntries(Object.entries(TONE).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([n, c]) => [n, new THREE.Color(c)]))]));

export const goldAmount = (el, night) => sstep(24, 7, el) * (1 - sstep(0.06, 0.40, night));
export const blueAmount = (night) => sstep(0.05, 0.42, night) * (1 - sstep(0.62, 1, night));
// 太陽下山到月光升起之間沒有主光；方向在完全熄滅的那一小段裡交換，看不見影子掃過。
const LOW = 0.36, HIGH = 0.48;
export const keyAmount = (night) => Math.max(1 - sstep(0, LOW - 0.02, night), sstep(HIGH + 0.02, 0.92, night));
export const lampAmount = (night) => sstep(0, 0.55, night);

// p 是當下的光（顏色為 THREE.Color）。el、az 為太陽位置，moon 為夜間主光方向。
export function applyTwilight(p, { style, el, az, night, moon, solar = false, amount = 1 }) {
  const share = (SHARE[style] ?? 1) * amount;
  if (!share || (night >= 1) || (night <= 0 && el >= 24)) return p;
  const gold = goldAmount(el, night) * share, blue = blueAmount(night) * share, key = mix(1, keyAmount(night), share);
  const rise = az < 180 ? color.dawn : color.gold;
  p.bg.lerp(rise.bg, 0.62 * gold).lerp(color.blue.bg, 0.86 * blue);
  p.fog.lerp(rise.bg, 0.62 * gold).lerp(color.blue.bg, 0.86 * blue);
  p.sun.lerp(rise.sun, 0.82 * gold);
  p.sky.lerp(rise.sky, 0.55 * gold).lerp(color.blue.sky, 0.90 * blue);
  p.gnd.lerp(rise.gnd, 0.70 * gold).lerp(color.blue.gnd, 0.85 * blue);
  p.sunI = mix(p.sunI, 3.9, gold) * key;
  // 攝影棚環境光沒有顏色，天色一暗就要退場，否則屋頂停在正午的亮度又沒有色相。
  p.env *= (1 - 0.34 * gold) * (1 - 0.72 * blue);
  p.rimI *= key;
  p.hemiI = mix(p.hemiI, 0.60, 0.75 * gold) + 0.34 * blue;
  if (share > 0 && moon) {
    const t = sstep(LOW, HIGH, night), swing = ((moon.az - az + 540) % 360) - 180;
    p.sunAz = mix(p.sunAz, az + swing * t, share); p.sunEl = mix(p.sunEl, mix(p.dayEl ?? el, moon.el, t), share);
  }
  // 地平線上的餘暉：低角度、不投影，只染亮面西的牆。
  // 天文日出至直射光可見之間，保留低角度的天空補光。主光仍按幾何高度單獨淡入。
  const horizon = solar ? 0.094 * (1 - sstep(0.5, 3.9, el)) : 0;
  const glow = sstep(0, 0.16, Math.max(night, horizon)) * (1 - sstep(0.34, 0.80, night)) * share;
  if (glow > 0) { p.fillI = mix(p.fillI || 0, 0.62, glow); p.fillAz = az; p.fillEl = mix(32, 9, glow); p.fillC = color.blue.glow; p.fillK = glow; }
  p.win = mix(p.win, Math.max(p.win, 0.95 * lampAmount(night)), share);
  return p;
}
