// 風格 preset：同一份幾何，只換材質、光、外殼、水體與建築質感（全風格選項統一）。
// 每種風格皆支援連續時間（日出→正午→日落→夜）、統一玻璃外殼開關、統一浮動開關與天氣系統。
// 光的方向用方位角 az（從北順時針，度）與仰角 el（度）。
//
// 基礎風格：
//   1. white   純白建築（細緻格柵刻線、柔光軟影）
//   2. paper   紙質透光（霧面美術紙／描圖紙肌理＋內部柔和暖白 LED 透光，非夕陽色調）
//   3. warm    夕陽暖光（象牙樹脂＋夕陽金暖內透光＋深霧面樹脂水體）
//   4. jade    翡翠切塊（淡青象牙實體方塊＋深翠半透明樹脂嵌水與透水剖面）
//   5. acrylic 日落壓克力（半透明霧面壓克力＋暖桃紅逆光＋深藍灰底板與細白路網刻線）
//   6. fog     霧玻璃箱（藍灰霧面＋磨砂玻璃外殼）
//   7. resin   樹脂沙層（地層色帶＋琥珀清透樹脂外殼）

export const STYLES = [
  {
    id: 'white', name: '純白建築', en: 'White Studio', timeOfDay: true, float: true,
    defaultTime: 0.4,
    terrain: { low: '#f3f2ee', high: '#f6f5f2', slope: '#ebeae5', rough: 0.92 },
    ground: { road: '#c4c2bc', trail: '#d8d6d0', green: '#eceee6', paved: '#e4e3de', curb: 0.52, grain: 0.03, lane: '#e8e7e2', laneI: 0.35, lamp: '#ffe2b8', lampI: 0.35 },
    building: { surface: 'plaster', color: '#f7f6f1', rough: 0.95, facade: 0.78, parapet: 0.75, interior: 0.0, sss: 0.0, paper: 0.0 },
    tree: { color: '#e9ebe5', flock: 0.45 },
    water: { color: '#c4dae4', deep: '#97b8c9', rough: 0.14, opacity: 0.66, wall: '#95b7c8', wallOpacity: 0.78, shore: '#e6eff3', shoreI: 0.35 },
    wall: { mode: 'follow', scale: 1.4,
      strata: [['#f1f0ec', 5], ['#e3e2dd', 0.45], ['#f3f2ee', 4], ['#e6e5e0', 0.45], ['#efeeea', 6], ['#e1e0db', 0.45]] },
    base: null,
    floor: { shadowOnly: true, baked: true, gap: 0.34, shadow: 0.38, blur: [4.5, 22], contact: 0.1 },
    shadowRadius: 3,
    shell: { kind: 'clear', toggle: true, color: '#ffffff', opacity: 0.1, envI: 1.2, edge: '#9fb0bc', edgeOp: 0.75, pad: 0.03 },
    day: { bg: '#f4f3f0', fog: '#f4f3f0', fogD: 0.0, sun: '#fff9f0', sunI: 2.8, sky: '#ffffff', gnd: '#b8b0a3', hemiI: 0.48, rim: '#ffffff', rimI: 0.22, env: 0.3, exposure: 1.0, floorK: 1.0 },
    night: { bg: '#0c1220', fog: '#0c1220', fogD: 0.0, sun: '#8eb4f0', sunI: 0.36, sunAz: 35, sunEl: 44, sky: '#446394', gnd: '#292018', hemiI: 0.24, rim: '#8bb0ff', rimI: 0.28, env: 0.08, exposure: 1.0, floorK: 0.14 },
  },
  {
    id: 'paper', name: '紙質透光', en: 'Translucent Paper', timeOfDay: true, float: true,
    defaultTime: 0.42,
    // 霧面象牙白美術紙／描圖紙建築模型：中性冷白展間光（不帶夕陽橘），建築由內向外柔散微透暖白紙燈光
    terrain: { low: '#ebe9e4', high: '#f2f0ec', slope: '#dfddd7', rough: 0.96 },
    ground: { road: '#d2cec6', trail: '#e1ded8', green: '#e2e5dc', paved: '#e7e4de', curb: 0.36, grain: 0.09, lane: '#f6f4ef', laneI: 0.48, lamp: '#ffdfa0', lampI: 0.95, warmBase: 0.62 },
    building: { color: '#f7f4ed', rough: 0.94, facade: 0.52, parapet: 0.68, interior: 0.0, paper: 1.0, paperColor: '#ffd485', sss: 0.0 },
    tree: { color: '#dfe0d6', flock: 0.55 },
    water: { color: '#2b323a', deep: '#1a1f26', rough: 0.34, metalness: 0.08, opacity: 0.96, wall: '#20262e', wallOpacity: 0.98, shore: '#dcd7cc', shoreI: 0.34, sheen: '#ffd282', sheenI: 0.14 },
    wall: { mode: 'follow', scale: 1.0,
      strata: [['#eceae4', 6], ['#dedbd3', 0.42], ['#f0eee8', 5], ['#dbd8cf', 0.42], ['#eae7e0', 7]] },
    base: { color: '#dedbd4', rough: 0.72, h: 0.028, grow: 1.024 },
    floor: { color: '#e8e7e3', shadow: 0.22 },
    shadowRadius: 3.4,
    shell: { kind: 'clear', toggle: true, color: '#ffffff', opacity: 0.08, envI: 1.0, edge: '#b5b2aa', edgeOp: 0.55, pad: 0.024 },
    day: { bg: '#e9e8e4', fog: '#e9e8e4', fogD: 0.0, sun: '#fffdf9', sunI: 2.15, sky: '#f8f9fc', gnd: '#c4bfb5', hemiI: 0.64, rim: '#fff9ed', rimI: 0.34, env: 0.24, exposure: 1.02, floorK: 1.0, duskWarm: 0.22 },
    night: { bg: '#0e131e', fog: '#0e131e', fogD: 0.0, sun: '#9ab4df', sunI: 0.34, sunAz: 35, sunEl: 46, sky: '#3e5478', gnd: '#2e2318', hemiI: 0.22, rim: '#ffdfa6', rimI: 0.26, env: 0.08, exposure: 1.0, floorK: 0.14 },
  },
  {
    id: 'warm', name: '暖色樹脂', en: 'Sunset Warmth', timeOfDay: true, float: true,
    defaultTime: 0.74,
    // 夕陽暖光模型：啞光象牙白樹脂＋夕陽金暖內透光＋深霧面樹脂水體
    terrain: { low: '#ded5c5', high: '#e8e0d2', slope: '#ccc0ab', rough: 0.88 },
    ground: { road: '#bfb29d', trail: '#d1c6b4', green: '#c4c9b0', paved: '#d5cbb9', curb: 0.44, grain: 0.05, lane: '#efe8db', laneI: 0.52, lamp: '#ffc668', lampI: 1.15, warmBase: 0.95 },
    building: { surface: 'resin', color: '#f0e3d0', rough: 0.48, facade: 0.76, parapet: 0.82, interior: 0.96, interiorColor: '#ffc77b', sss: 0.28, sssColor: '#ffd48a', paper: 0.0 },
    tree: { color: '#bab292', flock: 0.55 },
    water: { color: '#21272d', deep: '#12161b', rough: 0.26, metalness: 0.14, opacity: 0.97, wall: '#151a20', wallOpacity: 0.98, shore: '#d4c6b0', shoreI: 0.32, sheen: '#ffbe6b', sheenI: 0.12 },
    wall: { mode: 'follow', scale: 1.1,
      strata: [['#e0d6c4', 6], ['#cfc2ab', 0.4], ['#e4dccb', 5], ['#c8baa2', 0.45], ['#ddd2bf', 7]] },
    base: { color: '#211e1b', rough: 0.46, h: 0.036, grow: 1.032 },
    floor: { color: '#cfc9bf', shadow: 0.28 },
    shadowRadius: 2.5,
    shell: { kind: 'clear', toggle: true, color: '#fff8ec', opacity: 0.07, envI: 1.0, edge: '#b8aa94', edgeOp: 0.48, pad: 0.02 },
    day: { bg: '#ccc5bc', fog: '#ccc5bc', fogD: 0.0, sun: '#ffe3bd', sunI: 2.55, sky: '#fff2dc', gnd: '#7a6752', hemiI: 0.46, rim: '#ffe2b8', rimI: 0.35, env: 0.34, exposure: 1.02, floorK: 1.0, duskWarm: 1.0 },
    night: { bg: '#0c0f17', fog: '#0c0f17', fogD: 0.0, sun: '#9eb3d6', sunI: 0.32, sunAz: 35, sunEl: 46, sky: '#3a4a66', gnd: '#2f2014', hemiI: 0.22, rim: '#ffc985', rimI: 0.28, env: 0.08, exposure: 1.0, floorK: 0.12 },
  },
  {
    id: 'jade', name: '翡翠切塊', en: 'Jade Resin Block', timeOfDay: true, float: true,
    defaultTime: 0.42,
    // 淡青象牙實體切塊＋深翠半透明樹脂水塊（含剖面透水）＋圓潤微縮植絨樹
    terrain: { low: '#dfe8da', high: '#ebf2e6', slope: '#cdd9c7', rough: 0.90 },
    ground: { road: '#bec9ba', trail: '#d1dacb', green: '#d5e3cd', paved: '#d7dfd2', curb: 0.42, grain: 0.04, lane: '#eef4ea', laneI: 0.28, lamp: '#ffe6b0', lampI: 0.45 },
    building: { color: '#eef4e8', rough: 0.85, facade: 0.82, parapet: 0.82, interior: 0.0, sss: 0.12, sssColor: '#d9f2de', paper: 0.0 },
    tree: { color: '#dce6d5', flock: 0.65 },
    water: { color: '#267f83', deep: '#0e444e', rough: 0.09, metalness: 0.05, opacity: 0.80, wall: '#1a646e', wallOpacity: 0.88, shore: '#6dd1cc', shoreI: 0.72 },
    wall: { mode: 'follow', scale: 0.9,
      strata: [['#e0e9da', 8], ['#d2ddcc', 0.35], ['#e4ede0', 8], ['#cfd9c8', 0.35]] },
    base: null,
    floor: { color: '#d7ddd0', shadow: 0.28 },
    shadowRadius: 3.0,
    shell: { kind: 'clear', toggle: true, color: '#f2faf3', opacity: 0.08, envI: 1.0, edge: '#89aca0', edgeOp: 0.58, pad: 0.025 },
    day: { bg: '#d9dfd2', fog: '#d9dfd2', fogD: 0.0, sun: '#fff8ea', sunI: 2.35, sky: '#f1f8ec', gnd: '#8b9c86', hemiI: 0.50, rim: '#ebfff1', rimI: 0.28, env: 0.32, exposure: 0.98, floorK: 1.0, duskWarm: 0.45 },
    night: { bg: '#0b1619', fog: '#0b1619', fogD: 0.0, sun: '#88cfc9', sunI: 0.34, sunAz: 50, sunEl: 44, sky: '#33575f', gnd: '#241e16', hemiI: 0.22, rim: '#88ded3', rimI: 0.28, env: 0.08, exposure: 1.0, floorK: 0.14 },
  },
  {
    id: 'acrylic', name: '藍灰壓克力', en: 'Sunset Acrylic', timeOfDay: true, float: true,
    defaultTime: 0.72,
    // 半透明霧面壓克力高樓＋暖桃紅夕陽透射邊緣光＋深灰藍底板與細白路網刻線
    terrain: { low: '#435163', high: '#55657a', slope: '#364354', rough: 0.82 },
    ground: { road: '#9bb0c6', trail: '#72859a', green: '#4b5e72', paved: '#55677b', curb: 0.25, grain: 0.04, lane: '#eef4fa', laneI: 0.90, etch: 1.0, lamp: '#ffc0a6', lampI: 0.65 },
    building: { color: '#b4b8cc', rough: 0.34, facade: 0.50, parapet: 0.4, interior: 0.22, interiorColor: '#ffa894', sss: 1.15, sssColor: '#ff9682', paper: 0.0 },
    tree: { color: '#6f7e94', flock: 0.25 },
    water: { color: '#394a5e', deep: '#243140', rough: 0.16, metalness: 0.15, opacity: 0.93, wall: '#2a394b', wallOpacity: 0.96, shore: '#d5e2f0', shoreI: 0.92, sheen: '#ffb5a3', sheenI: 0.18 },
    wall: { mode: 'follow', scale: 1.0,
      strata: [['#404e60', 6], ['#54657a', 0.45], ['#374557', 5], ['#617286', 0.4], ['#303d4f', 7]] },
    base: { color: '#26303c', rough: 0.45, h: 0.032, grow: 1.028 },
    floor: { color: '#566375', shadow: 0.24 },
    shadowRadius: 2.2,
    shell: { kind: 'clear', toggle: true, color: '#ffe8e2', opacity: 0.09, envI: 1.1, edge: '#b5c4d8', edgeOp: 0.52, pad: 0.022 },
    day: { bg: '#748094', fog: '#828ba0', fogD: 0.042, sun: '#ffa08a', sunI: 2.45, sky: '#aebcd8', gnd: '#36415e', hemiI: 0.52, rim: '#ffb09c', rimI: 0.92, env: 0.46, exposure: 1.02, floorK: 0.85, duskWarm: 0.85 },
    night: { bg: '#0b111e', fog: '#0f1829', fogD: 0.042, sun: '#8ea9e6', sunI: 0.34, sunAz: 45, sunEl: 42, sky: '#38507d', gnd: '#2d1c17', hemiI: 0.24, rim: '#ffaa9e', rimI: 0.34, env: 0.10, exposure: 1.0, floorK: 0.14 },
  },
  {
    id: 'fog', name: '霧玻璃箱', en: 'Mist Glass', timeOfDay: true, float: true,
    defaultTime: 0.42,
    terrain: { low: '#a9bacb', high: '#cdd8e3', slope: '#8497ab', rough: 0.95 },
    ground: { road: '#62758a', trail: '#9aa9b8', green: '#9db4ad', paved: '#b9c5d1', curb: 0.35, grain: 0.06, lane: '#a7b8c9', laneI: 0.25, lamp: '#ffd9a0', lampI: 0.5 },
    building: { color: '#eef3f7', rough: 0.55, facade: 0.55, parapet: 0.5, interior: 0.0, sss: 0.0, paper: 0.0 },
    tree: { color: '#7f95aa', flock: 0.3 },
    water: { color: '#b4cddf', deep: '#88acc5', rough: 0.15, shore: '#d9e7f0', shoreI: 0.3 },
    wall: { mode: 'follow', scale: 1.0,
      strata: [['#8fa2b6', 2], ['#b9c7d5', 5], ['#9aacbf', 3], ['#cbd6e1', 6], ['#8799ad', 2], ['#b2c1cf', 7], ['#7d90a5', 3]] },
    base: { color: '#f4f6f8', rough: 0.4, h: 0.05, grow: 1.035 },
    floor: { color: '#e4ebf1', shadow: 0.18 },
    shell: { kind: 'transmission', toggle: true, color: '#f2f8ff', rough: 0.04, thickness: 0.02, ior: 1.45, attn: '#e8f2ff', spec: 0.35, envI: 0.25, edge: '#ffffff', edgeOp: 0.85, pad: 0.02 },
    day: { bg: '#d9e2ea', fog: '#d9e2ea', fogD: 0.06, sun: '#fff4e6', sunI: 2.5, sky: '#eaf2ff', gnd: '#c9d3dc', hemiI: 0.92, rim: '#ffffff', rimI: 0.5, env: 0.65, exposure: 1.0, floorK: 1.0, duskWarm: 0.5 },
    night: { bg: '#0c1422', fog: '#101a2d', fogD: 0.055, sun: '#90aee8', sunI: 0.34, sunAz: 40, sunEl: 46, sky: '#354f7d', gnd: '#291e16', hemiI: 0.24, rim: '#96b7ff', rimI: 0.28, env: 0.08, exposure: 1.0, floorK: 0.14 },
  },
  {
    id: 'resin', name: '樹脂沙層', en: 'Resin & Sand', timeOfDay: true, float: true,
    defaultTime: 0.42,
    terrain: { low: '#d6b582', high: '#e5cc9c', slope: '#b5854f', rough: 0.9 },
    ground: { road: '#6e4a2c', trail: '#b8946a', green: '#a2aa6c', paved: '#c2a172', curb: 0.35, grain: 0.18, lane: '#a6835c', laneI: 0.2, lamp: '#ffc477', lampI: 0.6 },
    building: { color: '#f2e9d8', rough: 0.6, facade: 0.6, parapet: 0.55, interior: 0.0, sss: 0.0, paper: 0.0 },
    tree: { color: '#77884c', flock: 0.35 },
    water: { color: '#6fa3b0', deep: '#467480', rough: 0.1, shore: '#b5d4db', shoreI: 0.35 },
    wall: { mode: 'follow', scale: 1.6,
      strata: [['#e8d3a8', 3], ['#c4703f', 1], ['#f1e4c6', 4], ['#8a5638', 1.2], ['#d9a85e', 2.5], ['#5e6f7d', 0.8], ['#efe1c2', 3], ['#a6432c', 1], ['#d2b27e', 3], ['#7d8c6a', 0.7], ['#ead9b6', 2.5], ['#b5673b', 1.5]] },
    base: { color: '#1c1a18', rough: 0.5, h: 0.035, grow: 1.05 },
    floor: { color: '#ece5d9', shadow: 0.22 },
    shell: { kind: 'transmission', toggle: true, color: '#fffaf0', rough: 0.03, thickness: 0.012, ior: 1.4, attn: '#ffe6bf', attnDist: 6, spec: 0.25, envI: 0.15, edge: '#fff6e2', edgeOp: 0.28, pad: 0.012, clearcoat: 1 },
    day: { bg: '#e9e3d8', fog: '#e9e3d8', fogD: 0.0, sun: '#fff1db', sunI: 2.75, sky: '#fbf4e8', gnd: '#cdbfa8', hemiI: 0.88, rim: '#fff4e0', rimI: 0.55, env: 0.85, exposure: 1.0, floorK: 1.0, duskWarm: 0.65 },
    night: { bg: '#0f0e12', fog: '#0f0e12', fogD: 0.0, sun: '#95ade0', sunI: 0.34, sunAz: 40, sunEl: 44, sky: '#373e59', gnd: '#2f2014', hemiI: 0.22, rim: '#ffc480', rimI: 0.30, env: 0.08, exposure: 1.0, floorK: 0.14 },
  },
  {
    id: 'slate', name: '岩灰藍', en: 'Slate', timeOfDay: true, float: true,
    defaultTime: 0.42,
    terrain: { low: '#6d7b8c', high: '#8998aa', slope: '#586678', rough: 0.72 },
    ground: { road: '#3a4654', trail: '#5e6d7e', green: '#5a736e', paved: '#778698', curb: 0.45, grain: 0.05, lane: '#a7b9cc', laneI: 0.42, lamp: '#ffd494', lampI: 0.95, warmBase: 0.28 },
    building: { color: '#d7e0ea', rough: 0.42, facade: 0.72, parapet: 0.65, interior: 0.22, interiorColor: '#ffd490', sss: 0.0, paper: 0.0 },
    tree: { color: '#4d6a66', flock: 0.32 },
    water: { color: '#416375', deep: '#243d4d', rough: 0.08, shore: '#8eb1c2', shoreI: 0.35, sheen: '#ffd294', sheenI: 0.55 },
    wall: { mode: 'follow', scale: 1.0,
      strata: [['#4d5c6e', 4], ['#627285', 1.2], ['#3f4d5e', 5], ['#708094', 0.8], ['#354252', 6]] },
    base: { color: '#1b222c', rough: 0.38, h: 0.036, grow: 1.032 },
    floor: { color: '#8d9baa', shadow: 0.24 },
    shadowRadius: 2.0,
    shell: { kind: 'clear', toggle: true, color: '#dce9f6', opacity: 0.08, envI: 1.0, edge: '#bfd2e6', edgeOp: 0.55, pad: 0.02 },
    day: { bg: '#8a99aa', fog: '#93a2b3', fogD: 0.048, sun: '#dbe8f8', sunI: 2.05, sky: '#b8c8db', gnd: '#4f5d6e', hemiI: 0.86, rim: '#cfe0f5', rimI: 0.72, env: 0.58, exposure: 1.02, floorK: 0.88, duskWarm: 0.45 },
    night: { bg: '#070d18', fog: '#0b1424', fogD: 0.052, sun: '#89a8e6', sunI: 0.36, sunAz: 42, sunEl: 44, sky: '#2e4670', gnd: '#2c1e14', hemiI: 0.24, rim: '#8fb4f2', rimI: 0.36, env: 0.12, exposure: 1.02, floorK: 0.14 },
  },
];

// 沿用白模的時間與外殼設定，材質和底板另配。
const studio = STYLES[0];
STYLES.push({
  ...studio, id: 'ink', name: '深底白模', en: 'Ink & Plaster', defaultTime: 0.26,
  terrain: { low: '#344b5a', high: '#5a6d76', slope: '#293e4c', rough: 0.97 },
  ground: { ...studio.ground, road: '#728994', trail: '#637681', green: '#33474a', paved: '#4e626c', lane: '#adcbd4', laneI: 0.38, curb: 0.26 },
  building: { ...studio.building, surface: null, color: '#fff8e9', rough: 0.96, facade: 0.45 },
  tree: { color: '#263a40', flock: 0.68 },
  water: { ...studio.water, color: '#344b55', deep: '#152730', rough: 0.48, opacity: 0.96, wall: '#25353b', shoreI: 0.21 },
  wall: { mode: 'follow', scale: 1, strata: [['#273741', 10], ['#26353f', 1]] },
  floor: { color: '#65605b', shadow: 0.35 },
  day: { ...studio.day, bg: '#676461', fog: '#727474', sun: '#ffe8c8', sunI: 3.0, sky: '#cde7ff', gnd: '#647885', hemiI: 0.55, rim: '#cfeaff', rimI: 0.48, env: 0.18, exposure: 0.95 },
}, {
  ...studio, id: 'city', name: '微縮街景', en: 'Miniature City',
  terrain: { low: '#ccc4af', high: '#99aa79', slope: '#859368', rough: 0.97 },
  ground: { ...studio.ground, road: '#888889', trail: '#c3b698', green: '#70945f', paved: '#beb6a9', laneI: 0.62 },
  building: { ...studio.building, surface: null, color: '#eee8db', facade: 1.3, rough: 0.69 },
  tree: { color: '#548457', flock: 0.7 },
  water: { ...studio.water, color: '#8dcaca', deep: '#447e91', opacity: 0.89, wall: '#486877' },
  wall: { mode: 'follow', scale: 1.5, strata: [['#a49a80', 8], ['#94896e', 3], ['#b3a88f', 5]] },
  base: { color: '#393937', rough: 0.83, h: 0.045, grow: 1.035 },
  floor: { color: '#dfdbd3', shadow: 0.28 },
  day: { ...studio.day, bg: '#dfdbd3', sun: '#fff1d8', hemiI: 0.62, env: 0.25 },
}, {
  ...studio, id: 'card', name: '白卡紙藝', en: 'Ivory Cardstock', defaultTime: 0.21,
  terrain: { low: '#efe6d3', high: '#fff9ea', slope: '#ded2bc', rough: 1 },
  ground: { ...studio.ground, road: '#cfc1a9', trail: '#ddd1bc', green: '#e8dfcb', paved: '#e5dac5', grain: 0.07, laneI: 0 },
  building: { ...studio.building, surface: 'paper', color: '#fff6df', rough: 1, facade: 0.27 },
  tree: { color: '#ebe2ce', flock: 0.5 },
  water: { ...studio.water, color: '#e2d6c0', deep: '#c8baa2', rough: 1, opacity: 1, wall: '#c8baa2', shore: '#fff8e6' },
  wall: { mode: 'follow', scale: 1, strata: [['#ebe0c9', 4], ['#b69d76', 0.65], ['#f6ebd6', 5], ['#c3ad87', 0.55]] },
  base: { color: '#ae8358', rough: 0.93, h: 0.032, grow: 1.024 },
  floor: { color: '#d7c7ac', shadow: 0.35 },
  shadowRadius: 2.2,
  day: { ...studio.day, bg: '#d7c7ac', sun: '#ffefd2', sunI: 2.85, env: 0.12, hemiI: 0.38, exposure: 0.94 },
});

// 新色票共用同一套素模幾何、光源和材質，避免切換配色時連動鏡頭或天氣。
function palette(id, name, building, land, tree, water, road, floor) {
  return {
    ...studio, id, name, palette: true,
    terrain: { ...studio.terrain, low: land, high: land, slope: tree },
    ground: { ...studio.ground, road, trail: road, lane: building, laneI: 0.2, green: tree, paved: land },
    building: { ...studio.building, surface: null, color: building, rough: 0.93, facade: 0.36 },
    tree: { ...studio.tree, color: tree },
    water: { ...studio.water, color: water, deep: water, wall: water, shore: building, opacity: 0.96, rough: 0.38 },
    wall: { mode: 'follow', scale: 1, strata: [[land, 10], [tree, 1]] },
    floor: { color: floor, shadow: 0.32 },
    day: { ...studio.day, bg: floor, fog: floor },
  };
}
STYLES.push(
  palette('moss', '山林青苔', '#eee8cf', '#8b9c78', '#365c49', '#8bc0ba', '#c5c3a0', '#d5d5c6'),
  palette('clay', '赤陶砂岩', '#c47755', '#ead1ad', '#897759', '#7caaac', '#f5e4c9', '#dfc3a6'),
  palette('rose', '櫻色石灰', '#efc6c3', '#e5d9d1', '#9f7683', '#a6bace', '#fff2e9', '#cfbbc0'),
  palette('blueprint', '群青藍圖', '#a9d9f0', '#203965', '#172d52', '#4377ab', '#688bbc', '#192743'),
  palette('graphite', '石墨黑', '#44474b', '#9b9b94', '#575e59', '#bec9c7', '#d4d2c8', '#b3afa7'),
);

export const THEME_GROUPS = {
  '素模': ['white', 'card', 'ink', 'graphite'],
  '配色': ['moss', 'clay', 'rose', 'blueprint', 'slate', 'city'],
  '材質': ['paper', 'warm', 'jade', 'resin', 'acrylic', 'fog'],
};

// 夜間窗光（各風格共用；暖白＋少量冷白）
export const WINDOW = { warm: '#ffc77a', cool: '#cfe3ff', frac: 0.32 };

// 建築模型「單色模式」推薦色票
export const MONO_PALETTE = [
  { id: 'ivory', name: '象牙白', color: '#f7f4ec' },
  { id: 'sage', name: '薄荷石膏', color: '#dbe7dc' },
  { id: 'terracotta', name: '暖陶土', color: '#d69072' },
  { id: 'mist', name: '霧藍灰', color: '#8da6bd' },
  { id: 'wood', name: '椴木色', color: '#d7be98' },
  { id: 'charcoal', name: '深炭模', color: '#3b4048' },
];

// 「迷你台灣 POI」9 大類建築模型色票（低飽和、對比清晰，像都市計畫建築模型）
export const POI_CATEGORIES = [
  { id: 'edu',    name: '學校校園', color: '#e3b548', on: true,  tier: 1 },
  { id: 'med',    name: '醫療院所', color: '#dc645a', on: true,  tier: 1 },
  { id: 'temple', name: '寺廟宗教', color: '#c44d34', on: true,  tier: 1 },
  { id: 'transit',name: '交通車站', color: '#3f7ab8', on: true,  tier: 1 },
  { id: 'park',   name: '公園運動', color: '#6ca077', on: true,  tier: 1 },
  { id: 'comm',   name: '商業百貨', color: '#de8c42', on: true,  tier: 2 },
  { id: 'life',   name: '超商生活', color: '#e8b882', on: false, tier: 2 },
  { id: 'civic',  name: '公部文教', color: '#736fa6', on: true,  tier: 3 },
  { id: 'safety', name: '警消防災', color: '#3e96a3', on: true,  tier: 3 },
];

// 「高度天際線」表現法推薦建築色帶（低矮街屋 → 中高樓 → 超高層地標）
export const HEIGHT_RAMPS = [
  { id: 'skyline', name: '霧藍天際', stops: ['#ebeae4', '#c5d4df', '#7ea1be', '#3c6794', '#1d375c'] },
  { id: 'amber',   name: '暖金銅階', stops: ['#efeae0', '#e3cfa9', '#d49d5d', '#b86238', '#7d2f22'] },
  { id: 'jade',    name: '翡翠等高', stops: ['#edf1ea', '#bad6c8', '#6aa899', '#2f7875', '#17484e'] },
  { id: 'crimson', name: '朱紅高塔', stops: ['#eeece8', '#e5cdc5', '#dc9583', '#cf5643', '#961e1b'] },
];
