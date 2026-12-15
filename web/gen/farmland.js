// 農田、魚塭與田間線形的純本地整理。輸入仍是圖磚原始資料；田行整形只供示意。
import { eligibleWater, mixedWater } from './pond-recovery.js';
import pc from 'polygon-clipping';
import { bbox, clipLine, Grid, lineLength, minRect, polyArea, simplifyLine, simplifyPoly } from './geom.js';
import { clipLineToRing } from '../shape-utils.js';

const MIN_FIELD_M2 = 350;
const MIN_POND_M2 = 50;
const MIN_HOLE_M2 = 12;
const CLOSE_M = 0.15;
// 只補約一個分類像素；較寬的空帶可能是農路、埤圳或非農地。
const MAX_FIELD_SEAM_M = 11;
const ROAD_CUT_M = 3;
const CANAL_CUT_M = 2;

const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < CLOSE_M;
const copy = (p) => [p[0], p[1]];
const round = (n) => Math.round(n * 10) / 10;
const roundRings = (rings) => rings.map((ring) => ring.map(([x, y]) => [round(x), round(y)]));
const asClosed = (ring) => ring.length > 1 && same(ring[0], ring[ring.length - 1]) ? ring : [...ring, ring[0]];
const toMP = (polys) => polys.map((rings) => rings.map(asClosed));
const fromMP = (mp) => (mp || []).map((rings) => rings.map((ring) => {
  const out = ring.map(copy);
  return out.length > 1 && same(out[0], out[out.length - 1]) ? out.slice(0, -1) : out;
}));
const safely = (fn, fallback) => { try { return fn(); } catch { return fallback; } };

// 自然模式只在農業證據充足的封閉街廓擴張。紅色為道路，其他障礙只阻隔，不算路界。
// 同一個佇列先做連通分區，再從既有田緣向外同步生長，記憶體與像素數成正比。
export function bridgeFields(rgba, blocked, size, k) {
  const count = size * size, flags = new Uint8Array(count), queue = new Int32Array(count);
  const STOP = 1, CROP = 2, SEEN = 4, BLOCK = 8, ROW = 16, COL = 32, GROWN = 64;
  for (let i = 0; i < count; i++) {
    if (blocked[i*4+3] || rgba[i*4+2]) flags[i] = STOP;
    else if (rgba[i*4] >= 74) flags[i] = CROP;
    else if (blocked[i*4+1] === 255) flags[i] = BLOCK; // OSM 已標示為耕地，仍需鄰近田區做種子。
  }
  const steps = [-1, 1, -size, size];
  for (let i = 0; i < count; i++) {
    if (flags[i] & (SEEN | STOP)) continue;
    let end = 1, fields = 0, mapped = 0, roads = 0, open = false;
    queue[0] = i;
    flags[i] |= SEEN;
    for (let j = 0; j < end; j++) {
      const n = queue[j], x = n % size;
      if (flags[n] & CROP) fields++;
      if (blocked[n*4+1]) mapped++;
      if (!x || x === size-1 || n < size || n >= count-size) { open = true; continue; }
      for (const step of steps) {
        const m = n + step;
        if (flags[m] & STOP) { if (blocked[m*4] > 128) roads++; continue; }
        if (flags[m] & SEEN) continue;
        flags[m] |= SEEN;
        queue[end++] = m;
      }
    }
    if (!open && (fields >= end * 0.60 || (mapped >= end * 0.70 && fields >= end * 0.30)) && roads >= Math.sqrt(end) * 1.5 &&
        end >= 350*k*k && end <= 120000*k*k) {
      for (let j = 0; j < end; j++) flags[queue[j]] |= BLOCK;
    }
  }
  // 未標記的開放區只橋接兩側都有稻田的短縫。不可跨過障礙、接續用補出的像素當證據。
  for (const step of [1, size]) for (let line = 0; line < size; line++) {
    let prev = -1;
    for (let j = 0, n = step === 1 ? line*size : line; j < size; j++, n += step) {
      if (flags[n] & STOP) prev = -1;
      if (!(flags[n] & CROP)) continue;
      if (prev >= 0 && j-prev-1 <= 12*k) {
        for (let d = 1; d < j-prev; d++) flags[n-d*step] |= step === 1 ? ROW : COL;
      }
      prev = j;
    }
  }
  let end = 0;
  for (let i = 0; i < count; i++) if (flags[i] & CROP) queue[end++] = i;
  for (let start = 0, d = 0; start < end && d < Math.ceil(32*k); d++) {
    const limit = end;
    while (start < limit) {
      const n = queue[start++];
      for (const step of steps) {
        const m = n + step;
        if (!(flags[m] & (BLOCK | ROW | COL)) || flags[m] & (CROP | GROWN)) continue;
        if (Math.abs(step) === 1 && Math.abs(n%size - m%size) > 1) continue;
        flags[m] |= GROWN;
        rgba[m*4] = rgba[n*4];
        rgba[m*4+1] = rgba[n*4+1];
        queue[end++] = m;
      }
    }
  }
}

function localPolys(geometry, P) {
  const project = (rings) => rings.map((ring) => ring.map(([lon, lat]) => P.fwd(lon, lat)));
  if (geometry?.type === 'Polygon') return [project(geometry.coordinates)];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates.map(project);
  return [];
}

function localLines(geometry, P) {
  const project = (line) => line.map(([lon, lat]) => P.fwd(lon, lat));
  if (geometry?.type === 'LineString') return [project(geometry.coordinates)];
  if (geometry?.type === 'MultiLineString') return geometry.coordinates.map(project);
  return [];
}

// 同一物件跨圖磚時僅在同 id 內聯集；絕不可把相鄰田區融合成一塊。
function groupedPolys(map, P, idProperty) {
  const grouped = new Map();
  for (const [tileId, features] of map || []) for (const feature of features) {
    const tagged = feature.properties?.[idProperty];
    const id = tagged == null || tagged === '' ? String(tileId) : String(tagged);
    let bucket = grouped.get(id);
    if (!bucket) grouped.set(id, (bucket = []));
    bucket.push(feature);
  }
  const out = [];
  for (const [id, features] of grouped) {
    // 在裁切前看來源面積，避免大養殖區穿過選框或圖磚邊界時被誤認為單口池。
    if (idProperty === 'osm_id' && features.some(f => Number(f.properties?.area_ha) > 2)) continue;
    const polys = features.flatMap((feature) => localPolys(feature.geometry, P)).filter((rings) => rings[0]?.length >= 3);
    if (!polys.length) continue;
    const merged = polys.length === 1 ? polys : fromMP(safely(() => pc.union(...toMP(polys)), toMP(polys)));
    const eligible = idProperty==='detect_id' && features.every(f=>eligibleWater(f.properties));
    const mixed = idProperty==='detect_id' && features.every(f=>mixedWater(f.properties));
    for (const rings of merged) out.push({ id: String(id), rings, eligible, mixed });
  }
  return out;
}

function clipPolys(polys, clip) {
  if (!polys.length) return [];
  return fromMP(safely(() => pc.intersection(toMP(polys), [asClosed(clip)]), []));
}

function cleanRing(ring) {
  const out = [];
  for (const point of ring) if (!out.length || !same(point, out[out.length - 1])) out.push(copy(point));
  if (out.length > 2 && same(out[0], out[out.length - 1])) out.pop();
  return out.length >= 3 ? out : null;
}

// 小孔多來自像素分類／拼磚毛邊；大孔是島、池埂或其他已知地物，必須保留。
function cleanPolygon(rings, tolerance, minArea, preserveHoles = false) {
  const outer = cleanRing(rings[0]);
  if (!outer) return null;
  const cleaned = [outer, ...rings.slice(1).map(cleanRing).filter(Boolean)];
  const base = [cleaned[0], ...cleaned.slice(1).filter((hole) => preserveHoles || Math.abs(polyArea([hole])) >= MIN_HOLE_M2)];
  const before = polyArea(base);
  if (!(before >= minArea)) return null;
  const simple = simplifyPoly(base, tolerance);
  if (!simple || simple.length !== base.length) return roundRings(base);
  const after = polyArea(simple);
  // 簡化一旦扭曲超過 8%，採用整理後原線，保留人工直角與狹長田。
  const kept = after >= minArea && Math.abs(after - before) / before <= 0.08 ? simple : base;
  return roundRings(kept);
}

function clipAndClean(item, clip, tolerance, minArea, preserveHoles = false) {
  const pieces = clipPolys([item.rings], clip);
  return pieces.map((rings) => cleanPolygon(rings, tolerance, minArea, preserveHoles)).filter(Boolean);
}

function pondConfirmed(osm, satellite) {
  const overlap = fromMP(safely(() => pc.intersection(toMP([osm]), toMP([satellite])), []));
  const overlapArea = overlap.reduce((sum, rings) => sum + polyArea(rings), 0);
  const osmArea = polyArea(osm);
  // 衛星面常橫跨多口池，只用來確認水體，絕不拿來填滿整區。
  return overlapArea >= 30 && overlapArea / osmArea >= 0.5;
}

// 一口 OSM 池可能剛好被相鄰的衛星水面切成數塊。以交集的聯集計覆蓋，
// 既不把重疊圖磚重複加總，也維持單一衛星面同樣的確認門檻。
function pondConfirmedBySatellite(osm, satellites) {
  if (satellites.length === 1) return pondConfirmed(osm, satellites[0]);
  const overlaps = [];
  for (const satellite of satellites) {
    const hit = fromMP(safely(() => pc.intersection(toMP([osm]), toMP([satellite])), []));
    if (hit.length) overlaps.push(...hit);
  }
  if (!overlaps.length) return false;
  const covered = fromMP(safely(() => pc.union(...toMP(overlaps)), []));
  const overlapArea = covered.reduce((sum, rings) => sum + polyArea(rings), 0);
  const osmArea = polyArea(osm);
  return overlapArea >= 30 && overlapArea / osmArea >= 0.5;
}

function farmLines(map, P, half, clipRing) {
  const lines = [];
  for (const features of map?.values?.() || []) for (const feature of features) {
    for (const raw of localLines(feature.geometry, P)) {
      const pieces = clipRing ? clipLineToRing(raw, clipRing) : clipLine(raw, half);
      for (const piece of pieces) {
        const line = simplifyLine(piece, 0.5);
        if (lineLength(line) >= 2) lines.push(line.map(([x, y]) => [round(x), round(y)]));
      }
    }
  }
  return lines;
}

function localOptionPolys(items) {
  const polys = [];
  for (const item of items || []) {
    // options 的每一項通常是一個外環；也容忍帶洞的 rings，避免呼叫端為了
    // 傳遞既有面資料另作轉換。
    const rings = item?.[0]?.[0]?.length === 2 ? item : [item];
    const clean = rings.map(cleanRing).filter(Boolean);
    if (clean.length) polys.push(clean);
  }
  return polys;
}

function lineMasks(lines, width) {
  const masks = [];
  for (const line of lines || []) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (length < 0.01) continue;
    const nx = -dy * width / length, ny = dx * width / length;
    // 相鄰線段的矩形在折點重疊，足以保持連通的切割帶，且不會把道路端點
    // 不必要地延伸到田區外。
    masks.push([[[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny],
      [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]]);
  }
  return masks;
}

function cutFields(fields, masks) {
  if (!masks.length) return fields;
  const index = new Grid(100);
  for (const rings of masks) index.insert(bbox(rings), rings);
  const cut = [];
  for (const field of fields) {
    const bounds = bbox(field.rings);
    const blockers = [...index.query(bounds)].filter((rings) => {
      const [x0, y0, x1, y1] = bbox(rings);
      return x0 < bounds[2] && x1 > bounds[0] && y0 < bounds[3] && y1 > bounds[1];
    });
    const pieces = blockers.length
      ? fromMP(safely(() => pc.difference(toMP([field.rings]), ...blockers.map((rings) => toMP([rings]))), []))
      : [field.rings];
    const kept = pieces.filter((rings) => polyArea(rings) >= MIN_FIELD_M2 && minRect(rings).W >= 6);
    kept.forEach((rings, n) => cut.push({ ...field, rings, id: kept.length === 1 ? field.id : `${field.id}:cut-${n + 1}` }));
  }
  return cut;
}

function cutPonds(ponds, masks) {
  if (!masks.length) return ponds;
  const index = new Grid(100);
  for (const rings of masks) index.insert(bbox(rings), rings);
  const cut = [];
  for (const pond of ponds) {
    const bounds = bbox(pond.rings);
    const blockers = [...index.query(bounds)].filter((rings) => {
      const [x0, y0, x1, y1] = bbox(rings);
      return x0 < bounds[2] && x1 > bounds[0] && y0 < bounds[3] && y1 > bounds[1];
    });
    const pieces = blockers.length
      ? fromMP(safely(() => pc.difference(toMP([pond.rings]), ...blockers.map((rings) => toMP([rings]))), []))
      : [pond.rings];
    for (const rings of pieces) if (polyArea(rings) >= MIN_POND_M2) cut.push({ ...pond, rings });
  }
  return cut;
}

function axisSpan(rings, c, s) {
  let low = Infinity, high = -Infinity;
  for (const ring of rings) for (const [x, y] of ring) {
    const v = -x * s + y * c;
    low = Math.min(low, v); high = Math.max(high, v);
  }
  return [low, high];
}

// 來源圖磚有時把同一排長田拆成兩個 field_id，中間留下不足一個分類像素的縫。
// 只補方向一致、長向確實重疊的相鄰田，且把補帶併回其中一塊；真正的道路與水圳
// 會在後續 blockers 再切開，故不會以補縫跨越已知線性地物。
function fillNearbyFieldSeams(fields) {
  const index = new Grid(100);
  for (const field of fields) {
    const [x0, y0, x1, y1] = bbox(field.rings);
    index.insert([x0 - MAX_FIELD_SEAM_M, y0 - MAX_FIELD_SEAM_M, x1 + MAX_FIELD_SEAM_M, y1 + MAX_FIELD_SEAM_M], field);
  }
  for (const field of fields) {
    const { angle, sourceId } = field;
    const c = Math.cos(angle), s = Math.sin(angle);
    const [u0, u1] = (() => {
      let low = Infinity, high = -Infinity;
      for (const ring of field.rings) for (const [x, y] of ring) {
        const u = x * c + y * s;
        low = Math.min(low, u); high = Math.max(high, u);
      }
      return [low, high];
    })();
    for (const other of index.query(bbox(field.rings))) {
      if (other === field || other.sourceId === sourceId || String(other.id) <= String(field.id)) continue;
      const oc = Math.cos(other.angle), os = Math.sin(other.angle);
      if (Math.abs(c * oc + s * os) < 0.94) continue;
      let ou0 = Infinity, ou1 = -Infinity;
      for (const ring of other.rings) for (const [x, y] of ring) {
        const u = x * c + y * s;
        ou0 = Math.min(ou0, u); ou1 = Math.max(ou1, u);
      }
      const seamU0 = Math.max(u0, ou0), seamU1 = Math.min(u1, ou1);
      if (seamU1 - seamU0 < 18) continue;
      const [v0, v1] = axisSpan(field.rings, c, s), [ov0, ov1] = axisSpan(other.rings, c, s);
      const gap = v0 > ov1 ? v0 - ov1 : ov0 > v1 ? ov0 - v1 : 0;
      if (!(gap > 0 && gap <= MAX_FIELD_SEAM_M)) continue;
      // minRect 角度會有極小浮點誤差；讓補帶各壓入 10cm，確保布林聯集
      // 接上兩邊田界，而非留下會被最小寬度規則丟棄的獨立細片。
      const a = (v0 > ov1 ? ov1 : v1) - 0.1, b = (v0 > ov1 ? v0 : ov0) + 0.1;
      const world = (u, v) => [u * c - v * s, u * s + v * c];
      const bridge = [[world(seamU0, a), world(seamU1, a), world(seamU1, b), world(seamU0, b)]];
      const joined = fromMP(safely(() => pc.union(toMP([field.rings]), toMP([bridge])), toMP([field.rings])));
      // 不接受意外拆裂或大幅外推；補帶面積有明確上限。
      if (joined.length === 1 && polyArea(joined[0]) <= polyArea(field.rings) + (seamU1 - seamU0) * MAX_FIELD_SEAM_M + 0.01) field.rings = joined[0];
    }
  }
  return fields;
}

// FTW 常把幾條相鄰長田連成帶凹槽的單一面。沿主軸分帶做多條剖線，
// 以多數剖線共同覆蓋的區間畫田。這些是視覺分塊，不計為新增的田區。
function fieldStrips(rings, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const outer = rings[0].map(([x, y]) => [x*c + y*s, y*c - x*s]);
  const world = (u, v) => [u*c - v*s, u*s + v*c];
  const [, low, , high] = bbox([outer]);
  const count = Math.max(1, Math.round((high - low) / 24));
  const width = (high - low) / count;
  // 保留可分辨的內部空地。剖線間只有一至兩個衛星像素的小缺口視作分類雜訊。
  const holes = rings.slice(1).filter(h => polyArea([h]) >= 350 && minRect([h]).W >= 15);
  const result = [];
  for (let k = 0; k < count; k++) {
    const v0 = low + k * width, v1 = v0 + width;
    const events = [];
    for (let i = 0; i < 7; i++) {
      const v = v0 + width * (i + 0.5) / 7;
      const hits = [];
      for (let a = 0, b = outer.length - 1; a < outer.length; b = a++) {
        const [x, y] = outer[a], [xx, yy] = outer[b];
        if ((y > v) !== (yy > v)) hits.push(x + (xx-x) * (v-y) / (yy-y));
      }
      hits.sort((a,b) => a-b).forEach((x,j) => events.push([x, j % 2 ? -1 : 1]));
    }
    let coverage = 0, start;
    const spans = [];
    for (const [u, delta] of events.sort((a,b) => a[0]-b[0])) {
      coverage += delta;
      if (coverage === 4 && delta > 0) start = u;
      if (coverage === 3 && delta < 0) {
        const last = spans.at(-1);
        if (last && start - last[1] <= MAX_FIELD_SEAM_M) last[1] = u;
        else spans.push([start, u]);
      }
    }
    for (const [u0,u1] of spans) {
      if ((u1-u0) * width < MIN_FIELD_M2 || u1-u0 < 12) continue;
      const box = [[world(u0,v0),world(u1,v0),world(u1,v1),world(u0,v1)]];
      // 保留投票出的直邊，裁回原輪廓會把像素凹槽重新帶進每一條田。
      if (!holes.length) result.push(box);
      else result.push(...fromMP(safely(() => pc.difference(box, ...holes.map(h => [h])), [])));
    }
  }
  return result;
}

// FTW 面在圖磚接縫或分類邊界偶有互蓋。保留先前面積較大的既有覆蓋，後者只取
// 未覆蓋部分；不做 buffer 或聯集，故不會跨越道路／大孔推斷新的田地。
function removeFieldOverlaps(fields) {
  const accepted = [];
  const index = new Grid(120);
  const ranked = fields.slice().sort((a, b) => {
    const area = polyArea(b.rings) - polyArea(a.rings);
    return area || String(a.id).localeCompare(String(b.id));
  });
  for (const field of ranked) {
    const bounds = bbox(field.rings);
    const blockers = [...index.query(bounds)].filter(other => {
      const b = bbox(other.rings);
      return b[0] < bounds[2] && b[2] > bounds[0] && b[1] < bounds[3] && b[3] > bounds[1];
    });
    const pieces = blockers.length
      ? fromMP(safely(() => pc.difference(toMP([field.rings]), ...blockers.map(other => toMP([other.rings]))), []))
      : [field.rings];
    // 裁完不可再次簡化或四捨五入，共用邊界才會吻合。
    const kept = pieces.filter(rings => polyArea(rings) >= MIN_FIELD_M2 && minRect(rings).W >= 6);
    kept.forEach((rings, n) => {
      const part = { ...field, rings, id: kept.length === 1 ? field.id : `${field.id}:clean-${n + 1}` };
      accepted.push(part);
      index.insert(bbox(rings), part);
    });
  }
  return accepted;
}

/**
 * 將 readVector 回傳的農業圖層轉為局部公尺幾何。
 * raw = { fields, aquaculture_ponds_osm, aquaculture_water_satellite, canals, farm_roads }
 * P 必須提供 fwd(lon, lat)，clipRing 為可選的局部公尺裁切環。
 * options.natural 預設為 true；roads 是 local pts[][]，buildings/water 是 local rings[][]。
 */
export function buildFarmland(raw, P, half, clipRing = null, options = {}) {
  const clip = clipRing?.length >= 3 ? clipRing : [[-half, -half], [half, -half], [half, half], [-half, half]];
  const natural = options.natural !== false;
  const fields = [];
  const candidates = groupedPolys(raw?.fields, P, 'field_id')
    .filter(item => {
      const [x0,y0,x1,y1] = bbox(item.rings);
      return x0 < half && x1 > -half && y0 < half && y1 > -half && polyArea(item.rings) >= MIN_FIELD_M2;
    }).map(item => ({ ...item, rect: minRect(item.rings) }));
  const axes = new Map();
  // 以周圍長田的方向估計田埂走向。四倍角讓垂直與平行的田區投同一票。
  for (const { rect: { cx,cy,L,W,ang } } of candidates) {
    if (L < 40 || L < 1.5 * W) continue;
    const weight = Math.min(150, L);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const key = `${Math.floor(cx/120)+i}/${Math.floor(cy/120)+j}`;
      const v = axes.get(key) || [0,0,0];
      v[0] += weight * Math.cos(4 * ang);
      v[1] += weight * Math.sin(4 * ang);
      v[2] += weight;
      axes.set(key, v);
    }
  }
  for (const item of candidates) {
    const { cx,cy,ang,L,W } = item.rect;
    const axis = axes.get(`${Math.floor(cx/120)}/${Math.floor(cy/120)}`);
    let angle = ang;
    if (axis && Math.hypot(axis[0], axis[1]) > 0.65 * axis[2]) {
      const dominant = Math.atan2(axis[1], axis[0]) / 4;
      const aligned = dominant + Math.round((ang - dominant) / (Math.PI / 2)) * Math.PI / 2;
      if (Math.abs(aligned - ang) * L < 18) angle = aligned;
    }
    const original = item.rings;
    const area = polyArea(original);
    // 依長寬與原面積內收外接矩形，限於單純田塊。真正的凹地與內洞保持原輪廓。
    if (natural && original.length === 1 && area >= L * W * 0.58 && W >= 9) {
      const c = Math.cos(angle), s = Math.sin(angle);
      const inset = (L + W - Math.sqrt((L-W)**2 + 4*area)) / 2;
      const ring = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j]) => {
        const u = i * (L-inset) / 2, v = j * (W-inset) / 2;
        return [cx + c*u - s*v, cy + s*u + c*v];
      });
      const overlap = clipPolys([original], ring).reduce((a, r) => a + polyArea(r), 0);
      if (overlap >= area * 0.78) item.rings = [ring];
    }
    const visual = natural && item.rings === original && original[0].length > 6
      ? fieldStrips(original, angle) : [item.rings];
    const pieces = visual.flatMap(rings => clipAndClean({ rings }, clip, natural ? 0.7 : 0, MIN_FIELD_M2, !natural));
    pieces.forEach((rings, index) => {
      const rect = minRect(rings);
      fields.push({ rings, angle: rect.ang, sourceId: item.id, id: pieces.length === 1 ? item.id : `${item.id}:${index + 1}` });
    });
  }

  const satellite = groupedPolys(raw?.aquaculture_water_satellite, P, 'detect_id');
  // 衛星水面常遠多於 OSM 魚塭；先依外框建索引，避免每一口池都掃過整個選區。
  // 實際確認仍以交集聯集覆蓋計算，避免切分或重疊面改變同一門檻。
  const satelliteIndex = new Grid(250);
  for (const item of satellite) {
    item.bounds = bbox(item.rings);
    satelliteIndex.insert(item.bounds, item);
  }
  const ponds = [];
  for (const item of groupedPolys(raw?.aquaculture_ponds_osm, P, 'osm_id')) {
    // 衛星缺資料與「非水面」不可區分，故沒有相符衛星面時保守略過，而非猜測池面。
    const [x0,y0,x1,y1] = bbox(item.rings);
    if (x0 > half || x1 < -half || y0 > half || y1 < -half) continue;
    const rect = minRect(item.rings);
    const area = polyArea(item.rings);
    if (area > 20000 || rect.L > 260 || area < rect.L * rect.W * 0.55) continue;
    const overlappingWater = [];
    for (const { bounds: b, rings } of satelliteIndex.query([x0, y0, x1, y1])) {
      if (b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0) overlappingWater.push(rings);
    }
    if (!pondConfirmedBySatellite(item.rings, overlappingWater)) continue;
    for (const rings of clipAndClean(item, clip, 0.45, MIN_POND_M2)) ponds.push({ rings });
  }

  const canals = farmLines(raw?.canals, P, half, clipRing);
  const farmRoads = farmLines(raw?.farm_roads, P, half, clipRing);
  const pondBlockers = natural ? [
    ...localOptionPolys(options.buildings),
    ...lineMasks([...farmRoads, ...(options.roads || [])], ROAD_CUT_M),
  ] : [];
  // 魚塭只信 OSM+衛星交集；即使兩者皆有資料，也不允許顯示穿越道路或建築。
  const visiblePonds = cutPonds(ponds, pondBlockers);
  const obstacles = natural && fields.length ? [
    ...localOptionPolys(options.buildings),
    ...localOptionPolys(options.water),
    ...visiblePonds.map(({ rings }) => rings),
    ...lineMasks([...farmRoads, ...(options.roads || [])], ROAD_CUT_M),
    ...lineMasks(canals, CANAL_CUT_M),
  ] : [];

  const complete = natural && options.cover && !Object.keys(raw?.missing || {}).length;
  return {
    fields: removeFieldOverlaps(cutFields(natural ? fillNearbyFieldSeams(fields) : fields, obstacles)),
    mixed: complete ? satellite.filter(s=>s.mixed).map(s=>s.rings) : [],
    candidates: complete ? satellite.filter(s=>s.eligible).map(s=>s.rings) : [],
    ponds: visiblePonds,
    pondBlockers,
    canals,
    farmRoads,
  };
}

// 只對既有池面調色。雙來源比對與池群推估分開，推估池不參與養殖設施放置。
export function pondSurfaces(ponds, basins, blockers = [], inferred = []) {
  const radius = 240, index = new Grid(radius), shapes = new Grid(radius);
  const matched = new Set(), surfaces = [];
  for (const pond of ponds) {
    const { cx, cy } = minRect(pond.rings);
    index.insert(bbox(pond.rings), { pond, cx, cy });
  }
  const sites = basins.map((rings,i) => {
    const { cx, cy, L, W, ang } = minRect(rings);
    const area = polyArea(rings);
    const regular = W >= 9 && L <= 260 && L <= 8*W && area >= 350 && area >= 0.62*L*W;
    const site = { rings, i, cx, cy, L, W, ang, regular };
    if (regular) shapes.insert([cx,cy,cx,cy],site);
    return site;
  });
  for (const site of sites) {
    const { rings, cx, cy, L, ang, regular } = site;
    // 狹長但確有模型岸線的池子可融入池群，仍不推估新池或設備。
    if (L > 320 || (L > 260 && (site.W < 15 || L > 12*site.W))) continue;
    const [x0,y0,x1,y1] = bbox(rings);
    let nearby = 0, hit = false;
    const box = [cx-radius,cy-radius,cx+radius,cy+radius];
    for (const { pond, cx: x, cy: y } of index.query(box)) {
      if (Math.hypot(cx-x,cy-y) <= radius) nearby++;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      if (pondConfirmed(pond.rings, rings)) {
        matched.add(pond);
        hit = true;
      }
    }
    if (!hit && nearby < 2) {
      // 以區內原有池子的排列為證據，不逐圈傳播。四倍角把平行和垂直視為同一組田向。
      let neighbors = 0, aligned = 0;
      for (const other of shapes.query(box)) {
        if (other === site || Math.hypot(cx-other.cx,cy-other.cy)>radius) continue;
        neighbors++;
        if (Math.cos(4*(other.ang-ang)) > 0.3) aligned++;
      }
      if (regular ? neighbors < 5 || (aligned < 3 && neighbors < 10)
          : neighbors < 10 || site.W < 7 || L > 9*site.W || polyArea(rings)<0.44*L*site.W) continue;
    }
    if (!hit) inferred.push(site.i);
    surfaces.push(rings);
  }
  for (const pond of ponds) if (!matched.has(pond)) surfaces.push(pond.rings);
  if (!blockers.length) return surfaces;
  return cutPonds(surfaces.map(rings => ({ rings })), blockers).map(p => p.rings);
}
