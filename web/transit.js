import * as THREE from 'three';
import { readVector, readVectorOptional } from './gen/sources.js';
import { transitData } from './gen/transit.js';
import { S, sampleE } from './geometry.js';
import { cityDetails } from './city-details.js';
import { trackModels } from './track-models.js';
import { vehicles } from './vehicles.js';
import { roadDetails } from './road-details.js';
import { motionMask } from './city-motion.js';
import { rollingStock } from './trains.js';
import { pedestrianCrossings } from './crossings.js';

const lineColor = { WENHU:0xab7748, MRT:0x258f85, LRT:0x8cab52, THSR:0xe7863c, TRA:0x4e8199, CABLE:0xa94744 };
const concrete=0xbebcb1, trim=0xf1efe5, steel=0x52616b, glass=0x537885;

// Local u runs along the track and v across it. Fit platforms to the actual outer tracks.
function stationModels(stations,{surf,picker,tops,blds}) {
  const pieces=[];
  for (const s of stations) {
    const {sys,angle,x,y,z,length:L,width:W,span}=s, a=Math.cos(angle), b=Math.sin(angle);
    const light=sys==='LRT', express=sys==='THSR', metro=sys==='WENHU'||sys==='MRT';
    const edge=span+(light?1.52:1.97), floor=light?.34:1.06;
    const stripe=lineColor[sys];
    const base=sampleE(surf.E,surf.half,surf.N,x,y);
    const id=picker.pick(x,y,0);
    // Preserve existing station footprints. Only cap a plausible host; never replace a tower.
    const host=id>=0 && !blds[id].lm && tops[id]-z<15 && tops[id]>z+3 ? tops[id]-z : 0;
    const hall=blds[id]?.lm==='vault';   // 站體自己的大屋頂已經蓋住月台
    const roof=hall?3.2:Math.max(host+.4,light?3.65:express?8:5.6);
    function box(u,v,h,l,w,t,color,tilt=0) {
      const matrix=new THREE.Matrix4().makeRotationY(angle).multiply(new THREE.Matrix4().makeRotationX(tilt));
      matrix.scale(new THREE.Vector3(l,t,w));
      matrix.setPosition(x+a*u-b*v,z+h,-y-b*u-a*v);
      pieces.push({matrix,color});
    }
    if (z-base>4) {
      box(0,0,-1.05,L,W*2,1.24,concrete);
      for(let u=-L/2+9;u<L/2;u+=21) {
        const h=z-sampleE(surf.E,surf.half,surf.N,x+a*u,y+b*u);
        if (h>3) {
          box(u,0,-(h+1)/2,2.65,3.6,h-.6,concrete);
          box(u,0,-1.95,3,1.55*W,1.15,concrete);
        }
      }
    }
    for(const side of [-1,1]) {
      const v=side*(W+edge)/2;
      box(0,v,(floor-.42)/2,L,W-edge,floor+.42,concrete);
      box(0,side*(edge+.31),floor+.027,L,.21,.055,0xe5b950);
      box(0,side*(W-.18),floor+.6,L,.11,.07,steel);
      box(0,side*(W-.16),floor+1.09,L,.12,.09,trim);
      const bays=Math.ceil(L/(light?5:7.5)), step=L/bays;
      for(let j=0;j<bays;j++) {
        const u=(j+.5)*step-L/2;
        box(u,side*(W-.2),(roof+floor)/2,.21,.24,roof-floor,steel);
        if (metro||express) {
          box(u,side*(W-.23),floor+.64,step-.12,.13,1.22,trim);
          box(u,side*(W-.23),(roof+floor+1.2)/2,step-.19,.08,roof-floor-1.25,glass);
          box(u,side*(W-.17),roof-.36,step,.14,.36,stripe);
        } else if (j%3===1) {
          box(u,v,floor+.39,2.9,.51,.17,steel);
          box(u,v,roof-.54,2.8,.15,.66,stripe);
        }
        if (j%3===0) box(u,v,roof-.23,2.4,.22,.11,trim);
      }
      if (light || sys==='TRA') {
        box(0,v,roof,L*.94,W-edge+.65,.22,trim,side*.085);
        box(0,side*W,roof+.14,L*.94,.15,.22,stripe);
      }
    }
    if (light||sys==='TRA') continue;
    if (hall) continue;
    if (s.site==='劍潭' && L>=100) {
      // The suspended roof at Jiantan has two red longitudinal girders with an upturned profile.
      const red=0x9c3930;
      function beam(u0,h0,u1,h1,v,t,color,w=t) {
        const yaw=new THREE.Matrix4().makeRotationY(angle);
        const matrix=yaw.multiply(new THREE.Matrix4().makeRotationZ(Math.atan2(h1-h0,u1-u0)));
        matrix.scale(new THREE.Vector3(Math.hypot(u1-u0,h1-h0),t,w));
        const u=(u0+u1)/2;
        matrix.setPosition(x+a*u-b*v,z+(h0+h1)/2,-y-b*u-a*v);
        pieces.push({matrix,color});
      }
      const profile=u=>roof+.42+4.7*(2*u/L)**4;
      for(let i=0;i<40;i++) {
        const u=L*(i/40-.5), v=u+L/40;
        beam(u,profile(u),v,profile(v),0,.28,trim,W*2);
        for(const k of [-1,1]) {
          beam(u,profile(u),v,profile(v),k*W,.69,red,.48);
          if(i%2===0) box(u,k*(W-.18),(roof+profile(u))/2,.22,.2,profile(u)-roof,steel);
        }
      }
      for(const k of [-1,1]) for(const side of [-1,1]) {
        const mast=k*L*.32;
        beam(mast,roof-.7,mast,roof+13,side*W,1.05,red);
        for(const d of [.02,.12,.22,.4,.49]) beam(mast,roof+12.7,k*d*L,profile(k*d*L),side*W,.15,steel);
      }
      continue;
    }
    // Folded barrel roof with a raised translucent ridge and narrow standing seams.
    const n=express?16:10, rise=express?3.5:sys==='WENHU'?1.45:2.2;
    const curve=v=>roof+rise*(1-(v/W)**2);
    for(let i=0;i<n;i++) {
      const v0=-W+i*2*W/n,v1=v0+2*W/n,h0=curve(v0),h1=curve(v1);
      const tilt=Math.atan2(h1-h0,v1-v0), w=Math.hypot(h1-h0,v1-v0);
      box(0,(v0+v1)/2,(h0+h1)/2,L,w+.035,.19,Math.abs(i+.5-n/2)<1?glass:trim,tilt);
      for(let u=-L/2+.15;u<L/2;u+=6) box(u,(v0+v1)/2,(h0+h1)/2+.115,.105,w+.02,.105,concrete,tilt);
    }
  }
  const group=new THREE.Group();
  if (pieces.length) {
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.73}),pieces.length);
    pieces.forEach(({matrix,color},i)=>{ mesh.setMatrixAt(i,matrix); mesh.setColorAt(i,new THREE.Color(color)); });
    mesh.name='月台與站棚';
    mesh.castShadow=mesh.receiveShadow=true;
    group.scale.setScalar(S);
    group.add(mesh);
  }
  return group;
}

function streetObjects(features,P,half,inside) {
  const out=[];
  for (const [f] of features.values()) {
    const p=f.properties, g=f.geometry;
    if (g.type==='Point') {
      const [x,y]=P.fwd(...g.coordinates);
      if (inside(x,y,1)) out.push({...p,x,y});
      continue;
    }
    const pts=(g.type==='Polygon'?g.coordinates[0]:g.type==='LineString'?g.coordinates:[]).map(c=>P.fwd(...c));
    if (!pts.some(([x,y])=>Math.max(Math.abs(x),Math.abs(y))<half)) continue;
    // Distance to the nearest vertex, so a long wall is not ranked by its far end.
    const [x,y]=pts.reduce((a,b)=>Math.hypot(...b)<Math.hypot(...a)?b:a);
    out.push({...p,x,y,...(g.type==='Polygon'?{ring:pts.slice(0,-1)}:{pts})});
  }
  return out;
}

const readStreets=bounds=>Promise.all([readVector('transit',['transit'],bounds,13),readVectorOptional('streetscape',['streetscape'],bounds,13)]);
export const preloadTransit=readStreets;
export async function makeTransit(ctx) {
  const {P,surf,ring,readyPois}=ctx, h=surf.half*1.04;
  const bounds=[...P.inv(-h,-h),...P.inv(h,h)];
  const [[{transit},{streetscape:street}]]=await Promise.all([readStreets(bounds),readyPois]);
  const data=transitData(transit,P,surf,ring);
  const objects=streetObjects(street,P,surf.half,data.inside);
  data.points.push(...objects.filter(o=>o.kind==='underpass'));
  const args={...ctx,...data,objects};
  const group=new THREE.Group(), tracks=trackModels(args), details=cityDetails({...args,tops:args.roofZ||args.tops});
  const stock=rollingStock(args), streets=roadDetails(args), cars=vehicles({...args,signals:streets.signals,style:ctx.carStyle});
  const crossings=pedestrianCrossings({candidates:streets.crossings,clear:cars.clear,lowPower:ctx.lowPower});
  const clip=motionMask(surf.half,ring);
  clip(stock.group); clip(tracks.group); clip(cars.group);
  const rail=new THREE.Group();
  rail.add(tracks.group,stationModels(data.stations,ctx),stock.group);
  group.add(rail,details.group,streets.group,cars.group,crossings.group);
  const counts={movingTrains:stock.moving,movingCabins:tracks.moving,cars:cars.cars,signalVehicles:cars.controlled,roadBuses:cars.buses,pedestrianBatches:crossings.plan.length,pedestrians:crossings.plan.reduce((n,b)=>n+b.people,0),streets:streets.counts,...tracks.counts,...details.counts,trains:stock.trains,stations:data.stations.length,
    underground:data.tunnels,unknown:data.unknown,systems:[...new Set(data.lines.map(l=>l.sys))]};
  const palette=new Map();
  function remember(mesh) {
    if (!mesh.isMesh) return;
    const painted=mesh.userData.moving && mesh.geometry.attributes.color;
    if (painted) palette.set(painted,painted.array.slice());
    else if (mesh.instanceColor) palette.set(mesh.instanceColor,mesh.instanceColor.array.slice());
    else if (mesh.material.color) palette.set(mesh.material.color,mesh.material.color.clone());
  }
  group.traverse(remember);
  let theme;
  function style(next=theme) {
    theme=next;
    const tint=new THREE.Color(theme.building.color), col=new THREE.Color();
    const amount=theme.id==='city'?0:['white','card','paper','ink','graphite'].includes(theme.id)?.89:.62;
    function tone(c) {
      const shade=.52+.48*Math.sqrt(c.r*.3+c.g*.6+c.b*.1);
      return c.lerp(col.copy(tint).multiplyScalar(shade),amount);
    }
    const c=new THREE.Color();
    for (const [dest,original] of palette) {
      if (dest.isColor) tone(dest.copy(original));
      else {
        for (let i=0;i<dest.count;i++) tone(c.fromArray(original,i*3)).toArray(dest.array,i*3);
        dest.needsUpdate=true;
      }
    }
  }
  function setCars(id) {
    cars.group.traverse(mesh=>{ if (mesh.isMesh) for (const key of [mesh.geometry.attributes.color,mesh.instanceColor,mesh.material.color]) palette.delete(key); });
    cars.dress(id);
    clip(cars.group);
    cars.group.traverse(remember);
    if (theme) style();
  }
  function show(r,d,roads) {
    group.visible=r||d||roads;
    streets.group.visible=cars.group.visible=crossings.group.visible=roads;
    rail.visible=r;
    detailsOn=details.group.visible=d;
    const list=[];
    if (r && counts.lines) list.push('軌道 '+counts.lines+' 段','站棚 '+counts.stations);
    if (roads && cars.cars) list.push('車輛 '+cars.cars);
    if (roads && streets.counts.crossings) list.push('行穿線 '+streets.counts.crossings);
    if (roads && crossings.plan.length) list.push('過街 '+crossings.plan.reduce((n,b)=>n+b.people,0)+' 人');
    if (d) {
      if (counts.bikeStations) list.push('YouBike '+counts.bikeStations);
      if (counts.buses) list.push('公車站 '+counts.buses);
      if (counts.entrances) list.push('出入口 '+counts.entrances);
      if (counts.poi) list.push('建築細節 '+counts.poi);
    }
    return !group.visible?'':list.length?list.join(' · ')+'（造型示意）':'範圍內無可呈現的設施';
  }
  const nearFirst=(a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y);
  const views=[
    ...data.stations.map(s=>({...s,label:s.name||'月台',rail:true,dist:Math.max(.105,s.length*.0025)})),
    ...stock.views.filter((v,i,all)=>all.findIndex(w=>w.label===v.label)===i),
    ...details.views.sort(nearFirst).filter((v,i,all)=>all.findIndex(w=>w.label===v.label)===i).slice(0,20),
  ];
  const fine=tracks.group.children.filter(m=>['軌枕','架空電線','文湖線導軌','鋼軌'].includes(m.name));
  function animate(seconds,night,power=1) {
    if (!group.visible) return;
    if(rail.visible) {
      stock.update(seconds);
      tracks.update(seconds);
    }
    if(cars.group.visible) {
      cars.update(seconds,night,power);
      streets.animate?.(seconds,night,power);
    }
  }
  function moving() {
    return group.visible && ((rail.visible && (stock.moving || tracks.moving)) || (cars.group.visible && (cars.cars || streets.counts.signals)));
  }
  function update(distance,night,signGain=1) {
    if(!group.visible) return;
    streets.update(distance,night,ctx.signClock?.uUseShops.value ? ctx.signClock.uShops.value.x : 1);
    details.group.userData.updateNight(night,signGain);
    details.update?.(distance);
    details.group.visible=detailsOn && distance<2.1;
    for (const mesh of fine) mesh.visible=distance<3;
    for (const mat of lights) mat.emissiveIntensity=.55*night;
  }
  let detailsOn=false;
  const lights=[];
  details.group.traverse(mesh=>{
    if (['bus-signs','youbike-panels','medical-crosses'].includes(mesh.name)) {
      mesh.material=mesh.material.clone();
      mesh.material.emissive.setHex(0xffdda4);
      lights.push(mesh.material);
      palette.set(mesh.material.color,mesh.material.color.clone());
    }
  });
  // Look along a clear sightline. In dense blocks a fixed azimuth often lands inside a building.
  function cameraFor(v,scale,exag) {
    const base=v.az ?? (148-v.angle*180/Math.PI);
    const distance=v.dist*scale/S;
    let best, score=Infinity;
    const ray=new THREE.Raycaster();
    const target=new THREE.Vector3(v.x*S,v.z*S*exag,-v.y*S);
    const blockers=[ctx.buildings];
    if (!v.rail && rail.visible) blockers.push(...tracks.group.children.filter(m=>m.name==='高架橋面'),rail.children[1]);
    group.parent.updateMatrixWorld(true);
    // Keep the preferred frontage first, but search the whole block when it is walled in.
    // A close facility needs a clear *view cone*, not merely one unblocked centre ray.
    const offsets=v.az!=null?[0,25,-25,52,-52,90,-90,135,-135,180]:[0,180,65,-65,115,-115,90,-90];
    for (const el of v.rail?[45,58,68]:v.el?[v.el,40,56,68]:[27,37,18,52,68]) for (const offset of offsets) {
      const az=base+offset, angle=az*Math.PI/180, pitch=el*Math.PI/180;
      const dx=Math.sin(angle),dy=Math.cos(angle);
      let cost=(v.el?Math.abs(el-v.el):el)*.018+Math.abs(offset)*.001;
      for (const side of [0,-1,1]) {
        const span=v.rail?Math.min(22,v.length*.24):1.5;
        for (let i=1;i<=24;i++) {
          const d=distance*i/24, shift=span*side*(1-i/24);
          const x=v.x+dx*d*Math.cos(pitch)-dy*shift, y=v.y+dy*d*Math.cos(pitch)+dx*shift;
          const bid=ctx.picker.pick(x,y,0);
          if (bid>=0 && ctx.tops[bid]>v.z+d*Math.sin(pitch)/exag) {
            cost+=side?3:12; break;
          }
        }
      }
      if (cost>=score) continue;
      if (!v.rail) {
        // Include elevated road decks, piers and station roofs which a footprint picker cannot see.
        const dir=new THREE.Vector3(dx*Math.cos(pitch),Math.sin(pitch),-dy*Math.cos(pitch));
        const camera=target.clone().addScaledVector(dir,distance*S);
        ray.far=(distance-1.2)*S;
        const across=new THREE.Vector3(dy,0,dx);
        const aperture=Math.min(2.4,Math.max(.65,distance*.12))*S;
        for (const shift of [0,-aperture,aperture]) {
          ray.set(camera,dir.clone().multiplyScalar(-1).addScaledVector(across,shift/(distance*S)).normalize());
          if (ray.intersectObjects(blockers,true).length) cost+=18;
        }
      }
      if(cost<score) { best={az,el,dist:v.dist,target:[v.x*S,v.z*S*exag,-v.y*S]}; score=cost; }
      if(cost<.9) return best;
    }
    return best;
  }
  return {setCars,group,clearings:details.clearings || [],planted:details.planted || [],style,counts,show,views,update,cameraFor,animate,moving,crossings};
}
