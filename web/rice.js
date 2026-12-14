// 近看才建一批稻叢，根部固定在地面，葉尖跟隨和遠景同方向的風帶。
import * as THREE from 'three';
import { sampleE, S } from './geometry.js';

export function riceClumps(surf, farm, ground, uniforms, lowPower) {
  const count = lowPower ? 80 : 128;
  const { half, E, N } = surf;
  const positions = [];
  for (const tilt of [-0.32, 0, 0.32]) {
    positions.push(-0.12,0,0, 0.12,0,0, tilt,1,0, 0,0,-0.12, 0,0,0.12, 0,0.92,tilt);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  const roots = new THREE.InstancedBufferAttribute(new Float32Array(count * count * 4),4);
  geo.setAttribute('root',roots);
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 root;
      uniform float uRiceTime, uRiceWind, uRiceStage;
      varying float light;
      void main(){
        vec2 p = root.xz;
        float wind = dot(p, vec2(0.83,0.557));
        float bend = uRiceWind * (0.5 + 0.5*sin(wind*0.084 - uRiceTime*1.32 + sin(p.y*0.043)));
        vec3 tip = position;
        tip.y *= (uRiceStage < 1.5 ? 0.56 : 1.04) * (0.83 + 0.34*root.w);
        tip.xz += vec2(0.40,0.26)*bend*position.y*position.y;
        light = 0.54 + root.w*0.28 + position.y*(0.42 + bend*0.28);
        gl_Position = projectionMatrix*modelViewMatrix*vec4((root.xyz + tip)*0.001,1.);
      }`,
    fragmentShader: `
      uniform float uRiceStage, uNight;
      varying float light;
      void main(){
        vec3 leaf = uRiceStage > 2.5 ? vec3(0.95,0.62,0.13) : vec3(0.24,0.49,0.066);
        gl_FragColor = vec4(leaf * light * (1.0-0.87*uNight),1.);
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
    const pixel = (w,u,v) => (Math.floor(v*w)*w + Math.floor(u*w))*4;
    for (let i = -count/2; i < count/2; i++) for (let j = -count/2; j < count/2; j++) {
      const x = cx + i, y = cy + j;
      const u = 0.5 + x/(2*half), v = 0.5 + y/(2*half);
      if (u <= 0 || v <= 0 || u >= 1 || v >= 1) continue;
      const k = pixel(farm.width,u,v), r = pixel(ground.width,u,1-v);
      if (farm.data[k] < 50 || farm.data[k+2] || farm.data[k+3] || ground.data[r] || ground.data[r+3]) continue;
      const h = sampleE(E,half,N,x,y);
      if (Number.isFinite(surf.seaLevel) && h <= surf.seaLevel) continue;
      const seed = (Math.imul(x,73856093) ^ Math.imul(y,19349663)) >>> 0;
      roots.setXYZW(n++, x + (seed & 255)/512, h - 0.15, -y + ((seed>>8)&255)/512, ((seed>>16)&255)/255);
    }
    geo.instanceCount = n;
    roots.needsUpdate = true;
  };
  return mesh;
}
