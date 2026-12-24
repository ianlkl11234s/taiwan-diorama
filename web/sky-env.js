import * as THREE from 'three';
import { sunTint } from './film.js';

// 戶外的環境光：天空與地面反光。取代原本的室內攝影棚貼圖，只用在「微縮街景」。
// 玻璃、車漆、水面映出的是這片天；陰影裡的補光也來自它，所以會跟著時刻變色。
// 天空轉成「朝上的面平均亮度 1.58」，與攝影棚貼圖相同，原本的曝光與光比因此不用重調。
export const ROOM_UP = 1.58;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// 各時刻的天色，線性值。sun 是太陽那一側的地平線，anti 是背對太陽的那一側。
export function skyPalette(el, night = 0, overcast = 0) {
  const low = 1 - sstep(5, 32, el), tint = sunTint(el).map((v) => Math.min(1.6, v));
  let zenith = mix([0.44, 0.54, 0.74], [0.40, 0.44, 0.56], low);
  let sun = mix([0.92, 1.04, 1.18], [1.55, 0.96, 0.52], low), anti = mix([0.88, 1.00, 1.12], [0.80, 0.70, 0.74], low);
  let halo = tint.map((v) => v * (1.5 + 1.7 * low));
  zenith = mix(zenith, [0.060, 0.074, 0.115], night); sun = mix(sun, [0.13, 0.115, 0.14], night); anti = mix(anti, [0.10, 0.10, 0.15], night); halo = halo.map((v) => v * (1 - night));
  const grey = mix([0.86, 0.91, 1], [0.07, 0.075, 0.10], night);
  return { zenith: mix(zenith, grey, overcast), sun: mix(sun, grey.map((v) => v * 0.8), overcast), anti: mix(anti, grey.map((v) => v * 0.8), overcast), halo: halo.map((v) => v * (1 - overcast)) };
}
// 太陽在 -z 方向，仰角 el。x、y、z 為單位向量。
export function skyRadiance(p, el, x, y, z) {
  const e = Math.max(0, el) * Math.PI / 180, up = Math.max(0, y), side = 0.5 - 0.5 * z / Math.max(1e-4, Math.hypot(x, z));
  const facing = side * side * (3 - 2 * side), near = Math.max(0, y * Math.sin(e) - z * Math.cos(e));
  const band = Math.exp(-up * 4.2), glow = 0.55 * near ** 10 + 1.4 * near ** 90;
  return [0, 1, 2].map((i) => p.zenith[i] + (p.anti[i] + (p.sun[i] - p.anti[i]) * facing - p.zenith[i]) * band + p.halo[i] * glow);
}
// 朝上的面收到的平均亮度。
export function skyUp(p, el) {
  const sum = [0, 0, 0], N = 12, M = 24;
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const y = Math.sqrt((i + 0.5) / N), r = Math.sqrt(1 - y * y), a = (j + 0.5) / M * 2 * Math.PI;   // 依餘弦取樣
    skyRadiance(p, el, r * Math.cos(a), y, r * Math.sin(a)).forEach((v, k) => { sum[k] += v / (N * M); });
  }
  return sum;
}
// 街道與屋頂把陽光彈回來。約四成五的地面曬得到太陽，其餘在樓影裡。
export function groundRadiance(up, el, night, overcast) {
  const l = 0.2126 * up[0] + 0.7152 * up[1] + 0.0722 * up[2], sun = 4.4 * Math.sin(Math.max(0, el) * Math.PI / 180) * (1 - night) * (1 - overcast) * 0.45, tint = sunTint(el);
  const lit = [0, 1, 2].map((i) => [0.36, 0.34, 0.30][i] * (up[i] * 0.8 + l * sun * tint[i]));
  return mix(lit, [0.34 * l, 0.21 * l, 0.11 * l], night);
}

const STEP = { el: 0.75, night: 0.04, cloud: 0.1 };
export function createSkyLight(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer), u = { uZenith: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Vector3() }, uAnti: { value: new THREE.Vector3() }, uHalo: { value: new THREE.Vector3() }, uGround: { value: new THREE.Vector3() }, uEl: { value: 0 }, uGain: { value: 1 } };
  const material = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec3 vDir; uniform vec3 uZenith, uSunC, uAnti, uHalo, uGround; uniform float uEl, uGain;
      void main() {
        vec3 d = normalize(vDir);
        float side = 0.5 - 0.5 * d.z / max(1e-4, length(d.xz)), near = max(0.0, d.y * sin(uEl) - d.z * cos(uEl));
        vec3 sky = mix(uZenith, mix(uAnti, uSunC, side * side * (3.0 - 2.0 * side)), exp(-max(d.y, 0.0) * 4.2)) + uHalo * (0.55 * pow(near, 10.0) + 1.4 * pow(near, 90.0));
        gl_FragColor = vec4(mix(uGround, sky * uGain, smoothstep(-0.05, 0.02, d.y)), 1.0);
      }` });
  const stage = new THREE.Scene();
  stage.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), material));
  let key = '', target = null;
  return {
    // 時刻沒變就沿用同一張；太陽的方位只轉動貼圖，不用重畫。
    texture(el, night = 0, overcast = 0) {
      const [e, n, c] = [[el, STEP.el], [night, STEP.night], [overcast, STEP.cloud]].map(([v, s]) => Math.round(v / s) * s), next = [e, n, c].join();
      if (next === key) return target.texture;
      const p = skyPalette(e, n, c), up = skyUp(p, e), gain = ROOM_UP / (0.2126 * up[0] + 0.7152 * up[1] + 0.0722 * up[2]);
      u.uZenith.value.fromArray(p.zenith); u.uSunC.value.fromArray(p.sun); u.uAnti.value.fromArray(p.anti); u.uHalo.value.fromArray(p.halo);
      u.uGround.value.fromArray(groundRadiance(up.map((v) => v * gain), e, n, c)); u.uEl.value = e * Math.PI / 180; u.uGain.value = gain;
      const old = target;
      target = pmrem.fromScene(stage, 0, 0.1, 100); key = next;
      old?.dispose();
      return target.texture;
    },
  };
}
