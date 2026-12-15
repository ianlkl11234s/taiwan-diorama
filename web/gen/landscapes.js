// 地景補充層以來源 id 去除跨磚重複，沿模型裁切輪廓裁切，投影後均為公尺。
import { coverAt, waterSupport } from './worldcover.js';
import pc from 'polygon-clipping';
import { clipLine, inRing, inPoly, polyArea, bbox } from './geom.js';
import { clipLineToRing } from '../shape-utils.js';

export function localLandscapes(raw, P, half, clipRing) {
  const edge = clipRing || [[-half,-half],[half,-half],[half,half],[-half,half]];
  const result = [];
  const project = ([lon,lat]) => P.fwd(lon,lat);
  for (const [id, pieces] of raw) {
    const props = { ...pieces[0].properties, id };
    const polygons = [];
    for (const {geometry:g} of pieces) {
      if (g.type === 'Point') {
        const point = project(g.coordinates);
        if (inRing(...point,edge)) result.push({...props,point});
        break;
      }
      if (g.type.endsWith('LineString')) {
        for (const line of g.type === 'LineString' ? [g.coordinates] : g.coordinates) {
          const path = line.map(project);
          const parts = clipRing ? clipLineToRing(path,clipRing) : clipLine(path,half);
          for (const pts of parts) if (pts.length > 1) result.push({...props,pts});
        }
      } else if (g.type.endsWith('Polygon')) {
        // 先在經緯度合併共邊，避免投影造成磚界裂縫。
        polygons.push(...(g.type === 'Polygon' ? [g.coordinates] : g.coordinates));
      }
    }
    if (!polygons.length) continue;
    try {
      const merged = polygons.length > 1 ? pc.union(...polygons) : polygons;
      const projected = merged.map(poly => poly.map(ring => ring.map(project)));
      for (const closed of pc.intersection(projected,[edge])) {
        const rings = closed.map(r => r.slice(0,-1));
        if (polyArea(rings) <= 2) continue;
        if (props.kind==='offshore') (result.offshore ??= []).push(rings);
        else if (props.kind==='outer_coast') (result.marine ??= []).push(rings);
        else if (props.kind==='coast_hint') (result.coast ??= []).push(rings);
        else if (props.kind==='pond_inland') (result.inland ??= []).push(rings);
        else if (props.kind==='pond_plain') (result.plains ??= []).push(rings);
        else result.push({...props,rings});
      }
    } catch {
      // 單一自交幾何不應拖垮其他圖層，也不能以未裁切的範圍代替。
      result.skipped = (result.skipped || 0) + 1;
    }
  }
  return result;
}

// 只從已確認的海面往外擴，未連通的內陸低地及高地維持原值。
export function extendBeachSea(sea,dem,n,res,offshore,reference=null) {
  if (!offshore?.length && !reference) return 0;
  const mid=(n-1)/2, queue=[], allowed=new Uint8Array(n*n);
  for(let i=0;i<n*n;i++){
    if(sea[i]) { queue.push(i); continue; }
    if(!(dem[i]>=0 && dem[i]<=24)) continue;
    const x=(i%n-mid)*res, y=(mid-Math.floor(i/n))*res;
    if(dem[i]<=16 && offshore?.some(r=>inPoly(x,y,r))) allowed[i]=1;
    else if(reference && coverAt(reference.grid,x,y)===80 && reference.zones.some(r=>inPoly(x,y,r)) &&
            !reference.protectedAt(x,y)) allowed[i]=2;
  }
  const start=queue.length;
  for(let h=0;h<queue.length;h++){
    const i=queue[h],c=i%n;
    for(const j of [i-n,i+n,c>0?i-1:-1,c<n-1?i+1:-1]){
      if(allowed[j] && !sea[j]){
        if(allowed[j]===2)reference.added++;
        sea[j]=1;queue.push(j);
      }
    }
  }
  return queue.length-start;
}

// In reclaimed aquaculture districts a low DEM cell can connect dry ground to
// the edge flood fill. Leave mapped rivers, wetlands and deep cells untouched.
export function protectLowlands(dem,n,res,landscape,water,level,bankCover=null,pondCentres=[]) {
  const mid=(n-1)/2;
  const protectedAreas=landscape.filter(f=>f.rings &&
    ['marina','harbour','beach','sand','wetland','mangrove','mud','salt_pond'].includes(f.kind)).map(f=>f.rings);
  const blocked=new Uint8Array(n*n);
  let raised=0;
  const mapped=bankCover && new Uint8Array(n*n);
  function visit(rings,protect){
    const [x0,y0,x1,y1]=bbox(rings);
    for(let r=Math.max(0,Math.ceil(mid-y1/res));r<=Math.min(n-1,mid-y0/res);r++){
      for(let c=Math.max(0,Math.ceil(mid+x0/res));c<=Math.min(n-1,mid+x1/res);c++){
        const i=r*n+c;
        if(blocked[i] || !(dem[i]>=-3 && dem[i]<=level) || !inPoly((c-mid)*res,(mid-r)*res,rings))continue;
        if(protect)blocked[i]=1;
        else { dem[i]=level+.35; if(mapped)mapped[i]=1; raised++; }
      }
    }
  }
  for(const rings of [...protectedAreas,...water])visit(rings,true);
  for(const rings of landscape.inland||[])visit(rings,false);
  if(bankCover && raised){
    // Count local pond centres, not the area of a single large water body.
    // The inset grid contains only source footprints; new banks never vote.
    const nearby=new Uint8Array(n*n);
    const reach=180/res;
    for(const [x,y] of pondCentres){
      const col=mid+x/res, row=mid-y/res;
      for(let r=Math.max(0,Math.ceil(row-reach));r<=Math.min(n-1,row+reach);r++)
        for(let c=Math.max(0,Math.ceil(col-reach));c<=Math.min(n-1,col+reach);c++){
          const i=r*n+c;
          if(nearby[i]<3 && (r-row)**2+(c-col)**2<=reach**2)nearby[i]++;
        }
    }
    // A road through grass can break a single-class consensus while still
    // being coherent land. Never bridge across unknown, water or wetland cells.
    const dry=v=>v===10 || v===20 || v===30 || v===40 || v===50;
    const {cells,step,half,n:width}=bankCover;
    function landAt(x,y){
      if(dry(coverAt(bankCover,x,y)))return true;
      if(!cells)return false;
      const col=Math.floor((x+half)/step),row=Math.floor((half-y)/step);
      if(col<1 || row<1 || col>=width-1 || row>=width-1)return false;
      const i=row*width+col;
      if(!dry(cells[i]))return false;
      let count=0;
      for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)if(dry(cells[i+j*width+k]))count++;
      return count>=7;
    }
    const banks=[], eligible=new Uint8Array(n*n);
    for(let r=1;r<n-1;r++)for(let c=1;c<n-1;c++){
      const i=r*n+c;
      if(blocked[i] || !(dem[i]>=-1 && dem[i]<=level))continue;
      if(!landAt((c-mid)*res,(mid-r)*res))continue;
      const across=(mapped[i-1] && mapped[i+1]) || (mapped[i-n] && mapped[i+n]);
      if(nearby[i]>=3)banks.push(i);
      else if(across){ dem[i]=level+.35; raised++; }
      else eligible[i]=1;
    }
    // Stop at gaps in the observed land strip and at a physical distance
    // from the original anchors. No inferred cell increases the search radius.
    let start=0;
    for(let d=res;d<=160 && start<banks.length;d+=res){
      const end=banks.length;
      for(;start<end;start++){
        const i=banks[start];
        for(const j of [i-1,i+1,i-n,i+n])if(eligible[j]){
          eligible[j]=0;
          banks.push(j);
        }
      }
    }
    for(const i of banks)dem[i]=level+.35;
    raised+=banks.length;
  }
  return raised;
}

// Some coastal DEMs end on positive ground. The closed OSM land boundary
// supplies the sea side, not a water label for inland depressions.
export function offshoreSeeds(sea,dem,n,res,reference){
  if(!reference?.marine?.length || !reference.grid.water)return 0;
  const {half,water}=reference.grid,mid=(n-1)/2;
  let added=0;
  for(let i=0;i<sea.length;i++){
    if(sea[i] || !(dem[i]>=0 && dem[i]<=24))continue;
    const x=(i%n-mid)*res,y=(mid-Math.floor(i/n))*res;
    if(Math.max(Math.abs(x),Math.abs(y))>half)continue;
    if(waterSupport(water,.5+x/(2*half),.5-y/(2*half))<.9 ||
       reference.protectedAt(x,y,true) || !reference.marine.some(r=>inPoly(x,y,r)))continue;
    sea[i]=1;
    added++;
  }
  return added;
}
