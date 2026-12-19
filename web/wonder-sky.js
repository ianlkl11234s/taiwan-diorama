// 專用於模型後方的夜空演出。所有物件固定在相機遠處的畫面平面，
// 因此不依賴地形座標，也不會改寫 scene.background、fog 或後製設定。
import * as THREE from 'three';

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const mix = (a, b, t) => a + (b - a) * t;

function hash(i) {
  const n = Math.sin(i * 91.173 + 17.17) * 43758.5453123;
  return n - Math.floor(n);
}

function planeMaterial(fragment, uniforms = {}, blending = THREE.NormalBlending) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending,
    toneMapped: false,
    uniforms: { uTime: { value: 0 }, uAmount: { value: 1 }, ...uniforms },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: fragment,
  });
}

function makeMoon() {
  const material = planeMaterial(
    `
    varying vec2 vUv; uniform float uTime,uAmount,uVariant,uSoft;
    float disk(vec2 p,float r){ return 1.-smoothstep(r-.012,r+.008,length(p)); }
    float crater(vec2 p,vec2 c,float r){ float d=length(p-c); return (1.-smoothstep(r*.16,r,d))*(.7+.18*sin(92.*p.x)*sin(83.*p.y)); }
    void main(){
      vec2 p=vUv-.5; p.x*=1.0;
      float d=length(p), moon=disk(p,.325);
      float halo=exp(-d*5.7)*.36 + exp(-d*13.)*.17;
      vec3 glow=uVariant<.5 ? vec3(.36,.46,.72) : (uVariant<1.5 ? vec3(1.,.67,.27) : vec3(1.,.38,.52));
      vec3 col=glow*halo;
      vec2 lp=normalize(vec2(-.45,.65));
      float shade=clamp(.62+dot(normalize(vec3(p,.27)),vec3(lp,.72)),.22,1.);
      float maria=0.;
      maria+=crater(p,vec2(-.11,.10),.105)*.28;
      maria+=crater(p,vec2(.12,-.04),.072)*.22;
      maria+=crater(p,vec2(.02,.19),.045)*.22;
      maria+=crater(p,vec2(-.19,-.12),.052)*.18;
      float grain=sin(p.x*148.+sin(p.y*111.))*sin(p.y*123.)*.018;
      vec3 base=uVariant<.5 ? vec3(.72,.76,.84) : (uVariant<1.5 ? vec3(1.,.76,.46) : vec3(1.,.57,.65));
      float land=.5+.5*sin(43.*p.x+sin(32.*p.y))*cos(24.*p.y+sin(21.*p.x));
      vec3 moonCol=base*(.48+.52*shade)*(.62-.17*land-.24*smoothstep(.26,.334,d))-maria*.66+grain;
      col=mix(col,moonCol,moon);
      float alpha=max(halo*.58,moon)*uAmount;
      gl_FragColor=vec4(col,alpha*(1.-uSoft*.12));
    }`,
    { uVariant: { value: 0 }, uSoft: { value: 0 } },
    THREE.AdditiveBlending,
  );
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.renderOrder = -5;
  return mesh;
}

function makeAurora() {
  const material = planeMaterial(
    `
    varying vec2 vUv; uniform float uTime,uAmount,uVariant,uSoft;
    float curve(float x,float q){ return sin(x*5.+q)*.12+sin(x*12.-q*.7)*.04; }
    void main(){
      vec2 uv=vUv;
      float t=uTime*(uSoft>.5?.085:.18);
      float x=uv.x+.012*sin(uv.y*4.+t);
      float fold=.44+.086*sin(7.*x+t)+.038*sin(18.*x-t)+.014*sin(35.*x+t*.4);
      float h=uv.y-fold;
      float ridge=exp(-abs(h)*44.);
      float haze=smoothstep(-.018,.025,h)*exp(-max(0.,h)*9.);
      float streaks=.52+.28*sin(x*105.+sin(24.*x+t)*4.+t)+.15*sin(269.*x-t);
      float waves=.65+.35*sin(12.*x+t);
      float edge=smoothstep(.0,.13,uv.x)*(1.-smoothstep(.87,1.,uv.x))*(1.-smoothstep(.79,.99,uv.y));
      vec3 base=uVariant<.5 ? vec3(.035,.55,.92) : (uVariant<1.5 ? vec3(.035,.93,.49):vec3(.63,.19,.83));
      vec3 tip=uVariant<.5 ? vec3(.35,.14,.8) : vec3(.15,.29,.97);
      vec3 curtain=mix(base,tip,smoothstep(.01,.25,h));
      float second=h+.10+.06*sin(10.*x+t);
      float veil=exp(-abs(second)*19.)*.17;
      float strength=(haze*streaks+.22*ridge+veil)*waves*edge*uAmount;
      gl_FragColor=vec4(curtain,strength*(uSoft>.5?.40:.88));
    }`,
    { uVariant: { value: 0 }, uSoft: { value: 0 } },
    THREE.AdditiveBlending,
  );
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.renderOrder = -6;
  return mesh;
}

function makeStars(count, lowPower) {
  const n = lowPower ? Math.min(120, count) : count;
  const positions = new Float32Array(n * 3),
    meta = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    positions[i * 3] = hash(i * 3) - 0.5;
    positions[i * 3 + 1] = hash(i * 3 + 1) - 0.5;
    meta.set([hash(i * 5 + 2), hash(i * 5 + 3), hash(i * 5 + 4), hash(i * 5 + 5)], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uSize: { value: 1 }, uSoft: { value: 0 } },
    vertexShader: `attribute vec4 aMeta; uniform float uTime,uAmount,uSize,uSoft; varying vec3 vCol; varying float vA;
      void main(){ vec3 p=position; p.x*=uSize*1.16; p.y*=uSize*1.02; float tw=.65+.35*sin(uTime*(uSoft>.5?.7:1.8)+aMeta.x*19.); vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=(1.6+aMeta.y*3.2)*tw*sqrt(uAmount); vA=(.24+.76*aMeta.z)*uAmount; vCol=mix(vec3(.38,.57,1.),vec3(1.,.88,.62),aMeta.w); }`,
    fragmentShader: `varying vec3 vCol; varying float vA; void main(){ float d=length(gl_PointCoord-.5); if(d>.5)discard; gl_FragColor=vec4(vCol,vA*exp(-d*d*15.)); }`,
  });
  const points = new THREE.Points(geo, material);
  points.renderOrder = -7;
  return points;
}

function makeMeteor(lowPower) {
  const total = lowPower ? 22 : 46;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(total * 6),
    seed = new Float32Array(total * 4),
    hero = new Float32Array(total * 2);
  for (let i = 0; i < total; i++) {
    const a = hash(i * 7),
      b = hash(i * 7 + 1);
    // position.z 僅作為 shader 內的頭（0）／尾（1）標記，不改變平面深度。
    pos.set([a - 0.5, b - 0.5, 0, a - 0.5, b - 0.5, 1], i * 6);
    for (const j of [2 * i, 2 * i + 1]) {
      seed.set([hash(i * 7 + 2), hash(i * 7 + 3)], j * 2);
      hero[j] = i === 0 ? 1 : 0;
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
  geo.setAttribute('aHero', new THREE.BufferAttribute(hero, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uSize: { value: 1 },
      uSoft: { value: 0 },
      uVariant: { value: 0 },
      uManual: { value: 0 },
      uOrigin: { value: new THREE.Vector2() },
    },
    vertexShader: `attribute vec2 aSeed; attribute float aHero; uniform float uTime,uAmount,uSize,uSoft,uVariant,uManual; uniform vec2 uOrigin; varying float vFade; varying vec3 vCol;
      void main(){ float cycle=mix(5.2,3.5,clamp(uVariant*.5,0.,1.)); float age=mod(uTime+aSeed.x*cycle,cycle)/cycle; age=mix(age,mod(uTime/cycle,1.),aHero*uManual); float streak=1.-smoothstep(.70,.98,age); float vitality=mix(smoothstep(.02,.11,age)*(1.-smoothstep(.50,.82,age)),streak,aHero*uManual);
        vec2 leftDown=normalize(vec2(-.64,-.76)), rightDown=normalize(vec2(.64,-.76)); vec2 radial=normalize(vec2(sin(aSeed.y*6.283),cos(aSeed.y*6.283))); vec2 dir=uVariant<.5?leftDown:(uVariant<1.5?rightDown:radial);
        vec2 scatter=vec2(aSeed.y-.5,aSeed.x-.5)*.08; vec2 start=vec2(.56-aSeed.y*1.12,.73-aSeed.x*.24); start=mix(start,uOrigin+scatter,uManual*aHero); vec2 head=start+dir*age*1.65;
        float tail=position.z; vec2 p=head-dir*tail*mix(.18,.05,age);
        vec4 mv=modelViewMatrix*vec4(p.x*uSize*1.16,p.y*uSize*.70,0.,1.); gl_Position=projectionMatrix*mv;
        gl_PointSize=tail>.5?1.:mix(6.,12.,aHero);
        vFade=smoothstep(-.02,.29,p.y)*vitality*uAmount*(1.-tail*.96)*(uSoft>.5?.55:1.)*(aHero>.5?1.65:1.); vCol=uVariant<.5?vec3(.35,.65,1.):(uVariant<1.5?vec3(1.,.72,.32):vec3(1.,.38,.76)); }`,
    fragmentShader: `varying float vFade; varying vec3 vCol; void main(){ gl_FragColor=vec4(vCol*vFade*4.,vFade); }`,
  });
  const lines = new THREE.LineSegments(geo, material);
  // Draw heads from the same trajectories. Duplicated endpoints keep
  // both ends of each streak on the same clock, even when scrubbing.
  const heads = material.clone();
  heads.uniforms = material.uniforms;
  heads.fragmentShader = `
    varying float vFade; varying vec3 vCol;
    void main() {
      float r=length(gl_PointCoord-.5);
      gl_FragColor=vec4(vCol*4.+1.,exp(-r*r*24.)*vFade);
    }`;
  const lights = new THREE.Points(geo, heads);
  lights.renderOrder = -3;
  lines.add(lights);
  lines.renderOrder = -4;
  return lines;
}

/**
 * kinds: aurora, moon, meteor, moonlight. variants: 0=靛青/自然, 1=青綠/琥珀,
 * 2=紫粉/金色（moonlight 僅使用 0/1 的細微色溫差）。
 */
export function createSky({ model, scene, camera, lowPower = false, span = 2 } = {}) {
  if (!model || !scene || !camera) throw new Error('createSky requires model, scene, and camera');
  const root = new THREE.Group();
  root.name = 'wonder-sky';
  root.frustumCulled = false;
  const stars = makeStars(700, lowPower),
    moon = makeMoon(),
    aurora = makeAurora(),
    meteor = makeMeteor(lowPower);
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    planeMaterial(`
    varying vec2 vUv;
    void main(){
      float edge=length((vUv-.5)*vec2(1.2,.85));
      vec3 night=mix(vec3(.019,.044,.102),vec3(.0015,.004,.018),smoothstep(.28,1.,vUv.y));
      gl_FragColor=vec4(night*(1.-.7*edge),1.);
    }`),
  );
  backdrop.renderOrder = -10;
  root.add(backdrop, stars, aurora, moon, meteor);
  scene.add(root);
  const items = { backdrop, stars, moon, aurora, meteor };
  let disposed = false;

  function layout(x, y, kind, amount, moonRise = 1) {
    const dist = camera.far * 0.85;
    const fov = THREE.MathUtils.degToRad(camera.fov || 45);
    const h = 2 * Math.tan(fov / 2) * dist;
    const w = h * (camera.aspect || 1);
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    root.position.copy(camera.position).addScaledVector(forward, dist);
    root.quaternion.copy(camera.quaternion);
    // 相機 local +z 是背面；天空平面置於 local z=0 即位於鏡頭前方。
    backdrop.scale.set(w * 1.04, h * 1.04, 1);
    stars.scale.set(w, h, 1);
    const sx = (x - 0.5) * w,
      sy = (0.5 - y) * h;
    aurora.scale.set(w * 1.14, h * 0.76, 1);
    // x/y 為光簾的視覺中心；寬度仍延伸至畫面邊緣。
    aurora.position.set(sx * 0.48, sy * 0.36 + h * 0.08, 0.02);
    const moonSize = kind === 'moonlight' ? mix(0.025, 0.13, amount) : mix(0.04, 0.47, amount);
    moon.scale.setScalar(Math.min(w, h) * moonSize);
    moon.position.set(sx, mix(0, sy, moonRise), 0.04);
    meteor.scale.set(w, h, 1);
    meteor.position.set(0, 0, 0.06);
    meteor.material.uniforms.uOrigin.value.set((x - 0.5) / 1.16, (0.5 - y) / 0.7);
  }

  function clear() {
    for (const item of Object.values(items)) item.visible = false;
  }

  function render(kind, t = 0, options = {}) {
    if (disposed) return;
    const x = clamp(options.x ?? 0.5),
      y = clamp(options.y ?? 0.23);
    const amount = clamp(options.amount ?? 1),
      variant = clamp(options.variant ?? 0, 0, 2);
    const soft = options.soft ? 1 : 0,
      preset = !!options.preset;
    const duration = Math.max(0.1, Number(options.duration) || 24);
    const localT = preset ? ((t % duration) + duration) % duration : Math.max(0, t);
    const phase = localT / duration;
    const enterExit = preset ? cueEnvelope(phase) : 1;
    const moonRise = preset ? THREE.MathUtils.smoothstep(phase, 0.04, 0.42) : 1;
    const movingY = kind === 'moonlight' && preset ? clamp(y + Math.sin(phase * Math.PI * 2) * 0.035) : y;
    clear();
    layout(x, movingY, kind, amount, moonRise);
    backdrop.visible = true;
    for (const item of Object.values(items)) {
      const u = item.material?.uniforms;
      if (u?.uTime) u.uTime.value = localT;
      if (u?.uAmount) u.uAmount.value = amount;
      if (u?.uSoft) u.uSoft.value = soft;
      if (u?.uVariant) u.uVariant.value = variant;
      if (u?.uSize) u.uSize.value = 1;
    }
    if (kind === 'aurora') {
      aurora.visible = true;
      stars.visible = true;
      aurora.material.uniforms.uAmount.value = amount * enterExit;
      stars.material.uniforms.uAmount.value = amount * 0.72 * enterExit;
    } else if (kind === 'moon') {
      moon.visible = true;
      stars.visible = true;
      moon.material.uniforms.uAmount.value = amount > 0 ? 1 : 0;
      stars.material.uniforms.uAmount.value = amount * 0.68;
    } else if (kind === 'meteor') {
      meteor.visible = true;
      stars.visible = true;
      // 預設演出先鋪星海，後段進入密集流星高潮；自由點擊 t=0 則立即可見。
      const crescendo = preset ? smoothPulse(localT / duration, 0.18, 0.94) : 1;
      meteor.material.uniforms.uAmount.value = amount * crescendo;
      meteor.material.uniforms.uManual.value = preset ? 0 : 1;
      stars.material.uniforms.uAmount.value = amount * mix(0.42, 1, crescendo);
    } else if (kind === 'moonlight') {
      moon.visible = true;
      stars.visible = true;
      moon.material.uniforms.uAmount.value = amount > 0 ? 0.74 : 0;
      stars.material.uniforms.uAmount.value = amount * 0.82;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    scene.remove(root);
    const geometries = new Set();
    root.traverse((o) => {
      if (o.geometry) geometries.add(o.geometry);
      o.material?.dispose();
    });
    for (const g of geometries) g.dispose();
  }
  return { render, clear, dispose };
}

function smoothPulse(t, start, end) {
  const up = THREE.MathUtils.smoothstep(t, start, start + 0.18);
  const down = 1 - THREE.MathUtils.smoothstep(t, end - 0.08, end);
  return Math.max(0.16, up * down);
}

function cueEnvelope(t) {
  return THREE.MathUtils.smoothstep(t, 0.05, 0.22) * (1 - THREE.MathUtils.smoothstep(t, 0.82, 0.98));
}
