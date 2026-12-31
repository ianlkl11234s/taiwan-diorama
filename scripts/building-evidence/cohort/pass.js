// Injected into the private Vite bundle only. Reuse the real city material,
// WebGL context and daylight between equal-size frames. No animation or post FX.
import {link as bindRoof} from '../scripts/building-evidence/support/link.js';
import {refine} from '../scripts/building-evidence/refine.js';
import cuts from 'polygon-clipping';
import {centroid as centreOf,polyArea as areaOf} from './gen/geom.js';

window.__evidence={summary:()=>true};
window.__prepareFrame=async(bundle,current)=>{
  const started=performance.now();
  if(!window.__still){
    window.__diorama.setFloat(false);
    window.__diorama.setTraffic(false);
    window.__diorama.setTime(.37,true);
    window.__still=true;
    renderer.setPixelRatio(1);
    renderer.setSize(384,288,false);
    renderer.setRenderTarget(null);
    renderer.info.autoReset=true;
  }
  window.__release?.();
  window.__pitchSkips=[];
  // WORKER_PACK
  if(meta.size_m!==1400) throw Error('Unexpected lab extent');
  const links=bundle.edits.map(e=>bindRoof({meta,buildings:blds,features:feats},{...bundle,edits:[e]},current));
  // SETTLE
  const next=blds.slice(), active=[], held=[];
  for(const [k,edit] of bundle.edits.entries()){
    try{
      const [{index,rings}]=links[k]({meta,buildings:blds,features:feats},(x,y)=>placePlan?.covers(x,y));
      if(next[index]!==blds[index]) throw Error('Duplicate target');
      next[index]={...blds[index],rings};
      active.push({original:edit.index,index,parent:blds[index].on,id:edit.id});
    }catch(err){
      if(!/^(Replaced attachment|Unverified correction)/.test(err.message)) throw err;
      held.push({original:edit.index,id:edit.id,reason:err.message});
    }
  }
  const metrics=[];
  function assemble(list) {
    const t=performance.now();
    const geo=buildingGeometry(list,surf,feats);
    const picker=new BuildingPicker(list,40);
    markFrontages(geo,pois,picker,list,ruralFinishes(list,genPack?.cover,water));
    wallFrames(geo,list,picker);
    if(!geo.attributes.position.array.every(Number.isFinite)) throw Error('Nonfinite geometry');
    metrics.push({vertices:geo.attributes.position.count,ms:performance.now()-t,
      bytes:Object.values(geo.attributes).reduce((n,a)=>n+a.array.byteLength,geo.index?.array.byteLength||0)});
    return geo;
  }
  const pair=[assemble(blds),assemble(next)];
  for(const {index,parent,id} of active){
    if(next[parent].id!==id || pair[0].userData.roofZ[index]!==pair[1].userData.roofZ[index] ||
      pair.some(g=>!g.attributes.aBid.array.includes(index))) throw Error('Lost roof '+index);
  }
  const pass=new THREE.Scene();
  pass.background=scene.background?.isColor?scene.background.clone():new THREE.Color(0xeeeae1);
  pass.environment=scene.environment;
  pass.environmentIntensity=scene.environmentIntensity;
  pass.environmentRotation.copy(scene.environmentRotation);
  for(const l of [hemi,key,rim,fill]){
    const copy=l.clone();
    if(copy.castShadow) copy.shadow.needsUpdate=true;
    pass.add(copy);
  }
  const mesh=new THREE.Mesh(pair[0],buildings.material);
  mesh.castShadow=mesh.receiveShadow=true;
  pass.add(mesh);
  const cam=camera.clone();
  cam.aspect=4/3;
  cam.near=.0005;
  cam.updateProjectionMatrix();
  const gl=renderer.getContext();
  const orig=[canyonMap.value,groundUniforms.uLights.value];
  canyonMap.value=canyonTexture(blds,half);
  groundUniforms.uLights.value=streetLightTexture(roads,half,1536,LAB.night>0);
  window.__release=()=>{
    for(const g of pair) g.dispose();
    for(const child of pass.children) child.shadow?.dispose();
    canyonMap.value.dispose();
    groundUniforms.uLights.value.dispose();
    [canyonMap.value,groundUniforms.uLights.value]=orig;
    groundTex.dispose();
    swell?.dispose();
    window.__release=null;
    window.__shot=null;
  };
  window.__shot=(original,detail=false)=>{
    const {index}=active.find(e=>e.original===original);
    const {from,base}=bundle.edits.find(e=>e.index===original);
    const leak=centreOf(cuts.difference(from,base).sort((a,b)=>areaOf(b)-areaOf(a))[0]);
    const [x,y]=centreOf(from), z=pair[0].userData.roofZ[index];
    const radius=Math.max(...from[0].map(([a,b])=>Math.hypot(a-x,b-y)));
    const az=Math.atan2(leak[0]-x,leak[1]-y);
    const views=detail?{detail:[89.9,13,...leak]}:{
      top:[82,Math.max(32,4*radius),x,y],
      angle:[45,Math.max(95,7*radius),x,y],
      far:[32,Math.max(620,10*radius),x,y]};
    const shots={};
    for(const [name,[e,d,a,b]] of Object.entries(views)){
      const rad=e*Math.PI/180;
      cam.position.set(a+d*Math.cos(rad)*Math.sin(az),z+d*Math.sin(rad),-b-d*Math.cos(rad)*Math.cos(az)).multiplyScalar(.001);
      cam.lookAt(a*.001,z*.001,-b*.001);
      shots[name]={camera:[az*180/Math.PI,e,d,a,b,z],images:pair.map(g=>{
        mesh.geometry=g;
        renderer.info.reset();
        const t=performance.now();
        renderer.shadowMap.needsUpdate=true;
        for(const l of pass.children) if(l.shadow) l.shadow.needsUpdate=true;
        renderer.render(pass,cam);
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
        const ms=performance.now()-t;
        if(gl.isContextLost()||gl.getError()) throw Error('WebGL failure');
        const {calls,triangles}=renderer.info.render;
        if(!calls||!triangles) throw Error('Empty pass');
        return {ms,calls,triangles,image:canvas.toDataURL('image/png')};
      })};
    }
    return shots;
  };
  return {active,held,metrics,objects:blds.length,prepareMs:performance.now()-started,
    gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||7937),
    pitchSkips:window.__pitchSkips};
};
