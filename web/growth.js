// A4 城市生長：由 main.js 的既有時鐘驅動；不建立計時器，也不處理水體。
import * as THREE from 'three';
import { S } from './geometry.js';

const clamp = n => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
const ease = n => { n = clamp(n); return n * n * (3 - 2 * n); };
const phase = (n, from, to) => ease((n - from) / (to - from));

function snapshot(object) {
  if (!object) return null;
  return { object, visible: object.visible, position: object.position.clone(), scale: object.scale.clone(), quaternion: object.quaternion.clone() };
}
function restore(state) {
  if (!state) return;
  const { object } = state;
  object.visible = state.visible;
  object.position.copy(state.position);
  object.scale.copy(state.scale);
  object.quaternion.copy(state.quaternion);
  object.updateMatrix();
}
function childrenSnapshot(object) {
  const parts = [];
  // Stems and crowns are separate instance batches. Match their shared origin
  // once, so an unopened crown never floats above a half-grown trunk.
  const bases=new Map();
  const stems=object?.getObjectByName('trunks');
  const key=(a,o)=>a[o+12]+','+a[o+14];
  if (stems) {
    const a=stems.instanceMatrix.array;
    for(let i=0;i<stems.count;i++){
      const o=i*16;
      bases.set(key(a,o),a[o+13]-a[o+5]*.5);
    }
  }
  object?.traverse(child => {
    if (child === object) return;
    const part = { object: child, visible: child.visible };
    if (child.isInstancedMesh) {
      const source = new Float32Array(child.instanceMatrix.array);
      const seeds = new Float32Array(child.count), lift = new Float32Array(child.count);
      for (let i = 0; i < child.count; i++) {
        const o = i * 16, x = source[o + 12], z = source[o + 14];
        // 同一棵的 trunk/crown 共用位置雜湊；.86 使 progress=1 時必定全高。
        seeds[i] = (((Math.sin(x * 127.1 + z * 311.7) * 43758.5453) % 1 + 1) % 1) * .86;
        lift[i] = source[o+13]-(bases.get(key(source,o)) ?? source[o+13]);
      }
      Object.assign(part, { source, seeds, lift, count: child.count, stage: -1 });
    }
    parts.push(part);
  });
  return parts;
}
function setTreeGrowth(parts, amount) {
  for (const part of parts) {
    const { object } = part;
    object.visible = part.visible && amount > .001;
    if (!part.source) continue;
    const stage = Math.round(amount * 24);
    if (stage === part.stage) continue;
    part.stage = stage;
    const target = object.instanceMatrix.array;
    target.set(part.source);
    for (let i = 0; i < part.count; i++) {
      const o = i * 16, rise = ease(clamp((amount - part.seeds[i]) * 8));
      const spread=rise*(1+.25*(1-rise));
      target[o]*=spread; target[o+2]*=spread;
      target[o+8]*=spread; target[o+10]*=spread;
      target[o+5]*=rise;
      target[o+13]-=part.lift[i]*(1-rise);
    }
    object.count = part.count;
    object.instanceMatrix.needsUpdate = true;
    object.boundingSphere = null;
  }
}

// aBase 是既有 buildingGeometry 寫入的公尺高程。只縮放 base 以上的相對高度，
// 因此山坡或高架建物的樓底不會被縮向世界原點而離地。
function addGroundedRise(buildings) {
  if (!buildings?.geometry?.getAttribute('aBase') || !buildings.material) return { set() {}, dispose() {} };
  const geometry = buildings.geometry;
  const position = geometry.getAttribute('position');
  const bid = geometry.getAttribute('aBid');
  const previousDistrict = geometry.getAttribute('aA4District');
  const firstByBuilding = new Map();
  for (let i = 0; i < bid.count; i++) {
    const id = bid.getX(i);
    if (!firstByBuilding.has(id)) firstByBuilding.set(id, [position.getX(i), position.getZ(i)]);
  }
  const points = [...firstByBuilding.values()];
  const minX = Math.min(...points.map(p => p[0])), maxX = Math.max(...points.map(p => p[0]));
  const minZ = Math.min(...points.map(p => p[1])), maxZ = Math.max(...points.map(p => p[1]));
  // 五個固定核心同步擴張；位置雜訊只打散邊緣，完全可重播。
  const nuclei = [[.18,.24],[.73,.27],[.42,.62],[.82,.78],[.16,.81]]
    .map(([u,v]) => [minX + (maxX-minX)*u, minZ + (maxZ-minZ)*v]);
  const span = Math.hypot(maxX-minX, maxZ-minZ) || 1;
  const districtByBuilding = new Map();
  for (const [id, [x, z]] of firstByBuilding) {
    const d = Math.min(...nuclei.map(([nx,nz]) => Math.hypot(x-nx,z-nz))) / span;
    const noise = ((Math.sin(x * 127.1 + z * 311.7 + id * 74.7) * 43758.5453) % 1 + 1) % 1;
    districtByBuilding.set(id, Math.min(1, Math.max(0, .04 + 2.35*d + (noise-.5)*.32)));
  }
  const district = new Float32Array(bid.count);
  for (let i = 0; i < bid.count; i++) district[i] = districtByBuilding.get(bid.getX(i));
  geometry.setAttribute('aA4District', new THREE.BufferAttribute(district, 1));
  const materials = (Array.isArray(buildings.material) ? buildings.material : [buildings.material]).map(material => {
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey;
    const uniform = { value: 1 };
    material.onBeforeCompile = (shader, renderer) => {
      before?.(shader, renderer);
      shader.uniforms.uA4Growth = uniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uA4Growth; attribute float aA4District;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
float a4Rise = smoothstep(aA4District * .56, .28 + aA4District * .56, uA4Growth);
float a4Settle = smoothstep(aA4District * .56 + .21, aA4District * .56 + .41, uA4Growth);
a4Rise += .024 * sin(a4Settle * 3.14159265);
transformed.y = mix(aBase * ${S.toFixed(8)}, transformed.y, a4Rise);\nif (a4Rise <= .001) transformed.y = -100.0;`);
    };
    material.customProgramCacheKey = () => `${key?.call(material) || ''}|a4-growth`;
    material.needsUpdate = true;
    return { material, before, key, uniform };
  });
  return {
    set(value) { materials.forEach(item => { item.uniform.value = value; }); },
    dispose() {
      materials.forEach(({ material, before, key }) => {
        material.onBeforeCompile = before;
        material.customProgramCacheKey = key;
        material.needsUpdate = true;
      });
      if (previousDistrict) geometry.setAttribute('aA4District', previousDistrict);
      else geometry.deleteAttribute('aA4District');
    },
  };
}

/**
 * One-shot A4 opening; all fields are existing main.js objects. `vegetation` is
 * the current treeInst Group, not a Mesh. Water is deliberately not accepted.
 */
export function createCityGrowth({ terrain, buildings, vegetation, rail, transit, duration = 12 } = {}) {
  if (!terrain || !buildings) throw new TypeError('city growth requires terrain and buildings');
  const seconds = Math.max(.1, Number(duration) || 12);
  const group = new THREE.Group();
  group.name = 'city-growth-a4';
  const terrainState = snapshot(terrain);
  const buildingShadow = { cast: buildings.castShadow, receive: buildings.receiveShadow };
  const layers = [vegetation, rail, transit].map(snapshot).filter(Boolean);
  const trees = childrenSnapshot(vegetation);
  const buildingRise = addGroundedRise(buildings);
  let progress = 1, disposed = false;

  function setProgress(value) {
    if (disposed) return progress;
    progress = clamp(value);
    // A7: terrain never displaces, flattens, or becomes a floating slab.
    restore(terrainState);

    buildingRise.set(phase(progress, .24, .70));
    // Shadow depth materials do not inherit this display shader; keep their full
    // silhouettes out until every district has reached its actual height.
    buildings.castShadow = buildingShadow.cast && progress >= .70;
    buildings.receiveShadow = buildingShadow.receive;

    const treeAmount = phase(progress, .55, .84);
    const treeState = layers.find(state => state.object === vegetation);
    if (vegetation) vegetation.visible = treeState.visible && treeAmount > .001;
    // 每棵固定亂數決定出現時刻；24 段量化避免逐幀重傳所有 instance matrix。
    setTreeGrowth(trees, treeAmount);

    for (const [layer, from, to] of [[rail, .72, .91], [transit, .84, 1]]) {
      if (!layer) continue;
      const state = layers.find(item => item.object === layer);
      layer.visible = state.visible && phase(progress, from, to) > .001;
    }
    return progress;
  }
  function setTime(value) { return setProgress((Number(value) || 0) / seconds); }
  function reset() { return setProgress(0); }
  function dispose() {
    if (disposed) return;
    disposed = true;
    restore(terrainState);
    layers.forEach(restore);
    trees.forEach(({ object, visible, source, count }) => {
      object.visible = visible;
      if (!source) return;
      object.instanceMatrix.array.set(source);
      object.count = count; object.instanceMatrix.needsUpdate = true; object.boundingSphere = null;
    });
    buildings.castShadow = buildingShadow.cast;
    buildings.receiveShadow = buildingShadow.receive;
    buildingRise.dispose();
    group.removeFromParent();
  }
  setProgress(0);
  return { group, duration: seconds, setProgress, setTime, reset, dispose };
}
