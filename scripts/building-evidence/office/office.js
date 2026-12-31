// Optional architectural study for the reviewed v7 building only. Metres,
// +u along the south wing, +v towards Ketagalan Boulevard. Heights, bays
// and profiles are procedural. No window locations are survey observations.
import {localPoint} from '../../../web/landmark-parts.js';
import {hexToRgb01} from '../../../web/landmarks-geo.js';
import {ensureCCW} from '../../../web/shape-utils.js';
import {prism} from '../relief/landmarks.js';
import {entrance,porchPlan,signature} from './porch.js';

const stone=[1,1,1], slate=hexToRgb01('#46525e'), shade=hexToRgb01('#293943');
const ID=14051033051786;

export function refineOffice(list,prior,feats,reserved){
  const b=list[prior?.bid],r=b?.rect;
  if(!r || b.id!==ID || prior.id!==ID || b.lm!=='presidential' || b.src!=='ov_osm' ||
    !b.evidenceBuilder || b.manual || b.special || b.review || b.school || b.on!=null ||
    b.min_h || prior.evidence?.feature!==2861094506 || !(prior.support>.99999) ||
    signature(b)!==2709288645 || b.rings.map(p=>p.length).join()!=='73,12,12' || Math.abs(r.ang+1.6744)>.001 ||
    Math.abs(r.L-131.9)>.1 || Math.abs(r.W-92.8)>.1)
    throw Error('Office requires the reviewed host, approach and supported tower');
  const [tx,ty]=prior.tower;
  const v=(ty-r.cy)*Math.cos(r.ang)-(tx-r.cx)*Math.sin(r.ang);
  if(!(Math.abs(v-31.87)<.15 && Math.hypot(tx-r.cx,ty-r.cy)-v<.001))
    throw Error('Unexpected office axis');
  const sections=porchPlan(list,feats,reserved);
  for(const {role,bid} of sections)
    list[bid]={...list[bid],low:list[bid].low && {...list[bid].low},evidenceBuilder:(...args)=>entrance(role,...args)};
  const record={sections,id:ID,bid:prior.bid,mode:'procedural',tower:prior.tower};
  list[prior.bid]={...b,evidenceBuilder:(sol,obj,bid,min,base,accent)=>{
    record.base=base;
    return buildOffice(sol,obj,bid,min,base,accent,v);
  }};
  return record;
}

function buildOffice(sol,b,bid,min,base,accent,towerV){
  const r=b.rect,brick=accent??hexToRgb01('#a44b3c');
  const p=(u,v,z)=>localPoint(r,u,v,base+z);
  const box=(u,v,l,w,z,h,color)=>{
    const [x,y]=p(u,v,0);
    sol.boxRot(x,y,r.ang,l,w,base+z,base+h,bid,0,base,color);
  };
  const quad=(a,b,c,d,color)=>sol.quad(a,b,c,d,bid,0,base,color);
  const tri=(a,b,c,color)=>sol.tri(a,b,c,bid,0,base,color);

  // Tangent goes left to right as seen from outside. Keep the reveals
  // and voussoirs separate from the backing wall, including on curved bays.
  function facade([x,y],[X,Y]){
    const length=Math.hypot(X-x,Y-y),dx=(X-x)/length,dy=(Y-y)/length;
    const at=(t,z,d)=>[x+t*dx+d*dy,y+t*dy-d*dx,base+z];
    const panel=(l,h,z,top,d,color)=>quad(at(l,z,d),at(h,z,d),at(h,top,d),at(l,top,d),color);
    function arch(c,w,z,top,trim,d,segments=6){
      const radius=w/2,spring=top-radius;
      panel(c-radius,c+radius,z,spring,d,shade);
      for(const s of [-1,1]){
        const t=c+s*(radius+trim/2);
        panel(t-trim/2,t+trim/2,z,spring,d+trim,stone);
      }
      const arc=(k,R,offset)=>at(c+R*Math.cos(k*Math.PI/segments),spring+R*Math.sin(k*Math.PI/segments),offset);
      for(let k=0;k<segments;k++){
        const a=arc(k,radius,d),b=arc(k+1,radius,d);
        const inner=i=>arc(i,radius,d+trim),outer=i=>arc(i,radius+trim,d+trim);
        tri(at(c,spring,d),a,b,shade);
        quad(inner(k),outer(k),outer(k+1),inner(k+1),stone);
        if(segments>4) quad(a,inner(k),inner(k+1),b,slate);
      }
    }
    return {length,panel,arch};
  }

  // Retain the exact directed perimeter and both light wells. Tag custom
  // surfaces with h=0 so the generic apartment facade is not painted on top.
  const eave=19.8;
  // The prism emits wall quads and triangulated horizontal infill.
  const shell={quad:sol.quad.bind(sol),tri:(a,b,c)=>tri(a,b,c,slate)};
  prism(shell,b.rings,min-.6,base+eave,bid,0,base,brick);
  for(const [k,ring] of b.rings.entries()){
    const loop=k?[...ensureCCW(ring)].reverse():ensureCCW(ring);
    loop.forEach((a,i)=>{
      const {length:L,panel,arch}=facade(a,loop[(i+1)%loop.length]);
      for(const [low,high] of [[0,1.1],[3.55,4.1],[7.5,7.84],[11.4,11.72],[15.3,15.88],[18.95,eave]])
        panel(0,L,low,high,.06,stone);
      if(L<1.9) return;
      const count=Math.max(1,Math.round(L/3.65)),step=L/count,w=Math.min(1.8,step*.53);
      for(let j=0;j<count;j++){
        const c=(j+.5)*step;
        for(const z of [1.38,4.55,8.37,12.22,16.3]){
          if(z===4.55 && !k) arch(c,w+.09,z,z+2.56,.23,.09,4);
          else panel(c-w/2,c+w/2,z,z+(z<2?1.62:2.15),.09,shade);
        }
        if(!k && L>4){
          panel(c-w*.63,c+w*.63,14.37,14.66,.12,stone);
          panel(c-w*.63,c+w*.63,8.1,8.37,.12,stone);
        }
      }
    });
  }

  // Shallow hipped runs around the two courtyards and across the centre.
  function hip(u,v,l,w,alongV=false,low=eave,high=22.7){
    const a=l/2,h=w/2;
    const pt=(x,y,z)=>alongV?p(u-y,v+x,z):p(u+x,v+y,z);
    const [A,B,C,D]=[[-a,-h],[a,-h],[a,h],[-a,h]].map(([x,y])=>pt(x,y,low));
    const E=pt(-a+h*.7,0,high),F=pt(a-h*.7,0,high);
    quad(A,B,F,E,slate);tri(B,C,F,slate);
    quad(C,D,E,F,slate);tri(D,A,E,slate);
  }
  hip(0,29,122,16);hip(0,-29.35,122,16.8);
  hip(54.5,0,72,16,true);hip(-54,0,69,14,true);hip(-.4,0,73,22.6,true);

  // Four end pavilions terminate in round drums on the projecting bays.
  for(const [u,v] of [[53.6,41.2],[-56,39.6],[55,-41.4],[-54.9,-41.4]]){
    const [x,y]=p(u,v,0);
    const drum=(a,b,z,h,col)=>sol.ngonFrustum(x,y,r.ang,16,a,b,base+z,base+h,bid,0,base,col);
    drum(4.92,4.92,19.5,23.65,brick);
    drum(5.2,5.2,19.78,20.4,stone);
    drum(5.17,5.17,23.45,24.1,stone);
    drum(5.24,4.27,24.1,24.9,slate);
    drum(4.27,3.3,24.9,27.9,slate);
    drum(3.3,2.5,27.9,28.4,slate);
    const edge=i=>p(u+4.92*Math.cos(i*Math.PI/8),v+4.92*Math.sin(i*Math.PI/8),0);
    for(let i=0;i<16;i+=2) facade(edge(i),edge(i+1)).arch(.96,1.22,20.7,22.94,.17,.07,4);
  }

  // Projected three-bay entrance and paired flanking piers.
  box(-1,40,14.3,4.6,.12,10,brick);
  box(-1,40,15,5.2,9.8,10.6,stone);
  const front=facade(p(6.15,42.3,0),p(-8.15,42.3,0));
  for(const c of [2.55,7.15,11.75]) front.arch(c,3.65,.68,8.78,.45,.1,10);
  for(const u of [-7.9,-3.3,1.3,5.9]){
    box(u,42.4,.68,.78,.4,9.8,stone);
    box(u,42.4,1,1,.3,1.62,stone);
  }
  for(const u of [-11.1,8.9]){
    box(u,37.5,5.32,7.4,19.55,23.75,brick);
    box(u,37.5,5.76,7.84,23.53,24.28,stone);
    hip(u,37.5,7.84,5.76,true,24.28,26.4);
    const side=facade(p(u+2.66,41.2,0),p(u-2.66,41.2,0));
    for(const c of [1.56,3.76]) side.arch(c,1.34,20.2,22.94,.23,.09);
  }

  // White stone surrounds and a central pediment across the piano nobile.
  box(-1,40.2,14.2,1.5,10.6,19.8,brick);
  for(const u of [-7.8,-3.26,1.26,5.8])
    box(u,41,.76,.87,10.6,19.8,stone);
  const gallery=facade(p(6.1,40.95,0),p(-8.1,40.95,0));
  for(const c of [2.55,7.1,11.65]){
    gallery.arch(c,2.96,11.2,18.78,.34,.12,8);
    gallery.panel(c-1.48,c+1.48,14.7,15.26,.3,stone);
  }
  box(-1,40.1,15.2,3,19.48,20.3,stone);
  const gable=v=>[p(6.5,v,20.3),p(-8.5,v,20.3),p(-1,v,23.3)];
  const [A,B,C]=gable(41.56),[D,E,F]=gable(38.9);
  tri(A,B,C,stone);tri(F,E,D,stone);
  quad(B,E,F,C,stone);quad(C,F,D,A,stone);
  tri(p(4.7,41.62,20.67),p(-6.7,41.62,20.67),p(-1,41.62,22.83),brick);

  // The supported 15 m square from the previous pass is the tower shaft.
  const square=(w,z,h,col)=>box(0,towerV,w,w,z,h,col);
  square(15,19.6,50.6,brick);
  for(const [z,h,w] of [[23,23.85,15.85],[27,27.55,15.5],[32,32.5,15.5],
    [36.7,37.5,16.2],[39.45,40.1,15.8],[49.4,50.7,16.5]]) square(w,z,h,stone);
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const corner=i=>p(corners[i][0]*7.5,towerV+corners[i][1]*7.5,0);
  for(let i=0;i<4;i++){
    const [u,v]=corners[i];
    const {arch,panel}=facade(corner(i),corner((i+1)%4));
    for(const c of [3.8,7.5,11.2]){
      for(const z of [24.4,28.24,33.12]) panel(c-1,c+1,z,z+2.82,.11,shade);
      arch(c,2.53,40.62,48.5,.32,.11,8);
      panel(c-1.29,c+1.29,44.3,44.74,.22,stone);
    }
    for(const c of [1.65,5.65,9.35,13.35]){
      panel(c-.36,c+.36,40.1,49.4,.42,stone);
      panel(c-.55,c+.55,48.6,49.4,.5,stone);
    }
    for(const c of [3.8,7.5,11.2]) panel(c-.9,c+.9,37.92,39.01,.11,shade);
    for(const c of [1.35,13.65]) panel(c-.35,c+.35,23.85,36.7,.14,stone);
    box(u*6.95,towerV+v*6.95,1.68,1.68,37.45,50.85,stone);
    box(u*6.95,towerV+v*6.95,1.24,1.24,50.85,52.6,brick);
    box(u*6.95,towerV+v*6.95,1.55,1.55,52.6,53,stone);
  }
  const [x,y]=p(0,towerV,0);
  const cap=(a,b,z,h)=>sol.frustum(x,y,r.ang,a,b,base+z,base+h,bid,0,base,false,slate);
  cap(13.4,11.3,50.7,52);cap(11.3,8,52,55.8);
  square(8.35,55.8,56.15,slate);
  square(.29,56.15,60,stone);
  // Static two-sided flag at miniature scale, below the established datum.
  for(const sign of [1,-1]){
    const pt=(a,z,d)=>p(-a,towerV+.18*a+sign*d,z);
    const face=(pts,col)=>quad(...(sign>0?pts:pts.reverse()),col);
    face([pt(0,56.98,0),pt(4.2,56.98,0),pt(4.2,59.78,0),pt(0,59.78,0)],hexToRgb01('#df1724'));
    face([pt(0,58.38,.04),pt(2.1,58.38,.04),pt(2.1,59.78,.04),pt(0,59.78,.04)],hexToRgb01('#193780'));
    const ray=i=>pt(1.05+Math.cos(i*Math.PI/12)*(i%2?.29:.55),
      59.08+Math.sin(i*Math.PI/12)*(i%2?.29:.55),.08);
    for(let i=0;i<24;i++) tri(pt(1.05,59.08,.08),ray(i),ray(i+sign),stone);
  }
  return base+60;
}
