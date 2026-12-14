import * as THREE from 'three';
import { createField, newYear } from './crowd-field.js';
import { createSidewalks } from './crowd-sidewalks.js';
import { createWalkers, clayLight, period, bakeRoutes } from './crowd-flow.js';
import { crowdVisibility } from './crowd-visibility.js';
import { createSpark101, chapters, duration } from './spark101.js';
import './crowd-lab.css';
export { createCrowdCache } from './crowd-cache.js';

const shots={
  skyline:[300,28,1.59,[-.708,.235,-.545]],
  tower:[147,16,1.24,[-.578,.285,-.353]],
  plaza:[292,42,0.254,[-0.763,0.011,-0.766]],
  district:[305,59,0.82,[-0.693,0.028,-0.699]],
  street:[176,62,0.305,[-0.694,0.012,-0.555]],
  east:[184,56,0.52,[0.29,0.025,-0.27]],
  overview:[185,62,3.95,[0,0.04,0]],
};
const maxPeople=200000;
const palette=['#293049','#343346','#332d3a','#957675','#a85842','#e6be89','#43637e','#cfbaa4','#313745','#5d5b62','#d5925c','#2d4243'];
// 保留相同的位置與配色索引，讓每一組只改材質與光。
const clayColors=['#6c4842','#a35438','#71584a','#c38257','#b39d80','#524843','#d1b9a0'];
const finishes = {
  ember: {name:'B2 × C2　赤陶暖光',phone:.04,colors:clayColors},
  solid: {name:'B1　白陶', body:true, colors:['#b8ae99','#c7bfae','#e4dbc3','#968f85','#d9d2c7','#afa999']},
  clay: {name:'B2　赤陶', body:true, colors:clayColors},
  felt: {name:'B3　苔絨', colors:['#243c39','#53675c','#768068','#485852','#b9ae88','#898059','#3b4644','#c88e57']},
  light: {name:'C1　暮藍', colors:palette, phone:0.05, glow:'#cde7ff'},
  amber: {name:'C2　琥珀', colors:['#423838','#383039','#754942','#876248','#c18552','#c5a782','#483733','#37343a'],phone:0.036,glow:'#ffcb81'},
  mist: {name:'C3　海霧', colors:['#24334a','#435666','#293b48','#577270','#68878b','#aca89c','#353f51','#7197ae'],phone:0.026,glow:'#b3fff2'},
  dots: {name:'色點',colors:palette},
};
function makeLayer(root,ground,field,context) {
  const group = new THREE.Group();
  root.add(group);
  const coords=new Float32Array(maxPeople*3), colors=new Float32Array(coords.length);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(coords,3));
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
  const paths=new Float32Array(maxPeople*4);
  geo.setAttribute('path',new THREE.BufferAttribute(paths,4));
  const hybrid=clayLight();
  const visibility=crowdVisibility(geo,maxPeople);
  const shader=new THREE.ShaderMaterial({
    vertexColors:true, uniforms:{pixels:{value:800},lit:{value:0},time:{value:0},rate:{value:0},glow:{value:new THREE.Color()}},
    vertexShader:`
      uniform float pixels, lit, time, rate;
      varying vec3 tint;
      varying float phone, grain;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        float seed=fract(sin(dot(position.xz,vec2(21.43,73.51)))*438.5);
        grain=seed;
        phone=step(1.-rate,seed)*(.64+.36*sin(2.2*time+seed*420.));
        float size=pixels*.001*projectionMatrix[1][1]/(-2.*p.z);
        gl_PointSize=clamp(size*mix(.61,.82+.17*seed,lit)+phone*.86,1.1,22.);
        tint=color;
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying float phone, grain;
      uniform float lit;
      uniform vec3 glow;
      void main(){
        vec2 p=gl_PointCoord-.5;
        if(length(p)>.49) discard;
        vec3 c=tint;
        if(lit>.5){
          // 斜側受光和不規則絨毛邊緣，遠景不畫出每一顆頭。
          float r=length(p);
          float fiber=fract(sin(dot(floor(p*19.),vec2(37.,53.))+grain)*135.1);
          if(r>.38+fiber*.11) discard;
          float face=1.-smoothstep(.10,.49,length(p+vec2(.10,.11)));
          c*=.4+.92*face+.24*fiber;
          c+=glow*phone*3.6*exp(-dot(p,p)*22.);
        }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points=new THREE.Points(geo,shader);
  points.frustumCulled=false;
  points.onBeforeRender=(renderer,scene,camera)=>{
    points.material.uniforms.pixels.value=renderer.domElement.height;
    visibility.update(camera,points.matrixWorld,context.navigating());
  };
  group.add(points);
  let person, heads, walkers, sidewalks, available=0, current, cacheCount=0, indexed=-1;
  const scales=new Float32Array(maxPeople), wash=new Float32Array(maxPeople);
  function rebuild() {
    const ids=field.sample();
    walkers=createWalkers(field,ground);
    sidewalks=createSidewalks({...context,field,ground,near:walkers.near,period});
    const outerPaths=paths.subarray(walkers.count*4);
    walkers.write(0,paths);
    sidewalks.write(0,outerPaths);
    hybrid.uniforms.walkers.value=walkers.count+sidewalks.count;
    available=0;
    function place(x,y,h,k) {
      const i=available++;
      scales[i]=k;
      wash[i]=Math.exp(-((x+707)**2+(y-766)**2)/2500);
      coords[3*i]=x;
      coords[3*i+1]=h;
      coords[3*i+2]=-y;
    }
    for(let j=0;j<hybrid.uniforms.walkers.value*4;j+=4) place(paths[j],-paths[j+2],paths[j+1],paths[j+3]);
    for(const id of ids) {
      if(available===maxPeople) break;
      const [x,y]=field.position(id);
      if(walkers.near(x,y)) continue;
      const k=(Math.imul(id,1597334677)>>>0)/4294967296;
      place(x,y,ground(x,y)+1.37*(.94+.12*k),k);
    }
    const atlas=bakeRoutes(walkers,sidewalks);
    hybrid.uniforms.routes.value?.dispose();
    hybrid.uniforms.routes.value=atlas.texture;
    paths.set(atlas.attributes);
    indexed=-1;
    geo.attributes.position.needsUpdate=true;
    geo.attributes.path.needsUpdate=true;
    current=null;
    cacheCount=0;
  }
  function set(mode,n) {
    const finish=finishes[mode];
    const count=Math.min(n,available);
    const mixed=mode==='ember';
    points.material=mixed ? hybrid : shader;
    if (finish.body && !person) {
      person=new THREE.InstancedMesh(new THREE.CylinderGeometry(.207,.24,1.4,5),new THREE.MeshBasicMaterial(),maxPeople);
      heads=new THREE.InstancedMesh(new THREE.OctahedronGeometry(.157),new THREE.MeshBasicMaterial(),maxPeople);
      person.frustumCulled=heads.frustumCulled=false;
      group.add(person,heads);
    }
    if (finish!==current || count>cacheCount) {
      const swatches=finish.colors.map(hex=>new THREE.Color(hex));
      const color=new THREE.Color(), matrix=new THREE.Matrix4();
      for(let i=0;i<count;i++) {
        const k=scales[i], scale=.94+.12*k;
        const spill=wash[i];
        color.copy(swatches[Math.floor(k*swatches.length)]);
        color.multiplyScalar(mixed ? .44+spill*.38 : finish.body ? .62+spill*.46 : .98+spill*.88);
        if(finish.phone && !mixed) {
          color.r+=.039*spill;
          color.b+=(mode==='amber' ? .01 : .071)*spill;
        }
        color.toArray(colors,i*3);
        if (finish.body) {
          const x=coords[3*i], h=coords[3*i+1], z=coords[3*i+2];
          person.setMatrixAt(i,matrix.makeScale(1,scale,1).setPosition(x,h-.67*scale,z));
          heads.setMatrixAt(i,matrix.makeTranslation(x,h+.17*scale,z));
          person.setColorAt(i,color);
          heads.setColorAt(i,color.multiplyScalar(1.45));
        }
      }
      if(finish.body && count) {
        person.instanceMatrix.needsUpdate=heads.instanceMatrix.needsUpdate=true;
        person.instanceColor.needsUpdate=heads.instanceColor.needsUpdate=true;
      }
      geo.attributes.color.needsUpdate=true;
      current=finish;
      cacheCount=count;
    }
    if(indexed!==count) {
      visibility.rebuild(count,[...walkers.routes,...sidewalks.tracks],coords);
      indexed=count;
    }
    if (person) {
      heads.count=person.count=count;
      heads.visible=person.visible=!!finish.body;
    }
    points.visible=!finish.body;
    shader.uniforms.lit.value=mode==='dots'?0:1;
    shader.uniforms.rate.value=finish.phone||0;
    shader.uniforms.glow.value.set(finish.glow||'#ffffff');
    return count;
  }
  return {group,rebuild,set,rate:r=>{ hybrid.uniforms.rate.value=r; },
    get moving() { return walkers.count+sidewalks.count; },
    get stats() { return {submitted:geo.drawRange.count,core:walkers.count,tracks:walkers.tracks,sidewalks:sidewalks.count,paths:sidewalks.tracks.length}; },
    tick(t) {
      shader.uniforms.time.value=t;
      if(points.material!==hybrid) return;
      hybrid.uniforms.time.value=t%period;
    }};
}

export function startLab({root,tower,base,bldGeo,ground,trees,blds,landuse,water,roads,elevation,view,redraw,navigating}) {
  const field=createField({x0:-1060,y0:240,width:780,height:940,trees,blds,landuse,water});
  newYear(field);
  const layer=makeLayer(root,ground,field,{roads,blds,water,elevation,navigating});
  layer.rebuild();
  const spark=createSpark101(layer.group,tower,base,bldGeo,blds);
  const panel=document.createElement('section');
  panel.id='crowdLab';
  panel.innerHTML=`
    <nav><a href="./#moments">← 城市時刻</a><small>2025 → 2026</small></nav>
    <h1>台北 101 跨年夜</h1>
    <div><select aria-label="視角"><option value="skyline">人海與煙火</option><option value="tower">塔身近景</option><option value="plaza">市民廣場</option><option value="district">信義街區</option><option value="street">松壽路口</option><option value="east">信義路東側</option><option value="overview">模型全景</option></select>
    <button id="flowToggle">暫停</button></div>
    <label id="miniatureRow"><input type="checkbox" id="momentMiniature">微縮模式 <small>移軸柔焦</small></label>
    <div id="sparkRow"><label><input id="sparkOn" type="checkbox" checked>煙火</label><span id="sparkTitle"></span></div>
    <div id="sparkChapters" aria-label="煙火章節">${chapters.map((name,i)=>`<button title="${name}" aria-label="${name}" data-part="${i}">0${i+1}</button>`).join('')}</div>
    <div id="warmSettings"><label>暖光 <input id="warmRate" type="range" min="0" max="12" value="4"><span>4%</span></label></div>
    <p>全區模擬人數　<output></output></p>
    <details id="crowdOptions"><summary>調整人群、材質與筆刷</summary>
    <div class="finishes">${Object.entries(finishes).filter(([key])=>key!=='dots').map(([key,f])=>`<button data-mode="${key}">${f.name}</button>`).join('')}</div>
    <div><button data-n="10000">1 萬</button><button data-n="30000">3 萬</button><button data-n="50000">5 萬</button><button data-n="65000">6.5 萬</button><button data-n="100000">10 萬</button><button data-n="200000">20 萬</button></div>
    <details><summary>人群筆刷</summary>
      <div><button data-tool="orbit">旋轉</button><button data-tool="add">加密</button><button data-tool="erase">擦除</button></div>
      <label>半徑 <input type="range" min="3" max="45" value="14"> <span>14 m</span></label>
      <label>濃度 <input id="strength" type="range" min="1" max="10" value="3"> <span>3 / 10</span></label>
      <small>輕刷疏落，重疊加深。放開後重新分配全區人數。僅限本次預覽。</small>
      <button id="resetField">還原分布</button>
    </details>
    </details>
    <small>煙火為 30 秒循環示意，人數為模擬值。</small>`;
  document.body.append(panel);
  let mode='ember', n=65000, tool='orbit';
  const select=panel.querySelector('select'), radius=panel.querySelector('details input');
  const warm=panel.querySelector('#warmRate'), toggle=panel.querySelector('#flowToggle');
  const enabled=panel.querySelector('#sparkOn'), title=panel.querySelector('#sparkTitle');
  const parts=[...panel.querySelectorAll('[data-part]')];
  let phase=.96, active=-1;
  function seek(t) {
    phase=((t%duration)+duration)%duration;
    const part=spark.tick(phase);
    if(part===active) return;
    active=part;
    title.textContent=chapters[part];
    parts.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===part)));
  }
  function fireworks(on) {
    enabled.checked=spark.points.visible=on;
    panel.querySelector('#sparkChapters').hidden=title.hidden=!on;
    toggle.hidden=!on && !finishes[mode].phone;
    redraw();
  }
  enabled.onchange=()=>fireworks(enabled.checked);
  parts.forEach((b,i)=>b.onclick=()=>{seek(i*6+.96);redraw();});
  seek(phase);
  let nextDraw=0, activeUntil=performance.now()+3500;
  let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches, elapsed=0, last;
  function setRate(percent) {
    warm.value=percent;
    warm.nextElementSibling.textContent=warm.value+'%';
    layer.rate(+warm.value/100);
    redraw();
  }
  warm.oninput=()=>setRate(warm.value);
  function play(on) {
    playing=on; last=undefined;
    toggle.textContent=playing?'暫停':'播放';
    redraw();
  }
  toggle.onclick=()=>play(!playing);
  play(playing);
  function show(style=mode,count=n) {
    mode=style; n=count;
    panel.querySelector('#warmSettings').hidden=mode!=='ember';
    toggle.hidden=!enabled.checked && !finishes[mode].phone;
    const actual=layer.set(mode,n);
    panel.querySelector('output').textContent=actual.toLocaleString('zh-TW');
    for(const b of panel.querySelectorAll('button[data-mode],button[data-n],button[data-tool]'))
      b.setAttribute('aria-pressed',String(b.dataset.mode===mode || +b.dataset.n===n || b.dataset.tool===tool));
    redraw();
    return actual;
  }
  function shot(name) { select.value=name; view(...shots[name]); }
  function rebuild() { layer.rebuild(); show(); }
  select.onchange=()=>shot(select.value);
  radius.oninput=()=>radius.nextElementSibling.textContent=radius.value+' m';
  const strength=panel.querySelector('#strength');
  strength.oninput=()=>strength.nextElementSibling.textContent=strength.value+' / 10';
  panel.onclick=e=>{
    const {mode:style,n:count,tool:next}=e.target.dataset;
    if(next) { tool=next; canvas.style.cursor=tool==='orbit'?'':'crosshair'; }
    if(e.target.id==='resetField') { newYear(field); rebuild(); }
    if(style || count || next) show(style || mode, +count || n);
  };
  const {camera,renderer}=window.__diorama._dbg(), canvas=renderer.domElement;
  const ray=new THREE.Raycaster(), plane=new THREE.Plane(new THREE.Vector3(0,1,0),-0.008);
  let prev;
  function paint(e) {
    ray.setFromCamera(new THREE.Vector2(e.clientX/canvas.clientWidth*2-1,1-e.clientY/canvas.clientHeight*2),camera);
    const point=ray.ray.intersectPlane(plane,new THREE.Vector3());
    if (!point) return;
    const xy=[point.x*1000,-point.z*1000];
    field.stroke(...(prev||xy),...xy,+radius.value,0,true);
    prev=xy;
  }
  canvas.addEventListener('pointerdown',e=>{
    if(tool==='orbit') return;
    e.stopImmediatePropagation(); canvas.setPointerCapture(e.pointerId); paint(e);
  },true);
  canvas.addEventListener('pointermove',e=>{ if(prev) paint(e); },true);
  function end() { if(prev) { prev=null; field.commit(tool==='add' ? .032*(+strength.value)**2 : 0); rebuild(); } }
  canvas.addEventListener('pointerup',end,true);
  canvas.addEventListener('pointercancel',end,true);
  for(const section of panel.querySelectorAll('details')) section.ontoggle=()=>{
    if(!section.open && tool!=='orbit') panel.querySelector('[data-tool="orbit"]').click();
  };
  show(); shot('skyline');
  window.__crowd={show,shot,layer,setRate,play,fireworks,spark:spark.points,seek:t=>{seek(t);redraw();}};
  function update(now,interacting) {
    if(interacting) activeUntil=now+3500;
    if(!playing || (!enabled.checked && !finishes[mode].phone) || document.hidden) { last=undefined; return false; }
    // 操作後保留 24 fps，固定觀賞則降至 15 fps，時鐘仍按實際經過時間前進。
    if(now<nextDraw) return false;
    const interval=1000/(now<activeUntil ? 24 : 15);
    nextDraw=now-nextDraw>interval ? now+interval : nextDraw+interval;
    const dt=last===undefined ? 0 : Math.min(.16,(now-last)/1000);
    elapsed+=dt;
    if(enabled.checked) seek(phase+dt);
    last=now;
    update.clock=elapsed;
    layer.tick(elapsed);
    return true;
  }
  update.clock=0;
  update.nextDraw=()=>playing && (enabled.checked || finishes[mode].phone) ? nextDraw : Infinity;
  return update;
}
