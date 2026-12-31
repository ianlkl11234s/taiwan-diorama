import { readFileSync, writeFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { makeSite } from '../../web/places/landmark-studio/kit.js';
import sites from '../../web/places/landmark-studio/sites.json' with {type:'json'};
import { tmerc } from '../../web/gen/geom.js';

const features=[], audit={};
for(const [id,row] of Object.entries(sites)) {
  const p=tmerc(...row.center);
  row.outlines.forEach((ring,index)=>{
    const coords=ring.concat([ring[0]]).map(([e,s])=>p.inv(e,-s).map(v=>+v.toFixed(8)));
    features.push({type:'Feature',properties:{id,index,name:row.name,
      source:id==='sandiao'?'estimated-envelope':'v7-simplified',shareAbove:.48},
      geometry:{type:'Polygon',coordinates:[coords]}});
  });
  if (!process.argv[2]) continue;
  const {default:build}=await import('../../web/places/landmark-studio/models/'+id+'.js');
  const site=makeSite(row,build);
  const {group}=site.create();
  group.updateMatrixWorld(true);
  const {buildings,meta}=JSON.parse(readFileSync(process.argv[2]+'/'+id+'.json'));
  if(Math.abs(meta.center.lon-row.center[0])>1e-6||Math.abs(meta.center.lat-row.center[1])>1e-6)
    throw Error('Regenerate pack '+id);
  const omit=[];
  buildings.forEach((b,i)=>{
    const ring=b.rings[0].map(([e,n])=>[e,-n]);
    if(site.omit(ring))omit.push(i);
  });
  // Project only ground-storey triangles, in the pack's east/north frame.
  const base=[];
  for(const mesh of group.children){
    const position=mesh.geometry.attributes.position;
    for(let i=0;i<position.count;i+=3) {
      const tri=[0,1,2].map(j=>new Vector3().fromBufferAttribute(position,i+j).applyMatrix4(mesh.matrixWorld));
      if(tri.some(v=>v.y<1.8))base.push(tri.map(v=>[v.x,-v.z]));
    }
  }
  audit[id]={base,omit};
}
writeFileSync('docs/landmark-studio/exclusions.geojson',JSON.stringify({type:'FeatureCollection',features})+'\n');
if(process.argv[2])process.stdout.write(JSON.stringify(audit));
