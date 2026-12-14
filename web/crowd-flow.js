import * as THREE from 'three';

// 同一段路上，下一組人正好在一個週期後接替前一組。個別路線繞行數十秒到數分鐘。
// 以行進時間重採樣，狹窄轉彎和高密度路段速度較低。不是逐人碰撞模擬。
export const period=8;
const paths=[
  // 仁愛路、廣場兩翼與較後方的觀眾帶
  [-993,773,-803,766],[-942,784,-811,776],[-872,763,-802,757],
  [-814,746,-749,737],[-808,790,-743,797],[-783,800,-724,786],
  [-776,731,-728,744],[-794,753,-749,747],[-797,780,-749,785],
  [-756,729,-720,735],[-751,801,-716,797],
  // 市府路、松壽路、松智路、松高路
  [-693,284,-689,563],[-702,300,-696,560],[-687,612,-685,710],
  [-695,611,-692,715],[-687,815,-685,934],[-834,586,-711,584],
  [-834,596,-710,594],[-671,582,-522,580],[-670,592,-521,590],
  [-482,584,-331,582],[-502,280,-500,560],[-497,611,-488,924],
  [-864,946,-707,944],[-663,944,-512,943],[-471,942,-343,939],
  // 較疏的街廓外圍，加上廣場後段兩翼，保留前排靜止區。
  [-888,805,-886,1130],[-846,723,-848,616],[-496,295,-493,561],
  [-505,616,-496,917],[-475,577,-329,575],[-868,954,-704,951],
  [-661,952,-517,950],[-475,949,-337,946],[-689,820,-692,930],
  [-812,738,-770,718],[-810,797,-769,811],[-823,751,-854,759],
  [-829,781,-799,786],[-822,774,-758,774],[-796,754,-745,758],
];

export function createWalkers(field,ground) {
  const tracks=[], occupied=new Map();
  const cell=(x,z)=>Math.floor(x)*4096+Math.floor(z);
  const near=(x,y)=>{
    const key=cell(x,y);
    for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) {
      const samples=occupied.get(key+a*4096+b);
      if(samples?.some(p=>(p.x-x)**2+(p.y-y)**2<.54**2)) return true;
    }
    return false;
  };
  let count=0;
  function track(x,y,dx,dy,length,seed) {
    const r=1.45, bend=Math.PI*r, perimeter=2*(length+bend);
    const route=[];
    let duration=0;
    for(let j=0,steps=Math.ceil(perimeter/.28);j<=steps;j++) {
      const d=j/steps*perimeter;
      let u,v;
      if(d<length) { u=d; v=r; }
      else if(d<length+bend) {
        const a=(d-length)/r; u=length+Math.sin(a)*r; v=Math.cos(a)*r;
      } else if(d<2*length+bend) { u=2*length+bend-d; v=-r; }
      else { const a=(d-2*length-bend)/r; u=-Math.sin(a)*r; v=-Math.cos(a)*r; }
      v+=.5*Math.sin(.28*u+seed)+.29*Math.sin(.62*u);
      const px=x+dx*u-dy*v, py=y+dy*u+dx*v;
      const weight=field.density(px,py);
      if(!weight || near(px,py)) return;
      const speed=Math.max(.59,(1.42-.42*Math.exp(-Math.min(Math.abs(u),Math.abs(length-u))/2))/(1+.4*weight));
      if(j) duration+=Math.hypot(px-route[j-1].x,py-route[j-1].y)/speed;
      route.push({x:px,y:py,h:ground(px,py),t:duration});
    }
    const sections=Math.max(2,Math.round(duration/period));
    const spacing=duration/sections;
    const offsets=length>80 ? [0,.16,.35,.58,.82] :
      length>35 ? [0,.16,.39,.73] : [0,.26,.71];
    for(const p of route) {
      const key=cell(p.x,p.y);
      if(!occupied.has(key)) occupied.set(key,[]);
      occupied.get(key).push(p);
    }
    tracks.push({route,spacing,sections,offsets,phase:seed%1});
    count+=sections*offsets.length;
  }
  paths.forEach(([x,y,bx,by],i)=>{
    const len=Math.hypot(bx-x,by-y), dx=(bx-x)/len,dy=(by-y)/len;
    // 沿中線掃描連續的可走區段，碰到樹木、建物、擦除的筆畫時截斷。
    let start=0;
    for(let j=0;j<=Math.ceil(len);j++) {
      const u=x+j*dx, v=y+j*dy;
      if(j<len && [-2.3,-1,0,1,2.3].every(k=>field.density(u-dy*k,v+dx*k)>0 && !near(u-dy*k,v+dx*k))) continue;
      if(j-start>14) track(x+dx*(start+2),y+dy*(start+2),dx,dy,j-start-4,i*.618+start*.13);
      start=j+1;
    }
  });
  return {write:(t,buffer)=>writeTracks(tracks,t,buffer),count,near,tracks:tracks.length,routes:tracks};
}

export function writeTracks(tracks,t,buffer,loop=period) {
  let i=0;
  tracks.forEach(({route,spacing,sections,offsets,phase},k)=>{
    for(let s=0;s<sections;s++) for(const offset of offsets) {
      const time=(s+(t/loop+offset+phase)%1)*spacing;
      let lo=0,hi=route.length-1;
      while(hi-lo>1) {
        const mid=(lo+hi)>>1;
        if(route[mid].t>time) hi=mid; else lo=mid;
      }
      const a=route[lo],b=route[hi],f=(time-a.t)/(b.t-a.t);
      buffer[i++]=a.x+(b.x-a.x)*f;
      buffer[i++]=a.h+(b.h-a.h)*f+1.37;
      buffer[i++]=-a.y-(b.y-a.y)*f;
      buffer[i++]=((k+1)*.61803399+offset*3.41)%1;
    }
  });
}

// 每條路線的樣本只儲存一次。path vec4：樣本起點、樣本數+區段數、相位、原有外觀 seed。
export function bakeRoutes(walkers,sidewalks) {
  const routes=[walkers?.routes||walkers?.tracks,sidewalks?.tracks]
    .filter(Array.isArray).flatMap(group=>group.map((track,seedIndex)=>({track,seedIndex})));
  const width=2048, samples=routes.reduce((n,{track:{route=[]}})=>n+route.length,0);
  const data=new Float32Array(width*Math.max(1,Math.ceil(samples/width))*4);
  const attributes=new Float32Array(routes.reduce((n,{track:{sections=0,offsets=[]}})=>n+sections*offsets.length,0)*4);
  let sample=0,person=0;
  for(let k=0;k<routes.length;k++) {
    const {track:{route,sections,offsets,phase},seedIndex}=routes[k], start=sample;
    // 12 次二分查找，Float32 小數部分保留 12 位給區段數。
    if(route.length>=4096 || sections>=4096) throw new RangeError('人行路線超過紋理編碼範圍');
    for(const p of route) {
      const at=sample++*4;
      data[at]=p.x; data[at+1]=p.h+1.37; data[at+2]=-p.y; data[at+3]=p.t;
    }
    for(let s=0;s<sections;s++) for(const offset of offsets) {
      const at=person++*4;
      attributes[at]=start;
      attributes[at+1]=route.length+sections/4096;
      attributes[at+2]=s+(offset+phase)%1;
      attributes[at+3]=((seedIndex+1)*.61803399+offset*3.41)%1;
    }
  }
  const texture=new THREE.DataTexture(data,width,data.length/4/width,THREE.RGBAFormat,THREE.FloatType);
  texture.minFilter=THREE.NearestFilter;
  texture.magFilter=THREE.NearestFilter;
  texture.generateMipmaps=false;
  texture.needsUpdate=true;
  return {texture,attributes};
}
// 高樓視角以單個著色點重現赤陶人偶的頭、肩和明暗，暖光與人偶共用深度。
export function clayLight() {
  return new THREE.ShaderMaterial({
    vertexColors:true,
    uniforms:{time:{value:0},rate:{value:.04},pixels:{value:800},walkers:{value:0},routes:{value:null},crowdPass:{value:0}},
    vertexShader:`
      uniform float time, rate, pixels, walkers, crowdPass;
      uniform sampler2D routes;
      in vec4 path;
      out vec3 tint;
      out float phone;
      vec4 routeSample(float index){
        float i=floor(index+.5);
        ivec2 size=textureSize(routes,0);
        return texelFetch(routes,ivec2(int(mod(i,float(size.x))),int(floor(i/float(size.x)))),0);
      }
      void main(){
        bool moving=float(gl_VertexID)<walkers;
        float seed=moving?path.w:fract(sin(dot(position.xz,vec2(12.73,61.19)))*937.13);
        bool baked=!moving && seed>=rate;
        if(crowdPass!=0. && (crowdPass<0.)!=baked) {
          gl_Position=vec4(2.,2.,2.,1.);
          gl_PointSize=1.;
          return;
        }
        float phase=6.2831853*time/8.;
        vec3 pos=position;
        if(moving){
          float count=floor(path.y), sections=floor(fract(path.y)*4096.+.5);
          vec4 tail=routeSample(path.x+count-1.);
          float target=(floor(path.z)+fract(time/8.+fract(path.z)))*(tail.w/sections),lo=0.,hi=count-1.;
          for(int i=0;i<12 && hi-lo>1.;i++) {
            float mid=floor((lo+hi)*.5);
            if(routeSample(path.x+mid).w>target) hi=mid; else lo=mid;
          }
          vec4 a=routeSample(path.x+lo),b=routeSample(path.x+hi);
          pos=mix(a.xyz,b.xyz,(target-a.w)/max(b.w-a.w,.00001));
        }
        if(!moving) pos.x+=.046*sin(phase*2.+seed*37.);
        vec4 p=modelViewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*p;
        float cycle=phase*(1.+floor(fract(seed*97.)*3.));
        phone=(1.-step(rate,seed))*(.59+.30*cos(cycle+seed*770.)+.11*sin(phase*5.+seed*1340.));
        float size=pixels*.001*projectionMatrix[1][1]/(-2.*p.z);
        gl_PointSize=clamp(size*1.42+phone*2.1,1.75,36.);
        tint=color;
      }`,
    fragmentShader:`
      in vec3 tint;
      in float phone;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float b=length((p-vec2(0.,.08))*vec2(4.5,2.92));
        float head=length((p+vec2(0.,.255))*vec2(7.,7.));
        float d=dot(p-vec2(.055,-.11),p-vec2(.055,-.11));
        float lamp=phone*exp(-d*25.);
        if(min(head,b)>1. && lamp<.07) discard;
        vec3 c=tint*(head<1.?1.36-.52*head:1.-p.x*1.8-p.y*.72);
        if(min(head,b)>1.) c*=.5;
        c+=vec3(1.,.53,.19)*lamp*8.;
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
