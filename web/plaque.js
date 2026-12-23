// 底座側面的小銘牌：地名與模型涵蓋的實際尺寸，像收藏品的底座標籤。不寫座標。
// 只有方形底座才有平整的面可以貼；圓形與手繪範圍、上了展示框的模型都略過。
import * as THREE from 'three';

const BRASS = { plate: '#b7945c', edge: '#8a6b3c', ink: '#33260f', metal: 0.42, rough: 0.40 };
const CARD = { plate: '#f4efe4', edge: '#cfc4b0', ink: '#6d6354', metal: 0, rough: 0.92 };
const STEEL = { plate: '#aeb4bb', edge: '#7b828b', ink: '#22272e', metal: 0.45, rough: 0.36 };
const TONE = { white: CARD, paper: CARD, card: CARD, clay: CARD, rose: CARD, fog: STEEL, slate: STEEL, blueprint: STEEL, graphite: STEEL };
export const plaqueTone = (style) => TONE[style] || BRASS;

const FONT = '"Songti TC","Noto Serif TC","Source Han Serif TC","PMingLiU",serif';
// 名稱過長時去掉副標與括號，仍過長就縮字，不截斷地名。
export function plaqueText(title, sizeM) {
  const name = String(title || '').split(/[｜|（(]/)[0].trim() || '某處';
  const km = sizeM / 1000;
  return { name, sub: `${Number.isInteger(km) ? km : km.toFixed(1)} 公里見方` };
}
// 鏡頭在模型的哪一側，牌子就貼在那一面：0 北、1 東、2 南、3 西。
export const plaqueSide = (azimuth) => ((Math.round(azimuth / 90) % 4) + 4) % 4;

export function createPlaque(title, sizeM) {
  const text = plaqueText(title, sizeM), W = 0.52, H = 0.114, cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * H / W);
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const face = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0 }), edge = new THREE.MeshStandardMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.007), [edge, edge, edge, edge, face, edge]); mesh.name = 'plaque'; mesh.receiveShadow = true;
  let drawn = null;
  function paint(style) {
    const t = plaqueTone(style); if (drawn === t) return; drawn = t;
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    g.fillStyle = t.plate; g.fillRect(0, 0, w, h);
    if (t.metal) { g.globalAlpha = 0.05; for (let i = 0; i < 240; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect(0, (i * 97) % h, w, 1); } g.globalAlpha = 1; }
    g.strokeStyle = t.edge; g.lineWidth = 3; g.strokeRect(14, 14, w - 28, h - 28);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 96; const spacing = text.name.length <= 8 ? 0.28 : 0.08, fit = () => { g.font = `600 ${size}px ${FONT}`; g.letterSpacing = `${size * spacing}px`; return g.measureText(text.name).width; };
    while (fit() > w * 0.86 && size > 34) size -= 4;
    // 字往下偏一點補一道亮邊，看起來是刻進去的。
    g.fillStyle = 'rgba(255,255,255,.38)'; g.fillText(text.name, w / 2 + size * spacing / 2, h * 0.42 + 2.5); g.fillStyle = t.ink; g.fillText(text.name, w / 2 + size * spacing / 2, h * 0.42);
    g.font = `500 36px ${FONT}`; g.letterSpacing = '6px'; g.fillStyle = t.ink; g.globalAlpha = 0.92; g.fillText(text.sub, w / 2 + 3, h * 0.77); g.globalAlpha = 1;
    map.needsUpdate = true; face.metalness = edge.metalness = t.metal; face.roughness = edge.roughness = t.rough; edge.color.set(t.edge);
  }
  function place(side, halfW, bottom) {
    const d = halfW + 0.0045, [x, z, r] = [[0, -d, Math.PI], [d, 0, Math.PI / 2], [0, d, 0], [-d, 0, -Math.PI / 2]][side];
    mesh.position.set(x, bottom + H / 2 + 0.030, z); mesh.rotation.y = r;
  }
  // 入夜時牌面留一點微光，地名才讀得到；亮度遠低於窗戶與路燈。
  // 白天貼在背光面時（shade = 1）補一點桌面反光，淺色底座上才不會留下一塊深色的板子。
  const glow = (night, shade = 0) => { face.emissiveIntensity = Math.max(0.30 * night, shade * (1 - night) * (drawn?.metal ? 0.14 : 0.36)); };
  return { mesh, paint, place, glow, text };
}
