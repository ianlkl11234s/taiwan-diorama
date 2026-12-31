// 近景稻叢：低面數彎曲葉片／稻穗，根部固定並延續遠景的風帶。
import { BREEZE_GLSL } from './alive.js';
import * as THREE from 'three';
import { surfaceHeight, S } from './geometry.js';

export function riceClumps(surf, farm, ground, uniforms, lowPower) {
  const { half } = surf;
  const count = lowPower ? 64 : 96, leaves = lowPower ? 3 : 5, segments = 2;
  const positions = [], leaf = [], t = [], side = [], ear = [], indices = [];
  // 每葉兩段帶狀面；最後一葉是結穗時才展開的細長穗軸。
  for (let blade = 0; blade <= leaves; blade++) {
    const base = positions.length / 3;
    for (let s = 0; s <= segments; s++) for (const lr of [-1, 1]) {
      positions.push(0, 0, 0); leaf.push(blade); t.push(s / segments); side.push(lr); ear.push(blade === leaves ? 1 : 0);
    }
    for (let s = 0; s < segments; s++) {
      const a = base + s * 2;
      indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 1));
  geo.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  geo.setAttribute('aEar', new THREE.Float32BufferAttribute(ear, 1));
  geo.setIndex(indices);
  const roots = new THREE.InstancedBufferAttribute(new Float32Array(count * count * 4), 4);
  const rowAngle = new THREE.InstancedBufferAttribute(new Float32Array(count * count), 1);
  const edgeFade = new THREE.InstancedBufferAttribute(new Float32Array(count * count), 1);
  geo.setAttribute('root', roots);
  geo.setAttribute('rowAngle', rowAngle);
  geo.setAttribute('edgeFade', edgeFade);
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 root;
      attribute float rowAngle, edgeFade, aLeaf, aT, aSide, aEar;
      uniform vec2 uWindDir; uniform float uRiceTime, uRiceWind, uRiceStage, uWindAmp;
      varying float light, vEar, vFade;
      float hsh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float vnoise2(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hsh(vec3(i, 0.0)), b = hsh(vec3(i + vec2(1.0, 0.0), 0.0));
        float c = hsh(vec3(i + vec2(0.0, 1.0), 0.0)), d = hsh(vec3(i + vec2(1.0, 1.0), 0.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      ${BREEZE_GLSL}
      void main(){
        vec2 p = root.xz, windDir = uWindDir;
        float along = dot(p, windDir), across = dot(p, vec2(-windDir.y, windDir.x));
        float gust = gustAt(along,across,10.,uRiceTime);
        float wave = sin(along * 0.070 - uRiceTime * 0.65449847 + 3.2 * gust);
        float bend = uRiceWind * min(1.5, uWindAmp) * smoothstep(-0.68, 1.0, wave) * (0.35 + 0.65 * gust);
        float heading = step(2.5, uRiceStage);
        float bladeSeed = fract(root.w * 17.0 + aLeaf * 0.618);
        vec2 row = vec2(cos(rowAngle), -sin(rowAngle)), lateral = vec2(-row.y, row.x);
        float isEar = aEar * heading;
        float height = mix(0.52, 1.08, root.w) * mix(0.92, 1.08, bladeSeed);
        height *= mix(0.72, 1.0, step(1.5, uRiceStage)) * mix(1.0, 1.14, heading);
        float curve = aT*aT*(0.11 + 0.16*bladeSeed) + bend*aT*aT*0.34;
        float fan = (bladeSeed - 0.5) * (0.30 + 0.12*sin(aLeaf*4.1));
        vec2 baseDir = mix(lateral, row, mod(aLeaf, 2.0));
        vec2 offset = baseDir*fan*2.2*aT + windDir*curve;
        float earT = aT * isEar;
        if (aEar > 0.5) offset = windDir*(0.17 + bend*0.22)*earT + row*0.07*sin(earT*5.0);
        float width = mix(0.067, 0.009, aT) * mix(0.78, 1.12, bladeSeed) * mix(1.0, 0.60, aEar);
        vec2 horizontal = offset + baseDir*aSide*width;
        vec3 world = root.xyz + vec3(horizontal.x, height*(aEar > 0.5 ? earT : aT), horizontal.y);
        vec3 scenePos = world * 0.001;
        vFade = edgeFade * (1.0 - smoothstep(0.33,0.46,distance(cameraPosition,scenePos)));
        vEar = aEar * heading;
        light = 0.52 + root.w*0.24 + aT*(0.32 + bend*0.25);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(scenePos, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uRiceStage, uNight;
      varying float light, vEar, vFade;
      void main(){
        float riceVisible = step(0.5, uRiceStage) * (1.0 - step(3.5, uRiceStage));
        riceVisible += step(5.5, uRiceStage) * (1.0 - step(6.5, uRiceStage));
        if (riceVisible < 0.5 || vFade < 0.015) discard;
        vec3 young = vec3(0.29, 0.48, 0.14), green = vec3(0.14, 0.34, 0.055), gold = vec3(0.76, 0.47, 0.078);
        vec3 rice = uRiceStage < 1.5 ? young : (uRiceStage < 2.5 ? green : gold);
        rice = mix(rice, vec3(0.86, 0.61, 0.16), vEar);
        gl_FragColor = vec4(rice * light * (1.0 - 0.87*uNight), vFade*riceVisible);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  let oldX, oldY;
  mesh.userData.place = target => {
    const cx = Math.round(target.x / S / 16)*16, cy = -Math.round(target.z / S / 16)*16;
    if (cx === oldX && cy === oldY) return;
    oldX = cx; oldY = cy;
    let n = 0;
    const pixel = (w, u, v) => (Math.floor(v*w)*w + Math.floor(u*w))*4;
    for (let i = -count/2; i < count/2; i++) for (let j = -count/2; j < count/2; j++) {
      if (i*i + j*j >= count*count/4) continue;
      const seed = (Math.imul(cx+i,73856093) ^ Math.imul(cy+j,19349663)) >>> 0;
      const x = cx + i + (seed & 255)/512, y = cy + j - ((seed>>8)&255)/512;
      const u = 0.5 + x/(2*half), v = 0.5 + y/(2*half);
      if (u <= 0 || v <= 0 || u >= 1 || v >= 1) continue;
      const k = pixel(farm.width,u,v), r = pixel(ground.width,u,1-v);
      if (farm.data[k] < 50 || farm.data[k+2] || farm.data[k+3] || ground.data[r] || ground.data[r+3]) continue;
      const h = surfaceHeight(surf,x,y);
      if (Number.isFinite(surf.seaLevel) && h <= surf.seaLevel) continue;
      roots.setXYZW(n, x, h - 0.04, -y, ((seed>>16)&255)/255);
      rowAngle.setX(n, Math.PI * farm.data[k+1] / 255);
      edgeFade.setX(n++, 1 - THREE.MathUtils.smoothstep(Math.hypot(i, j), count*0.22, count*0.50));
    }
    geo.instanceCount = n;
    roots.needsUpdate = true;
    rowAngle.needsUpdate = true;
    edgeFade.needsUpdate = true;
  };
  return mesh;
}
