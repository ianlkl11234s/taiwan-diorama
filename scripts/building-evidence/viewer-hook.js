import { refine } from '../scripts/building-evidence/refine.js';
const evidenceStart = performance.now();
const changes = qParams.get('variant') === 'after' ? refine(blds, {
  info: streetPlan?.info, ground: groundM, half, tanks: feats.tanks,
  landscape: genPack?.landscape, landuse, only: qParams.get('only'),
  reserved: (x,y)=>placePlan?.covers(x,y), project: P_PROJ,
}) : [];
const evidenceMs = performance.now() - evidenceStart;
window.__evidence = {
  summary: () => ({
    changes, evidenceMs, loadMs: performance.now(), objects: blds.length,
    vertices: bldGeo.attributes.position.count,
    bytes: Object.values(bldGeo.attributes).reduce((n,a)=>n+a.array.byteLength, bldGeo.index?.array.byteLength||0),
    gpu: renderer.getContext().getParameter(renderer.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || 7937)
  }),
  async capture([az,el,distance]) {
    const d = window.__diorama, gl=renderer.getContext();
    d.setFloat(false); d.setTraffic(false); d.setTime(.37,true);
    controls.autoRotate=false;
    d.setCamera(az,el,distance*KS,[0,groundM(0,0)*.001+(distance>5?-.10:.05)*KS,0]);
    controls.update(); await new Promise(r=>requestAnimationFrame(r));
    const info=renderer.info, sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
    renderMain(); sync();
    const frames=[];
    info.autoReset=false;
    try {
      for(let n=0;n<1;n++) {
        info.reset();
        const t=performance.now();
        renderMain(); sync();
        frames.push(performance.now()-t);
      }
      if(gl.isContextLost() || gl.getError()) throw Error('WebGL error');
      return {camera:d.camera(),frames,calls:info.render.calls,triangles:info.render.triangles,
        gpuMB:gpuMemoryMB(),geometries:info.memory.geometries,heap:performance.memory?.usedJSHeapSize,
        image:canvas.toDataURL('image/png')};
    } finally {info.autoReset=true;}
  }
};
