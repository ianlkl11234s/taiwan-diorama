import { throughRoutes, routePath, passage, exitBuffer } from './city-motion.js';
// Display consists. Each carriage follows its own two bogie positions on the way.
import * as THREE from 'three';
import { snowRule } from './snow.js';
import { S } from './geometry.js';

const cars = {
  THSR:[24.5,3.36,3.58,0xe67931], TRA:[19.5,2.86,3.55,0x3586b4],
  WENHU:[10.3,2.48,2.81,0x518bbc], LRT:[8,2.47,2.91,0x83b638], MRT:[17.5,3.08,3.52,0x4481a1],
};
const white=0xf4f3ee, glass=0x203748, steel=0x6d777e;

export function rollingStock({lines,stations,inside,picker}) {
  const group=new THREE.Group(), pieces=[], placed=[], views=[];
  group.scale.setScalar(S);
  // Loft rounded cab sections in metres. Keep the windscreen flush with the shell.
  const shells=[],panes=[], units=[];
  function cab(base,end,L,W,H,nose,long) {
    function vertex(t,k) {
      const r=k*Math.PI/8;
      const round=n=>Math.sign(n)*Math.abs(n)**.48;
      const taper=Math.sqrt(1-t*t*(long?.97:.5));
      const height=H*(.78-(long?.55:.22)*t*t*(3-2*t));
      return new THREE.Vector3(end*(L/2-nose+nose*t),.22+H*.13+height*(.5+.5*round(Math.cos(r))),
        W*.5*taper*round(Math.sin(r))).applyMatrix4(base);
    }
    const n=long?22:9;
    for(let j=0;j<n;j++) for(let k=0;k<16;k++) {
      const a=vertex(j/n,k),b=vertex(j/n,k+1),c=vertex((j+1)/n,k+1),d=vertex((j+1)/n,k);
      const face=(k<2||k>=14) && j>0 && j<n*(long?.43:.79)?panes:shells;
      for(const v of [a,b,c,a,c,d]) face.push(v.x,v.y,v.z);
      if(j===n-1) {
        const tip=vertex(1,0).lerp(vertex(1,8),.5);
        for(const v of [tip,d,c]) shells.push(v.x,v.y,v.z);
      }
    }
  }
  const edges=[];
  for(const line of lines) if(cars[line.sys] && !line.service) {
    edges.push({...line,id:line},{...line,id:line,pts:[...line.pts].reverse()});
  }
  const routes=throughRoutes(edges,inside,true);
  const moving=new Set(routes.flatMap(r=>r.chain.map(e=>e.id)));
  // Unconnected short sections remain static. Do not reset in the middle of a street.
  const priority=[...routes.sort((a,b)=>b.length-a.length),
    ...lines.filter(l=>cars[l.sys] && !l.service && !moving.has(l)).sort((a,b)=>b.length-a.length)];
  for (const line of priority) {
    if (placed.length>=6) break;
    const {sys,pts}=line, [L,W,H,stripe]=cars[sys], pitch=L+.43;
    const path=line.path || routePath(pts), length=path.length;
    const n=Math.min(sys==='THSR'?6:4,Math.floor((length-8)/pitch));
    if (n<2) continue;
    const at=path.at;
    for(const f of [.46,.19,.74,.06,.93]) {
      const start=(length-n*pitch)*f;
      const train=[];
      for(let i=0;i<n;i++) {
        const d=start+(i+.5)*pitch, p=at(d), q=at(d-L*.46), r=at(d+L*.46);
        if (!inside(p.x,-p.z,L*.55) || [p,q,r].some(v=>picker.pick(v.x,-v.z,0)>=0) ||
          p.distanceTo(q.clone().lerp(r,.5))>.42 ||
          placed.some(v=>v.distanceTo(p)<190) ||
          stations.some(s=>Math.hypot(s.x-p.x,s.y+p.z)<s.length*.5+L*.55)) break;
        const x=r.sub(q).normalize(), z=new THREE.Vector3(-x.z,0,x.x).normalize();
        train.push(new THREE.Matrix4().makeBasis(x,z.clone().cross(x),z).setPosition(p));
      }
      if(train.length!==n) continue;
      const position=at(start+n*pitch/2), ahead=at(start+n*pitch/2+2);
      placed.push(position);
      views.push({x:position.x,y:-position.z,z:position.y+H*.5,rail:true,train:true,length:n*pitch,
        angle:Math.atan2(position.z-ahead.z,ahead.x-position.x),label:({THSR:'高鐵',TRA:'台鐵',MRT:'捷運',WENHU:'文湖線',LRT:'輕軌'})[sys]+'列車',dist:n*pitch*.0018});
      let stop, nearest=Infinity;
      for(const s of stations) if(s.sys===sys) {
        for(let i=1;i<path.nodes.length;i++) {
          const a=path.nodes[i-1], b=path.nodes[i], dx=b.x-a.x,dz=b.z-a.z;
          const t=THREE.MathUtils.clamp(((s.x-a.x)*dx+(-s.y-a.z)*dz)/(dx*dx+dz*dz),0,1);
          const p=a.clone().lerp(b,t), delta=Math.hypot(p.x-s.x,p.z+s.y);
          if(delta<s.width+3 && delta<nearest && Math.abs(p.y-s.z)<3) {
            nearest=delta;
            stop=THREE.MathUtils.lerp(path.lengths[i-1],path.lengths[i],t);
          }
        }
      }
      const buffer=line.path && exitBuffer(path,inside,W/2+.2);
      const speed=({THSR:40,MRT:19,TRA:24,WENHU:16,LRT:11})[sys];
      const advance=buffer ? passage(path,n*pitch,speed,stop,start+n*pitch/2,buffer) : null;
      const unit={advance,path,n,pitch,L,buffer,carriages:[]};
      units.push(unit);
      train.forEach((base,i)=>{
        const car={first:pieces.length,base,skins:[]};
        unit.carriages.push(car);
        const end=i===0?-1:i===n-1?1:0, nose=end?(sys==='THSR'?6.5:sys==='LRT'?1.3:.7):0;
        const body=L-nose, center=-end*nose/2;
        function box(x,y,z,l,h,w,color) {
          const m=new THREE.Matrix4().makeTranslation(x,y+.22,z);
          pieces.push([m.scale(new THREE.Vector3(l,h,w)),color]);
        }
        box(center,H*.52,0,body,H*.78,W,white);
        box(center,H*.945,0,body-.12,H*.08,W*.89,0xcdd3d1);
        box(center,H*.13,0,body,.37,W*.77,steel);
        if(i<n-1) box(L*.5+.21,H*.49,0,.49,H*.7,W*.79,steel);
        if(sys!=='THSR') {
          for(const sign of [-1,1]) {
            const x=center+sign*body*.24;
            box(x,H*.995,0,body*.25,.17,W*.64,0xafb9bb);
            for(let k=-2;k<=2;k++) box(x+.2*k,H*.995+.093,0,.069,.028,W*.53,steel);
          }
        }
        for(const k of [-1,1]) {
          box(k*body*.32+center,.15,0,1.7,.33,W*.82,glass);
          box(center,H*.39,k*W*.501,body,.21,.035,stripe);
          const bays=Math.max(4,Math.floor(body/1.58)), step=(body-1.15)/bays;
          for(let j=0;j<bays;j++) {
            const u=center+(j-(bays-1)/2)*step, door=j===1||j===bays-2;
            if(door) box(u,H*.52,k*W*.503,step*.86,H*.74,.04,0xaeb9bb);
            box(u,H*.622,k*(W/2+.045),step*(door?.57:.88),H*.288,.052,glass);
          }
        }
        if(end) {
          cab(new THREE.Matrix4(),end,L,W,H,nose,sys==='THSR');
          for(const [array,color] of [[shells,white],[panes,glass]]) {
            const geo=new THREE.BufferGeometry();
            geo.setAttribute('position',new THREE.Float32BufferAttribute(array,3));
            array.length=0;
            geo.computeVertexNormals();
            const skin=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide,roughness:.4}));
            snowRule(skin.material,'SNOW_MOVING');
            skin.matrixAutoUpdate=false;
            skin.userData.moving=!!advance;
            car.skins.push(skin);
            group.add(skin);
          }
          const highSpeed=sys==='THSR';
          for(const k of [-1,1]) box(end*L/2,H*.24,k*W*(highSpeed?.045:.2),.06,.108,.12,i===0?0xffedbc:0xdc4d3a);
          if(!highSpeed) box(end*L/2,H*.555,0,.068,H*.236,W*.56,glass);
        }
        car.last=pieces.length;
      });
      break;
    }
  }
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.48}),pieces.length);
  pieces.forEach(([,color],i)=>mesh.setColorAt(i,new THREE.Color(color)));
  snowRule(mesh.material,'SNOW_MOVING');
  mesh.name='示意列車';
  mesh.userData.moving=true;
  mesh.receiveShadow=true;
  mesh.frustumCulled=false;
  if(pieces.length) group.add(mesh);
  const transform=new THREE.Matrix4(), hidden=new THREE.Matrix4().makeScale(0,0,0);
  function update(seconds,initial=false) {
    for (const unit of units) {
      const {advance,path,n,pitch,L,buffer,carriages}=unit;
      if(!initial && !advance) continue;
      const center=advance?.(seconds);
      for (let i=0;i<n;i++) {
        const car=carriages[i];
        const d=center+(i+.5-n/2)*pitch;
        const visible=!advance || (d>=-L/2-buffer && d<=path.length+L/2+buffer);
        if(visible && advance) path.pose(d,L*.4,car.base);
        for(let j=car.first;j<car.last;j++) mesh.setMatrixAt(j,visible?transform.multiplyMatrices(car.base,pieces[j][0]):hidden);
        for(const skin of car.skins) {
          skin.visible=visible;
          skin.matrix.copy(car.base);
          skin.matrixWorldNeedsUpdate=true;
        }
      }
    }
    mesh.instanceMatrix.needsUpdate=true;
  }
  update(0,true);
  return {group,trains:placed.length,views,update,moving:units.filter(u=>u.advance).length};
}
