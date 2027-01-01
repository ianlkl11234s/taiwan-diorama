import { townUniforms, TOWN_SKY_GLSL } from './town-sky.js';
import * as THREE from 'three';

// 模型後面的那片天。沿用原本的底色，只在畫面上緣加一點天頂色，太陽或餘暉的方向加一團光。
// 白天直接畫一張滿版底；夜景與景深走離屏合成，由合成的著色器呼叫同一個函式，兩邊顏色一致。
export const backdrop = { ...townUniforms, uSkyStrength:{value:0}, uTop: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSunAt: { value: new THREE.Vector3(0.5, 1, 1) }, uTopK: { value: 0 } };
export const BACKDROP_GLSL = /* glsl */`
  ${TOWN_SKY_GLSL}
  uniform float uSkyStrength;
  uniform vec3 uTop, uGlow, uSunAt; uniform float uTopK;
  vec3 paintBackdrop( vec3 bg, vec2 uv ) {
    if ( uTopK <= 0.0 ) return bg;
    vec3 c = mix( bg, uTop, uTopK * smoothstep( 0.30, 1.05, uv.y ) );
    vec2 d = vec2( ( uv.x - uSunAt.x ) * uSunAt.z, uv.y - uSunAt.y );
    c += uGlow * ( 0.72 * exp( - dot( d * vec2( 1.0, 1.7 ), d * vec2( 1.0, 1.7 ) ) * 2.6 ) + 0.28 * exp( - d.y * d.y * 7.0 ) );
    if (uSkyStrength>0.0) c=mix(c,townSky(c,uv,uSunAt),uSkyStrength);
    // 大片漸層在 8 位元畫面上會出現色階，加一點點抖動。
    return max( vec3( 0.0 ), c + ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) * 0.006 * ( 0.2 + c ) );
  }`;
export function backdropPlane(bg) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...backdrop, uBg: { value: bg } }, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform vec3 uBg; ${BACKDROP_GLSL} void main(){ gl_FragColor = vec4(paintBackdrop(uBg, vUv), 1.0);\n#include <colorspace_fragment>\n}` }));
  mesh.renderOrder = -1000; mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'backdrop';
  return mesh;
}
// 太陽在畫面上的位置。低頭看模型時地平線在畫面外，光就從上緣透進來。
const f = new THREE.Vector3();
export function aimBackdrop(camera, sunAz, sunEl) {
  camera.getWorldDirection(f);
  const az = Math.atan2(f.x, -f.z), diff = Math.atan2(Math.sin(sunAz - az), Math.cos(sunAz - az)), pitch = Math.asin(Math.max(-1, Math.min(1, f.y))), t = Math.tan(camera.fov * Math.PI / 360);
  const side = Math.max(-1.25, Math.min(1.25, diff));
  backdrop.uSunAt.value.set(0.5 + 0.5 * Math.tan(side) / (t * camera.aspect), Math.max(0.35, Math.min(1.12, 0.5 + 0.5 * Math.tan(Math.min(1.2, sunEl - pitch)) / t)), camera.aspect);
  return Math.max(0, Math.cos(diff) * 0.5 + 0.5);
}
