// P9 紙上城市。局部座標以選區邊長為一單位，X 向東，Z 向南。
// 與檢視器共用地形及建物資料，放映時不改寫原始 BufferGeometry。
import * as T from 'three';
import pc from 'polygon-clipping';
import { sampleE } from './geometry.js';
import { ptInRing } from './shape-utils.js';

export const acts = [
  ['breath','城市呼吸'], ['houses','房屋漂浮'], ['blocks','街廓升空'],
  ['layers','爆炸分解'], ['fold','紙模型折疊'], ['orbit','解構重組'],
];
export const seconds = 8;
const grid=6;
const color=hex=>new T.Color(hex).toArray();
const sand=color('#e4bb8e'), ink=color('#164049'), brass=color('#db9953');
const hash=i=>((Math.imul((i+137)^0x7ed55d16,1597334677)>>>0)/4294967296);
const rect=(x,z,d)=>[[x,z],[x+d,z],[x+d,z+d],[x,z+d]];
function stroke(ctx,ring,close) {
  if (!ring?.length) return;
  ctx.moveTo(...ring[0]);
  for(let i=1;i<ring.length;i++)ctx.lineTo(...ring[i]);
  if(close)ctx.closePath();
}

// 把街道、林地、屋基和水岸印在紙面上，建物升空後仍看得見原址。
function printMap({landuse,water,blds,roads,trees},width) {
  const canvas=document.createElement('canvas');
  const size=canvas.width=canvas.height=2048;
  const c=canvas.getContext('2d');
  c.fillStyle='#ead9b9'; c.fillRect(0,0,size,size);
  c.translate(size/2,size/2); c.scale(size/width,-size/width);
  function fill(rings,paint){
    c.beginPath();
    for(const r of rings) stroke(c,r,true);
    c.fillStyle=paint; c.fill('evenodd');
  }
  for(const l of landuse) fill(l.rings,l.c==='green'?'#98af89':'#d7c6ab');
  for(let i=0;i<trees.length;i+=3){
    const r=Math.max(2,Math.min(12,trees[i+2]*.67));
    c.beginPath(); c.arc(trees[i],trees[i+1],r,0,Math.PI*2);
    c.fillStyle=i%2?'#457a695c':'#5a886b6c'; c.fill();
  }
  for(const b of blds) if(b.on===undefined) fill(b.rings,'#907965');
  for(const w of water) fill(w.rings,'#519495');
  c.lineCap=c.lineJoin='round';
  for(const border of [true,false])for(const road of roads){
    c.beginPath(); stroke(c,road.pts,false);
    c.lineWidth=Math.max(2,road.w||4)+(border?2:0);
    c.strokeStyle=border?'#b6a992':(road.w>13?'#fff6d8':'#fff2dd'); c.stroke();
  }
  const tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace; tex.anisotropy=4;
  return tex;
}

export function paperTerrain(input) {
  const {surf,sea,half,clipRing}=input, width=half*2;
  const clip=clipRing?.map(([x,y])=>[x/width,-y/width]);
  const height=(x,z)=>Math.max(sea??-Infinity,sampleE(surf.E,half,surf.N,x*width,-z*width))/width;
  // 每片各自閉合。多邊形邊界只裁切穿過輪廓的網格，保留不相連的分支。
  const n=grid*16, edge=new Set();
  if (clip) clip.forEach(([x,z],i)=>{
    const [u,v]=clip[(i+1)%clip.length];
    const count=Math.ceil(Math.hypot(u-x,v-z)*n*2)+1;
    for(let k=0;k<=count;k++){
      const a=Math.floor((x+.5+(u-x)*k/count)*n), b=Math.floor((z+.5+(v-z)*k/count)*n);
      for(let y=b-1;y<=b+1;y++) for(let j=a-1;j<=a+1;j++) edge.add(y*n+j);
    }
  });
  let low=Infinity,high=-Infinity;
  const panels=[];
  for(let r=0;r<grid;r++)for(let col=0;col<grid;col++){
    const cx=(col+.5)/grid-.5, cz=(r+.5)/grid-.5;
    const faces=[],walls=new Map();
    const key=p=>Math.round(p[0]*1e7)+','+Math.round(p[1]*1e7);
    for(let j=r*16;j<(r+1)*16;j++)for(let i=col*16;i<(col+1)*16;i++){
      const x=i/n-.5,z=j/n-.5, box=rect(x,z,1/n);
      const polys=!clip ? [[box]] : edge.has(j*n+i) ? pc.intersection([clip],[box]) :
        ptInRing(x+.5/n,z+.5/n,clip) ? [[box]] : [];
      for(const [ring] of polys){
        const outline=ring.length>4 || key(ring[0])===key(ring.at(-1)) ? ring.slice(0,-1):ring;
        if(outline.length<3)continue;
        const points=outline.map(([a,b])=>{
          const y=height(a,b);
          low=Math.min(low,y);high=Math.max(high,y);
          return [a,b,y];
        });
        const triangles=polys[0][0]===box ? [[0,1,2],[0,2,3]]:
          T.ShapeUtils.triangulateShape(outline.map(t=>new T.Vector2(...t)),[]);
        for(const [a,b,c] of triangles)faces.push([points[a],points[c],points[b]]);
        points.forEach((p,k)=>{
          const q=points[(k+1)%points.length], a=key(p),b=key(q);
          const id=a<b?a+'|'+b:b+'|'+a;
          if(!walls.delete(id))walls.set(id,[p,q]);
        });
      }
    }
    if(faces.length)panels.push({cx,cz,faces,walls});
  }
  if(!panels.length)throw Error('選區內沒有可用的地表。');
  const bottom=low-.057;
  const pos=[],tint=[],anchor=[],uv=[];
  function vertex(p,y,c,k) {
    pos.push(p[0],y-bottom,p[1]); tint.push(...c); uv.push(.5+p[0],.5-p[1]);
    anchor.push(cx,cz,k,0);
  }
  let cx,cz;
  for(const panel of panels){
    ({cx,cz}=panel);
    for(const face of panel.faces) {
      for(const p of face)vertex(p,p[2],[1,1,1],0);
      for(const p of face.toReversed())vertex(p,bottom,ink,-1);
    }
    for(const [a,b] of panel.walls.values()){
      function strip(a0,b0,a1,b1,c){
        vertex(a,a0,c,-1);vertex(a,a1,c,-1);vertex(b,b1,c,-1);
        vertex(a,a0,c,-1);vertex(b,b1,c,-1);vertex(b,b0,c,-1);
      }
      strip(bottom,bottom,bottom+.012,bottom+.012,ink);
      strip(bottom+.012,bottom+.012,bottom+.015,bottom+.015,brass);
      strip(bottom+.015,bottom+.015,a[2],b[2],sand);
    }
  }
  const geo=new T.BufferGeometry();
  for(const [name,values,d] of [['position',pos,3],['color',tint,3],['aAnchor',anchor,4],['uv',uv,2]])
    geo.setAttribute(name,new T.Float32BufferAttribute(values,d));
  geo.computeVertexNormals();
  return {geo,bottom,top:high-bottom,height,panels:panels.length};
}

function architecture({bldGeo,blds,half},land) {
  const geo=new T.BufferGeometry(), a=bldGeo.attributes;
  const width=2*half;
  const palette=['#426c70','#517f7b','#ba5840','#c78257','#e5c998','#779591','#ebd4a6'].map(color);
  const records=blds.map((b,i)=>{
    const pts=b.rings[0];
    let x=0,z=0;
    for(const p of pts){x+=p[0];z-=p[1];}
    x/=pts.length*width; z/=pts.length*width;
    return {x,z,base:land.height(x,z)-land.bottom,seed:hash(i),roof:palette[Math.floor(hash(i*37)*palette.length)],
      wall:color(b.h>70?'#a2c1ba':i%7===0?'#d59a6e':'#fff0d5'), landmark:!!b.lm};
  });
  // 屋頂加蓋、設備跟隨母建物。依 aBid 綁定整棟，避免分離牆面和屋頂。
  for(let i=0;i<blds.length;i++){
    let parent=i;
    for(let depth=0;depth<8 && records[blds[parent]?.on];depth++)parent=blds[parent].on;
    records[i]=records[parent];
  }
  const n=a.position.count;
  const pos=new Float32Array(n*3), tint=new Float32Array(n*3), anchor=new Float32Array(n*4);
  let top=land.top;
  for(let i=0;i<n;i++){
    const rec=records[a.aBid.getX(i)];
    const x=a.position.getX(i)*1000/width, z=a.position.getZ(i)*1000/width;
    const y=a.position.getY(i)*1000/width-land.bottom;
    pos.set([x,y,z],3*i); top=Math.max(top,y);
    if(!rec){
      anchor.set([x,z,.5,.4],4*i);tint.set(sand,i*3);continue;
    }
    const {base,seed,roof,wall,landmark}=rec;
    anchor.set([rec.x,rec.z,1+base,seed],4*i);
    const c=a.normal.getY(i)>.6 ? roof:wall;
    const ao=.73+.27*Math.min(1,Math.max(0,y-base)*width/9);
    for(let j=0;j<3;j++){
      const original=a.aColor.array[i*3+j];
      tint[i*3+j]=landmark && original>=0 && original<.99 ? .78*original+.22*c[j] : c[j]*ao;
    }
  }
  geo.setIndex(bldGeo.index.clone());
  geo.setAttribute('normal',a.normal.clone());
  geo.setAttribute('position',new T.BufferAttribute(pos,3));
  geo.setAttribute('color',new T.BufferAttribute(tint,3));
  geo.setAttribute('aAnchor',new T.BufferAttribute(anchor,4));
  const tallest=blds.reduce((best,b,i)=>b.h>(blds[best]?.h||0)?i:best,0);
  return {geo,top,subject:records[tallest]};
}

// 所有段落在頭尾的位移與速度皆為零。投影深度與可見材質共用變換。
const motion=`
  attribute vec4 aAnchor;
  uniform float uPhase, uLeaf, uSize;
  uniform int uAct;
  varying vec3 paperPoint;
  varying vec4 paperAnchor;
  const float PI9=3.14159265;
  mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
  float wave(float delay){
    float t=clamp((uPhase-delay)/(1.-delay),0.,1.);
    float s=sin(PI9*t);
    return s*s;
  }
  void pose(inout vec3 p,inout vec3 n){
    paperPoint=p; paperAnchor=aAnchor;
    vec2 center=aAnchor.xy;
    vec2 tile=(clamp(floor((center+.5)*6.),vec2(0.),vec2(5.))+.5)/6.-.5;
    float radius=length(tile), seed=aAnchor.w;
    float building=step(.9,aAnchor.z);
    float k=wave(0.);
    float phase=wave(.02+.23*(tile.x+.5));
    if(uAct==0){
      float breath=wave(.45*length(center));
      p.y+=building*max(0.,p.y-aAnchor.z+1.)*breath*1.26;
      p.xz*=1.+.067*k;
    }else if(uAct==1){
      float h=wave(.29*seed+.12*(center.x+.5))*smoothstep(.22,.7,seed);
      p.y+=building*h*(.028+.205*seed);
      p.xz+=building*.022*h*vec2(sin(seed*30.+uPhase*6.),cos(seed*50.+uPhase*5.));
    }else if(uAct==2){
      p.xz+=tile*.16*k;
      p.y+=phase*(.04+.26*(.5+.5*cos(tile.x*17.+tile.y*11.)));
    }else if(uAct==3){
      // 地形、印刷地圖、建築三層垂直分離。
      p.y+=k*(uLeaf*.168+step(.2,aAnchor.z)*.38);
    }else if(uAct==4){
      // 在同一條摺線上同步兩側頁緣。奇偶頁的旋轉方向相反。
      float s=mod(floor((tile.x+.5)*6.),2.)*2.-1.;
      float pressK=smoothstep(0.,.63,k);
      float a=smoothstep(.26,1.,k)*1.13*s;
      // 先把厚剖面壓成紙，再摺。頂面摺線不隨地形高差分離。
      float y0=p.y;
      p.y=mix(y0,.002+building*max(0.,y0-aAnchor.z+1.)*.24,pressK);
      mat2 m=turn(a);
      float x0=p.x;
      vec2 local=m*vec2(x0-tile.x,p.y);
      p.xy=local+vec2(tile.x*cos(a),.011*pressK+abs(sin(a))/12.);
      if(aAnchor.z<0.)p.y-=pressK*.002;
      n.xy=m*n.xy;
    }else{
      float t=wave(.48*radius);
      float sign9=step(0.,tile.x*tile.y)*2.-1.;
      float yaw=t*(.63+sign9*.47);
      mat2 m=turn(yaw);
      p.xz=m*(p.xz-tile)+turn(.75*t)*tile*(1.+.56*t);
      p.y+=t*(.075+.25*(.5+.5*sin(32.*tile.x-9.*tile.y)));
      n.xz=m*n.xz;
    }
  }
`;
function paperMaterial(clock,texture,leaf=false,depth=false) {
  const mat=depth ? new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}) :
    new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  mat.customProgramCacheKey=()=>[!!texture,leaf,depth].join();
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,clock,{uLeaf:{value:+leaf},uInk:{value:texture}});
    s.vertexShader=motion+s.vertexShader.replace('#include <begin_vertex>',
      'vec3 transformed=position; vec3 unused=vec3(0.); pose(transformed,unused);')
      .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nvec3 dummy=position; pose(dummy,objectNormal);');
    if(depth)return;
    s.fragmentShader='varying vec3 paperPoint; varying vec4 paperAnchor; uniform sampler2D uInk; uniform float uSize, uLeaf, uPhase; uniform int uAct;\n'+
      s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      ${texture ? `
        if(paperAnchor.z==0.){
          diffuseColor.rgb=texture2D(uInk,vec2(.5+paperPoint.x,.5-paperPoint.z)).rgb;
          if(uAct==3 && uLeaf<.5){
            vec3 relief=mix(vec3(.055,.20,.22),vec3(.57,.71,.49),smoothstep(.04,.27,paperPoint.y));
            diffuseColor.rgb=mix(diffuseColor.rgb,relief,smoothstep(0.,.33,sin(uPhase*3.14159265)));
          }
          float contours=abs(fract(paperPoint.y*95.)-.5);
          diffuseColor.rgb*=.8+.2*smoothstep(0.,.09,contours);
        }else if(uAct==4){
          float folded=smoothstep(.0,.75,sin(uPhase*3.14159265));
          vec3 back=texture2D(uInk,vec2(.5+paperPoint.x,.5-paperPoint.z)).rgb;
          diffuseColor.rgb=mix(diffuseColor.rgb,back*.72,folded);
        }else if(paperPoint.y>.015){
          diffuseColor.rgb*=.79+.2*smoothstep(.0,.12,fract(paperPoint.y*116.));
        }
      ` : `
        float h=(paperPoint.y-paperAnchor.z+1.)*uSize;
        float story=h/4.;
        float mask=1.-smoothstep(.18,.48,fwidth(story));
        float strip=smoothstep(.1,.23,fract(story))*(1.-smoothstep(.69,.83,fract(story)));
        float grid=fract((paperPoint.x+paperPoint.z)*uSize/4.8);
        float glass=mask*strip*smoothstep(.04,.14,grid)*(1.-smoothstep(.88,1.,grid))*step(2.,h);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.046,.131,.14),glass*.73);
      `}
      `);
  };
  return mat;
}

export function createStage(canvas,input) {
  const map=printMap(input,input.half*2), land=paperTerrain(input), town=architecture(input,land);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:true});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,14);
  const clock={uPhase:{value:0},uAct:{value:0},uSize:{value:input.half*2}};
  const group=new T.Group();
  scene.add(group);
  function sheet(geo,texture,leaf=false){
    const obj=new T.Mesh(geo,paperMaterial(clock,texture,leaf));
    obj.customDepthMaterial=paperMaterial(clock,texture,leaf,true);
    obj.castShadow=obj.receiveShadow=true;
    obj.frustumCulled=false;
    group.add(obj);
    return obj;
  }
  sheet(land.geo,map);
  const print=sheet(land.geo,map,true);
  sheet(town.geo,null);
  const sky=new T.HemisphereLight(0xfffcf9,0xa9b3c8,1.65);
  const key=new T.DirectionalLight(0xfff2de,2.06);
  key.position.set(-2.1,3,-1.35);
  key.castShadow=true;
  key.shadow.mapSize.set(1536,1536); key.shadow.radius=2.25;
  Object.assign(key.shadow.camera,{left:-1.35,right:1.35,top:1.35,bottom:-1.35,near:.1,far:7});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias=-.00018; key.shadow.normalBias=.001;
  const floor=new T.Mesh(new T.PlaneGeometry(16,16),new T.MeshLambertMaterial({color:0xe3dbce}));
  floor.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 desk;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ndesk=position.xy;');
    shader.fragmentShader='varying vec2 desk;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float edge=smoothstep(.15,1.75,length(desk+vec2(.24,.25)));
      float shade=1.-smoothstep(.0,.16,length(max(abs(desk)-.43,vec2(0.))));
      diffuseColor.rgb=mix(vec3(.76,.748,.72),vec3(.39,.42,.445),edge)*(1.-.21*shade);
    `);
  };
  floor.rotation.x=-Math.PI/2; floor.position.y=-.005; floor.receiveShadow=true;
  scene.add(sky,key,floor);
  const scale=Math.max(1,(town.top+.45)/.99);
  function render(id,phase,az=318,tilt=32){
    const act=acts.findIndex(a=>a[0]===id);
    if(act<0 || !Number.isFinite(phase))throw Error('無效的動畫段落');
    const t=clock.uPhase.value=T.MathUtils.clamp(phase,0,1);
    clock.uAct.value=act;
    const k=Math.sin(t*Math.PI)**2;
    print.visible=id==='layers' && k>.006;
    // 只取印刷頁的上表面，避免下方複製第二座厚底。
    if(print.visible&&!print.geometry.userData.page){
      const g=land.geo.clone(), flags=g.attributes.aAnchor, ids=[];
      for(let i=0;i<flags.count;i++)if(flags.getZ(i)===0) ids.push(i);
      g.setIndex(ids);g.userData.page=true;print.geometry=g;
    }
    const a=T.MathUtils.degToRad(az+9*Math.sin(t*2*Math.PI));
    const el=T.MathUtils.degToRad(tilt+3*k);
    const aspect=canvas.width/canvas.height;
    const gap=[.06,.125,.18,.19,.055,.18][act]*k;
    const pull=town.subject ? (act===0 ? .66 : act===1 ? .88 : 0)*k : 0;
    const x=(town.subject?.x||0)*pull, z=(town.subject?.z||0)*pull;
    const y=town.top*.39+gap-(act===4 ? .10*k : 0)+pull*(act===0 ? .12 : -.035);
    const span=(Math.max(1.19*scale,1.61/aspect)+[.09,.10,.21,.34,-.17,.56][act]*k)*(1.-.61*pull);
    camera.left=-(camera.right=span*aspect/2);
    camera.bottom=-(camera.top=span/2);
    camera.position.set(x+4*Math.cos(el)*Math.sin(a),y+4*Math.sin(el),z-4*Math.cos(el)*Math.cos(a));
    camera.lookAt(x,y,z); camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  return {render,resize:(w,h)=>renderer.setSize(w,h,false), stats:{panels:land.panels,buildings:input.blds.length,top:town.top},
    dispose(){
      for(const o of [...group.children,floor]){
        o.geometry.dispose();o.material.dispose();o.customDepthMaterial?.dispose();
      }
      map.dispose(); key.shadow.dispose(); renderer.dispose(); renderer.forceContextLoss();
    }};
}
