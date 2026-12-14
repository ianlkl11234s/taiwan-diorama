import * as THREE from 'three';

// 靜態人群用較細的 32 m 格；移動人群則把同一路線切成 24 m 的小包圍盒。
// 每條動線仍只送一次 ID 範圍，故不會改變頂點編號、時間、色票或暖光的 seed。
const STATIC_TILE=32, ROUTE_TILE=24, PADDING=2;
const tileKey=(x,z,size)=>`${Math.floor(x/size)}:${Math.floor(z/size)}`;

function addRouteBoxes(route) {
  const boxes=new Map();
  const point=new THREE.Vector3();
  const add=(p,q)=>{
    const key=tileKey(p.x,-p.y,ROUTE_TILE);
    let box=boxes.get(key);
    if(!box) boxes.set(key,box=new THREE.Box3());
    box.expandByPoint(point.set(p.x,p.h+1.37,-p.y));
    box.expandByPoint(point.set(q.x,q.h+1.37,-q.y));
  };
  for(let i=1;i<route.length;i++) add(route[i-1],route[i]);
  if(route.length===1) add(route[0],route[0]);
  return [...boxes.values()].map(box=>box.expandByScalar(PADDING));
}

export function crowdVisibility(geometry, capacity) {
  const index=new THREE.BufferAttribute(new Uint32Array(capacity),1).setUsage(THREE.DynamicDrawUsage);
  geometry.setIndex(index);
  const frustum=new THREE.Frustum(), matrix=new THREE.Matrix4(), previous=new THREE.Matrix4();
  const point=new THREE.Vector3();
  const padded=new THREE.Frustum(), bounds=new THREE.Box3(), delta=new THREE.Vector3();
  let expanded=false;
  let zones=[], changed=true, last={used:0,tested:0,visible:0,rewritten:false};
  function rebuild(count,routes,coords) {
    const staticTiles=new Map(), moving=[];
    let start=0;
    for(const {route,sections,offsets} of routes) {
      const size=sections*offsets.length,end=Math.min(count,start+size);
      if(start<end && route.length) moving.push({boxes:addRouteBoxes(route),ids:Uint32Array.from({length:end-start},(_,i)=>start+i),visible:false});
      start+=size;
    }
    for(let i=start;i<count;i++) {
      point.fromArray(coords,3*i);
      const key=tileKey(point.x,point.z,STATIC_TILE);
      let tile=staticTiles.get(key);
      if(!tile) staticTiles.set(key,tile={box:new THREE.Box3(),ids:[],visible:false});
      tile.box.expandByPoint(point);
      tile.ids.push(i);
    }
    const staticZones=[...staticTiles.values()];
    for(const zone of staticZones) {
      zone.box.expandByScalar(PADDING);
      zone.ids=Uint32Array.from(zone.ids);
    }
    // 大群眾放在前端，周邊路線進出畫面時只需更新短尾段。
    staticZones.sort((a,b)=>b.ids.length-a.ids.length);
    zones=[...staticZones,...moving];
    bounds.makeEmpty();
    for(const zone of zones) {
      if(zone.box) bounds.union(zone.box);
      else for(const box of zone.boxes) bounds.union(box);
    }
    last={used:0,tested:0,visible:0,rewritten:false};
    changed=true;
  }
  // 對每個裁切面，求新舊有向距離差在全區包圍盒內的最大值。
  // 最大值都不大於零，表示先前剔除的物件仍然在畫面外。
  function covered() {
    for(let i=0;i<6;i++) {
      const a=frustum.planes[i],b=padded.planes[i];
      delta.subVectors(a.normal,b.normal);
      const {min,max}=bounds;
      if(a.constant-b.constant + delta.x*(delta.x>0?max.x:min.x) +
        delta.y*(delta.y>0?max.y:min.y) + delta.z*(delta.z>0?max.z:min.z)>0) return false;
    }
    return true;
  }
  function update(camera,world,navigating=false) {
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(world);
    if(!changed && expanded===navigating && matrix.equals(previous)) return false;
    previous.copy(matrix);
    frustum.setFromProjectionMatrix(matrix);
    if(!changed && navigating && expanded && covered()) return false;
    expanded=navigating;
    if(navigating) {
      for(const plane of frustum.planes) plane.constant+=32;
      padded.copy(frustum);
    }
    let dirty=changed,tested=0,visible=0,used=0,from=changed ? 0 : Infinity;
    for(const zone of zones) {
      let isVisible=false;
      if(zone.boxes) {
        for(const box of zone.boxes) {
          tested++;
          if(frustum.intersectsBox(box)) { isVisible=true; break; }
        }
      } else {
        tested++;
        isVisible=frustum.intersectsBox(zone.box);
      }
      if(!dirty && isVisible!==zone.visible) { dirty=true; from=used; }
      zone.visible=isVisible;
      if(isVisible) {
        visible++;
        if(dirty) index.array.set(zone.ids,used);
        used+=zone.ids.length;
      }
    }
    if(!dirty) { last={used:last.used,tested,visible,rewritten:false}; return false; }
    geometry.setDrawRange(0,used);
    index.clearUpdateRanges();
    if(used>from) { index.addUpdateRange(from,used-from); index.needsUpdate=true; }
    changed=false;
    last={used,tested,visible,rewritten:true};
    return true;
  }
  return {rebuild,update,stats:()=>({zones:zones.length,...last})};
}
