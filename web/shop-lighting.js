// A circuit encodes a use and a stable building phase. Arcade bays share a
// facade seed but get independent switching times. Time is Taipei civil time.
import { InstancedBufferAttribute } from 'three';

export function businessKind(b) {
  const name=(b.pn||b.name||'')+' '+(b.kind||'');
  if (/旅館|旅店|酒店|大飯店|商旅|民宿|hotel|hostel|motel/i.test(name)) return 4;
  if (/超商|便利商店|7[- ]?eleven|全家|萊爾富|統一超|familymart|ok mart|convenience/i.test(name)) return 3;
  if (/早餐|早午餐|市場|市集|breakfast|marketplace/i.test(name)) return 5;
  if (/餐廳|小吃|食堂|麵店|火鍋|宵夜|居酒屋|餐館|restaurant|diner/i.test(name)) return 2;
  if (/百貨|購物|商場|mall|retail/i.test(name)) return 1;
  if (b.poi==='med' && /醫院|急診|hospital/i.test(name)) return 6;
  if (b.poi==='transit') return 7;
  if (b.kind==='office') return 8;
  return 0;
}
export function bayCode(code,unit) {
  const base=Math.abs(code);
  return base-base%256+(base%256+unit*97)%256;
}
export function shopAt(b,x,y) {
  if(!b?.lightCode) return 0;
  const a=b.arcade;
  if(!a?.span) return b.lightCode;
  const [px,py]=a.p, dx=a.q[0]-px,dy=a.q[1]-py;
  const u=((x-px)*dx+(y-py)*dy)/(dx*dx+dy*dy);
  return bayCode(b.lightCode,Math.min(a.units-1,Math.max(0,Math.floor(a.units*u))));
}

// Same equations for a shop window, a projecting or horizontal sign and the
// corresponding pavement. No frame counters or local machine timezone.
export const CLOCK_GLSL = /* glsl */`
uniform float uLocalHour;
float businessType(float code) {
  float kind=floor(code/256.);
  float k=mod(code,256.);
  if(kind>.5) return kind;
  float mixUse=mod(k*71.,251.)/251.;
  return mixUse<.14 ? 9. : mixUse<.23 ? 5. : mixUse<.51 ? 2. : 1.;
}
float phaseOf(float code) { return mod(code,256.)/255.; }
float shopLevel(float code, float darkness) {
  float k=phaseOf(code), type=businessType(code);
  float wake=smoothstep(.012+.26*k,.19+.36*k,darkness);
  float h=mod(uLocalHour+12.,24.)+12.;
  float closeAt=20.7+2.25*k, start=32.5+1.8*k, safety=.024;
  if(type==2.) { closeAt=21.+4.8*k; start=33.+k; safety=.035; }
  if(type==3.) { closeAt=23.2+1.4*k; start=29.+k; safety=k<.78?.88:.08; }
  if(type==4.) { closeAt=23.5+1.6*k; start=29.5; safety=.38; }
  if(type==5.) { closeAt=14.+3.*k; start=28.+1.9*k; }
  if(type==6.) { closeAt=21.; start=30.; safety=.56; }
  if(type==7.) { closeAt=24.1+.7*k; start=28.9+.6*k; safety=.12; }
  if(type==8.) { closeAt=20.+2.6*k; start=30.+k; safety=.10; }
  if(type==9.) return .03*wake;
  float closed=smoothstep(closeAt-.22,closeAt+.23,h)*(1.-smoothstep(start-.24,start+.25,h));
  return wake*mix(1.,safety,closed);
}
vec3 shopHue(float code) {
  float kind=businessType(code);
  if(kind==3.||kind==6.)return vec3(.81,.92,1.);
  if(kind==2.)return vec3(1.,.43,.145);
  if(kind==4.)return vec3(1.,.66,.34);
  if(kind==7.||kind==8.)return vec3(.98,.92,.79);
  return mix(vec3(1.,.51,.21),vec3(1.,.82,.60),phaseOf(code));
}
`;

export const FLOOR_GLSL = /* glsl */`
float floorLight(float code, float storey, float room, float night, float blur, float average) {
  float phase=phaseOf(code);
  float floorSeed=fract(storey*.75487767+phase*7.13);
  float h=mod(uLocalHour+12.,24.)+12.;
  float hour=h+.43*(.5-phase);
  bool hotel=businessType(code)==4.;
  float officeClose=18.45+4.85*floorSeed+.85*room;
  float until=hotel ? 22.4+3.7*room : officeClose;
  float rise=hotel ? 29.4+2.*floorSeed : 30.4+1.65*floorSeed;
  float after=smoothstep(until-.29,until+.34,hour)*(1.-smoothstep(rise-.3,rise+.4,hour));
  float watch=hotel ? .09 : .014;
  if(room>.959) watch=.73;
  float occupied=mix(1.,watch,after);
  // A short cleaning round on a minority of floors.
  float clean=until+.6+floorSeed;
  if(!hotel && floorSeed>.69 && room<.55)
    occupied=max(occupied,.44*(1.-smoothstep(.1,.38,abs(hour-clean))));
  float wake=.02+.25*phase+.21*floorSeed+.125*room;
  float switched=smoothstep(wake,wake+.23,night);
  float distant=hotel ? .08+.92*(1.-smoothstep(22.5,26.,hour)*(1.-smoothstep(29.,31.,hour))) : average;
  return mix(occupied*switched, distant*smoothstep(.10+.18*phase,.56+.15*phase,night),blur*.83);
}
`;

// The small per-instance attribute also works with the near/far sign meshes.
export function attachCircuits(geometry,codes) {
  geometry.setAttribute('aCircuit',new InstancedBufferAttribute(codes,1));
}
export function switchSigns(shader,clock,basic=false) {
  if(!clock) return;
  Object.assign(shader.uniforms,clock);
  shader.vertexShader='attribute float aCircuit; flat varying float vCircuit;\n'+shader.vertexShader
    .replace('#include <begin_vertex>','#include <begin_vertex>\n vCircuit=aCircuit;');
  shader.fragmentShader='flat varying float vCircuit; uniform float uShopDark, uShopPower; uniform bool uUseShops;\n'+CLOCK_GLSL+'\n'+shader.fragmentShader
    .replace('#include <opaque_fragment>',`
      if(uUseShops){
        float activity=shopLevel(vCircuit,uShopDark);
        ${basic ? 'outgoingLight*=mix(1.,.045+.955*activity*uShopPower,uShopDark);' :
          'outgoingLight-=totalEmissiveRadiance*(1.-activity);'}
      }
      #include <opaque_fragment>`);
}
