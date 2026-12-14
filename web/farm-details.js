// 魚塭近景的小尺度示意物；座標輸入為 local 公尺，輸出沿用 Three 世界公里。
import * as THREE from 'three';
import { S, surfaceHeight } from './geometry.js';
import { inPoly as inPond, distRings } from './gen/geom.js';

const MAX_PONDS = 24;

function hash(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function bounds(ring) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
}

function imageClear(image, half, x, y, farm, onBank = false) {
  if (!image?.data || !image.width) return true;
  const u = 0.5 + x / (2 * half), v = 0.5 - y / (2 * half);
  if (u <= 0 || v <= 0 || u >= 1 || v >= 1) return false;
  const i = (Math.floor(v * image.width) * image.width + Math.floor(u * image.width)) * 4;
  // ground mask: R 道路、B 鋪面、A 登山步道；均不放置示意物。
  if (image.data[i] > 30 || image.data[i + 2] > 30 || image.data[i + 3] > 20) return false;
  if (!farm?.data || !farm.width) return true;
  const fv = 0.5 + y / (2 * half);
  const f = (Math.floor(fv * farm.width) * farm.width + Math.floor(u * farm.width)) * 4;
  // Farm A 是農路遮罩，B 是水面與渠道，避免把堤岸物件壓在其上。
  return farm.data[f + 3] < 32 && (onBank ? farm.data[f+2] < 70 : farm.data[f+2] > 125);
}

function makeBatch(geometry, material, items) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  mesh.count = items.length;
  mesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < items.length; i++) {
    const { x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = items[i];
    matrix.compose(new THREE.Vector3(x * S, y * S, -z * S), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx * S, sy * S, sz * S));
    mesh.setMatrixAt(i, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

// ponds 為 [{ rings, level }]，level 必須是已扣 BASE 的 local 公尺水位。
export function farmDetails(surf, ponds, farm, ground, lowPower, time, night, picker) {
  const group = new THREE.Group();
  group.name = 'farm-details';
  group.visible = false; // 由主程式依相機距離與農業圖層狀態開關。
  if (!surf?.half || !Array.isArray(ponds) || !ponds.length) return group;

  const aerators = [], splashes = [], sheds = [], plants = [];
  const limit = lowPower ? 12 : MAX_PONDS;
  const ordered = ponds
    .filter(p => p?.rings?.[0]?.length >= 3 && Number.isFinite(p.level))
    .map((p, i) => ({ p, i, b: bounds(p.rings[0]) }))
    .filter(({ b }) => Math.min(b.x1-b.x0,b.y1-b.y0) >= 14)
    .sort((a,b) => hash(a.i) - hash(b.i))
    .slice(0, limit);

  for (const { p, i, b } of ordered) {
    const seed = hash(i * 1013 + Math.round(b.x0) * 37 + Math.round(b.y0));
    let waterSite;
    // 固定種子的拒絕取樣；只使用真實池面內、且非遮罩道路的位置。
    for (let n = 0; n < 18 && !waterSite; n++) {
      const x = b.x0 + (b.x1 - b.x0) * hash(i * 71 + n * 17 + 1);
      const z = b.y0 + (b.y1 - b.y0) * hash(i * 71 + n * 17 + 2);
      if (inPond(x, z, p.rings) && distRings(x,z,p.rings) > 3 && [[0,0],[2,0],[-2,0],[0,2],[0,-2]].every(([u,v]) =>
          picker.pick(x+u,z+v,0) < 0 && imageClear(ground, surf.half, x+u, z+v, farm))) waterSite = { x, z };
    }
    if (!waterSite) continue;
    const yaw = seed * Math.PI * 2;
    aerators.push({ x: waterSite.x, y: p.level + 0.18, z: waterSite.z, ry: yaw, sx: 2.2, sy: 0.42, sz: 0.42 });
    splashes.push({ x: waterSite.x + Math.cos(yaw) * 1.15, y: p.level + 0.34, z: waterSite.z + Math.sin(yaw) * 1.15, ry: yaw, sx: 1.3, sy: 0.72, sz: 1.3, phase: seed });

    // 以外環頂點往池外測試；棚屋及植被只能落在非道路／鋪面堤岸。
    const ring = p.rings[0];
    for (let k = 0; k < Math.min(4, ring.length); k++) {
      const a = ring[(Math.floor(seed * ring.length) + k * Math.max(1, Math.floor(ring.length / 4))) % ring.length];
      const c = ring[(Math.floor(seed * ring.length) + k * Math.max(1, Math.floor(ring.length / 4)) + 1) % ring.length];
      let dx = c[1] - a[1], dz = -(c[0] - a[0]);
      const d = Math.hypot(dx,dz);
      if (d < 5) continue;
      const mx = (a[0]+c[0])/2, mz = (a[1]+c[1])/2;
      if (inPond(mx+dx/d, mz+dz/d, p.rings)) { dx = -dx; dz = -dz; }
      const x = mx + dx / d * 2.6, z = mz + dz / d * 2.6;
      if (inPond(x, z, p.rings) || picker.pick(x,z,0) >= 0 || !imageClear(ground, surf.half, x, z, farm,true)) continue;
      plants.push({ x, y: surfaceHeight(surf,x,z) + 0.29, z, ry: Math.atan2(dx, dz), sx: 0.55, sy: 0.72 + hash(i * 23 + k) * 0.35, sz: 0.55 });
      const shedX = x + dx / d * 2.4, shedZ = z + dz / d * 2.4;
      if (k === 0 && i % 3 === 0 && !inPond(shedX, shedZ, p.rings) && [[0,0],[1.6,1.6],[1.6,-1.6],[-1.6,1.6],[-1.6,-1.6]].every(([u,v]) =>
        picker.pick(shedX+u,shedZ+v,0) < 0 && imageClear(ground,surf.half,shedX+u,shedZ+v,farm,true))) {
        sheds.push({ x: shedX, y: surfaceHeight(surf,shedX,shedZ) + 0.70, z: shedZ, ry: Math.atan2(dx, dz), sx: 2.8, sy: 1.5, sz: 1.9 });
      }
    }
  }

  const white = new THREE.MeshBasicMaterial({ color: 0xf8fbff, transparent: true, opacity: 0.88, depthWrite: false });
  const metal = new THREE.MeshStandardMaterial({ color: 0x8b9695, roughness: 0.7, metalness: 0.42 });
  const roof = new THREE.MeshStandardMaterial({ color: 0xa8b1af, roughness: 0.82, metalness: 0.2 });
  const green = new THREE.MeshStandardMaterial({ color: 0x4f6f38, roughness: 1 });
  group.add(makeBatch(new THREE.BoxGeometry(1, 1, 1), metal, aerators));
  const splash = makeBatch(new THREE.ConeGeometry(0.7, 1, 5), white, splashes);
  group.add(splash, makeBatch(new THREE.BoxGeometry(1, 1, 1), roof, sheds), makeBatch(new THREE.ConeGeometry(0.55, 1, 3), green, plants));

  // 僅在風啟用時由主程式呼叫 update；避免靜景持續要求重繪。
  group.userData.update = () => {
    if (!time?.value) return false;
    const pulse = 0.86 + Math.sin(time.value * 7.2) * 0.14;

    splash.material.opacity = 0.46 + (1 - (night?.value || 0)) * 0.36 * pulse;
    return true;
  };
  group.userData.counts = { aerators: aerators.length, splashes: splashes.length, sheds: sheds.length, plants: plants.length };
  return group;
}
