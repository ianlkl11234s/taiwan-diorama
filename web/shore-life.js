// 海岸生活的小尺度補景。輸入已在建包階段裁切；這裡仍逐點確認輪廓、地表與遮罩，
// 不把休閒設施延伸到沒有 beach + beach_resort 共同證據的地方。
import * as THREE from 'three';
import { sampleE, S } from './geometry.js';
import { ptInRing } from './shape-utils.js';

const UMBRELLA_CAP = 8;
const PEOPLE_CAP = 24;
const BOAT_CAP = 8;

function hash(x, y, seed = 0) {
  let n = Math.imul(Math.floor(x * 7.1) ^ Math.floor(y * 11.7) ^ seed, 1597334677);
  n = (n ^ (n >>> 16)) >>> 0;
  return n / 0x100000000;
}

function validRing(ring) {
  return (
    Array.isArray(ring) && ring.length >= 3 && ring.every((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]))
  );
}

function inRings(x, y, rings) {
  return (
    validRing(rings?.[0]) &&
    ptInRing(x, y, rings[0]) &&
    !rings.slice(1).some((ring) => validRing(ring) && ptInRing(x, y, ring))
  );
}

function inAny(x, y, features) {
  return features.some((feature) => inRings(x, y, feature.rings));
}

function bounds(ring) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of ring) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

function insideClip(x, y, clipRing) {
  return !validRing(clipRing) || ptInRing(x, y, clipRing);
}

function safeBlocked(blocked, x, y, margin, allowWater = false) {
  try {
    return !!blocked?.(x, y, margin, allowWater);
  } catch {
    return true;
  }
}

function addPlatform(group, feature, surf, material) {
  const [outer, ...holes] = feature.rings || [];
  if (!validRing(outer)) return false;
  // Shape 的 +Y 經 rotateX(-PI/2) 會落到世界 -Z；局部 y 必須仍是北向正值。
  const shape = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x * S, y * S)));
  for (const ring of holes)
    if (validRing(ring)) shape.holes.push(new THREE.Path(ring.map(([x, y]) => new THREE.Vector2(x * S, y * S))));
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  let total = 0;
  for (const [x, y] of outer) total += sampleE(surf.E, surf.half, surf.N, x, y);
  const sea = surf.seaLevel;
  const top = feature.kind === 'breakwater' ? 1.45 : 0.75;
  const base = Math.max(total / outer.length, sea ?? -Infinity);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = (base + top) * S;
  mesh.name = `shore-${feature.kind}-surface`;
  mesh.userData.shoreKind = feature.kind;
  group.add(mesh);
  return true;
}

function addLinework(group, features, surf, material, lowPower) {
  const entries = [];
  const maxSegments = lowPower ? 70 : 180;
  for (const feature of features) {
    const pts = feature.pts;
    if (!Array.isArray(pts) || pts.length < 2) continue;
    for (let i = 1; i < pts.length && entries.length < maxSegments; i++) {
      const a = pts[i - 1],
        b = pts[i];
      if (!Number.isFinite(a?.[0]) || !Number.isFinite(a?.[1]) || !Number.isFinite(b?.[0]) || !Number.isFinite(b?.[1]))
        continue;
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        length = Math.hypot(dx, dy);
      if (length < 1) continue;
      const steps = Math.min(4, Math.max(1, Math.ceil(length / 32)));
      for (let j = 0; j < steps && entries.length < maxSegments; j++) {
        const t0 = j / steps,
          t1 = (j + 1) / steps;
        entries.push([a[0] + dx * t0, a[1] + dy * t0, a[0] + dx * t1, a[1] + dy * t1, feature.kind]);
      }
    }
  }
  if (!entries.length) return 0;
  const geometry = new THREE.CylinderGeometry(0.9 * S, 1.15 * S, 1, 6);
  const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
  const matrix = new THREE.Matrix4(),
    quaternion = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0),
    direction = new THREE.Vector3();
  entries.forEach(([x0, y0, x1, y1, kind], i) => {
    const top = kind === 'breakwater' ? 1.55 : 0.82;
    const h0 = Math.max(sampleE(surf.E, surf.half, surf.N, x0, y0), surf.seaLevel ?? -Infinity) + top;
    const h1 = Math.max(sampleE(surf.E, surf.half, surf.N, x1, y1), surf.seaLevel ?? -Infinity) + top;
    const a = new THREE.Vector3(x0 * S, h0 * S, -y0 * S),
      b = new THREE.Vector3(x1 * S, h1 * S, -y1 * S);
    direction.subVectors(b, a);
    const length = direction.length();
    quaternion.setFromUnitVectors(up, direction.multiplyScalar(1 / length));
    matrix.compose(a.add(b).multiplyScalar(0.5), quaternion, new THREE.Vector3(1, length, 1));
    mesh.setMatrixAt(i, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.name = 'shore-structure-lines';
  group.add(mesh);
  return entries.length;
}

function placeBeachLife(group, beaches, resorts, surf, blocked, clipRing, lowPower) {
  if (!beaches.length || !resorts.length) return { umbrellas: 0, people: 0 };
  const candidates = [];
  const sea = surf.seaLevel;
  const baseSpacing = lowPower ? 38 : 28;
  for (const resort of resorts) {
    if (!validRing(resort.rings?.[0])) continue;
    const [x0, y0, x1, y1] = bounds(resort.rings[0]);
    const spacing = Math.max(baseSpacing, (x1 - x0) / 45, (y1 - y0) / 45);
    for (let y = y0 + spacing * 0.5; y < y1; y += spacing)
      for (let x = x0 + spacing * 0.5; x < x1; x += spacing) {
        const jx = (hash(x, y, 1) - 0.5) * spacing * 0.42,
          jy = (hash(x, y, 2) - 0.5) * spacing * 0.42;
        const px = x + jx,
          py = y + jy;
        if (!insideClip(px, py, clipRing) || !inRings(px, py, resort.rings) || !inAny(px, py, beaches)) continue;
        const ground = sampleE(surf.E, surf.half, surf.N, px, py);
        if ((sea !== null && ground <= sea + 0.12) || safeBlocked(blocked, px, py, 2)) continue;
        candidates.push([px, py, ground]);
      }
  }
  candidates.sort((a, b) => hash(a[0], a[1], 8) - hash(b[0], b[1], 8));
  const umbrellaCap = lowPower ? 4 : UMBRELLA_CAP;
  // 至少保留一個不同的合格格子給人群；兩種物件都不會超出 beach∩beach_resort。
  const umbrellaCount = Math.min(umbrellaCap, Math.max(0, candidates.length - 1));
  const umbrellas = candidates.slice(0, umbrellaCount);
  const people = candidates.slice(umbrellaCount, umbrellaCount + (lowPower ? 10 : PEOPLE_CAP));
  if (umbrellas.length) {
    const poles = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.13 * S, 0.17 * S, 2.1 * S, 5),
      new THREE.MeshStandardMaterial({ color: 0x8a7057, roughness: 0.84 }),
      umbrellas.length,
    );
    const shades = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.7 * S, 0.7 * S, 8),
      new THREE.MeshStandardMaterial({ color: 0xe0a861, roughness: 0.8 }),
      umbrellas.length,
    );
    const matrix = new THREE.Matrix4(),
      tint = new THREE.Color();
    umbrellas.forEach(([x, y, ground], i) => {
      matrix.makeTranslation(x * S, (ground + 1.05) * S, -y * S);
      poles.setMatrixAt(i, matrix);
      matrix.makeTranslation(x * S, (ground + 2.25) * S, -y * S);
      shades.setMatrixAt(i, matrix);
      tint.set(hash(x, y, 3) > 0.5 ? 0xd58a58 : 0xe3bd71);
      shades.setColorAt(i, tint);
    });
    shades.instanceColor.needsUpdate = poles.instanceMatrix.needsUpdate = shades.instanceMatrix.needsUpdate = true;
    poles.name = 'shore-umbrella-poles';
    shades.name = 'shore-umbrellas';
    group.add(poles, shades);
  }
  if (people.length) {
    const mesh = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.26 * S, 0.72 * S, 3, 5),
      new THREE.MeshStandardMaterial({ color: 0x53656a, roughness: 0.9 }),
      people.length,
    );
    const matrix = new THREE.Matrix4(),
      tint = new THREE.Color();
    people.forEach(([x, y, ground], i) => {
      const scale = 0.82 + hash(x, y, 7) * 0.26;
      matrix.makeScale(scale, scale, scale).setPosition(x * S, (ground + 0.68 * scale) * S, -y * S);
      mesh.setMatrixAt(i, matrix);
      tint.set(hash(x, y, 5) > 0.5 ? 0x395d6b : 0xbf8061);
      mesh.setColorAt(i, tint);
    });
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    mesh.name = 'shore-beach-people';
    group.add(mesh);
  }
  return { umbrellas: umbrellas.length, people: people.length };
}

function placeBoats(group, harbours, surf, blocked, clipRing, lowPower) {
  if (surf.seaLevel === null || !harbours.length) return 0;
  const candidates = [],
    baseSpacing = lowPower ? 52 : 38;
  for (const harbour of harbours) {
    if (!validRing(harbour.rings?.[0])) continue;
    const [x0, y0, x1, y1] = bounds(harbour.rings[0]);
    const spacing = Math.max(baseSpacing, (x1 - x0) / 45, (y1 - y0) / 45);
    for (let y = y0 + spacing * 0.5; y < y1; y += spacing)
      for (let x = x0 + spacing * 0.5; x < x1; x += spacing) {
        const px = x + (hash(x, y, 21) - 0.5) * spacing * 0.5,
          py = y + (hash(x, y, 22) - 0.5) * spacing * 0.5;
        if (
          !insideClip(px, py, clipRing) ||
          !inRings(px, py, harbour.rings) ||
          sampleE(surf.E, surf.half, surf.N, px, py) >= surf.seaLevel - 0.08 ||
          safeBlocked(blocked, px, py, 2, true)
        )
          continue;
        candidates.push([px, py]);
      }
  }
  candidates.sort((a, b) => hash(a[0], a[1], 25) - hash(b[0], b[1], 25));
  const selected = candidates.slice(0, lowPower ? 4 : BOAT_CAP);
  if (!selected.length) return 0;
  const hulls = new THREE.InstancedMesh(
    new THREE.BoxGeometry(6 * S, 0.75 * S, 2.1 * S),
    new THREE.MeshStandardMaterial({ color: 0x426876, roughness: 0.68 }),
    selected.length,
  );
  const cabins = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.1 * S, 0.9 * S, 1.3 * S),
    new THREE.MeshStandardMaterial({ color: 0xe8e0cf, roughness: 0.78 }),
    selected.length,
  );
  const matrix = new THREE.Matrix4(),
    tint = new THREE.Color();
  selected.forEach(([x, y], i) => {
    const angle = hash(x, y, 26) * Math.PI * 2,
      base = surf.seaLevel + 0.34;
    matrix.makeRotationY(angle).setPosition(x * S, base * S, -y * S);
    hulls.setMatrixAt(i, matrix);
    matrix.makeRotationY(angle).setPosition(x * S, (base + 0.72) * S, -y * S);
    cabins.setMatrixAt(i, matrix);
    tint.set(hash(x, y, 27) > 0.5 ? 0x3d7181 : 0x9b5142);
    hulls.setColorAt(i, tint);
  });
  hulls.instanceMatrix.needsUpdate = cabins.instanceMatrix.needsUpdate = hulls.instanceColor.needsUpdate = true;
  hulls.name = 'shore-fishing-boats';
  cabins.name = 'shore-boat-cabins';
  group.add(hulls, cabins);
  return selected.length;
}

export function createShoreLife({ features = [], surf, lowPower = false, blocked, clipRing = null }) {
  const group = new THREE.Group();
  group.name = 'shore-life';
  if (!surf?.E || !Number.isFinite(surf.half) || !Number.isFinite(surf.N)) return group;
  const byKind = (kind) => features.filter((feature) => feature?.kind === kind);
  const beaches = byKind('beach');
  const resorts = byKind('beach_resort');
  const structures = features.filter((feature) => ['pier', 'groyne', 'breakwater'].includes(feature?.kind));
  const surfaces = structures.filter((feature) => Array.isArray(feature.rings));
  const lines = structures.filter((feature) => Array.isArray(feature.pts));
  const concrete = new THREE.MeshStandardMaterial({ color: 0x76746c, roughness: 0.9 });
  const edge = new THREE.MeshStandardMaterial({ color: 0x676963, roughness: 0.82 });
  const tents = [];
  for (const f of byKind('camp_site')) {
    if (!validRing(f.rings?.[0]) || tents.length >= 12) continue;
    const [x0, y0, x1, y1] = bounds(f.rings[0]);
    for (let i = 0; i < (lowPower ? 5 : 12) && tents.length < 12; i++) {
      const x = x0 + hash(x0, y0, i + 50) * (x1 - x0),
        y = y0 + hash(x0, y0, i + 80) * (y1 - y0);
      if (
        !inRings(x, y, f.rings) ||
        !insideClip(x, y, clipRing) ||
        safeBlocked(blocked, x, y, 2) ||
        tents.some(([a, b]) => Math.hypot(a - x, b - y) < 6)
      )
        continue;
      tents.push([x, y, sampleE(surf.E, surf.half, surf.N, x, y)]);
    }
  }
  if (tents.length) {
    const mesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2 * S, 2 * S, 4),
      new THREE.MeshStandardMaterial({ color: 0xb47946 }),
      tents.length,
    );
    tents.forEach(([x, y, h], i) =>
      mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x * S, (h + 1) * S, -y * S)),
    );
    group.add(mesh);
  }
  let structureSurfaces = 0;
  for (const feature of surfaces.slice(0, lowPower ? 20 : 48))
    if (addPlatform(group, feature, surf, concrete)) structureSurfaces++;
  const structureLines = addLinework(group, lines, surf, edge, lowPower);
  const beach = placeBeachLife(group, beaches, resorts, surf, blocked, clipRing, lowPower);
  const boats = placeBoats(group, [...byKind('harbour'), ...byKind('marina')], surf, blocked, clipRing, lowPower);
  group.userData.counts = {
    tents: tents.length,
    structureSurfaces,
    structureLines,
    umbrellas: beach.umbrellas,
    people: beach.people,
    boats,
  };
  return group;
}
