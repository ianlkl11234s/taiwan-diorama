// City lighting. All distances are in local metres. The inventory
// has no colour temperature or photometry. These are bounded visual estimates.
import { BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { lightWalls, shadowed } from './light-masks.js';
import { businessKind, CLOCK_GLSL, FLOOR_GLSL } from './shop-lighting.js';
import { Grid, bbox, distRings, centroid } from './gen/geom.js';
import { seed } from './vernacular.js';
import { MAJOR } from './textures.js';
import { S } from './geometry.js';

export function profile([x,y,level,height,ledWatts]) {
  if (typeof level === 'string') {
    return level === 'entrance' ? [3,5.5,.88] : [2,4.8,.77];
  }
  // Do not infer wattage from a count of bulbs, or use watts as lumens.
  const w = ledWatts > 0 && ledWatts <= 500 ? ledWatts : 0;
  const h = height >= .4 && height <= 18 ? height :
    w ? (w <= 15 ? 1.6 : w <= 50 ? 4 : w <= 95 ? 6 : 9) : [3.6,6,9][level];
  const group = h >= 7.5 ? 0 : h > 4.5 ? 1 : 2;
  return [group,h, (.78 + .12*Math.min(1,w/110)) * (h < 2 ? .58 : 1)];
}

// Local road tangent for the long axis. Keep plaza and lawn lights compact.
function nearbyRoad(roads) {
  const grid = new Grid(32);
  for (const r of roads) {
    if (r.b || r.tunnel || !(MAJOR.has(r.c) || r.c==='residential' || r.c==='unclassified')) continue;
    const reach = Math.min(20,(r.w || 6)/2+3);
    for (let i=1;i<r.pts.length;i++) {
      const [x,y]=r.pts[i-1], [u,v]=r.pts[i], len=Math.hypot(u-x,v-y);
      if (len < .5) continue;
      grid.insert([Math.min(x,u)-reach,Math.min(y,v)-reach,Math.max(x,u)+reach,Math.max(y,v)+reach],
        {x,y,tx:(u-x)/len,ty:(v-y)/len,len,reach});
    }
  }
  return (x,y)=>{
    let nearest=Infinity, axis=null;
    for (const s of grid.query([x,y,x,y])) {
      const dx=x-s.x, dy=y-s.y, t=Math.min(s.len,Math.max(0,dx*s.tx+dy*s.ty));
      const distance=Math.hypot(dx-s.tx*t,dy-s.ty*t);
      if(distance<=s.reach && distance<nearest){ nearest=distance; axis=s; }
    }
    return axis;
  };
}

// On sparse sites without inventory, don't turn long farm roads into strips
// of city lighting. Use local distance to buildings, never an area name.
function ruralGain(buildings,half) {
  if (!buildings?.length || buildings.length/(half*.002)**2>=250) return null;
  const grid=new Grid(80);
  for(const b of buildings) if (b.on===undefined && !(b.min_h>0)) grid.insert(bbox(b.rings),b.rings);
  return (x,y)=>{
    let d=105;
    for (const rings of grid.query([x-105,y-105,x+105,y+105])) {
      d=Math.min(d,distRings(x,y,rings));
      if(d<30) return 1;
    }
    const t=(d-30)/75;
    return 1-.96*t*t*(3-2*t);
  };
}

// R high public, G local street, B pedestrian, A shop apron. Store coverage
// separately from the old RGBA map (including lanterns and lane markings).
export function poolMap(plan,roads,half,width,buildings) {
  const walls=lightWalls(buildings,half,width);
  const proximity=plan.fixtures.length ? null : ruralGain(buildings,half);
  let reduced=0, intercepted=0;
  plan.posts=[];
  const pixels=new Uint8Array(width*width*4), scale=width/(half*2);
  const axisAt=nearbyRoad(roads), counts=[0,0,0,0];
  for(const list of [plan.fixtures,plan.fills,plan.fallback]) for(const point of list) {
    const [x,y]=point, [channel,h,gain]=profile(point);
    const weight=proximity && list===plan.fallback ? proximity(x,y) : 1;
    if(weight<1) reduced++;
    counts[channel]++;
    plan.posts.push({x,y,h:channel===3 ? 3.2 : h,channel,weight});
    const axis=channel<2 && axisAt(x,y);
    const tx=axis ? axis.tx : 1, ty=axis ? axis.ty : 0;
    const a=Math.max(.8,h*scale*(axis?1.43:1)), b=Math.max(.8,h*scale*(axis ? .81 : 1));
    const u=(x+half)*scale-.5, v=(y+half)*scale-.5, bound=2.7*a;
    const top=Math.min(width-1,Math.floor(v+bound)), right=Math.min(width-1,Math.floor(u+bound));
    for(let j=Math.max(0,Math.ceil(v-bound));j<=top;j++) for(let i=Math.max(0,Math.ceil(u-bound));i<=right;i++){
      const dx=i-u,dy=j-v, s=(dx*tx+dy*ty)/a, t=(dx*ty-dy*tx)/b;
      const d=s*s+t*t;
      if(d>=7.29) continue;
      const k=(j*width+i)*4+channel;
      if(shadowed(walls,width,u,v,i,j)){intercepted++; continue;}
      const falloff=(1/(1+d)/Math.sqrt(1+d)-.042)*1.044;
      pixels[k]=Math.max(pixels[k],Math.round(255*gain*weight*falloff));
    }
  }
  const tex=new DataTexture(pixels,width,width);
  tex.magFilter=LinearFilter;
  tex.minFilter=LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  tex.userData.counts=counts;
  tex.userData.reduced=reduced;
  tex.userData.intercepted=intercepted;
  return tex;
}

// Only the recessed shop, soffit, floor and posts written by arcadeWall.
// Local coordinates keep colour, switching and falloff in phase in all views.
export function arcadeFrames(geometry,plan,project,buildings=[]) {
  const {position,aBase,aShop}=geometry.attributes;
  const data = new Int16Array(position.count*4);
  let bays=0, fronts=0;
  for(const b of buildings){
    const [lon,lat]=project.inv(...centroid(b.rings));
    b.lightCode=businessKind(b)*256+1+Math.floor(254*seed(Math.round(lon*1e5),Math.round(lat*1e5),88));
  }
  // Solids.sweep writes one four-vertex top per deck segment. Store
  // longitudinal distance modulo 36 m and signed lateral distance in the
  // unused Y/Z channels. The last vertex can run beyond a period for interpolation.
  let deck=-1, run=0;
  for(let i=0;i<position.count;i++){
    const id=geometry.attributes.aBid.getX(i);
    if(geometry.attributes.aH.getX(i)===-.5 && i+3<position.count){
      const x=j=>position.getX(i+j)/S, y=j=>position.getZ(i+j)/S;
      if(deck!==id){deck=id; run=0;}
      const length=.5*Math.hypot(x(1)+x(2)-x(0)-x(3),y(1)+y(2)-y(0)-y(3));
      const width=Math.hypot(x(0)-x(3),y(0)-y(3));
      for(let j=0;j<4;j++){
        data[(i+j)*4+1]=Math.min(32767,Math.round(32*(run+((j===1||j===2)?length:0))));
        data[(i+j)*4+2]=Math.round((j<2?-1:1)*16*width);
      }
      run=(run+length)%36;
      i+=3;
      continue;
    }
    data[i*4]=buildings[id]?.lightCode||0;
  }
  for(const rec of plan?.info || []) {
    if(!rec?.arcade?.span) continue;
    const {arcade,face}=rec;
    const [first,end]=arcade.span;
    const [lon,lat]=project.inv(face.mx,face.my);
    const b=buildings[rec.id];
    const key=b?.lightCode||1+Math.floor(254*seed(Math.round(lon*1e5),Math.round(lat*1e5),88));
    const bottom=arcade.floor, height=aBase.getX(first)+arcade.head-bottom;
    if(height<2) continue;
    const tag=aShop.getX(first)===1 ? 2 : 1;
    const code=tag===2 ? 768+key%256 : key;
    if(b)b.lightCode=code;
    for(let i=first;i<end;i++) {
      const dx=position.getX(i)/S-face.p[0],dy=-position.getZ(i)/S-face.p[1];
      data[4*i]=Math.round(256*(dx*face.tx+dy*face.ty)/rec.unit);
      data[4*i+1]=Math.round(-1024*(dx*face.nx+dy*face.ny)/arcade.depth);
      data[4*i+2]=Math.round(1024*(position.getY(i)/S-bottom)/height);
      data[4*i+3]=tag===2 ? -code : code;
    }
    fronts++;
    bays+=rec.units;
  }
  geometry.setAttribute('aArcade',new BufferAttribute(data,4));
  geometry.userData.litArcades={fronts,bays,bytes:data.byteLength};
}

export const ARCADE_GLSL = /* glsl */`
  ${CLOCK_GLSL}
  ${FLOOR_GLSL}
  varying vec4 vArcade;
  uniform bool uStudy;
  vec3 arcadeLight(vec4 p, float night, float blur, float faceY, float height) {
    float code=abs(p.w);
    float k=mod(code+floor(p.x)*97.,256.);
    code=code-mod(code,256.)+k;
    k/=255.;
    float u=abs(fract(p.x)-.5), depth=clamp(p.y,0.,1.), y=clamp(p.z,0.,1.);
    float on=smoothstep(.035,.18,night);
    float openNow=shopLevel(code,night);
    vec3 colour=shopHue(code);
    // Separate safety light and private display. A few public fittings stay lit.
    float safe=(.12+.24*step(.62,k))*(.65+.35*uStreetLife.x);
    float power=safe+.79*openNow;
    float fall=1./(1.+6.*u*u+3.6*(depth-.56)*(depth-.56));
    float trim=1.-smoothstep(.37,.48,u);
    float light=.153*fall*power;
    if(faceY<-.5) {
      float strip=(1.-smoothstep(.11,.145,u))*(1.-smoothstep(.025,.06,abs(depth-.57)));
      light+=mix(strip,.025,blur)*2.4*power;
    } else if(faceY>.5) {
      light+=.114*openNow*trim*depth;
    } else if(height>0.) {
      float pane=trim*smoothstep(.02,.18,y)*(1.-smoothstep(.74,.88,y));
      pane*=.36+.64*smoothstep(.009,.025,abs(u-.17));
      // A lower opaque panel, a central mullion and uneven light inside.
      float glass=smoothstep(.12,.27,y)*(.67+.33*y);
      float door=mix(.67,1.,smoothstep(.006,.023,u));
      light+=openNow*(.31*pane*glass*door+.036*trim)+.053*power*y;
    } else {
      light*=.24+.73*y*y;
    }
    return colour*light*on;
  }
`;

export const POOL_GLSL = /* glsl */`
  // Different kinds of light mix in linear space. No switch at midnight.
  vec4 lit=texture2D(uStudyPools,guv)*paved;
  float delay=.18*vnoise2(vXZ*7.3+4.);
  vec4 wake=smoothstep(vec4(.12,.19,.22,.035)+delay,vec4(.31,.39,.48,.23)+delay,vec4(uNight));
  lit*=wake;
  lit.a*=.15+.85*uStreetLife.x;
  vec3 white=mix(vec3(.94,.91,.84),vec3(1.,.79,.55),lampTone);
  vec3 local=mix(vec3(1.,.61,.32),vec3(1.,.84,.65),lampTone);
  vec3 paths=mix(vec3(1.,.58,.27),vec3(1.,.78,.53),lampTone);
  vec3 pools=white*lit.r+local*lit.g+paths*lit.b+vec3(1.,.51,.22)*lit.a;
  float sum=dot(lit,vec4(1.));
  float peak=max(max(lit.r,lit.g),max(lit.b,lit.a));
  vec3 hue=pools/max(.001,sum);
  amberC=mix(amberC,hue,smoothstep(.01,.08,sum));
  float land=1.-.78*smoothstep(.32,.95,vSlope)*(1.-roadM);
  float energy=mix(peak,min(sum,1.15),.34);
  float high=lit.r/max(.001,sum);
  float privateShare=lit.a/max(.001,sum);
  energy*=1.0-.31*high+.32*privateShare;
  totalEmissiveRadiance+=hue*energy*(.23+.07*roadM+.05*uRain)*land*mix(.6,1.,uNight);
  ltex.r*=smoothstep(.01,.15,sum)*(.81-.22*privateShare);
  vec4 shopHit=texture2D(uShopMap,guv);
  totalEmissiveRadiance+=shopSpill(shopHit,uNight)*paved*land*uNight*(.097+.048*uRain);
`;
