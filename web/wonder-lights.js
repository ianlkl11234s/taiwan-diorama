import * as THREE from 'three';

const TAU = Math.PI * 2;
const FREE_RELEASE_LIMIT = 8;
const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1));
const hash = (n) => {
  const x = Math.sin(n * 91.817) * 43758.5453;
  return x - Math.floor(x);
};
const PALETTES = [
  [0xff9d36, 0xffb649, 0xffdf88],
  [0xde3033, 0x8d151d, 0xff7550],
  [0x45c9bc, 0xe85f7b, 0xffcc4f],
];
const ease = (t) => t * t * (3 - 2 * t);

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d'),
    gradient = ctx.createRadialGradient(48, 48, 1, 48, 48, 48);
  gradient.addColorStop(0, 'rgba(255,255,235,1)');
  gradient.addColorStop(0.12, 'rgba(255,246,214,.9)');
  gradient.addColorStop(0.42, 'rgba(255,219,190,.20)');
  gradient.addColorStop(1, 'rgba(255,94,25,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 96, 96);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
function textDots(text, count) {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.min(250, 930 / Math.max(1, text.length))}px sans-serif`;
  ctx.fillText(text || '台灣', 600, 164);
  // Sample the glyphs on an even lattice. Distribute spare drones across
  // the whole phrase, so narrow strokes survive reduced particle budgets.
  const pixels = ctx.getImageData(0, 0, 1200, 320).data;
  let dots = [];
  for (let pitch = 18; pitch >= 3; pitch--) {
    dots = [];
    for (let y = pitch; y < 320; y += pitch)
      for (let x = pitch; x < 1200; x += pitch) {
        if (pixels[(y * 1200 + x) * 4 + 3] > 94) dots.push([x - 600, 160 - y]);
      }
    if (dots.length >= count * 0.82) break;
  }
  if (!dots.length) return [[0, 0]];
  const extent = Math.max(190, ...dots.map(([x]) => Math.abs(x)));
  return Array.from({ length: count }, (_, i) => {
    const [x, y] = dots[Math.floor((i * dots.length) / count)];
    return [x / extent, y / extent];
  });
}

function heart(i, total) {
  const a = (TAU * i) / total;
  return [
    (16 * Math.sin(a) ** 3) / 18,
    (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 18,
  ];
}
function star(i, total) {
  const edge = (i * 10) / total,
    n = Math.floor(edge),
    f = edge - n;
  const a = Math.PI / 2 + (n * TAU) / 10,
    b = a + TAU / 10;
  const r = n % 2 ? 0.42 : 1,
    s = n % 2 ? 1 : 0.42;
  return [Math.cos(a) * r * (1 - f) + Math.cos(b) * s * f, Math.sin(a) * r * (1 - f) + Math.sin(b) * s * f];
}

/** variant: lantern 0暖金、1朱紅、2彩燈；drone 0愛心、1五角星、2自訂文字。 */
export function createLights({ model, scene, camera, lowPower = false, span = 1 } = {}) {
  if (!model || !camera) throw new Error('createLights requires model and camera');
  const root = new THREE.Group();
  root.name = 'wonder-lights';
  (model || scene).add(root);
  const lanterns = new THREE.Group(),
    drones = new THREE.Group();
  root.add(lanterns, drones);
  const worldSpan = Math.max(0.01, Math.abs(span) || 1),
    lanternMax = lowPower ? 48 : 128,
    droneMax = lowPower ? 650 : 1500;
  const glow = glowTexture(),
    bodyGeometry = new THREE.SphereGeometry(1, 12, 8),
    trimGeometry = new THREE.CylinderGeometry(0.61, 0.61, 0.13, 10),
    ribGeometry = new THREE.CylinderGeometry(0.032, 0.032, 1.66, 5);
  const paperMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const trimMaterial = new THREE.MeshBasicMaterial({ color: 0x6f2416, toneMapped: false }),
    ribMaterial = new THREE.MeshBasicMaterial({ color: 0x662013, toneMapped: false });
  // Fixed instanced batches: every lantern is rendered in four geometry calls plus a single glow field.
  const bodies = new THREE.InstancedMesh(bodyGeometry, paperMaterial, lanternMax),
    trims = new THREE.InstancedMesh(trimGeometry, trimMaterial, lanternMax * 2),
    ribs = new THREE.InstancedMesh(ribGeometry, ribMaterial, lanternMax * 4);
  const glowGeometry = new THREE.BufferGeometry(),
    glowPositions = new Float32Array(lanternMax * 3),
    glowColors = new Float32Array(lanternMax * 3);
  glowGeometry.setAttribute('position', new THREE.BufferAttribute(glowPositions, 3));
  glowGeometry.setAttribute('color', new THREE.BufferAttribute(glowColors, 3));
  const glowMaterial = new THREE.PointsMaterial({
    size: worldSpan * 0.115,
    map: glow,
    vertexColors: true,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const glowPoints = new THREE.Points(glowGeometry, glowMaterial);
  [bodies, trims, ribs, glowPoints].forEach((item) => {
    item.frustumCulled = false;
    lanterns.add(item);
  });
  const droneGeometry = new THREE.BufferGeometry(),
    dronePositions = new Float32Array(droneMax * 3),
    droneColors = new Float32Array(droneMax * 3);
  droneGeometry.setAttribute('position', new THREE.BufferAttribute(dronePositions, 3));
  droneGeometry.setAttribute('color', new THREE.BufferAttribute(droneColors, 3));
  const droneMaterial = new THREE.PointsMaterial({
    size: worldSpan * 0.041,
    map: glow,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const dronePoints = new THREE.Points(droneGeometry, droneMaterial);
  dronePoints.frustumCulled = false;
  drones.add(dronePoints);
  let disposed = false,
    activeKind = null,
    lastPoint = null,
    lastInputT = 0,
    lanternClock = 0,
    nextSeed = 1,
    releases = [],
    cachedText = '',
    cachedTextDots = [];
  const localCamera = new THREE.Vector3(),
    temporary = new THREE.Vector3(),
    matrix = new THREE.Matrix4(),
    quaternion = new THREE.Quaternion(),
    vector = new THREE.Vector3(),
    scale3 = new THREE.Vector3(),
    color = new THREE.Color();

  function addRelease(point, start, amount, preset, variant) {
    if (!preset && releases.filter((release) => !release.preset).length >= FREE_RELEASE_LIMIT)
      releases.splice(
        releases.findIndex((release) => !release.preset),
        1,
      );
    const count = Math.max(1, Math.round((preset ? lanternMax : Math.min(13, lanternMax * 0.13)) * amount));
    releases.push({
      point: point.clone(),
      start,
      count,
      preset,
      variant: Math.max(0, Math.min(2, Math.round(variant || 0))),
      seed: nextSeed++,
    });
  }
  function updateLanterns(t, soft) {
    const data = [];
    releases.forEach((release) => {
      for (let i = 0; i < release.count && data.length < lanternMax; i++) {
        const seed = release.seed * 997 + i,
          launch = release.start + (release.preset ? hash(seed + 1) * 8.8 : hash(seed + 1) * 0.55),
          age = t - launch;
        if (age < 0 || age > 38) continue;
        const rise = release.preset
            ? Math.min(1, age / 21)
            : Math.min(1, age / 22 + 0.13 * (1 - Math.exp(-age * 0.8))),
          top = worldSpan * (0.32 + hash(seed + 2) * 0.2),
          angle = hash(seed + 3) * TAU,
          spread = worldSpan * (release.preset ? 0.035 + hash(seed + 4) * 0.29 : hash(seed + 4) * 0.083);
        data.push({
          x: release.point.x + Math.cos(angle) * spread + Math.sin(age * 0.34 + seed) * worldSpan * 0.002,
          y: release.point.y + worldSpan * 0.008 + top * rise,
          z: release.point.z + Math.sin(angle) * spread + Math.cos(age * 0.27 + seed) * worldSpan * 0.002,
          age,
          seed,
          variant: release.variant,
          manual: !release.preset,
          fade: Math.min(1, age * 2) * Math.max(0, 1 - Math.max(0, age - 34) / 4),
        });
      }
    });
    glowMaterial.size = worldSpan * (camera.aspect < 0.85 ? 0.19 : 0.115);
    bodies.count = data.length;
    trims.count = data.length * 2;
    ribs.count = data.length * 4;
    glowGeometry.setDrawRange(0, data.length);
    data.forEach((item, index) => {
      const size =
        worldSpan *
        (0.006 + hash(item.seed + 5) * 0.0035) *
        item.fade *
        (item.manual ? 1.45 : 1) *
        (camera.aspect < 0.85 ? 1.35 : 1);
      quaternion.setFromAxisAngle(vector.set(0, 1, 0), item.age * (0.16 + hash(item.seed) * 0.18));
      matrix.compose(vector.set(item.x, item.y, item.z), quaternion, scale3.set(size * 0.72, size, size * 0.72));
      bodies.setMatrixAt(index, matrix);
      color.setHex(PALETTES[item.variant][Math.floor(hash(item.seed + 9) * 3)]);
      bodies.setColorAt(index, color.multiplyScalar(2.5));
      for (let cap = 0; cap < 2; cap++) {
        matrix.compose(
          vector.set(item.x, item.y + (cap ? 1 : -1) * size, item.z),
          quaternion,
          scale3.set(size, size, size),
        );
        trims.setMatrixAt(index * 2 + cap, matrix);
      }
      for (let rib = 0; rib < 4; rib++) {
        const a = (rib * Math.PI) / 2;
        matrix.compose(
          vector.set(item.x + Math.cos(a) * size * 0.46, item.y, item.z + Math.sin(a) * size * 0.46),
          quaternion,
          scale3.set(size, size, size),
        );
        ribs.setMatrixAt(index * 4 + rib, matrix);
      }
      glowPositions[index * 3] = item.x;
      glowPositions[index * 3 + 1] = item.y;
      glowPositions[index * 3 + 2] = item.z;
      color.setHex(PALETTES[item.variant][0]);
      const pulse = soft ? 0.94 : 0.83 + 0.17 * Math.sin(item.age * 4 + item.seed);
      glowColors[index * 3] = color.r * pulse * item.fade;
      glowColors[index * 3 + 1] = color.g * pulse * item.fade;
      glowColors[index * 3 + 2] = color.b * pulse * item.fade;
    });
    bodies.instanceMatrix.needsUpdate = trims.instanceMatrix.needsUpdate = ribs.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    glowGeometry.attributes.position.needsUpdate = glowGeometry.attributes.color.needsUpdate = true;
  }
  function form(kind, i, count, dots) {
    if (kind === 2) return dots[i % dots.length];
    const slots = kind === 0 ? 120 : 100;
    const p = Math.floor((i * slots) / count);
    return kind === 0 ? heart(p, slots) : star(p, slots);
  }
  function updateDrones(t, point, amount, variant, preset, duration, soft, text) {
    model.updateWorldMatrix(true, false);
    camera.getWorldPosition(localCamera);
    model.worldToLocal(localCamera);
    const program = Math.min(1, t / Math.max(3, duration)),
      sectionProgress = program * 3,
      phase = preset ? Math.min(2, Math.floor(sectionProgress)) : variant,
      localTime = preset ? sectionProgress - Math.floor(sectionProgress) : Math.min(1, t / 2),
      enter = preset ? ease(Math.min(1, program / 0.12)) : ease(Math.min(1, localTime / 0.28)),
      exit = preset ? 1 - ease(Math.max(0, (program - 0.86) / 0.14)) : 1,
      next = preset ? Math.min(2, phase + 1) : phase,
      morph = preset ? ease(Math.max(0, (localTime - 0.7) / 0.3)) : 0;
    drones.position.copy(point);
    drones.position.y += worldSpan * 0.34 * (preset ? enter * exit : 1);
    drones.lookAt(localCamera);
    const count = Math.round(droneMax * (0.56 + 0.44 * amount)),
      width = worldSpan * (0.4 + amount * 0.2),
      words = String(text || '台灣').slice(0, 6);
    droneMaterial.size = worldSpan * (phase === 2 ? 0.034 : 0.026);
    if (words !== cachedText || count !== cachedTextDots.length) {
      cachedText = words;
      cachedTextDots = textDots(words, count);
    }
    for (let i = 0; i < droneMax; i++) {
      if (i >= count) break;
      const from = form(phase, i, count, cachedTextDots),
        to = form(next, i, count, cachedTextDots),
        scatter = (1 - enter) * (hash(i + 51) - 0.5) * 1.4;
      dronePositions[i * 3] = (from[0] * (1 - morph) + to[0] * morph + scatter) * width * 0.5;
      dronePositions[i * 3 + 1] = (from[1] * (1 - morph) + to[1] * morph + scatter) * width * 0.5;
      dronePositions[i * 3 + 2] = (hash(i + 93) - 0.5) * worldSpan * 0.002;
      color.setHex(phase === 0 ? 0xff6077 : phase === 1 ? 0x78b8ff : 0xffd88a);
      const pulse = (phase === 2 ? 4.5 : 0.72) * (soft ? 0.72 : 0.9 + 0.1 * Math.sin(t * 4 + i));
      droneColors[i * 3] = color.r * pulse;
      droneColors[i * 3 + 1] = color.g * pulse;
      droneColors[i * 3 + 2] = color.b * pulse;
    }
    droneGeometry.setDrawRange(0, count);
    droneGeometry.attributes.position.needsUpdate = droneGeometry.attributes.color.needsUpdate = true;
    droneMaterial.opacity = Math.min(1, enter * exit * 1.25);
  }
  function clear() {
    releases = [];
    nextSeed = 1;
    lastPoint = null;
    lastInputT = 0;
    lanternClock = 0;
    lanterns.visible = false;
    drones.visible = false;
    bodies.count = trims.count = ribs.count = 0;
    glowGeometry.setDrawRange(0, 0);
    droneGeometry.setDrawRange(0, 0);
  }
  function render(kind, t, options = {}) {
    if (disposed) return;
    const time = Math.max(0, Number(t) || 0),
      point = options.point instanceof THREE.Vector3 ? options.point : temporary.set(0, 0, 0),
      amount = clamp01(options.amount ?? 1),
      preset = !!options.preset,
      duration = Math.max(1, Number(options.duration) || 24);
    if (kind !== activeKind) {
      clear();
      activeKind = kind;
    }
    if (kind === 'lantern') {
      drones.visible = false;
      lanterns.visible = true;
      if (preset) {
        if (!releases.length) addRelease(point, 0, amount, true, options.variant);
        lanternClock = time;
      } else if (point !== lastPoint) {
        // Each UI click supplies a distinct Vector3 and can arrive after t=0.  Preserve the
        // accumulated flight clock so older lanterns never jump back to their launch height.
        addRelease(point, lanternClock, amount, preset, options.variant);
        lastPoint = point;
        lastInputT = time;
      } else if (time < lastInputT - 0.01) {
        clear();
        lanterns.visible = true;
        addRelease(point, 0, amount, preset, options.variant);
        lastPoint = point;
        lastInputT = time;
      } else {
        lanternClock += time - lastInputT;
        lastInputT = time;
      }
      updateLanterns(lanternClock, !!options.soft);
    } else if (kind === 'drone') {
      lanterns.visible = false;
      drones.visible = true;
      updateDrones(
        time,
        point,
        amount,
        Math.max(0, Math.min(2, Math.round(options.variant || 0))),
        preset,
        duration,
        !!options.soft,
        options.text,
      );
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    clear();
    root.removeFromParent();
    bodies.dispose();
    trims.dispose();
    ribs.dispose();
    bodyGeometry.dispose();
    trimGeometry.dispose();
    ribGeometry.dispose();
    paperMaterial.dispose();
    trimMaterial.dispose();
    ribMaterial.dispose();
    glowGeometry.dispose();
    glowMaterial.dispose();
    droneGeometry.dispose();
    droneMaterial.dispose();
    glow.dispose();
  }
  return { render, clear, dispose };
}
