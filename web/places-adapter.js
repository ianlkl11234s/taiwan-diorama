import * as THREE from 'three';
import { inRing } from './gen/geom.js';
import { planPlaces } from './places/spatial.js';
import { coversPoint } from './places/covers.js';
import labels from './places/labels.json' with { type:'json' };
import { newPlaces } from './places/catalog.js';
import { loadPlaces } from './places/index.js';
import { sampleE } from './geometry.js';

// Local x/east, y/north in metres. The scene uses x/east and z/south in km.
const bridges = { daxi:[344,-.262,10], bay:[406,-.8,17], arches:[344,.25,4],
  ladder:[281,-1.7,2], lover:[161,-1.735,10], bulowan:[196,1.98,0], penghu:[2450,.94,10], zhuwei:[182,-.664,7] };

// Authored lighthouse heights. The coastal layer puts its beam on these towers.
const beacons = { keelung:11, dongyin:14.2, qijin:15.2, qilai:13.4, xiyu:11, dongju:19.5 };

function bridgeAxis(p) {
  const [length,a,h] = bridges[p.id];
  return { u:Math.cos(a), v:Math.sin(a), r:length/2, h };
}

// Change only the viewer copy. Roof additions and tank records reference
// indices in the original building array, not stable feature identifiers.
export function replaceFootprints(plan, blds, feats) {
  const ids = new Map(), kept = [];
  for (const [i,b] of blds.entries()) {
    if (b.on !== undefined ? !ids.has(b.on) :
        b.rings?.[0]?.length && plan.some(p => p.omit(b.rings[0]))) continue;
    ids.set(i,kept.length);
    kept.push(b);
  }
  for (const b of kept) if (b.on !== undefined) b.on=ids.get(b.on);
  blds.length=0;
  for (const b of kept) blds.push(b);
  feats.tanks=(feats.tanks || []).filter(t=>ids.has(t[4]));
  for (const t of feats.tanks) t[4]=ids.get(t[4]);
  for (const p of plan) if (bridges[p.id]) {
    const {u,v,r}=bridgeAxis(p);
    feats.elevated=(feats.elevated || []).filter(e=>!e.pts.every(([x,y])=>
      Math.abs((x-p.x)*v-(y-p.y)*u)<18 && Math.abs((x-p.x)*u+(y-p.y)*v)<r+15));
  }
}

// Stations and car parks mapped as wholly below ground are not surface blocks.
// Match by overlap, since the building tiles hold their own copy of the outline.
export async function dropBuried(blds, feats, { project, half }) {
  const { default: rows } = await import('./gen/buried.json', { with:{ type:'json' } });
  const rings=rows.map(r=>r.map(([lon,lat])=>project(lon,lat)))
    .filter(r=>r.some(([x,y])=>Math.abs(x)<half*1.5 && Math.abs(y)<half*1.5));
  if (!rings.length) return 0;
  const n=blds.length;
  const area=r=>Math.abs(r.reduce((s,[x,y],i)=>{ const [u,v]=r[(i+1)%r.length]; return s+x*v-u*y; },0))/2;
  const same=(ring,r)=>{
    const near=ring.filter(([x,y])=>inRing(x,y,r) || r.some(([u,v],i)=>{
      const [a,b]=r[(i+1)%r.length], l=(a-u)**2+(b-v)**2, t=l?Math.max(0,Math.min(1,((x-u)*(a-u)+(y-v)*(b-v))/l)):0;
      return Math.hypot(x-u-t*(a-u),y-v-t*(b-v))<1.5;
    })).length;
    // Clipped at the model edge the block is only part of the outline, so allow a smaller area there.
    const edge=ring.some(([x,y])=>Math.max(Math.abs(x),Math.abs(y))>half-3);
    return near>=ring.length*.9 && area(ring)>area(r)*(edge?.05:.6);
  };
  replaceFootprints([{omit:ring=>rings.some(r=>same(ring,r))}],blds,feats);
  return n-blds.length;
}

// Build before suppressing any features. A missing optional chunk must leave
// the generated city intact. Never lower or fill cells classified as water.
export async function preparePlaces({project,half,surf,blds,feats,meta,clipRing,galleryReview,localSites=[],dryAt}) {
  let plan=await planPlaces({project,half,clipRing});
  let addition;
  // The normal spatial index always wins. A gallery model must have the
  // entire selection to itself and identify one verified existing building.
  if (!plan.length && !clipRing && galleryReview) {
    const model=await galleryReview.load();
    addition={id:galleryReview.id,model};
    plan=await planPlaces({project,half,addition});
    if (plan.length!==1) return null;
    const hits=blds.filter(b=>b.on===undefined && plan[0].omit(b.rings?.[0]));
    const host=galleryReview.host(blds,hits);
    if (!host) return null;
    plan[0].omit=ring=>ring===host.rings[0];
  }
  const localModels=localSites.length
    ? await import('./places/landmark-studio/free-frame.js').then(m=>m.matchLocalSites(localSites,{project,half,clipRing,plan,blds,dry:dryAt}))
    : new Map();
  if (!plan.length) return null;
  const {E,WL,N,M,step,seaLevel}=surf;
  const ground=(x,y)=>sampleE(E,half,N,x,y);
  const heights=new Map();
  for (const p of plan) {
    let z=ground(p.x,p.y);
    if (p.id==='port') z=seaLevel ?? -(meta.base_m || 0);
    else if (bridges[p.id]) {
      const {u,v,r,h}=bridgeAxis(p);
      const ends=[-r,r].map(d=>ground(p.x+u*d,p.y+v*d));
      z=Math.max(seaLevel ?? -Infinity, Math.max(...ends)-h);
    } else if (seaLevel!==null) z=Math.max(seaLevel+.35,z);
    heights.set(p.id,z);
  }
  const shadows=plan.some(p=>newPlaces[p.id]?.kind==='airfield')
    ? (await import('./places/aircraft-shadow.js')).aircraftShadows : null;
  const layer=await loadPlaces({project,addition,localModels,inside:()=>true,accept:id=>heights.has(id),
    base:id=>heights.get(id),night:true,turnaround:true,terrain:ground});
  if (addition && (layer.groups.length!==1 || !layer.groups[0].userData.studio ||
      layer.groups[0].userData.placeId!==addition.id)) {
    layer.dispose();
    return null;
  }
  for(const group of layer.groups){
    const entry=localSites.find(s=>s.id===group.userData.placeId);
    if(entry && group.userData.studio)group.userData.studio.name=entry.row.name;
  }
  if (addition) layer.groups[0].userData.studio.name=galleryReview.name;
  for (const {userData} of layer.groups)
    plan.find(p=>p.id===userData.placeId)?.includePavement?.(userData);
  // The comparison should keep the surrounding rooftop equipment in place.
  // Seed by the pre-removal order, still use the current indices for geometry.
  const roofSeeds=addition || localModels.size ? new WeakMap(blds.map((b,i)=>[b,i])) : null;
  replaceFootprints(plan,blds,feats);
  if (meta.buildings) meta.buildings.count=blds.length;
  function grade(trees) {
    const dry=plan.filter(p=>!bridges[p.id]);
    const pads=dry.filter(p=>newPlaces[p.id]?.kind!=='campus');
    let gradeVerts;
    for (let i=0;pads.length && i<=N;i++) for (let j=0;j<=N;j++) {
      const k=i*M+j;
      if (Number.isFinite(WL[k])) continue;
      for (const p of pads) {
        // Every triangle touching pavement needs all three corners level.
        const airfield=newPlaces[p.id]?.kind==='airfield';
        const w=p.weight(j*step-half,half-i*step,airfield ? step*Math.SQRT2 : 0);
        if (w>0) {
          E[k]+=(heights.get(p.id)-E[k])*w;
          if (airfield) (gradeVerts ||= new Uint8Array(M*M))[k]=1;
        }
      }
    }
    // Road and runway surfaces are thinner than the RTIN error tolerance.
    // Retain only affected vertices, so ordinary scenes keep their RTIN budget.
    if (gradeVerts) surf.gradeVerts=gradeVerts;
    let count=0;
    for (let i=0;i<trees.length;i+=3) {
      if (dry.some(p=>p.weight(trees[i],trees[i+1])>.94 || p.clear(trees[i],trees[i+1]))) continue;
      trees.copyWithin(count,i,i+3);
      count+=3;
    }
    return trees.slice(0,count);
  }
  const lights={...beacons};
  for(const {id,row} of localSites)if(localModels.has(id)&&row.beacon)lights[id]=row.beacon;
  return {grade,roofSeeds,comparison:!!addition,localIds:[...localModels.keys()],has:id=>heights.has(id),beacons:plan.filter(p=>lights[p.id]).map(p=>[p.x,p.y,heights.get(p.id)+lights[p.id]-2.2]),covers:(x,y)=>coversPoint(plan,x,y)||localSites.some(s=>localModels.has(s.id)&&s.rings.some(r=>inRing(x,y,r))),mount:opts=>mountPlaces({...opts,layer,half,clipRing,heights,shadows})};
}

// 選取形狀的遮罩，涵蓋邊長兩倍 half 的正方形。grow 是往外多留的公尺數。
export function ringMask(half,ring,grow=0) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1536;
  const ctx=canvas.getContext('2d');
  ctx.translate(768,768);
  ctx.scale(768/half,-768/half);
  for (const [x,y] of ring) ctx.lineTo(x,y);
  ctx.fill('evenodd');
  if (grow) { ctx.closePath(); ctx.lineWidth=2*grow; ctx.stroke(); }
  const mask=new THREE.CanvasTexture(canvas);
  mask.generateMipmaps=false;
  mask.minFilter=THREE.LinearFilter;
  return mask;
}

// Clip the same fragments in the colour and shadow passes. The local mask
// follows growth scaling and works with non-convex hand-drawn selections.
function cutout(half,ring) {
  const mask=ring && ringMask(half,ring);
  const span={value:2*half*.001};
  function bind(mat) {
    const original=mat.onBeforeCompile, key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>key+'-place-'+!!mask;
    mat.onBeforeCompile=(shader,renderer)=>{
      original.call(mat,shader,renderer);
      shader.uniforms.placeSpan=span;
      if (mask) shader.uniforms.placeMask={value:mask};
      const main=/void\s+main\s*\(\s*\)\s*\{/;
      shader.vertexShader='varying vec2 placeUV; uniform float placeSpan;\n'+shader.vertexShader.replace(main,
        '$&\nplaceUV=.5+(modelMatrix*vec4(position,1.)).xz*vec2(1.,-1.)/placeSpan;');
      shader.fragmentShader='varying vec2 placeUV;\n'+(mask?'uniform sampler2D placeMask;\n':'')+
        shader.fragmentShader.replace(main,'$&\nif(any(greaterThan(abs(placeUV-.5),vec2(.5)))) discard;\n'+
          (mask?'if(texture2D(placeMask,placeUV).a<.5) discard;\n':''));
    };
  }
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide});
  bind(depth);
  return {bind,depth,span,dispose(){mask?.dispose(); depth.dispose();}};
}

function mountPlaces({model,theme,attachCityLayer,clock,layer,half,clipRing,heights,shadows,sun}) {
  const root=new THREE.Group(), clip=cutout(half,clipRing);
  root.name='places-adapter';
  root.add(...layer.groups);
  const shade=shadows?.(root,sun);
  const colors=new Map(), lamps=[], panes=[], active=[...heights.keys()];
  let start=0, seconds=0, night=0, moving=active.includes('port');
  root.traverse(node=>{
    if (node.userData.times) {
      if (!moving) start=node.userData.offset-6;
      moving=true;
    }
    if (!node.isMesh) return;
    node.customDepthMaterial=clip.depth;
    for (const mat of [node.material].flat()) {
      if (colors.has(mat)) continue;
      clip.bind(mat);
      colors.set(mat,mat.color?.clone());
      if (mat.emissive?.getHex()) {
        lamps.push([mat,mat.emissiveIntensity]);
        if (mat.color.getHex()===0xffdb92 && !mat.transparent) panes.push([mat,mat.color.clone()]);
      }
    }
  });
  // Lit windows are modelled in their evening colour. By day they are plain glass.
  const glass=new THREE.Color(0x5b7985);
  function glaze() {
    for (const [mat,lit] of panes) mat.color.copy(glass).lerp(lit,Math.min(1,night*1.6));
  }
  function restyle() {
    const style=theme(), tone=new THREE.Color(style.building.color);
    const mono=!style.colorLandmarks;
    for (const [mat,original] of colors) {
      if (!original || mat.userData.keepColor) continue;
      const lum=.24*original.r+.62*original.g+.14*original.b;
      if (mono) mat.color.copy(tone).multiplyScalar(.42+.58*Math.sqrt(lum));
      else mat.color.copy(original).lerp(tone,style.id==='city'?0:.19);
    }
    for (const pane of panes) pane[1].copy(pane[0].color);
    glaze();
  }
  function seek(t,k) {
    seconds=clock(t);
    night=k;
    layer.seek(seconds+start);
    shade?.(k,model.scale.y/model.scale.x);
    for (const [mat,intensity] of lamps) mat.emissiveIntensity=k*intensity;
    glaze();
  }
  // Offer only viewpoints inside the actual cut. In particular a narrow
  // runway selection can exclude an airport's terminal and touchdown.
  const views=[];
  const point=new THREE.Vector3();
  function view(label,pos,dist,time) {
    if (Math.max(Math.abs(pos.x),Math.abs(pos.z))>half*.001 ||
        (clipRing && !inRing(pos.x*1000,-pos.z*1000,clipRing))) return;
    views.push({label,time,target:pos.toArray(),dist});
  }
  for (const g of layer.groups) {
    const id=g.userData.placeId, item=newPlaces[id];
    const airport=item?.kind==='airfield';
    const dist=airport?1.75:id==='port'?1.05:item?.kind==='campus' ? .85 : bridges[id] ? .85 : .34;
    point.copy(g.position);
    point.y+=airport ? .03 : .016;
    view(item?.name || (id==='port'?'高雄港':g.userData.studio?.name || labels[id]),point,dist);
    let plane;
    g.traverse(n=>{if(!plane && n.userData.times) plane=n;});
    if (!plane) continue;
    const {offset,times}=plane.userData;
    for (const [label,t] of [['降落滑跑',4],['滑行進場',(times.roll+times.dock)/2],
        ['機坪後推',times.push+4],['起飛滑跑',times.run+12]]) {
      layer.seek(offset+t);
      plane.getWorldPosition(point);
      view(label+' · 示意',point,.68,offset+t);
    }
  }
  if (moving) layer.seek(start);
  model.add(root);
  restyle();
  // Lamps start dark. A still landmark opened by day never receives a light change.
  if (!moving) for (const [mat] of lamps) mat.emissiveIntensity=0;
  const detach=moving?attachCityLayer({seek}):null;
  return {
    state:()=>({active:[...active],moving,seconds,night,heights:Object.fromEntries(heights)}),
    airfield:!!shadows,restyle,views,
    frame(i) {
      const v=views[i];
      if (v.time!==undefined) {
        start=v.time-seconds;
        layer.seek(v.time);
        shade?.(night,model.scale.y/model.scale.x);
      }
      return v;
    },
    setProgress(k,light) {
      clip.span.value=2*half*.001*model.scale.x;
      root.visible=k>.84;
      if (!moving && light!==night) seek(0,light);
      shade?.(light,model.scale.y/model.scale.x);
    },
    dispose(){detach?.(); root.removeFromParent(); layer.dispose(); clip.dispose();}
  };
}
