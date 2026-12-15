// 產業／公設與自然地貌的低成本近景示意；輸入與資料包相同，皆為 local 東北公尺。
import * as THREE from 'three';
import { S, sampleE } from './geometry.js';
import { distRings } from './gen/geom.js';
import { ptInRing } from './shape-utils.js';

const detailKinds = new Set([
  'solar',
  'container_terminal',
  'school',
  'university',
  'park',
  'bare_rock',
  'scree',
  'shingle',
  'quarry',
  'mangrove',
]);
const DETAIL_CAP = 72;

function hash(v) {
  v = Math.imul((v | 0) ^ ((v | 0) >>> 16), 0x45d9f3b);
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
}

function featureSeed(feature, n = 0) {
  const text = `${feature?.id || ''}:${feature?.kind || ''}:${n}`;
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h;
}

function validRing(ring) {
  return Array.isArray(ring) && ring.length >= 3;
}
function insideRings(x, y, rings) {
  return (
    validRing(rings?.[0]) && ptInRing(x, y, rings[0]) && !rings.slice(1).some((r) => validRing(r) && ptInRing(x, y, r))
  );
}
function bounds(ring) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of ring || []) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

function makeBatch(geometry, material, entries) {
  if (!entries.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < entries.length; i++) {
    const { x, y, h = 0, yaw = 0, sx = 1, sy = 1, sz = 1 } = entries[i];
    matrix.compose(
      new THREE.Vector3(x * S, h * S, -y * S),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
      new THREE.Vector3(sx * S, sy * S, sz * S),
    );
    mesh.setMatrixAt(i, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function candidate(feature, index, spacing, clipRing, blocked, allowWater = false) {
  const ring = feature?.rings?.[0];
  if (!validRing(ring)) return null;
  const b = bounds(ring),
    seed = featureSeed(feature, index);
  // 固定種子的拒絕取樣，絕不由範圍外推設施。
  for (let n = 0; n < 14; n++) {
    const x = b.x0 + (b.x1 - b.x0) * hash(seed + n * 37);
    const y = b.y0 + (b.y1 - b.y0) * hash(seed + n * 71 + 1);
    if (
      insideRings(x, y, feature.rings) &&
      (!clipRing || ptInRing(x, y, clipRing)) &&
      !blocked(x, y, spacing * 0.45, allowWater)
    )
      return [x, y, seed];
  }
  return null;
}

function featureOrder(features) {
  return features
    .filter((f) => f && detailKinds.has(f.kind) && validRing(f.rings?.[0]))
    .slice()
    .sort((a, b) => featureSeed(a) - featureSeed(b));
}

function longAxis(ring) {
  let best = 0,
    angle = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      d = dx * dx + dy * dy;
    if (d > best) {
      best = d;
      angle = Math.atan2(dy, dx);
    }
  }
  return angle;
}

// 沿最長邊排列的規則網格。所有點仍必須落在資料範圍、裁切環與遮罩許可處。
function gridSites(feature, stepU, stepV, limit, clipRing, blocked) {
  const ring = feature.rings[0],
    angle = longAxis(ring),
    c = Math.cos(angle),
    s = Math.sin(angle);
  let u0 = Infinity,
    v0 = Infinity,
    u1 = -Infinity,
    v1 = -Infinity;
  for (const [x, y] of ring) {
    const u = x * c + y * s,
      v = -x * s + y * c;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const out = [];
  const radius = feature.kind === 'solar' ? 2.12 : 3.15;
  stepU = Math.max(stepU, (u1 - u0) / 40);
  stepV = Math.max(stepV, (v1 - v0) / 40);
  for (let v = v0 + stepV / 2; v <= v1 - stepV / 2 && out.length < limit; v += stepV)
    for (let u = u0 + stepU / 2; u <= u1 - stepU / 2 && out.length < limit; u += stepU) {
      const x = u * c - v * s,
        y = u * s + v * c;
      if (
        insideRings(x, y, feature.rings) &&
        (!clipRing || ptInRing(x, y, clipRing)) &&
        distRings(x, y, feature.rings) >= radius &&
        !blocked(x, y, radius, false)
      )
        out.push([x, y, angle]);
    }
  return out;
}

/**
 * 建立可選擇載入的低多邊形細節。surf 的高度為公尺，輸出一律為 Three 世界公里。
 * blocked(x,y,margin,allowWater) 是主場景的道路／建築／水面保護判定。
 */
export function createLandscapeDetails({
  features = [],
  surf,
  lowPower = false,
  blocked = () => false,
  clipRing = null,
} = {}) {
  const group = new THREE.Group();
  group.name = 'landscape-details';
  if (!surf?.E || !Number.isFinite(surf.half) || !Number.isFinite(surf.N)) return group;

  const panels = [],
    containers = [],
    trees = [],
    rocks = [],
    mangroves = [];
  const cap = lowPower ? 28 : DETAIL_CAP;
  const count = () => panels.length + containers.length + trees.length + rocks.length + mangroves.length;
  for (const feature of featureOrder(features)) {
    if (count() >= cap) break;
    const kind = feature.kind;
    const c = candidate(
      feature,
      0,
      kind === 'solar' ? 5 : 3,
      clipRing,
      blocked,
      kind === 'mangrove' || kind === 'wetland',
    );
    if (!c) continue;
    const [x, y, seed] = c;
    const ground = sampleE(surf.E, surf.half, surf.N, x, y);
    if (!Number.isFinite(ground)) continue;
    if (kind === 'solar') {
      // 僅以同方向行列提示已標示 solar 範圍；每片以中心地形高度貼地。
      for (const [qx, qy, yaw] of gridSites(
        feature,
        5.0,
        2.7,
        Math.min(lowPower ? 9 : 18, cap - count()),
        clipRing,
        blocked,
      )) {
        const h = sampleE(surf.E, surf.half, surf.N, qx, qy);
        if (Number.isFinite(h)) panels.push({ x: qx, y: qy, h: h + 0.08, yaw, sx: 3.8, sy: 0.12, sz: 1.8 });
      }
    } else if (kind === 'container_terminal') {
      // 以大於箱體尺寸的固定間距排放，避免無來源的散點及相互穿插。
      for (const [qx, qy, yaw] of gridSites(
        feature,
        7.0,
        3.2,
        Math.min(lowPower ? 4 : 10, cap - count()),
        clipRing,
        blocked,
      )) {
        const h = sampleE(surf.E, surf.half, surf.N, qx, qy);
        if (Number.isFinite(h)) containers.push({ x: qx, y: qy, h: h + 1.2, yaw, sx: 5.8, sy: 2.4, sz: 2.35 });
      }
    } else if (['school', 'university', 'park'].includes(kind)) {
      // 校園／公園只加點狀樹冠；不從 landuse 推論建物或遊具。
      const dots = kind === 'park' ? (lowPower ? 2 : 5) : lowPower ? 1 : 3;
      for (let i = 0; i < dots && count() < cap; i++) {
        const q = candidate(feature, i + 5, 4, clipRing, blocked);
        if (!q) continue;
        const h = sampleE(surf.E, surf.half, surf.N, q[0], q[1]);
        trees.push({ x: q[0], y: q[1], h: h + 1.8, sx: 1.45, sy: 3.6, sz: 1.45 });
      }
    } else if (['bare_rock', 'scree', 'shingle', 'quarry', 'dam'].includes(kind)) {
      for (let i = 0; i < (lowPower ? 1 : 3) && count() < cap; i++) {
        const q = candidate(feature, i + 11, 3, clipRing, blocked);
        if (!q) continue;
        const h = sampleE(surf.E, surf.half, surf.N, q[0], q[1]);
        rocks.push({ x: q[0], y: q[1], h: h + 0.55, yaw: q[2] * Math.PI * 2, sx: 1.3, sy: 1.1, sz: 1.0 });
      }
    } else if (kind === 'mangrove') {
      for (let i = 0; i < (lowPower ? 2 : 5) && count() < cap; i++) {
        const q = candidate(feature, i + 17, 2.4, clipRing, blocked, true);
        if (!q) continue;
        const h = sampleE(surf.E, surf.half, surf.N, q[0], q[1]);
        mangroves.push({ x: q[0], y: q[1], h: h + 1.15, sx: 0.8, sy: 2.3, sz: 0.8 });
      }
    }
  }
  const panel = makeBatch(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x243747, roughness: 0.38, metalness: 0.32 }),
    panels,
  );
  const stack = makeBatch(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xb96c45, roughness: 0.82 }),
    containers,
  );
  const canopy = makeBatch(
    new THREE.ConeGeometry(1, 1, 5),
    new THREE.MeshStandardMaterial({ color: 0x52723e, roughness: 1 }),
    trees,
  );
  const stone = makeBatch(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0x81786a, roughness: 1 }),
    rocks,
  );
  const mangrove = makeBatch(
    new THREE.ConeGeometry(1, 1, 4),
    new THREE.MeshStandardMaterial({ color: 0x48633d, roughness: 1 }),
    mangroves,
  );
  if (panel) panel.name = 'landscape-solar-panels';
  if (stack) stack.name = 'landscape-container-stacks';
  if (canopy) canopy.name = 'landscape-public-trees';
  if (stone) stone.name = 'landscape-rocks';
  if (mangrove) mangrove.name = 'landscape-mangroves';
  for (const mesh of [panel, stack, canopy, stone, mangrove]) if (mesh) group.add(mesh);
  group.userData.counts = {
    panels: panels.length,
    containers: containers.length,
    trees: trees.length,
    rocks: rocks.length,
    mangroves: mangroves.length,
  };
  return group;
}

const FILLS = {
  solar: '#667d73',
  industrial: '#a49a8d',
  container_terminal: '#a58e79',
  school: '#aebf9a',
  university: '#9eb993',
  park: '#7eaa73',
  pitch: '#719f65',
  track: '#c98267',
  wetland: '#789e78',
  mangrove: '#597a55',
  bare_rock: '#918779',
  scree: '#9a9184',
  shingle: '#b5ad9b',
  mud: '#938778',
  salt_pond: '#9bb3ae',
  grassland: '#87a66d',
  quarry: '#a39a8d',
  dam: '#898986',
  runway: '#646d71',
  taxiway: '#858a86',
  apron: '#9a9b98',
};
const DRAW_KINDS = new Set([
  'solar',
  'industrial',
  'container_terminal',
  'school',
  'university',
  'park',
  'pitch',
  'track',
  'runway',
  'taxiway',
  'apron',
  'wetland',
  'mangrove',
  'bare_rock',
  'scree',
  'shingle',
  'mud',
  'salt_pond',
  'grassland',
  'quarry',
  'dam',
]);

function pathRings(ctx, rings) {
  ctx.beginPath();
  for (const ring of rings || [])
    if (validRing(ring)) ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

function lineAcross(ctx, ring, angle, transverse = 0) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  let u0 = Infinity,
    u1 = -Infinity,
    v0 = Infinity,
    v1 = -Infinity;
  for (const [x, y] of ring) {
    const u = x * c + y * s,
      v = -x * s + y * c;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const v = (v0 + v1) / 2 + transverse;
  ctx.beginPath();
  ctx.moveTo(u0 * c - v * s, u0 * s + v * c);
  ctx.lineTo(u1 * c - v * s, u1 * s + v * c);
  ctx.stroke();
}

// ctx 已由呼叫端設為 local metre 的 x/y 轉換；此函式不得改動該轉換或留下 canvas state。
export function drawLandscape(ctx, feature) {
  if (!ctx || !feature || !DRAW_KINDS.has(feature.kind)) return;
  const kind = feature.kind;
  ctx.save();
  try {
    if (['runway', 'taxiway', 'apron', 'dam'].includes(kind)) {
      if (validRing(feature.rings?.[0])) {
        pathRings(ctx, feature.rings);
        ctx.fillStyle = FILLS[kind];
        ctx.globalAlpha = 0.82;
        ctx.fill('evenodd');
        if (kind === 'runway' || kind === 'taxiway') {
          ctx.save();
          pathRings(ctx, feature.rings);
          ctx.clip('evenodd');
          ctx.strokeStyle = kind === 'runway' ? 'rgba(250,250,245,.78)' : 'rgba(239,231,191,.7)';
          ctx.lineWidth = kind === 'runway' ? 1.5 : 0.75;
          ctx.setLineDash(kind === 'runway' ? [18, 12] : [4, 4]);
          lineAcross(ctx, feature.rings[0], longAxis(feature.rings[0]));
          ctx.restore();
        }
      } else if (Array.isArray(feature.pts) && feature.pts.length >= 2) {
        // 線資料無可驗證的面積，保留為細線，不捏造鋪面邊界。
        ctx.beginPath();
        feature.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.strokeStyle = kind === 'runway' ? '#7e8587' : '#9a9b98';
        ctx.lineWidth = kind === 'runway' ? 18 : kind === 'taxiway' ? 9 : 4;
        ctx.lineCap = 'butt';
        ctx.stroke();
        if (kind==='runway' || kind==='taxiway') {
          ctx.strokeStyle=kind==='runway' ? '#fafaf5' : '#efd681';
          ctx.lineWidth=kind==='runway' ? 1.5 : .75;
          ctx.setLineDash(kind==='runway' ? [18,12] : [4,4]);
          ctx.stroke();
        }
      }
      return;
    }
    if (!validRing(feature.rings?.[0])) return;
    pathRings(ctx, feature.rings);
    ctx.fillStyle = FILLS[kind] || '#9da491';
    ctx.globalAlpha = 0.7;
    ctx.fill('evenodd');
    if (kind === 'solar') {
      // Bake representative rows within the mapped plant, including holes.
      const ring=feature.rings[0], angle=longAxis(ring);
      const {x0,x1,y0,y1}=bounds(ring);
      const radius=Math.hypot(x1-x0,y1-y0)/2;
      const spacing=Math.max(6,radius/80);
      ctx.clip('evenodd');
      ctx.globalAlpha=.85;
      ctx.strokeStyle='#304d5b';
      ctx.lineWidth=spacing*.68;
      ctx.setLineDash([16,1.2,16,1.2,16,4]);
      for(let j=-Math.floor(radius/spacing);j<=radius/spacing;j++)
        lineAcross(ctx,ring,angle,j*spacing);
    }
    if (kind === 'pitch' || kind === 'track') {
      ctx.save();
      pathRings(ctx, feature.rings);
      ctx.clip('evenodd');
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = kind === 'track' ? '#f2eee3' : 'rgba(248,248,240,.82)';
      ctx.lineWidth = kind === 'track' ? 1.6 : 0.9;
      ctx.setLineDash([]);
      ctx.stroke();
      if (kind === 'pitch') lineAcross(ctx, feature.rings[0], longAxis(feature.rings[0]));
      ctx.restore();
    }
  } finally {
    ctx.restore();
  }
}
