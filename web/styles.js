// 風格 preset：同一份幾何，只換材質、光、外殼。
// 每種風格的 day／night 是同一組鍵值，main.js 用 lerp(t) 平滑過渡（t=0 白天、1 晚上）。
// 光的方向用方位角 az（從北順時針，度）與仰角 el（度）。
//
// 地層 strata：[[顏色, 相對厚度], ...] 由上往下；mode
//   'follow'＝上層順著地表、往下漸成水平（土層＋岩層）
// 2026-12-11 第三輪：苔蘚、桌上建築模型兩種已移除（使用者只留霧玻璃箱、樹脂沙層；舊版在 git 歷史 cae8385）。
// timeOfDay: true 的風格（白色漂浮）不用 day／night 兩組，而是由「時間」滑桿算太陽位置（main.js timeLook）。

export const STYLES = [
  {
    id: 'white', name: '白色漂浮', en: 'White Float', timeOfDay: true, float: true,
    terrain: { low: '#f3f2ee', high: '#f6f5f2', slope: '#ecebe6', rough: 0.92 },
    // 全白：只用灰階差與高低差區分（路面略灰、綠地與鋪面幾乎同白）
    ground: { road: '#c5c3be', trail: '#d6d4cf', green: '#eeefe9', paved: '#e4e3de', curb: 0.5, grain: 0.03, lamp: '#ffe2b8', lampI: 0.35 },
    building: { color: '#fbfbf9', rough: 0.82 },
    tree: { color: '#ebece7' },
    water: { color: '#cbdee6', rough: 0.12, opacity: 0.6, wall: '#9dbccb', wallOpacity: 0.72 },
    wall: { mode: 'follow', scale: 1.4,
      strata: [['#f1f0ec', 5], ['#e3e2dd', 0.5], ['#f3f2ee', 4], ['#e6e5e0', 0.5], ['#efeeea', 6], ['#e1e0db', 0.5]] },
    base: null,                       // 沒有底座：方塊懸空
    // 第四輪柔光：地面影子改用烘焙模糊貼圖（baked，blur＝小／大半徑，單位為貼圖像素，1 px ≈ 0.008 單位）；自陰影 PCF 半徑 3
    floor: { shadowOnly: true, baked: true, gap: 0.34, shadow: 0.38, blur: [4.5, 22], contact: 0.1 },
    shadowRadius: 3,
    shell: { kind: 'clear', toggle: true, color: '#ffffff', opacity: 0.1, envI: 1.2, edge: '#9fb0bc', edgeOp: 0.75, pad: 0.03 },
    // timeLook 用到的白天／夜晚環境（太陽方位仰角另算）
    day: { bg: '#f4f3f0', sky: '#ffffff', gnd: '#b8b0a3', hemiI: 0.45, rimI: 0.2, env: 0.3, exposure: 1.0 },
    night: { bg: '#2a3039', sky: '#6d7f9c', gnd: '#1b1f26', hemiI: 0.35, rimI: 0.25, env: 0.08, exposure: 1.15, sun: '#a9c2ff', sunI: 0.9, sunAz: 35, sunEl: 48 },
  },
  {
    id: 'fog', name: '霧玻璃箱', en: 'Mist Glass',
    terrain: { low: '#a9bacb', high: '#cdd8e3', slope: '#8497ab', rough: 0.95 },
    ground: { road: '#62758a', trail: '#9aa9b8', green: '#9db4ad', paved: '#b9c5d1', curb: 0.35, grain: 0.06, lamp: '#ffd9a0', lampI: 0.5 },
    building: { color: '#eef3f7', rough: 0.55 },
    tree: { color: '#7f95aa' },
    water: { color: '#c7d9e6', rough: 0.15 },
    wall: { mode: 'follow', scale: 1.0,
      strata: [['#8fa2b6', 2], ['#b9c7d5', 5], ['#9aacbf', 3], ['#cbd6e1', 6], ['#8799ad', 2], ['#b2c1cf', 7], ['#7d90a5', 3]] },
    base: { color: '#f4f6f8', rough: 0.4, h: 0.05, grow: 1.035 },
    floor: { color: '#e4ebf1', shadow: 0.18 },
    shell: { kind: 'transmission', color: '#f2f8ff', rough: 0.04, thickness: 0.02, ior: 1.45, attn: '#e8f2ff', spec: 0.35, envI: 0.25, edge: '#ffffff', edgeOp: 0.85, pad: 0.02 },
    day: {
      bg: '#d9e2ea', fog: '#d9e2ea', fogD: 0.07,
      sun: '#fff4e6', sunI: 2.4, sunAz: 205, sunEl: 38,
      sky: '#eaf2ff', gnd: '#c9d3dc', hemiI: 1.1, rim: '#ffffff', rimI: 0.5,
      env: 0.7, exposure: 1.0, win: 0.0, floorK: 1.0,
    },
    night: {
      bg: '#101a28', fog: '#14223a', fogD: 0.075,
      sun: '#9db6ff', sunI: 0.45, sunAz: 40, sunEl: 52,
      sky: '#3a4f78', gnd: '#0b1220', hemiI: 0.35, rim: '#7aa0ff', rimI: 0.35,
      env: 0.06, exposure: 1.1, win: 1.0, floorK: 0.3,
    },
  },
  {
    id: 'resin', name: '樹脂沙層', en: 'Resin & Sand',
    terrain: { low: '#d6b582', high: '#e5cc9c', slope: '#b5854f', rough: 0.9 },
    ground: { road: '#6e4a2c', trail: '#b8946a', green: '#a2aa6c', paved: '#c2a172', curb: 0.35, grain: 0.18, lamp: '#ffc477', lampI: 0.6 },
    building: { color: '#f2e9d8', rough: 0.6 },
    tree: { color: '#77884c' },
    water: { color: '#6fa3b0', rough: 0.1 },
    wall: { mode: 'follow', scale: 1.6,
      strata: [['#e8d3a8', 3], ['#c4703f', 1], ['#f1e4c6', 4], ['#8a5638', 1.2], ['#d9a85e', 2.5], ['#5e6f7d', 0.8], ['#efe1c2', 3], ['#a6432c', 1], ['#d2b27e', 3], ['#7d8c6a', 0.7], ['#ead9b6', 2.5], ['#b5673b', 1.5]] },
    base: { color: '#1c1a18', rough: 0.5, h: 0.035, grow: 1.05 },
    floor: { color: '#ece5d9', shadow: 0.22 },
    shell: { kind: 'transmission', color: '#fffaf0', rough: 0.03, thickness: 0.012, ior: 1.4, attn: '#ffe6bf', attnDist: 6, spec: 0.25, envI: 0.15, edge: '#fff6e2', edgeOp: 0.22, pad: 0.012, clearcoat: 1 },
    day: {
      bg: '#e9e3d8', fog: '#e9e3d8', fogD: 0.0,
      sun: '#fff1db', sunI: 2.8, sunAz: 235, sunEl: 42,
      sky: '#fbf4e8', gnd: '#cdbfa8', hemiI: 1.0, rim: '#fff4e0', rimI: 0.6,
      env: 1.0, exposure: 1.0, win: 0.0, floorK: 1.0,
    },
    night: {
      bg: '#17130f', fog: '#17130f', fogD: 0.0,
      sun: '#a4b8ff', sunI: 0.5, sunAz: 40, sunEl: 50,
      sky: '#3a3a52', gnd: '#120f0c', hemiI: 0.3, rim: '#ffb46a', rimI: 0.45,
      env: 0.07, exposure: 1.1, win: 1.0, floorK: 0.3,
    },
  },
];

// 夜間窗光（各風格共用；暖白＋少量冷白）
export const WINDOW = { warm: '#ffc77a', cool: '#cfe3ff', frac: 0.32 };
