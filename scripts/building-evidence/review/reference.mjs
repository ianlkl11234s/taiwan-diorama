// Independent readback of the project's source tiles, before clipping or campus overrides.
import {PMTiles} from 'pmtiles';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {readFileSync, existsSync, writeFileSync} from 'node:fs';
import {tmerc, bbox, centroid, inPoly, polyArea, distRings, Grid, round} from '../../../web/gen/geom.js';
import {localCover, coverAt} from '../../../web/gen/worldcover.js';
import frames from '../frames.json' with {type:'json'};
import sites from '../../campus/sites.json' with {type:'json'};

function source(path){
  const bytes=readFileSync(path);
  return new PMTiles({getKey:()=>path,getBytes:async(i,n)=>({data:Uint8Array.from(bytes.subarray(i,i+n)).buffer})});
}
const v7=source('work/evidence/buildings_z14.pmtiles');
const wc=source('data/worldcover.pmtiles');
async function* tiles(pm,P,half,z){
  const [w,s]=P.inv(-half,-half), [e,n]=P.inv(half,half);
  const X=x=>Math.floor((x+180)/360*2**z);
  const Y=y=>Math.floor((1-Math.asinh(Math.tan(y*Math.PI/180))/Math.PI)*2**(z-1));
  for(let x=X(w);x<=X(e);x++) for(let y=Y(n);y<=Y(s);y++){
    const tile=await pm.getZxy(z,x,y);
    if(tile) yield [x,y,new Uint8Array(tile.data)];
  }
}
async function buildings(P,half){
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
const satellite=[];
for(const [id,,region,lon,lat,size] of frames){
  const P=tmerc(lon,lat),half=size/2, raw=new Map();
  for await(const [x,y,data] of tiles(wc,P,half,12)) raw.set(x+'/'+y,data);
  const grid=localCover(raw,P,half);
  const list=await buildings(P,half), index=new Grid(25);
  let eligible=0,built=0,crop=0,tree=0,urbanCells=0,emptyUrban=0;
  for(const b of list){
    index.insert(bbox(b.rings),b);
    if(polyArea(b.rings)<150 || !inPoly(b.u,b.v,b.rings)) continue;
    const label=coverAt(grid,b.u,b.v);
    if(label) eligible++;
    if(label===50) built++;
    if(label===40) crop++;
    if(label===10) tree++;
  }
  if(grid) for(let j=0;j<grid.samples.length;j++){
    if(grid.samples[j]!==50) continue;
    const x=(j%grid.n+.5)*grid.step-half,y=half-(Math.floor(j/grid.n)+.5)*grid.step;
    urbanCells++;
    if(![...index.query([x-30,y-30,x+30,y+30])].some(b=>inPoly(x,y,b.rings)||distRings(x,y,b.rings)<30)) emptyUrban++;
  }
  satellite.push({id,region,sourceCount:list.length,eligible,built,crop,tree,urbanCells,emptyUrban});
}
const school=[];
for(const [key,site] of Object.entries(sites)){
  const path='scripts/campus/facts/'+key+'.json';
  if(!site.school || !existsSync(path)) continue;
  const facts=JSON.parse(readFileSync(path));
  const {center,edits,high}=JSON.parse(readFileSync('web/campuses/'+key+'.json'));
  const P=tmerc(...center), list=await buildings(P,1900);
  for(const f of facts.buildings||[]){
    if(!f.f || f.high || f.basis || !(f.src || key==='ncku' && facts.sources.prop)) continue;
    const p=P.fwd(...f.at);
    const hit=list.filter(b=>inPoly(...p,b.rings));
    const current=edits.concat(high).filter(e=>e.name===f.name);
    school.push({key,name:f.name,at:f.at,floors:f.f,
      source:f.src||facts.sources.prop.url,ids:hit.map(b=>b.id),raw:hit.map(b=>b.f??null),
      applied:current.some(e=>e.f===f.f),unique:hit.length===1&&distRings(...p,hit[0].rings)>1});
  }
}
writeFileSync('work/evidence/references.json',JSON.stringify({satellite,school},null,2));
console.table(satellite);
console.log('documented floors',school.length,'unique',school.filter(b=>b.unique).length,'already applied',school.filter(b=>b.applied).length);
