import * as THREE from 'three';
import { createReflections, createSmoke } from './spark-light.js';
import { T101 } from './geometry.js';

// 迎接 2026 的五段縮時示意。每段只繪製自己的一組光跡，不在主執行緒更新粒子。
export const chapters=['大航海時代','民主時代','台味節奏','科技之島','多元的土地'];
export const duration=30;
// 互動煙火也使用這個毫秒→秒的時基與可重播亂數序列。
export const SPARK_CLOCK_SECONDS = 0.001;
export function sparkRandom(seed) {
  let state = seed >>> 0;
  return () => ((state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296);
}

// Shared three-dimensional shell. Keep the original draw order for 101.
export function shellVector(rand,angle,radius,ring=false,phase=0) {
  const v=ring ? .16*Math.sin(angle+phase) : rand()*2-1;
  const r=radius*(ring ? .98+.04*rand() : .56+.5*rand()), w=Math.sqrt(1-v*v)*r;
  return [w*Math.cos(angle),v*r,w*Math.sin(angle)];
}

export function createSpark101(parent,tower,base,bldGeo,blds) {
  const rand=sparkRandom(20260101);
  const tau=Math.PI*2, gold=0xffbb53, ivory=0xffefd0, red=0xff3832, jade=0x57f5ae, ice=0x70d6ff;
  const palette=[[gold,ivory,jade],[red,red,ivory],[0xff5876,gold,ivory],[ice,jade,ivory],[gold,gold,ivory]];
  const origin=[],travel=[],timing=[],tint=[],ranges=[];
  const c=new THREE.Color(), low=new THREE.Color(0),high=new THREE.Color(0);
  const cues=[];
  function cue(start,color,energy,top) {
    const tint=new THREE.Color(color).lerp(new THREE.Color(0xffe2bd),.28);
    cues.push({start,tint:tint.multiplyScalar(energy),top});
  }
  function spark(x,y,z,dx,dy,dz,start,life,color,size,tail) {
    c.setHex(color);
    const flicker=rand(), n=tail>.3 ? 40 : tail ? 12 : 1;
    for(let i=0;i<n;i++) {
      const f=i/n;
      origin.push(x,y,z);
      travel.push(dx,dy,dz,f*tail);
      timing.push(start,life,size*(1-.7*f),flicker);
      tint.push(c.r,c.g,c.b,(1-f)**1.6);
    }
  }
  for(let part=0;part<5;part++) {
    const first=origin.length/3, colors=palette[part];
    // 沿用舊版亂數序列，換煙霧時不改變原本的煙火軌跡。
    for(let i=0;i<26;i++) rand();
    // 從竹節轉角依次展開。短光扇與較長的亮線交錯，不讓塔身整片過曝。
    for(let wave=0;wave<3;wave++) for(let level=0;level<8;level++) {
      const h=T101.base+(level+1)*T101.module;
      const at=wave*1.61+(wave===1?7-level:level)*.104;
      cue(at,colors[(level+wave)%3],.045,level>=4);
      for(let side=0;side<4;side++) for(let j=-3;j<=3;j++) {
        const a=side*tau/4+.3+j*.14+rand()*.04;
        const long=j===0 || (part===3 && Math.abs(j)===2);
        const r=(long?122:66)*(.7+rand()*.44);
        const color=colors[(level+wave+(j===0?1:0))%3];
        spark(31*Math.cos(a),h,31*Math.sin(a),r*Math.cos(a),r*(1.24-.16*Math.abs(j)+rand()*.25),
          r*Math.sin(a),at+rand()*.09,1.14+rand()*.76,color,long?4.8:3.5,long ? .6 : .39);
      }
    }
    // 三維星芒與環帶，從任何角度看都以塔樓為中心。
    for(let k=0;k<7;k++) {
      const a=k*2.4+part*.7, x=Math.cos(a)*85,z=Math.sin(a)*85;
      const y=335+rand()*140, ring=part===4 && k%2===0;
      const color=colors[k%3], radius=ring?141:68+rand()*52;
      cue(.18+k*.61,color,.17,true);
      for(let j=0;j<160;j++) {
        const [dx,dy,dz]=shellVector(rand,tau*j/160,radius,ring,a);
        spark(ring?0:x,y,ring?0:z,dx,dy+36,dz,
          .18+k*.61+rand()*.075,1.45+rand()*.68,j%8?color:ivory,2.1+rand()*1.6,ring||part===2?0:.16);
      }
    }
    if(part===4) {
      cue(3.56,gold,.29,true);
      for(let i=0;i<240;i++) {
        const angle=i*tau/240, r=105+rand()*80;
        spark(0,441,0,Math.cos(angle)*r,55+rand()*95,Math.sin(angle)*r,
          3.32+rand()*.47,2.24,i%5?gold:ivory,2.8,.31);
      }
    }
    ranges.push({first,count:origin.length/3-first,lights:cues.splice(0)});
  }
  const geo=new THREE.BufferGeometry();
  for(const [key,values,size] of [['position',origin,3],['travel',travel,4],['timing',timing,4],['tint',tint,4]])
    geo.setAttribute(key,new THREE.Float32BufferAttribute(values,size));
  geo.computeBoundingSphere();
  geo.boundingSphere.radius+=260;
  const mat=new THREE.ShaderMaterial({
    transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, toneMapped:false,
    uniforms:{clock:{value:0},pixels:{value:1}},
    vertexShader:`
      attribute vec4 travel, timing, tint;
      uniform float clock,pixels;
      varying vec3 light;
      void main(){
        float t=(clock-timing.x)/timing.y-travel.w;
        if(t<0. || t>=1.) {gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; return;}
        vec3 p=position+travel.xyz*t*(1.78-.78*t);
        p.y-=76.*t*t;
        p.x+=12.*t*t;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        float size=pixels*.001*projectionMatrix[1][1]*timing.z/(-2.*mv.z);
        gl_PointSize=clamp(size,1.5,20.);
        float flicker=.8+.2*sin(timing.w*460.+t*29.);
        float fade=(1.-smoothstep(.48,1.,t))*(1.-smoothstep(5.35,6.,clock));
        light=tint.rgb*fade*5.8*tint.a*flicker;
      }`,
    fragmentShader:`
      varying vec3 light;
      void main(){
        vec2 p=2.*gl_PointCoord-1.;
        float d=dot(p,p);
        if(d>1.) discard;
        gl_FragColor=vec4(light,exp(-5.*d));
      }`,
  });
  const points=new THREE.Points(geo,mat);
  points.position.set(tower.cx,base,-tower.cy);
  points.renderOrder=6;
  points.onBeforeRender=r=>{mat.uniforms.pixels.value=r.domElement.height;};
  parent.add(points);
  createReflections(points,tower,bldGeo,blds,low,high);
  const smokeTime=createSmoke(points,low,high,duration,rand);
  function tick(t) {
    const part=Math.floor((t%duration)/6);
    const {first,count,lights}=ranges[part], clock=t%6;
    geo.setDrawRange(first,count);
    mat.uniforms.clock.value=clock;
    smokeTime.value=t;
    low.setRGB(0,0,0);
    high.setRGB(0,0,0);
    const fade=1-THREE.MathUtils.smoothstep(clock,5.35,6);
    for(const {start,tint,top} of lights) {
      const age=clock-start;
      if(age<0 || age>1.65) continue;
      const flash=THREE.MathUtils.smoothstep(age,0,.15)*Math.exp(-2.6*age)*fade;
      const light=top?high:low;
      light.r+=tint.r*flash; light.g+=tint.g*flash; light.b+=tint.b*flash;
    }
    return part;
  }
  return {points,tick};
}
