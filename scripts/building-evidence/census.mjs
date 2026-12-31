// --no-clipping repeats the same id in neighbour tiles. Use inventory.py's bbox ownership.
import { readFileSync } from 'node:fs';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { bbox, polyArea } from '../../web/gen/geom.js';

const bytes = readFileSync('work/evidence/buildings_z14.pmtiles');
const pm = new PMTiles({getKey:()=> 'v7', getBytes:async (i,n)=>({data:Uint8Array.from(bytes.subarray(i,i+n)).buffer})});
const {minLon,maxLon,minLat,maxLat} = await pm.getHeader();
const X = lon=>Math.floor((lon+180)/360*16384);
const Y = lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192);
const totals = {tiles:0, buildings:0, bySource:{}, edge04:0, needle30:0, tall19:0};
for (let x=X(minLon); x<=X(maxLon); x++) for (let y=Y(maxLat); y<=Y(minLat); y++) {
  const t = await pm.getZxy(14,x,y);
  if (!t) continue;
  const l = new VectorTile(new Pbf(new Uint8Array(t.data))).layers.buildings;
  totals.tiles++;
  const m = 40075017 / Math.cosh(Math.PI*(1-(y+.5)/8192)) / 16384 / l.extent;
  for (let i=0; i<l.length; i++) {
    const f=l.feature(i), {src,h}=f.properties, e=f.extent;
    const rings=f.loadGeometry().map(r=>r.map(({x,y})=>[x,y]));
    const [a,b,c,d]=bbox(rings);
    if(a+c<0 || a+c>=2*e || b+d<0 || b+d>=2*e) continue;
    totals.buildings++;
    totals.bySource[src]=(totals.bySource[src]||0)+1;
    if(Math.min(...[a,b,c,d].flatMap(v=>[Math.abs(v),Math.abs(e-v)]))*m<.4) totals.edge04++;
    if(h>=19) totals.tall19++;
    if(h>=30 && src!=="ov_osm" && rings.reduce((s,r)=>s+polyArea([r]),0)*m*m<160) totals.needle30++;
  }
}
console.log(JSON.stringify(totals,null,2));
