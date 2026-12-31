import { attachCircuits, shopAt, switchSigns } from './shop-lighting.js';
// 臺灣街屋的程序化語彙：臨街透天、巷弄公寓、沿街大樓。
//
// 觀測（資料來源）：輪廓、高度、道路位置與等級、坡度、廟宇與公共設施標記。
// 推論（本檔規則）：哪面是正面、分幾戶、有沒有騎樓、窗型。
// 裝飾（固定種子）：鐵窗、遮雨棚、招牌底色、頂樓加蓋的位置與顏色；不含文字，不代表真實住戶。
// 條件不足或資料矛盾時保留原本的簡單輪廓，並記下原因。
import * as THREE from 'three';
import { S, sampleE, pointInPoly } from './geometry.js';

export const TYPE = { plain: 0, row: 1, walkup: 2, block: 3 };
export const WINDOW = { cage: 0, balcony: 1, ribbon: 2, punched: 3, curtain: 4 };
const PUBLIC = new Set(['edu', 'med', 'temple', 'transit', 'civic', 'safety', 'park']);
const ROAD = { motorway: 0, trunk: 0.4, primary: 1, secondary: 0.96, tertiary: 0.9, residential: 0.62, unclassified: 0.56, living_street: 0.5, service: 0.3 };
const WIDTH = { primary: 20, secondary: 15, tertiary: 11, residential: 6.5, unclassified: 6, living_street: 5, service: 4 };

// 以整數座標與戶別為種子。同一棟房子重新裁切、重載或換畫質，外觀不變。
export function seed(x, y, k = 0) {
  let n = Math.imul(Math.round(x * 4) ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(Math.round(y * 4) + 0x165667b1, 0x85ebca6b) ^ Math.imul(k + 1, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
}
const signed = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
export const storeys = (h) => Math.max(1, Math.floor(h / 3.3 + 0.35));   // 與立面著色器的樓層切分相同

function roadIndex(roads, cell = 48) {
  const grid = new Map();
  for (const r of roads) {
    if (r.b || r.tunnel || !(r.c in ROAD) || !ROAD[r.c] || !r.pts) continue;
    const radius = (r.w || WIDTH[r.c] || 6) / 2;
    for (let i = 1; i < r.pts.length; i++) {
      const [x, y] = r.pts[i - 1], [u, v] = r.pts[i], L = Math.hypot(u - x, v - y);
      if (L < 0.5) continue;
      const seg = { x, y, ux: (u - x) / L, uy: (v - y) / L, L, radius, c: r.c }, pad = radius + 14;
      for (let a = Math.floor((Math.min(x, u) - pad) / cell); a <= Math.floor((Math.max(x, u) + pad) / cell); a++)
        for (let b = Math.floor((Math.min(y, v) - pad) / cell); b <= Math.floor((Math.max(y, v) + pad) / cell); b++) {
          const k = a * 65536 + b; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(seg);
        }
    }
  }
  return (x, y) => grid.get(Math.floor(x / cell) * 65536 + Math.floor(y / cell)) || [];
}

// 找一面牆所臨的道路：要在牆的正前方、大致平行，中間沒有別棟房子。
function facingRoad(near, picker, wall) {
  const { mx, my, nx, ny } = wall;
  let best = null;
  for (const s of near(mx + nx, my + ny)) {
    const t = Math.max(0, Math.min(s.L, (mx - s.x) * s.ux + (my - s.y) * s.uy));
    const dx = s.x + s.ux * t - mx, dy = s.y + s.uy * t - my, d = Math.hypot(dx, dy) || 1e-6, gap = d - s.radius;
    if (gap > 9 || (dx * nx + dy * ny) / d < 0.6 || Math.abs(s.ux * nx + s.uy * ny) > 0.45) continue;
    const score = ROAD[s.c] - Math.max(0, gap) / 16;
    if (best && score <= best.score) continue;
    let clear = true;
    for (const at of [0.8, gap * 0.5, gap - 0.2]) if (at > 0.7 && picker.pick(mx + nx * at, my + ny * at, 0) >= 0) clear = false;
    if (clear) best = { score, gap, c: s.c, width: s.radius * 2 };
  }
  return best;
}

export function survey({ blds, surf, roads, picker, inside = () => true, reserved = () => false }) {
  const near = roadIndex(roads), info = new Array(blds.length).fill(null), skipped = {}, hosts = new Set();
  const skip = (why) => { skipped[why] = (skipped[why] || 0) + 1; };
  const ground = (x, y) => sampleE(surf.E, surf.half, surf.N, x, y);
  for (const b of blds) if (b.on !== undefined) hosts.add(b.on);
  blds.forEach((b, id) => {
    if (b.on !== undefined) return;
    const ring = b.rings?.[0];
    if (b.lm || b.t) return skip('地標與廟宇保留專用模型');
    if (!ring || ring.length < 3 || b.min_h > 0) return skip('輪廓不完整或懸空量體');
    if (PUBLIC.has(b.poi) || b.school) return skip('公共設施不套用民宅語彙');
    const n = storeys(b.h), A = Math.abs(signed(ring));
    if (n < 2 || b.h < 5.6) return skip('平房或高度不足');
    if (A < 22 || A > 2600) return skip('面積過小或過大');
    if (ring.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > surf.half - 1.5) || reserved(...ring[0])) return skip('貼近切塊邊緣或特製地點');
    const turn = signed(ring) > 0 ? 1 : -1, walls = [];
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 2.6) return;
      const tx = (q[0] - p[0]) / L, ty = (q[1] - p[1]) / L, nx = turn * ty, ny = -turn * tx, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      walls.push({ i, p, q, L, tx, ty, nx, ny, mx, my, party: picker.pick(mx + nx * 0.9, my + ny * 0.9, 0) >= 0 });
    });
    let front = null;
    for (const w of walls) {
      if (w.party || w.L < 3.2) continue;
      const road = facingRoad(near, picker, w);
      if (road && (!front || road.score + Math.min(w.L, 20) / 80 > front.road.score + Math.min(front.L, 20) / 80)) front = { ...w, road };
    }
    // 進深：從正面中點往內走到出界為止。
    let depth = 0;
    const face = front || walls.filter((w) => !w.party).sort((a, c) => c.L - a.L)[0];
    if (!face) return skip('四面都貼著鄰房');
    while (depth < 40 && pointInPoly(face.mx - face.nx * (depth + 0.5), face.my - face.ny * (depth + 0.5), b.rings)) depth += 0.5;
    const units = face.L <= 7.6 ? 1 : Math.max(2, Math.round(face.L / 4.9)), unit = face.L / units;
    const s = seed(ring[0][0], ring[0][1]), arterial = front && (front.road.width >= 7.5 || ROAD[front.road.c] >= 0.9);
    let type = TYPE.block, sure = 0.5;
    if (n <= 5 && depth <= 26 && (face.L <= 7.6 || (arterial && depth >= 7))) { type = TYPE.row; sure = face.L <= 7.6 && walls.some((w) => w.party) ? 0.9 : 0.65; }
    else if (n >= 3 && n <= 6 && face.L >= 7.6 && depth >= 6.5 && A <= 900) { type = TYPE.walkup; sure = n >= 4 && n <= 5 ? 0.8 : 0.6; }
    else if (n > 6) { type = TYPE.block; sure = 0.6; }
    else sure = 0.35;
    if (!front) sure -= 0.15;
    if (sure < 0.35) return skip('類型證據不足');
    const rec = { id, type, sure, storeys: n, storeyH: b.h / n, face, walls, depth, units, unit, seed: s, arcade: null, roofFree: !hosts.has(id), area: A,
      window: type === TYPE.row ? (s < 0.42 ? WINDOW.balcony : s < 0.68 ? WINDOW.punched : WINDOW.cage)
        : type === TYPE.walkup ? (s < 0.70 ? WINDOW.cage : WINDOW.balcony) : null };
    // 騎樓：主要道路或寬度 7.5 公尺以上、兩層以上、進深足夠、門前平坦，且後退後的牆仍在輪廓內。
    if (arterial && front && face.L >= 3.6 && depth >= 7.5 && b.h <= 62) {
      const D = Math.min(3.3, depth * 0.3), head = Math.min(rec.storeyH - 0.35, n > 6 ? 3.9 : 3.35);
      const z = [0, 0.5, 1].flatMap((k) => [0, D].map((d) => ground(face.p[0] + (face.q[0] - face.p[0]) * k - face.nx * d, face.p[1] + (face.q[1] - face.p[1]) * k - face.ny * d)));
      const flat = Math.max(...z) - Math.min(...z) <= 0.7;
      const fits = [0.06, 0.5, 0.94].every((k) => pointInPoly(face.p[0] + (face.q[0] - face.p[0]) * k - face.nx * (D + 0.4), face.p[1] + (face.q[1] - face.p[1]) * k - face.ny * (D + 0.4), b.rings));
      const open = seed(face.mx, face.my, 5) < 0.94;
      if (!flat) skip('門前坡度過大，不做騎樓'); else if (!fits) skip('輪廓凹折，不做騎樓'); else if (!open) skip('示意：騎樓封閉');
      else if (head >= 2.5 && [face.p, face.q].every((c) => inside(...c))) rec.arcade = { p: face.p, q: face.q, depth: D, head, units, floor: Math.max(...z) + 0.1 };
    }
    info[id] = rec;
    if (rec.arcade) b.arcade = rec.arcade; else delete b.arcade;
    b.window = rec.window;
  });
  const count = (t) => info.reduce((k, r) => k + (r?.type === t), 0);
  return { info, skipped, counts: { row: count(TYPE.row), walkup: count(TYPE.walkup), block: count(TYPE.block), arcade: info.reduce((k, r) => k + !!r?.arcade, 0) } };
}

// ---------- 立體零件 ----------
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
// 每件 [形狀, 明暗, 中景留下的面]。方塊的六個面依序是右、左、上、下、前、後，每面四個頂點。
// 中景只留看得到的面：貼牆的背面、欄杆的端面與內側，在那個距離不到半個像素。
const RIGHT = 0, LEFT = 1, TOP = 2, UNDER = 3, FRONT = 4, BACK = 5, OPEN = [RIGHT, LEFT, TOP, UNDER, FRONT], AROUND = [RIGHT, LEFT, FRONT, BACK];
function merge(list, far = false) {
  const pos = [], nor = [], tone = [], idx = [];
  for (const [g, t, keep] of list) {
    for (const f of far && keep ? keep : [0, 1, 2, 3, 4, 5]) {
      const o = pos.length / 3;
      pos.push(...g.attributes.position.array.slice(f * 12, f * 12 + 12)); nor.push(...g.attributes.normal.array.slice(f * 12, f * 12 + 12));
      tone.push(t, t, t, t);
      idx.push(...Array.from(g.index.array.slice(f * 6, f * 6 + 6), (i) => i - f * 4 + o));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aTone', new THREE.Float32BufferAttribute(tone, 1)); g.setIndex(idx);
  return g;
}
// 局部座標：x 沿牆、y 向上、z 向街。尺寸為 1，由實例縮放；窗籠與陽台的厚度固定比例。
export const PARTS = {
  // 外推鐵窗：頂板、底板、兩側與正面直條。直條數固定，遠看成一片灰。
  cage: (far) => merge([[box(1, 0.05, 1, 0, 0.475, 0.5), 1, OPEN], [box(1, 0.06, 1, 0, -0.47, 0.5), 0.86, OPEN],
    ...[-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].map((x) => [box(0.028, 0.92, 0.05, x * 0.97, 0, 0.965), 0.8, [FRONT]]),
    ...[-1, 1].flatMap((s) => [0.33, 0.66].map((z) => [box(0.028, 0.92, 0.05, s * 0.485, 0, z), 0.74, [s > 0 ? RIGHT : LEFT]])), [box(0.98, 0.035, 0.05, 0, -0.06, 0.965), 0.8, [TOP, FRONT]]], far),
  balcony: (far) => merge([[box(1, 0.13, 1, 0, 0.065, 0.5), 0.94, OPEN], [box(1, 0.87, 0.1, 0, 0.565, 0.95), 1, [TOP, FRONT, BACK]], ...[-1, 1].map((s) => [box(0.03, 0.87, 0.9, s * 0.485, 0.565, 0.45), 0.92, [RIGHT, LEFT, TOP]])], far),
  awning: () => { const g = box(1, 0.06, 1, 0, 0, 0.5), a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, a.getY(i) - a.getZ(i) * 0.42); g.computeVertexNormals(); return merge([[g, 1]]); },
  board: (far) => merge([[box(1, 1, 1, 0, 0, 0.5), 1, OPEN], [box(0.80, 0.40, 0.06, 0, 0, 1.01), 1.5, [FRONT]], [box(1.01, 0.07, 1.04, 0, 0.48, 0.5), 0.72, OPEN]], far),   // 外框與淺色字帶，不寫字
  // 屋頂增建的外皮：浪板、一排窗、頂端出簷。厚度 0.06 公尺，貼在既有量體外。
  skin: (far) => merge([[box(1, 1, 1, 0, 0.5, 0.5), 0.84, [FRONT]], [box(1.03, 0.035, 7, 0, 0.99, 3), 1, OPEN], ...[-0.31, 0, 0.31].flatMap((x) => [[box(0.23, 0.38, 0.5, x, 0.56, 1.1), 0.88, [FRONT]], [box(0.20, 0.32, 0.5, x, 0.56, 1.25), 0.34, [FRONT]]])], far),
  // 開放式遮雨棚：四根柱子撐一片斜浪板。
  canopy: (far) => {
    const roof = box(1.04, 0.026, 1.05, 0, 0.93, 0), a = roof.attributes.position;
    for (let i = 0; i < a.count; i++) a.setY(i, a.getY(i) + a.getZ(i) * 0.10);
    roof.computeVertexNormals();
    return merge([[roof, 1], ...[-0.47, 0.47].flatMap((x) => [-0.47, 0.47].map((z) => [box(0.018, 0.92 + z * 0.10, 0.018, x, 0.46 + z * 0.05, z), 0.62, AROUND])), [box(0.95, 0.02, 0.02, 0, 0.86, 0.47), 0.62, [FRONT]], [box(0.95, 0.02, 0.02, 0, 0.77, -0.47), 0.62, [BACK]]], far);
  },
  cooler: (far) => merge([[box(1, 1, 1, 0, 0, 0.5), 1, OPEN], [box(0.62, 0.72, 0.04, -0.12, 0, 1.01), 0.5, [FRONT]]], far),
  // 頂樓加蓋：四面鐵皮牆加單斜屋頂，簷口外挑。
  shed: (far) => {
    const walls = box(0.96, 0.84, 0.96, 0, 0.42, 0), roof = box(1.02, 0.028, 1.03, 0, 0.89, 0), a = roof.attributes.position;
    for (let i = 0; i < a.count; i++) a.setY(i, a.getY(i) + a.getZ(i) * 0.15);
    roof.computeVertexNormals();
    // 前後各一排橫拉窗，遠看就不是實心方塊。
    const panes = []; for (const z of [0.482, -0.482]) for (const x of [-0.27, 0.27]) panes.push([box(0.36, 0.30, 0.012, x, 0.50, z), 0.34, [z > 0 ? FRONT : BACK]]);
    return merge([[walls, 0.80, AROUND], [roof, 1], ...panes], far);
  },
  // 樓梯間：門、側窗與出簷的水泥頂板，頂面積塵較深。
  stair: (far) => merge([[box(1, 0.94, 1, 0, 0.47, 0), 0.94, AROUND], [box(1.14, 0.075, 1.14, 0, 0.965, 0), 0.80], [box(1.02, 0.05, 1.02, 0, 0.025, 0), 0.62, AROUND], [box(0.34, 0.66, 0.04, 0.12, 0.33, 0.5), 0.36, [FRONT]], [box(0.04, 0.22, 0.34, 0.5, 0.62, -0.05), 0.34, [RIGHT]], [box(0.04, 0.22, 0.34, -0.5, 0.62, 0.1), 0.34, [LEFT]], [box(0.42, 0.20, 0.04, 0, 0.64, -0.5), 0.34, [BACK]]], far),
};
// 日曬後的浪板：鍍鋅與米白占多數，綠、藍、磚紅都偏灰。第一輪用新漆的飽和色，屋頂像散落的積木。
const SHEET = [0x9da09b, 0xb7b1a2, 0x71877a, 0xa9aaa3, 0x7f939b, 0x8b958a, 0x8d6455, 0xbbb7ab, 0x647a6d, 0x929996];
// 水泥粉光、洗石子、馬賽克磁磚與刷漆的樓梯間。
const STAIR = [0xa8a397, 0xb9b2a3, 0x96938b, 0xc4bba8, 0xb09a8a, 0x9fa9a2, 0xcac4b6, 0x8a8780];
const CLOTH = [0x2f6b57, 0x2d5f86, 0x9c3a2c, 0xc9c3b4, 0x7a8f86, 0xb98a4a];
const BOARD = [0xb5291f, 0xf0ebdc, 0xdca832, 0x1f6f5a, 0x1f4f86, 0xe8e2d2, 0xd8661f, 0x7d2430, 0xf2efe6];
const METAL = [0xb9bcb8, 0x8f9693, 0xd6d4cb, 0x6f7774, 0xa8a59a];

// 每個零件一列：位置、朝向、尺寸、顏色。純資料，方便在沒有顯示卡的環境檢查。
export function placeParts({ blds, tops, info, tanks = [], inside = () => true, picker, streetClear = () => true }) {
  const rows = { cage: [], balcony: [], awning: [], board: [], cooler: [], shed: [], canopy: [], skin: [], stair: [] };
  const tankAt = new Map();
  for (const [x, y, r, , host] of tanks) { if (!tankAt.has(host)) tankAt.set(host, []); tankAt.get(host).push([x, y, r]); }
  for (const rec of info) {
    if (!rec || rec.type === TYPE.plain) continue;
    const b = blds[rec.id], base = tops[rec.id] - b.h, wide = rec.window === WINDOW.cage ? 3.5 : rec.window === WINDOW.balcony ? 4.3 : 2.5;
    const put = (kind, w, u, z, out, W, H, D, color) => {
      const x = w.p[0] + w.tx * u + w.nx * out, y = w.p[1] + w.ty * u + w.ny * out;
      const ex = x + w.nx * (D + 0.25), ey = y + w.ny * (D + 0.25);
      if (![-1, 0, 1].every((k) => { const a = ex + w.tx * k * W / 2, c = ey + w.ty * k * W / 2; return inside(a, c) && picker.pick(a, c, 0) < 0; })) return false;
      rows[kind].push({ x, y, z, yaw: Math.atan2(w.nx, -w.ny), w: W, h: H, d: D, color, id: rec.id, circuit: kind === 'board' ? shopAt(b,x,y) : 0 });
      return true;
    };
    if (rec.type !== TYPE.block && rec.window !== null) for (const w of rec.walls) {
      if (w.party) continue;
      const cells = Math.max(1, Math.floor(w.L / wide + 0.5)), cw = w.L / cells, isFront = w.i === rec.face.i;
      for (let f = 1; f < rec.storeys; f++) for (let c = 0; c < cells; c++) {
        const u = (c + 0.5) * cw, z = base + f * rec.storeyH, k = seed(w.p[0] + c * 3.1, w.p[1] + f * 5.7, w.i), k2 = seed(w.p[0] + c * 1.7, w.p[1] + f * 2.3, w.i + 40);
        if (z + 2.8 > tops[rec.id] + 0.3) continue;
        if (rec.window === WINDOW.cage) {
          const half = Math.min(1.15, cw * 0.33);
          if (k < (isFront ? 0.62 : 0.4)) put('cage', w, u, z + 1.7, 0.02, 2 * half + 0.34, 1.86, 0.5 + 0.16 * k2, METAL[Math.floor(k2 * METAL.length)]);
          else if (k > 0.8) put('awning', w, u, z + 2.68, 0.02, 2 * half + 0.5, 1, 0.72, CLOTH[Math.floor(k2 * CLOTH.length)]);
          if (k2 > 0.72 && cw > 2.7) put('cooler', w, u + (half + 0.62) * (k > 0.4 ? 1 : -1) * Math.min(1, (cw / 2 - 0.45) / (half + 0.62)), z + 0.72, 0.05, 0.82, 0.58, 0.32, 0xd9d8d1);
        } else if (rec.window === WINDOW.balcony && isFront) {
          if (put('balcony', w, u, z + 0.02, 0, cw * 0.9, 1.12, 1.05, rec.seed < 0.2 ? 0xc9c0ae : 0xddd8cb) && k > 0.86) put('awning', w, u, z + 2.95, 0.02, cw * 0.88, 1, 1.15, CLOTH[Math.floor(k2 * CLOTH.length)]);
        } else if (rec.window === WINDOW.punched && k > 0.72) put('awning', w, u, z + 2.9, 0.02, Math.min(1.9, cw * 0.72), 1, 0.6, CLOTH[Math.floor(k2 * CLOTH.length)]);
      }
    }
    // 沿街的一樓：每戶一塊招牌底板，部分店家再撐出帆布。不寫字、不指名。
    if (rec.arcade && rec.face.road) {
      const w = rec.face, cw = w.L / rec.units;
      for (let c = 0; c < rec.units; c++) {
        const k = seed(w.p[0] + c * 7.3, w.p[1] - c * 2.9, 11), k2 = seed(w.p[0] + c * 7.3, w.p[1] - c * 2.9, 12), u = (c + 0.5) * cw, head = base + rec.arcade.head;
        if (k < 0.68) put('board', w, u, head + 0.56, 0.03, cw * (0.80 + 0.14 * k2), 0.78 + 0.34 * k2, 0.2, BOARD[Math.floor(k2 * 97) % BOARD.length]);
        if (k >= 0.68 && k2 > 0.3 && streetClear(   /* 招牌與帆布二選一：疊在一起從上方看像一張長椅 */w.p[0] + w.tx * u + w.nx * 1.3, w.p[1] + w.ty * u + w.ny * 1.3, 0.1)) put('awning', w, u, head - 0.02, 0.02, cw * 0.86, 1, 1.25, CLOTH[Math.floor(k * 89) % CLOTH.length]);
      }
    }
    // 屋頂：樓梯間與鐵皮加蓋，只放在五層以下、輪廓內、避開既有水塔的位置。
    if (rec.roofFree && !b.low && rec.storeys <= 5 && rec.area > 30) {
      const w = rec.face, units = Math.min(rec.units, 14), cw = w.L / units, busy = tankAt.get(rec.id) || [];
      const roofBox = (kind, u, v, W, D, H, color, yaw) => {
        const cx = w.p[0] + w.tx * u - w.nx * v, cy = w.p[1] + w.ty * u - w.ny * v;
        for (const a of [-0.5, 0, 0.5]) for (const c of [-0.5, 0, 0.5]) if (!pointInPoly(cx + w.tx * a * (W + 0.3) - w.nx * c * (D + 0.3), cy + w.ty * a * (W + 0.3) - w.ny * c * (D + 0.3), b.rings)) return false;
        if (busy.some(([x, y, r]) => { const du = (x - cx) * w.tx + (y - cy) * w.ty, dv = (x - cx) * w.nx + (y - cy) * w.ny; return Math.abs(du) < W / 2 + r + 0.2 && Math.abs(dv) < D / 2 + r + 0.2; })) return false;
        rows[kind].push({ x: cx, y: cy, z: tops[rec.id], yaw: Math.atan2(w.nx, -w.ny) + yaw, w: W, h: H, d: D, color, id: rec.id });
        busy.push([cx, cy, Math.max(W, D) * 0.5]);
        return true;
      };
      const every = rec.type === TYPE.walkup ? Math.max(1, Math.round(9 / cw)) : 1;
      // 長排房屋不逐戶重複：同一棟最多幾件，位置錯開，避免屋頂像一排牙齒。
      const most = Math.min(6, 1 + Math.floor(units / every / 2.2)); let placed = 0;
      for (let c = 0; c < units && placed < most; c += every) {
        const u = Math.min(w.L - cw / 2, (c + every / 2) * cw), k = seed(w.p[0] + c * 5.1, w.p[1] + c * 3.7, 21), k2 = seed(w.p[0] - c * 2.1, w.p[1] + c * 9.1, 22);
        const W = Math.min(cw * every, 8.4) - 0.7, room = rec.depth - 1.2;
        if (k < 0.36 && room > 4.5) placed += roofBox(seed(w.p[0] + c * 3.3, w.p[1], 23) < 0.36 ? 'canopy' : 'shed', u, rec.depth * (k2 < 0.5 ? 0.42 : 0.57), W, Math.min(room * 0.74, 11), 2.3 + 0.5 * k, SHEET[Math.floor(k2 * SHEET.length)], k2 < 0.5 ? 0 : Math.PI);
        else if (k < 0.70 && room > 3.6) placed += roofBox('stair', u, rec.depth * (0.36 + 0.3 * k2), Math.min(2.3 + 0.7 * k2, W), Math.min(3.2 + k2, room * 0.5), 2.4 + 0.4 * k2, STAIR[Math.floor(k * 193) % STAIR.length], 0);
      }
    }
  }
  // 生成器放的屋頂增建原本是素面方塊，離鏡頭最近時最露餡：每面牆披上浪板、窗與出簷。
  blds.forEach((b, id) => {
    const host = b.on === undefined ? null : blds[b.on], ring = b.rings?.[0];
    if (!host || host.lm || host.t || b.h < 2 || b.h > 5.2 || host.h > 24 || ring.length > 6 || !inside(ring[0][0], ring[0][1])) return;
    const turn = Math.sign(ring.reduce((n, p, i) => { const q = ring[(i + 1) % ring.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) || 1;
    const color = SHEET[Math.floor(seed(ring[0][0], ring[0][1], 61) * SHEET.length)];
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 1.6) return;
      const nx = turn * (q[1] - p[1]) / L, ny = -turn * (q[0] - p[0]) / L;
      rows.skin.push({ x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, z: tops[id] - b.h, yaw: Math.atan2(nx, -ny), w: L + 0.1, h: b.h, d: 0.06, color, id });
    });
  });
  return rows;
}

// ---------- 顯示 ----------
// 只提交焦點附近的零件；接近時由牆面長出來，沒有突然出現的一格。
const LIMIT = { cage: 5200, balcony: 2600, awning: 2400, board: 1600, cooler: 1800, shed: 1500, canopy: 700, skin: 2600, stair: 1500 };
const ROOF = new Set(['shed', 'canopy', 'stair']), SHEETED = new Set(['shed', 'canopy', 'skin']);
// 中景的陰影圖一格約半公尺，鐵窗、招牌、冷氣與浪板外皮的影子畫不出來，只有這幾種還值得投影。
const CASTS_FAR = new Set(['balcony', 'awning', 'shed', 'canopy', 'stair']);
export function vernacularLayer(rows, { night = { value: 0 }, boardNight = night, signClock, lowPower = false, simplify = () => true } = {}) {
  const group = new THREE.Group(), grow = { value: 0 }, plain = { value: 0 }, paint = new THREE.Color(), parts = [];
  group.name = 'vernacular';
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3(), color = new THREE.Color();
  for (const [kind, list] of Object.entries(rows)) {
    if (!list.length) continue;
    const cap = Math.min(list.length, Math.round(LIMIT[kind] * (lowPower ? 0.35 : 1))), material = new THREE.MeshStandardMaterial({ roughness: kind === 'cage' ? 0.5 : 0.82, metalness: 0 });
    const lit = kind === 'board' ? 1 : 0, roof = ROOF.has(kind);
    material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uGrow: grow, uPlain: plain, uPlainC: { value: paint }, uPartNight: lit ? boardNight : night });
      sh.vertexShader = 'attribute float aTone; varying float vTone; varying float vPick; varying vec3 vRib; uniform float uGrow;\n' + sh.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed.${roof ? 'y' : 'z'} *= uGrow; vTone = aTone; vPick = fract(sin(dot(instanceMatrix[3].xz, vec2(1271.3, 3117.7))) * 4375.85); vRib = position * vec3(length(instanceMatrix[0].xyz), 1.0, length(instanceMatrix[2].xyz)) * 1000.0;`);
      sh.fragmentShader = 'varying float vTone; varying float vPick; varying vec3 vRib; uniform float uPlain, uPartNight; uniform vec3 uPlainC;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, uPlainC, uPlain) * vTone * mix(1.0, 0.66, uPartNight);' + (SHEETED.has(kind) ? ` { float along = abs(vRib.x) + abs(vRib.z) * step(vTone, 0.9); float w = fwidth(along); diffuseColor.rgb *= 1.0 - (vTone < 0.5 ? 0.0 : 0.16) * (1.0 - uPlain * 0.6) * (0.5 + 0.5 * cos(along * 12.566)) * (1.0 - smoothstep(0.14, 0.32, w)); }` : ''))
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uPartNight * ${lit ? 'step(0.35, vPick) * 1.35' : '0.08'};${roof || kind === 'skin' ? ' totalEmissiveRadiance += vec3(1.0, 0.66, 0.34) * step(vTone, 0.5) * step(0.64, vPick) * uPartNight * 0.85;' : ''}`);   // 約三分之一的頂樓房間夜裡有燈
      if(lit) switchSigns(sh,signClock);
    };
    material.customProgramCacheKey = () => 'vernacular-3' + kind + lit;
    const full = PARTS[kind](), mesh = new THREE.InstancedMesh(full, material, cap);
    mesh.name = kind; mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
    mesh.setColorAt(0, color.set(0xffffff));
    const slim=PARTS[kind](true);
    if(lit && signClock){
      const codes=new Uint16Array(cap);
      attachCircuits(full,codes);
      slim.setAttribute('aCircuit',full.getAttribute('aCircuit'));
    }
    group.add(mesh); parts.push({ mesh, list, cap, full, slim });
  }
  const at = new THREE.Vector3(Infinity, 0, Infinity), total = Object.values(rows).reduce((n, l) => n + l.length, 0);
  let radius = 0, hidden = new Set(), refills = 0;
  function fill(target, r) {
    const tx = target.x / S, ty = -target.z / S, rr = (r / S) ** 2;
    for (const { mesh, list, cap } of parts) {
      let near = list.filter((o) => !hidden.has(o.id) && (o.x - tx) ** 2 + (o.y - ty) ** 2 < rr);
      if (near.length > cap) near = near.map((o) => [(o.x - tx) ** 2 + (o.y - ty) ** 2, o]).sort((a, b) => a[0] - b[0]).slice(0, cap).map((e) => e[1]);
      const circuits=mesh.geometry.getAttribute('aCircuit');
      near.forEach((o, i) => {
        circuits?.setX(i,o.circuit);
        mesh.setMatrixAt(i, matrix.makeRotationY(o.yaw).scale(scale.set(o.w * S, o.h * S, o.d * S)).setPosition(o.x * S, o.z * S, -o.y * S));
        mesh.setColorAt(i, color.set(o.color));
      });
      if(circuits) circuits.needsUpdate=true;
      mesh.count = near.length;
      mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    }
    refills++;
  }
  return {
    group, total, parts,
    get stats() { return { total, refills, shown: parts.reduce((n, p) => n + p.mesh.count, 0) }; },
    hide(ids) { hidden = new Set(ids); radius = 0; },
    // 素模主題用建物本身的顏色，微縮街景才上色。
    restyle(style) { plain.value = style.id === 'city' ? 0 : 1; paint.set(style.building.color); },
    // 回傳 true 表示零件內容改變，陰影要跟著重畫。
    update(distance, target, enabled = true) {
      const t = Math.min(1, Math.max(0, (1.5 - distance) / 0.45)), k = enabled ? t * t * (3 - 2 * t) : 0, was = group.visible;
      grow.value = k; group.visible = k > 0.002;
      if (!group.visible) return was;
      const next = distance < 0.16 ? 0.3 : distance < 0.45 ? 0.6 : 1.1;
      if (next === radius && at.distanceToSquared(target) < (next * 0.18) ** 2) return !was;
      radius = next; at.copy(target); fill(target, next);
      const far = next > 1 && simplify();
      for (const p of parts) { p.mesh.geometry = far ? p.slim : p.full; p.mesh.castShadow = !far || CASTS_FAR.has(p.mesh.name); p.mesh.material.shadowSide = far ? THREE.DoubleSide : null; }
      return true;
    },
    dispose() { for (const { mesh, full, slim } of parts) { full.dispose(); slim.dispose(); mesh.material.dispose(); mesh.dispose(); } group.removeFromParent(); },
  };
}
