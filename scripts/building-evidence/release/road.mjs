// Secondary review only. Compare each tested foundation to the original v7
// polygon and nearby OSM centreline, not to its own generated road mesh.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {tmerc,bbox} from '../../../web/gen/geom.js';
import {tiles,v7,source} from '../review/tiles.mjs';
import {groundRoad,interiorMetres,profile} from './road.js';

const roads=source('work/evidence/osm_z14.pmtiles');
export async function* features(layer,pm,P,half){

  for await(const [x,y,bytes] of tiles(pm,P,half,14)){
    const l=new VectorTile(new Pbf(bytes)).layers[layer];
    if(!l)continue;
    for(let j=0;j<l.length;j++){
      const f=l.feature(j);

      yield {f,geometry:()=>f.toGeoJSON(x,y,14).geometry};
    }
  }
}
export async function inspect({site,walls},detail=false,sketches=null){
  const P=tmerc(site.lon,site.lat),half=site.size_m/2+100;
  const candidates=new Map(walls.map(w=>[w.id,{id:w.id,bid:w.bid,polys:[],crossings:new Map()}]));
  const project=line=>line.map(p=>P.fwd(...p));
  if(!walls.length)return [];
  for await(const {f,geometry} of features('buildings',v7,P,half)){
    const candidate=candidates.get(f.id);
    if(!candidate)continue;
    const g=geometry();
    for(const polygon of g.type==='Polygon'?[g.coordinates]:g.coordinates){
      const rings=polygon.map(project);
      candidate.polys.push({rings,box:bbox(rings)});
      if(sketches && !sketches.has(f.id))sketches.set(f.id,{rings,lines:new Map()});
    }
  }
  for await(const {f,geometry} of features('roads',roads,P,half)){
    if(!groundRoad(f.properties))continue;
    const g=geometry();
    const lines=(g.type==='LineString'?[g.coordinates]:g.coordinates).map(project);
    for(const candidate of candidates.values()){
      // A feature can be buffered or split at tile boundaries. Keep the
      // longest observed single intersection per source pair, never sum copies.
      for(const {rings,box:[w,s,e,n]} of candidate.polys)for(const line of lines){
        let length=0;
        for(let i=1;i<line.length;i++){
          const a=line[i-1],b=line[i];
          if(Math.min(a[0],b[0])>e || Math.max(a[0],b[0])<w ||
             Math.min(a[1],b[1])>n || Math.max(a[1],b[1])<s)continue;
          length+=interiorMetres(a,b,rings);
        }
        const length_m=Math.round(length*100)/100;
        if(length_m>(candidate.crossings.get(f.id)?.length_m??.01)){
          candidate.crossings.set(f.id,{feature:f.id,kind:f.properties.highway,length_m,
            ...(detail?profile(line,rings):{})});
          if(sketches){
            const sketch=sketches.get(candidate.id);
            sketch.rings=rings;
            sketch.lines.set(f.id,line);
          }
        }
      }
    }
  }
  const rows=[];
  for(const {id,bid,polys,crossings} of candidates.values()){
    if(!polys.length || crossings.size)
      rows.push({frame:site.name,id,bid,reason:polys.length?'centreline':'unmatched',
        confidence:polys.length?'probable':'unknown',action:'hold',crossings:[...crossings.values()]});
  }
  return rows;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  for(const key of process.argv[2].split(',')){
    if(!/^f\d{3}$/.test(key))throw Error('Invalid frame');
    const cp=JSON.parse(readFileSync('work/evidence/relief/'+key+'/checkpoint.json','utf8'));
    for(const row of await inspect(cp))console.log(JSON.stringify(row));
  }
}
