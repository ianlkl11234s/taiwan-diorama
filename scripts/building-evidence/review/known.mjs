// Recheck recorded exceptions from PLAN-coverage without changing landmark data.
import {readFileSync,writeFileSync} from 'node:fs';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import pc from 'polygon-clipping';
import {tmerc,polyArea,inPoly,distRings,round} from '../../../web/gen/geom.js';
import {buildings,v7} from './tiles.mjs';

const exceptions=[];
for(const [name,x,y] of [
  ['士林建照',121.524315,25.105004],
  ['臺中三層紀錄',120.63844,24.15862],
  ['漢來基地',120.296346,22.619414],
  ['臺北101主塔周圍',121.5645,25.0339]
]){
  const P=tmerc(x,y);
  const list=(await buildings(P,300)).map(b=>({
    id:b.id,src:b.src,f:b.f,h:b.h,area:round(polyArea(b.rings)),
    distance:inPoly(0,0,b.rings)?0:round(distRings(0,0,b.rings))
  })).sort((a,b)=>a.distance-b.distance);
  exceptions.push({name,at:[x,y],matches:list.filter((b,i)=>!b.distance || i===0)});
}
const deltas=[];
for(const line of readFileSync('work/evidence/seams.jsonl','utf8').trim().split('\n')){
  const row=JSON.parse(line);
  if(!(row.maxDelta>1)) continue;
  const P=tmerc(...row.at), geometries=[];
  for(const [x,y] of row.copies){
    const tile=await v7.getZxy(14,x,y);
    const layer=new VectorTile(new Pbf(new Uint8Array(tile.data))).layers.buildings;
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i);
      if(f.id!==row.id) continue;
      const g=f.toGeoJSON(x,y,14).geometry;
      geometries.push((g.type==='Polygon'?[g.coordinates]:g.coordinates)
        .map(poly=>poly.map(r=>r.map(p=>P.fwd(...p)))));
    }
  }
  const area=polys=>polys.reduce((sum,p)=>sum+polyArea(p),0);
  const a=geometries[0];
  const iou=Math.min(...geometries.slice(1).map(b=>area(pc.intersection(a,b))/area(pc.union(a,b))));
  deltas.push({id:row.id,source:row.src,at:row.at.map(x=>round(x,7)),iou:round(iou,4),
    areas:geometries.map(g=>round(area(g),2)),confidence:'unknown'});
}
deltas.sort((a,b)=>a.iou-b.iou);
console.log(JSON.stringify(exceptions),deltas.length,deltas.slice(0,2));
writeFileSync('work/evidence/known.json',JSON.stringify({version:'v7',exceptions,deltas},null,2)+'\n');
