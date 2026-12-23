// 大學周邊：把圖磚裡只靠門牌猜的房屋，換成 scripts/campus 判讀的街屋、樓層、屋頂色、樹與鋪面。
// 只改校區資料範圍內的東西；有測繪輪廓的建物保留原形，只補樓高與顏色。
import catalog from './campuses/index.json' with { type: 'json' };
import { pointInPoly } from './geometry.js';

import { files } from './campuses/files.js';
export const known = Object.keys(files);
const ACADEMIC = 3.7, STOREY = 3.2;   // 校舍與街屋的每層高度，公尺

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const rgb = (hex) => [0, 2, 4].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));

export const nearby = (project, half) => catalog.filter(({ box: [w, s, e, n] }) => {
  const [x0, y0] = project(w, s), [x1, y1] = project(e, n);
  return x0 < half && x1 > -half && y0 < half && y1 > -half;
});

export async function loadCampuses({ project, half }) {
  const list = [];
  for (const row of nearby(project, half)) {
    const doc = (await files[row.id]()).default, [lon, lat] = doc.center, [kx, ky] = doc.metres;
    const at = (x, y) => project(lon + x / kx, lat + y / ky), [X, Y] = doc.extent, a = at(-X, -Y), b = at(X, Y);
    // 地面圖只存判讀結果：0 不改、1 鋪面、2 綠地、3 裸土
    list.push({ ...row, doc, at, covers: (x, y) => x > a[0] && x < b[0] && y > a[1] && y < b[1], from: a, to: b, ground: await decode(doc.ground) });
  }
  return list;
}
async function decode(data) {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return null;
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), im = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none' });
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const p = g.getImageData(0, 0, c.width, c.height).data, kind = new Uint8Array(c.width * c.height);
  // 調色盤：黑＝0、灰＝1、綠＝2、褐＝3
  for (let i = 0; i < kind.length; i++) { const r = p[i * 4], v = p[i * 4 + 1], b = p[i * 4 + 2]; kind[i] = r + v + b < 60 ? 0 : v > r + 40 ? 2 : r > b + 40 ? 3 : 1; }
  return { w: c.width, h: c.height, kind };
}

const middle = (ring) => { let x = 0, y = 0; for (const p of ring) { x += p[0]; y += p[1]; } return [x / ring.length, y / ring.length]; };
const pairs = (flat, at) => { const r = []; for (let i = 0; i < flat.length; i += 2) r.push(at(flat[i] / 10, flat[i + 1] / 10)); return r; };

// 算出要拿掉與新增的建物。與 settleHouses 同形，交給 applyHouses 套用。
export function settleCampus(list, blds, { half, inside = () => true }) {
  const drop = new Set(), added = [], cell = 24, grid = new Map(), miss = [];
  const key = (x, y) => Math.floor(x / cell) * 100003 + Math.floor(y / cell);
  blds.forEach((b) => {
    if (b.on !== undefined || !b.rings?.[0]) return;
    const X = b.rings[0].map((p) => p[0]), Y = b.rings[0].map((p) => p[1]);
    for (let i = Math.floor(Math.min(...X) / cell); i <= Math.floor(Math.max(...X) / cell); i++) for (let j = Math.floor(Math.min(...Y) / cell); j <= Math.floor(Math.max(...Y) / cell); j++) { const k = i * 100003 + j; (grid.get(k) || grid.set(k, []).get(k)).push(b); }
  });
  // 圖磚把有塔樓的建物拆成塔身與裙樓：塔身只由 high 清單修改。
  const tower = (b) => b.min_h > 0 || b.split === 'OSM building:part' && b.h > 60;
  const find = (x, y, high) => (grid.get(key(x, y)) || []).filter((b) => tower(b) === !!high && pointInPoly(x, y, b.rings));
  for (const { doc, at, covers } of list) {
    const guess = new Set(doc.guess), base = blds.find((b) => b.base !== undefined)?.base, lost = [];
    for (const b of blds) if (b.on === undefined && guess.has(b.src) && covers(...middle(b.rings[0]))) { drop.add(b); if (b.poi || b.pn || b.t) lost.push(b); }
    for (const [x, y] of doc.remove) for (const b of find(...at(x, y))) drop.add(b);
    for (const e of doc.edits) {
      const p = at(...e.at), hit = find(...p).filter((b) => !drop.has(b));
      if (!hit.length) { if (Math.max(Math.abs(p[0]), Math.abs(p[1])) < half) miss.push(e.name || e.at); continue; }
      for (const b of hit) edit(b, e, at);
    }
    blds.forEach((b) => { if (b.on !== undefined && blds[b.on].hip) drop.add(b); });   // 瓦頂上沒有加蓋
    for (const e of doc.high) for (const b of find(...at(...e.at), true)) edit(b, e, at);
    const put = (ring, more) => {
      if (ring.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > half - 0.6 || !inside(x, y))) return null;
      const b = { ...(base === undefined ? {} : { base }), rings: [ring], ...more }; added.push(b); return b;
    };
    for (const [f, sure, roof, flat] of doc.houses) put(pairs(flat, at), { h: +(f * STOREY + 0.4).toFixed(1), f, src: sure ? 'lot' : 'lot_est', tint: rgb(roof) });
    for (const t of doc.add) {
      const foot = at(...t.base), under = find(...foot).find((b) => !drop.has(b)) || added.find((b) => pointInPoly(...foot, b.rings)); if (!under) continue;
      put(t.ring.map(([x, y]) => at(x, y)), { h: t.h || +(t.f * ACADEMIC).toFixed(1), f: t.f, src: 'campus', min_h: under.h - 0.3, pn: t.name, poi: under.poi, tint: under.tint, wall: rgb(t.wall), school: 1 });
    }
    // 被換掉的房子若帶店名或設施標記，移到同位置的新房子
    for (const b of lost) {
      const [x, y] = middle(b.rings[0]); let best = null, near = 14;
      for (const n of added) { if (n.poi || n.school) continue; const q = middle(n.rings[0]), d = pointInPoly(x, y, n.rings) ? 0 : Math.hypot(q[0] - x, q[1] - y); if (d < near) { near = d; best = n; } }
      if (best) for (const k of ['poi', 'pn', 't']) if (b[k]) best[k] = b[k];
    }
  }
  return { drop, added, miss };
}
function edit(b, e, at) {
  if (e.rings) b.rings = e.rings.map((r) => pairs(r, at));
  if (e.roof) b.tint = rgb(e.roof);
  if (e.wall) b.wall = rgb(e.wall);
  if (e.school) b.school = 1;
  if (e.name && !b.t) b.pn = e.name;
  if (e.window) b.window = e.window;
  if (e.f || e.h) { b.h = e.h || +(e.f * ACADEMIC + 0.8).toFixed(1); if (e.f) b.f = e.f; b.src = 'campus'; }
  if (e.min_h) b.min_h = e.min_h;   // 懸空的天棚
  if (e.hip) { const [v, t] = e.hip, V = []; for (let i = 0; i < v.length; i += 3) V.push([...at(v[i] / 10, v[i + 1] / 10), v[i + 2] / 10]); b.hip = { V, T: t }; }
}

// 地面圖標為「不改」的地方沒有判讀結果，原本的樹要留著。
const unread = ({ ground: g, from, to }, x, y) => !!g && !g.kind[Math.min(g.h - 1, Math.floor((to[1] - y) / (to[1] - from[1]) * g.h)) * g.w + Math.min(g.w - 1, Math.floor((x - from[0]) / (to[0] - from[0]) * g.w))];
// 範圍內的樹改用影像上看到的樹冠；範圍外照舊。
export function campusTrees(list, trees, { half, inside = () => true }) {
  if (!list.length) return trees;
  const out = [];
  for (let i = 0; i < trees.length; i += 3) if (!list.some((c) => c.covers(trees[i], trees[i + 1]) && !unread(c, trees[i], trees[i + 1]))) out.push(trees[i], trees[i + 1], trees[i + 2]);
  for (const { doc, at } of list) for (let i = 0; i < doc.trees.length; i += 3) {
    const [x, y] = at(doc.trees[i] / 10, doc.trees[i + 1] / 10);
    if (Math.max(Math.abs(x), Math.abs(y)) < half - 1 && inside(x, y)) out.push(x, y, doc.trees[i + 2] / 10);
  }
  return new Float32Array(out);
}

// 地面遮罩：G＝綠地、B＝鋪面。車道、水面與球場不動。
export function paintCampus(list, image, half) {
  const { width: W, data } = image, k = 2 * half / W;
  for (const { ground, from, to } of list) {
    if (!ground) continue;
    const x0 = Math.max(0, Math.ceil((from[0] + half) / k)), x1 = Math.min(W, Math.floor((to[0] + half) / k)), y0 = Math.max(0, Math.ceil((half - to[1]) / k)), y1 = Math.min(W, Math.floor((half - from[1]) / k));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const o = (j * W + i) * 4; if (data[o] > 40) continue;
      const u = Math.floor((i * k - half - from[0]) / (to[0] - from[0]) * ground.w), v = Math.floor((to[1] - half + j * k) / (to[1] - from[1]) * ground.h), kind = ground.kind[v * ground.w + u];
      if (!kind) continue;
      data[o + 1] = kind === 2 ? 215 : 0; data[o + 2] = kind === 1 ? 190 : 0;
    }
  }
}
