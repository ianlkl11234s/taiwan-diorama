import * as THREE from 'three';
import { createAurora } from './wonder-aurora.js';

const rand = (i) => THREE.MathUtils.euclideanModulo(Math.sin(i * 97.135) * 17361.515, 1);
const smooth = THREE.MathUtils.smoothstep;
const colors = [0xffefd0, 0xffb259, 0xff8877];
const optionNumber = (value, fallback) => (value == null || !Number.isFinite(Number(value)) ? fallback : Number(value));

// Relief is sampled in object coordinates, including the far side of the moon.
function lunarBody(lowPower) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: { tint: { value: new THREE.Color() }, reveal: { value: 1 }, phase: { value: 0.5 } },
    vertexShader: `
      varying vec3 p;
      varying vec3 normalV;
      varying vec3 eye;
      void main(){
        p=position;
        normalV=normalMatrix*normal;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        eye=-mv.xyz;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `
      varying vec3 p,normalV,eye;
      uniform vec3 tint;
      uniform float reveal;
      uniform float phase;
      float hash(vec3 p){
        p=fract(p*.1031); p+=dot(p,p.zyx+31.32);
        return fract((p.x+p.y)*p.z);
      }
      float noise(vec3 p) {
        vec3 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        vec2 k=vec2(0.,1.);
        return mix(
          mix(mix(hash(i),hash(i+k.yxx),f.x),mix(hash(i+k.xyx),hash(i+k.yyx),f.x),f.y),
          mix(mix(hash(i+k.xxy),hash(i+k.yxy),f.x),mix(hash(i+k.xyy),hash(i+k.yyy),f.x),f.y),f.z);
      }
      void main(){
        vec3 n=normalize(p);
        float limb=max(0.,dot(normalize(normalV),normalize(eye)));
        float rocks=.51*noise(n*3.9)+.25*noise(n*9.2)+.15*noise(n*22.)+.09*noise(n*54.);
        float sea=smoothstep(.42,.59,rocks);
        // phase .5 is a full moon; the rotating light makes waxing and waning
        // crescents visibly distinct instead of only dimming the whole disc.
        float phaseAngle=(.5-phase)*6.2831853;
        vec3 phaseSun=normalize(vec3(sin(phaseAngle),.2,cos(phaseAngle)));
        float sun=max(0.,dot(n,phaseSun));
        float exposure=(.028+.82*sun)*(.59+.41*sqrt(limb));
        vec3 c=tint*exposure*(1.15-.56*sea+.21*(noise(n*96.)-.5));
        gl_FragColor=vec4(c+vec3(.045,.056,.085),reveal);
      }`,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, lowPower ? 32 : 64, lowPower ? 20 : 48), material);
  body.renderOrder = 2;
  const haze = new THREE.Mesh(
    new THREE.SphereGeometry(1.57, 40, 28),
    new THREE.ShaderMaterial({
      uniforms: material.uniforms,
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
      varying vec3 n,v;
      void main(){
        n=normalMatrix*normal;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        v=mv.xyz;
        gl_Position=projectionMatrix*mv;
      }`,
      fragmentShader: `
      varying vec3 n,v;
      uniform vec3 tint;
      uniform float reveal;
      uniform float halo;
      void main(){
        float mu=dot(normalize(n),normalize(v));
        float radius=1.57*sqrt(max(0.,1.-mu*mu));
        gl_FragColor=vec4(tint,.15*halo*smoothstep(.92,1.01,radius)*exp(-8.*max(0.,radius-1.))*reveal*(1.-smoothstep(1.35,1.57,radius)));
      }`,
    }),
  );
  haze.material.uniforms.halo = { value: 1 };
  haze.renderOrder = 3;
  body.add(haze);
  return body;
}

// The head and its tail share an actual segment in local 3D space.
function shootingStars(span, lowPower) {
  const total = lowPower ? 20 : 48;
  const tail = new THREE.ConeGeometry(1, 1, 6, 1, true);
  tail.translate(0, 0.5, 0);
  const color = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3);
  tail.setAttribute('light', color);
  const trails = new THREE.InstancedMesh(
    tail,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
      attribute vec3 light;
      varying vec3 shine;
      void main(){
        shine=light*(1.-position.y);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec3 shine;
      void main(){gl_FragColor=vec4(shine,1.);}
    `,
    }),
    total,
  );
  const heads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 10, 7),
    new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
    total,
  );
  const group = new THREE.Group();
  group.add(trails, heads);
  trails.frustumCulled = heads.frustumCulled = false;
  const pos = new THREE.Vector3(),
    dir = new THREE.Vector3(),
    scale = new THREE.Vector3();
  const rot = new THREE.Quaternion(),
    axis = new THREE.Vector3(0, 1, 0),
    matrix = new THREE.Matrix4(),
    light = new THREE.Color();
  function render(t, opts) {
    const { anchor, variant, amount, soft, preset } = opts;
    const meteorSpeed = THREE.MathUtils.clamp(optionNumber(opts.meteorSpeed, 1), 0.4, 2);
    const tailLength = THREE.MathUtils.clamp(optionNumber(opts.tailLength, 1), 0.3, 2);
    const meteorLight = THREE.MathUtils.clamp(optionNumber(opts.meteorLight, 1), 0.25, 2);
    const giantRate = THREE.MathUtils.clamp(optionNumber(opts.giantRate, 0.12), 0, 1);
    const envelope = preset ? smooth(t, 1, 5) * (1 - smooth(t, 20, 24)) : 1;
    const peak = preset ? Math.exp(-Math.pow((t - 16) / 3.3, 2)) : 0.48;
    const density = (0.12 + 0.88 * peak) * amount;
    let count = 0, anchored = false;
    for (let i = 0; i < total; i++) {
      const hero = rand(13 * i + 146) < giantRate;
      const seed = 13 * i + 91;
      const cycle = 3.4 + rand(seed) * 4.1;
      const age = hero && preset
        ? (t - (12 + rand(seed + 12) * 8)) * meteorSpeed
        : (t * meteorSpeed + rand(seed + 1) * cycle) % cycle;
      const progress = age / (hero ? 1.9 : 1.15 + rand(seed + 2) * 1.2);
      if (progress < 0 || progress >= 1) continue;
      const fade = hero ? 1 : smooth(density, rand(seed + 4) - 0.14, rand(seed + 4) + 0.08);
      const strength = fade * envelope * smooth(progress, 0, 0.09) * (1 - smooth(progress, 0.62, 1));
      if (strength < 0.001) continue;
      const angle =
        variant === 2 ? rand(seed + 3) * 6.283 : (variant === 0 ? Math.PI : 0) + (rand(seed + 3) - 0.5) * 1.36;
      dir.set(Math.cos(angle), -0.51 - rand(seed + 6) * 0.52, Math.sin(angle)).normalize();
      const length = hero ? 0.49 : 0.31 + rand(seed + 10) * 0.32;
      pos.set(0, anchor.y, 0);
      if (hero && !preset && !anchored) anchored = true;
      else pos.addScaledVector(
          scale.set((rand(seed + 7) - 0.5) * 0.83, 0.22 * rand(seed + 8), (rand(seed + 9) - 0.5) * 0.65),
          span,
        );
      pos.addScaledVector(dir, span * length * (progress - (hero && !preset ? 0 : 0.44)));
      if (pos.y < span * 0.055) continue;
      const k = strength * (soft ? 0.5 : 1) * (hero ? 1.5 : 0.85) * meteorLight * smooth(pos.y, span * 0.055, span * 0.15);
      light.setHex([0x94cdff, 0xffddac, 0xc1cfff][i % 3]).multiplyScalar(k);
      const size = span * (hero ? 0.0044 : 0.0024);
      matrix.makeScale(size, size, size).setPosition(pos);
      heads.setMatrixAt(count, matrix);
      heads.setColorAt(count, light.multiplyScalar(4));
      rot.setFromUnitVectors(axis, dir.negate());
      const len = span * Math.min(0.18, progress * length) * (0.7 + rand(seed + 5) * 0.45) * tailLength;
      matrix.compose(pos, rot, scale.set(size * 0.44, len, size * 0.44));
      trails.setMatrixAt(count, matrix);
      color.setXYZ(count, light.r * 0.4, light.g * 0.4, light.b * 0.4);
      count++;
    }
    trails.count = heads.count = count;
    trails.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = color.needsUpdate = true;
    if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  }
  return { group, render };
}

export function createSky(context) {
  const { model, span, lowPower } = context;
  const root = new THREE.Group();
  root.name = 'city-sky';
  model.add(root);
  const moon = lunarBody(lowPower);
  const meteor = shootingStars(span, lowPower);
  const aurora = createAurora(context);
  const starsGeo = new THREE.BufferGeometry();
  const points = [];
  const starTotal = lowPower ? 140 : 420;
  // Keep the original density at 1×, while retaining a second deterministic
  // field so moonlight can genuinely draw up to 2× as many stars.
  for (let i = 0; i < starTotal * 2; i++) {
    const a = i * 2.39996323,
      r = Math.sqrt(rand(i + 3)) * 0.71;
    points.push(Math.cos(a) * r * span, (0.17 + rand(i + 43) * 0.36) * span, Math.sin(a) * r * span);
  }
  starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const stars = new THREE.Points(
    starsGeo,
    new THREE.PointsMaterial({
      color: 0xbadfff,
      size: span * 0.008,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  root.add(stars, moon, meteor.group);
  function clear() {
    root.visible = false;
    aurora.clear();
  }
  clear();
  function render(kind, t, opts) {
    const { anchor, amount, variant, preset } = opts;
    root.visible = true;
    moon.visible = kind === 'moon' || kind === 'moonlight';
    meteor.group.visible = kind === 'meteor';
    const starDensity = THREE.MathUtils.clamp(optionNumber(opts.starDensity, 1), 0, 2);
    stars.geometry.setDrawRange(0, kind === 'moonlight' ? Math.round(starTotal * starDensity) : starTotal);
    stars.material.opacity = (kind === 'meteor' ? 0.72 : 0.31) * (opts.soft ? 0.55 : 1) * (kind === 'moonlight' ? Math.min(1, starDensity) : 1);
    stars.position.y = anchor.y * 0.15;
    if (kind === 'aurora') aurora.render(kind, t, opts);
    if (moon.visible) {
      const moonPhase = THREE.MathUtils.clamp(optionNumber(opts.moonPhase, 0.5), 0, 1);
      const halo = THREE.MathUtils.clamp(optionNumber(opts.halo, 1), 0, 2);
      const riseSpeed = THREE.MathUtils.clamp(optionNumber(opts.riseSpeed, 1), 0.5, 2);
      const moonDirection = THREE.MathUtils.clamp(Math.round(optionNumber(opts.moonDirection, 0)), -1, 1);
      const rise = preset ? smooth(t * riseSpeed, 0, 12) : 1;
      moon.position.copy(anchor);
      moon.position.y *= 0.12 + 0.88 * rise;
      if (moonDirection) {
        const right = new THREE.Vector3(Math.cos(opts.yaw || 0), 0, -Math.sin(opts.yaw || 0));
        moon.position.addScaledVector(right, moonDirection * span * 0.16 * (2 * rise - 1));
      }
      moon.scale.setScalar(span * (kind === 'moonlight' ? 0.033 + 0.033 * amount : 0.055 + 0.104 * amount));
      moon.material.uniforms.reveal.value = preset ? smooth(t, 0, 3) : 1;
      moon.material.uniforms.tint.value.setHex(colors[variant]);
      moon.material.uniforms.phase.value = moonPhase;
      moon.children[0].material.uniforms.halo.value = halo;
      moon.rotation.y = opts.yaw;
    }
    if (meteor.group.visible) {
      meteor.group.position.set(anchor.x, 0, anchor.z);
      meteor.group.rotation.y = opts.yaw;
      meteor.render(t, opts);
    }
  }
  return {
    render,
    clear,
    dispose() {
      root.removeFromParent();
      aurora.dispose();
      root.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
    },
  };
}
