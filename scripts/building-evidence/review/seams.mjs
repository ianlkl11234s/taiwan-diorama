// Compare unclipped tile copies in global integer space before the Worker deduplicates IDs.
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { bbox } from '../../../web/gen/geom.js';
import { createWriteStream, writeFileSync } from 'node:fs';
import { v7 } from './tiles.mjs';

const {minLon,maxLon,minLat,maxLat}=await v7.getHeader();
const X=lon=>Math.floor((lon+180)/360*16384);
const Y=lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192);
const rows=new Map(), out=createWriteStream('work/evidence/seams.jsonl');
const summary={tiles:0,near:0,crossing:0,noCopy:0,different:0,equal:0,withinOneUnit:0,largerDelta:0,crossingWithoutCopy:0};
for(let x=X(minLon);x<=X(maxLon);x++) for(let y=Y(maxLat);y<=Y(minLat);y++){
  const t=await v7.getZxy(14,x,y);
  if(!t) continue;
  const layer=new VectorTile(new Pbf(new Uint8Array(t.data))).layers.buildings;
  summary.tiles++;
  const m=40075017 / Math.cosh(Math.PI*(1-(y+.5)/8192)) / 16384 / layer.extent;
  for(let i=0;i<layer.length;i++){
    const f=layer.feature(i), e=f.extent;
    const rings=f.loadGeometry().map(r=>r.map(({x,y})=>[x,y]));
    const [a,b,c,d]=bbox(rings);
    const near=Math.min(...[a,b,c,d].flatMap(v=>[Math.abs(v),Math.abs(e-v)]))*m<.4;
    const crossing=a<0&&c>0 || b<0&&d>0 || a<e&&c>e || b<e&&d>e;
    if(!near&&!crossing) continue;
    const r=rows.get(f.id)||{copies:[],shapes:new Set()};
    rows.set(f.id,r);
    r.copies.push([x,y]);
    r.shapes.add(JSON.stringify(rings.map(r=>r.map(([u,v])=>[x*e+u,y*e+v]))));
    if(a+c<0 || a+c>=2*e || b+d<0 || b+d>=2*e) continue;
    const lon=(x+(a+c)/(2*e))/16384*360-180;
    const lat=Math.atan(Math.sinh(Math.PI*(1-(y+(b+d)/(2*e))/8192)))*180/Math.PI;
    r.owner={id:f.id,src:f.properties.src,at:[lon,lat],near,crossing};
  }
}
for(const {owner,copies,shapes} of rows.values()){
  if(!owner) continue;
  if(owner.near) summary.near++;
  if(owner.crossing) summary.crossing++;
  const comparison=copies.length===1?'noCopy':shapes.size>1?'different':'equal';
  summary[comparison]++;
  if(owner.crossing && comparison==='noCopy') summary.crossingWithoutCopy++;
  if(comparison==='different'){
    // Bidirectional vertex distance is robust to a rotated start vertex.
    // It does not prove equivalence of ring topology or of the underlying source.
    const polys=Array.from(shapes,s=>JSON.parse(s).flat());
    const directed=(a,b)=>a.reduce((d,[x,y])=>Math.max(d,b.reduce((best,[u,v])=>
      Math.min(best,Math.max(Math.abs(x-u),Math.abs(y-v))),Infinity)),0);
    owner.maxDelta=polys.reduce((d,p)=>Math.max(d,directed(polys[0],p),directed(p,polys[0])),0);
    if(owner.maxDelta<=1) summary.withinOneUnit++;
    else summary.largerDelta++;
  }
  out.write(JSON.stringify({...owner,copies,comparison,confidence:'unknown',sourceVersion:'v7',sourceDate:null,
    suggestion:comparison==='different'?'與原始建物環核對':'若懷疑切斷須對照獨立來源',after:null})+'\n');
}
out.end();
writeFileSync('work/evidence/seams.json',JSON.stringify(summary,null,2)+'\n');
console.log(summary);
