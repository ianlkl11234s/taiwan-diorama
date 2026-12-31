import {buildings,wc,tiles} from './tiles.mjs';
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {bbox, tmerc, Grid, inPoly, polyArea, distRings} from '../../../web/gen/geom.js';
import {localCover, coverAt} from '../../../web/gen/worldcover.js';
import frames from '../frames.json' with {type:'json'};
import sites from '../../campus/sites.json' with {type:'json'};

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
