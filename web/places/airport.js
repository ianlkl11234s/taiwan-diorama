import { jet } from './jet.js';
import { turboprop } from './turboprop.js';
import * as T from 'three';
import { shapes, bake } from './shapes.js';
export const center = [121.551, 25.069],
  span = 3200;
const white = 0xf8f3e7,
  glass = 0x324e62,
  red = 0xc04a36,
  gold = 0xffdb92,
  tyre = 0x222a31,
  grass = 0x74806a;
export function aircraft(prop, night, moving = false) {
  return prop ? turboprop('AT76', night) : jet(night, 0, !moving);
}

function curve(group, color, points, radius = 0.16) {
  const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  const mesh = new T.Mesh(
    new T.TubeGeometry(path, 20, radius, 6, false),
    new T.MeshStandardMaterial({ color, roughness: 0.9 }),
  );
  group.add(mesh);
  return mesh;
}

function ribbon(group, color, points, width, y = 0.1) {
  const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  const vertices = [],
    indices = [],
    steps = 20;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps,
      p = path.getPoint(u),
      tangent = path.getTangent(u).normalize();
    const side = new T.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(width / 2);
    vertices.push(p.x + side.x, y, p.z + side.z, p.x - side.x, y, p.z - side.z);
    if (i) indices.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, roughness: 0.9 }));
  group.add(mesh);
  return mesh;
}

function vehicle(group, x, z, kind, night) {
  const { box, cyl } = shapes(group, night);
  const color = kind === 'bus' ? 0xd4d5ce : kind === 'fuel' ? 0xe6e1d3 : 0xa7bbbd;
  box(color, x, 1, z, kind === 'bus' ? 6 : 3.8, 1.55, 2.05);
  if (kind === 'fuel') cyl(0xe9e5da, x - 1, 1.85, z, 0.82, 2.2, 12).rotation.z = Math.PI / 2;
  for (const dx of [-1.1, 1.1])
    for (const dz of [-0.78, 0.78]) cyl(tyre, x + dx, 0.36, z + dz, 0.3, 0.2, 10).rotation.x = Math.PI / 2;
}
const radius = 76.5;
function exitPose(distance) {
  const arc = Math.min(distance / radius, Math.PI);
  const a = Math.min(Math.PI / 2, arc),
    b = Math.max(0, arc - Math.PI / 2);
  return [
    -332 + radius * (Math.sin(a) + 1 - Math.cos(b)) + Math.max(0, distance - radius * Math.PI),
    radius * (1 - Math.cos(a) + Math.sin(b)),
    b - a,
  ];
}
export function trajectory(t, departure = false) {
  const ease = (u) => T.MathUtils.smoothstep(u, 0, 1);
  if (departure) {
    const roll = Math.min(18, t),
      air = Math.max(0, t - 18);
    return {
      x: -1190 + 68 * ((roll * roll) / 36 + air),
      y: 0.24 + (air < 3 ? air * air * 1.12 : 6.72 * (air - 1.5)),
      z: 0,
      yaw: 0,
      pitch: 0.115 * ease((t - 16) / 2.7),
    };
  }
  const elapsed = t - 14,
    brake = T.MathUtils.clamp(elapsed, 0, 16);
  const d = Math.min(0, elapsed) * 70;
  const h = d < -200 ? (-d - 100) * 0.053 : (d * d * 0.053) / 400;
  const [x, z, yaw] = exitPose(Math.max(0, t - 30) * 13.5);
  return {
    x: t < 30 ? -1000 + d + 70 * brake - (56.5 * brake * brake) / 32 : x,
    y: 0.24 + h - 0.08 * ease(z / 30),
    z,
    yaw,
    pitch: 0.061 * ease((t - 11.4) / 2.6) * (1 - ease((t - 14) / 1.65)),
  };
}
export function create({ night = false, departure = false, operations } = {}) {
  const group = new T.Group(),
    ground = new T.Group();
  group.add(ground);
  const { box, cyl, face } = shapes(ground, night);
  const asphalt = 0x505862,
    taxi = 0x858887,
    apron = 0xb4ada0;
  // One turf surface. In particular, do not stack mowing stripes above
  // another sheet of grass a few millimetres away at city zoom levels.
  const turf = (color, x0, x1, z0, z1) =>
    face(color, [x0,.05,z0], [x0,.05,z1], [x1,.05,z1], [x1,.05,z0]);
  turf(grass,-1345,1345,-87,34);
  turf(grass,-1345,1345,110,181);
  for (let i=0; i<34; i++) {
    const x=-1360+80*i;
    turf(i%2 ? 0x849276 : 0x8b987c, Math.max(-1345,x), Math.min(1345,x+80), 34,110);
  }
  box(asphalt, 0, 0.12, 0, 2605, 0.24, 60);
  for (let x = -1200; x <= 1200; x += 60) {
    if (Math.abs(x) < 1200) box(white, x, 0.26, 0, 30, 0.04, 1.4);
    for (const s of [-1, 1]) box(gold, x, 0.4, s * 30, 2, 0.5, 1.2);
  }
  for (const s of [-1, 1]) {
    // Threshold designators in seven-segment strokes, read from each approach.
    const digits = s < 0 ? ['12', '012345'] : ['01346', '0123456'];
    for (const [i, segments] of digits.entries()) {
      const z = s * (i === 0 ? 6 : -6);
      for (const key of segments) {
        const [dx, dz, w, h] = [
          [9, 0, 2, 9],
          [4.5, 4, 9, 2],
          [-4.5, 4, 9, 2],
          [-9, 0, 2, 9],
          [-4.5, -4, 9, 2],
          [4.5, -4, 9, 2],
          [0, 0, 2, 9],
        ][+key];
        box(white, s * (1200 - dx), 0.28, z - s * dz, w, 0.04, h);
      }
    }
    box(white, 0, 0.27, 27 * s, 2580, 0.05, 1);
    for (let i = -5; i <= 5; i++) box(white, s * 1265, 0.27, i * 4, 30, 0.05, 2.4);
    for (const z of [-12, 12]) box(white, s * 970, 0.27, z, 45, 0.05, 7);
  }
  box(taxi, 0, 0.08, 153, 2490, 0.16, 28);
  curve(
    ground,
    gold,
    [
      [-1240, 0.19, 153],
      [-760, 0.19, 153],
      [-550, 0.19, 153],
      [-340, 0.19, 153],
      [1230, 0.19, 153],
    ],
    0.18,
  );
  for (const x of [-1230, -940, 290, 870, 1230]) {
    ribbon(
      ground,
      taxi,
      [
        [x - 18, 0.1, 30],
        [x, 0.1, 68],
        [x + 12, 0.1, 112],
        [x + 10, 0.1, 153],
      ],
      28,
      0.1,
    );
    curve(
      ground,
      gold,
      [
        [x - 18, 0.25, 30],
        [x, 0.25, 68],
        [x + 12, 0.25, 112],
        [x + 10, 0.25, 153],
      ],
      0.18,
    );
  }
  // The paint, pavement and nose heading use the same two tangent arcs.
  const path = Array.from({ length: 49 }, (_, i) => {
    const [x, z] = exitPose((i * Math.PI * radius) / 48);
    return [x, 0.21, z];
  });
  ribbon(ground, taxi, path, 29, 0.16);
  ribbon(ground, gold, path, 0.72, 0.235);
  for (const side of [-1, 1])
    for (let i = 0; i < 9; i++) {
      const len = 94 + 17 * i;
      box(i % 2 ? 0x3e474c : 0x444d53, -999 + 13 * i, 0.255, side * (1.8 + i * 0.39), len, 0.016, 0.29);
    }
  box(apron, -241, 0.05, 367.75, 810, 0.1, 402.5);
  for (let i = 0; i < 20; i++) box(0xa8a296, -624 + 40 * i, 0.108, 350, 0.17, 0.009, 357);
  for (let z = 192; z < 516; z += 36) box(0xa8a296, -241, 0.108, z, 809, 0.009, 0.17);
  for (const z of [220, 408]) for (let x = -620; x < 155; x += 12) box(white, x, 0.135, z, 5, 0.02, 0.4);
  for (const [x, z, w] of [
    [-375, 555, 230],
    [-150, 570, 215],
  ]) {
    box(white, x, 10, z, w, 20, 70);
    box(glass, x, 15, z, w + 1, 7, 71);
    for (let u = -w / 2 + 3; u < w / 2; u += 6) box(white, x + u, 14, z, 0.55, 10, 72);
    box(white, x, 9, z + 41, w + 3, 1.25, 16);
    for (let u = -w / 2 + 5; u < w / 2; u += 15) box(0xbdb9ae, x + u, 4.5, z + 47, 1, 9, 1);
    box(white, x, 21, z, w + 6, 3, 76);
    for (let i = -2; i <= 2; i++) box(0x9aaaaa, x + 40 * i, 23, z, 31, 2, 62);
  }
  for (let i = 0; i < 7; i++) {
    const x = -449 + i * 60,
      z = i < 4 ? 519 : 534;
    box(glass, x, 8, z - 19, 6, 5, 43);
    box(white, x, 11, z - 19, 7, 1, 43);
    box(white, x, 7, z - 41, 10, 12, 9);
    box(gold, x + 8, 0.16, 365, 0.68, 0.05, 191);
    for (const d of [-1, 1]) box(white, x + 8 + d * 22, 0.155, z - 69, 0.5, 0.05, 55);
    box(0x8e897f, x + 8, 0.146, z - 96, 44, 0.03, 0.65);
    if (i % 3 === 0) {
      const p = aircraft(i === 0, night);
      p.position.set(x + 8, i === 0 ? 2.64 : 3.46, z - 56);
      p.rotation.y = -Math.PI / 2;
      ground.add(p);
    }
  }
  cyl(white, -24, 22, 501, 6, 44, 10, 9);
  cyl(glass, -24, 46, 501, 13, 8, 10, 9);
  cyl(white, -24, 51, 501, 14, 2, 10);
  cyl(red, -24, 57, 501, 0.62, 12);
  for (const [x, z, w, d] of [
    [720, 350, 150, 95],
    [980, 360, 120, 80],
    [1100, 450, 100, 65],
  ]) {
    box(0x89918d, x, 12, z, w, 24, d);
    box(0x596465, x, 24.5, z, w + 4, 1.5, d + 4);
    for (let k = -2; k <= 2; k++) box(0x414b4d, x + k * 22, 9, z - d / 2 - 0.3, 14, 16, 1);
  }
  for (let x = -1210; x < 1230; x += 18) {
    box(0x68716c, x, 1.3, -83, 0.17, 2.6, 0.17);
    box(0x68716c, x, 2.35, -83, 18, 0.12, 0.12);
  }
  box(0x787d7a, 49, 0.15, 349, 140, 0.1, 98);
  for (let i = 0; i < 39; i++) {
    const x = -17 + i * 3.5;
    for (const z of [320, 331, 357, 368]) {
      box(white, x - 1.65, 0.23, z, 0.14, 0.025, 6);
      if ((i + z) % 5 !== 0) box([0xd9d8d2, 0x6e808b, 0x98725d][(i + z) % 3], x, 0.96, z, 2.1, 1.5, 4.8);
    }
  }
  vehicle(ground, -330, 438, 'bus', night);
  vehicle(ground, -210, 420, 'fuel', night);
  vehicle(ground, 85, 390, 'tug', night);
  bake(ground);
  if (operations) {
    group.rotation.y = -0.038;
    group.position.set(151, 0, -80);
    const seek = operations(group, null, 'airport', night);
    seek(0);
    return { group, seek };
  }
  const plane = aircraft(departure, night, true),
    smoke = new T.Group();
  group.add(plane, smoke);
  const smokeMaterial = new T.MeshStandardMaterial({
    color: 0xaeb4b1,
    transparent: true,
    opacity: 0,
    roughness: 1,
    depthWrite: false,
  });
  for (const [x, z, r] of [
    [0, -2.5, 1.1],
    [7, 2.3, 1.45],
    [15, -1.7, 1.8],
  ]) {
    const puff = new T.Mesh(new T.SphereGeometry(r, 8, 6), smokeMaterial);
    puff.position.set(x, 1.1 + r, z);
    smoke.add(puff);
  }
  plane.name = 'movement';
  const movingMats = new Set();
  plane.traverse((m) => {
    if (m.isMesh) movingMats.add(m.material);
  });
  // A shallow feathered projection remains legible when a large city shadow map
  // no longer resolves the contact between the wings and the runway.
  const shade = new T.Mesh(
    new T.PlaneGeometry(52, 44),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { strength: { value: 0 }, blur: { value: 0 } },
      vertexShader: `varying vec2 v;void main(){v=(uv-.5)*vec2(52.,44.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v; uniform float strength,blur;
    void main(){
      float x=v.x,z=abs(v.y);
      float body=length(vec2(max(abs(x)-15.,0.),z))-2.;
      float wing=max(abs(x+z*.31)-3.7+z*.14,z-17.);
      float tail=max(abs(x+14.+z*.35)-1.65,z-6.);
      float d=min(min(body,wing),tail);
      gl_FragColor=vec4(.038,.049,.06,strength*(1.-smoothstep(-blur,blur,d)));
    }`,
    }),
  );
  shade.rotation.order = 'YXZ';
  shade.rotation.x = -Math.PI / 2;
  shade.userData.keepColor = true;
  group.add(shade);
  const bus = new T.Group();
  vehicle(bus, 0, 0, 'bus', night);
  group.add(bake(bus));
  group.rotation.y = -0.038;
  group.position.set(151, 0, -80);
  const smooth = (x) => {
    x = T.MathUtils.clamp(x, 0, 1);
    return x * x * (3 - 2 * x);
  };
  function seek(seconds) {
    const t = ((seconds % 48) + 48) % 48;
    const flight = trajectory(t, departure);
    const { x, y, z, yaw, pitch } = flight;
    const { main, axle, radius } = plane.userData.dim || { main: 2, axle: 2.9, radius: 0.46 };
    const offset = main * Math.cos(pitch) - axle * Math.sin(pitch);
    plane.position.set(
      x + offset * Math.cos(yaw),
      y + radius + main * Math.sin(pitch) + axle * Math.cos(pitch),
      z - offset * Math.sin(yaw),
    );
    plane.rotation.set(0, yaw, pitch, 'YXZ');
    if (departure) plane.getObjectByName('gear').scale.y = 1 - 0.98 * smooth((t - 21) / 3.3);
    plane.userData.spoil?.(departure ? 0 : smooth((t - 14) / 0.7) * (1 - smooth((t - 23) / 5)));
    for (const rotor of plane.userData.rotors) rotor.rotation.x = t * 16;
    const alpha = departure ? smooth(t / 1.4) : 1 - smooth((t - 46) / 2);
    plane.visible = alpha > 0;
    for (const m of movingMats) {
      m.transparent = alpha < 1;
      m.opacity = alpha;
    }
    const age = Math.max(0, t - 14);
    smoke.visible = !departure && age > 0 && age < 1.55;
    smokeMaterial.opacity = 0.24 * smooth(age / 0.15) * (1 - smooth(age / 1.55));
    smoke.position.set(-1000 + 7 * age, 0.24 + 0.5 * age, 0);
    smoke.scale.setScalar(0.6 + Math.min(age, 2));
    const air = Math.max(0, y - 0.24);
    shade.rotation.y = yaw;
    shade.position.set(x + 1.8 + air * 0.53, 0.36, z - 1.6 - air * 0.5);
    shade.material.uniforms.strength.value = alpha * 0.39 * (1 - smooth(air / 21));
    shade.material.uniforms.blur.value = 0.77 + air * 0.22;
    const theta = (t * Math.PI) / 24;
    bus.position.set(-312 + 91 * Math.sin(theta), 0, 393 - 11 * Math.cos(theta));
    bus.rotation.y = -Math.atan2(11 * Math.sin(theta), 91 * Math.cos(theta));
  }
  seek(0);
  return { group, seek };
}
