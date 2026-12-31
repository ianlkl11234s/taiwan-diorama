// Independent readback of the project's source tiles, before clipping or campus overrides.
import {PMTiles} from 'pmtiles';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {readFileSync} from 'node:fs';
import {centroid,tmerc} from '../../../web/gen/geom.js';
export function source(path){
  const bytes=readFileSync(path);
  return new PMTiles({getKey:()=>path,getBytes:async(i,n)=>({data:Uint8Array.from(bytes.subarray(i,i+n)).buffer})});
}
export const v7=source('work/evidence/buildings_z14.pmtiles');
export const wc=source('data/worldcover.pmtiles');
export async function* tiles(pm,P,half,z){
  const [w,s]=P.inv(-half,-half), [e,n]=P.inv(half,half);
  const X=x=>Math.floor((x+180)/360*2**z);
  const Y=y=>Math.floor((1-Math.asinh(Math.tan(y*Math.PI/180))/Math.PI)*2**(z-1));
  for(let x=X(w);x<=X(e);x++) for(let y=Y(n);y<=Y(s);y++){
    const tile=await pm.getZxy(z,x,y);
    if(tile) yield [x,y,new Uint8Array(tile.data)];
  }
}
export async function buildings(P,half){
  const seen=new Set(), out=[];
  for await(const [x,y,bytes] of tiles(v7,P,half,14)){
    const l=new VectorTile(new Pbf(bytes)).layers.buildings;
    for(let i=0;i<l.length;i++){
      const f=l.feature(i);
      if(seen.has(f.id)) continue;
      seen.add(f.id);
      const g=f.toGeoJSON(x,y,14).geometry;
      for(const q of g.type==='Polygon'?[g.coordinates]:g.coordinates){
        const rings=q.map(r=>r.map(p=>P.fwd(...p)));
        const [u,v]=centroid(rings);
        if(Math.max(Math.abs(u),Math.abs(v))<=half) out.push({id:f.id,...f.properties,rings,u,v});
      }
    }
  }
  return out;
}

if (process.argv[1]?.endsWith('/tiles.mjs')) {
  const [x,y,size]=process.argv.slice(2).map(Number);
  const list=await buildings(tmerc(x,y),size/2);
  console.log(JSON.stringify({scope:'v7-centroids-only',count:list.length,ids:list.map(b=>b.id)}));
}
