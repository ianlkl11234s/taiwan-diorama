import * as THREE from 'three';

export const TOWN_SKY_PRESETS = Object.freeze({
  gold: { name: '金邊積雲', top: '#6f9fc8', horizon: '#ffe4ac', cloud: '#fff8df', shadow: '#7892ad', ray: 0.18, stars: 0 },
  pink: { name: '粉紫雲隙光', top: '#554b86', horizon: '#f4a9ab', cloud: '#ffe1d8', shadow: '#625887', ray: 0.40, stars: 0.01 },
  storm: { name: '暴雨斜光', top: '#293c59', horizon: '#9eb4c8', cloud: '#9dafc2', shadow: '#26354c', ray: 0.10, stars: 0 },
  coast: { name: '金藍海岸', top: '#2387bd', horizon: '#ffd89c', cloud: '#fff5dc', shadow: '#6a9cb4', ray: 0.28, stars: 0 },
  bluehour: { name: '藍調星空', top: '#09152f', horizon: '#394d78', cloud: '#7185b4', shadow: '#111d3b', ray: 0.07, stars: 0.90 },
});

export const TOWN_SKY_GLSL = /* glsl */ `
  uniform float uTownTime, uTownCloud, uTownNight, uTownRay, uTownStars;
  uniform vec3 uTownTop, uTownHorizon, uTownCloudColor, uTownCloudShadow;
  float skyHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float skyNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), f.x),
      mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0)), f.x), f.y);
  }
  float skyFbm(vec2 p) {
    float n = 0.0, a = 0.52;
    n += skyNoise(p) * a; p = p * 2.03 + 17.1; a *= .5;
    n += skyNoise(p) * a; p = p * 2.01 - 9.2; a *= .5;
    n += skyNoise(p) * a; p = p * 2.02 + 4.7; a *= .5;
    n += skyNoise(p) * a;
    return n / .94;
  }
  vec3 townSky(vec3 bg, vec2 uv, vec3 sunAt) {
    vec2 p = (uv-.5)*vec2(sunAt.z,1.);
    vec2 v = (uv-sunAt.xy)*vec2(sunAt.z,1.);
    float radius=length(v);
    float halo=exp(-radius*3.8)*(1.-uTownNight);
    vec2 q = p*vec2(3.4,4.7)+vec2(5.7+uTownTime*.009,2.8);
    float soft=skyFbm(q);
    float detail=skyFbm(q*3.3+soft);
    float density=.70*soft+.30*detail + uTownCloud*.16;
    float cloud=smoothstep(.49,.66,density);
    float rim=smoothstep(.45,.54,density)*(1.-smoothstep(.54,.62,density));
    float crest=clamp(.22+soft-detail*.55+halo*.5,0.,1.);
    vec3 c=mix(uTownHorizon,uTownTop,smoothstep(.3,1.07,uv.y));
    c=mix(c,mix(uTownCloudShadow,uTownCloudColor,crest),cloud*.92);
    float theta=atan(v.y,v.x+.00001);
    float shaft=skyNoise(vec2(theta*15.,uTownTime*.04));
    c+=vec3(1.,.59,.22)*halo*(.92*rim+1.45*halo*halo+uTownRay*shaft*(1.-cloud));
    vec2 stars=p*205.;
    float sparkle=step(.994,skyHash(floor(stars)))*(1.-smoothstep(.0,.31,length(fract(stars)-.5)));
    c+=vec3(.78,.84,1.)*sparkle*uTownStars*(1.-cloud*.85);
    return mix(bg,c,smoothstep(.2,.84,uv.y));
  }
`;

export const townUniforms = {
  uTownTime:{value:0}, uTownCloud:{value:0}, uTownNight:{value:0}, uTownRay:{value:0}, uTownStars:{value:0},
  uTownTop:{value:new THREE.Color()}, uTownHorizon:{value:new THREE.Color()},
  uTownCloudColor:{value:new THREE.Color()}, uTownCloudShadow:{value:new THREE.Color()},
};
const palettes=Object.fromEntries(Object.entries(TOWN_SKY_PRESETS).map(([k,p])=>[k,{
  ...p,top:new THREE.Color(p.top),horizon:new THREE.Color(p.horizon),
  cloud:new THREE.Color(p.cloud),shadow:new THREE.Color(p.shadow)
}]));
export function updateTownSky({preset,night,el,cloud,rain}) {
  const u=townUniforms, p=palettes[preset]||palettes.coast, dusk=palettes.pink;
  const auto=!palettes[preset], sunset=auto ? 1-THREE.MathUtils.smoothstep(el,2,17):0;
  const wet=auto ? Math.min(1,rain+cloud*.55):0;
  const dark=auto ? night : preset==='bluehour'?1:night*.92;
  for(const [key,field] of [['uTownTop','top'],['uTownHorizon','horizon'],['uTownCloudColor','cloud'],['uTownCloudShadow','shadow']]){
    u[key].value.copy(p[field]).lerp(dusk[field],sunset).lerp(palettes.storm[field],wet)
      .lerp(palettes.bluehour[field],dark).multiplyScalar(1-.72*dark);
  }
  u.uTownNight.value=dark;
  u.uTownCloud.value=Math.max(cloud*.58,preset==='storm'?.68:preset==='gold'?.46:.12);
  u.uTownRay.value=preset==='storm'?1.3:p.ray+sunset*.5;
  u.uTownStars.value=Math.max(p.stars,dark*.88);
}
