// ESA WorldCover 2021 v200. Keep categories discrete. 0 always means unknown.
// Source tiles and the local grid start in the north-west. Farm textures start in the south-west.
import { inRing, centroid, inPoly, polyArea, bbox } from './geom.js';

export const COVER_Z = 12;
const TILE_SIZE = 384;

export function localCover(tiles,P,half,clipRing) {
  if (!tiles.size) return null;
  const n=Math.ceil(half/10), step=2*half/n, cells=new Uint8Array(n*n);
  const samples=new Uint8Array(n*n);
  let valid=0;
  for(let r=0;r<n;r++) for(let c=0;c<n;c++){
    const x=(c+.5)*step-half,y=half-(r+.5)*step;
    if(clipRing && !inRing(x,y,clipRing)) continue;
    const [lon,lat]=P.inv(x,y);
    const u=(lon+180)/360*2**COVER_Z, v=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*2**(COVER_Z-1);
    const a=Math.floor(u),b=Math.floor(v),tile=tiles.get(a+'/'+b);
    if(tile?.length!==TILE_SIZE*TILE_SIZE) continue;
    const value=tile[Math.floor((v-b)*TILE_SIZE)*TILE_SIZE+Math.floor((u-a)*TILE_SIZE)];
    if(value){cells[r*n+c]=value; valid++}
  }
  if(!valid) return null;
  // Only coherent 3×3 neighbourhoods may influence generated details.
  for(let r=1;r<n-1;r++) for(let c=1;c<n-1;c++){
    const i=r*n+c,t=cells[i];
    if(!t)continue;
    let same=0;
    for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++) if(cells[i+j*n+k]===t)same++;
    if(same>=7)samples[i]=t;
  }
  return {n,half,step,cells,samples,valid};
}

export function coverAt(grid,x,y){
  if(!grid || Math.abs(x)>=grid.half || Math.abs(y)>=grid.half)return 0;
  return grid.samples[Math.floor((grid.half-y)/grid.step)*grid.n+Math.floor((x+grid.half)/grid.step)]||0;
}

// Review only. A 2021 classification cannot prove newer buildings wrong.
export function auditSites(grid,buildings,features) {
  const review={year:2021,valid:grid.valid,buildings:0,waterConflicts:0,industrial:0,solar:0,openWaterSites:0,examples:[]};
  const note=(kind,x,y)=>{
    if(review.examples.length<8)review.examples.push({kind,x:Math.round(x),y:Math.round(y)});
  };
  for(const b of buildings){
    const rings=b._g || b.rings;
    if(b.on!==undefined || !rings || polyArea(rings)<150)continue;
    const [x,y]=centroid(rings), value=coverAt(grid,x,y);
    if(!value || !inPoly(x,y,rings))continue;
    review.buildings++;
    if(value===80){review.waterConflicts++;note('building',x,y)}
  }
  for(const f of features){
    if(!f.rings || !['solar','industrial','container_terminal'].includes(f.kind))continue;
    const [a,b,c,d]=bbox(f.rings);
    let wet=0,total=0;
    const stride=Math.max(grid.step,(c-a)/24,(d-b)/24);
    for(let y=b+stride/2;y<d;y+=stride)for(let x=a+stride/2;x<c;x+=stride){
      const v=coverAt(grid,x,y);
      if(!v || !inPoly(x,y,f.rings))continue;
      total++;
      if(v===80)wet++;
    }
    if(total<4)continue;
    review[f.kind==='solar'?'solar':'industrial']++;
    if(wet>total*.5){review.openWaterSites++;note(f.kind,...centroid(f.rings))}
  }
  return review;
}

// Expand the north-up reference to the south-up farm texture once in its worker.
export function farmEvidence(grid,size){
  if(!grid)return null;
  const {n,samples}=grid;
  const map=new Uint8Array(size*size), column=new Uint16Array(size);
  for(let x=0;x<size;x++)column[x]=Math.floor((x+.5)*n/size);
  for(let y=0;y<size;y++){
    const row=(n-1-column[y])*n;
    for(let x=0;x<size;x++)map[y*size+x]=samples[row+column[x]];
  }
  return map;
}
