// Read only the public PMTiles ranges for the review areas. Report aggregates.
import {PMTiles} from 'pmtiles';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {tmerc} from '../../web/gen/geom.js';
const url=JSON.parse(fs.readFileSync('web/data-sources.json')).files.streetlights;
const source=new PMTiles({
  getKey:()=>url,
  async getBytes(start,length){
    const range='bytes='+start+'-'+(start+length-1);
    const key=createHash('sha256').update(url+range).digest('hex');
    const path='work/art-direction/cache/'+key;
    let data;
    if(fs.existsSync(path)){
      const record=fs.readFileSync(path);
      data=record.subarray(-length);
    }else{
      data=execFileSync('curl',['-fsSL','--max-time','30','-H','Range: '+range,url],{maxBuffer:30000000});
    }
    if(data.length!==length)throw Error('Incomplete tile range');
    return {data:data.buffer.slice(data.byteOffset,data.byteOffset+length)};
  }
});
const z=14, n=2**z;
const tile=([lon,lat])=>[Math.floor((lon+180)/360*n),Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n)];
for(const [site,lon,lat,half] of [
  ['xinyi',121.5645,25.0335,700],['tainan',120.2025,22.993,450],
  ['jiufen',121.8442,25.1095,700],['chishang',121.225,23.097,1500]]){
  const proj=tmerc(lon,lat);
  const [west,south]=tile(proj.inv(-half,-half)),[east,north]=tile(proj.inv(half,half));
  const entries=new Map();
  for(let x=west;x<=east;x++)for(let y=north;y<=south;y++){
    const t=await source.getZxy(z,x,y);
    if(!t)continue;
    const layer=new VectorTile(new Pbf(new Uint8Array(t.data))).layers.county_streetlights;
    for(let i=0;i<(layer?.length||0);i++){
      const f=layer.feature(i).toGeoJSON(x,y,z), [u,v]=proj.fwd(...f.geometry.coordinates);
      if(Math.max(Math.abs(u),Math.abs(v))<half)entries.set(u+','+v,f.properties);
    }
  }
  const rows=[...entries.values()];
  console.log(JSON.stringify({site,positions:rows.length,height:rows.filter(r=>+r.height_m>0).length,
    led:rows.filter(r=>/LED/i.test(r.lamp_type)||String(r.led).toLowerCase()==='true').length,
    watts:rows.filter(r=>+r.power_w>0).length,maxCount:rows.reduce((a,r)=>Math.max(a,+r.n_lamps||0),0),
    fields:[...new Set(rows.flatMap(Object.keys))].sort()}));
}
