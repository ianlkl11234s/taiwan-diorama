import assert from 'node:assert/strict';
import { walkingRoutes, streetWalkers } from '../../web/walkers.js';
import { markFrontages } from '../../web/xinyi.js';
import { BuildingPicker, buildingGeometry, surfaceHeight, terrainGeometry } from '../../web/geometry.js';

const surf = {N:64, M:65, half:64, step:2, E:new Float32Array(65**2).fill(3)};
const blocks = [{h:10, rings:[[[-5,-6],[5,-6],[5,6],[-5,6]]]}];
const picker = new BuildingPicker(blocks,40);
const roads = [{c:'footway',pts:[[-55,0],[55,0]]},{c:'primary',w:6,pts:[[-27,-12],[-27,12]]}];
const water = [{rings:[[[28,-4],[35,-4],[35,4],[28,4]]]}];
const tracks = walkingRoutes(roads,surf,picker,water,null,20);
assert.equal(tracks.length,4);
for (const path of tracks) {
  const start=path[0].x, end=path.at(-1).x;
  for (const [a,b] of [[-30,-24],[-5,5],[28,35]]) assert.ok(end<=a || start>=b);
}
const group = streetWalkers(roads,surf,picker,water,null,true);
assert.equal(group.children.length,2);
const body = group.children[0], init = body.instanceMatrix.array.slice();
group.userData.update(1);
assert.notDeepEqual(body.instanceMatrix.array,init);
assert.ok(body.instanceMatrix.array.every(Number.isFinite));
const geometry = buildingGeometry(blocks,surf);
for (const [name,x,expected] of [['全家',0,true],['全家',12,false],['補習班',0,false]]) {
  markFrontages(geometry,[{name,cat:'life',x,y:0}],picker,blocks);
  assert.equal(geometry.attributes.aShop.array.some(Boolean),expected);
}
surf.E = Float32Array.from(surf.E,(_,i)=>8*Math.sin(i/9)+Math.cos(i/113));
const terrain=terrainGeometry(surf,0.5), p=terrain.attributes.position;
for (let i=0; i<terrain.index.count; i+=3) {
  let x=0,y=0,z=0;
  for(const j of terrain.index.array.subarray(i,i+3)) {
    x+=p.getX(j)*1000/3; y-=p.getZ(j)*1000/3; z+=p.getY(j)*1000/3;
  }
  assert.ok(Math.abs(z-surfaceHeight(surf,x,y))<0.0001);
}
console.log('verify_streets: ok');
