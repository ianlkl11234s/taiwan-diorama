// Distances in metres; positive y is north. All motion is sampled at absolute time.
import * as THREE from 'three';
import { S } from './geometry.js';

export const LOOP_SECONDS = 48;
export const wrap = (x,period) => x - period*Math.floor(x/period);

export function routePath(pts) {
  const nodes=[], lengths=[];
  let length=0;
  for (const [x,y,h] of pts) {
    const p=new THREE.Vector3(x,h,-y);
    if (nodes.length) {
      const d=p.distanceTo(nodes.at(-1));
      if (d<.01) continue;
      length+=d;
    }
    nodes.push(p);
    lengths.push(length);
  }
  // Extrapolate only for vehicles partly outside the cut. The fragment mask trims them.
  function at(d,out=new THREE.Vector3()) {
    let lo=0,hi=lengths.length-1;
    while(hi-lo>1) {
      const m=(hi+lo)>>1;
      if(lengths[m]<d) lo=m; else hi=m;
    }
    return out.lerpVectors(nodes[lo],nodes[hi],(d-lengths[lo])/(lengths[hi]-lengths[lo]));
  }
  const a=new THREE.Vector3(), b=new THREE.Vector3(), x=new THREE.Vector3(), y=new THREE.Vector3(), z=new THREE.Vector3();
  function pose(d,axle,matrix) {
    at(d-axle,a); at(d+axle,b);
    x.subVectors(b,a).normalize();
    z.set(-x.z,0,x.x).normalize();
    y.crossVectors(z,x);
    return matrix.makeBasis(x,y,z).setPosition(a.lerp(b,.5));
  }
  return {length,at,pose,nodes,lengths};
}

// Join only coincident endpoints with compatible heights and tangents. Never
// jump across a missing way, a tunnel or the outside of a concave selection.
export function throughRoutes(edges,inside,rail=false) {
  const starts=new Map(), result=[];
  const key=([x,y])=>Math.round(x*10)+','+Math.round(y*10);
  const boundary=p=>!inside(p[0],p[1],rail?2.6:.2);
  const dir=(p,q)=>Math.atan2(q[1]-p[1],q[0]-p[0]);
  for(const edge of edges) {
    if(edge.pts.length<2) continue;
    const k=key(edge.pts[0]);
    if(!starts.has(k)) starts.set(k,[]);
    starts.get(k).push(edge);
  }
  const used=new Set();
  for(const edge of edges) {
    if(!boundary(edge.pts[0]) || used.has(edge.id)) continue;
    const chain=[], visited=new Set();
    let e=edge;
    while(e && !visited.has(e.id) && chain.length<512) {
      visited.add(e.id); chain.push(e);
      const p=e.pts.at(-1);
      if(boundary(p)) {
        const pts=chain.flatMap((segment,i)=>i?segment.pts.slice(1):segment.pts);
        const path=routePath(pts);
        if(path.length>(rail?45:70)) {
          result.push({...edge,pts,path,length:path.length,chain});
          for(const id of visited) used.add(id);
        }
        break;
      }
      const bearing=dir(e.pts.at(-2),p);
      let next,score=rail?.9:.7;
      for(const n of starts.get(key(p))||[]) {
        if(visited.has(n.id)||used.has(n.id)||n.sys!==e.sys||Math.abs(n.pts[0][2]-p[2])>.35) continue;
        if(n.road && (n.road.layer??0).toString()!==String(e.road.layer??0) && !n.road.H && !e.road.H) continue;
        const value=Math.cos(dir(n.pts[0],n.pts[1])-bearing)+(n.name && n.name===e.name ? .025:0);
        if(value>score) {next=n;score=value;}
      }
      e=next;
    }
  }
  return result;
}

// Extend along the end tangent until the entire width has cleared the cut.
// The track itself can stop 2.5 m short of the square edge. A grazing angle
// needs more room. Leave ambiguous endpoints static rather than reset in view.
export function exitBuffer(path,inside,radius) {
  let buffer=4;
  for(const end of [0,path.length]) {
    const p=path.at(end), dir=path.at(end+(end?1:-1)).sub(p).normalize();
    let d=buffer;
    for(;d<=32;d+=1) {
      if([-radius,0,radius].every(w=>!inside(p.x+dir.x*d-dir.z*w,-p.z-dir.z*d-dir.x*w))) break;
    }
    if(d>32) return null;
    buffer=d;
  }
  return buffer;
}

// Pause on the nearest platform. Ease speed down to zero and back up with
// continuous position and velocity. Keep each complete passage an integer loop divisor.
export function passage(path,span,speed,station,offset,buffer=4) {
  const distance=path.length+span+2*buffer;
  const period=LOOP_SECONDS/Math.max(1,Math.round(LOOP_SECONDS/(distance/speed+(station==null?0:5))));
  const stop=(station??0)+span/2+buffer;
  const dwell=Math.min(3,period*.12);
  const ramp=Math.min(4,period*.15,period*Math.min(stop,distance-stop)/distance);
  const v=distance/(period-dwell-ramp);
  const brake=stop/v-ramp/2;
  function position(t) {
    if(station==null) return t*distance/period;
    if(t<brake) return t*v;
    const u=t-brake;
    if(u<ramp) return stop-v*(ramp-u)**2/(2*ramp);
    const r=u-ramp-dwell;
    if(r<=0) return stop;
    if(r<ramp) return stop+v*r*r/(2*ramp);
    return stop+v*(r-ramp/2);
  }
  // Start on the displayed consist, so stills and the first film frame agree.
  let lo=0,hi=period;
  for(let i=0;i<32;i++){
    const t=(lo+hi)/2;
    if(position(t)<offset+span/2+buffer) lo=t; else hi=t;
  }
  return seconds=>position(wrap(wrap(seconds,LOOP_SECONDS)+lo,period))-span/2-buffer;
}

// Clip the actual moving geometry at the display edge, including the leading
// and trailing ends of every car. A single mask is shared by all vehicle materials.
export function motionMask(half,ring) {
  let map;
  if(ring?.length) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=2048;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';
    for(const [x,y] of ring) ctx.lineTo((1+x/half)*1024,(1-y/half)*1024);
    ctx.fill('evenodd');
    map=new THREE.CanvasTexture(canvas);
    map.generateMipmaps=false; map.minFilter=THREE.LinearFilter;
  }
  return group=>{
    const materials=new Set();
    group.traverse(mesh=>{
      if(!mesh.isMesh || !mesh.userData.moving) return;
      mesh.frustumCulled=false;
      mesh.castShadow=false;
      const m=mesh.material;
      if(materials.has(m)) return;
      materials.add(m);
      const own=m.userData.program ? m.onBeforeCompile : null;   // 車影與車燈有自己的著色器，邊界裁切疊在後面
      m.customProgramCacheKey=()=>(map?'city-cut':'city-square')+(m.userData.program||'');
      m.onBeforeCompile=shader=>{
        own?.(shader);
        shader.uniforms.cityHalf={value:half*S};
        if(map) shader.uniforms.cityMask={value:map};
        shader.vertexShader='varying vec2 cityXZ;\n'+shader.vertexShader.replace('#include <project_vertex>',`
          vec4 localCity=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            localCity=instanceMatrix*localCity;
          #endif
          cityXZ=(modelMatrix*localCity).xz;
          #include <project_vertex>`);
        shader.fragmentShader='varying vec2 cityXZ; uniform float cityHalf; '+(map?'uniform sampler2D cityMask;':'')+'\n'+
          shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
            #include <clipping_planes_fragment>
            if(max(abs(cityXZ.x),abs(cityXZ.y))>cityHalf) discard;
            ${map?'if(texture2D(cityMask,vec2(.5)+cityXZ*vec2(.5,-.5)/cityHalf).a<.5) discard;':''}`);
      };
    });
  };
}
