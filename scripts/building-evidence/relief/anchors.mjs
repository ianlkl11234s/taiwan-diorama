// Re-read only vector attributes and footprints, never imagery.
import {PMTiles} from 'pmtiles';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {readFileSync} from 'node:fs';
import pc from 'polygon-clipping';
import {tiles,buildings} from '../review/tiles.mjs';
import {tmerc,centroid,polyArea} from '../../../web/gen/geom.js';
import catalog from '../../../web/landmarks.json' with {type:'json'};

const path='work/evidence/osm_z14.pmtiles',bytes=readFileSync(path);
const pm=new PMTiles({getKey:()=>path,getBytes:async(i,n)=>({data:Uint8Array.from(bytes.subarray(i,i+n)).buffer})});
const area=mp=>mp.reduce((a,p)=>a+polyArea(p),0);
const records=[];
for(const [id,host,layer,feature] of [
  ['cks-memorial',14051033046707,'building_part',2105519518],
  ['presidential-office',14051033051786,'roads',2861094506],
]){
  const site=catalog.landmarks.find(l=>l.id===id),P=tmerc(...site.at);
  const matches=(await buildings(P,160)).filter(b=>b.id===host);
  if(matches.length!==1) throw Error('Ambiguous v7 host '+id);
  const b=matches[0],record={id,host,at:site.at,source:b.src,layer,feature};
  for await(const [x,y,arr] of tiles(pm,P,220,14)){
    const l=new VectorTile(new Pbf(arr)).layers[layer];
    for(let i=0;i<l?.length;i++){
      const f=l.feature(i);
      if(f.id!==feature) continue;
      const g=f.toGeoJSON(x,y,14).geometry;
      if(layer==='roads' && g.type==='LineString'){
        const p=g.coordinates.map(q=>P.fwd(...q)).sort((a,b)=>Math.hypot(...a)-Math.hypot(...b))[0];
        if(f.properties.name==='凱達格蘭大道' && p[0]>70 && p[0]<150 && Math.abs(p[1])<20)
          Object.assign(record,{name:f.properties.name,approach:p});
      }
      if(layer==='building_part' && g.type==='Polygon'){
        const part=g.coordinates.map(r=>r.map(q=>P.fwd(...q))),hole=b.rings;
        const coverage=area(pc.intersection(part,hole))/polyArea(part);
        if(coverage>.99) Object.assign(record,{coverage,area:polyArea(part),centre:centroid(part),partHeight:f.properties.height});
      }
    }
  }
  if(!record.approach&&!record.centre) throw Error('Anchor changed '+id);
  records.push(record);
}
console.log(JSON.stringify(records,null,2));
