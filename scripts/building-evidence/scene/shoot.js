import {resolveConflict} from '../scripts/building-evidence/scene/conflict.js';
// Same scene, same clock and camera. Rebuild just the entire building batch.
window.__evidence={summary:()=>{
  const d=window.__diorama;
  d.setFloat(false); d.setTraffic(false); d.setTime(.37,true);
  controls.autoRotate=false;
  controls.minDistance=.005;
  renderer.setPixelRatio(1);
  renderer.setSize(400,300,false);
  camera.aspect=4/3;
  const gl=renderer.getContext(), info=renderer.info;
  const stats=g=>({vertices:g.attributes.position.count,bytes:Object.values(g.attributes)
    .reduce((s,a)=>s+a.array.byteLength,g.index.array.byteLength)});
  const reserved=(x,y)=>placePlan?.covers(x,y);
  const live={meta,buildings:blds,features:feats};
  const updated=stitch(live,reserved);
  const assemble=({buildings:list})=>{
    const g=buildingGeometry(list,surf,feats);
    const picker=new BuildingPicker(list,40);
    markFrontages(g,pois,picker,list,ruralFinishes(list,genPack?.cover,water));
    wallFrames(g,list,picker);
    if(!g.attributes.position.array.every(Number.isFinite)) throw Error('Nonfinite vertex');
    return g;
  };
  const start=performance.now();
  const pair=[bldGeo,assemble(updated)];
  const assemblyMs=performance.now()-start;
  let trialPair;
  function bounds(g,i){
    const {position,aBid}=g.attributes;
    let low=Infinity,high=-Infinity;
    for(let j=0;j<aBid.count;j++) if(aBid.getX(j)===i){
      const z=position.getY(j)*1000;
      low=Math.min(low,z); high=Math.max(high,z);
    }
    if(!(high>low)) throw Error('Missing solid '+i);
    return [low,high];
  }
  function describe(edit,graphs){
    const {index:original,id,from,base}=edit;
    const index=blds.indexOf(sceneRefs.get(original)),parent=blds[index].on;
    const z=graphs[0].userData.roofZ[index];
    const range=bounds(graphs[0],index);
    if(id!==blds[parent].id || z!==graphs[1].userData.roofZ[index] ||
      String(range)!==String(bounds(graphs[1],index))) throw Error('Changed attachment '+original);
    const leak=centreOf(cuts.difference(from,base).sort((a,b)=>areaOf(b)-areaOf(a))[0]);
    const [x,y]=centreOf(from);
    const radius=Math.max(...from[0].map(([a,b])=>Math.hypot(a-x,b-y)));
    const az=Math.atan2(leak[0]-x,leak[1]-y)*180/Math.PI;
    return {original,index,id,parent,z,range,x,y,az,leak,radius,tanks:edit.tanks.length};
  }
  const active=selection.bundle.edits.map(e=>describe(e,pair));
  let conflict;
  if(probe){
    const n=blds.indexOf(neighbour);
    if(n<0 || neighbour.id!==probe.other.id) throw Error('Missing neighbour');
    const pending=trial(updated,reserved);
    const j=blds.indexOf(sceneRefs.get(probe.edit.index));
    const wall=[bounds(pair[1],n)[0],pair[1].userData.roofZ[n]-(neighbour.low?.low??0)];
    const solution=resolveConflict(probe.edit,neighbour,bounds(pair[1],j),wall);
    pending.buildings[j]={...pending.buildings[j],rings:solution.rings};
    trialPair=[pair[1],assemble(pending)];
    const item=describe(probe.edit,trialPair);
    const other=bounds(pair[1],n);
    conflict={...item,other,wall,n,otherId:neighbour.id,src:neighbour.src,...solution};
  }
  function draw(g,omit){
    buildings.geometry=g;
    const saved=g.index;
    if(omit!==undefined){
      // Diagnostic cutaway only. Suppress the single obstructing shell.
      g.setIndex(new THREE.BufferAttribute(saved.array.filter(i=>g.attributes.aBid.getX(i)!==omit),1));
    }
    try {
      info.autoReset=false; info.reset();
      const t=performance.now();
      renderer.shadowMap.needsUpdate=true;
      key.shadow.needsUpdate=true;
      window.__expose=true;
      renderMain();
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
      const ms=performance.now()-t;
      if(gl.isContextLost()||gl.getError()) throw Error('WebGL failure');
      const {calls,triangles}=info.render;
      if(!calls||!triangles) throw Error('Empty render');
      return {ms,calls,triangles,geometries:info.memory.geometries,heap:performance.memory?.usedJSHeapSize,
        image:canvas.toDataURL('image/png')};
    } finally {
      g.setIndex(saved); buildings.geometry=bldGeo;
      window.__expose=false; info.autoReset=true;
    }
  }
  window.__sceneShot=(kind,i)=>{
    const test=kind.startsWith('trial')||kind==='section';
    const {x,y,z,az,radius,leak}=test?conflict:active[i];
    const poses={roof:[az,86,Math.max(31,3.7*radius),x,y,z],
      angle:[az+180,45,Math.max(155,8*radius),x,y,z],
      reverse:[az,45,Math.max(155,8*radius),x,y,z],
      detail:[az,89.9,16,...leak,z],
      far:[145,34,3730,0,0,groundM(0,0)-125],
      trialTop:[az,89.9,29,...leak,z],trialAngle:[az+180,45,68,x,y,z],
      section:[az,86,20,...leak,z]};
    const [a,e,r,u,v,w]=poses[kind];
    camera.near=Math.min(.02,r*.000035);
    camera.updateProjectionMatrix();
    d.setCamera(a,e,r*.001,[u*.001,w*.001*model.scale.y,-v*.001]);
    dirty=true; window.__still=false; frame(performance.now()); window.__still=true;
    if(buildings.geometry!==pair[0]) throw Error('Unexpected live rebuild');
    return {camera:d.camera(),images:(test?trialPair:pair).map(g=>draw(g,kind==='section'?conflict.n:undefined))};
  };
  window.__still=true;
  return {active,conflict,assemblyMs,metrics:pair.map(stats),objects:blds.length,sceneNodes:model.children.length,
    pitchSkips:window.__pitchSkips??[],gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||7937)};
}};
