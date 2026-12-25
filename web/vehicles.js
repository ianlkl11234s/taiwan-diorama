import * as THREE from 'three';
import { snowRule } from './snow.js';
import { S, sampleE, surfaceHeight } from './geometry.js';
import { throughRoutes, routePath, exitBuffer, LOOP_SECONDS, wrap } from './city-motion.js';
import { carStyle } from './car-models.js';
import { carSun, shadowPlane, shadowMaterial, beamPlane, beamMaterial, lampMaterial } from './car-light.js';

// 各級道路的速限（km/h）。圖磚沒有逐路段限速，一般道路依道路交通安全規則第 93 條：
// 有車道線 50、未劃分向線 30；國道與快速公路實際以標誌為準，這裡取常見的都會段數值。
export const SPEED_LIMIT={motorway:90,trunk:70,primary:50,secondary:50,tertiary:50,residential:30,unclassified:30};
const speed=Object.fromEntries(Object.entries(SPEED_LIMIT).map(([c,kmh])=>[c,kmh/3.6]));
const SPACING=130;
// 行人過街用各車款中最長的車來避讓，換車款時不必重排。
const CAR_LENGTH=5.5, BUS_LENGTH=11.9;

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

export function vehicles({roads,feats={},surf,inside,picker,lowPower,signals=new Map(),style='street'}) {
  const group=new THREE.Group(), fleet=[];
  group.name='道路車輛';
  group.scale.setScalar(S);
  const routes=throughRoutes(roadEdges(roads,feats,surf),inside)
    .sort((a,b)=>b.road.w-a.road.w || b.length-a.length);
  const max=lowPower?50:150;
  for(const [index,r] of routes.entries()) {
    if(fleet.length>=max) break;
    const path=lanePath(r,surf,picker);
    if(!path || path.length<70) continue;
    const clearance=exitBuffer(path,inside,1.35);
    if(!clearance) continue;
    const margin=Math.max(12,clearance+6);
    const stops=laneStops(r,path,signals);
    const departure=SIGNAL_PERIOD*wrap(index*.618+.31,1);
    const velocity=speed[r.road.c];
    // 長路要跨好幾個 48 秒循環才跑完，不為了循環而加速。沒有號誌的路也用同一套時刻表。
    const free=Math.max(1,Math.round(LOOP_SECONDS*velocity/SPACING));
    const departures=stops.length?LOOP_SECONDS/SIGNAL_PERIOD:free, gap=LOOP_SECONDS/departures;
    const schedule=driveSchedule(path.length+2*margin,velocity,departure,stops.map(s=>({...s,at:s.at+margin-9})));
    // Each departure keeps its livery. Longer trips reuse it only for the
    // corresponding departure from a preceding loop.
    const slots=Math.ceil(schedule.duration/LOOP_SECONDS);
    const count=slots*departures;
    if(fleet.length+count>max) continue;
    const first=fleet.length;
    for(let j=0;j<count;j++) {
      const id=first+Math.floor(j/slots);
      const bus=id%11===2 && r.road.w>=10 && r.road.c!=='motorway';
      const taxi=!bus && id%7===3;
      fleet.push({schedule,signal:stops.length>0,departure:departure+Math.floor(j/slots)*gap,slot:j%slots,path,L:bus?BUS_LENGTH:CAR_LENGTH,margin,bus,taxi,pick:id*5+index*3,fast:/^(motorway|trunk)$/.test(r.road.c),m:new THREE.Matrix4()});
    }
  }
  // 路線與時刻表固定，換車款只換外型。
  const batches=[];
  let lamps, beams=[];
  function batch(geometry,material,rows,name) {
    const mesh=new THREE.InstancedMesh(geometry,material,rows.length);
    mesh.userData.moving=true;
    mesh.frustumCulled=false;
    mesh.name=name;
    mesh.receiveShadow=true;   // 開進樓影裡，車身也要變暗
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    batches.push([mesh,rows]);
    return mesh;
  }
  function dress(id) {
    const look=carStyle(id);
    for(const [mesh] of batches) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); }
    batches.length=0; beams=[];
    for(const v of fleet) {
      [v.type,v.coat]=v.bus?['bus',look.bus]:v.taxi?look.taxi:look.mix[v.pick%look.mix.length];
      // 機車不上國道與快速公路。
      if(v.type==='scooter' && v.fast) v.type='suv';
      v.L=look.models[v.type].L;
    }
    const paintMaterial=new THREE.MeshStandardMaterial({roughness:look.rough,metalness:look.metal||0});
    const trimMaterial=new THREE.MeshStandardMaterial({roughness:.55,vertexColors:true});
    snowRule(paintMaterial,'SNOW_MOVING'); snowRule(trimMaterial,'SNOW_MOVING');
    lamps=lampMaterial();
    const shade=shadowMaterial(), beam=beamMaterial();
    for(const [type,model] of Object.entries(look.models)) {
      const rows=fleet.filter(v=>v.type===type);
      if(!rows.length) continue;
      const body=batch(model.paint,paintMaterial,rows,'汽車與公車');
      rows.forEach((v,i)=>body.setColorAt(i,new THREE.Color(v.coat)));
      batch(model.trim,trimMaterial,rows,'車窗與輪胎');
      const brake=new THREE.InstancedBufferAttribute(new Float32Array(rows.length),1).setUsage(THREE.DynamicDrawUsage);
      const pool=beamPlane(model);
      for(const g of [model.lamp,pool]) g.setAttribute('aBrake',brake);
      batch(model.lamp,lamps,rows,'車頭與尾燈').userData.brake=brake;
      batch(shadowPlane(model.paint,model.trim),shade,rows,'車影');
      beams.push(batch(pool,beam,rows,'車燈光斑'));
    }
  }
  function poseAt(v,seconds) {
      const age=wrap(seconds-v.departure,LOOP_SECONDS)+v.slot*LOOP_SECONDS;
      const distance=v.schedule.position(age);
      // 等紅燈與減速時踩著煞車。
      v.brake=v.schedule.events.some(e=>age>e.brake && age<e.release) ? 1 : 0;
      return v.path.pose(distance-v.margin,v.L*.34,v.m).elements;
  }
  // Sweep the entire stripe, including the waiting area, against both
  // scheduled and free traffic. The circumscribed radius covers bus tails.
  function clear(mark,start) {
    const dx=Math.cos(mark.angle),dy=Math.sin(mark.angle);
    for (const v of fleet) {
      const radius=Math.hypot((v.bus?BUS_LENGTH:CAR_LENGTH)/2,1.25)+.5;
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
    lamps.color.setScalar((.84+night*2.8)*power);
    carSun.uLamp.value=THREE.MathUtils.smoothstep(night,.02,.45)*power;
    for(const [mesh,rows] of batches) {
      const {brake}=mesh.userData;
      if(brake) { mesh.visible=power>0; rows.forEach((v,i)=>{ brake.array[i]=v.brake; }); brake.needsUpdate=true; }
      if(beams.includes(mesh)) mesh.visible=carSun.uLamp.value>.002;
      rows.forEach((v,i)=>mesh.setMatrixAt(i,v.m));
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  dress(style);
  update(0);
  return {group,update,clear,dress,controlled:fleet.filter(v=>v.signal).length,cars:fleet.length,buses:fleet.filter(v=>v.bus).length};
}
