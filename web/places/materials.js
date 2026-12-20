// Apply to local meshes in metres, after baking world-aligned vertices.
export const palette = {
  glass: 0x436373,
  concrete: 0xc5bcaa,
  ceramic: 0xf5eedf,
  light: 0xffdb92,
  asphalt: 0x565e61,
  brick: 0xa66550,
  roof: 0x667476,
};
export function roughness(color, base = 0.87) {
  if ([palette.glass, 0x45677a, 0x324e62, 0x6393a5].includes(color)) return 0.34;
  if ([palette.roof, 0x9caead, 0xb1c2c5].includes(color)) return 0.59;
  if (color === palette.asphalt) return 0.96;
  return base;
}
export function facade(mat, night) {
  mat.customProgramCacheKey = () => (night ? 'district-night' : 'district-day');
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec3 local;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlocal=position;');
    s.fragmentShader =
      'varying vec3 local;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
 vec3 n=normalize(cross(dFdx(local),dFdy(local)));
 vec2 p=vec2(dot(local.xz,vec2(n.z,-n.x))/3.15,local.y/3.4);
 vec2 v=abs(fract(p)-.5);
 float fade=1.-smoothstep(.32,.91,length(fwidth(p)));
 float grid=(1.-smoothstep(.28,.34,v.x))*(1.-smoothstep(.18,.24,v.y));
 float wall=1.-abs(n.y);
 float pane=fade*grid*wall;
 float lintel=1.-smoothstep(.021,.065,abs(fract(p.y)-.86));
 float floorBand=1.-smoothstep(.04,.09,abs(fract(p.y)-.13));
 float roof=1.-wall;
 vec2 joint=abs(fract(local.xz/4.)-.5);
 float seam=smoothstep(.46,.496,max(joint.x,joint.y));
 diffuseColor.rgb*=1.-fade*(wall*(.13*lintel+.065*floorBand)+roof*(.10*seam+.035));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.23,.26),pane*.24);
 diffuseColor.rgb*=mix(.72,1.,smoothstep(0.,5.,local.y))*(1.-pane*.31);
 ${night ? 'float lit=step(.86,fract(sin(dot(floor(p),vec2(19.31,45.23)))*351.39));' : ' '}
 `,
      );
    if (night)
      s.fragmentShader = s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.61,.30,.087)*pane*lit;',
      );
  };
}
