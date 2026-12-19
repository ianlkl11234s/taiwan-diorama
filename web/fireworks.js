import * as THREE from 'three';
import { SPARK_CLOCK_SECONDS, sparkRandom, shellVector } from './spark101.js';
import './fireworks.css';

const SCALE = 0.001;
const MAX_PARTICLES = 3200;
const MAX_CUES = 48;
const MAX_FREE_HISTORY = 16;
const PALETTES = {
  gold: { label: '暖金', colors: [0xffbd57, 0xffefbd, 0xff6d49] },
  jade: { label: '玉綠', colors: [0x67f6b2, 0xc7ffe0, 0x4ab7ff] },
  rose: { label: '玫紅', colors: [0xff5f83, 0xffc3d0, 0xffa64f] },
};
const FORMS = { chrysanthemum: '菊花', ring: '環形', palm: '棕櫚', willow: '垂柳', twin: '雙環', spiral: '螺旋', giant: '四尺玉' };
const PALETTE_IDS = Object.keys(PALETTES);
const FORM_IDS = Object.keys(FORMS);

// Times are seconds from the first launch. Lanes run from -2 to 2 across the view.
const SHOWS = [
  {
    name: '金柳夜雨', mood: '慢起・垂柳交疊', shot: {pushUntil:8, sweep:6.5, turn:14},
    cues: [
      [0,0,'willow'], [3,-1,'ring'], [4.2,1,'ring'], [6.5,0,'palm'],
      [8,-2,'willow'], [8.4,2,'willow'], [10.8,0,'chrysanthemum','rose'],
      [12,-2,'palm'], [12.5,-1,'palm'], [13,0,'palm'], [13.5,1,'palm'], [14,2,'palm'],
      [15,-1,'willow'], [15,1,'willow'], [15.5,0,'willow','gold',270],
      [19,0,'giant'],
    ],
  },
  {
    name: '潮汐雙映', mood: '左右對放・雙環', shot: {pushUntil:6, sweep:1, turn:-24},
    cues: [
      [0,-1,'ring','jade'], [.9,1,'ring','jade'], [2.4,0,'twin','rose'],
      [4,-2,'spiral','jade'], [4,2,'spiral','jade'], [6,-1,'twin'], [6,1,'twin'],
      [8.5,0,'willow','jade',245],
      [11,-2,'ring','rose'], [11,2,'ring','rose'], [11.7,-1,'ring'], [11.7,1,'ring'],
      [12.4,0,'twin','jade',260], [14,-1,'spiral'], [14,1,'spiral'],
      [15,-2,'chrysanthemum','jade'], [15,2,'chrysanthemum','jade'],
      [15.5,0,'twin','rose',290], [18.5,0,'giant','jade'],
    ],
  },
  {
    name: '萬華齊放', mood: '追逐・連發高潮', shot: {pushUntil:9.5, sweep:7.5, turn:30},
    cues: [
      [0,0,'chrysanthemum','rose'], [2,-2,'spiral'], [3,2,'spiral'],
      [5,0,'willow','rose',240], [7.5,-1,'twin','jade'], [7.5,1,'twin','jade'],
      [9.5,-2,'palm'], [10,-1,'palm'], [10.5,0,'palm'], [11,1,'palm'], [11.5,2,'palm'],
      [12.5,2,'ring','rose'], [12.9,1,'ring','rose'], [13.3,0,'ring','rose'],
      [13.7,-1,'ring','rose'], [14.1,-2,'ring','rose'],
      [16,-2,'willow'], [16,2,'willow'], [16.5,0,'spiral','jade',265],
      [18,-2,'twin'], [18.3,2,'twin'], [18.6,-1,'twin','rose'], [18.9,1,'twin','rose'],
      [19.2,0,'chrysanthemum','jade',300], [19.5,-2,'willow'], [19.5,2,'willow'],
      [19.8,-1,'willow','rose',240], [19.8,1,'willow','rose',240], [20,0,'willow','gold',320],
      [23.5,0,'giant','rose'],
    ],
  },
];

function defaultReducedMotion() {
  return matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function createParticles(lowPower) {
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const colors = new Float32Array(MAX_PARTICLES * 3);
  const starts = new Float32Array(MAX_PARTICLES);
  const lives = new Float32Array(MAX_PARTICLES);
  const velocities = new Float32Array(MAX_PARTICLES * 3);
  // A single draw reuses the same spark trajectory for all samples of its tail.
  const paths = new Float32Array(MAX_PARTICLES * 3);
  const geometry = new THREE.InstancedBufferGeometry();
  const samples = lowPower ? 9 : 28;
  const trail = new Float32Array(samples * 3);
  for (let i = 0; i < samples; i++) trail[3 * i] = i / samples;
  geometry.setAttribute('position', new THREE.BufferAttribute(trail, 3));
  geometry.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(positions, 3));
  geometry.setAttribute('aPath', new THREE.InstancedBufferAttribute(paths, 3));
  geometry.setAttribute('color', new THREE.InstancedBufferAttribute(colors, 3));
  geometry.setAttribute('aStart', new THREE.InstancedBufferAttribute(starts, 1));
  geometry.setAttribute('aLife', new THREE.InstancedBufferAttribute(lives, 1));
  geometry.setAttribute('aVelocity', new THREE.InstancedBufferAttribute(velocities, 3));
  geometry.instanceCount = 0;
  geometry.setDrawRange(0, 1);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexColors: true,
    uniforms: { clock: { value: -99 }, pixels: { value: 1 }, reduced: { value: 0 } },
    vertexShader: `
      attribute float aStart, aLife;
      attribute vec3 aVelocity, aOrigin, aPath;
      uniform float clock, pixels, reduced;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        float age = clock - aStart;
        float f = position.x;
        if ((aPath.z == 0. && f > 0.) || aLife<=0. || age < 0. || age > aLife) { gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; return; }
        float t = age - f * min(age * .57, aPath.z);
        float travel = aPath.x > 0. ? (1. - exp(-aPath.x * t)) / aPath.x : t;
        vec3 p = aOrigin + aVelocity * travel;
        p.y -= aPath.y * t * t;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(pixels * projectionMatrix[1][1] * mix(.004,.008,1.-reduced) / max(.1,-2.*mv.z), mix(4.6,2.0,reduced), 14.);
        if (f > 0.) gl_PointSize *= .78 - .44 * f;
        vColor = color * mix(2.15,1.,reduced);
        vFade = (1.-smoothstep(aLife*.56,aLife,age)) * smoothstep(0.,.15,age) * mix(1.,.4,reduced);
        if (f > 0.) vFade *= .36 * (1. - f) * smoothstep(.04,.32,age);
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
  return { points, geometry, material, positions, colors, starts, lives, velocities, paths };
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

export function createFireworks({ model, camera, renderer, canvas = renderer?.domElement, panel = document.querySelector('#fireworksPanel'), terrain, buildings, ground, redraw = () => {}, reducedMotion = defaultReducedMotion(), lowPower = false, directFestival, onEnable, record } = {}) {
  if (!model || !camera || !renderer || !canvas || !panel) {
    throw new Error('createFireworks requires model, camera, renderer, canvas, and #fireworksPanel');
  }

  const root = new THREE.Group();
  const markers = new THREE.Group();
  const particles = createParticles(lowPower);
  const raycaster = new THREE.Raycaster();
  const planeHit = new THREE.Vector3();
  root.add(particles.points, markers);
  model.add(root);

  let enabled = false;
  let disposed = false;
  let lowFlash = !!reducedMotion;
  let mode = 'show';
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
  let selectedShow = -1;
  const fx = { scale: 1, afterglow: 1, count: 1 };

  panel.hidden = false;
  panel.innerHTML = `<fieldset class="fireworks-controls">
    <legend hidden>互動煙火</legend>
    <div class="fireworks-tabs" role="tablist" aria-label="煙火模式">
      <button type="button" role="tab" data-tab="show" aria-selected="true">花火大會</button>
      <button type="button" role="tab" data-tab="free" aria-selected="false">自由點放</button>
      <button type="button" role="tab" data-tab="cue" aria-selected="false">編排</button>
    </div>
    <p data-status aria-live="polite">點擊任何模型表面，即刻施放。</p>
    <section data-pane="show" class="festival">
      ${SHOWS.map(({name,mood,cues},i) => `<button type="button" data-show="${i}" aria-pressed="false">
        <span>${name}</span><small>${mood} · 約 ${Math.round(cues.at(-1)[0]+4.7)} 秒</small><strong>▶ 播放</strong>
      </button>`).join('')}
    </section>
    <section data-pane="free">
      <div class="fireworks-shape" role="group" aria-label="煙火造型">
        ${Object.entries({auto:'自動輪替', ...FORMS}).map(([id,name]) => `<button type="button" data-form="${id}" aria-pressed="${id === 'auto'}">${name}</button>`).join('')}
      </div>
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
        <label>高度 <input data-edit="height" type="range" min="45" max="600" step="5"><output data-edit-height></output></label>
        <label>與下一發間隔 <input data-edit="gap" type="number" min="0" max="8" step=".1"> 秒</label>
        <div class="fireworks-actions">
          <button type="button" data-action="reselect">重新選點</button>
          <button type="button" data-action="delete">刪除</button>
        </div>
      </section>

      <small>編排中顯示位置編號；可點清單選取後調整。</small>
    </section>
    <div class="festival-options">
      <label data-camera-option><input type="checkbox" data-show-camera${reducedMotion ? '' : ' checked'}> 電影運鏡</label>
      <label><input type="checkbox" data-low-flash${lowFlash ? ' checked' : ''}> 低閃光</label>
    </div>
    <details class="wonder-advanced">
      <summary>進階調整</summary>
      <label>爆炸規模 <input data-fx="scale" type="range" min=".55" max="1.7" step=".05" value="1"><output data-fx-output="scale">100%</output></label>
      <label>餘光時間 <input data-fx="afterglow" type="range" min=".5" max="2.5" step=".1" value="1"><output data-fx-output="afterglow">正常</output></label>
      <label>點一次齊發 <input data-fx="count" type="number" min="1" max="5" step="1" value="1"> 發</label>
      <div class="fireworks-actions">
        <button type="button" data-action="defaults">恢復預設</button>
        <button type="button" data-action="record">加入電影</button>
      </div>
    </details>
  </fieldset>`;

  const select = selector => panel.querySelector(selector);
  const status = select('[data-status]');
  const showCamera = select('[data-show-camera]');
  const cueList = select('[data-cue]');
  const editor = select('[data-editor]');
  const editorTitle = select('[data-editor-title]');
  const inputs = Object.fromEntries([...panel.querySelectorAll('[data-edit]')].map(input => [input.dataset.edit, input]));
  const editHeightOutput = select('[data-edit-height]');
  const buttons = Object.fromEntries([...panel.querySelectorAll('[data-action]')].map(button => [button.dataset.action, button]));
  const tabs = [...panel.querySelectorAll('[data-tab]')];
  const fxInputs = Object.fromEntries([...panel.querySelectorAll('[data-fx]')].map(input => [input.dataset.fx, input]));
  const fxOutput = name => select(`[data-fx-output="${name}"]`);
  const currentFx = () => ({ ...fx });
  const updateFxUI = () => {
    fxInputs.scale.value = fx.scale;
    fxInputs.afterglow.value = fx.afterglow;
    fxInputs.count.value = fx.count;
    fxOutput('scale').textContent = `${Math.round(fx.scale * 100)}%`;
    fxOutput('afterglow').textContent = fx.afterglow === 1 ? '正常' : `${fx.afterglow.toFixed(1)} 倍`;
  };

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
    displayShow(-1);
    fxInputs.count.closest('label').hidden = mode !== 'free';
    select('[data-camera-option]').hidden = mode !== 'show' || !directFestival;
    select('[data-pane="show"]').hidden = mode !== 'show';
    canvas.style.cursor = enabled && mode !== 'show' ? 'crosshair' : '';
    status.textContent = mode === 'show' ? '點選一場播放，最後以四尺玉收尾。' : pointTarget === 'new' ? '請點模型表面，新增編排位置。' : pointTarget === 'replace' ? '請點模型表面，重新選擇位置。' : mode === 'free' ? '點擊任何模型表面，即刻施放。' : '點模型加入煙火，點清單編輯位置與時間。';
    tabs.forEach(tab => tab.setAttribute('aria-selected', String(tab.dataset.tab === mode)));
    select('[data-pane="free"]').hidden = mode !== 'free';
    select('[data-pane="cue"]').hidden = mode !== 'cue';
    refreshFree();
    refreshCue();
  };

  let freeForm;
  const shapes = panel.querySelectorAll('[data-form]');
  shapes.forEach(button => {
    button.onclick = () => {
      freeForm = button.dataset.form === 'auto' ? undefined : button.dataset.form;
      shapes.forEach(option => option.setAttribute('aria-pressed', String(option === button)));
    };
  });
  const makeBurst = source => {
    const index = autoIndex++;
    const form = source.form ?? FORM_IDS[index % FORM_IDS.length];
    return {
      ...source, form,
      height: source.height ?? (form === 'giant' ? 480 : 120),
      palette: source.palette ?? PALETTE_IDS[index % PALETTE_IDS.length],
      gap: source.gap ?? (form === 'giant' ? 3.8 : 1.4),
      seed: source.seed ?? Math.floor(Math.random() * 0xffffffff),
    };
  };
  const touchAttributes = () => Object.values(particles.geometry.attributes).forEach(attribute => {
    if (attribute.isInstancedBufferAttribute) attribute.needsUpdate = true;
  });
  const clearParticles = () => {
    particleCursor = 0;
    particleEnd = -Infinity;
    particles.positions.fill(0);
    particles.colors.fill(0);
    particles.starts.fill(0);
    particles.lives.fill(0);
    particles.velocities.fill(0);
    particles.geometry.instanceCount = 0;
    particles.geometry.setDrawRange(0, 1);
    touchAttributes();
  };
  const addParticles = (burst, at, fxOptions = fx) => {
    const sparse = lowFlash || lowPower;
    const random = sparkRandom(burst.seed);
    const swatches = PALETTES[burst.palette].colors;
    const color = new THREE.Color();
    const x = burst.x * SCALE, z = -burst.y * SCALE, height = burst.height * SCALE;
    const emit = (v, tint, delay, life, drag = 0, gravity = .012, tail = 0, y = height) => {
      const index = particleCursor++ % MAX_PARTICLES;
      particles.positions.set([x, burst.floor + y, z], index * 3);
      v.multiplyScalar(fxOptions.scale).toArray(particles.velocities, index * 3);
      color.setHex(tint).toArray(particles.colors, index * 3);
      particles.paths.set([drag, gravity, tail], index * 3);
      particles.starts[index] = at + delay;
      particles.lives[index] = life * fxOptions.afterglow;
      particleEnd = Math.max(particleEnd, at + delay + life * fxOptions.afterglow);
    };
    const tau = 2 * Math.PI;
    const giant = burst.form === 'giant';
    if (giant || burst.form === 'willow') {
      // Equal-area rings on a sphere. Each layer opens on its own beat.
      const rise = giant ? .92 : .42;
      emit(new THREE.Vector3(0, height / rise + .09 * rise, 0), 0xffe9ae, 0, rise * 1.04, 0, .09, .28, 0);
      const layers = giant ? [320, 144, 64] : [112];
      layers.forEach((density, layer) => {
        const count = sparse ? density / 2 : density;
        const phase = random() * tau;
        for (let i = 0; i < count; i++) {
          const a = phase + i * 2.39996323;
          const h = (1 - 2 * (i + .5) / count) * (giant ? 1 : .55) + (giant ? 0 : .45);
          const r = Math.sqrt(Math.max(0, 1 - h*h));
          const speed = (giant ? [.47, .297, .143][layer] : .164) * (.95 + random() * .1);
          const v = new THREE.Vector3(r * Math.cos(a), h, r * Math.sin(a)).multiplyScalar(speed);
          const tint = giant && !layer ? (i % 4 ? 0xffaf44 : 0xffedc0)
            : layer === 2 ? 0x659aff : giant && burst.palette === 'gold' ? 0xff5b36 : swatches[i % swatches.length];
          emit(v, tint, rise + layer * .28 + random() * .06,
            (giant ? 3.14 - layer * .62 : 2.17) + random() * .77, .92, giant ? .015 : .031, layer ? .33 : .68);
        }
      });
    } else {
      const count = sparse ? 42 : 84;
      for (let i = 0; i < count; i++) {
        const angle = tau * i / count;
        const tint = swatches[i % swatches.length];
        if (burst.form === 'twin') {
          const v = new THREE.Vector3(Math.cos(angle), .8 * Math.sin(angle), (i % 2 ? .6 : -.6) * Math.sin(angle));
          emit(v.multiplyScalar(.157), swatches[i % 2], 0, 1.95, .56, .012, .14);
        } else if (burst.form === 'spiral') {
          const a = angle * 2 + (i % 2) * Math.PI;
          emit(new THREE.Vector3(Math.cos(a), i / count - .3, Math.sin(a)).multiplyScalar(.165),
            swatches[i % 2], i / count * .95, 1.53, .72, .014, .32);
        } else {
          emit(velocityForForm(random, burst.form, angle, lowFlash ? .047 : .09), tint, 0,
            lowFlash ? .82 + random() * .38 : 1.25 + random() * .75);
        }
      }
    }
    if (giant || ['willow', 'twin', 'spiral'].includes(burst.form)) particles.geometry.setDrawRange(0, Infinity);
    particles.geometry.instanceCount = Math.min(particleCursor, MAX_PARTICLES);
    touchAttributes();
  };
  const launchFree = (location, event) => {
    frozenClock = null;
    const at = performance.now() * SPARK_CLOCK_SECONDS;
    const stride = Math.min(canvas.clientWidth,canvas.clientHeight)*.08;
    for (let index = 0; index < fx.count; index++) {
      const lane = Math.ceil(index/2) * (index%2 ? 1 : -1);
      const hit = lane && pointAtEvent({clientX:event.clientX+lane*stride,clientY:event.clientY});
      const burst = makeBurst({ ...(hit ? locationFromPoint(hit) : location), form: freeForm });
      burst.groupStart = index === 0;
      if (index < fx.count-1) burst.gap = 0;
      burst.first=particleCursor;
      freeHistory.push(burst);
      if (freeHistory.length > MAX_FREE_HISTORY) freeHistory.shift();
      addParticles(burst, at, currentFx());
      burst.end=particleCursor;
    }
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
  // Resolve just five positions once per performance, including on narrow screens.
  function stageShow(show) {
    const rect = canvas.getBoundingClientRect();
    const hit = (u,v) => pointAtEvent({clientX:rect.left + u * rect.width, clientY:rect.top + v * rect.height});
    const center = hit(.5,.5) || hit(.5,.56) || hit(.5,.44);
    if (!center) return null;
    const lanes = new Map([[0, center]]);
    const step = Math.min(.13, .145 * rect.height / rect.width);
    for (const lane of [-1,1,-2,2]) {
      const u = .5 + step * lane;
      lanes.set(lane, hit(u,.5) || hit(u,.55) || lanes.get(Math.trunc(lane / 2)));
    }
    return show.cues.map(([time,lane,form,palette='gold',height],i) => ({
      ...locationFromPoint(lanes.get(lane)), form, palette,
      height: height ?? (form === 'giant' ? 480 : 185 - 25 * Math.abs(lane)),
      gap: (show.cues[i+1]?.[0] ?? time) - time,
      seed: 7919 * (i + 1),
    }));
  }

  const showButtons = [...panel.querySelectorAll('[data-show]')];
  const displayShow = current => {
    showButtons.forEach((button,i) => {
      const playing = i === current;
      button.setAttribute('aria-pressed', String(playing));
      button.querySelector('strong').textContent = playing ? '■ 停止' : '▶ 播放';
    });
  };
  function startPlayback(items, showIndex = -1) {
    frozenClock = null;
    clearParticles();
    markers.visible = false;
    displayShow(showIndex);
    const show = SHOWS[showIndex];
    const shot = show && showCamera.checked ? directFestival?.({
      ...show.shot, items, finale:show.cues.at(-1)[0],
    }) : null;
    activeCue = {items, showIndex, shot, index:0, start:null, offset:0};
    redraw();
  }
  showButtons.forEach((button,i) => {
    button.onclick = () => {
      if (activeCue?.showIndex === i) {
        activeCue = null;
        clearParticles();
        displayShow(-1);
        status.textContent = '已停止，可重新播放。';
        redraw();
        return;
      }
      const items = stageShow(SHOWS[i]);
      if (!items) {
        status.textContent = '請把模型移回畫面中央再播放。';
        return;
      }
      selectedShow = i;
      startPlayback(items, i);
    };
  });

  const onDown = event => { if (enabled && mode !== 'show' && event.button === 0) down = [event.clientX, event.clientY]; };
  const onUp = event => {
    if (!down || !enabled || mode === 'show' || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) { down = null; return; }
    down = null;
    const point = pointAtEvent(event);
    if (!point) { status.textContent = '找不到可用模型表面。'; redraw(); return; }
    const location = locationFromPoint(point);
    if (mode === 'free') {
      activeCue=null;
      launchFree(location,event);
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
  inputs.form.onchange = () => {
    const burst = cue[selectedCue];
    if (!burst) return;
    const giant = inputs.form.value === 'giant';
    if (giant !== (burst.form === 'giant') && burst.height === (giant ? 120 : 480)) burst.height = giant ? 480 : 120;
    if (giant !== (burst.form === 'giant') && burst.gap === (giant ? 1.4 : 3.8)) burst.gap = giant ? 3.8 : 1.4;
    burst.form = inputs.form.value;
    refreshCue();
    redraw();
  };
  inputs.height.oninput = () => { if (cue[selectedCue]) { cue[selectedCue].height = Number(inputs.height.value); editHeightOutput.textContent = `${inputs.height.value} m`; renderMarkers(); redraw(); } };
  inputs.gap.onchange = () => { if (cue[selectedCue]) { cue[selectedCue].gap = Math.max(0, Number(inputs.gap.value) || 0); refreshCue(); redraw(); } };
  select('[data-low-flash]').onchange = event => { lowFlash = event.target.checked; };
  fxInputs.scale.oninput = () => { fx.scale = Number(fxInputs.scale.value); updateFxUI(); };
  fxInputs.afterglow.oninput = () => { fx.afterglow = Number(fxInputs.afterglow.value); updateFxUI(); };
  fxInputs.count.oninput = () => { fx.count = Math.max(1, Math.min(5, Math.round(Number(fxInputs.count.value) || 1))); updateFxUI(); };
  buttons.defaults.onclick = () => { Object.assign(fx, { scale: 1, afterglow: 1, count: 1 }); updateFxUI(); status.textContent = '已恢復煙火預設，保留自由點放與編排內容。'; };
  buttons.replay.onclick = () => api.playCue();
  buttons.convert.onclick = () => {
    rememberCue();
    freeHistory.forEach(burst => { if (cue.length === MAX_CUES) cue.shift(); cue.push({ ...burst }); });
    freeHistory=[];
    selectedCue = cue.length - 1;
    mode = 'cue';
    refresh();
    redraw();
  };
  buttons['free-undo'].onclick = () => {
    while (freeHistory.length) {
      const last=freeHistory.pop();
      for(let n=last.first;n<last.end;n++) particles.lives[n%MAX_PARTICLES]=0;
      particles.geometry.attributes.aLife.needsUpdate=true;
      if (last.groupStart) break;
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

  const sequenceDuration = (items, playbackFx = fx) => {
    const launches = items.slice(0, -1).reduce((total, burst) => total + burst.gap, 0);
    return launches + 5.1 * playbackFx.afterglow;
  };
  const snapshot = (items, source, showIndex = -1) => ({
    source, showIndex, items: structuredClone(items), fx: currentFx(),
    duration: sequenceDuration(items),
  });
  buttons.record.onclick = () => {
    let shot;
    if (mode === 'show') {
      if (selectedShow < 0) { status.textContent = '請先播放一場花火大會，再加入電影。'; return; }
      const items = activeCue?.showIndex===selectedShow ? activeCue.items : stageShow(SHOWS[selectedShow]);
      if (!items) { status.textContent = '請把模型移回畫面中央再加入電影。'; return; }
      shot = snapshot(items, 'show', selectedShow);
    } else if (mode === 'cue' && cue.length) {
      shot = snapshot(cue, 'cue');
    } else if (mode === 'free' && freeHistory.length) {
      shot = snapshot(freeHistory, 'free');
    } else {
      status.textContent = '目前沒有可加入電影的煙火。';
      return;
    }
    if (typeof record !== 'function') { status.textContent = '電影錄製功能尚未啟用。'; return; }
    record({ kind: 'fire', name: '煙火', turn: mode==='show' && showCamera.checked ? 15 : 0, options: shot });
    status.textContent = '已將目前煙火快照加入電影。';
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
    pointAtEvent,
    releaseShot() {
      if (activeCue) activeCue.shot = null;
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
      status.textContent='播放編排中…';
      startPlayback(cue.map(burst => ({ ...burst })));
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
        if (seconds >= offset && seconds - offset <= 5.1 * fx.afterglow) addParticles(burst, -(seconds - offset));
        offset += burst.gap;
      }
      particles.material.uniforms.clock.value = frozenClock;
      redraw();
      return true;
    },
    seekShow(options, progress) {
      activeCue = null;
      clearParticles();
      if (!options?.items || progress == null) {
        frozenClock = null;
        redraw();
        return false;
      }
      const playbackFx = { ...fx, ...options.fx };
      const seconds = Math.max(0, Math.min(1, Number(progress) || 0)) * (options.duration ?? sequenceDuration(options.items, playbackFx));
      frozenClock = 0;
      particles.material.uniforms.reduced.value = lowFlash ? 1 : 0;
      let offset = 0;
      for (const burst of options.items) {
        if (seconds >= offset && seconds - offset <= 5.1 * playbackFx.afterglow) addParticles(burst, -(seconds - offset), playbackFx);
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
        activeCue.shot?.(elapsed);
        while (activeCue.index < activeCue.items.length && elapsed >= activeCue.offset) {
          const burst = activeCue.items[activeCue.index++];
          addParticles(burst, seconds - (elapsed - activeCue.offset), fx);
          activeCue.offset += burst.gap;
          const show = SHOWS[activeCue.showIndex];
          const title = show ? show.name : '播放中';
          status.textContent = show && burst.form === 'giant' ? `${title} · 終章 四尺玉` :
            `${title} · 第 ${activeCue.index} / ${activeCue.items.length} 發`;
        }
        if (activeCue.index===activeCue.items.length && seconds>=particleEnd) {
          status.textContent = activeCue.showIndex >= 0 ? '播放完成 · 可重播或選下一場。' : '播放完成 · 可點選清單調整。';
          activeCue=null;
          displayShow(-1);
          markers.visible=enabled && mode==='cue';
          redraw();
        }
      }
      if (seconds >= particleEnd) particles.geometry.instanceCount = 0;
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
