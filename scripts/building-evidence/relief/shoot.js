import {groundPlan} from '../scripts/building-evidence/relief/ground.js';
import {focusLandmark,verifyFoot} from '../scripts/building-evidence/relief/landmarks.js';
window.__evidence={summary:()=>{
  if(clipRing || !meta.height.source.includes('20 m DTM')) throw Error('Unsupported surface');
  const site=window.parent.__reliefSite;
  const d=window.__diorama;
  d.setFloat(false);d.setTraffic(false);d.setTime(.37,true);
  controls.autoRotate=false;controls.minDistance=.005;
  renderer.setPixelRatio(1);renderer.setSize(400,300,false);camera.aspect=4/3;
  const gl=renderer.getContext(),info=renderer.info;
  const t0=performance.now(),idx=terrainGeo.index;
  const {terrain:plan,walls,hold,inspected}=site.batch
    ?groundPlan(surf,idx.array,grid,blds,(x,y)=>placePlan?.covers(x,y))
    :{terrain:{index:idx.array,surface:surf,edits:[]},walls:[],hold:[],inspected:0};
  const list=blds.slice(),indices=[idx,new THREE.BufferAttribute(plan.index,1)];
  for(const w of [...walls,...hold]) w.at=P_PROJ.inv(...w.after);
  for(const {bid,bottom} of walls) list[bid]={...blds[bid],evidenceBottom:bottom};
  const landmark=focusLandmark(list,site,half,feats,(x,y)=>placePlan?.covers(x,y));
  const planningMs=performance.now()-t0;
  const g=buildingGeometry(list,plan.surface,feats);
  const picker=new BuildingPicker(list,40);
  markFrontages(g,pois,picker,list,ruralFinishes(list,genPack?.cover,water));
  wallFrames(g,list,picker);
  const pair=[bldGeo,g],assemblyMs=performance.now()-t0-planningMs;
  const stats=(geo,k)=>{
    const {position,aBid}=geo.attributes;
    if(!position.array.every(Number.isFinite)) throw Error('Nonfinite geometry');
    const low=new Float64Array(list.length).fill(Infinity);
    for(let i=0;i<aBid.count;i++){
      const id=aBid.getX(i);
      low[id]=Math.min(low[id],position.getY(i)*1000);
    }
    for(const w of walls){
      if(Math.abs(low[w.bid]-(k?w.bottom:w.base))>.001) throw Error('Wrong foundation '+w.id);
    }
    if(!geo.userData.roofZ.every((z,i)=>z===bldGeo.userData.roofZ[i])) throw Error('Changed roof elevation');
    return {vertices:position.count,terrainTriangles:indices[k].count/3,
      bytes:Object.values(geo.attributes).reduce((s,a)=>s+a.array.byteLength,
        geo.index.array.byteLength+indices[k].array.byteLength)};
  };
  const metrics=pair.map(stats);
  if(landmark) verifyFoot(g,landmark,list[landmark.bid]);
  const anchor=walls.slice().sort((a,b)=>(b.base-b.after[2])-(a.base-a.after[2]))[0];
  const peak=plan.edits.slice().sort((a,b)=>Math.abs(b.before-b.after)-Math.abs(a.before-a.after))[0];
  const [x,y,z]=anchor?.after ?? (peak?[peak.x,peak.y,peak.after]:[0,0,groundM(0,0)]);
  const az=Math.atan2(groundM(x-5,y)-groundM(x+5,y),groundM(x,y-5)-groundM(x,y+5))*180/Math.PI;
  const centreZ=groundM(0,0);
  const vertical=meta.relief_m;
  if(landmark) for(const pose of Object.values(landmark.poses)) pose[5]+=groundM(pose[3],pose[4]);
  const poses={top:[az,72,195,x,y,z],angle:[az,45,255,x,y,z],
    far:[145,36,half*6.55,0,0,Math.min(centreZ*.48,vertical*.36)-45],detail:[az,18,42,x,y,z+.4],...landmark?.poses};
  // Check the seam from the outward normal. A downhill camera can
  // point straight through another house in a dense village.
  for(const w of walls){
    const [u,v,level]=w.after;
    const ring=list[w.bid].rings[0];
    const sign=Math.sign(ring.reduce((s,[a,b],i)=>s+a*ring[(i+1)%ring.length][1]-b*ring[(i+1)%ring.length][0],0));
    let best=Infinity,normal;
    ring.forEach(([a,b],i)=>{
      const [p,q]=ring[(i+1)%ring.length],dx=p-a,dy=q-b;
      const t=((u-a)*dx+(v-b)*dy)/(dx*dx+dy*dy);
      const error=Math.hypot(u-a-t*dx,v-b-t*dy);
      if(t>=0&&t<=1&&error<best){best=error;normal=Math.atan2(sign*dy,-sign*dx)*180/Math.PI;}
    });
    if(!Number.isFinite(normal)) throw Error('Missing contact edge');
    poses['wall-'+w.bid]=[normal,11,9,u,v,level+.35];
  }
  window.__reliefShot=(kind,override)=>{
    const pose=override??poses[kind];
    const [a,e,r,u,v,w]=pose;
    camera.near=Math.min(.02,r*.000035);camera.updateProjectionMatrix();
    d.setCamera(a,e,r*.001,[u*.001,w*.001*model.scale.y,-v*.001]);
    dirty=true;window.__still=false;frame(performance.now());window.__still=true;
    if(buildings.geometry!==bldGeo || terrain.geometry!==terrainGeo) throw Error('Scene changed');
    const images=pair.map((geo,k)=>{
      buildings.geometry=geo;terrainGeo.setIndex(indices[k]);
      try{
        info.autoReset=false;info.reset();
        const t=performance.now();
        renderer.shadowMap.needsUpdate=true;key.shadow.needsUpdate=true;
        window.__expose=true;renderMain();
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
        const ms=performance.now()-t;
        const {calls,triangles}=info.render;
        if(gl.isContextLost()||gl.getError()||!calls||!triangles) throw Error('WebGL failure');
        return {ms,calls,triangles,image:canvas.toDataURL('image/png')};
      } finally {
        terrainGeo.setIndex(idx);buildings.geometry=bldGeo;info.autoReset=true;window.__expose=false;
      }
    });
    return {pose,camera:d.camera(),images};
  };
  window.__still=true;
  return {walls,hold,inspected,metrics,planningMs,assemblyMs,edits:plan.edits,anchor:anchor?.id,landmark,
    objects:blds.length,source:meta.height.source,base:BASE,
    gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||7937)};
}};
