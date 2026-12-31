import assert from 'node:assert/strict';
import {paperTerrain,acts} from '../../web/kinetic.js';
import {ringSignedArea} from '../../web/shape-utils.js';

assert.equal(new Set(acts.map(([id])=>id)).size,6);
const circle=Array.from({length:60},(_,i)=>[475*Math.cos(2*Math.PI*i/60),475*Math.sin(2*Math.PI*i/60)]);
const concave=[[-450,-440],[300,-375],[450,-5],[410,400],[80,80],[-100,400],[-467,360]];
const surf={N:64,E:Float32Array.from({length:65*65},(_,i)=>Math.sin(i%65/4)*48+Math.cos(Math.floor(i/65)/8)*110)};
const saved=surf.E.slice();
for(const clipRing of [null,circle,concave]){
  const {geo,panels,bottom}=paperTerrain({surf,sea:0,half:500,clipRing});
  const pos=geo.attributes.position,flags=geo.attributes.aAnchor;
  let area=0;
  assert.ok(panels>0 && panels<=36);
  assert.ok(pos.array.every(Number.isFinite));
  assert.ok(geo.attributes.normal.array.every(Number.isFinite));
  for(let i=0;i<pos.count;i+=3) {
    for(const j of [i+1,i+2]){
      assert.equal(flags.getX(i),flags.getX(j));
      assert.equal(flags.getY(i),flags.getY(j));
    }
    if(flags.getZ(i)!==0)continue;
    assert.ok(pos.getY(i)+bottom>=-1e-6);
    const tri=[0,1,2].map(k=>[pos.getX(i+k),pos.getZ(i+k)]);
    area+=Math.abs(ringSignedArea(tri));
  }
  const target=clipRing ? Math.abs(ringSignedArea(clipRing))/1e6 : 1;
  assert.ok(Math.abs(target-area)<1e-6,'clipped panel area');
  assert.deepEqual(surf.E,saved);
  console.log(panels,'panels, area',area.toFixed(5));
  geo.dispose();
}
