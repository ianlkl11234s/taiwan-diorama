import * as THREE from 'three';
import { SPARK_CLOCK_SECONDS, sparkRandom, shellVector } from './spark101.js';
import './fireworks.css';

const SCALE = 0.001;
const MAX_PARTICLES = 1800;
const MAX_CUES = 48;
const MAX_FREE_HISTORY = 16;
const PALETTES = {
  gold: { label: '暖金', colors: [0xffbd57, 0xffefbd, 0xff6d49] },
  jade: { label: '玉綠', colors: [0x67f6b2, 0xc7ffe0, 0x4ab7ff] },
  rose: { label: '玫紅', colors: [0xff5f83, 0xffc3d0, 0xffa64f] },
};
const FORMS = { chrysanthemum: '菊花', ring: '環形', palm: '棕櫚' };
const PALETTE_IDS = Object.keys(PALETTES);
const FORM_IDS = Object.keys(FORMS);

function defaultReducedMotion() {
  return matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function createParticles() {
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const colors = new Float32Array(MAX_PARTICLES * 3);
  const starts = new Float32Array(MAX_PARTICLES);
  const lives = new Float32Array(MAX_PARTICLES);
  const velocities = new Float32Array(MAX_PARTICLES * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aStart', new THREE.BufferAttribute(starts, 1));
  geometry.setAttribute('aLife', new THREE.BufferAttribute(lives, 1));
  geometry.setAttribute('aVelocity', new THREE.BufferAttribute(velocities, 3));
  geometry.setDrawRange(0, 0);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexColors: true,
    uniforms: { clock: { value: -99 }, pixels: { value: 1 }, reduced: { value: 0 } },
    vertexShader: `
      attribute float aStart, aLife;
      attribute vec3 aVelocity;
      uniform float clock, pixels, reduced;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        float age = clock - aStart;
        if (aLife<=0. || age < 0. || age > aLife) { gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; return; }
        vec3 p = position + aVelocity * age;
        p.y -= .012 * age * age;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(pixels * projectionMatrix[1][1] * mix(.004,.008,1.-reduced) / max(.1,-2.*mv.z), mix(4.6,2.0,reduced), 14.);
        vColor = color * mix(2.15,1.,reduced);
        vFade = (1.-smoothstep(aLife*.56,aLife,age)) * smoothstep(0.,.15,age) * mix(1.,.54,reduced);
      }`,
    fragmentShader: `
      varying vec3 vColor;
      varying float vFade;
      void main() {
        float d = dot(gl_PointCoord-.5, gl_PointCoord-.5);
        if (d > .25) discard;
        gl_FragColor = vec4(vColor, vFade * exp(-15. * d));
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 8;
  points.onBeforeRender = renderer => { material.uniforms.pixels.value = renderer.domElement.height; };
  return { points, geometry, material, positions, colors, starts, lives, velocities };
}

function makeNumberMarker(number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  context.fillStyle = '#12111bd9';
  context.beginPath();
  context.arc(32, 32, 27, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = '#ffe0a0';
  context.lineWidth = 4;
  context.stroke();
  context.fillStyle = '#fff7df';
  context.font = 'bold 31px system-ui';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(number, 32, 34);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, depthWrite: false }));
  sprite.scale.set(.045, .045, 1);
  return sprite;
}

function velocityForForm(random, form, angle, speed) {
  if (form === 'ring') {
    return new THREE.Vector3(Math.cos(angle) * speed, (random() - .5) * speed * .16, Math.sin(angle) * speed);
  }
  if (form === 'palm') {
    const arm = angle + (random() - .5) * .14;
    return new THREE.Vector3(Math.cos(arm) * speed * .62, speed * (.28 + random() * .55), Math.sin(arm) * speed * .62);
  }
  return new THREE.Vector3(...shellVector(random, angle, speed, false));
}

export function createFireworks({ model, camera, renderer, canvas = renderer?.domElement, panel = document.querySelector('#fireworksPanel'), terrain, buildings, ground, redraw = () => {}, reducedMotion = defaultReducedMotion(), lowPower = false, onEnable } = {}) {
  if (!model || !camera || !renderer || !canvas || !panel) {
    throw new Error('createFireworks requires model, camera, renderer, canvas, and #fireworksPanel');
  }

  const root = new THREE.Group();
  const markers = new THREE.Group();
  const particles = createParticles();
  const raycaster = new THREE.Raycaster();
  const planeHit = new THREE.Vector3();
  root.add(particles.points, markers);
  model.add(root);

  let enabled = false;
  let disposed = false;
  let lowFlash = !!reducedMotion;
  let mode = 'free';
  let freeHistory = [];
  let cue = [];
  let cueUndo = [];
  let selectedCue = -1;
  let pointTarget = null;
  let activeCue = null;
  let particleCursor = 0;
  let particleEnd = -Infinity;
  let frozenClock = null;
  let down = null;
  let autoIndex = 0;

  panel.hidden = false;
  panel.innerHTML = `<fieldset class="fireworks-controls">
    <legend hidden>互動煙火</legend>
    <div class="fireworks-tabs" role="tablist" aria-label="煙火模式">
      <button type="button" role="tab" data-tab="free" aria-selected="true">自由點放</button>
      <button type="button" role="tab" data-tab="cue" aria-selected="false">編排</button>
    </div>
    <p data-status aria-live="polite">點擊任何模型表面，即刻施放。</p>
    <section data-pane="free">
      <p class="fireworks-hint">色彩與造型會自動輪替；屋頂與地面都可點放。</p>
      <div class="fireworks-actions">
        <button type="button" data-action="convert" disabled>加入編排</button>
        <button type="button" data-action="free-undo" disabled>復原</button>
        <button type="button" data-action="free-clear" disabled>清空</button>
      </div>
      <small data-free-count>尚無最近點放。</small>
    </section>
    <section data-pane="cue" hidden>
      <div class="fireworks-actions">
        <button type="button" data-action="add-point">新增位置</button>
        <button type="button" data-action="replay" disabled>▶ 播放</button>
        <button type="button" data-action="cue-undo" disabled>復原</button>
        <button type="button" data-action="cue-clear" disabled>清空</button>
      </div>
      <ol class="fireworks-cue" data-cue aria-label="煙火編排列表"></ol>
      <section class="fireworks-editor" data-editor hidden>
        <h3 data-editor-title>編排點</h3>
        <label>色系 <select data-edit="palette">${Object.entries(PALETTES).map(([id, p]) => `<option value="${id}">${p.label}</option>`).join('')}</select></label>
        <label>造型 <select data-edit="form">${Object.entries(FORMS).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></label>
        <label>高度 <input data-edit="height" type="range" min="45" max="210" step="5"><output data-edit-height></output></label>
        <label>與下一發間隔 <input data-edit="gap" type="number" min=".2" max="8" step=".1"> 秒</label>
        <div class="fireworks-actions">
          <button type="button" data-action="reselect">重新選點</button>
          <button type="button" data-action="delete">刪除</button>
        </div>
      </section>

      <small>編排中顯示位置編號；可點清單選取後調整。</small>
    </section>
    <label><input type="checkbox" data-low-flash${lowFlash ? ' checked' : ''}> 低閃光</label>
  </fieldset>`;

  const select = selector => panel.querySelector(selector);
  const status = select('[data-status]');
  const cueList = select('[data-cue]');
  const editor = select('[data-editor]');
  const editorTitle = select('[data-editor-title]');
  const inputs = Object.fromEntries([...panel.querySelectorAll('[data-edit]')].map(input => [input.dataset.edit, input]));
  const editHeightOutput = select('[data-edit-height]');
  const buttons = Object.fromEntries([...panel.querySelectorAll('[data-action]')].map(button => [button.dataset.action, button]));
  const tabs = [...panel.querySelectorAll('[data-tab]')];

  const disposeMarkers = () => {
    while (markers.children.length) {
      const marker = markers.children.pop();
      marker.material.map.dispose();
      marker.material.dispose();
    }
  };
  const renderMarkers = () => {
    disposeMarkers();
    cue.forEach((burst, index) => {
      const marker = makeNumberMarker(index + 1);
      marker.position.set(burst.x * SCALE, burst.floor + .014, -burst.y * SCALE);
      marker.material.sizeAttenuation=false;
      marker.scale.setScalar(index===selectedCue?.024:.017);
      marker.renderOrder=index===selectedCue?12:9;
      if(index===selectedCue) marker.material.color.set(0xffcd70);
      markers.add(marker);
    });
    markers.visible = enabled && mode === 'cue';
  };
  function rememberCue() {
    activeCue=null;
    cueUndo.push({items:structuredClone(cue),index:selectedCue});
    if(cueUndo.length>20) cueUndo.shift();
  }
  const refreshFree = () => {
    const count = freeHistory.length;
    select('[data-free-count]').textContent = count ? `保留最近 ${count} 個點放；可一次加入編排。` : '尚無最近點放。';
    buttons.convert.disabled = !count;
    buttons['free-undo'].disabled = !count;
    buttons['free-clear'].disabled = !count;
  };
  const refreshCue = () => {
    buttons.replay.disabled = !cue.length;
    buttons['cue-undo'].disabled = !cueUndo.length;
    buttons['cue-clear'].disabled = !cue.length;
    cueList.replaceChildren(...cue.map((burst, index) => {
      const item = document.createElement('li');
      item.className = index === selectedCue ? 'is-selected' : '';
      item.innerHTML = `<button type="button" data-cue-index="${index}"><b>${index + 1}</b><span>${PALETTES[burst.palette].label}・${FORMS[burst.form]}</span><small>${burst.height} m　${burst.gap} 秒</small></button>`;
      item.querySelector('button').onclick = () => { selectedCue = index; refreshCue(); redraw(); };
      return item;
    }));
    const row=cueList.children[selectedCue];
    if(row && row.offsetTop>=0) {
      const delta=row.getBoundingClientRect().top-cueList.getBoundingClientRect().top;
      if(delta<0 || delta+row.offsetHeight>cueList.clientHeight) cueList.scrollTop+=delta;
    }
    const burst = cue[selectedCue];
    editor.hidden = !burst;
    if (burst) {
      editorTitle.textContent = `第 ${selectedCue + 1} 發`;
      inputs.palette.value = burst.palette;
      inputs.form.value = burst.form;
      inputs.height.value = burst.height;
      editHeightOutput.textContent = `${burst.height} m`;
      inputs.gap.value = burst.gap;
    }
    renderMarkers();
  };
  const refresh = () => {
    status.textContent = pointTarget === 'new' ? '請點模型表面，新增編排位置。' : pointTarget === 'replace' ? '請點模型表面，重新選擇位置。' : mode === 'free' ? '點擊任何模型表面，即刻施放。' : '點模型加入煙火，點清單編輯位置與時間。';
    tabs.forEach(tab => tab.setAttribute('aria-selected', String(tab.dataset.tab === mode)));
    select('[data-pane="free"]').hidden = mode !== 'free';
    select('[data-pane="cue"]').hidden = mode !== 'cue';
    refreshFree();
    refreshCue();
  };

  const makeBurst = source => ({
    x: source.x,
    y: source.y,
    floor: source.floor,
    height: source.height ?? 120,
    palette: source.palette ?? PALETTE_IDS[autoIndex % PALETTE_IDS.length],
    form: source.form ?? FORM_IDS[autoIndex++ % FORM_IDS.length],
    gap: Math.max(.2, Number(source.gap) || 1.4),
    seed: source.seed ?? Math.floor(Math.random() * 0xffffffff),
  });
  const touchAttributes = () => Object.values(particles.geometry.attributes).forEach(attribute => { attribute.needsUpdate = true; });
  const clearParticles = () => {
    particleCursor = 0;
    particleEnd = -Infinity;
    particles.positions.fill(0);
    particles.colors.fill(0);
    particles.starts.fill(0);
    particles.lives.fill(0);
    particles.velocities.fill(0);
    particles.geometry.setDrawRange(0, 0);
    touchAttributes();
  };
  const addParticles = (burst, at) => {
    const count = lowFlash || lowPower ? 42 : 84;
    const random = sparkRandom(burst.seed);
    const swatches = PALETTES[burst.palette].colors;
    let maxLife = 0;
    for (let indexInBurst = 0; indexInBurst < count; indexInBurst++) {
      const index = particleCursor++ % MAX_PARTICLES;
      const speed = lowFlash ? .047 : .09;
      const color = new THREE.Color(swatches[indexInBurst % swatches.length]);
      const velocity = velocityForForm(random, burst.form, 2 * Math.PI * indexInBurst / count, speed);
      particles.positions.set([burst.x * SCALE, burst.floor + burst.height * SCALE, -burst.y * SCALE], index * 3);
      particles.velocities.set([velocity.x, velocity.y, velocity.z], index * 3);
      particles.colors.set([color.r, color.g, color.b], index * 3);
      particles.starts[index] = at;
      particles.lives[index] = lowFlash ? .82 + random() * .38 : 1.25 + random() * .75;
      maxLife = Math.max(maxLife, particles.lives[index]);
    }
    particles.geometry.setDrawRange(0, MAX_PARTICLES);
    touchAttributes();
    particleEnd = Math.max(particleEnd, at + maxLife);
  };
  const launchFree = location => {
    frozenClock = null;
    const burst = makeBurst(location);
    burst.first=particleCursor;
    freeHistory.push(burst);
    if (freeHistory.length > MAX_FREE_HISTORY) freeHistory.shift();
    addParticles(burst, performance.now() * SPARK_CLOCK_SECONDS);
    burst.end=particleCursor;
    refreshFree();
    redraw();
  };
  const addCue = location => {
    rememberCue();
    const burst = makeBurst(location);
    if (cue.length === MAX_CUES) cue.shift();
    cue.push(burst);
    selectedCue = cue.length - 1;
    refreshCue();
    redraw();
  };
  const pointAtEvent = event => {
    const rect = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
    const surfaces = [buildings, terrain].filter(Boolean);
    const surface = surfaces.length ? raycaster.intersectObjects(surfaces, true)[0] : null;
    if (surface) return model.worldToLocal(surface.point.clone());
    if (surfaces.length) return null;
    if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), planeHit)) return null;
    return model.worldToLocal(planeHit.clone());
  };
  const locationFromPoint = point => {
    const x = point.x / SCALE;
    const y = -point.z / SCALE;
    return { x, y, floor: point.y };
  };
  const onDown = event => { if (enabled && event.button === 0) down = [event.clientX, event.clientY]; };
  const onUp = event => {
    if (!down || !enabled || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) { down = null; return; }
    down = null;
    const point = pointAtEvent(event);
    if (!point) { status.textContent = '找不到可用模型表面。'; redraw(); return; }
    const location = locationFromPoint(point);
    if (mode === 'free') {
      activeCue=null;
      launchFree(location);
      return;
    }
    if (pointTarget === 'replace' && cue[selectedCue]) {
      rememberCue();
      Object.assign(cue[selectedCue], location);
      pointTarget = null;
      refresh();
      redraw();
      return;
    }
    if (pointTarget === 'new') {
      pointTarget = null;
      addCue(location);
      refresh();
      return;
    }
    addCue(location);
    refresh();
  };
  canvas.addEventListener('pointerdown', onDown, true);
  canvas.addEventListener('pointerup', onUp, true);

  tabs.forEach(tab => {
    tab.onclick = () => { mode = tab.dataset.tab; pointTarget = null; activeCue=null; clearParticles(); refresh(); redraw(); };
  });
  for(const field of Object.values(inputs)) field.addEventListener('focus',rememberCue);
  inputs.height.onchange=refreshCue;
  inputs.palette.onchange = () => { if (cue[selectedCue]) { cue[selectedCue].palette = inputs.palette.value; refreshCue(); redraw(); } };
  inputs.form.onchange = () => { if (cue[selectedCue]) { cue[selectedCue].form = inputs.form.value; refreshCue(); redraw(); } };
  inputs.height.oninput = () => { if (cue[selectedCue]) { cue[selectedCue].height = Number(inputs.height.value); editHeightOutput.textContent = `${inputs.height.value} m`; renderMarkers(); redraw(); } };
  inputs.gap.onchange = () => { if (cue[selectedCue]) { cue[selectedCue].gap = Math.max(.2, Number(inputs.gap.value) || 1.4); refreshCue(); redraw(); } };
  select('[data-low-flash]').onchange = event => { lowFlash = event.target.checked; };
  buttons.replay.onclick = () => api.playCue();
  buttons.convert.onclick = () => {
    rememberCue();
    freeHistory.forEach(burst => { if (cue.length === MAX_CUES) cue.shift(); cue.push({ ...burst, gap: 1.4 }); });
    freeHistory=[];
    selectedCue = cue.length - 1;
    mode = 'cue';
    refresh();
    redraw();
  };
  buttons['free-undo'].onclick = () => {
    const last=freeHistory.pop();
    if (last) {
      for(let n=last.first;n<last.end;n++) particles.lives[n%MAX_PARTICLES]=0;
      particles.geometry.attributes.aLife.needsUpdate=true;
    }
    refreshFree(); redraw();
  };
  buttons['free-clear'].onclick = () => { freeHistory = []; clearParticles(); refreshFree(); redraw(); };
  buttons['cue-undo'].onclick=()=>{
    const previous=cueUndo.pop();
    if(!previous) return;
    activeCue=null;
    cue=previous.items;
    selectedCue=previous.index;
    pointTarget=null;
    clearParticles(); refresh(); redraw();
  };
  buttons['cue-clear'].onclick = () => { rememberCue(); cue = []; selectedCue = -1; pointTarget = null; activeCue = null; clearParticles(); refresh(); redraw(); };
  buttons['add-point'].onclick = () => { pointTarget = 'new'; refresh(); };
  buttons.reselect.onclick = () => { if (cue[selectedCue]) { pointTarget = 'replace'; refresh(); } };
  buttons.delete.onclick = () => {
    rememberCue();
    cue.splice(selectedCue,1);
    selectedCue = Math.min(selectedCue, cue.length - 1);
    pointTarget = null;
    refresh();
    redraw();
  };

  const api = {
    seedSequence() {
      if (cue.length) return;
      const bounds=canvas.getBoundingClientRect();
      for(const [u,v,h] of [[.38,.54,125],[.56,.55,145],[.47,.47,180],[.61,.51,130],[.43,.56,155],[.5,.52,195]]) {
        const hit=pointAtEvent({clientX:bounds.left+u*bounds.width,clientY:bounds.top+v*bounds.height});
        if (hit) cue.push(makeBurst({...locationFromPoint(hit),height:h,gap:1.15}));
      }
      if(cue.length) selectedCue=0;
      refresh();
    },
    get queue() { return cue.map(burst => ({ ...burst })); },
    get count() { return cue.length; },
    setEnabled(on) {
      enabled = !!on;
      canvas.style.cursor = enabled ? 'crosshair' : '';
      if (!enabled) { activeCue = null; pointTarget=null; clearParticles(); }
      else { frozenClock=null; refresh(); }
      markers.visible = enabled && mode === 'cue';
      onEnable?.(enabled);
      redraw();
    },
    clear: () => buttons['cue-clear'].click(),
    replay: () => api.playCue(),
    playCue() {
      if (!cue.length) return false;
      frozenClock = null;
      clearParticles();
      markers.visible=false;
      status.textContent='播放編排中…';
      activeCue = { items: cue.map(burst => ({ ...burst })), index: 0, start: null, offset: 0 };
      redraw();
      return true;
    },
    seekCue(seconds) {
      activeCue = null;
      clearParticles();
      if (seconds == null || !cue.length) {
        frozenClock = null;
        redraw();
        return false;
      }
      frozenClock = 0;
      particles.material.uniforms.reduced.value=lowFlash?1:0;
      let offset = 0;
      for (const burst of cue) {
        if (seconds >= offset && seconds-offset<=2) addParticles(burst, -(seconds - offset));
        offset += burst.gap;
      }
      particles.material.uniforms.clock.value = frozenClock;
      redraw();
      return true;
    },
    update(now) {
      if (disposed || frozenClock !== null) return false;
      const seconds = now * SPARK_CLOCK_SECONDS;
      particles.material.uniforms.clock.value = seconds;
      particles.material.uniforms.reduced.value = lowFlash ? 1 : 0;
      if (activeCue) {
        if (activeCue.start === null) activeCue.start = seconds;
        const elapsed = seconds - activeCue.start;
        while (activeCue.index < activeCue.items.length && elapsed >= activeCue.offset) {
          const burst = activeCue.items[activeCue.index++];
          addParticles(burst, seconds - (elapsed - activeCue.offset));
          activeCue.offset += burst.gap;
          status.textContent = `播放中 · 第 ${activeCue.index} / ${activeCue.items.length} 發`;
        }
        if (activeCue.index===activeCue.items.length && seconds>=particleEnd) {
          activeCue=null;
          status.textContent='播放完成 · 可點選清單調整。';
          markers.visible=enabled && mode==='cue';
          redraw();
        }
      }
      return enabled && (activeCue !== null || seconds < particleEnd);
    },
    dispose() {
      disposed = true;
      canvas.removeEventListener('pointerdown', onDown, true);
      canvas.removeEventListener('pointerup', onUp, true);
      disposeMarkers();
      model.remove(root);
      particles.geometry.dispose();
      particles.material.dispose();
      panel.replaceChildren();
    },
  };
  refresh();
  return api;
}
