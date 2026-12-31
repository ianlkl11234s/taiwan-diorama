// Site-specific opt-in adapters. Keep these records out of the generic generator.
import {ShapeUtils,Vector2} from 'three';
import pc from 'polygon-clipping';
import {LANDMARK_BUILDERS} from '../../../web/landmarks-geo.js';
import {joinSections,localPoint} from '../../../web/landmark-parts.js';
import {ensureCCW} from '../../../web/shape-utils.js';
import {centroid,polyArea,ringArea} from '../../../web/gen/geom.js';
import catalog from '../../../web/landmarks.json' with {type:'json'};
import evidence from './anchors.json' with {type:'json'};

const registry={
  'presidential-office':[14051033051786,3,132,93,110],
  'cks-memorial':[14051033046707,2,147,124,245],
  'taipei-dome':[14055129016729,1,227,169,195],
  'taoyuan-arena':[14042842055863,1,138,137,105],
  'sys-memorial':[14055129014480,1,113,109,110],
};
const requireFit=(v,msg)=>{if(!v) throw Error('Unverified landmark '+msg);};
const atZ=(ring,z)=>ring.map(([x,y])=>[x,y,z]);
const area=mp=>mp.reduce((a,p)=>a+polyArea(p),0);
const iou=(a,b)=>area(pc.intersection(a,b))/area(pc.union(a,b));

export function prism(sol,rings,lo,hi,bid,h,base,color){
  const fixed=rings.map((r,k)=>k?[...ensureCCW(r)].reverse():ensureCCW(r));
  const flat=fixed.flat(),vec=fixed.map(r=>r.map(([x,y])=>new Vector2(x,y)));
  const faces=ShapeUtils.triangulateShape(vec[0],vec.slice(1));
  const plan=faces.map(ids=>ids.map(i=>flat[i]));
  const built=plan.reduce((a,r)=>a+Math.abs(ringArea(r)),0);
  requireFit(hi>lo && built>0 && Math.abs(built-polyArea(rings))<.001,'cap or hole');
  for(const r of fixed) joinSections(sol,atZ(r,lo),atZ(r,hi),bid,h,base,true,color);
  for(const tri of plan) sol.tri(...atZ(ensureCCW(tri),hi),bid,h,base,color);
}

// Join each original edge once. Unlike sampling both profiles at equal
// intervals this preserves corners on both sides and adds no T junctions.
export function belt(sol,lo,hi,cx,cy,bid,h,base,color){
  const order=ring=>{
    const angles=ring.map(([x,y])=>Math.atan2(y-cy,x-cx));
    const j=angles.map(Math.abs).indexOf(Math.min(...angles.map(Math.abs)));
    const length=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
    let arc=0;
    const rows=ring.map((_,k)=>{
      const i=(k+j)%ring.length;
      arc+=length(ring[(i+ring.length-1)%ring.length],ring[i]);
      return [arc,ring[i]];
    });
    for(const r of rows) r[0]/=arc;
    return rows;
  };
  const a=order(lo),b=order(hi);
  let p=a.at(-1)[1],q=b.at(-1)[1],i=0,j=0;
  while(i<a.length||j<b.length){
    if((a[i]?.[0]??Infinity)<(b[j]?.[0]??Infinity)){
      const r=a[i++][1];sol.tri(p,r,q,bid,h,base,color);p=r;
    }else{
      const r=b[j++][1];sol.tri(p,r,q,bid,h,base,color);q=r;
    }
  }
}

// Record public Solids calls so unaffected authored pieces (including
// crest, ribs, accents and reported roof datum) replay without duplication.
function commands(b,bid,min,base,color){
  const log=[];
  const recorder=Object.fromEntries(['frustum','ngonFrustum','boxRot','quad','sweep','tri']
    .map(op=>[op,(...args)=>log.push({op,args})]));
  const z=LANDMARK_BUILDERS[b.lm](recorder,b,bid,min,base,color);
  return {log,z};
}
const replay=(sol,rows)=>{for(const {op,args} of rows) sol[op](...args);};
const planXY=r=>r.map(([x,y])=>[x,y]);
const size=(r,l,w)=>[[-l,-w],[l,-w],[l,w],[-l,w]].map(([u,v])=>localPoint(r,u/2,v/2,0).slice(0,2));

function adjust(sol,b,bid,min,base,color,record,part){
  const {cx,cy,L,W}=b.rect;
  const {log,z}=commands(b,bid,min,base,color);
  const ring=ensureCCW(b.rings[0]);
  const fit=(old,target=b.rings)=>{
    record.beforeIoU=iou(old,target);
  };
  if(b.lm==='presidential'){
    const wings=log.slice(0,5),tower=log.slice(5);
    requireFit(log.length===8 && wings.every(o=>o.op==='boxRot') && tower[0].op==='boxRot','wings');
    const old=pc.union(...wings.map(({args:[x,y,ang,l,w]})=>[size({cx:x,cy:y,ang},l,w)]));
    fit(old);
    const [ax,ay]=record.evidence.approach;
    const [tx,ty]=tower[0].args;
    const side=(tx-cx)*(ax-cx)+(ty-cy)*(ay-cy)<0?-1:1;
    // Pick the outermost fully supported position along the approach axis.
    for(let retreat=0;retreat<=12;retreat+=.25){
      const k=side*(1-retreat/Math.hypot(tx-cx,ty-cy));
      const x=cx+k*(tx-cx),y=cy+k*(ty-cy);
      const foot=[size({cx:x,cy:y,ang:b.rect.ang},15,15)];
      if(area(pc.difference(foot,b.rings))>1e-5) continue;
      for(const {args} of tower){args[0]=x;args[1]=y;}
      record.oldTower=[tx,ty];record.tower=[x,y];record.retreat=retreat;
      record.support=area(pc.intersection(foot,b.rings))/225;
      break;
    }
    requireFit(record.support>.99999,'tower support');
    prism(sol,b.rings,min-.6,base+22,bid,22,base,color);
    replay(sol,tower);
  } else if(b.lm==='cks'){
    requireFit(log.length===7 && log.slice(0,4).every(o=>o.op==='frustum'),'hall levels');
    const [x,y]=centroid(part.rings);
    const span=log[0].args[3],bearing=b.rect.ang;
    fit([size(b.rect,span,span)],[ring]);
    record.oldCentre=[cx,cy];record.centre=[x,y];
    record.shift=Math.hypot(cx-x,cy-y);
    // The Worker has already cut out a separately modelled central hall.
    // Keep its walls, leave space through all platform terraces and centre the
    // authored octagonal roof on the part instead of the stair-inclusive box.
    // The entrance projects beyond the square. Derive its run and
    // width from that projection, not from a hardcoded stair position.
    const local=ring.map(([a,b])=>[(a-x)*Math.cos(bearing)+(b-y)*Math.sin(bearing),
      (b-y)*Math.cos(bearing)-(a-x)*Math.sin(bearing)]);
    const radius=W/2-1, front=local.filter(([u])=>u>radius+5);
    requireFit(front.length===2,'stair outline');
    const run=Math.min(...front.map(([u])=>u))-radius-1;
    const width=Math.abs(front[0][1]-front[1][1])-2;
    requireFit(run>10&&run<30&&width>20&&width<50,'stair dimensions');
    prism(sol,b.rings,min-.6,base+.7,bid,0,base);
    const plinth=size({cx:x,cy:y,ang:bearing},radius*2,radius*2);
    requireFit(area(pc.difference([plinth],[ring]))<.01,'plinth bounds');
    prism(sol,[plinth,b.rings[1]],base+.7,base+6,bid,0,base);
    const stair=(outer,inner,lo,hi,n)=>{
      for(let k=0;k<n;k++){
        const depth=(outer-inner)/n;
        const [a,b]=localPoint({cx:x,cy:y,ang:bearing},outer-(k+.5)*depth,0,0);
        const footprint=size({cx:a,cy:b,ang:bearing},depth,width);
        requireFit(area(pc.difference([footprint],[ring]))<.001,'stair beyond plinth');
        sol.boxRot(a,b,bearing,depth,width,base+lo,base+lo+(hi-lo)*(k+1)/n,bid,0,base);
      }
    };
    stair(radius+run,radius,.7,6,6);
    stair(radius,log[2].args[4]/2,6,15.5,7);
    record.stairs={width,run};
    for(const {args} of log.slice(1,3)){
      const r={...b.rect,cx:x,cy:y};
      const bottom=size(r,args[3],args[3]),top=size(r,args[4],args[4]);
      requireFit(area(pc.difference([bottom],[ring]))<.01,'terrace outside');
      joinSections(sol,atZ(bottom,args[5]),atZ(top,args[6]),bid,0,base);
      const hole=part.rings[0];
      prism(sol,[top,hole],args[6]-.02,args[6],bid,0,base);
    }
    const roof=log.slice(4);
    // Preserve the authored eave-to-wall ratio after re-centring.
    const scale=Math.sqrt(polyArea(part.rings))/log[3].args[3];
    requireFit(scale>.6&&scale<1,'hall width');
    for(const {args} of roof){args[0]=x;args[1]=y;args[4]*=scale;args[5]*=scale;}
    record.eaveScale=scale;
    const seat=roof[0].args[6];
    requireFit(Math.abs(seat-part.top)<3,'hall seat');
    roof[0].args[6]=part.top-.08;
    record.seat=part.top;
    replay(sol,roof);
  } else if(b.lm==='dome'){
    const skirt=log.slice(0,72);
    requireFit(skirt.every(o=>o.op==='quad') && log[72].op==='quad','dome skirt');
    const bot=skirt.filter((_,i)=>i%2===0).map(o=>o.args[0]);
    const spring=skirt.filter((_,i)=>i%2===1).map(o=>o.args[3]);
    fit([planXY(bot)]);
    const wallH=skirt[0].args[5];
    joinSections(sol,atZ(ring,min-.6),atZ(ring,base+9),bid,wallH,base);
    belt(sol,atZ(ring,base+9),spring,cx,cy,bid,wallH,base);
    replay(sol,log.slice(72));
  } else if(b.lm==='tent'){
    const first=ring.length;
    requireFit(log.length===first+161 && log[first].op==='quad','tent profile');
    const rim=log.slice(first,first+40).map(o=>o.args[0]);
    const inner=log.slice(first,first+40).map(o=>o.args[3]);
    record.oldEdgeRange=[Math.min(...rim.map(p=>p[2])),Math.max(...rim.map(p=>p[2]))].map(z=>z-log[0].args[3][2]);
    record.edgeMismatchAfter=Math.max(...log.slice(0,first).flatMap(o=>
      [o.args[2][2],o.args[3][2]].map(h=>Math.abs(h-log[0].args[3][2]))));
    requireFit(record.edgeMismatchAfter<1e-5,'tent wall datum');
    replay(sol,log.slice(0,first));
    belt(sol,atZ(ring,log[0].args[3][2]),inner,cx,cy,bid,0,base,color);
    replay(sol,log.slice(first+40));
  } else if(b.lm==='swept_roof'){
    const eaves=log.slice(16,20).map(o=>o.args[0]);
    requireFit(log[16].op==='quad' && log[15].op==='boxRot','colonnade');
    const cap=log[1].args[6];
    record.supportGap=eaves[0][2]-cap;
    fit([size(b.rect,L*1.04,W*1.04)]);
    prism(sol,b.rings,min-.6,base+3.2,bid,0,base);
    replay(sol,log.slice(1,16));
    // Close the visible free-air gap from the column heads to the eaves.
    const rim=atZ(size(b.rect,L*.94,W*.94),cap);
    joinSections(sol,rim,eaves,bid,0,base,true,color);
    sol.quad(...rim.reverse(),bid,0,base);
    const posts=log.slice(2,16);
    for(const {args:[cx,cy,ang,l,w]} of posts){
      const section=[size({cx,cy,ang},l,w)];
      requireFit(area(pc.difference(section,b.rings))<.001 &&
        area(pc.difference(section,[planXY(rim)]))<.001,'post support');
    }
    record.supportGapAfter=Math.max(...posts.map(o=>Math.abs(rim[0][2]-o.args[6])));
    requireFit(record.supportGapAfter<1e-5,'column head');
    replay(sol,log.slice(16));
  } else throw Error('Missing adapter');
  return z;
}

export function focusLandmark(list,site,half,feats,reserved){
  const rule=registry[site.name];
  if(!rule) return null;
  const [id,count,l,w,az]=rule;
  const lm=catalog.landmarks.find(l=>l.id===site.name);
  const matches=list.filter(b=>b.id===id && b.lm===lm.kind);
  requireFit(matches.length===1 && site.lon===lm.at[0] && site.lat===lm.at[1],site.name);
  const b=matches[0],r=b.rect,bid=list.indexOf(b);
  const safe=(obj,i)=>!obj.manual&&!obj.special&&!obj.school&&!obj.review&&obj.on===undefined&&
    !obj.min_h && !list.some(a=>a.on===i) && !feats.tanks.some(t=>t[4]===i) &&
    !obj.rings.flat().some(([x,y])=>Math.max(Math.abs(x),Math.abs(y))>half-5||reserved(x,y));
  requireFit(safe(b,bid)&&r&&b.rings.length===count&&Math.abs(r.L-l)<2&&Math.abs(r.W-w)<2,'extent or protection');
  const evidence=evidenceFor(site.name);
  const record={id,bid,kind:b.lm,source:b.src,evidence,mode:'procedural'};
  const dist=l*2.55;
  const part={};
  if(b.lm==='cks'){
    const parts=list.filter(o=>o.id===id && o.split==='OSM building:part');
    const host=parts[0],j=list.indexOf(host);
    requireFit(parts.length===1 && j<bid && safe(host,j) && host.h===Number(evidence.partHeight) &&
      iou(host.rings,[b.rings[1]])>.99 && Math.abs(polyArea(host.rings)-evidence.area)<10 &&
      Math.hypot(...centroid(host.rings).map((a,k)=>a-evidence.centre[k]))<1,'part');
    part.rings=host.rings;
    list[j]={...host,evidenceBuilder:(sol,obj,k,min,base)=>{
      part.top=base+obj.h;
      prism(sol,obj.rings,min-.6,part.top,k,0,base);
      return part.top;
    }};
  }
  list[bid]={...b,evidenceBuilder:(...args)=>adjust(...args,record,part)};
  record.poses={top:[180,83,dist,r.cx,r.cy,16],angle:[az,45,dist*1.2,r.cx,r.cy,20],
    detail:[az,14,dist*.82,r.cx,r.cy,24]};
  return record;
}
function evidenceFor(key){return evidence.find(r=>r.id===key);}

// Recover the footprint from the emitted triangles, including courtyard walls.
// Treat loops as directed (clockwise holes), not as five overlapping rectangles.
export function verifyFoot(geo,record,building){
  const {position,aBid}=geo.attributes,indices=geo.index.array;
  const z=i=>position.getY(i)*1000;
  const xy=i=>[position.getX(i)*1000,-position.getZ(i)*1000];
  let bottom=Infinity;
  for(let i=0;i<position.count;i++) if(aBid.getX(i)===record.bid) bottom=Math.min(bottom,z(i));
  const edges=new Map();
  for(let i=0;i<indices.length;i+=3){
    if(aBid.getX(indices[i])!==record.bid) continue;
    const tri=[indices[i],indices[i+1],indices[i+2]];
    const k=tri.findIndex(j=>z(j)>bottom+.001);
    if(k<0 || tri.filter(j=>z(j)>bottom+.001).length!==1) continue;
    const a=xy(tri[(k+1)%3]),b=xy(tri[(k+2)%3]);
    requireFit(!edges.has(String(a)),'duplicate perimeter');
    edges.set(String(a),[a,b]);
  }
  const rings=[];
  while(edges.size){
    const start=edges.keys().next().value,r=[];
    let key=start;
    do{
      requireFit(edges.has(key),'open perimeter');
      const [p,q]=edges.get(key);
      edges.delete(key);r.push(p);key=String(q);
    }while(key!==start);
    rings.push(r);
  }
  rings.sort((a,b)=>ringArea(b)-ringArea(a));
  record.afterIoU=iou(rings,building.rings);
  requireFit(record.afterIoU>.99999,'footprint drift');
  record.groundEdges=rings.map(r=>r.length);
}
