import { Vector4 } from 'three';

// Optical depth is relative to the focus distance and size of this cut.
// The height term never applies to the slab, floor or sky.
export function airProfile({meta,kind,buildings,trees,water}) {
  const size = meta.size_m/1000;
  const relief = Math.min(1,(meta.height.max_m-meta.height.min_m)/310);
  const green = Math.min(1,trees/(3200*size*size));
  const dense = Math.min(1,buildings/(1400*size*size));
  const coast = meta.sea ? 1 : 0;
  const wet = Math.min(1,coast*.6 + Math.min(.3,water*.02) + green*.28 + .32*relief);
  return {size,relief,wet,dense,farm:kind==='farm',coast};
}

export function airState(p,mode,el,night,rain,cloud) {
  const dawn = Math.exp(-((el-2)**2)/110)*(1-night);
  const after = mode==='afterrain';
  const mist = mode==='mist';
  const vapor = .18*p.wet + .21*dawn + .38*rain + .16*cloud + (after?.23:mist?.7:0);
  return {
    haze: (.045 + vapor*.19 + .07*p.relief) * (1-.38*night),
    valley: Math.min(.36,vapor*(.15+.23*p.relief+.06*p.dense)),
    shade: Math.min(.42, .085+.08*p.relief+.12*Number(p.farm)+cloud*.19+(after?.16:0))*(1-night),
    warmth: (.02+.055*p.dense)*(1-cloud)*(1-night)*Math.min(1,Math.max(0,(42-el)/23)),
  };
}

export function createAir() {
  const params = new Vector4(), offset = new Vector4();
  const uniforms = {uAir:{value:params},uVeil:{value:offset}};
  function update(state,dist,size,t,angle) {
    params.set(dist,size,state.haze,state.valley);
    const k = t*Math.PI/24, x=.23*Math.sin(k), z=.13*(1-Math.cos(k));
    offset.set(x*angle.x-z*angle.y,x*angle.y+z*angle.x,state.shade,1);
  }
  function install(sh) {
    Object.assign(sh.uniforms,uniforms);
    sh.fragmentShader = 'uniform vec4 uAir, uVeil;\n'+sh.fragmentShader
      .replace('#include <fog_fragment>', `#include <fog_fragment>
      #ifdef USE_FOG
        if (uVeil.w > 0.) {
          vec3 airPos = cameraPosition - vViewPosition * mat3(viewMatrix);
          float path = smoothstep(-.35,.62,(vFogDepth-uAir.x)/uAir.y);
          float low = 1.-smoothstep(.025,.21,airPos.y);
          float shade = cloudMask(airPos.xz-uVeil.xy,0.);
          float mist = low * (.32+.68*path) * (.55+.45*shade) * uAir.w;
          float air = smoothstep(.16,.95,vFogDepth) * (uAir.z*path + mist);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, min(.42,air));
        }
      #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if (uVeil.z>0.) {
        vec3 pos = cameraPosition - vViewPosition * mat3(viewMatrix);
        float cloud = 1.-uVeil.z*cloudMask(pos.xz-uVeil.xy,0.);
        reflectedLight.directDiffuse *= cloud;
        reflectedLight.directSpecular *= cloud;
      }`);
  }
  return {install,update,off(){offset.set(0,0,0,0);}};
}
