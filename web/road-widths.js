// 路寬修正。圖資沒有標寬度或車道數時，生成器依道路等級給都市尺寸（省道 24 公尺、縣道 20 公尺）；
// 山路與老聚落實際只有 5–9 公尺，照用會讓房子站在路中間、髮夾彎糊成一團。
// 這裡只收窄「依等級推估」的路段，證據有三：兩側房屋的間距、橫向坡度、同等級而有標註的路段。有標註的寬度一律不動。
const GUESS = { trunk: 26, primary: 24, secondary: 20, tertiary: 14, unclassified: 8, residential: 6 };
const LEAST = { trunk: 9, primary: 7.6, secondary: 7, tertiary: 6.2, unclassified: 4.6, residential: 4.2 };
const HILL = { trunk: 10, primary: 8.6, secondary: 8.6, tertiary: 7.2, unclassified: 5.6, residential: 5 };

const MINOR = new Set(['residential', 'unclassified']);

export const guessed = (r) => !r.b && !!GUESS[r.c] && [1, 0.6].some((k) => Math.abs(r.w - GUESS[r.c] * k) < 0.06);
const middle = (list, q = 0.5) => { const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };

function edgeIndex(blds, cell = 20) {
  const grid = new Map();
  for (const b of blds) {
    const ring = b.on === undefined && !(b.min_h > 2.5) && b.rings?.[0];
    if (ring) for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      for (let u = Math.floor(Math.min(p[0], q[0]) / cell); u <= Math.floor(Math.max(p[0], q[0]) / cell); u++)
        for (let v = Math.floor(Math.min(p[1], q[1]) / cell); v <= Math.floor(Math.max(p[1], q[1]) / cell); v++) { const k = u + ',' + v; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([p, q]); }
    }
  }
  return (x, y) => {
    let best = cell;
    const u = Math.floor(x / cell), v = Math.floor(y / cell);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const [p, q] of grid.get((u + a) + ',' + (v + b)) || []) {
      const dx = q[0] - p[0], dy = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy));
    }
    return best;
  };
}

// 立體橋面另存一份資料。寬度同樣是推估時，跟著接在兩端的路收窄：同等級的路優先，兩端不同就取窄的。decks 會就地更新。
export function fitDecks(decks, roads) {
  const changed = [];
  for (const e of decks) {
    if (e.lanes || !(e.pts?.length > 1) || ![1, 0.6].some((k) => Math.abs(e.w - GUESS[e.c] * k) < 0.06)) continue;
    const ends = [e.pts[0], e.pts.at(-1)].map((p) => {
      const near = roads.filter((o) => !o.b && GUESS[o.c] && o.pts?.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3)), same = near.filter((o) => o.c === e.c);
      return Math.max(...(same.length ? same : near).map((o) => o.w));
    }).filter(Number.isFinite);
    const next = Math.max(Math.min(...ends), LEAST[e.c]);
    if (ends.length && next < e.w - 0.3) { changed.push({ class: e.c, name: e.name || '', from: e.w, to: next }); e.w = next; }
  }
  return changed;
}

// 同名同等級的路段一起判斷，寬度才會連續。回傳改動清單；roads 會就地更新。
export function fitRoads(roads, blds, ground) {
  const groups = new Map(), tagged = {}, named = {}, gap = edgeIndex(blds), changed = [];
  const length = (r) => r.pts.reduce((n, p, i) => i ? n + Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) : 0, 0);
  for (const r of roads) {
    if (!GUESS[r.c] || r.b || !(r.pts?.length > 1)) continue;
    if (!guessed(r)) { (tagged[r.c] ||= []).push(r.w); if (r.name) (named[r.c + r.name] ||= []).push(r.w); continue; }
    const k = [r.c, r.name || '', r.w].join('|');
    if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r);
  }
  for (const list of groups.values()) {
    const { c, w } = list[0], half = w / 2, near = [];
    let steep = 0, count = 0;
    for (const r of list) for (let i = 1; i < r.pts.length; i++) {
      const [x0, y0] = r.pts[i - 1], [x1, y1] = r.pts[i], L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(L / 6));
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, nx = -(y1 - y0) / (L || 1), ny = (x1 - x0) / (L || 1);
        count++;
        near.push(Math.min(half, gap(x, y)));
        const reach = Math.max(half, 8), slope = Math.abs(ground(x + nx * reach, y + ny * reach) - ground(x - nx * reach, y - ny * reach)) / (2 * reach);
        if (slope > 0.13) steep++;
      }
    }
    if (!count) continue;
    if (MINOR.has(c) && steep / count < 0.25) continue;   // 平地的巷道本來就接近這個寬度
    let next = w, why = '';
    const take = (value, reason) => { if (value < next - 0.3) { next = value; why = reason; } };
    const same = named[c + (list[0].name || '')];
    if (same) take(middle(same), '同名標註');
    else {
      const free = middle(near, 0.2); if (count >= 5 && free < half - 0.5) take(2 * free - 0.6, '房屋間距');   // 八成以上的路段讓得開房子
      if (steep / count >= 0.4) take(HILL[c], '橫向坡度');
      if (tagged[c]?.length >= 2 && w > 9) take(middle(tagged[c]) * 1.1, '同級標註');
    }
    next = Math.round(Math.max(LEAST[c], steep / count < 0.25 ? w * 0.55 : 0, next) * 10) / 10;
    if (next >= w - 0.3) continue;
    for (const r of list) r.w = next;
    changed.push({ class: c, name: list[0].name || '', from: w, to: next, why, metres: Math.round(list.reduce((n, r) => n + length(r), 0)) });
  }
  // 橋也常常沒標寬度。跟著兩端裡比較窄的那一邊收，不會在河上突然變成兩倍寬。
  for (const r of roads) if (r.b && [1, 0.6].some((k) => Math.abs(r.w - GUESS[r.c] * k) < 0.06) && r.pts?.length > 1) {
    const joined = [r.pts[0], r.pts.at(-1)].map((p) => Math.max(0, ...roads.filter((o) => o !== r && !o.b && GUESS[o.c] && o.pts?.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.5)).map((o) => o.w))).filter(Boolean);
    const next = joined.length ? Math.max(Math.min(...joined), LEAST[r.c]) : r.w;
    if (next < r.w - 0.3) { changed.push({ class: r.c, name: r.name || '', from: r.w, to: next, why: '橋面接續兩端', metres: Math.round(length(r)) }); r.w = next; }
  }
  return changed;
}

// 路寬修正後仍有一到四成的房子壓到路緣，中位約 1.8 公尺，是房屋與道路兩份圖資的套疊誤差。
// 把壓線的牆角垂直退到路緣外：不增減頂點，連棟共用的牆角會一起退；
// 要退超過 most、面積剩不到六成或輪廓會交錯的，整棟維持原樣。
const CARRIAGE = new Set([...Object.keys(GUESS), 'motorway', 'living_street', 'service']);
const signedArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
const crosses = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
const simple = (r) => { for (let i = 0; i < r.length; i++) for (let j = i + 2; j < r.length; j++) if (crosses(r[i], r[i + 1], r[j], r[(j + 1) % r.length])) return false; return true; };
const within = (r, x, y) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; return hit; };

// 最尖的牆角（度），忽略 0.4 公尺以下的短邊。
export function sharpCorner(ring) {
  const r = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.4; });
  return Math.min(...r.map((b, i) => { const a = r.at(i - 1), c = r[(i + 1) % r.length], u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]]; return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180 / Math.PI; }));
}
export function clearStreets(blds, roads, tanks = [], { gap = 0.35, most = 4.5, cell = 40 } = {}) {
  const grid = new Map(), done = new Map();
  for (const r of roads) if (CARRIAGE.has(r.c) && !r.b) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), h = (r.w || 6) / 2 + gap;
    if (L < 0.05) continue;
    const s = { a, h, L, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] };
    for (let u = Math.floor((Math.min(a[0], b[0]) - h) / cell); u <= Math.floor((Math.max(a[0], b[0]) + h) / cell); u++)
      for (let v = Math.floor((Math.min(a[1], b[1]) - h) / cell); v <= Math.floor((Math.max(a[1], b[1]) + h) / cell); v++) { const k = u + ',' + v; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); }
  }
  const retreat = (ring, [mx, my]) => {
    let moved = false;
    const out = ring.map((p) => {
      let [x, y] = p;
      for (let pass = 0; pass < 3; pass++) {
        let worst = 0.02, to = null;
        for (const { a, h, L, u } of grid.get(Math.floor(x / cell) + ',' + Math.floor(y / cell)) || []) {
          const along = (x - a[0]) * u[0] + (y - a[1]) * u[1], side = (y - a[1]) * u[0] - (x - a[0]) * u[1];
          if (along < 0 || along > L) {   // 路的端點或彎角：沿著遠離端點的方向退
            const t = along < 0 ? 0 : L, dx = x - a[0] - u[0] * t, dy = y - a[1] - u[1] * t, d = Math.hypot(dx, dy);
            if (d > 0.05 && h - d > worst) { worst = h - d; to = [x + dx / d * worst, y + dy / d * worst]; }
            continue;
          }
          const hand = Math.sign((my - a[1]) * u[0] - (mx - a[0]) * u[1]) || 1, need = h - hand * side;
          if (Math.abs(side) < h && need > worst) { worst = need; to = [x - u[1] * hand * need, y + u[0] * hand * need]; }
        }
        if (!to) break;
        [x, y] = to;
      }
      const d = Math.hypot(x - p[0], y - p[1]);
      if (d > most) return null;
      if (d) moved = true;
      return d ? [x, y] : p;
    });
    return moved && out.every(Boolean) ? out : null;
  };
  const centre = (r) => r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]);
  blds.forEach((b, id) => {
    const ring = b.rings?.[0];
    if (!ring || ring.length < 3 || b.rings.length > 1 || b.on !== undefined || b.lm || b.t || b.rect || b.min_h > 2.5) return;
    const area = signedArea(ring), mid = centre(ring), next = Math.abs(area) < 3000 && retreat(ring, mid);
    if (!next || signedArea(next) / area < 0.6 || ring.length < 60 && !simple(next)) return;
    if (sharpCorner(next) < 34 && sharpCorner(ring) >= 34) return;   // 切成尖角薄片比壓到路緣更難看
    b.rings = [next]; done.set(id, mid);
  });
  for (const b of blds) if (done.has(b.on)) { const next = b.rings?.length === 1 && retreat(b.rings[0], done.get(b.on)); if (next && signedArea(next) / signedArea(b.rings[0]) > 0.3) b.rings = [next]; }
  for (const t of tanks) if (done.has(t[4])) {
    const ring = blds[t[4]].rings[0], [mx, my] = centre(ring), d = Math.hypot(mx - t[0], my - t[1]) || 1, ok = (x, y) => [[t[2], 0], [-t[2], 0], [0, t[2]], [0, -t[2]]].every(([p, q]) => within(ring, x + p, y + q));
    for (let k = 0; k < d && !ok(t[0], t[1]); k += 0.5) { t[0] += (mx - t[0]) / d * 0.5; t[1] += (my - t[1]) / d * 0.5; }
  }
  return done.size;
}
