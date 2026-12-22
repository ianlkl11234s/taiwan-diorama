// Metre-scale static rail infrastructure. X=east, Y=up, Z=south (-north).
import { routePath, exitBuffer, wrap, LOOP_SECONDS } from './city-motion.js';
import * as THREE from 'three';
import { S, sampleE } from './geometry.js';

const LIMIT = { track: 8500, sleeper: 7200, structure: 1100, catenary: 1800, cable: 1000, cabin: 24 };
const SPEC = {
  MRT: { gauge: 1.435, width: 3.8, rail: .13 }, THSR: { gauge: 1.435, width: 4.5, rail: .13 },
  TRA: { gauge: 1.067, width: 3.8, rail: .12 }, LRT: { gauge: 1.435, width: 3.25, rail: .11 },
  WENHU: { gauge: 1.88, width: 3.05, rail: .14 },
};
const isPoint = p => Array.isArray(p) && p.length >= 3 && p.every(Number.isFinite);
const point = p => new THREE.Vector3(p[0], p[2], -p[1]);

function frame(axis) {
  const x = axis.clone().normalize(), z = new THREE.Vector3(-axis.z, 0, axis.x).normalize();
  const y = z.clone().cross(x).normalize();
  return { x, y, z, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)) };
}
function item(at, axis, length, height, width) { return { at, ...frame(axis), length, height, width }; }
function vertical(at, height, width) { return { at, vertical: true, length: width, height, width }; }
function append(items, value, max, counts, key) { if (items.length >= max) { counts.capped = true; return false; } items.push(value); counts[key] = (counts[key] || 0) + 1; return true; }
function instances(geometry, material, values, group, name) {
  if (!values.length) return;
  const mesh = new THREE.InstancedMesh(geometry, material, values.length); mesh.name = name; mesh.castShadow = mesh.receiveShadow = true;
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3();
  for (let i = 0; i < values.length; i++) { const v = values[i]; scale.set(v.length, v.height, v.width); matrix.compose(v.at, v.vertical ? new THREE.Quaternion() : v.q, scale); mesh.setMatrixAt(i, matrix); }
  mesh.instanceMatrix.needsUpdate = true; group.add(mesh);
}
// Spacing is global over the polyline; short lines still get a midpoint sample.
function sampleLine(pts, spacing, visit, stopped) {
  let travelled = 0, next = spacing * .5, emitted = false;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], delta = pts[i].clone().sub(a), len = delta.length(); if (len < .1) continue;
    const axis = delta.multiplyScalar(1 / len);
    while (next <= travelled + len + 1e-6) { visit(a.clone().addScaledVector(axis, next - travelled), axis, i); emitted = true; next += spacing; if (stopped()) return; }
    travelled += len;
  }
  if (!emitted && travelled > .1) { const a = pts[0], b = pts[pts.length - 1]; visit(a.clone().lerp(b, .5), b.sub(a).normalize(), 0); }
}
function cableCabin(material, glass) {
  const group = new THREE.Group(); group.name = '纜車車廂';
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.05, 1.72), material); body.position.y = -2.08;
  const window = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.18, 1.76), glass); window.position.y = -1.96;
  const hanger = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, 1.1, 6), material); hanger.position.y = -.55;
  const front = new THREE.Mesh(new THREE.BoxGeometry(2.53,1.18,1.48), glass);
  front.position.y = -1.96;
  const divider = new THREE.Mesh(new THREE.BoxGeometry(.08,1.22,1.8), material);
  divider.position.y = -1.96;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.56,.13,1.81), glass);
  roof.position.y = -1.1;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.6,.14,.16), glass);
  group.add(body, window, hanger, front, divider, roof, grip);
  return group;
}

export function trackModels({ lines = [], stations = [], surf, inside = () => true, picker } = {}) {
  const group = new THREE.Group(); group.name = '軌道模型'; group.scale.setScalar(S);
  const gondolas=[];
  const counts = { lines: 0, track: 0, sleepers: 0, structure: 0, catenary: 0, cabins: 0, capped: false };
  const steel = new THREE.MeshStandardMaterial({ color: 0x293238, metalness: .68, roughness: .38 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xaaa69c, roughness: .96 });
  const ballast = new THREE.MeshStandardMaterial({ color: 0x666258, roughness: .92 });
  const slab = new THREE.MeshStandardMaterial({ color: 0x8d8b83, roughness: .88 });
  const grass = new THREE.MeshLambertMaterial({ color: 0x62824d });
  const wire = new THREE.MeshStandardMaterial({ color: 0x3e484c, metalness: .7, roughness: .35 });
  const cablePaint = new THREE.MeshStandardMaterial({ color: 0xd8d6cf, roughness: .7 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x263b45, metalness: .25, roughness: .2 });
  const beds = [], rails = [], sleepers = [], decks = [], edges = [], piers = [], crossbeams = [], posts = [], arms = [], wires = [], guide = [], cables = [], towers = [];
  const validStations = stations.filter(s => Number.isFinite(s?.x) && Number.isFinite(s?.y) && Number.isFinite(s?.z));
  const surface = p => surf?.E && Number.isFinite(surf.half) && Number.isFinite(surf.N) ? sampleE(surf.E, surf.half, surf.N, p.x, -p.z) : 0;
  const stationHit = (p, margin) => validStations.some(s => {
    const a = Number.isFinite(s.angle) ? s.angle : 0, dx = p.x - s.x, dy = -p.z - s.y;
    const along = dx * Math.cos(a) + dy * Math.sin(a), side = -dx * Math.sin(a) + dy * Math.cos(a);
    const length = Math.max(8, Number(s.length) || 30) * .5 + margin;
    const width = Math.max(5, Number(s.width) || Math.min(Number(s.length) || 30, 16) * .5) + margin;
    return Math.abs(along) < length && Math.abs(side) < width;
  });
  const clear = (p, margin = 0) => inside(p.x, -p.z, margin) && !(picker?.pick?.(p.x, -p.z, margin) >= 0) && !stationHit(p, margin);

  for (const line of lines) {
    // A filled category (notably sleepers) must not suppress later routes.
    if (!Array.isArray(line?.pts)) continue;
    const pts = line.pts.filter(isPoint).map(point); if (pts.length < 2) continue;
    counts.lines++;
    if (line.sys === 'CABLE') {
      for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], d = b.clone().sub(a), len = d.length(); if (len > .1) append(cables, item(a.clone().add(b).multiplyScalar(.5), d, len, .055, .055), LIMIT.cable, counts, 'track'); }
      const path=routePath(line.pts);
      const count=Math.min(LIMIT.cabin-counts.cabins,Math.ceil(path.length/48));
      const buffer=exitBuffer(path,inside,1);
      const canLoop=buffer && [pts[0],pts.at(-1)].every(p=>!inside(p.x,-p.z,2.6));
      for(let j=0;j<count;j++) {
        const phase=(j+.5)/count, p=path.at(path.length*phase);
        if(!canLoop && !clear(p,3)) continue;
        const car=cableCabin(cablePaint,glass);
        car.position.copy(p);
        if(canLoop) {
          car.traverse(m=>{if(m.isMesh) m.userData.moving=true;});
          gondolas.push({car,path,phase,count,buffer});
        }
        group.add(car); counts.cabins++;
      }
      sampleLine(pts,90,(p,axis)=>{
        // The cabin hangs beneath the cable. Keep its swept path clear of the mast.
        const side=frame(axis).z, mast=p.clone().addScaledVector(side,2.6);
        if(!clear(mast,4)) return;
        const ground=surface(mast), height=p.y+.32-ground;
        if(height<4.5) return;
        append(towers,vertical(mast.setY(ground+height/2),height,.85),LIMIT.structure,counts,'structure');
        const beam=p.clone().addScaledVector(side,1.3).setY(p.y+.23);
        append(towers,item(beam,side,3.55,.29,.62),LIMIT.structure,counts,'structure');
      },()=>towers.length>=LIMIT.structure);
      continue;
    }
    const sys = SPEC[line.sys] ? line.sys : 'MRT', spec = SPEC[sys];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], delta = b.clone().sub(a), len = delta.length(); if (len < .1) continue;
      const axis = delta.multiplyScalar(1 / len), mid = a.clone().add(b).multiplyScalar(.5), f = frame(axis);
      const bedMat = sys === 'THSR' ? slab : sys === 'LRT' ? (line.grassy ? grass : slab) : sys === 'WENHU' ? concrete : ballast;
      const bedHeight = sys === 'THSR' ? .30 : sys === 'LRT' ? .18 : sys === 'WENHU' ? .48 : line.elevated ? .26 : 1.1;
      append(beds, { ...item(mid.clone().addScaledVector(f.y, -bedHeight * .5), axis, len, bedHeight, spec.width), mat: bedMat }, LIMIT.track, counts, 'track');
      for (const side of [-1, 1]) append(rails, item(mid.clone().addScaledVector(f.z, side * spec.gauge * .5).addScaledVector(f.y, .12), axis, len, spec.rail, .105), LIMIT.track * 2, counts, 'track');
      if (sys === 'WENHU') for (const side of [-1, 1]) append(guide, item(mid.clone().addScaledVector(f.z, side * (spec.gauge * .5 + .31)).addScaledVector(f.y, .36), axis, len, .20, .14), LIMIT.track * 2, counts, 'track');
      if (line.elevated) {
        append(decks, item(mid.clone().addScaledVector(f.y, -.54), axis, len, .52, spec.width + .7), LIMIT.track, counts, 'track');
        for (const side of [-1, 1]) append(edges, item(mid.clone().addScaledVector(f.z, side * (spec.width * .5 + .27)).addScaledVector(f.y, -.12), axis, len, .38, .16), LIMIT.track * 2, counts, 'track');
      }
    }
    if (sys === 'TRA' || sys === 'MRT') sampleLine(pts, sys === 'LRT' ? 1.15 : 1.6, (p, axis) => append(sleepers, item(p.clone().add(new THREE.Vector3(0, .035, 0)), new THREE.Vector3(-axis.z, 0, axis.x), spec.gauge + 1.15, .14, .22), LIMIT.sleeper, counts, 'sleepers'), () => {
      if (sleepers.length >= LIMIT.sleeper) counts.capped = true;
      return sleepers.length >= LIMIT.sleeper;
    });
    if (line.elevated) sampleLine(pts, 30, (p, axis) => {
      if (!clear(p, 2)) return; const ground = surface(p)-.2, h = p.y - ground - .7; if (h < 1.5) return;
      append(piers, vertical(new THREE.Vector3(p.x, ground + h * .5, p.z), h, 1.3), LIMIT.structure, counts, 'structure');
      append(crossbeams, item(p.clone().add(new THREE.Vector3(0, -.76, 0)), new THREE.Vector3(-axis.z, 0, axis.x), spec.width + 1.05, .34, .48), LIMIT.structure, counts, 'structure');
    }, () => piers.length >= LIMIT.structure);
    if (line.electrified && sys !== 'WENHU') {
      sampleLine(pts, 42, (p, axis) => {
        const f = frame(axis), offset=spec.width*.5+.26, at = p.clone().addScaledVector(f.z, offset);
        if (!clear(at, .5)) return;
        const ground = line.elevated ? p.y-.52 : surface(at)-.1, h = p.y-ground+5.35;
        if (h<1) return;
        append(posts, vertical(new THREE.Vector3(at.x,ground+h*.5,at.z), h,.16), LIMIT.catenary,counts,'catenary');
        append(arms,item(at.clone().addScaledVector(f.z,-offset/2).setY(p.y+5.1),f.z,offset+.45,.12,.14),LIMIT.catenary,counts,'catenary');
      }, () => posts.length >= LIMIT.catenary);
      for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], d = b.clone().sub(a), len = d.length(); if (len > .1) append(wires, item(a.clone().add(b).multiplyScalar(.5).add(new THREE.Vector3(0, 5.02, 0)), d, len, .045, .045), LIMIT.catenary, counts, 'catenary'); }
    }
  }
  for (const mat of [ballast, slab, grass, concrete]) instances(new THREE.BoxGeometry(1, 1, 1), mat, beds.filter(v => v.mat === mat), group, mat === grass ? '草皮軌道' : '道床');
  instances(new THREE.BoxGeometry(1, 1, 1), steel, rails, group, '鋼軌'); instances(new THREE.BoxGeometry(1, 1, 1), concrete, sleepers, group, '軌枕');
  instances(new THREE.BoxGeometry(1, 1, 1), concrete, decks, group, '高架橋面'); instances(new THREE.BoxGeometry(1, 1, 1), concrete, edges, group, '高架側緣');
  instances(new THREE.BoxGeometry(1, 1, 1), concrete, piers, group, '高架橋柱'); instances(new THREE.BoxGeometry(1, 1, 1), concrete, crossbeams, group, '高架橫梁');
  instances(new THREE.BoxGeometry(1, 1, 1), steel, guide, group, '文湖線導軌'); instances(new THREE.BoxGeometry(1, 1, 1), wire, posts, group, '電線桿');
  instances(new THREE.BoxGeometry(1, 1, 1), wire, arms, group, '架空電橫臂'); instances(new THREE.BoxGeometry(1, 1, 1), wire, wires, group, '架空電線');
  instances(new THREE.BoxGeometry(1, 1, 1), wire, cables, group, '纜車鋼索'); instances(new THREE.BoxGeometry(1, 1, 1), concrete, towers, group, '纜車支塔');
  function update(seconds) {
    for(const {car,path,phase,count,buffer} of gondolas) {
      // Equal spacing makes the cars interchangeable at the loop seam.
      const steps=Math.max(1,Math.round(4*LOOP_SECONDS*count/(path.length+2*(buffer+1.3))));
      const t=wrap(phase+wrap(seconds,LOOP_SECONDS)*steps/(count*LOOP_SECONDS),1);
      const d=t*(path.length+2*(buffer+1.3))-(buffer+1.3);
      path.at(d,car.position);
      const direction=path.at(d+1).sub(car.position);
      car.rotation.y=Math.atan2(-direction.z,direction.x);
    }
  }
  update(0);
  return { group, counts, update, moving:gondolas.length };
}
