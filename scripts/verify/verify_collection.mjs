import assert from 'node:assert/strict';
import {describeLand,curate} from '../../web/collection.js';
import {editions,sliceLand,specimen} from '../../web/terrain-art.js';
import {solarAt} from '../../web/solar.js';
import {ringSignedArea,ptInRing} from '../../web/shape-utils.js';

const profile={kind:'mixed',view:{az:132}};
const center={lon:121.55,lat:25.04};
const meta={center,size_m:1000,height:{max_m:9,min_m:2}};
const district=describeLand(profile,meta,[{h:208}]);
assert.equal(district.kind,'towers');
assert.equal(describeLand({...profile,kind:'farm'},meta,[]).kind,'farm');
assert.equal(describeLand(profile,{...meta,height:{max_m:230,min_m:0}},Array(200).fill({h:3})).kind,'slopes');
assert.equal(describeLand({...profile,kind:'forest',seaCover:.25},{...meta,height:{max_m:230,min_m:0}},[]).kind,'headland');
const full={az:155,el:30,score:.8,intent:'whole'};
const near={az:65,el:30,score:.9,intent:'guide'};
const set={shots:[full,near]};
for(const date of ['2026-06-21','2026-12-21']){
  const pick=curate(set,district,center,date);
  assert.deepEqual(pick,curate(set,district,center,date));
  assert.equal(pick.shot,full);
  assert.equal(curate(set,district,center,date,true).shot,near);
  const edge={...near,score:1,breakdown:{measured:{cover:.55,empty:{l:1,b:.35}}}};
  const hillside={...district,kind:'forest'};
  assert.equal(curate({shots:[near,edge]},hillside,center,date,true).shot,near);
  assert.equal(curate({shots:[near,edge]},district,center,date,true).shot,edge);
  assert.equal(curate({shots:[full]},district,center,date,true).shot,full);
  assert.ok(solarAt(center.lon,center.lat,date,pick.minute).altitude>4);
}
assert.equal(sliceLand(500,()=>0,null).layers.length,1);
assert.throws(()=>sliceLand(500,()=>NaN,null));
const bowl=sliceLand(500,(x,y)=>Math.hypot(x,y),null,49);
assert.equal(bowl.layers[2][0].length,2,'inner depression');
const area=layer=>layer.reduce((a,p)=>a+p.reduce((sum,r,i)=>sum+(i?-1:1)*Math.abs(ringSignedArea(r)),0),0);
for(let i=1;i<bowl.layers.length;i++)assert.ok(area(bowl.layers[i])<=area(bowl.layers[i-1]));
const diamond=[[-500,0],[0,-500],[500,0],[0,500]];
const clipped=sliceLand(500,(x,y)=>100*Math.sin(x/70)*Math.cos(y/100),diamond,49);
for(const layer of clipped.layers)for(const p of layer)for(const ring of p)for(const [x,y] of ring){
  assert.ok(ptInRing(x,y,diamond)||Math.abs(x)+Math.abs(y)<=500.0001);
}
for(const id of Object.keys(editions)){
  const root=specimen(clipped,id,.4);
  assert.ok(root.children.length>5);
  for(const mesh of root.children){
    const {position,normal}=mesh.geometry.attributes;
    assert.ok(position.count%3===0 && position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
    mesh.geometry.dispose(); mesh.material.dispose();
  }
}
console.log('collection, solar pairing, clipped contours, holes, six specimen materials OK');
