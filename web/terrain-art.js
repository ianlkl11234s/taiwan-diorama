// 取樣單位為公尺。只在建立 Mesh 時轉為 Three 的公里座標。
import * as THREE from 'three';
import pc from 'polygon-clipping';
import { ringSignedArea, ptInRing } from './shape-utils.js';

export const editions = { contour:'等高紙雕', wood:'木雕', acrylic:'半透壓克力', strata:'地質分層', float:'懸浮地景', puzzle:'拼圖標本' };
const swatches = {
  contour: [0x244d54,0x507d72,0x92aa84,0xd3c893,0xf3e8ca],
  wood: [0x784226,0xc38348,0xe6b77e,0xffda9a],
  acrylic: [0x429eab,0x75d2cc,0xb4f0ea,0xe1fff7],
  strata: [0x3e3d46,0x91523c,0xd28553,0xe6cc96,0x657874,0xabb485],
  float: [0x35314e,0x59647c,0x7faca3,0xe7b079,0xf9dfad],
  puzzle: [0x245961,0x649486,0xb2bc87,0xf0d48e],
};
const rectangle = h => [[-h,-h],[h,-h],[h,h],[-h,h]];

// 在每個三角形內線性插值，共用邊只產生一個交點。補上正值的邊界段，
// 即使山脊橫跨圖幅也能閉合。以包含深度區分孔洞和孔中的孤島。
function contour(grid, t) {
  const {n, nodes, h} = grid, graph = new Map(), points = new Map();
  function edge(a,b) {
    if (a>b) [a,b]=[b,a];
    const id = a*nodes.length+b;
    if (!points.has(id)) {
      const p=nodes[a], q=nodes[b], k=(t-p.z)/(q.z-p.z);
      points.set(id, [p.x+(q.x-p.x)*k, p.y+(q.y-p.y)*k]);
    }
    return id;
  }
  function line(a,b) {
    if (!graph.has(a)) graph.set(a,[]);
    if (!graph.has(b)) graph.set(b,[]);
    graph.get(a).push(b); graph.get(b).push(a);
  }
  function tri(a,b,c) {
    const x=nodes[a].z>t, y=nodes[b].z>t, z=nodes[c].z>t;
    if (x===y && y===z) return;
    if (x===y) line(edge(a,c),edge(b,c));
    else line(edge(a,b),y===z ? edge(a,c) : edge(b,c));
  }
  function boundary(a,b) {
    const x=nodes[a].z>t, y=nodes[b].z>t;
    if (!x&&!y) return;
    points.set(~a,[nodes[a].x,nodes[a].y]); points.set(~b,[nodes[b].x,nodes[b].y]);
    line(x ? ~a : edge(a,b), y ? ~b : edge(a,b));
  }
  for (let y=0;y<n-1;y++) {
    for (let x=0;x<n-1;x++) {
      const a=y*n+x;
      tri(a,a+1,a+n+1); tri(a,a+n+1,a+n);
    }
    const k=n*(n-1)+y;
    boundary(y,y+1); boundary(k,k+1);
    boundary(y*n,(y+1)*n); boundary((y+1)*n-1,(y+2)*n-1);
  }
  const rings=[];
  for (const start of graph.keys()) {
    let prev=null, at=start;
    const ring=[];
    do {
      ring.push(points.get(at));
      const [a,b]=graph.get(at);
      graph.delete(at);
      [prev,at]=[at,prev===a ? b : a];
    } while (at!==start);
    const area=Math.abs(ringSignedArea(ring));
    if (area > h*h*.000015) rings.push({ring,area});
  }
  rings.sort((a,b)=>b.area-a.area);
  const polygons=[];
  for (const [i,r] of rings.entries()) {
    let p=i-1;
    while (p>=0 && !ptInRing(...r.ring[0],rings[p].ring)) p--;
    if (p<0 || rings[p].hole) {
      r.poly=[r.ring]; polygons.push(r.poly);
    } else {
      r.hole=true; rings[p].poly.push(r.ring);
    }
  }
  return polygons;
}

export function sliceLand(h, height, clip, n=97, count=14) {
  const nodes=[];
  let min=Infinity, max=-Infinity;
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const x=h*(2*i/(n-1)-1), y=h*(2*j/(n-1)-1), z=height(x,y);
    if (!Number.isFinite(z)) throw Error('缺少地形高程');
    nodes.push({x,y,z});
    if (!clip || ptInRing(x,y,clip)) { min=Math.min(min,z); max=Math.max(max,z); }
  }
  if (!Number.isFinite(min)) throw Error('範圍太小，無法切片');
  const outline=[clip || rectangle(h)], layers=[[outline]];
  // 平地不放大高程雜訊，保留單一標本底板。
  count = Math.min(count, Math.max(1, Math.floor((max-min)/1.5)));
  const step=(max-min)/count;
  for (let i=1;i<count;i++) {
    const parts=contour({h,n,nodes},min+i*step-1e-7);
    layers.push(clip && parts.length ? pc.intersection(parts,outline) : parts);
  }
  return {h,min,max,step,layers};
}

// 四片共享同一條榫接曲線。先切圓榫，再與等高面求交。
function puzzle(h) {
  const tab=(x,y)=>[Array.from({length:32},(_,i)=>[h*(x+.115*Math.cos(i*Math.PI/16)),h*(y+.115*Math.sin(i*Math.PI/16))])];
  const whole=[rectangle(h)], left=pc.difference(pc.union([[[-h,-h],[0,-h],[0,h],[-h,h]]],tab(.055,.5)),tab(-.055,-.5));
  const bottom=pc.difference(pc.union([[[-h,-h],[h,-h],[h,0],[-h,0]]],tab(-.5,.055)),tab(.5,-.055));
  return [bottom,pc.difference(whole,bottom)].flatMap(row=>[left,pc.difference(whole,left)].map(col=>pc.intersection(row,col)));
}

function slab(polys, depth) {
  const pos=[];
  for (const poly of polys) {
    const rings=poly.map((ring,i)=>{
      let r=ring.slice();
      if (r[0][0]===r.at(-1)[0] && r[0][1]===r.at(-1)[1]) r.pop();
      if ((ringSignedArea(r)>0)!==(i===0)) r.reverse();
      return r.map(([x,y])=>new THREE.Vector2(x*.001,y*.001));
    });
    const faces=THREE.ShapeUtils.triangulateShape(rings[0],rings.slice(1)), pts=rings.flat();
    const put=(p,y)=>pos.push(p.x,y,-p.y);
    for (const [a,b,c] of faces) {
      put(pts[a],depth); put(pts[b],depth); put(pts[c],depth);
      put(pts[c],0); put(pts[b],0); put(pts[a],0);
    }
    for (const ring of rings) ring.forEach((a,i)=>{
      const b=ring[(i+1)%ring.length];
      put(a,0);put(b,0);put(b,depth); put(a,0);put(b,depth);put(a,depth);
    });
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.computeVertexNormals();
  return g;
}

function finish(id,k,w) {
  const ramp=swatches[id], index=k*(ramp.length-1), i=Math.floor(index);
  const color=new THREE.Color(ramp[i]).lerp(new THREE.Color(ramp[Math.min(i+1,ramp.length-1)]),index-i);
  const clear=id==='acrylic';
  const mat=new THREE.MeshStandardMaterial({color, roughness:clear ? .16 : .78, metalness:clear ? .08 : 0,
    transparent:clear, opacity:clear ? .52 : 1, depthWrite:!clear, side:THREE.FrontSide});
  // 物件空間木紋。橫切面與立面接續，避免貼圖跟著鏡頭滑動。
  mat.onBeforeCompile=shader=>{
    shader.uniforms.blockWidth={value:w};
    shader.vertexShader='varying vec3 samplePos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsamplePos=position;');
    shader.fragmentShader='varying vec3 samplePos; uniform float blockWidth;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 p=samplePos/blockWidth;
      float sideShade=abs(dot(normalize(vNormal),normalize(viewMatrix[1].xyz)));
      diffuseColor.rgb*=mix(0.71,1.,sideShade);
      ${id==='wood' ? `float grain=length(vec2(p.z+.72+.018*sin(p.x*12.),.19*p.x+p.y))*385.;
        diffuseColor.rgb*=.94+.095*sin(grain)+.055*sin(2.4*grain);` : ''}
      ${clear ? 'diffuseColor.a=mix(.88,.48,sideShade);' : ''}
    `);
  };
  mat.customProgramCacheKey=()=>id;
  return mat;
}

export function specimen(data,id,spread=0) {
  const {layers,h,max,min}=data, w=h*.002, root=new THREE.Group();
  const masks=id==='puzzle'?puzzle(h):null;
  const dz=Math.max(.03,Math.min(.32,(max-min)/(2*h)*1.25+.075))*w/layers.length;
  const gap=spread*(id==='float' ? .82 : .42)*w/layers.length;
  const add=(g,m,x,y,z)=>{
    const mesh=new THREE.Mesh(g,m);
    mesh.position.set(x,y,z); mesh.castShadow=id!=='acrylic'; mesh.receiveShadow=true;
    mesh.renderOrder=id==='acrylic' ? root.children.length : 0;
    root.add(mesh);
  };
  const outline=layers[0];
  // 胡桃底托與黃銅嵌線。地質色帶僅為示意，不推論地層年代。
  const base=new THREE.MeshStandardMaterial({color:0x52362a,roughness:.65});
  const brass=new THREE.MeshStandardMaterial({color:0xd9a75a,metalness:.52,roughness:.36});
  add(slab(outline,.03*w),base,0,0,0);
  add(slab(outline,.004*w),brass,0,.03*w,0);
  layers.forEach((polys,i)=>{
    if (!polys.length) return;
    const mat=finish(id,i/Math.max(1,layers.length-1),w);
    const y=.034*w+i*(dz+gap)+(id==='float' ? .085*w : 0);
    if (!masks) add(slab(polys,dz*.98),mat,0,y,0);
    else masks.forEach((mask,j)=>{
      const part=pc.intersection(polys,mask), offset=(.007+.06*spread)*w;
      if (part.length) add(slab(part,dz*.98),mat,j%2?offset:-offset,y,j<2?offset:-offset);
    });
  });
  return root;
}
