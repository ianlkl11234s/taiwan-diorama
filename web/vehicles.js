import * as THREE from 'three';
import { S, sampleE, surfaceHeight } from './geometry.js';
import { throughRoutes, routePath, exitBuffer, LOOP_SECONDS, wrap } from './city-motion.js';

const speed={motorway:27,trunk:21,primary:14,secondary:12,tertiary:10,residential:7,unclassified:8};
const glass=0x293f49, rubber=0x282927;
const paint=[0xf6f3e9,0xbcc5c7,0x6c8d99,0xd4d1bf,0x9b4944,0x405164];

export function roadProfile(r,surf) {
  const pts=r.pts.map(([x,y,h])=>[x,y,h==null?surfaceHeight(surf,x,y):sampleE(surf.E,surf.half,surf.N,x,y)+h]);
  if(r.H) {
    // Match the longitudinal envelope used by the existing elevated deck.
    const prefix=[];
    for(const p of pts) prefix.push(Math.max(p[2],prefix.at(-1)??-Infinity));
    let peak=-Infinity;
    for(let i=pts.length-1;i>=0;i--) {
      peak=Math.max(peak,pts[i][2]);
      pts[i][2]=Math.max(pts[i][2],Math.min(peak,prefix[i]));
    }
  }
  return pts;
}

export function laneLayout(r) {
  const one=['-1','yes','true','1'].includes(String(r.oneway)) || (r.c==='motorway' && r.oneway!=='no');
  const inferred=one?Math.max(1,Math.round(r.w/4)):r.w>=16?4:2;
  const count=Math.min(8,Math.max(1,Math.min(Math.floor(r.w/2.6),Number(r.lanes)||inferred)));
  const width=(r.w-1.2)/count;
  const offset=one?(count-1)*width/2:count<=2?r.w*.24:(count-1)*width/2;
  return {one,count,width,offset};
}

function roadEdges(roads,feats,surf) {
  const edges=[];
  for(const r of [...roads,...feats.elevated||[]]) {
    if(!speed[r.c] || r.w<5.4 || r.foot || r.pts.length<2) continue;
    const pts=roadProfile(r,surf);
    const reverse=String(r.oneway)==='-1';
    const {one,offset}=laneLayout(r);
    function add(path) {
      const edge={pts:path,road:r,name:r.name,offset};
      edge.id=edges.length;
      edges.push(edge);
    }
    if(!reverse) add(pts);
    if(!one || reverse) add([...pts].reverse());
  }
  return edges;
}

function lanePath(route,surf,picker) {
  const vertices=[];
  for(const [j,e] of route.chain.entries()) {
    for(let i=j?1:0;i<e.pts.length;i++) {
      const [x,y,h]=e.pts[i];
      vertices.push({x,y,h,offset:e.offset,deck:!!e.road.H});
    }
  }
  const shifted=vertices.map(({x,y,h,offset,deck},i)=>{
    const a=vertices[Math.max(i-1,0)],b=vertices[Math.min(i+1,vertices.length-1)];
    const angle=Math.atan2(b.y-a.y,b.x-a.x);
    return [x+Math.sin(angle)*offset,y-Math.cos(angle)*offset,h,deck];
  });
  const pts=[];
  for(let i=1;i<shifted.length;i++) {
    const [x,y,h,bridge]=shifted[i-1], [u,v,z,other]=shifted[i];
    const n=Math.ceil(Math.hypot(u-x,v-y)/4);
    if(!n) continue;
    for(let k=i===1?0:1;k<=n;k++) {
      const t=k/n, a=x+(u-x)*t, b=y+(v-y)*t;
      if(!bridge && !other && picker.pick(a,b,0)>=0) return null;
      pts.push([a,b,(bridge||other?h+(z-h)*t:surfaceHeight(surf,a,b))+.065]);
    }
  }
  return pts.length>1 ? routePath(pts) : null;
}

// Opposing approaches share a phase. Perpendicular approaches start half a
// cycle apart. The all-red clearance and amber are visual approximations.
export const SIGNAL_PERIOD=16;
export const signalOffset=angle=>Math.abs(Math.cos(angle))>=Math.abs(Math.sin(angle))?0:8;
export function signalColor(seconds,offset) {
  const t=wrap(seconds+offset,SIGNAL_PERIOD);
  return t<6?0:t<7?1:2;
}

// Build a time-distance schedule once, then seek it by absolute film time.
// Vehicles on this lane repeat at the signal period. Multiple slots cover
// trips longer than one cycle, so a queued vehicle never resets in view.
export function driveSchedule(length,velocity,departure,stops) {
  const events=[];
  let distance=0,time=0;
  for(const {at,offset} of stops) {
    if(at<=distance+2 || at>=length-2) continue;
    const arrival=time+(at-distance)/velocity;
    const phase=wrap(departure+arrival+offset,SIGNAL_PERIOD);
    if(phase<6) continue;
    const ramp=Math.min(1.8,(at-distance)/velocity,(length-at)/velocity,SIGNAL_PERIOD-phase);
    const brake=arrival-ramp/2, release=arrival+SIGNAL_PERIOD-phase;
    events.push({at,brake,release,ramp});
    time=release+ramp;
    distance=at+velocity*ramp/2;
  }
  const duration=time+(length-distance)/velocity;
  function position(age) {
    let d=0,t=0;
    for(const {at,brake,release,ramp} of events) {
      if(age<brake) break;
      if(age<brake+ramp) return at-velocity*(brake+ramp-age)**2/(2*ramp);
      if(age<release) return at;
      if(age<release+ramp) return at+velocity*(age-release)**2/(2*ramp);
      d=at+velocity*ramp/2;
      t=release+ramp;
    }
    return Math.min(length,d+velocity*(age-t));
  }
  return {duration,position,events};
}

function laneStops(route,path,signals) {
  const stops=[];
  for(const edge of route.chain) {
    for(const signal of signals.get(edge.road)||[]) {
      let at, best=Infinity;
      for(let i=1;i<path.nodes.length;i++) {
        const a=path.nodes[i-1], b=path.nodes[i], dx=b.x-a.x,dz=b.z-a.z;
        const t=THREE.MathUtils.clamp(((signal.x-a.x)*dx+(-signal.y-a.z)*dz)/(dx*dx+dz*dz),0,1);
        const error=Math.hypot(a.x+t*dx-signal.x,a.z+t*dz+signal.y);
        if(error<best) {
          best=error;
          at=THREE.MathUtils.lerp(path.lengths[i-1],path.lengths[i],t);
        }
      }
      if(at>10 && at<path.length-4 && best<=edge.road.w/2+1) stops.push({at,offset:signal.offset});
    }
  }
  stops.sort((a,b)=>a.at-b.at);
  return stops.filter((s,i)=>!i || s.at-stops[i-1].at>14);
}

export function vehicles({roads,feats={},surf,inside,picker,lowPower,signals=new Map()}) {
  const group=new THREE.Group(), fleet=[], parts=[], bulbs=[];
  group.name='道路車輛';
  group.scale.setScalar(S);
  const routes=throughRoutes(roadEdges(roads,feats,surf),inside)
    .sort((a,b)=>b.road.w-a.road.w || b.length-a.length);
  const max=lowPower?40:110;
  for(const [index,r] of routes.entries()) {
    if(fleet.length>=max) break;
    const path=lanePath(r,surf,picker);
    if(!path || path.length<70) continue;
    const clearance=exitBuffer(path,inside,1.35);
    if(!clearance) continue;
    const margin=Math.max(12,clearance+6);
    const stops=laneStops(r,path,signals);
    const departure=SIGNAL_PERIOD*wrap(index*.618+.31,1);
    const schedule=stops.length?driveSchedule(path.length+2*margin,speed[r.road.c],departure,
      stops.map(s=>({...s,at:s.at+margin-9}))):null;
    // Keep three distinct departures per 48s. Longer trips reuse the same
    // livery only for the corresponding departure from a preceding loop.
    const slots=schedule?Math.ceil(schedule.duration/LOOP_SECONDS):1;
    const count=schedule?slots*LOOP_SECONDS/SIGNAL_PERIOD:Math.min(max-fleet.length,Math.max(1,Math.round(path.length/130)));
    if(fleet.length+count>max) continue;
    const first=fleet.length;
    const cycles=Math.max(1,Math.round(LOOP_SECONDS*speed[r.road.c]/(path.length+2*margin)));
    for(let j=0;j<count;j++) {
      const id=schedule?first+Math.floor(j/slots):fleet.length;
      const bus=id%11===2 && r.road.w>=10 && r.road.c!=='motorway';
      const taxi=!bus && id%7===3;
      const L=bus?10.4:4.35, W=bus?2.44:1.83;
      const phase=(j+.13+((index*.618)%1)*.68)/count;
      const coat=bus?0x408b83:taxi?0xf6ba25:paint[id%paint.length];
      const vehicle={schedule,departure:departure+Math.floor(j/slots)*SIGNAL_PERIOD,slot:j%slots,path,L,phase,cycles,margin,bus,m:new THREE.Matrix4()};
      fleet.push(vehicle);
      function box(x,y,z,l,h,w,color,lamp=false) {
        const local=new THREE.Matrix4().makeScale(l,h,w).setPosition(x,y,z);
        (lamp?bulbs:parts).push({vehicle,local,color});
      }
      box(0,.61,0,L,.75,W,coat);
      box(bus?0:-.16,bus?1.81:1.17,0,bus?L-.08:2.72,bus?1.76:.57,W-.16,glass);
      box(bus?0:-.19,bus?2.72:1.5,0,bus?L:2.17,.16,W-.13,bus?0xe1e1dc:coat);
      if(taxi) box(0,1.66,0,.34,.17,.67,0xffffde);
      if(bus) box(-1.9,2.92,0,3,.28,1.55,0xbcc6c6);
      for(const side of [-1,1]) {
        for(const end of [-1,1]) box(L*.33*end,.27,side*(W/2-.1),bus?.88:.56,bus?.74:.52,.25,rubber);
        if(bus) for(let i=-4;i<=4;i++) box(i,1.81,side*1.16,.09,1.69,.075,coat);
        box(L/2,.69,side*W*.32,.085,.18,.33,0xffefba,true);
        box(-L/2,.75,side*W*.32,.08,.21,.28,0xe43f26,true);
      }
    }
  }
  function batch(rows,lit) {
    if(!rows.length) return;
    const material=lit?new THREE.MeshBasicMaterial():new THREE.MeshLambertMaterial();
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),material,rows.length);
    mesh.userData.moving=true;
    mesh.frustumCulled=false;
    mesh.name=lit?'車頭與尾燈':'汽車與公車';
    rows.forEach(({color},i)=>mesh.setColorAt(i,new THREE.Color(color)));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  }
  const bodies=batch(parts,false),lights=batch(bulbs,true), matrix=new THREE.Matrix4();
  function poseAt(v,seconds) {
      const t=wrap(v.phase+wrap(seconds,LOOP_SECONDS)*v.cycles/LOOP_SECONDS,1);
      const age=wrap(seconds-v.departure,LOOP_SECONDS)+v.slot*LOOP_SECONDS;
      const distance=v.schedule?v.schedule.position(age):t*(v.path.length+2*v.margin);
      return v.path.pose(distance-v.margin,v.L*.34,v.m).elements;
  }
  // Sweep the entire stripe, including the waiting area, against both
  // scheduled and free traffic. The circumscribed radius covers bus tails.
  function clear(mark,start) {
    const dx=Math.cos(mark.angle),dy=Math.sin(mark.angle);
    for (const v of fleet) {
      const radius=Math.hypot(v.L/2,1.25)+.5;
      for (let i=-30;i<=Math.ceil((mark.duration+1.5)*24);i++) {
        const m=poseAt(v,start+i/24),x=m[12]-mark.x,y=-m[14]-mark.y;
        if (Math.abs(x*dx+y*dy)<radius+1.55 && Math.abs(y*dx-x*dy)<radius+mark.length/2) return false;
      }
    }
    return true;
  }
  function update(seconds,night=0,power=1) {
    if(!fleet.length) return;
    for(const v of fleet) poseAt(v,seconds);
    lights.visible=power>0;
    lights.material.color.setScalar((.84+night*2.8)*power);
    for(const [mesh,rows] of [[bodies,parts],[lights,bulbs]]) {
      rows.forEach(({vehicle,local},i)=>mesh.setMatrixAt(i,matrix.multiplyMatrices(vehicle.m,local)));
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  update(0);
  return {group,update,clear,controlled:fleet.filter(v=>v.schedule).length,cars:fleet.length,buses:fleet.filter(v=>v.bus).length};
}
