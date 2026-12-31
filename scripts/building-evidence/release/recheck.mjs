// Read neighbours independently from the source PMTiles, not clipped meshes.
import {readFileSync} from 'node:fs';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {tmerc,polyArea,distRings} from '../../../web/gen/geom.js';
import {tiles,v7} from '../review/tiles.mjs';

const results={};
for(const key of process.argv[2].split(',')){
  if(!/^f\d{3}$/.test(key)) throw Error('Invalid frame');
  const dir='work/evidence/runs/all/'+key+'/';
  const rows=JSON.parse(readFileSync(dir+'issues.json'));
  const {site}=JSON.parse(readFileSync(dir+'checkpoint.json'));
  const P=tmerc(site.lon,site.lat),bysource=new Map();
  for await(const [x,y,bytes] of tiles(v7,P,site.size_m/2+100,14)){
    const layer=new VectorTile(new Pbf(bytes)).layers.buildings;
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i);
      if(!bysource.has(f.id)) bysource.set(f.id,[]);
      bysource.get(f.id).push({f,x,y});
    }
  }
  const selected=rows.filter(r=>['needle','address','seam','road','overlap','spacing'].includes(r.type));
  results[key]=selected.map(({id,type,src,confidence,evidence,before,at})=>{
    const copies=bysource.get(id)??[];
    const shapes=copies.map(({f,x,y})=>f.loadGeometry().map(r=>r.map(p=>[p.x+x*f.extent,p.y+y*f.extent])));
    const match=copies[0]?.f.properties;
    const info={id,type,src,confidence,at,sourceHeight:match?.h,floors:match?.f,modelHeight:before.h,
      sourceCopies:copies.length,action:'hold'};
    if(type==='seam'){
      const equal=new Set(shapes.map(s=>JSON.stringify(s))).size===1;
      info.equalCopies=shapes.length>1 && equal;
      if(info.equalCopies) info.action='no-tile-mismatch';
    }
    if(type==='needle'||type==='address'){
      // A tall sliver is not sufficient evidence that an address was misplaced.
      // Store only a local comparison. Never cap to the median.
      const [x,y]=P.fwd(...at),heights=[];
      for(const [other,[item]] of bysource){
        if(other===id || !(item.f.properties.h>0)) continue;
        const g=item.f.toGeoJSON(item.x,item.y,14).geometry;
        if(g.type!=='Polygon') continue;
        const rings=g.coordinates.map(r=>r.map(pt=>P.fwd(...pt)));
        if(polyArea(rings)>15 && distRings(x,y,rings)<80) heights.push(item.f.properties.h);
      }
      heights.sort((a,b)=>a-b);
      info.neighbours=heights.length;
      info.medianNearby=heights.length?heights[Math.floor(heights.length/2)]:null;
    }
    if(evidence.other) info.otherPresent=bysource.has(evidence.other);
    return info;
  });
}
if(process.argv.includes('--jsonl')){
  for(const [frame,rows] of Object.entries(results)){
    for(const row of rows) console.log(JSON.stringify({frame,...row}));
  }
} else console.log(JSON.stringify(results));
