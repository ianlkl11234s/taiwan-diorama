import * as THREE from 'three';

const colors = [
  [0xff6520, 0xff9131, 0xffbe55],
  [0xe82316, 0xff4921, 0xe5441c],
  [0x56c6b8, 0xf55768, 0xffbd53],
];
const rand = (n) => THREE.MathUtils.euclideanModulo(Math.sin(n * 83.219 + 3.56) * 43758.545, 1);
const smooth = THREE.MathUtils.smoothstep;

// A soft square paper envelope, narrow at the open end. The seam and burner
// are shaded in local coordinates and travel with each lantern.
function envelope() {
  const profile = [
    [0.32, -0.64],
    [0.36, -0.58],
    [0.51, -0.06],
    [0.5, 0.46],
    [0.43, 0.59],
    [0.24, 0.65],
    [0, 0.66],
  ];
  const g = new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(x, y)),
    16,
  );
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      r = Math.hypot(x, z);
    const k = r / Math.max(0.00001, Math.pow(x ** 4 + z ** 4, 0.25));
    p.setXYZ(i, x * k, p.getY(i), z * k);
  }
  return g;
}

// Paint upright columns into a mask. The paper shader wraps the same ink
// around all four physical faces, so it remains readable during a small orbit.
function inkMask(wish) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const letters = Array.from(wish).slice(0, 12);
  const cols = Math.ceil(letters.length / 4);
  const rows = Math.ceil(letters.length / cols);
  const advance = Math.min(430 / rows, 410 / cols, 186);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold ' + Math.floor(advance * 0.91) + 'px "Kaiti TC", "Songti TC", "PingFang TC", serif';
  letters.forEach((letter, i) => {
    const col = Math.floor(i / rows);
    const x = 256 + ((cols - 1) / 2 - col) * advance;
    ctx.fillText(letter, x, 256 + ((i % rows) - (rows - 1) / 2) * advance, advance);
  });
  const ink = new THREE.CanvasTexture(canvas);
  ink.anisotropy = 4;
  return ink;
}

export function createLights({ model, span, lowPower, surfaceAt }) {
  const max = lowPower ? 170 : 480,
    capacity = max + 65;
  const g = envelope();
  const info = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  g.setAttribute('tint', info);
  const featured = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  g.setAttribute('featured', featured);
  const ink = { value: null };
  const paper = new THREE.ShaderMaterial({
    uniforms: { ink },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute vec4 tint;
      attribute float featured;
      varying float showInk;
      varying vec4 vTint;
      varying vec3 p;
      void main(){
        p=position;
        showInk=featured;
        vTint=tint;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform sampler2D ink;
      varying float showInk;
      varying vec4 vTint;
      varying vec3 p;
      void main(){
        float seam=smoothstep(.77,.98,min(abs(p.x),abs(p.z))/max(.001,max(abs(p.x),abs(p.z))));
        float fire=exp(-5.*abs(p.y+.45));
        float edge=1.-smoothstep(-.616,-.57,p.y);
        float wrinkles=.92+.08*cos(p.y*37.+sin(p.z*21.)+p.x*7.);
        vec3 c=vTint.rgb*(1.1-.92*p.y)*wrinkles*(1.-.6*seam);
        c+=vec3(2.5,1.34,.32)*fire;
        if(showInk>.5) {
          if(!gl_FrontFacing) discard;
          float u=abs(p.z)>abs(p.x)?p.x*sign(p.z):-p.z*sign(p.x);
          vec2 uv=vec2(u*1.35+.5,p.y*1.19+.5);
          float mask=texture2D(ink,clamp(uv,0.,1.)).a;
          float grain=fract(sin(dot(floor(uv*420.),vec2(41.13,79.71)))*43758.54);
          c=(vTint.rgb*vec3(.46,.68,.75)+vec3(.07,.044,.014))*
            (1.-.51*p.y)*wrinkles*(1.-seam*.57)*(.96+.08*grain);
          c+=vec3(1.27,.66,.13)*fire*fire;
          c=mix(c,vec3(.012,.003,.001),mask);
        }
        gl_FragColor=vec4(mix(c,vec3(.11,.032,.009),edge),vTint.a);
      }`,
  });
  const bodies = new THREE.InstancedMesh(g, paper, capacity);
  const halos = new THREE.BufferGeometry();
  const centers = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
  const radiance = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4);
  halos.setAttribute('position', centers);
  halos.setAttribute('radiance', radiance);
  const light = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { pixels: { value: 800 } },
    vertexShader: `
      attribute vec4 radiance;
      uniform float pixels;
      varying vec3 heat;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(radiance.w*pixels*projectionMatrix[1][1]/max(.02,-mv.z),4.,132.);
        heat=radiance.rgb;
      }`,
    fragmentShader: `
      varying vec3 heat;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(heat,(exp(-16.*r)*1.6+exp(-8.*r)*.29)*(1.-smoothstep(.34,.5,r)));
      }`,
  });
  const glow = new THREE.Points(halos, light);
  glow.onBeforeRender = (renderer) => {
    light.uniforms.pixels.value = renderer.domElement.height;
  };
  glow.frustumCulled = bodies.frustumCulled = false;
  glow.renderOrder = 7;
  bodies.renderOrder = 6;
  model.add(bodies, glow);
  const color = new THREE.Color(),
    matrix = new THREE.Matrix4(),
    tilt = new THREE.Euler(),
    scale = new THREE.Vector3();
  const field = [],
    personal = [];
  let serial = 0;
  let hero = null;
  const tracked = new THREE.Vector3();

  function spawn(x, y, z, seed, start, variant, personalSize, life) {
    return {
      x,
      y,
      z,
      seed,
      start,
      life,
      variant,
      size: span * personalSize * (0.79 + 0.42 * rand(seed + 1)),
      speed: span * (0.019 + 0.011 * rand(seed + 2)),
      phase: rand(seed + 3) * Math.PI * 2,
    };
  }

  function populate(opts) {
    if (opts.wish) {
      const { point } = opts;
      hero = spawn(point.x, point.y, point.z, 23, 0, opts.variant, 0.036, 21);
      hero.size = span * 0.036;
      hero.phase = 0;
      hero.speed = span * 0.021;
      if (typeof document !== 'undefined') ink.value = inkMask(opts.wish);
    }
    const count = Math.round(max * (0.27 + opts.amount * 0.73));
    // Stagger neighbouring clusters across the full footprint, not one rooftop.
    for (let i = 0; i < count; i++) {
      const seed = 19 * i + 411,
        district = i % 27;
      const scatter = (n) => (rand(n) + rand(n + 1) - 1) * 0.18;
      const x = span * THREE.MathUtils.clamp((rand(district * 6) - 0.5) * 0.85 + scatter(seed + 5), -0.46, 0.46);
      const z =
        span * THREE.MathUtils.clamp((rand(district * 6 + 1) - 0.5) * 0.85 + scatter(seed + 7), -0.46, 0.46);
      // Keep a clear reading interval before the surrounding lanterns rise.
      const start = hero
        ? 7 + rand(2 + district * 6) * 5 + rand(seed + 9) * 3
        : i === 0
          ? 0
          : rand(2 + district * 6) * 9 + rand(seed + 9) * 5;
      field.push(
        spawn(
          x,
          surfaceAt(x, z),
          z,
          seed,
          start,
          opts.variant,
          0.008,
          Math.min(24 - start, 15 + rand(seed + 12) * 6),
        ),
      );
    }
  }
  function release(point, t, opts) {
    if (personal.length >= 64) personal.shift();
    personal.push(spawn(point.x, point.y, point.z, ++serial * 23, t, opts.variant, 0.024, 18));
  }
  function render(kind, t, opts) {
    if (opts.preset && !field.length) populate(opts);
    let index = 0;
    const windAngle = THREE.MathUtils.degToRad(opts.windAngle ?? 335);
    const drift = 0.00447 * (opts.windSpeed ?? 1);
    const windX = drift * Math.cos(windAngle),
      windZ = drift * Math.sin(windAngle);
    function draw(l) {
      const lead = l === hero;
      const age = t - l.start;
      if (age < 0 || age >= l.life) return;
      const f = age / l.life;
      const fade = smooth(age, 0, 0.48) * (1 - smooth(f, 0.66, 1));
      const sway = (opts.soft ? 0.42 : 1) * (opts.sway ?? 1);
      // The buoyant climb never levels off. A slow gust and a shorter bob
      // temporarily oppose the lift, including on a single personal flight.
      const wave = age * 1.53 + l.phase;
      const bob = lead ? 0.009 : l.size > span * 0.014 ? 0.024 : 0.012;
      const lift =
        l.speed * age * (opts.liftSpeed ?? 1) +
        span * sway * (bob * (Math.sin(wave) - Math.sin(l.phase)) + 0.004 * Math.sin(age * 2.8));
      const breeze = smooth(age, 0, 4);
      const x = l.x + span * breeze * (windX * age + sway * 0.021 * Math.sin(age * 0.56 + l.phase));
      const z = l.z + span * breeze * (windZ * age + sway * 0.017 * Math.cos(age * 0.74 + l.phase));
      const y = l.y + l.size * 0.82 + Math.max(0, lift);
      const s = l.size;
      tilt.set(0.16 * sway * Math.sin(wave), l.phase + age * 0.13, 0.22 * sway * Math.sin(age * 0.9 + l.phase));
      if (lead) {
        tracked.set(x, y, z);
        tilt.set(
          0.075 * sway * Math.sin(wave),
          opts.yaw + 0.15 * Math.sin(age * 0.63),
          0.085 * sway * Math.sin(age * 0.84),
          'YXZ',
        );
      }
      featured.setX(index, lead ? 1 : 0);
      matrix.makeRotationFromEuler(tilt).scale(scale.setScalar(s));
      matrix.setPosition(x, y, z);
      bodies.setMatrixAt(index, matrix);
      const flicker = opts.soft ? 1 : 1 + 0.082 * Math.sin(age * 4.3 + l.phase);
      color.setHex(colors[l.variant][Math.floor(rand(l.seed + 6) * 3)]).multiplyScalar(flicker);
      info.setXYZW(index, color.r, color.g, color.b, fade);
      centers.setXYZ(index, x, y - s * 0.21, z);
      const glowFade = fade * (lead ? 0.08 + 0.92 * smooth(age, 10, 15) : 1);
      radiance.setXYZW(index, color.r * glowFade, color.g * glowFade, color.b * glowFade, s * 3.65);
      index++;
    }
    field.forEach(draw);
    personal.forEach(draw);
    if (hero) draw(hero);
    bodies.count = index;
    halos.setDrawRange(0, index);
    glow.visible = bodies.visible = index > 0;
    featured.needsUpdate =
      bodies.instanceMatrix.needsUpdate =
      info.needsUpdate =
      centers.needsUpdate =
      radiance.needsUpdate =
        true;
    return hero ? tracked : null;
  }
  function clearHero() {
    ink.value?.dispose();
    ink.value = null;
    hero = null;
  }
  function clear() {
    clearHero();
    field.length = personal.length = serial = 0;
    glow.visible = bodies.visible = false;
  }
  clear();
  return {
    render,
    release,
    clear,
    endShow() {
      clearHero();
      field.length = 0;
    },
    dispose() {
      model.remove(glow, bodies);
      bodies.dispose();
      g.dispose();
      paper.dispose();
      halos.dispose();
      light.dispose();
    },
  };
}
