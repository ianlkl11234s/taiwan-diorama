// 信義區試作。這些細部只參與即時畫面與海報，與列印、建物量測分開。
import * as THREE from 'three';
import { shopAt, switchSigns, attachCircuits } from './shop-lighting.js';
import { S, Solids, sampleE, T101, pointInPoly } from './geometry.js';
import { distSeg } from './gen/geom.js';
import { flaredSection } from './landmarks-geo.js';
import { ptInRing, distToRing } from './shape-utils.js';

function towerTrim(sol, b, bid, base) {
  const { cx, cy, ang } = b.rect;
  const widthAt = t => T101.lower + (T101.upper - T101.lower) * t * T101.module / (T101.module - 1.5);
  const co = Math.cos(ang), si = Math.sin(ang);
  // 每節八層。挑出的樓板和順著斜面上升的翼板共用同一條折線。
  for (let i = 0; i < T101.modules; i++) {
    const z = base + T101.base + i * T101.module;
    for (let j = 1; j < 8; j++) {
      const width = widthAt(j / 8);
      const top = z + j * T101.module / 8;
      flaredSection(sol, b.rect, width + 0.6, width + 0.8, top - 0.42, top, bid, 0, base);
    }
    for (let side = 0; side < 4; side++) {
      const a = side * Math.PI / 2;
      const corner = (t, u, depth) => {
        const r = widthAt(t) / 2;
        const x = (r - 5.5) * u, y = -r - depth;
        const dx = x * Math.cos(a) - y * Math.sin(a), dy = x * Math.sin(a) + y * Math.cos(a);
        return [cx + co * dx - si * dy, cy + si * dx + co * dy, z + T101.module * t];
      };
      for (const u of [-0.94, -0.78, -0.48, 0, 0.48, 0.78, 0.94]) {
        const width = Math.abs(u) > 0.9 ? 0.026 : 0.012;
        const ridge = Math.abs(u) > 0.9 ? 0.96 : 0.48;
        const edge = [[u - width, -0.1], [u - width, ridge], [u + width, ridge], [u + width, -0.1]];
        for (let k = 0; k < 3; k++) {
          const l = edge[k], r = edge[k + 1];
          sol.quad(corner(0, ...l), corner(0, ...r), corner(1, ...r), corner(1, ...l), bid, 0, base);
        }
      }
    }
  }
  for (let i = 1; i < 13; i++) {
    const z = base + 391 + 4.4 * i;
    const w = i <= 4 ? 31 - i * 0.23 : 18 - (i - 4) * 0.22;
    sol.frustum(cx, cy, ang, w + 0.85, w + 0.85, z, z + 0.48, bid, 0, base, true);
  }
  for (let i = 0; i < 5; i++) {
    const z = base + 465 + 9 * i, r = 6.6 - (z - base - 463) * 5.3 / 45;
    sol.frustum(cx, cy, ang, r + 0.8, r + 0.55, z, z + 1.2, bid, -1, base, true);
  }
}

// 只使用落在建物內的具名設施。限定一樓、近點位的短牆，再由道路遮罩判斷臨街面。
export function markFrontages(geometry, pois, picker, blds, finishes) {
  const shops = new Map();
  for (const {x,y,name,cat} of pois) {
    const market = cat === 'comm' && /市場|市集/.test(name);
    if (!market && !(cat === 'life' && /便利商店|超商|7[- ]?eleven|全家|萊爾富|統一超|familymart|ok mart/i.test(name))) continue;
    const id = picker.pick(x,y,0);
    if (id < 0 || blds[id].lm || blds[id].t) continue;
    shops.set(id,{x,y,market});
  }
  const {aBid,aH,position,normal} = geometry.attributes;
  const tags = new Int8Array(aBid.count);
  if (finishes) for (let i=0; i<aBid.count; i++) {
    const id=aBid.getX(i);
    if (finishes[id] && aH.getX(i)>0 && !shops.has(id)) tags[i]=finishes[id];
  }
  // 斜屋頂只標屋面，牆面維持一般立面。
  for (const b of blds) if (b.low?.at) for (let k = 0; k < b.low.at.length; k += 3) tags.fill(b.low.at[k + 2], b.low.at[k], b.low.at[k + 1]);
  // Solids 將每面牆展開為四個頂點，屋頂三角面及附屬造型略過。
  if (shops.size) for (let i=0; i+3<aBid.count; i++) {
    const shop = shops.get(aBid.getX(i));
    if (!shop || aH.getX(i)<=4 || Math.abs(normal.getY(i))>0.01) continue;
    const x=position.getX(i)/S, y=-position.getZ(i)/S;
    const u=position.getX(i+1)/S, v=-position.getZ(i+1)/S;
    if (Math.hypot(u-x,v-y) <= (shop.market ? 65 : 16) &&
        distSeg(shop.x,shop.y,x,y,u,v) <= (shop.market ? 28 : 9)) tags.fill(shop.market ? 2 : 1,i,i+4);
    i+=3;
  }
  geometry.setAttribute('aShop',new THREE.BufferAttribute(tags,1));
}

export function districtDetails(blds, surf, tower, clipRing, lowPower = false) {
  const sol = new Solids(8192);
  const { cx, cy } = tower?.rect || {cx:0,cy:0};
  const ground = (x, y) => sampleE(surf.E, surf.half, surf.N, x, y);
  const center = (b) => b.rings[0].reduce((sum, p) => sum + ground(...p), 0) / b.rings[0].length;
  if (tower) towerTrim(sol, tower, blds.indexOf(tower), center(tower));
  // 依真實外牆方向配置樓板、窗框和女兒牆，優先處理鄰近高樓。
  const near = [];
  blds.forEach((b, bid) => {
    if (b.lm || b.t || b.on !== undefined || b.min_h > 0 || b.h < (tower ? 8 : 18)) return;
    const ring = b.rings[0];
    const dist = Math.hypot(ring[0][0] - cx, ring[0][1] - cy);
    if (dist > 720 || ring.some(([x,y]) => Math.max(Math.abs(x),Math.abs(y)) > surf.half - 3)) return;
    near.push({ b, bid, dist });
  });
  near.sort((a,b) => a.dist - b.dist);
  const fronts = [];
  const budget = tower ? 135000 : lowPower ? 18000 : 54000;
  for (const { b, bid } of near) {
    if (!tower && sol.iLen >= budget) break;
    const ring = b.rings[0], base = center(b), roof = base + b.h;
    const ccw = ring.reduce((sum, p, i) => {
      const q = ring[(i + 1) % ring.length];
      return sum + p[0] * q[1] - p[1] * q[0];
    }, 0) > 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], q = ring[(i + 1) % ring.length];
      const dx = q[0] - a[0], dy = q[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 7) continue;
      const nx = (ccw ? dy : -dy) / len, ny = (ccw ? -dx : dx) / len;
      const x = (a[0] + q[0]) / 2, y = (a[1] + q[1]) / 2;
      if (clipRing && [a, q, [x,y]].some(([u,v]) => !ptInRing(u + nx, v + ny, clipRing))) continue;
      if (tower && b.h < 32 && fronts.length < 4500) fronts.push({ x, y, nx, ny, len, bid, base, h: b.h, angle: Math.atan2(nx, -ny) });
      if (sol.iLen >= budget) continue;
      const angle = Math.atan2(dy, dx);
      sol.boxRot(x, y, angle, len, 0.48, roof - 0.2, roof + 1.1, bid, 0, base);
      if (b.h < (tower ? 26 : 36) || len < 12) continue;
      if (b.h > 60 && bid % 3 !== 1) {
        const n = Math.min(14, Math.floor(len / 4.5));
        for (let j = 1; j < n; j++) {
          sol.boxRot(a[0] + j * dx / n, a[1] + j * dy / n, angle, 0.65, 1.1, base + 4, roof, bid, 0, base);
        }
      } else {
        const step = (b.h > 52 ? 3.8 : 3.3) * (tower ? 1 : 2);
        for (let h = step * 2; h < b.h - 1; h += step) {
          sol.boxRot(x, y, angle, len * 0.96, 1.45, base + h - 0.5, base + h, bid, 0, base);
        }
      }
    }
  }
  const geometry = sol.geometry();
  geometry.setAttribute('aShop',new THREE.BufferAttribute(new Uint8Array(sol.vLen),1));
  return { geometry, fronts };
}

// 沿外牆的局部座標。u 向店面右側、v 向街道，單位為公尺。
function offset(f, u, v) {
  return { x: f.x - f.ny * u + f.nx * v, y: f.y + f.nx * u + f.ny * v };
}

export function streetLayout(fronts, blds, surf, roads, picker, clipRing, feats) {
  const ground = (x, y) => sampleE(surf.E, surf.half, surf.N, x, y);
  const inside = (x, y) => Math.max(Math.abs(x), Math.abs(y)) < surf.half && (!clipRing || ptInRing(x, y, clipRing));
  const streets = new Map();
  const cell = x => Math.floor(x / 64);
  const roofBusy = new Set((feats.tanks || []).map(t => t[4]));
  for (const b of blds) if (b.on !== undefined) roofBusy.add(b.on);
  for (const road of roads) {
    if (road.b || !['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'service'].includes(road.c)) continue;
    for (let i = 1; i < road.pts.length; i++) {
      const [x, y] = road.pts[i - 1], [u, v] = road.pts[i];
      const length = Math.hypot(u - x, v - y);
      if (length <= 1) continue;
      const seg = { x, y, ux: (u - x) / length, uy: (v - y) / length, length, radius: (road.w || 6) / 2 };
      const pad = seg.radius + 20;
      for (let a = cell(Math.min(x, u) - pad); a <= cell(Math.max(x, u) + pad); a++) {
        for (let b = cell(Math.min(y, v) - pad); b <= cell(Math.max(y, v) + pad); b++) {
          const key = a + ',' + b;
          if (!streets.has(key)) streets.set(key, []);
          streets.get(key).push(seg);
        }
      }
    }
  }
  const rows = [], roofs = [], balconies = [], scooters = [], stores = [];
  // 先找最近車道，路口另外檢查轉角道路，避免把空間算到對街。
  for (const f of fronts) {
    let nearest = Infinity, parallel = false;
    const nearby = [];
    for (const r of streets.get(cell(f.x) + ',' + cell(f.y)) || []) {
      const dx = f.x - r.x, dy = f.y - r.y;
      const t = Math.max(0, Math.min(r.length, dx * r.ux + dy * r.uy));
      const xx = t * r.ux - dx, yy = t * r.uy - dy;
      const d = Math.sqrt(xx * xx + yy * yy) - r.radius;
      if (d > 20) continue;
      nearby.push(r);
      if (d >= nearest || xx * f.nx + yy * f.ny <= 0) continue;
      nearest = d;
      parallel = Math.abs(f.nx * r.ux + f.ny * r.uy) < 0.36;
    }
    if (!parallel || nearest < 1.6 || nearest > 10) continue;
    const z = ground(f.x, f.y);
    function free(u, w, start, end, level) {
      for (const lateral of [u - w, u, u + w]) for (const depth of [start, end]) {
        const { x, y } = offset(f, lateral, depth);
        if (!inside(x, y) || picker.pick(x, y, 0) >= 0 || (level && Math.abs(ground(x, y) - z) > 0.17)) return false;
        for (const r of nearby) {
          const dx = x - r.x, dy = y - r.y;
          const t = Math.max(0, Math.min(r.length, dx * r.ux + dy * r.uy));
          if ((dx - t * r.ux) ** 2 + (dy - t * r.uy) ** 2 < (r.radius + 0.12) ** 2) return false;
        }
      }
      return true;
    }
    if (!free(0, 2.4, 0.25, 1.4, false)) continue;
    const bays = [];
    for (const u of [0, -6.05, 6.05]) {
      if (Math.abs(u) + 3 > f.len / 2 || !free(u, 3, 0.3, 2.5, true)) continue;
      bays.push(u);
    }
    const parking = bays.includes(0) && free(0, 2.4, 3.2, 5.65, true);
    const score = (parking ? 9 : 0) + bays.length * 3 + (roofBusy.has(f.bid) ? 0 : 2) + Math.min(f.len, 18) / 18;
    rows.push({ ...f, z, bays, parking, score });
  }
  rows.sort((a, b) => b.score - a.score);
  const used = new Set(), blocks = [];
  for (const row of rows) {
    if (used.has(row.bid)) continue;
    used.add(row.bid);
    const retail = row.bays.includes(0) && blocks.length < 50 &&
      !blocks.some(b => Math.hypot(b.x - row.x, b.y - row.y) < 20);
    if (retail) {
      blocks.push(row);
      for (const u of row.bays) {
        const pos = offset(row, u, 0.045);
        const kind = ['tea', 'fruit', 'snack'][stores.length % 3];
        const building = blds[row.bid];
        const circuit = shopAt(building,pos.x,pos.y);
        const code = building?.arcade?.span || circuit >= 256 ? circuit : (kind==='snack' ? 512 : 256) + circuit;
        stores.push({ ...row, ...pos, z: ground(pos.x, pos.y), kind, code });
      }
      if (row.parking) {
        for (const u of [-1.64, -0.55, 0.54, 1.63]) {
          const pos = offset(row, u, 4.4);
          scooters.push({ ...pos, z: ground(pos.x, pos.y), angle: row.angle + 0.10 });
        }
      }
    }
    const floors = Math.min(7, Math.floor((row.h - 0.1) / 3.3));
    if (balconies.length < 600) {
      for (const u of retail ? row.bays : [0]) {
        for (let j = 1; j < floors && balconies.length < 600 && 3.75 + 3.3 * (j - 1) + 2.9 <= row.h; j++) {
          balconies.push({ ...offset(row, u, 0), angle: row.angle, z: row.base + 3.75 + 3.3 * (j - 1) });
        }
      }
    }
  }
  // 只在原資料未配置加蓋、水塔與機房的低樓放置。區域邊界、天井和凹角都需留空。
  for (const f of [...blocks, ...fronts]) {
    if (roofs.length >= 260) break;
    if (roofBusy.has(f.bid) || f.h >= 24 || f.len < 8) continue;
    const rings = blds[f.bid].rings;
    const fits = (p, radius) => inside(p.x, p.y) && pointInPoly(p.x, p.y, rings) &&
      rings.every(r => distToRing(p.x, p.y, r) > radius);
    const shed = offset(f, 0, -4.15);
    if (!fits(shed, 3.78)) continue;
    const tank = [offset(f, 4.55, -3.8), offset(f, -4.55, -3.8), offset(f, 0, -7.9)].find(p => fits(p, 1.45));
    roofs.push({ ...shed, z: f.base + f.h, angle: f.angle, tank, bid: f.bid });
    roofBusy.add(f.bid);
  }
  return { blocks, stores, scooters, balconies, roofs };
}

async function snackShops(sites, night) {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const { scene } = await new GLTFLoader().loadAsync(new URL('./shop.glb', import.meta.url).href);
  scene.updateMatrixWorld(true);
  const shops = new THREE.Group();
  shops.name = 'snack';
  scene.traverse(obj => {
    if (!obj.isMesh) return;
    // 將 GLB 節點轉到店面座標，按燈籠與燈箱位置補光，免為每間店增加動態光源。
    const geometry = obj.geometry.clone().applyMatrix4(obj.matrixWorld);
    obj.material.onBeforeCompile = sh => {
      sh.uniforms.uNight = night;
      sh.vertexShader = 'varying vec3 vShop;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vShop = position;');
      sh.fragmentShader = 'varying vec3 vShop; uniform float uNight;\n' + sh.fragmentShader.replace(
        '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 lamp = vShop - vec3(1.96, 1.42, 1.47);
        vec3 box = vShop - vec3(-0.75, 2.13, 1.7);
        float warm = 0.74 / (0.35 + dot(lamp, lamp)) + 0.68 / (0.52 + dot(box, box));
        totalEmissiveRadiance *= mix(0.06, 0.66, uNight);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.58, 0.25) * warm * uNight;
        if (vShop.y < 0.085) {
          float seat = min(distance(vShop.xz, vec2(-0.98, 1.67)), min(distance(vShop.xz, vec2(-0.42, 1.86)), distance(vShop.xz, vec2(0.15, 1.60))));
          float ao = mix(0.28, 1.0, smoothstep(0.10, 0.36, seat));
          diffuseColor.rgb *= ao;
          totalEmissiveRadiance *= ao;
        }`);
    };
    const mesh = new THREE.InstancedMesh(geometry, obj.material, sites.length);
    sites.forEach(({ x,y,z,nx,ny }, i) => {
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(nx, -ny));
      m.scale(new THREE.Vector3(S,S,S)).setPosition(x*S, z*S, -y*S);
      mesh.setMatrixAt(i, m);
    });
    mesh.receiveShadow = true;
    shops.add(mesh);
  });
  return shops;
}


function instances(name, geometry, material, sites, palette) {
  const mesh = new THREE.InstancedMesh(geometry, material, sites.length);
  mesh.name = name;
  mesh.receiveShadow = true;
  const m = new THREE.Matrix4(), scale = new THREE.Vector3(S, S, S);
  sites.forEach(({ x, y, z, angle }, i) => {
    mesh.setMatrixAt(i, m.makeRotationY(angle).scale(scale).setPosition(x * S, z * S, -y * S));
    if (palette) mesh.setColorAt(i, new THREE.Color(palette[i % palette.length]));
  });
  return mesh;
}

function sign(kind, sites) {
  const tea = kind === 'tea';
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = tea ? '#caf1dd' : '#ffdda1';
  ctx.fillRect(0, 0, 768, 96);
  ctx.fillStyle = tea ? '#184c42' : '#792d19';
  ctx.font = 'bold 66px "PingFang TC",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(tea ? '茶　飲　·　現　沖' : '鮮　果　·　當　季', 384, 73);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.PlaneGeometry(tea ? 3.55 : 3.85, 0.46).translate(0, 3.25, 2.347);
  return instances(kind + '-sign', plane, new THREE.MeshBasicMaterial({ map }), sites);
}

function balconyMaterial(night) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uNight = night;
    sh.vertexShader = 'varying vec3 vLocal; varying float vRoom;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      vLocal = position;
      vRoom = fract(dot(instanceMatrix[3].xyz, vec3(41.31, 127.74, 33.8)));`);
    sh.fragmentShader = 'uniform float uNight; varying vec3 vLocal; varying float vRoom;\n' +
      sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float recess = smoothstep(0.0, 1.32, vLocal.z);
        diffuseColor.rgb *= 0.55 + 0.45 * recess;
        float occupied = smoothstep(0.3, 0.52, vRoom);
        float pane = 1.0 - step(0.001, abs(vLocal.z - 0.17));
        float blind = smoothstep(-0.9, -0.75, vLocal.x) * step(0.75, vRoom);
        vec3 tint = mix(vec3(1., 0.51, 0.18), vec3(1., 0.83, 0.64), vRoom);
        totalEmissiveRadiance += tint * uNight * (0.045 * diffuseColor.rgb +
          occupied * (0.21 * diffuseColor.rgb * (1.0 - recess) + pane * (0.46 - 0.27 * blind)));
      `);
  };
  return mat;
}

function tileMaterial(night) {
  const mat = new THREE.MeshStandardMaterial({ color: '#a69d8e', roughness: 0.83 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uNight = night;
    sh.vertexShader = 'varying vec3 vTile;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vTile = position;');
    sh.fragmentShader = 'uniform float uNight; varying vec3 vTile;\n' +
      sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 tile = vTile.xz / 0.5;
        vec2 grout = smoothstep(vec2(0.), fwidth(tile) + 0.015, 0.5 - abs(fract(tile) - 0.5));
        float ao = 0.35 + 0.65 * smoothstep(0.2, 2.4, vTile.z);
        diffuseColor.rgb *= ao * (0.79 + 0.21 * grout.x * grout.y);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.53, 0.29, 0.12) * uNight;`);
  };
  return mat;
}

function storeMaterial(night) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uNight = night;
    sh.vertexShader = 'attribute float glow; varying float vGlow; varying vec3 vLocal;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGlow = glow; vLocal = position;');
    sh.fragmentShader = 'uniform float uNight; varying float vGlow; varying vec3 vLocal;\n' +
      sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 d = vLocal.yz - vec2(2.32, 1.78);
        float pool = 0.84 / (0.65 + dot(d,d)) * (1.0 - smoothstep(1.8, 2.8, abs(vLocal.x)));
        totalEmissiveRadiance += diffuseColor.rgb * (vec3(1., 0.68, 0.39) * pool + vGlow) * uNight;`);
  };
  return mat;
}

async function parkedScooters(sites, night) {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const { scene } = await new GLTFLoader().loadAsync(new URL('./scooter.glb', import.meta.url).href);
  const group = new THREE.Group();
  group.name = 'scooters';
  scene.updateMatrixWorld(true);
  scene.traverse(obj => {
    if (!obj.isMesh) return;
    const geometry = obj.geometry.clone().applyMatrix4(obj.matrixWorld);
    const paint = ['#862f29', '#e0d9c5', '#385475', '#424347', '#87a8a1', '#d39d46'];
    const mat = obj.material;
    // 車漆的色調由 instanceColor 控制，夜間補光也要保留車色。
    mat.onBeforeCompile = sh => {
      sh.uniforms.uNight = night;
      sh.fragmentShader = 'uniform float uNight;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(0.135, 0.095, 0.06) * uNight;');
    };
    group.add(instances(mat.name, geometry, mat, sites, mat.name === 'body' ? paint : null));
  });
  const stripe = new THREE.MeshStandardMaterial({ color: '#ede4c9', roughness: 0.9 });
  const stalls = sites.map(s => ({ ...s, angle: s.angle - 0.1 }));
  for (const side of [-1, 1]) {
    const line = new THREE.PlaneGeometry(0.038, 2.05).rotateX(-Math.PI / 2).translate(0.535 * side, 0.018, 0);
    group.add(instances('stall-edge', line, stripe, stalls));
  }
  // 路面接觸陰影只需一張共用漸層，不把每輛車加入城市陰影貼圖。
  const plane = new THREE.PlaneGeometry(1.25, 2.35).rotateX(-Math.PI / 2).translate(0, 0.028, 0);
  group.add(instances('contact', plane, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 vUv; void main(){gl_FragColor=vec4(0.,0.,0.,0.52*(1.-smoothstep(0.14,0.5,length(vUv-0.5))));}',
  }), sites));
  return group;
}

export async function cityParts(layout, night, white = false, shopNight = night, clock = null) {
  const { roofs, balconies, stores, scooters } = layout;
  const tanks = roofs.filter(r => r.tank).map(r => ({ ...r, ...r.tank }));
  const snack = stores.filter(s => s.kind === 'snack');
  const [{ makePart }, { makeStore }, food, bikes] = await Promise.all([
    import('./parts.js'), !white && import('./stores.js'),
    !white && snack.length && snackShops(snack, clock ? night : shopNight).catch(e => console.warn('小吃店載入失敗', e)),
    !white && scooters.length && parkedScooters(scooters, night).catch(e => console.warn('機車載入失敗', e)),
  ]);
  const group = new THREE.Group();
  group.name = white ? 'maquette' : 'shops';
  const roof = new THREE.Group(), street = new THREE.Group();
  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.48, roughness: 0.33 });
  roof.add(instances('shed', makePart('shed'), matte, roofs, ['#fffaf0', '#c1d7e2', '#eddfce']));
  roof.add(instances('tank', makePart('tank'), steel, tanks));
  const contact = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 vUv; void main(){vec2 d=abs(vUv-0.5);gl_FragColor=vec4(0.,0.,0.,0.45*(1.-smoothstep(0.31,0.5,max(d.x,d.y))));}',
  });
  for (const [w, d, sites] of [[7.4, 5.5, roofs], [2.7, 2.7, tanks]]) {
    roof.add(instances('roof-shadow', new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2).translate(0,0.018,0), contact, sites));
  }
  const balcony = new THREE.Group();
  const apartment = balconyMaterial(night);
  for (const variant of white ? [2] : [0, 1]) {
    const placements = white ? balconies : balconies.filter((_, i) => i % 2 === variant);
    balcony.add(instances('balcony', makePart('balcony', variant), apartment, placements,
      ['#fffcf2', '#b9d8db', '#e7d0b4', '#d1dfc9', '#f3c9b8']));
  }
  if (white) {
    const plaster = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    street.add(instances('arcade', makePart('arcade'), plaster, stores));
    // 將各零件的材質轉為同一種暖白卡紙，保留凹面和底層的深淺。
    for (const layer of [roof, balcony]) layer.traverse(mesh => {
      if (!mesh.isInstancedMesh || mesh.name === 'roof-shadow') return;
      mesh.instanceColor = null;
      mesh.material = plaster;
      const { color, position } = mesh.geometry.attributes;
      for (let i = 0; i < color.count; i++) {
        const value = color.getX(i) * .3 + color.getY(i) * .6 + color.getZ(i) * .1;
        const shade = mesh.name === 'balcony' && position.getZ(i) < .25 ? .72 : 1;
        const tone = Math.min(.96, .18 + value * 1.58) * shade;
        color.setXYZ(i, tone, tone * .98, tone * .93);
      }
    });
  } else {
    // Each batch can be re-ordered independently when the camera moves.
    function timed(mesh, sites) {
      if(!clock) return mesh;
      attachCircuits(mesh.geometry,Float32Array.from(sites,s=>s.code));
      const m=mesh.material;
      if(!m.userData.circuit){
        const compile=m.onBeforeCompile;
        const key=m.customProgramCacheKey();
        m.onBeforeCompile=function(sh,renderer){
          compile.call(this,sh,renderer);
          switchSigns(sh,clock,m.isMeshBasicMaterial);
        };
        m.customProgramCacheKey=()=>key+'-store-clock';
        m.userData.circuit=true;
      }
      return mesh;
    }
    const mat = storeMaterial(clock ? night : shopNight);
    const paving = new THREE.BoxGeometry(6.02, 0.19, 2.44).translate(0, -0.053, 1.22);
    street.add(timed(instances('arcade-floor', paving, tileMaterial(night), stores),stores));
    for (const kind of ['tea', 'fruit']) {
      const sites = stores.filter(s => s.kind === kind);
      if (sites.length) street.add(timed(instances(kind, makeStore(kind), mat, sites),sites),timed(sign(kind, sites),sites));
    }
    if (food) { food.children.forEach(mesh=>timed(mesh,snack)); street.add(food); }
    if (bikes) street.add(bikes);
  }
  group.add(roof, balcony, street);
  group.userData.stats = { roofs: roofs.length, tanks: tanks.length, balconies: balconies.length,
    arcades: white ? stores.length : 0, stores: white ? 0 : stores.length - (food ? 0 : snack.length), scooters: bikes ? scooters.length : 0 };
  // 近景只提交焦點周圍的實例，平移跨過 40 公尺才更新矩陣。
  const batches = [];
  for (const layer of [street, balcony]) layer.traverse(mesh => {
    if (!mesh.isInstancedMesh) return;
    batches.push({ mesh, codes: mesh.geometry.attributes.aCircuit?.array.slice(), matrices: mesh.instanceMatrix.array.slice(), colors: mesh.instanceColor?.array.slice() });
    mesh.frustumCulled = false;
  });
  const last = new THREE.Vector3(Infinity, 0, Infinity);
  let radius = 0;
  group.userData.update = (distance, target) => {
    roof.visible = distance < 1.65;
    balcony.visible = distance < 0.64;
    street.visible = distance < 0.33;
    if (bikes) bikes.visible = distance < 0.19;
    if (!balcony.visible) return;
    const next = distance < 0.12 ? 0.22 : distance < 0.34 ? 0.48 : 0.85;
    if (radius === next && last.distanceToSquared(target) < 0.04 ** 2) return;
    radius = next;
    last.copy(target);
    for (const { mesh, matrices, colors, codes } of batches) {
      let n = 0;
      for (let j = 0; j < matrices.length; j += 16) {
        const dx = target.x - matrices[j + 12], dz = target.z - matrices[j + 14];
        if (dx * dx + dz * dz > radius * radius) continue;
        mesh.instanceMatrix.array.set(matrices.subarray(j, j + 16), n * 16);
        if (codes) mesh.geometry.attributes.aCircuit.array[n]=codes[j/16];
        if (colors) mesh.instanceColor.array.set(colors.subarray(j / 16 * 3, j / 16 * 3 + 3), n * 3);
        n++;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (codes) mesh.geometry.attributes.aCircuit.needsUpdate=true;
      if (colors) mesh.instanceColor.needsUpdate = true;
    }
  };
  return group;
}
