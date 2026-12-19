import * as THREE from 'three';

// This show intentionally lives entirely in model-local kilometres.  In particular, its
// formations are not billboards: yaw is captured by the caller when the show begins.
const TAU = Math.PI * 2;
const smooth = (v) => v * v * (3 - 2 * v);
const mix = (a, b, t) => a + (b - a) * t;
const saturate = (v) => Math.max(0, Math.min(1, v));
const ramp = (t, from, to) => smooth(saturate((t - from) / (to - from)));
const clamp = (value, min, max, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
};
const hash = (n) => {
  const v = Math.sin(n * 91.731 + 0.173) * 43758.5453123;
  return v - Math.floor(v);
};

function makeGlow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.12, 'rgba(255,242,210,.95)');
  gradient.addColorStop(0.38, 'rgba(255,112,54,.22)');
  gradient.addColorStop(1, 'rgba(255,66,20,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function heart(i, count) {
  const a = (i / count) * TAU;
  return [
    (16 * Math.sin(a) ** 3) / 17,
    (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17,
  ];
}

function star(i, count) {
  const side = (i / count) * 10;
  const edge = Math.floor(side);
  const f = side - edge;
  const a = Math.PI / 2 + (edge * TAU) / 10;
  const b = a + TAU / 10;
  const ra = edge % 2 ? 0.43 : 1;
  const rb = edge % 2 ? 1 : 0.43;
  return [mix(Math.cos(a) * ra, Math.cos(b) * rb, f), mix(Math.sin(a) * ra, Math.sin(b) * rb, f)];
}

function textDots(value, count) {
  const text = String(value || '台灣').slice(0, 8);
  if (typeof document === 'undefined') return Array.from({ length: count }, (_, i) => star(i, count));
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 400;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.min(288, 1080 / Math.max(1, text.length))}px sans-serif`;
  ctx.fillText(text, 700, 205);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let candidates = [];
  for (let pitch = 14; pitch >= 3; pitch -= 2) {
    candidates = [];
    for (let y = pitch; y < canvas.height - pitch; y += pitch) {
      for (let x = pitch; x < canvas.width - pitch; x += pitch) {
        if (pixels[(y * canvas.width + x) * 4 + 3] > 128) candidates.push([x - 700, 205 - y]);
      }
    }
    if (candidates.length >= count * 0.8) break;
  }
  if (!candidates.length) return Array.from({ length: count }, (_, i) => star(i, count));
  const extent = Math.max(160, ...candidates.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y) * 1.25)));
  return Array.from({ length: count }, (_, i) => {
    const p = candidates[Math.floor((i * candidates.length) / count)];
    return [p[0] / extent, (p[1] * 1.1) / extent];
  });
}

function normaliseOrder(value) {
  if (!Array.isArray(value)) return [0, 1, 2];
  const order = value
    .slice(0, 6)
    .map((kind) => Number(kind))
    .filter((kind) => Number.isInteger(kind) && kind >= 0 && kind <= 2);
  return order.length ? order : [0, 1, 2];
}

function showMorph(clock, order, transitionSpeed) {
  // Keep the complete show in 24 seconds: liftoff occupies the first five
  // seconds, touchdown begins at 19.1, and all custom formations fit between.
  const start = 5.15;
  const end = 18.65;
  if (order.length === 1 || clock <= start) return { from: order[0], to: order[0], amount: 0 };
  if (clock >= end) {
    const last = order[order.length - 1];
    return { from: last, to: last, amount: 0 };
  }
  const segment = (end - start) / order.length;
  // Keep the same pair until the transition centred on the boundary finishes.
  const transition = Math.min(segment * 0.72, Math.max(0.22, (segment * 0.42) / transitionSpeed));
  const local = Math.min(order.length - 1, Math.floor((clock - start - transition * 0.5) / segment));
  const from = order[local];
  if (local === order.length - 1) return { from, to: from, amount: 0 };
  const transitionStart = start + (local + 1) * segment - transition * 0.5;
  return { from, to: order[local + 1], amount: ramp(clock, transitionStart, transitionStart + transition) };
}

function palette(choice, heartAmount, starAmount, textAmount) {
  switch (choice) {
    case 1: return [1, 0.56, 0.13]; // warm gold
    case 2: return [0.18, 0.72, 1]; // ice blue
    case 3: return [1, 0.16, 0.48]; // rose red
    case 4: return [0.2, 1, 0.57]; // jade green
    default:
      return [
        mix(mix(1, 0.16, starAmount), 1, textAmount),
        mix(mix(0.12, 0.57, starAmount), 0.76, textAmount),
        mix(mix(0.21, 1, starAmount), 0.33, textAmount),
      ];
  }
}

/**
 * A model-local, seekable drone show. `surfaceAt(x, z)` is sampled only when
 * a launch field is created, never from the render loop.
 */
export function createDrones({ model, span = 1, lowPower = false, surfaceAt } = {}) {
  if (!model) throw new Error('createDrones requires model');
  const root = new THREE.Group();
  root.name = 'wonder-drones';
  model.add(root);
  const count = lowPower ? 610 : 1380;
  const worldSpan = Math.max(0.01, Math.abs(Number(span)) || 1);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const coreGeometry = new THREE.BufferGeometry();
  coreGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  coreGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  coreGeometry.setDrawRange(0, 0);
  const glow = makeGlow();
  const coreMaterial = new THREE.PointsMaterial({
    size: worldSpan * 0.0105,
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const haloMaterial = new THREE.PointsMaterial({
    size: worldSpan * 0.066,
    map: glow,
    vertexColors: true,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const halos = new THREE.Points(coreGeometry, haloMaterial);
  const cores = new THREE.Points(coreGeometry, coreMaterial);
  halos.frustumCulled = cores.frustumCulled = false;
  root.add(halos, cores);

  let disposed = false;
  let launch = null;
  let cachedText = '';
  let cachedTextDots = [];

  const surface = (x, z, fallback) => {
    if (typeof surfaceAt !== 'function') return fallback;
    try {
      const y = surfaceAt(x, z);
      return Number.isFinite(y) ? y : fallback;
    } catch (_) {
      return fallback;
    }
  };

  function buildLaunch(point, yaw) {
    const forwardX = Math.sin(yaw);
    const forwardZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const centerGround = surface(point.x, point.z, point.y);
    const bases = new Float32Array(count * 3);
    const fieldRadius = worldSpan * 0.048;
    const clearance = worldSpan * 0.0018;
    // A staggered hexagonal launch field gives every light a distinct runway.
    const columns = Math.ceil(Math.sqrt(count * 1.18));
    for (let i = 0; i < count; i++) {
      const col = i % columns;
      const row = Math.floor(i / columns);
      const u = (col - (columns - 1) * 0.5 + (row & 1) * 0.5) / columns;
      const v = (row - (Math.ceil(count / columns) - 1) * 0.5) / columns;
      const jitterU = (hash(i + 31) - 0.5) * 0.022;
      const jitterV = (hash(i + 67) - 0.5) * 0.022;
      const x = point.x + (rightX * (u + jitterU) + forwardX * (v + jitterV)) * fieldRadius * 2;
      const z = point.z + (rightZ * (u + jitterU) + forwardZ * (v + jitterV)) * fieldRadius * 2;
      bases[i * 3] = x;
      bases[i * 3 + 1] = surface(x, z, centerGround) + clearance;
      bases[i * 3 + 2] = z;
    }
    launch = { point: point.clone(), yaw, forwardX, forwardZ, rightX, rightZ, centerGround, bases };
  }

  function formation(kind, index, total, dots) {
    if (kind === 2) return dots[index % dots.length];
    return kind === 0 ? heart(index, total) : star(index, total);
  }

  function clear() {
    launch = null;
    coreGeometry.setDrawRange(0, 0);
  }

  function render(kind, t, options = {}) {
    if (disposed || kind !== 'drone') return;
    const point = options.point instanceof THREE.Vector3 ? options.point : new THREE.Vector3();
    const baseYaw = Number.isFinite(options.yaw) ? options.yaw : 0;
    const droneYaw = clamp(options.droneYaw, -180, 180, 0) * (Math.PI / 180);
    const yaw = baseYaw + droneYaw;
    // A materially moved click creates a new launch field.  The show itself is otherwise
    // a pure function of t, so a caller may seek a movie timeline in either direction.
    const newLaunch =
      !launch ||
      launch.point.distanceToSquared(point) > Math.max(1e-12, worldSpan * worldSpan * 1e-10) ||
      Math.abs(launch.yaw - yaw) > 1e-5;
    if (newLaunch) {
      buildLaunch(point, yaw);
    }
    const amount = saturate(Number.isFinite(options.amount) ? options.amount : 1);
    const active = Math.max(1, Math.round(count * (0.48 + amount * 0.52)));
    const duration = Math.max(8, Number(options.duration) || 24);
    const clock = saturate((Number(t) || 0) / duration) * 24;
    const text = String(options.text || '台灣').slice(0, 8);
    if (text !== cachedText || cachedTextDots.length !== active) {
      cachedText = text;
      cachedTextDots = textDots(text, active);
    }
    const auto = options.preset;
    const choice = options.variant || 0;
    const order = normaliseOrder(options.order);
    const transitionSpeed = clamp(options.transitionSpeed, 0.5, 2, 1);
    const morph = auto ? showMorph(clock, order, transitionSpeed) : null;
    const manualKind = choice === 1 || choice === 2 ? choice : 0;
    const heartAmount = auto ? Number(morph.from === 0) * (1 - morph.amount) + Number(morph.to === 0) * morph.amount : Number(manualKind === 0);
    const starAmount = auto ? Number(morph.from === 1) * (1 - morph.amount) + Number(morph.to === 1) * morph.amount : Number(manualKind === 1);
    const textAmount = auto ? Number(morph.from === 2) * (1 - morph.amount) + Number(morph.to === 2) * morph.amount : Number(manualKind === 2);
    const width = worldSpan * (0.195 + 0.077 * amount);
    const droneHeight = clamp(options.droneHeight, 0.7, 1.45, 1);
    const height = launch.centerGround + worldSpan * 0.378 * droneHeight;
    const elapsed = auto ? clock : Math.min(8, t * 1.48);
    const [red, green, blue] = palette(clamp(options.droneColor, 0, 4, 0), heartAmount, starAmount, textAmount);
    for (let i = 0; i < active; i++) {
      const bi = i * 3;
      const bx = launch.bases[bi];
      const by = launch.bases[bi + 1];
      const bz = launch.bases[bi + 2];
      // Stagger liftoff by row. Ascend first, then travel laterally and
      // unfold into the display. Reverse the stages to return to base.
      const delay = (i / active) * 1.25 + hash(i + 18) * 0.48;
      const up =
        ramp(elapsed, delay, delay + 2.4) * (1 - ramp(elapsed, 21.2 + delay * 0.52, 23.05 + delay * 0.52));
      const spread =
        ramp(elapsed, 1.55 + delay, 4.9 + delay * 0.7) *
        (1 - ramp(elapsed, 19.1 + delay * 0.42, 21.3 + delay * 0.36));
      const light =
        ramp(elapsed, delay, delay + 0.46) * (1 - ramp(elapsed, 22.5 + delay * 0.54, 23.05 + delay * 0.52));
      const arc = 4 * spread * (1 - spread);
      const path = (hash(i + 80) - 0.5) * worldSpan * 0.08 * arc;
      const h = formation(0, i, active, cachedTextDots);
      const st = formation(1, i, active, cachedTextDots);
      const tx = formation(2, i, active, cachedTextDots);
      const shapeX = h[0] * heartAmount + st[0] * starAmount + tx[0] * textAmount;
      const shapeY = h[1] * heartAmount + st[1] * starAmount + tx[1] * textAmount;
      // Bow the formation around the launch site. At a grazing angle the
      // rows separate in depth instead of collapsing to one bright column.
      const depth =
        worldSpan * (0.067 * (shapeX * shapeX - 0.35) + (hash(i + 301) - 0.5) * mix(0.045, 0.009, textAmount));
      const radial = width * (shapeX + arc * 0.06 * Math.sin(5 * i));
      const fx = point.x + launch.rightX * radial + launch.forwardX * (depth + path);
      const fz = point.z + launch.rightZ * radial + launch.forwardZ * (depth + path);
      const fy = Math.max(launch.centerGround + worldSpan * 0.0018, height + shapeY * width);
      const cruise = Math.max(by, launch.centerGround) + worldSpan * (0.13 + 0.065 * hash(i + 99));
      positions[bi] = mix(bx, fx, spread);
      positions[bi + 1] = mix(mix(by, cruise, up), fy, spread) + arc * worldSpan * 0.046;
      positions[bi + 2] = mix(bz, fz, spread);
      const strength =
        light * mix(0.25, 1.22, spread) * (options.soft ? 0.76 : 0.92 + 0.08 * Math.cos(i + elapsed * 3));
      colors[bi] = red * strength;
      colors[bi + 1] = green * strength;
      colors[bi + 2] = blue * strength;
    }
    coreMaterial.size = worldSpan * mix(0.008, 0.012, textAmount);
    haloMaterial.size = worldSpan * mix(0.024, 0.038, textAmount);
    coreMaterial.opacity = 0.95;
    haloMaterial.opacity = 0.68;
    coreGeometry.setDrawRange(0, active);
    coreGeometry.attributes.position.needsUpdate = coreGeometry.attributes.color.needsUpdate = true;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    clear();
    root.removeFromParent();
    coreGeometry.dispose();

    coreMaterial.dispose();
    haloMaterial.dispose();
    glow.dispose();
  }

  return { render, clear, dispose };
}
