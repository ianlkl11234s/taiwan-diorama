// Recheck the ledger against the project's public point and polygon data.
// Avoid pulling new data if the caller supplied the cached snapshots.
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {PMTiles,FileSource} from 'pmtiles';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {locations} from '../../web/places/index.js';
import {tmerc,inRing} from '../../web/gen/geom.js';
import ledger from '../../docs/landmark-studio/catalog.json' with {type:'json'};
import src from '../../web/data-sources.json' with {type:'json'};

function asset(key,path){
  if(path)return readFileSync(path);
  const root='work/landmark-studio/cache';
  mkdirSync(root,{recursive:true});
  const dest=root+'/diorama_'+src.files[key].replaceAll('/','_');
  if(existsSync(dest))return readFileSync(dest);
  const bytes=execFileSync('curl',['-fsS','--max-time','90',src.base+src.files[key]],{maxBuffer:32*1024*1024});
  writeFileSync(dest,bytes);
  return bytes;
}
const names=JSON.parse(asset('placenames',process.argv[2])).rows;
const pm=new PMTiles(new FileSource(new File([asset('poi',process.argv[3])],'poi.pmtiles')));
const z=14,n=2**z;
const distance=(ring,point)=>{
  if(inRing(...point,ring)) return 0;
  let best=Infinity;
  ring.forEach(([x,y],i)=>{
    const [u,v]=ring[(i+1)%ring.length],dx=u-x,dy=v-y;
    const t=Math.max(0,Math.min(1,(-x*dx-y*dy)/(dx*dx+dy*dy||1)));
    best=Math.min(best,Math.hypot(x+t*dx,y+t*dy));
  });
  return best;
};
const checked={};
const failed=[];
for(const r of ledger){
  const [lon,lat]=r.research?.sourcePoint||[r.lon,r.lat];
  const project=tmerc(lon,lat).fwd;
  let verified=false;
  let layer;
  if(r.source===src.base+src.files.placenames){
    layer='v1';
    verified=names.some(([k,,x,y,,w])=>k===r.name && w===r.county+r.district && Math.hypot(...project(x,y))<1);
  } else if(r.source===src.base+src.files.poi){
    layer='v2';
    const x=Math.floor((lon+180)/360*n);
    const y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n);
    for(const [dx,dy] of [[0,0],[1,0],[-1,0],[0,-1],[0,1]]){
      const tile=await pm.getZxy(z,x+dx,y+dy);
      if(!tile)continue;
      const vt=new VectorTile(new Pbf(new Uint8Array(tile.data)));
      for(const l of Object.values(vt.layers))for(let i=0;i<l.length;i++){
        const f=l.feature(i);
        if(f.properties.name!==r.name)continue;
        const g=f.toGeoJSON(x+dx,y+dy,z).geometry;
        if(g.type==='Point' && Math.hypot(...project(...g.coordinates))<1)verified=true;
        if(g.type==='Polygon' && distance(g.coordinates[0].map(p=>project(...p)),[0,0])<5)verified=true;
      }
      if(verified)break;
    }
  } else if(r.existing){
    layer='existing';
    verified=locations[r.existing] && Math.hypot(...project(...locations[r.existing]))<1;
  }
  if(verified)checked[layer]=(checked[layer]||0)+1;
  else failed.push([r.id,r.name,lon,lat]);
}
console.log({checked,failed});
if(failed.length)process.exitCode=1;
