import * as T from 'three';
import { shapes, bake } from './shapes.js';

export const center = [120.29005, 22.5959],
  span = 860;

const steel = 0x304755,
  darkSteel = 0x233842,
  concrete = 0x96958d,
  cream = 0xdedacf,
  paint = 0xb56f35,
  safety = 0xd3bd72,
  light = 0xf0ca83,
  glass = 0x64818a,
  containers = [0x9b5b49, 0x4c7180, 0x9b8549, 0x647a70, 0xb6afa0];

function vessel(cargo, night) {
  const g = new T.Group(),
    { mesh, box, cyl, rod } = shapes(g, night);
  const l = cargo ? 95 : 42,
    w = cargo ? 16 : 9;
  const path = new T.Shape();
  path.moveTo(-l, -w * 0.7);
  path.lineTo(-l + 8, -w);
  path.lineTo(l * 0.65, -w);
  path.quadraticCurveTo(l * 0.92, -w, l, 0);
  path.quadraticCurveTo(l * 0.92, w, l * 0.65, w);
  path.lineTo(-l + 8, w);
  path.lineTo(-l, w * 0.7);
  path.closePath();
  const hull = mesh(
    new T.ExtrudeGeometry(path, { depth: cargo ? 9 : 5, bevelEnabled: false }),
    cargo ? steel : cream,
  );
  hull.position.y = -0.65;
  hull.rotation.x = -Math.PI / 2;
  // A dark lower hull and fine pale waterline make the silhouette read at distance.
  for (const sign of [-1, 1]) box(darkSteel, -0.09 * l, 0.65, sign * w, 1.43 * l, 0.94, 0.18);
  box(cargo ? cream : steel, -3, cargo ? 9 : 5, 0, 1.55 * l, 1.5, 1.93 * w);
  for (const side of [-1, 1]) {
    rod(
      cargo ? cream : steel,
      [-0.72 * l, cargo ? 10.6 : 6.5, side * (w + 0.35)],
      [0.64 * l, cargo ? 10.6 : 6.5, side * (w + 0.35)],
      0.22,
    );
    rod(
      cargo ? cream : steel,
      [-0.72 * l, cargo ? 10.6 : 6.5, side * (w + 0.35)],
      [-0.72 * l, cargo ? 9.2 : 5.1, side * (w + 0.35)],
      0.18,
    );
  }
  if (cargo) {
    for (let i = 0; i < 9; i++)
      for (let j = -2; j <= 2; j++) {
        const h = 3 * (2 + ((i + j + 3) % 3));
        for (let k = 0; k < h / 3; k++)
          box(containers[(i * 3 + j + k + 5) % 5], -49 + i * 13, 11.18 + 3 * k, j * 5.5, 12, 2.9, 5);
      }
    box(cream, -69, 17, 0, 14, 16, 23);
    box(glass, -69, 21, -11.8, 10, 5, 0.45);
    box(glass, -69, 21, 11.8, 10, 5, 0.45);
    box(steel, -69, 24, 0, 17, 3, 30);
    box(cream, -69, 26, 0, 18, 1, 31);
    cyl(0xae4737, -82, 17, 0, 3, 16);
    cyl(darkSteel, -82, 25, 0, 1.2, 3);
  } else {
    for (let i = 0; i < 3; i++) {
      box(cream, -3, 7 + i * 4, 0, 57 - i * 9, 4, 16 - i * 2);
      box(night ? light : glass, -3, 8 + i * 4, 0, 57.2 - i * 9, 1.7, 16.3 - i * 2);
    }
    box(cream, -12, 19, 0, 15, 9, 14);
    box(glass, -12, 21, -7.2, 11, 3, 0.35);
    box(glass, -12, 21, 7.2, 11, 3, 0.35);
    cyl(0xb76b4d, -23, 19, 0, 2.5, 8);
    cyl(steel, -23, 23, 0, 2.55, 1);
    for (const sign of [-1, 1]) {
      for (let j = -6; j <= 6; j++) box(cream, j * 3.8, 8, sign * 8.16, 0.33, 2, 0.22);
      for (let j = -1; j <= 1; j++) box(safety, j * 8, 11, sign * 7.5, 5, 1.5, 2);
    }
    cyl(steel, 8, 20, 0, 0.24, 8);
    box(cream, 8, 23.5, 0, 0.52, 0.46, 5);
  }
  return bake(g);
}

// A transparent local strip follows successive hull poses. No time integration,
// frame buffers or access to the host water shader are needed.
function waterline(cargo, night) {
  const length = cargo ? 95 : 42,
    width = cargo ? 16 : 9;
  const segments = 64,
    coords = [],
    uv = [],
    index = [];
  for (let i = 0; i <= segments; i++) {
    const d = ((cargo ? 205 : 212) * i) / segments;
    for (const v of [-1, 1]) {
      coords.push(length - d, 0.15, v * 44);
      uv.push(d, v * 44);
    }
    const k = 2 * i;
    if (i) index.push(k - 2, k, k - 1, k - 1, k, k + 1);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const phase = { value: 0 };
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      phase,
      fade: { value: 1 },
      width: { value: width },
      len: { value: length * 2 },
      foam: { value: new T.Color(night ? 0x81bccc : 0xe1faf4) },
    },
    vertexShader: `varying vec2 p;
 void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 p;
 uniform float phase,fade,width,len;
 uniform vec3 foam;
 void main(){
   float x=p.x, y=abs(p.y);
   float a=sin(x*.75+sin(p.y*2.1+phase*3.)-phase*7.+1.4*sin(x*.17+p.y*.53-phase*2.));
   float b=sin(p.y*2.7+x*.25+phase*4.+a+sin(x*.91+phase*3.));
   float f=.5+.25*a+.25*b;
   float edge=width*sqrt(smoothstep(0.,len*.16,x));
   float shade=(1.-smoothstep(edge-1.,edge+3.+f*3.,y))*(1.-smoothstep(len-4.,len+1.,x));
   vec3 pigment=mix(vec3(.013,.05,.067),foam*.53,step(.58,f)*.61);
   float alpha=shade*(.29+.16*f);
   if(len<100.){
     float spread=x*.257+3.1*(1.-exp(-.18*x));
     float d=y-spread+.6*a+.35*b;
     float rim=exp(-abs(d)*.82)+.39*exp(-abs(d-3.1)*1.12);
     float bow=rim*(1.-smoothstep(31.,152.,x))*(.48+.51*f);
     float age=max(0.,x-len);
     float wash=(1.-smoothstep(2.,9.+age*.095,y+.65*a))*smoothstep(-1.,3.,x-len)*(1.-smoothstep(0.,121.,age));
     float wave=clamp(bow+wash*(.12+.5*f*f),0.,.88);
     pigment=mix(pigment,foam,smoothstep(.0,.22,wave));
     alpha=max(alpha,wave);
   }
   gl_FragColor=vec4(pigment,fade*alpha);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(geometry, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.userData.keepColor = true;
  function update(t, opacity, pose) {
    phase.value = (t * Math.PI) / 24;
    mat.uniforms.fade.value = opacity;
    if (!pose) return;
    const pos = geometry.attributes.position;
    for (let i = 0; i <= segments; i++) {
      const d = uv[4 * i],
        since = Math.max(0, d - length * 2);
      const { point, tangent } = pose(t - since / 4);
      const stern = point.addScaledVector(tangent, length - d + since);
      for (let j = 0; j < 2; j++) {
        const lateral = uv[i * 4 + j * 2 + 1];
        pos.setXYZ(i * 2 + j, stern.x - lateral * tangent.z, 0.16, stern.z + lateral * tangent.x);
      }
    }
    pos.needsUpdate = true;
  }
  return { mesh, update };
}

function trailer({ box, cyl }, x, z) {
  box(cream, x, 3.5, z, 13, 4, 4.5);
  box(steel, x + 6, 2.7, z, 3, 2.4, 4);
  for (const dx of [-4, 4])
    for (const side of [-1, 1]) cyl(darkSteel, x + dx, 1.45, z + side * 2.5, 0.8, 0.55, 10);
}

export function create({ night = false } = {}) {
  const group = new T.Group(),
    { box, rod, cyl } = shapes(group, night);
  // Local x runs along the quay. Positive z points towards the harbour.
  group.rotation.y = -Math.atan2(475, 285);
  box(concrete, 0, 1, -49, 490, 2, 98);
  for (let i = -8; i <= 8; i++)
    for (let j = 0; j < 4; j++) {
      if (i >= 4 && j === 3) continue; // clear the warehouse footprint at the rear apron
      const h = 3 * (1 + (Math.abs(i * 7 + j * 3) % 4));
      for (let k = 0; k < h / 3; k++)
        for (const d of [-6, 6])
          box(
            containers[(i + 2 * j + k + 10 + (d > 0 ? 2 : 0)) % 5],
            i * 26 + d,
            3.5 + 3 * k,
            -42 - j * 14,
            11.7,
            2.87,
            9.6,
          );
    }
  // Restrained lane marks, trailers, fenders and bollards give the apron a working scale.
  for (let x = -214; x <= 214; x += 34) {
    box(safety, x, 2.05, -5, 18, 0.11, 0.5);
    cyl(darkSteel, x + 10, 3.1, 1.5, 1.05, 2.2, 12);
    cyl(darkSteel, x + 10, 4.4, 1.5, 1.3, 0.25, 12);
  }
  for (const x of [-186, -42, 110]) trailer({ box, cyl }, x, -18);
  for (let x = -220; x <= 220; x += 22) box(darkSteel, x, 1.5, 1.5, 6, 1.2, 1.4);
  box(0x73766f, 170, 16, -89, 102, 28, 18);
  box(cream, 170, 30.4, -79.5, 106, 1.4, 2);
  for (let x = 126; x <= 214; x += 11) box(glass, x, 12, -79.4, 7, 6, 0.5);
  for (const x of [-170, -88, -6, 100, 182]) {
    for (const s of [-1, 1]) {
      for (const z of [-26, -5]) {
        rod(paint, [x + s * 14, 2, z], [x + s * 7, 42, z], 1.8);
        box(steel, x + s * 14, 3, z, 8, 3, 4);
      }
      rod(paint, [x + s * 7, 42, -6], [x + s * 4, 67, -6], 1.25);
      for (const end of [-37, 18, 50]) rod(steel, [x + s * 4, 67, -6], [x + s * 4, 42, end], 0.45);
      box(paint, x + s * 4, 42, 6, 1.8, 3, 92);
      if (x !== -88) rod(steel, [x + s * 3, 41, 24], [x + s * 3, 32, 24], 0.25);
    }
    box(paint, x, 67, -6, 11, 2, 3);
    box(light, x, 39, 6, 6, 5, 7);
    if (x !== -88) box(paint, x, 32, 24, 10, 1, 4);
    box(cream, x, 45, -30, 10, 6, 13);
  }
  bake(group);
  const lift = new T.Group(),
    hook = shapes(lift, night);
  hook.box(paint, 0, 0, 0, 13, 1, 4);
  hook.box(containers[2], 0, -2, 0, 12, 3, 3);
  const wires = [-4, 4].map((dx) => hook.box(steel, dx, 0.5, 0, 0.22, 1, 0.22));
  group.add(lift);
  const cargo = vessel(true, night),
    moored = waterline(true, night);
  cargo.position.set(-90, 0, 21);
  moored.mesh.position.copy(cargo.position);
  const ferry = vessel(false, night),
    navigation = new T.Group(),
    wake = waterline(false, night);
  navigation.name = 'passenger';
  navigation.add(ferry);
  group.add(cargo, moored.mesh, wake.mesh, navigation);
  // Eastbound, approximately 4 m/s. Past stern positions extend the first tangent.
  function pose(t) {
    const x = -123 + 4 * t,
      z = 150 - 0.24 * x + 4 * Math.sin(x / 49);
    return {
      point: new T.Vector3(x, 0, z),
      tangent: new T.Vector3(1, 0, -0.24 + (4 / 49) * Math.cos(x / 49)).normalize(),
    };
  }
  function seek(seconds) {
    const t = ((seconds % 48) + 48) % 48,
      a = (t * Math.PI) / 24;
    const { point, tangent } = pose(t);
    navigation.position.copy(point);
    navigation.rotation.y = -Math.atan2(tangent.z, tangent.x);
    ferry.position.y = 0.12 * Math.sin(5 * a) + 0.05 * Math.sin(9 * a);
    ferry.rotation.z = 0.005 * Math.sin(4 * a);
    ferry.rotation.x = 0.012 * Math.sin(7 * a);
    const fade = T.MathUtils.smoothstep(Math.min(t, 48 - t), 0, 2);
    navigation.visible = fade > 0;
    ferry.traverse((m) => {
      if (m.isMesh) {
        m.material.transparent = fade < 1;
        m.material.opacity = fade;
      }
    });
    wake.update(t, fade, pose);
    moored.update(t, 1);
    const y = 27 + 9 * Math.sin(a) ** 2;
    lift.position.set(-88, y, 24 * Math.cos(a));
    for (const wire of wires) {
      wire.position.y = (41 - y) / 2;
      wire.scale.y = 41 - y;
    }
  }
  seek(0);
  return { group, seek };
}
