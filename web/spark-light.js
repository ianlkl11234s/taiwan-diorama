import * as THREE from 'three';
import { S, pointInPoly } from './geometry.js';

// 簡化的天際線遮擋。只在載入時計算，以周圍樓頂估算低、高兩層煙火能照到的面。
function skyline(tower,base,blds,tops) {
  const cell=5, size=192, elevations=new Float32Array(size*size);
  const grid=x=>Math.floor(x/cell+size/2);
  for(let i=0;i<blds.length;i++) {
    const b=blds[i];
    if(b.rect===tower || !b.rings?.[0]?.length || tops[i]<=base) continue;
    const xs=b.rings[0].map(p=>p[0]-tower.cx), zs=b.rings[0].map(p=>tower.cy-p[1]);
    const x1=Math.min(size-1,grid(Math.max(...xs))), z1=Math.min(size-1,grid(Math.max(...zs)));
    const x0=Math.max(0,grid(Math.min(...xs))), z0=Math.max(0,grid(Math.min(...zs)));
    for(let z=z0;z<=z1;z++) for(let x=x0;x<=x1;x++) {
      if(pointInPoly(tower.cx+(x+.5-size/2)*cell,tower.cy-(z+.5-size/2)*cell,b.rings))
        elevations[z*size+x]=Math.max(elevations[z*size+x],tops[i]-base);
    }
  }
  return (x,y,z,d)=>{
    let horizon=0;
    for(let r=d-7;r>33;r-=cell) {
      const ix=grid(x*r/d), iz=grid(z*r/d);
      if(ix<0 || ix>=size || iz<0 || iz>=size) continue;
      const h=elevations[iz*size+ix];
      if(h>y) horizon=Math.max(horizon,y+(h-y)*d/(d-r));
    }
    return horizon;
  };
}

// 用實際樓面重疊一層低強度反射，沿用底圖深度，不逐幀重畫全城或產生陰影貼圖。
export function createReflections(parent,tower,buildings,blds,low,high) {
  const {position,normal,aBid}=buildings.attributes, indices=buildings.index.array;
  const horizon=skyline(tower,parent.position.y,blds,buildings.userData.tops);
  const vertices=[],weights=[],faces=[],lookup=new Map();
  const {x:cx,y:base,z:cz}=parent.position;
  function vertex(i) {
    if(lookup.has(i)) return lookup.get(i);
    const x=position.getX(i)/S-cx, y=position.getY(i)/S-base, z=position.getZ(i)/S-cz;
    const d=Math.hypot(x,z), limit=horizon(x,y,z,d);
    const exposure=1-THREE.MathUtils.smoothstep(d,140,450);
    const wall=1-.36*Math.max(0,normal.getY(i));
    const strength=h=>{
      const dy=h-y;
      const cos=(-x*normal.getX(i)+dy*normal.getY(i)-z*normal.getZ(i))/Math.hypot(d,dy);
      const visibility=1-THREE.MathUtils.smoothstep(limit,h-55,h+55);
      return Math.max(0,cos)*visibility*wall*exposure/(1+(d*d+dy*dy)/85000);
    };
    const id=vertices.length/3;
    vertices.push(x,y,z);
    weights.push(strength(220),strength(415));
    lookup.set(i,id);
    return id;
  }
  for(let j=0;j<indices.length;j+=3) {
    const i=indices[j], b=blds[aBid.getX(i)];
    if(!b || b.rect===tower) continue;
    if(Math.abs(position.getX(i)/S-cx)>480 || Math.abs(position.getZ(i)/S-cz)>480) continue;
    const a=vertex(i), c=vertex(indices[j+1]), d=vertex(indices[j+2]);
    if(weights[2*a]+weights[2*a+1]+weights[2*c]+weights[2*c+1]+weights[2*d]+weights[2*d+1]>0)
      faces.push(a,c,d);
  }
  const geo=new THREE.BufferGeometry();
  geo.setIndex(faces);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('response',new THREE.Float32BufferAttribute(weights,2));
  const mesh=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    uniforms:{low:{value:low},high:{value:high}},
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
      attribute vec2 response;
      uniform vec3 low,high;
      varying vec3 reflection;
      void main(){
        reflection=1.42*(low*response.x+high*response.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 reflection;
      void main(){gl_FragColor=vec4(reflection,1.);}`,
  }));
  mesh.renderOrder=3;
  parent.add(mesh);
}

// 同一張可平鋪的雜訊貼圖分層捲動，煙團的輪廓與內部濃度一起改變。
export function createSmoke(parent,low,high,period,random) {
  const noise=new Uint8Array(128*128);
  for(let i=0;i<noise.length;i++) noise[i]=random()*256;
  const tex=new THREE.DataTexture(noise,128,128,THREE.RedFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=tex.minFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  const positions=[],ages=[];
  for(let part=0;part<5;part++) for(let wave=0;wave<3;wave++) for(let j=0;j<12;j++) {
    const a=j*2.4+part, r=48+random()*43;
    positions.push(r*Math.cos(a),168+24*j+random()*32,r*Math.sin(a));
    ages.push(part*6+wave*1.61+.12+(wave===1?11-j:j)*.065,3.6+random()*2.2,random(),random());
  }
  const geo=new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1,1));
  geo.setAttribute('centerM',new THREE.InstancedBufferAttribute(new Float32Array(positions),3));
  geo.setAttribute('life',new THREE.InstancedBufferAttribute(new Float32Array(ages),4));
  geo.instanceCount=positions.length/3;
  const time={value:0};
  const mat=new THREE.ShaderMaterial({
    uniforms:{field:{value:tex},low:{value:low},high:{value:high},time,period:{value:period}},
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute vec3 centerM;
      attribute vec4 life;
      uniform float time,period;
      uniform vec3 low,high;
      varying vec4 cloud;
      varying vec3 lit;
      void main(){
        float age=mod(time-life.x,period)/life.y;
        if(age>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec3 p=centerM+vec3(120.+life.w*85.,58.+life.z*42.,-44.+life.z*48.)*age;
        p.x+=18.*sin(life.z*23.+age*4.)*age;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float width=(64.+145.*sqrt(age))*(.82+life.w*.42);
        mv.xy+=position.xy*width*vec2(1.2,.92)*length(modelViewMatrix[0].xyz);
        gl_Position=projectionMatrix*mv;
        cloud=vec4(uv-.5,age,life.z);
        lit=mix(low,high,smoothstep(185.,395.,p.y));
      }`,
    fragmentShader:`
      uniform sampler2D field;
      varying vec4 cloud;
      varying vec3 lit;
      void main(){
        vec2 p=cloud.xy;
        float age=cloud.z;
        vec2 q=p*.060+cloud.ww+age*vec2(-.019,.032);
        float n=texture2D(field,q).r*.52+texture2D(field,q*2.2-age*.04).r*.28+
          texture2D(field,q*5.1+age*.065).r*.14+texture2D(field,q*10.).r*.06;
        float density=smoothstep(.02,.78,n+.15-3.6*dot(p,p));
        float a=.24*density*smoothstep(0.,.14,age)*(1.-smoothstep(.2,1.,age));
        vec3 smoke=vec3(.059,.068,.089)+lit*(1.42+n);
        gl_FragColor=vec4(smoke,a);
      }`,
  });
  const mesh=new THREE.Mesh(geo,mat);
  geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(90,337,0),415);
  mesh.renderOrder=5;
  parent.add(mesh);
  return time;
}
