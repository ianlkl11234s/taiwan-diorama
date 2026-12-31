import assert from 'node:assert/strict';
import { Box3 } from 'three';
import sites from '../../web/places/landmark-studio/sites.json' with { type: 'json' };
import { makeSite } from '../../web/places/landmark-studio/kit.js';
import { locations } from '../../web/places/index.js';
import { tmerc } from '../../web/gen/geom.js';

for (const id of process.argv.length>2 ? process.argv.slice(2) : Object.keys(sites)) {
  const row=sites[id];
  assert.equal(!!locations[id],!!row.refine,id);
  const {default: build}=await import('../../web/places/landmark-studio/models/'+id+'.js');
  const site=makeSite(row,build);
  const p=tmerc(...row.center);
  for(const ring of row.outlines) {
    assert(site.omit(ring),id);
    assert(!site.omit(ring.map(([x,z])=>[x+300,z])),id);
    for (const [x,z] of ring) {
      const [a,b]=p.fwd(...p.inv(x,-z));
      assert(Math.hypot(a-x,b+z)<.01);
    }
  }
  const {group}=site.create();
  let tris=0;
  for(const mesh of group.children) {
    const attr=mesh.geometry.attributes.position;
    assert(attr.array.every(Number.isFinite),id);
    tris+=attr.count/3;
  }
  const {min,max}=new Box3().setFromObject(group);
  assert(Math.abs(min.y)<.1 && Math.abs(max.y-row.size[2])<row.size[2]*.2,id+' '+min.y+' '+max.y);
  console.log(id,group.children.length,tris,max.y.toFixed(1));
}
