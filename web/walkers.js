// 行人只沿圖資中的平緩人行路徑行走。距離以公尺累計，折返時不跳接另一條路。
import * as THREE from 'three';
import { snowRule } from './snow.js';
import { S, surfaceHeight, pointInPoly } from './geometry.js';
import { Grid, bbox, distSeg, mulberry32 } from './gen/geom.js';
import { ptInRing } from './shape-utils.js';

export function walkingRoutes(roads, surf, picker, water, clipRing, limit) {
  const obstacles = new Grid(48), paths = [];
  for (const {rings} of water) obstacles.insert(bbox(rings), {rings});
  for (const road of roads) {
    if (road.b) continue;
    if (road.c === 'footway' || road.c === 'pedestrian') paths.push(road.pts);
    else if (road.w >= 4) {
      for (let j=1; j<road.pts.length; j++) {
        const a = road.pts[j-1], b = road.pts[j], w = road.w/2;
        obstacles.insert([Math.min(a[0],b[0])-w, Math.min(a[1],b[1])-w,
          Math.max(a[0],b[0])+w, Math.max(a[1],b[1])+w], {a,b,w});
      }
    }
  }
  const routes = [];
  const safe = (x,y) => {
    if (Math.max(Math.abs(x),Math.abs(y)) >= surf.half-1 || (clipRing && !ptInRing(x,y,clipRing))) return false;
    if (picker.pick(x,y,0) >= 0) return false;
    for (const o of obstacles.query([x,y,x,y])) {
      if (o.rings ? pointInPoly(x,y,o.rings) : distSeg(x,y,...o.a,...o.b) < o.w) return false;
    }
    return true;
  };
  paths.sort((a,b) => Math.hypot(...a[0]) - Math.hypot(...b[0]));
  let budget = limit * 120;
  for (const pts of paths) {
    let run = [];
    const finish = () => {
      if (run.length && run.at(-1).d >= 12 && routes.length < limit) routes.push(run);
      run = [];
    };
    for (let i=1; i<pts.length && budget>0; i++) {
      const [x,y] = pts[i-1], dx = pts[i][0]-x, dy = pts[i][1]-y;
      const n = Math.ceil(Math.hypot(dx,dy)/1.5);
      if (!n) continue;
      for (let j=i===1 ? 0 : 1; j<=n && budget>0; j++,budget--) {
        const u=x+dx*j/n, v=y+dy*j/n, h=surfaceHeight(surf,u,v);
        if (!safe(u,v) || h <= (surf.seaLevel ?? -Infinity)) { finish(); continue; }
        const prev=run.at(-1), step=prev ? Math.hypot(u-prev.x,v-prev.y) : 0;
        if (prev && Math.abs(h-prev.h) > 0.16*step) finish();
        run.push({x:u,y:v,h,d:run.length ? prev.d+step : 0});
      }
    }
    finish();
    if (routes.length >= limit || budget<=0) break;
  }
  return routes;
}

export function streetWalkers(roads, surf, picker, water, clipRing, lowPower) {
  const routes = walkingRoutes(roads,surf,picker,water,clipRing,lowPower ? 48 : 130);
  const rand = mulberry32(1863), people = [], group = new THREE.Group();
  group.name = 'streetWalkers';
  for (const route of routes) {
    const length = route.at(-1).d, count = Math.min(7, Math.ceil(length/18));
    const start = rand(), speed = 0.85+rand()*0.6;
    // 同行者保持間距、一起折返，組與組之間保留較長空檔。
    for (let i=0; i<count; i++) {
      const phase = (start + (i + rand()*0.32)/count)*2*length;
      const pace = speed*(0.92+rand()*0.16);
      people.push({route,length,speed:pace,phase});
      if (rand()<0.42) people.push({route,length,speed:pace,phase:phase+1.1+rand()*0.65});
    }
  }
  if (!people.length) return group;
  const body = new THREE.InstancedMesh(new THREE.CylinderGeometry(.32,.21,1.33,6),
    new THREE.MeshLambertMaterial(),people.length);
  const head = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.245),
    new THREE.MeshLambertMaterial({color:0x493c36}),people.length);
  for (const part of [body,head]) snowRule(part.material,'NO_SNOW');
  const palette = [0x455469,0xf1e5ce,0xb36a43,0x526a60,0xc99644,0x374052];
  people.forEach((p,i) => body.setColorAt(i,new THREE.Color(palette[Math.floor(rand()*palette.length)])));
  body.frustumCulled=head.frustumCulled=false;
  group.add(body,head);
  const mat=new THREE.Matrix4().makeScale(S,S,S);
  group.userData.update = (t,loop=false) => {
    people.forEach(({route,length,speed,phase},i) => {
      // In a film loop each pedestrian covers a bounded out-and-back walk.
      const span=loop?Math.min(length,speed*24):length;
      const pace=loop?2*span*Math.max(1,Math.round(24*speed/span))/48:speed;
      const d = (length-span)*phase/(2*length+2) + Math.abs((t*pace+phase)%(span*2)-span);
      let lo=0, hi=route.length-1;
      while (hi-lo>1) { const m=(lo+hi)>>1; if (route[m].d<d) lo=m; else hi=m; }
      const a=route[lo], b=route[hi], f=(d-a.d)/(b.d-a.d);
      const x=(a.x+(b.x-a.x)*f)*S, y=-(a.y+(b.y-a.y)*f)*S, h=a.h+(b.h-a.h)*f;
      body.setMatrixAt(i,mat.setPosition(x,(h+.665)*S,y));
      head.setMatrixAt(i,mat.setPosition(x,(h+1.51)*S,y));
    });
    body.instanceMatrix.needsUpdate=head.instanceMatrix.needsUpdate=true;
  };
  group.userData.update(0);
  return group;
}
