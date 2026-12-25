// 樹冠高度取自資料包。樹形與葉色是示意，林型資料未覆蓋時依地貌選形。
import * as THREE from 'three';
import { coverAt } from './gen/worldcover.js';
import { S, sampleE } from './geometry.js';
import { Grid, bbox, distSeg, inPoly } from './gen/geom.js';

const up = new THREE.Vector3(0,1,0);
const random = n => {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

// 用三角扇封頂，交錯的環面構成側枝輪廓。局部 y=0 是第一層枝葉，y=1 是樹梢。
function crown(kind, far) {
  const pine = kind === 1;
  const rings = far ? [[0.21,1],[0.64,pine ? 0.53 : 0.84]]
    : pine ? [[0.08,1],[0.40,0.48],[0.34,0.84],[0.64,0.34],[0.59,0.62]]
    : [[0.08,0.68],[0.37,1],[0.71,0.87],[0.90,0.53]];
  const count = far ? 4 : 6;
  const positions = [0,0,0], colors = [0.44,0.52,0.50], indices = [];
  rings.forEach(([y,r], j) => {
    for (let i=0;i<count;i++) {
      const a = (i + j*0.29)*Math.PI*2/count;
      const d = r * (0.85+0.25*random(i*61+j*173+41));
      const tone = 0.57 + y*0.62 + 0.17*random(i*197+j);
      positions.push(d*Math.cos(a)+0.11*y, y+0.10*(random(i*91+j)-0.5), d*Math.sin(a));
      colors.push(tone*(0.89+0.17*y),tone,tone*(1.04-0.19*y));
      const u = 1+j*count+i, v = 1+j*count+(i+1)%count;
      if (!j) indices.push(0,u,v);
      else indices.push(u-count,u,v, u-count,v,v-count);
      if (j===rings.length-1) indices.push(u,1+rings.length*count,v);
    }
  });
  positions.push(0.13,1,0.06);
  colors.push(1.33,1.27,1.02);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function clearIndex(paths) {
  const grid = new Grid(40);
  for (const {pts,width} of paths) {
    for (let i=0;i<pts.length;i++) {
      const a = pts[i], b = pts[i+1] || a, r = width/2+0.8;
      grid.insert([Math.min(a[0],b[0])-r,Math.min(a[1],b[1])-r,Math.max(a[0],b[0])+r,Math.max(a[1],b[1])+r],{a,b,r});
    }
  }
  return grid;
}

export function plantingSites({trees,surf,ground,landuse,base,types,clearings=[],farm,cleared,cover}) {
  const {half,N,E,WL,seaLevel} = surf;
  const land = new Grid(80), paths = clearIndex(clearings), occupied = new Grid(10);
  for (const polygon of landuse) if (polygon.k) land.insert(bbox(polygon.rings),polygon);
  const sites = [];
  const pixel = (image,x,y) => 4*(Math.floor((0.5+y/(2*half))*image.width)*image.width+Math.floor((0.5+x/(2*half))*image.width));
  outer: for (let i=0;i<trees.length;i+=3) {
    const x=trees[i], y=trees[i+1], height=trees[i+2];
    if (!(height>0) || Math.max(Math.abs(x),Math.abs(y))>=half) continue;
    const g = sampleE(E,half,N,x,y);
    const wx=Math.round((x+half)*N/(2*half)), wy=Math.round((half-y)*N/(2*half));
    if ((seaLevel!==null && g<=seaLevel) || Number.isFinite(WL[wy*(N+1)+wx])) continue;
    const p=pixel(ground,x,-y);
    if (ground.data[p]>64 || ground.data[p+2]>80 || ground.data[p+3]>64) continue;
    const f=farm && pixel(farm,x,y);
    if (farm && (farm.data[f+2]>65 || farm.data[f+3]>64)) continue;
    const box=[x,y,x,y];
    if (cleared) for (const rings of cleared.query(box)) if (inPoly(x,y,rings)) continue outer;
    if (clearings.length) for (const {a,b,r} of paths.query(box)) {
      if (distSeg(x,y,...a,...b)<r) continue outer;
    }
    let use;
    for (const l of land.query(box)) if (inPoly(x,y,l.rings)) { use=l.k; break; }
    const seed=Math.imul(Math.round(x*10),3541)^Math.imul(Math.round(y*10),9173);
    const u=random(seed), v=random(seed+17), alt=g+base;
    const type=types?.[i/3];
    const coast=seaLevel!==null && alt<10;
    const shrub=type===5 || use==='scrub' || (coast && height<4.5);
    const observed=coverAt(cover,x,y);
    if(!type && !use && (observed===80 || observed===60) && height<5)continue;
    const forest=type || use==='forest' || use==='wood' || (!use && observed===10) || alt>650;
    const pine=type ? type===2 || (type===3 && u<0.46) : forest && alt>1150 && u<Math.min(0.9,(alt-950)/1300);
    const slender=pine || type===4 || (coast && height>7 && use!=='park');
    const field=use==='farmland' || use==='orchard' || (farm && farm.data[f]>50);
    const h=shrub ? Math.min(height,3.8) : use==='orchard' ? Math.min(height,5.5) : height;
    // 林地只用既有樹點，略放寬相鄰冠層的重疊與色調關聯；遠看不會碎成一粒粒孤樹。
    // 這不是補點，故不會把資料沒有覆蓋的地方誤畫成森林。
    const canopyPatch = 0.5 + 0.30*Math.sin(x/91 + Math.sin(y/73)*1.7)
      + 0.20*Math.cos(y/39 + x/55 + g/21);
    // Mature stands share broader lower branches. Retain source heights,
    // stem spacing, trail openings and the same instance budget.
    const mature = forest && !field && !shrub ? Math.min(1, Math.max(0,(h-5)/9)) : 0;
    const radius=Math.min(7.8,(1.15+h*0.34)*(0.88+v*0.26)) *
      (slender ? 0.64 : use==='park' ? 1.18 : forest ? 1.22+0.06*canopyPatch : field ? 1 : 0.86);
    const clearance=radius*(forest ? 0.40 : 0.64);
    for (const other of occupied.query([x-clearance,y-clearance,x+clearance,y+clearance])) {
      if ((other.x-x)**2+(other.y-y)**2 < (other.clearance+clearance)**2) continue outer;
    }
    occupied.insert([x-clearance,y-clearance,x+clearance,y+clearance],{x,y,clearance});
    const trunk=h*(shrub ? 0.06 : pine ? 0.17 : forest ? 0.21+0.12*u : 0.33+0.12*u);
    const tone=0.89+0.24*v+0.12*Math.sin(x/69+Math.sin(y/45))+(field ? 0.10 : 0);
    // 同一林班以低頻色帶收斂；仍保留每棵樹的測高與類型差異。
    const canopyTone = forest ? tone * (0.88 + 0.20*canopyPatch) : tone;
    // Use the neighbouring canopy samples to taper the outer edge of a stand.
    // A missing cover cell is neutral; a mapped clearing limits crown spread.
    let spread=1 + mature*(pine ? .44 : .12)*(.35+.65*canopyPatch);
    // The 7-of-9 filter leaves a neutral strip between different classes.
    // Look two samples out, so a coherent opening can actually be seen.
    if(mature && cover && (observed===10 || (!observed && (type || use==='forest' || use==='wood')))){
      const c=Math.floor((x+cover.half)/cover.step), r=Math.floor((cover.half-y)/cover.step);
      let openings=0;
      for(const j of [c>=2?-2:0,c+2<cover.n?2:0,-2*cover.n,2*cover.n]){
        const neighbour=cover.samples[r*cover.n+c+j];
        if(neighbour && neighbour!==10)openings++;
      }
      spread=1+(spread-1)*Math.max(0,1-openings*.5);
    }
    sites.push({x,y,g,h,radius:radius*spread,trunk,kind:pine?1:0,angle:u*6.28,aspect:0.76+0.27*random(seed+5),
      color:new THREE.Color(canopyTone*(pine?0.64:0.81+0.39*u),canopyTone*(pine?0.80:1),canopyTone*(coast?1.05:0.67+v*0.35))});
  }
  return sites;
}

export function vegetation(options, leaf, bark, lowPower) {
  const group = new THREE.Group(), sites=plantingSites(options);
  group.name='vegetation';
  const m=new THREE.Matrix4(), q=new THREE.Quaternion(), p=new THREE.Vector3(), sc=new THREE.Vector3();
  function batch(geo,material,n,name) {
    const mesh=new THREE.InstancedMesh(geo,material,n);
    mesh.name=name;
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
    return mesh;
  }
  function put(mesh,i,x,y,z,w,h,d,angle,color) {
    q.setFromAxisAngle(up,angle);
    mesh.setMatrixAt(i,m.compose(p.set(x*S,y*S,-z*S),q,sc.set(w*S,h*S,d*S)));
    if (color) mesh.setColorAt(i,color);
  }
  const crowns=[];
  for (const kind of [0,1]) {
    const rows=sites.filter(t=>t.kind===kind);
    if (!rows.length) continue;
    const far=crown(kind,true), mid=crown(kind,false);
    const mesh=batch(far,leaf,rows.length,kind?'conifers':'broadleaf');
    rows.forEach(({x,y,g,h,trunk,radius,angle,aspect,color},i)=>
      put(mesh,i,x,g+trunk,y,radius,h-trunk,radius*aspect,angle,color));
    crowns.push({mesh,far,mid});
  }
  const stems=batch(new THREE.CylinderGeometry(0.62,1,1,4,1,true),bark,sites.length,'trunks');
  sites.forEach(({x,y,g,h,trunk,radius,angle},i)=>{
    const r=Math.min(0.55,radius*0.10), length=trunk+0.18*h+0.45;
    put(stems,i,x,g-0.45+length/2,y,r,length,r,angle);
  });
  const cap=Math.min(sites.length,lowPower?240:540);
  let tips, limbs, needles, lastCell;
  const local=new Grid(70);
  for (const t of sites) local.insert([t.x,t.y,t.x,t.y],t);
  function update(distance,target) {
    const near=distance<0.68 && cap>0;
    const middle=distance < (lowPower?1.6:2.3) && sites.length<(lowPower?15000:30000);
    for (const {mesh,far,mid} of crowns) mesh.geometry=middle?mid:far;
    if (tips) tips.visible=limbs.visible=near;
    if (needles) needles.visible=near && !middle;
    if (!near) return;
    const x=Math.round(target.x/S/24)*24, y=-Math.round(target.z/S/24)*24;
    const cell=x+'/'+y;
    if (cell===lastCell) return;
    lastCell=cell;
    if (!tips) {
      tips=batch(crown(0,false),leaf,cap*3,'leaf-clusters');
      limbs=batch(new THREE.CylinderGeometry(0.38,1,1,4,1,true),bark,cap*3,'branches');
      tips.castShadow=limbs.castShadow=false;
    }
    const nearby=[...local.query([x-200,y-200,x+200,y+200])];
    const rows=nearby.filter(t=>!t.kind);
    const d=t=>(t.x-x)**2+(t.y-y)**2;
    // 密林維持遠景低面數，鏡頭周圍另補分層針葉，避免全山同時切成精細樹冠。
    if (!middle) {
      if (!needles) {
        needles=batch(crown(1,false),leaf,cap,'needle-layers');
        needles.castShadow=false;
      }
      const conifers=nearby.filter(t=>t.kind).sort((a,b)=>d(a)-d(b)).slice(0,cap);
      conifers.forEach(({x,y,g,h,trunk,radius,angle,aspect,color},i)=>
        put(needles,i,x,g+trunk,y,radius*1.22,h-trunk,radius*aspect*1.22,angle,color));
      needles.count=conifers.length;
      needles.instanceMatrix.needsUpdate=true;
      if (needles.instanceColor) needles.instanceColor.needsUpdate=true;
      needles.boundingSphere=null;
    }
    rows.sort((a,b)=>d(a)-d(b));
    let n=0;
    const delta = new THREE.Vector3();
    for (const t of rows.slice(0,cap)) for (let j=0;j<3;j++) {
      const a=t.angle+j*2.094, r=t.radius, h=t.h-t.trunk;
      const dx=0.63*r*Math.cos(a), dy=0.63*r*Math.sin(a), rise=h*(0.27+j*0.135);
      const g=t.g+t.trunk;
      put(tips,n,t.x+dx,g+rise-0.17*h,t.y+dy,0.63*r,h*0.57,0.56*r,a,t.color);
      delta.set(dx,rise+0.09*h,-dy);
      const length=delta.length();
      q.setFromUnitVectors(up,delta.normalize());
      p.set(t.x+dx/2,g-0.09*h+delta.y*length/2,-t.y-dy/2).multiplyScalar(S);
      limbs.setMatrixAt(n++,m.compose(p,q,sc.set(r*0.055,length,r*0.055).multiplyScalar(S)));
    }
    for (const mesh of [tips,limbs]) {
      mesh.count=n;
      mesh.instanceMatrix.needsUpdate=true;
      mesh.boundingSphere=null;
    }
    if (tips.instanceColor) tips.instanceColor.needsUpdate=true;
  }
  function dispose() {
    const geometries=new Set(crowns.flatMap(c=>[c.mid,c.far]));
    for (const mesh of group.children) {
      geometries.add(mesh.geometry);
      mesh.dispose();
    }
    for (const geometry of geometries) geometry.dispose();
  }
  // 與地面 AO 共用紋理，避免為每棵樹新增半透明陰影面。
  function shade(data) {
    const {half,step,N,M} = options.surf;
    for (const {x,y,radius} of sites) {
      const u=(x+half)/step, v=(y+half)/step, r=Math.max(1.1,1.32*radius/step);
      for (let i=Math.max(0,Math.ceil(v-r));i<=Math.min(N,v+r);i++) {
        for (let j=Math.max(0,Math.ceil(u-r));j<=Math.min(N,u+r);j++) {
          const a = 1-((i-v)**2+(j-u)**2)/(r*r);
          if (a>0) data[i*M+j] *= 1-0.46*a*a;
        }
      }
    }
  }
  group.userData={update,dispose,shade,sites,count:sites.length};
  return group;
}

// 只在高差足夠的坡頂布置薄霧。頂點在相機空間展開，靠近鏡頭自動淡出。
export function ridgeMist(surf, ring, night, clock) {
  const {N,E,half,step} = surf;
  const picks=[];
  let low=Infinity, high=-Infinity;
  const stride=Math.max(4,Math.ceil(75/step));
  for (let i=stride;i<N-stride;i+=stride) for (let j=stride;j<N-stride;j+=stride) {
    const x=j*step-half, y=half-i*step;
    if (ring && !inPoly(x,y,[ring])) continue;
    const z=E[i*(N+1)+j];
    low=Math.min(low,z); high=Math.max(high,z);
    const relief=2*z-Math.min(
      sampleE(E,half,N,x-90,y)+sampleE(E,half,N,x+90,y),
      sampleE(E,half,N,x,y-90)+sampleE(E,half,N,x,y+90));
    if (relief>9) picks.push({x,y,z,relief});
  }
  if (high-low < 75) return null;
  const ridge=picks.filter(p=>p.z>low+0.48*(high-low)).sort((a,b)=>b.relief-a.relief).slice(0,32);
  if (!ridge.length) return null;
  const mat=new THREE.ShaderMaterial({
    uniforms:{clock,night},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float clock;
      varying vec2 xy;
      varying float fade;
      void main(){
        vec4 p=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
        float seed=instanceMatrix[3].x*43.;
        xy=uv;
        fade=smoothstep(0.16,0.55,-p.z);
        p.xy+=position.xy*vec2(0.44+0.12*sin(seed),0.085+0.023*cos(seed));
        p.x+=0.048*sin(seed+clock*0.08);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform float night,clock;
      varying vec2 xy;
      varying float fade;
      void main(){
        vec2 q=xy*2.-1.;
        q.y+=0.14*sin(q.x*6.+clock*0.12)+0.09*cos(q.x*11.-clock*0.08);
        float opacity=0.19*fade*pow(max(0.,1.-dot(q,q)),2.);
        gl_FragColor=vec4(mix(vec3(0.89,0.96,0.99),vec3(0.08,0.13,0.2),night),opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mist=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),mat,ridge.length);
  const m=new THREE.Matrix4();
  ridge.forEach(({x,y,z},i)=>mist.setMatrixAt(i,m.makeTranslation(x*S,(z+28+random(i)*22)*S,-y*S)));
  mist.name='ridge-mist';
  mist.renderOrder=5;
  return mist;
}
