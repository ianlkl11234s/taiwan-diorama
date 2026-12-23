// 主光與環境光的比例。只改光的強弱與冷暖，不改太陽位置、曝光和材質。
//
// 測光（scripts/verify/verify_light_rig.mjs）：原本白模正午的受光地面與陰影地面只差 7 L*，傍晚只差 4 L*，
// 影子在畫面上幾乎看不見。最大的補光來自攝影棚環境貼圖，其次是天空光和正對暗面的補光。
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 各主題保留的環境光。紙和樹脂靠透光與反射表現材質，減得較少；深底白模本來就是低角度硬光，維持原樣。
const KEEP = {
  base:    { hemi: 0.62, env: 0.32, fill: 0.25, sun: 1.20 },
  city:    { hemi: 0.72, env: 0.40, fill: 0.25, sun: 1.18 },
  card:    { hemi: 0.95, env: 0.62, fill: 0.90, sun: 1.08 },
  paper:   { hemi: 0.72, env: 0.46, fill: 0.40, sun: 1.16 },
  warm:    { hemi: 0.80, env: 0.50, fill: 0.40, sun: 1.12 },
  jade:    { hemi: 0.72, env: 0.45, fill: 0.30, sun: 1.16 },
  acrylic: { hemi: 0.85, env: 0.70, fill: 0.50, sun: 1.08 },
  fog:     { hemi: 0.62, env: 0.55, fill: 0.40, sun: 1.12 },
  resin:   { hemi: 0.62, env: 0.50, fill: 0.40, sun: 1.12 },
  slate:   { hemi: 0.70, env: 0.55, fill: 0.40, sun: 1.12 },
  ink:     { hemi: 1, env: 1, fill: 1, sun: 1 },
};

// 朝上的面收到多少光（畫面上的屋頂亮度）。1.58 是攝影棚環境貼圖朝上的平均亮度，由光線追蹤量得。
export const roofLight = ({ sunI, sunEl, hemiI, skyL = 0.85, env }) => sunI * Math.sin(Math.max(0, sunEl) * Math.PI / 180) + hemiI * skyL + Math.PI * 1.58 * env;
// 光比拉大後補回曝光：屋頂維持原本的亮度，只有背光面與影子變深。第一輪少了這一步，下午的素模整片發灰。
export const keepRoof = (before, after) => Math.min(1.45, Math.max(0.92, before / Math.max(1e-3, after)));
// 切塊側壁浮在淺色桌面上，背光面會收到桌面反光。底色越淺、太陽越高，反光越強；深色底幾乎沒有。
export const tableBounce = ({ sunI, sunEl, floorL }) => 0.5 * floorL * sunI * Math.sin(Math.max(0, sunEl) * Math.PI / 180) / Math.PI;

// 回傳要乘上的倍率。night 為 0–1 的入夜程度，夜景維持原本的燈光設定。
export function lightBalance(style, elevation, night = 0, amount = 1) {
  const k = KEEP[style] || KEEP.base, day = (1 - night) * amount;
  // 太陽越低，天空也越暗。原本只有直射光變弱，環境光不變，黃昏的長影因此消失。
  const low = style === 'ink' ? 0 : 1 - sstep(8, 38, elevation);
  const mix = (v) => 1 + (v - 1) * day;
  return {
    hemi: mix(k.hemi * (1 - 0.30 * low)), env: mix(k.env * (1 - 0.38 * low)),
    fill: mix(k.fill), sun: mix(k.sun * (1 + 0.10 * low)),
    // 影子偏冷、反光偏暖，拉開受光面與陰影的色溫。
    cool: style === 'ink' ? 0 : 0.34 * day,
  };
}
