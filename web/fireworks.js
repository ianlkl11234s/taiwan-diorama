import * as THREE from 'three';
import { SPARK_CLOCK_SECONDS, sparkRandom, shellVector } from './spark101.js';

// A5: local, deliberate fireworks. Coordinates passed to ground are source metres;
// the display model uses the project's usual kilometre scale.
const SCALE = 0.001;
const PALETTES = {
  gold: { label: '暖金', colors: [0xffbd57, 0xffefbd, 0xff6d49] },
  jade: { label: '玉綠', colors: [0x67f6b2, 0xc7ffe0, 0x4ab7ff] },
  rose: { label: '玫紅', colors: [0xff5f83, 0xffc3d0, 0xffa64f] },
};
const MAX_PARTICLES = 1800;
const MAX_BURSTS = 18;

function prefersReducedMotion() {
  return matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function makeParticles() {
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const colors = new Float32Array(MAX_PARTICLES * 3);
  const starts = new Float32Array(MAX_PARTICLES);
  const lives = new Float32Array(MAX_PARTICLES);
  const velocities = new Float32Array(MAX_PARTICLES * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aStart', new THREE.BufferAttribute(starts, 1));
  geo.setAttribute('aLife', new THREE.BufferAttribute(lives, 1));
  geo.setAttribute('aVelocity', new THREE.BufferAttribute(velocities, 3));
  geo.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexColors: true, uniforms: { clock: { value: -99 }, pixels: { value: 1 }, reduced: { value: 0 } },
    vertexShader: `
      attribute float aStart, aLife; attribute vec3 aVelocity;
      uniform float clock, pixels, reduced;
      varying vec3 vColor; varying float vFade;
      void main() {
        float age = clock - aStart;
        if (age < 0. || age > aLife) { gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; return; }
        vec3 p = position + aVelocity * age;
        p.y -= .012 * age * age;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(pixels * projectionMatrix[1][1] * mix(.003, .006, 1.-reduced) / max(.1, -2.*mv.z), 1., 15.);
        vColor = color;
        vFade = (1.-smoothstep(aLife*.56,aLife,age)) * smoothstep(0.,.15,age) * mix(1.,.54,reduced);
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vFade;
      void main() { float d=dot(gl_PointCoord-.5,gl_PointCoord-.5); if(d>.25) discard; gl_FragColor=vec4(vColor, vFade*exp(-15.*d)); }
    `,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 8;
  points.onBeforeRender = renderer => { material.uniforms.pixels.value = renderer.domElement.height; };
  return { points, geo, material, positions, colors, starts, lives, velocities };
}

function createPreview() {
  const group = new THREE.Group();
  const stem = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xffe6ab, dashSize: .012, gapSize: .008, transparent: true, opacity: .8 }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(.012, .016, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe6ab, transparent: true, opacity: .9, depthWrite: false }));
  group.add(stem, ring); group.visible = false;
  return { group, stem, ring };
}

export function createFireworks({ model, camera, renderer, canvas = renderer?.domElement, panel = document.querySelector('#fireworksPanel'), terrain, buildings, ground, redraw = () => {}, reducedMotion = prefersReducedMotion(), lowPower = false, onEnable } = {}) {
  if (!model || !camera || !renderer || !canvas || !panel) throw new Error('createFireworks requires model, camera, renderer, canvas, and #fireworksPanel');
  const root = new THREE.Group();
  model.add(root);
  const particles = makeParticles();
  root.add(particles.points);
  const preview = createPreview();
  root.add(preview.group);
  const ray = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  const queue = [];
  let particleCount = 0, particleEnd = -Infinity, playing = false, enabled = false, disposed = false, last = -Infinity;
  let selected = 'gold', continuous = false, lowFlash = !!reducedMotion, sequence = [], sequenceIndex = 0;
  let continuousSource = null, nextContinuous = Infinity;

  panel.replaceChildren();
  panel.hidden = false;
  panel.innerHTML = `<fieldset class="fireworks-controls"><legend>互動煙火</legend>
    <p data-status>點選夜景位置預覽發射高度</p>
    <label>色系 <select aria-label="煙火色系">${Object.entries(PALETTES).map(([id, p]) => `<option value="${id}">${p.label}</option>`).join('')}</select></label>
    <label>高度 <input type="range" min="45" max="210" step="5" value="120" aria-label="煙火高度"> <output>120 m</output></label>
    <div><button type="button" data-action="single" disabled>單發</button><button type="button" data-action="sequence" disabled>依序施放</button></div>
    <label>編排間隔 <select data-gap aria-label="編排間隔"><option value=".65">緊湊</option><option value="1.4">舒緩</option><option value="2.5">留白</option></select></label>
    <label><input type="checkbox" data-continuous> 連續施放</label>
    <label><input type="checkbox" data-low-flash${lowFlash ? ' checked' : ''}> 低閃光</label>
    <div><button type="button" data-action="undo" disabled>復原</button><button type="button" data-action="clear" disabled>清空</button><button type="button" data-action="replay" disabled>重播</button></div>
    <small>每次最多 ${MAX_BURSTS} 發；減少動態效果預設為低閃光。</small>
  </fieldset>`;
  const status = panel.querySelector('[data-status]');
  const palette = panel.querySelector('select');
  const height = panel.querySelector('input[type=range]');
  const heightOut = panel.querySelector('output');
  const continuousCheck = panel.querySelector('[data-continuous]');
  const lowFlashCheck = panel.querySelector('[data-low-flash]');
  const buttons = Object.fromEntries([...panel.querySelectorAll('button')].map(button => [button.dataset.action, button]));
  const refresh = () => {
    const hasPreview = preview.group.visible && queue.length<MAX_BURSTS;
    buttons.single.disabled = !hasPreview;
    buttons.sequence.disabled = queue.length === 0;
    buttons.undo.disabled = queue.length === 0;
    buttons.clear.disabled = queue.length === 0 && !hasPreview;
    buttons.replay.disabled = queue.length === 0;
    status.textContent = queue.length>=MAX_BURSTS ? '已達上限，復原或清空後可再加入。' : hasPreview ? `預覽：${Math.round(preview.group.userData.height)} m，${PALETTES[selected].label}` : queue.length ? `已排入 ${queue.length} 發` : '點選夜景位置預覽發射高度';
  };
  const setPreview = (world) => {
    const x = world.x / SCALE, y = -world.z / SCALE;
    // terrain raycast already contains model.scale.y (vertical exaggeration).
    const floor = terrain ? world.y : (typeof ground === 'function' ? ground(x, y) * SCALE : world.y);
    const h = Number(height.value) * SCALE;
    preview.group.position.set(world.x, floor, world.z);
    preview.group.userData = { x, y, floor, height: Number(height.value) };
    preview.stem.geometry.setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, h, 0)]);
    preview.stem.computeLineDistances(); preview.ring.position.y = h;
    preview.group.visible = true;
    refresh(); redraw();
  };
  const addBurst = (burst, at) => {
    const { positions, colors, starts, lives, velocities } = particles;
    const swatches = PALETTES[burst.palette].colors;
    const count = lowFlash || lowPower ? 42 : 84;
    const offset = particleCount;
    if (offset + count > MAX_PARTICLES) particleCount = 0;
    const first = particleCount;
    const random = sparkRandom(burst.seed || 101);
    let maxLife = 0;
    for (let i = 0; i < count; i++) {
      const index = particleCount++;
      const speed = lowFlash ? .047 : .068;
      const color = new THREE.Color(swatches[i % swatches.length]);
      positions.set([burst.x * SCALE, burst.floor + burst.height * SCALE, -burst.y * SCALE], index * 3);
      velocities.set(shellVector(random,2*Math.PI*i/count,speed,burst.palette==='jade'), index * 3);
      colors.set([color.r, color.g, color.b], index * 3);
      starts[index] = at; lives[index] = lowFlash ? .82 + random() * .38 : 1.25 + random() * .75;
      maxLife = Math.max(maxLife, lives[index]);
    }
    particles.geo.setDrawRange(0, Math.max(particleCount, first + count));
    for (const attr of Object.values(particles.geo.attributes)) attr.needsUpdate = true;
    particleEnd = Math.max(particleEnd, at + maxLife);
  };
  const launch = (source = preview.group.userData, at = performance.now() * SPARK_CLOCK_SECONDS, save = true) => {
    if (!source || queue.length >= MAX_BURSTS && save) return;
    const burst = { x: source.x, y: source.y, floor: source.floor, height: source.height, palette: source.palette || selected, seed: Math.floor(Math.random() * 0xffffffff) };
    if (save) queue.push(burst);
    addBurst(burst, at); preview.group.visible = false; playing = true; refresh(); redraw();
  };
  const stopSchedule = () => { continuousSource = null; nextContinuous = Infinity; sequence = []; sequenceIndex = 0; last = -Infinity; };
  const startContinuous = source => {
    if (!source || queue.length >= MAX_BURSTS) return;
    continuousSource = { ...source, palette: selected };
    launch(continuousSource);
    nextContinuous = performance.now() * SPARK_CLOCK_SECONDS + (lowFlash || lowPower ? .8 : .46);
  };
  const pointAtEvent = event => {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
    // 模型在 scene 中可能套用垂直誇大；因此一定從實際 terrain 命中，
    // 再轉回 model 本地座標。建物若先命中則略過，避免從屋頂發射。
    if (terrain) {
      const targets = buildings ? [buildings, terrain] : [terrain];
      const first = ray.intersectObjects(targets, false)[0];
      if (!first || first.object !== terrain) return null;
      return model.worldToLocal(first.point.clone());
    }
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null;
    return model.worldToLocal(hit.clone());
  };
  let down;
  const onDown = event => { if (enabled && event.button === 0) down = [event.clientX, event.clientY]; };
  const onUp = event => {
    if (!down || !enabled || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) { down = null; return; }
    down = null; const point = pointAtEvent(event);
    if (!point) {
      preview.group.visible=false;
      refresh();
      status.textContent='請選建築物之間的空地';
      redraw();
      return;
    }
    setPreview(point); if (continuous) startContinuous(preview.group.userData);
  };
  canvas.addEventListener('pointerdown', onDown, true);
  canvas.addEventListener('pointerup', onUp, true);
  palette.onchange = () => { selected = palette.value; refresh(); };
  height.oninput = () => { heightOut.textContent = `${height.value} m`; if (preview.group.visible) setPreview(preview.group.position); };
  continuousCheck.onchange = () => {
    continuous = continuousCheck.checked;
    if (continuous) startContinuous(preview.group.visible ? preview.group.userData : null);
    else stopSchedule();
    refresh(); redraw();
  };
  lowFlashCheck.onchange = () => { lowFlash = lowFlashCheck.checked; };
  buttons.single.onclick = () => launch();
  buttons.sequence.onclick = () => { stopSchedule(); sequence = queue.map(item => ({ ...item })); playing = true; redraw(); };
  buttons.undo.onclick = () => { stopSchedule(); queue.pop(); refresh(); redraw(); };
  buttons.clear.onclick = () => { queue.length = 0; preview.group.visible = false; particleCount = 0; particleEnd = -Infinity; particles.geo.setDrawRange(0, 0); stopSchedule(); playing = false; refresh(); redraw(); };
  buttons.replay.onclick = () => { stopSchedule(); sequence = queue.map(item => ({ ...item })); playing = true; redraw(); };
  refresh();
  return {
    get queue() { return queue.map(item => ({ ...item })); },
    setEnabled(on) { enabled = !!on; canvas.style.cursor = enabled ? 'crosshair' : ''; if (!enabled) { preview.group.visible = false; stopSchedule(); particleEnd=-Infinity; particleCount=0; particles.geo.setDrawRange(0,0); } onEnable?.(enabled); refresh(); redraw(); },
    clear: () => buttons.clear.click(), replay: () => buttons.replay.click(),
    update(now) {
      if (disposed || !enabled) return false;
      const seconds = now * SPARK_CLOCK_SECONDS;
      particles.material.uniforms.clock.value = seconds;
      particles.material.uniforms.reduced.value = lowFlash ? 1 : 0;
      if (sequence.length && (last < 0 || seconds - last >= Math.max(lowFlash || lowPower ? .8 : .46,Number(panel.querySelector('[data-gap]').value)))) {
        addBurst(sequence[sequenceIndex++], seconds); last = seconds;
        if (sequenceIndex === sequence.length) sequence = [];
      }
      if (continuousSource && seconds >= nextContinuous) {
        if (queue.length >= MAX_BURSTS) stopSchedule();
        else {
          launch(continuousSource, seconds);
          nextContinuous = seconds + (lowFlash || lowPower ? .8 : .46);
        }
      }
      playing = !!sequence.length || !!continuousSource || seconds < particleEnd;
      return playing;
    },
    dispose() {
      disposed = true; canvas.removeEventListener('pointerdown', onDown, true); canvas.removeEventListener('pointerup', onUp, true);
      model.remove(root); particles.geo.dispose(); particles.material.dispose(); preview.stem.geometry.dispose(); preview.stem.material.dispose(); preview.ring.geometry.dispose(); preview.ring.material.dispose(); panel.replaceChildren();
    },
  };
}
