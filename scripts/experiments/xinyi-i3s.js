// Vite 本機試驗，僅在 Worker 記憶體內解碼選區內葉節點。沿用 HTTP 快取，無額外儲存或模型匯出。
import pc from 'polygon-clipping';
import { Grid, bbox, polyArea, tmerc } from '../../web/gen/geom.js';

const root = 'https://www.historygis.udd.gov.taipei/arcgis/rest/services/Hosted/LOD1_2025/SceneServer/layers/0';

const area = multi => multi.reduce((sum, polygon) => sum + polyArea(polygon), 0);

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

// 每次建包一個 Worker。限制發送間隔、並行數及總量，不自動重試。
const budget = 48;
const stats = { requests: 0, bytes: 0, pages: 0, leaves: 0, selected: 0 };
let gate = Promise.resolve();
async function request(path) {
  assert(stats.requests < budget, '超過本次請求上限');
  stats.requests++;
  const slot = gate;
  gate = slot.then(() => new Promise(resolve => setTimeout(resolve, 250)));
  await slot;
  const response = await fetch(root + path, { signal: AbortSignal.timeout(15000) });
  assert(response.ok, '臺北市白模讀取失敗 ' + response.status);
  const data = new Uint8Array(await response.arrayBuffer());
  stats.bytes += data.length;
  if (data[0] !== 31 || data[1] !== 139) return data;
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function json(path) {
  return JSON.parse(new TextDecoder().decode(await request(path)));
}

async function pairs(items, task) {
  for (let i = 0; i < items.length; i += 2) {
    await Promise.all(items.slice(i, i + 2).map(task));
  }
}

// I3S 的四元數將盒軸轉到地心地固系。投影到選區東北平面後，
// 以分離軸測試略過沒有目標建物的盒子，保留投影與量化緩衝。
function intersects(obb, projection, targets) {
  const [lon, lat] = obb.center;
  const [cx,cy] = projection.fwd(lon,lat);
  const [x,y,z,w] = obb.quaternion;
  const l = lon*Math.PI/180, p = lat*Math.PI/180;
  const axes = [
    [1-2*(y*y+z*z), 2*(x*y+z*w), 2*(x*z-y*w)],
    [2*(x*y-z*w), 1-2*(x*x+z*z), 2*(y*z+x*w)],
    [2*(x*z+y*w), 2*(y*z-x*w), 1-2*(x*x+y*y)],
  ].map(([a,b,c],i) => {
    const h = obb.halfSize[i];
    return [h*(b*Math.cos(l)-a*Math.sin(l)),
      h*(c*Math.cos(p)-(a*Math.cos(l)+b*Math.sin(l))*Math.sin(p))];
  });
  const margin = 4 + Math.hypot(...obb.halfSize)*0.005;
  const tests = [[1,0],[0,1],...axes.map(([a,b]) => [-b,a])].map(([u,v]) =>
    [u,v,margin*Math.hypot(u,v)+axes.reduce((s,[a,b]) => s+Math.abs(u*a+v*b),0)]);
  return targets.some(([a,b,c,d]) => tests.every(([u,v,r]) =>
    Math.abs(u*((a+c)/2-cx)+v*((b+d)/2-cy)) <= r + Math.abs(u)*(c-a)/2 + Math.abs(v)*(d-b)/2));
}

// 索引頁同一輪只讀一次。
async function discover(projection, targets) {
  const meta = await json('?f=pjson');
  const stride = meta.nodePages?.nodesPerPage;
  assert(meta.name === 'Build_114MP' && meta.spatialReference.wkid === 4326 &&
    meta.heightModelInfo.heightUnit === 'meter' && Number.isInteger(stride) && stride > 0,
    '圖層版本變更，請重新核對');
  const pages = new Map(), seen = new Set(), leaves = [];
  let ids = [0];
  while (ids.length) {
    const missing = [...new Set(ids.map(i => Math.floor(i / stride)))].filter(i => !pages.has(i));
    await pairs(missing, async i => {
      const page = await json('/nodepages/' + i + '?f=json');
      pages.set(i, new Map(page.nodes.map(n => [n.index, n])));
      stats.pages++;
    });
    const next = [];
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const node = pages.get(Math.floor(id / stride)).get(id);
      assert(node?.obb, '節點索引不完整');
      const [x,y] = projection.fwd(...node.obb.center);
      if (!intersects(node.obb, projection, targets)) continue;
      if (node.children?.length) next.push(...node.children);
      else leaves.push({ node, distance: Math.hypot(x,y) });
    }
    ids = next;
  }
  stats.leaves = leaves.length;
  const nodes = leaves.sort((a,b) => a.distance-b.distance).slice(0, budget-stats.requests);
  stats.selected = nodes.length;
  return nodes;
}

// 以實際屋頂三角面做相交和聯集，保留凹角與中庭。模型仍使用原始三角面。
function decode(m, node, bytes, projection) {
  const decoder = new m.Decoder(), buffer = new m.DecoderBuffer(), mesh = new m.Mesh();
  const md = new m.MetadataQuerier(), face = new m.DracoInt32Array();
  buffer.Init(new Int8Array(bytes.buffer), bytes.length);
  assert(decoder.DecodeBufferToMesh(buffer, mesh).ok(), 'Draco 解碼失敗');
  const positionId = decoder.GetAttributeId(mesh, m.POSITION);
  const position = decoder.GetAttribute(mesh, positionId);
  const posMeta = decoder.GetAttributeMetadata(mesh, positionId);
  const sx = md.GetDoubleEntry(posMeta, 'i3s-scale_x'), sy = md.GetDoubleEntry(posMeta, 'i3s-scale_y');
  const [lon, lat, z] = node.obb.center;
  let feature;
  for (let i = 0; i < mesh.num_attributes(); i++) {
    const info = decoder.GetAttributeMetadata(mesh, i);
    if (info.ptr && md.GetStringEntry(info, 'i3s-attribute-type') === 'feature-index') feature = decoder.GetAttribute(mesh, i);
  }
  assert(feature && sx > 0 && sy > 0, '缺少 I3S 座標比例或構件索引');
  const coords = new m.DracoFloat32Array(), ids = new m.DracoFloat32Array();
  decoder.GetAttributeFloatForAllPoints(mesh, position, coords);
  decoder.GetAttributeFloatForAllPoints(mesh, feature, ids);
  const points = Array.from({ length: mesh.num_points() }, (_, i) => {
    const [x,y] = projection.fwd(lon + coords.GetValue(3*i)*sx, lat + coords.GetValue(3*i+1)*sy);
    return [Math.round(100*x)/100, Math.round(100*y)/100, coords.GetValue(3*i+2) + z];
  });
  // LOD1 為垂直擠出體。直接從幾何測高，避免每節點另外下載三組屬性。
  const parts = Array.from({ length: node.mesh.geometry.featureCount }, () =>
    ({ low: Infinity, high: -Infinity, top: [], tris: [] }));
  for (let i = 0; i < points.length; i++) {
    const p = parts[ids.GetValue(i)], z = points[i][2];
    p.low = Math.min(p.low, z);
    p.high = Math.max(p.high, z);
  }
  for (const p of parts) p.h = p.high - p.low;
  for (let j = 0; j < mesh.num_faces(); j++) {
    decoder.GetFaceFromMesh(mesh, j, face);
    const indices = [face.GetValue(0), face.GetValue(1), face.GetValue(2)];
    const id = ids.GetValue(indices[0]), p = parts[id];
    assert(p && indices.every(i => ids.GetValue(i) === id), '三角面構件索引錯誤');
    const tri = indices.map(i => points[i]);
    if (tri.every(q => Math.abs(q[2] - p.high) < 0.12)) {
      const ring = tri.map(([x,y]) => [x,y]);
      if (polyArea([ring]) > 0.001) p.top.push([ring]);
    }
    for (const [x,y,h] of tri) p.tris.push(x, y, h - p.low);
  }
  for (const o of [coords, ids, face, md, mesh, decoder, buffer]) m.destroy(o);
  return parts;
}

function hosts(buildings, tanks, half) {
  const grid = new Grid(60), groups = new Map();
  const busy = new Set(tanks.map(t => t[4]));
  for (const b of buildings) if (b.on !== undefined) busy.add(b.on);
  buildings.forEach((b, i) => {
    if (b.on === undefined) grid.insert(bbox(b.rings), i);
  });
  const targets = new Map();
  buildings.forEach((b,i) => {
    if (b.on !== undefined || busy.has(i) || b.lm || b.split || b.t || b.min_h || b.h < 32) return;
    const box = bbox(b.rings);
    if (box.every(v => Math.abs(v) < half - 1)) targets.set(i, box);
  });
  return { grid, groups, targets, invalid: 0 };
}

function collect(parts, buildings, state, half) {
  const { grid, targets, groups } = state;
  for (const p of parts) {
    if (!p.top.length || p.h < 1 || p.h > 320) continue;
    try {
      const bounds = bbox(p.top.flat());
      if (!bounds.every(v => Math.abs(v) <= half)) continue;
      const nearby = grid.query(bounds);
      if (![...nearby].some(i => targets.has(i))) continue;
      const footprint = pc.union(...p.top);
      const size = area(footprint);
      if (size < 3) continue;
      const candidates = [];
      for (const i of nearby) {
        const overlap = area(pc.intersection(footprint, buildings[i].rings));
        if (overlap / size >= 0.8) candidates.push(i);
      }
      if (candidates.length !== 1) continue;
      const i = candidates[0];
      if (!targets.has(i)) continue;
      if (!groups.has(i)) groups.set(i, []);
      groups.get(i).push({ h: p.h, tris: p.tris, footprint });
    } catch { state.invalid++; }
  }
}

function match({ groups, invalid }, buildings) {
  const cases = [];
  for (const [bid, items] of groups) {
    if (items.length < 2) continue;
    const b = buildings[bid], heights = items.map(p => p.h), max = Math.max(...heights);
    const union = pc.union(...items.map(p => p.footprint));
    const overlap = area(pc.intersection(union, b.rings));
    const coverage = overlap / polyArea(b.rings), precision = overlap / area(union);
    const [x0,y0,x1,y1] = bbox(b.rings);
    const accept = coverage >= 0.80 && precision >= 0.88 && max/b.h >= 0.7 && max/b.h <= 1.3 && max - Math.min(...heights) >= 4;
    cases.push({ bid, x: (x0+x1)/2, y: (y0+y1)/2, original: b.h, max, coverage, precision, accept,
      count: items.length, pieces: accept ? items.map(({ h,tris }) => ({h,tris: new Float32Array(tris)})) : [] });
  }
  return { cases: cases.sort((a,b) => b.original - a.original), invalid };
}

export async function compare(draco, pack) {
  const { buildings, tanks, input } = await pack;
  const start = performance.now();
  const projection = tmerc(input.lon, input.lat), half = input.size_m / 2;
  const state = hosts(buildings, tanks, half);
  const [nodes, module] = await Promise.all([state.targets.size ?
    discover(projection, [...state.targets.values()]) : [], draco]);
  const indexed = performance.now();
  let features = 0, decodeMs = 0, collectMs = 0, done = 0;
  await pairs(nodes, async ({node}) => {
    const bytes = await request('/nodes/' + node.mesh.geometry.resource + '/geometries/1');
    const begin = performance.now();
    const parts = decode(module, node, bytes, projection);
    const decoded = performance.now();
    features += parts.length;
    collect(parts, buildings, state, half);
    decodeMs += decoded - begin;
    collectMs += performance.now() - decoded;
    done++;
    const preview = done === 6 && nodes.length > 10
      ? match(state, buildings).cases.filter(c => c.accept) : [];
    postMessage({ type: 'progress', done, total: nodes.length, preview },
      preview.flatMap(c => c.pieces.map(p => p.tris.buffer)));
  });
  const end = performance.now();
  const result = match(state, buildings);
  return { ...result, features, stats, eligible: state.targets.size,
    ms: { index: indexed-start, decode: decodeMs, match: collectMs+performance.now()-end, total: performance.now()-start } };
}
