// Injected only in the isolated viewer, after the complete city has initialized.
// Use the actual settled object references. Never replan against a stale index.
import {centroid as roofCentre,polyArea as roofArea} from './gen/geom.js';
import pcRoof from 'polygon-clipping';

function setupRoofStudy(){
  const demo=window.parent.__roofDemo;
  if(!demo || roofReview.key!==demo.key)throw Error('Wrong review');
  const rows=roofReview.indices.map(i=>{
    const before=blds[i], after=roofReview.buildings[i], host=blds[before.on];
    const overhang=pcRoof.difference(before.rings,host.rings).sort((a,b)=>roofArea(b)-roofArea(a))[0];
    const [x,y]=roofCentre(before.rings),[u,v]=roofCentre(overhang);
    const az=Math.atan2(u-x,v-y)*180/Math.PI;
    const radius=Math.max(...before.rings[0].map(([a,b])=>Math.hypot(a-x,b-y)));
    return {i,before,after,host,x,y,u,v,az,radius,removed:roofArea(before.rings)-roofArea(after.rings)};
  });
  const chosen=rows.findIndex(r=>r.host.id===demo.host);
  if(chosen<0 || rows.length!==demo.count)throw Error('Missing approval');
  const original=bldGeo;
  const corrected=buildingGeometry(roofReview.buildings,surf,feats);
  // Picker ignores attachments. Reuse the exact same host index and colour plan.
  markFrontages(corrected,pois,picker2D,roofReview.buildings,finishes);
  wallFrames(corrected,roofReview.buildings,picker2D);
  if(study)arcadeFrames(corrected,streetPlan,P_PROJ,roofReview.buildings);
  paintDistrict(corrected,roofReview.buildings,districtPaint);
  if(!corrected.attributes.position.array.every(Number.isFinite) ||
      !corrected.userData.roofZ.every((z,i)=>z===original.userData.roofZ[i]) ||
      !Object.keys(original.attributes).every(k=>original.attributes[k].itemSize===corrected.attributes[k]?.itemSize))
    throw Error('Unstable roof geometry');
  let enabled=false;
  const d=window.__diorama;
  function change(on){
    if(typeof on!=='boolean' || bldGeo!==(enabled?corrected:original) || buildings.geometry!==bldGeo ||
        rows.some(r=>blds[r.i]!== (enabled?r.after:r.before) || blds[r.before.on]!==r.host))
      throw Error('Scene changed');
    if(on===enabled)return enabled;
    for(const row of rows)blds[row.i]=on?row.after:row.before;
    buildings.geometry=bldGeo=on?corrected:original;
    // Drop all old sheet-metal instances. The next app frame rebuilds them
    // from the chosen rings with the standard viewer's distance budgets.
    streetParts?.dispose();
    streetParts=null;
    enabled=on;
    dirty=true;
    key.shadow.needsUpdate=true;
    renderer.shadowMap.needsUpdate=true;
    wakeFrame();
    return enabled;
  }
  function focus(view,index=chosen){
    const {x,y,u,v,az,i,radius}=rows[index];
    const z=original.userData.roofZ[i];
    const poses={block:[az+180,47,Math.max(140,radius*8),x,y],
      roof:[az,80,Math.max(29,radius*4.4),x,y],edge:[az,66,Math.max(14,radius*1.5),u,v]};
    const [a,e,r,cx,cy]=poses[view];
    d.setCamera(a,e,r*.001,[cx*.001,z*.001*model.scale.y,-cy*.001]);
    dirty=true;wakeFrame();
  }
  const css=document.createElement('style');
  css.textContent='body > :not(#c):not(#gate){display:none!important}';
  document.head.append(css);
  // A sleeping viewer can retain a pending drag delta. Don't let changing
  // versions restart that motion in this comparison-only viewer.
  controls.enableDamping=false;
  controls.autoRotate=false;
  controls.minDistance=.006;
  d.setFloat(false);
  d.setTraffic(false);
  d.setTime(.37,true);
  focus('roof');
  window.__roofStudy={change,focus,chosen,enabled:()=>enabled,
    rows:rows.map(r=>({id:r.host.id,removed:r.removed})),
    vertices:[original,corrected].map(g=>g.attributes.position.count)};
}
setupRoofStudy();
