// 航港局燈塔、OSM 風機、漁業署箱網區。資料與幾何只在首次啟用時載入。
import * as THREE from 'three';
import sites from './gen/coastal-sites.json' with { type: 'json' };
import { sampleE, S } from './geometry.js';
import { ptInRing } from './shape-utils.js';
import { bbox } from './gen/geom.js';

function addLighthouse(group, x, y, ground, nightLights, sizeM = 18) {
  const root = new THREE.Group();
  root.position.set(x * S, ground * S, -y * S);
  const h = Math.max(10, Math.min(42, Number(sizeM) || 18)) * S;
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f0e7, roughness: 0.72 });
  const band = new THREE.MeshStandardMaterial({ color: 0x254d61, roughness: 0.62 });
  const lantern = new THREE.MeshStandardMaterial({ color: 0xb9e5ec, emissive: 0x7ccbd5, emissiveIntensity: 0.25, roughness: 0.2 });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.13, h * 0.19, h * 0.78, 10), white);
  tower.position.y = h * 0.39; root.add(tower);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.142, h * 0.155, h * 0.12, 10), band);
  stripe.position.y = h * 0.43; root.add(stripe);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.19, h * 0.19, h * 0.025, 12), band);
  deck.position.y = h * 0.80; root.add(deck);
  const room = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.115, h * 0.115, h * 0.14, 10), lantern);
  room.position.y = h * 0.88; root.add(room);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(h * 0.15, h * 0.12, 10), band);
  roof.position.y = h * 1.01; root.add(roof);
  group.add(root);
  addBeam(root, h * 0.88, lantern, nightLights);
}

// 透明光錐不增加場景即時光源，漸淡至遠端。
function addBeam(root, height, lantern, nightLights) {
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.027, 0.32, 20, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying float intensity;
      void main() { vec3 view = normalize(-(modelViewMatrix * vec4(position,1.)).xyz);
        float facing = abs(dot(normalize(normalMatrix * normal), view));
        intensity = pow(uv.y, 2.4) * smoothstep(0.15, 0.95, facing); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying float intensity; uniform float strength;
      void main() { gl_FragColor = vec4(1.,0.85,0.52,0.24 * intensity * strength); }`,
    uniforms: { strength: { value: 0 } },
  }));
  beam.rotation.z = Math.PI / 2;
  beam.position.x = 0.16;
  const pivot = new THREE.Group();
  pivot.position.y = height;
  pivot.add(beam);
  root.add(pivot);
  nightLights.push({ pivot, beam, lantern });
}

// 風機分批繪製，只有葉片在動態模式下更新矩陣。
function windFarm(group, sites) {
  const h = 78 * S;
  const mat = new THREE.MeshStandardMaterial({ color: 0xe4e9e7, roughness: 0.52, metalness: 0.08 });
  const towers = new THREE.InstancedMesh(new THREE.CylinderGeometry(h*0.018, h*0.043, h, 8), mat, sites.length);
  const hubs = new THREE.InstancedMesh(new THREE.BoxGeometry(h*0.16, h*0.052, h*0.055), mat, sites.length);
  const blade = new THREE.CylinderGeometry(h*0.004, h*0.021, h*0.43, 5).translate(0,h*0.215,0);
  const blades = new THREE.InstancedMesh(blade, mat, sites.length*3);
  const matrix = new THREE.Matrix4();
  sites.forEach(([x,y,z],i) => {
    towers.setMatrixAt(i, matrix.makeTranslation(x, y+h/2, z));
    hubs.setMatrixAt(i, matrix.makeTranslation(x+h*0.055, y+h, z));
  });
  group.add(towers, hubs, blades);
  let last;
  return seconds => {
    if (last === seconds) return;
    last = seconds;
    sites.forEach(([x,y,z],i) => {
      for (let j = 0; j < 3; j++) {
        matrix.makeRotationX(seconds*0.55 + i*1.23 + j*2*Math.PI/3);
        matrix.setPosition(x-h*0.03, y+h, z);
        blades.setMatrixAt(3*i+j, matrix);
      }
    });
    blades.instanceMatrix.needsUpdate = true;
  };
}

export function createCoastal({ half, P, clipRing, surf, beacons = [] }) {
  const group = new THREE.Group(), rotors = [], lights = [], floats = [];
  let updateFloats = null;
  const counts = { towers: 0, turbines: 0, cages: 0 };
  const inside = (x, y) => Math.abs(x) < half && Math.abs(y) < half && (!clipRing || ptInRing(x, y, clipRing));
  const bed = (x, y) => sampleE(surf.E, half, surf.N, x, y);
  for (const [lon, lat] of sites.lighthouses) {
    const [x, y] = P.fwd(lon, lat);
    // 已有專屬模型的燈塔不再放通用塔，只把光束移到模型燈室（登錄座標最多偏約 100 m）。
    const own = beacons.find(([a, b]) => Math.hypot(a - x, b - y) < 150);
    if (own) {
      const root = new THREE.Group();
      root.position.set(own[0] * S, 0, -own[1] * S);
      group.add(root);
      addBeam(root, own[2] * S, new THREE.MeshStandardMaterial(), lights);
      counts.towers++;
      continue;
    }
    if (!inside(x, y)) continue;
    addLighthouse(group, x, y, Math.max(0, bed(x,y)), lights);
    counts.towers++;
  }
  for (const [lon, lat] of sites.windTurbines) {
    const [x, y] = P.fwd(lon, lat);
    if (!inside(x, y)) continue;
    rotors.push([x*S, Math.max(0, bed(x,y))*S, -y*S]);
    counts.turbines++;
  }

  // 官方面僅表示養殖範圍。在區內且四周有海水的位置放置示意浮環。
  if (surf.seaLevel !== null) for (const [,coords] of sites.cageNets) {
    const ring = coords.map(([lon, lat]) => P.fwd(lon, lat));
    const [x0,y0,x1,y1] = bbox([ring]);
    const before = floats.length;
    const gap = Math.max(18, Math.max(x1-x0, y1-y0) / 12);
    for (let y = y0 + gap/2; y < y1; y += gap) for (let x = x0 + gap/2; x < x1; x += gap) {
      if (!inside(x,y) || !ptInRing(x,y,ring) || bed(x,y) >= surf.seaLevel) continue;
      if ([-7,7].every(dx => [-7,7].every(dy => inside(x+dx,y+dy) && ptInRing(x+dx,y+dy,ring) && bed(x+dx,y+dy) < surf.seaLevel))) {
        // 同一養殖區由西南角起算，平移選框仍保留相同浪相。
        floats.push([x,y,(x-x0)*0.19+(y-y0)*0.13]);
      }
    }
    if (floats.length > before) counts.cages++;
  }
  if (floats.length) {
    // 箱網位置來自範圍資料，不假定各網具的顏色；同一批浮環只加極小色差，
    // 讓重複的低面數示意不會形成單一橘色棋盤。
    const floatMat = new THREE.MeshStandardMaterial({ color: 0xd28b4c, roughness: 0.6 });
    const hoops = new THREE.InstancedMesh(new THREE.TorusGeometry(5*S,0.64*S,5,16),
      floatMat, floats.length);
    const mat = new THREE.Matrix4().makeRotationX(Math.PI/2);
    const tint = new THREE.Color();
    floats.forEach(([x,y,phase],i) => {
      hoops.setMatrixAt(i,mat.setPosition(x*S,(surf.seaLevel+0.45)*S,-y*S));
      const tone = 0.88 + 0.10 * Math.sin(phase);
      hoops.setColorAt(i,tint.setRGB(tone, tone*(0.95 + 0.04*Math.cos(phase)), tone*0.90));
    });
    hoops.instanceColor.needsUpdate = true;
    hoops.userData.coastalFloats = true;
    group.add(hoops);
    let lastFloatTick = -Infinity;
    // 海面本身是 shader 動畫；浮環以稀疏更新跟上小幅浪湧，避免沿岸看起來漂浮在水面外。
    updateFloats = seconds => {
      const tick = Math.floor(seconds * 12);
      if (tick === lastFloatTick) return;
      lastFloatTick = tick;
      const wave = tick / 12;
      floats.forEach(([x,y,phase],i) => {
        const sway = Math.sin(wave * 0.47 + phase) * 0.18;
        const rise = Math.sin(wave * 0.83 + phase) * 0.11;
        hoops.setMatrixAt(i, mat.setPosition((x + sway)*S, (surf.seaLevel + 0.45 + rise)*S, (-y + sway*0.35)*S));
      });
      hoops.instanceMatrix.needsUpdate = true;
    };
  }
  const spin = rotors.length ? windFarm(group, rotors) : null;
  return {
    group, counts,
    update(seconds, night) {
      spin?.(seconds);
      updateFloats?.(seconds);
      for (const { pivot, beam, lantern } of lights) {
        pivot.visible = night > 0.02;
        pivot.rotation.y = seconds * 0.45;
        beam.material.uniforms.strength.value = night;
        lantern.emissiveIntensity = 0.25 + night * 3;
      }
    },
  };
}
