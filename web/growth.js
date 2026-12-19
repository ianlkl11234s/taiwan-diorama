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
  object?.traverse(child => { if (child !== object) parts.push({ object: child, visible: child.visible }); });
  return parts;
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
  const first = [...firstByBuilding.values()];
  const minX = Math.min(...first.map(p => p[0])), maxX = Math.max(...first.map(p => p[0]));
  const minZ = Math.min(...first.map(p => p[1])), maxZ = Math.max(...first.map(p => p[1]));
  const districtByBuilding = new Map(firstByBuilding);
  for (const [id, [x, z]] of districtByBuilding) {
    // 以每棟第一個頂點的 x/z 決定 180 m 街廓，並由西南向東北掃過。
    const bx = Math.floor((x / S) / 180), bz = Math.floor((z / S) / 180);
    const noise = ((Math.sin(bx * 127.1 + bz * 311.7) * 43758.5453) % 1 + 1) % 1;
    const sweep = .5 * ((x - minX) / Math.max(1e-6, maxX - minX)) + .5 * ((z - minZ) / Math.max(1e-6, maxZ - minZ));
    districtByBuilding.set(id, Math.min(1, Math.max(0, .72 * sweep + .28 * noise)));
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
float a4Rise = smoothstep(aA4District * .42, .58 + aA4District * .42, uA4Growth);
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
    const seated = phase(progress, 0, .25);
    terrain.visible = terrainState.visible && seated > .001;
    terrain.position.copy(terrainState.position);
    terrain.scale.copy(terrainState.scale);
    terrain.scale.y *= seated;
    terrain.position.y += (1-seated)*.045;
    terrain.updateMatrix();

    buildingRise.set(phase(progress, .24, .70));
    // Shadow depth materials do not inherit this display shader; keep their full
    // silhouettes out until every district has reached its actual height.
    buildings.castShadow = buildingShadow.cast && progress >= .70;
    buildings.receiveShadow = buildingShadow.receive;

    const treeAmount = phase(progress, .57, .84);
    const treeState = layers.find(state => state.object === vegetation);
    if (vegetation) vegetation.visible = treeState.visible && treeAmount > .001;
    const count = Math.ceil(trees.length * treeAmount);
    trees.forEach((part, index) => { part.object.visible = part.visible && index < count; });

    for (const [layer, from, to] of [[rail, .76, .95], [transit, .87, 1]]) {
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
    trees.forEach(({ object, visible }) => { object.visible = visible; });
    buildings.castShadow = buildingShadow.cast;
    buildings.receiveShadow = buildingShadow.receive;
    buildingRise.dispose();
    group.removeFromParent();
  }
  setProgress(0);
  return { group, duration: seconds, setProgress, setTime, reset, dispose };
}
