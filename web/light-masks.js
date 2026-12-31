// Rasterise footprints once per model. Scan rows use even/odd parity, including
// courtyards. Texture row 0 is the southern edge in local metres.
import { DataTexture } from 'three';
import { bbox } from './gen/geom.js';
import { bayCode } from './shop-lighting.js';

export function lightWalls(buildings,half,n) {
  const wall=new Uint8Array(n*n), s=n/(2*half);
  for(const b of buildings||[]){
    if(b.on!==undefined || b.min_h>0 || !b.rings?.[0])continue;
    const [,south,,north]=bbox(b.rings);
    const start=Math.max(0,Math.ceil((south+half)*s-.5));
    const stop=Math.min(n,Math.ceil((north+half)*s-.5));
    const hits=[];
    for(let j=start;j<stop;j++){
      const y=(j+.5)/s-half;
      hits.length=0;
      for(const ring of b.rings)for(let i=0,k=ring.length-1;i<ring.length;k=i++){
        const a=ring[i],c=ring[k];
        if((a[1]>y)!==(c[1]>y))hits.push(a[0]+(y-a[1])*(c[0]-a[0])/(c[1]-a[1]));
      }
      hits.sort((a,c)=>a-c);
      for(let i=1;i<hits.length;i+=2){
        const l=Math.max(0,Math.ceil((hits[i-1]+half)*s-.5)),r=Math.min(n,Math.ceil((hits[i]+half)*s-.5));
        if(l<r)wall.fill(1,j*n+l,j*n+r);
      }
    }
  }
  return wall;
}

export function shadowed(wall,n,u,v,x,y){
  if(wall[y*n+x])return true;
  const dx=x-u,dy=y-v,steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy)));
  const sx=dx/steps,sy=dy/steps;
  for(let i=1;i<steps;i++)if(wall[Math.round(v+i*sy)*n+Math.round(u+i*sx)])return true;
  return false;
}

// R/G encode the shop circuit, B is spill amount and A stops rain streaks.
// Keep the strongest source. Never interpolate IDs across neighbouring doors.
export function shopMask(info,blds,half,n){
  const walls=lightWalls(blds,half,n),s=n/(2*half);
  const data=new Uint8Array(n*n*4);
  for(let k=0;k<walls.length;k++)data[4*k+3]=255*walls[k];
  let sources=0;
  for(const rec of info||[]){
    if(!rec?.face?.road)continue;
    const f=rec.face,b=blds[rec.id];
    if(!b?.lightCode || (!rec.arcade && !b.poi && !['retail','commercial','restaurant','hotel'].includes(b.kind)))continue;
    const count=rec.arcade ? rec.units : 1;
    for(let k=0;k<count;k++){
      const code=bayCode(b.lightCode,k);
      const mid=f.L*(k+.5)/count, span=Math.min(6,f.L/count*.64);
      const originX=f.p[0]+f.tx*mid, originY=f.p[1]+f.ty*mid;
      const u=(originX+half)*s-.5,v=(originY+half)*s-.5;
      const radius=Math.ceil((span+6)*s);
      sources++;
      for(let j=Math.max(0,Math.floor(v-radius));j<=Math.min(n-1,v+radius);j++)
        for(let i=Math.max(0,Math.floor(u-radius));i<=Math.min(n-1,u+radius);i++){
          const across=((i-u)*f.tx+(j-v)*f.ty)/s;
          const depth=((i-u)*f.nx+(j-v)*f.ny)/s;
          if(depth<0 || depth>6 || Math.abs(across)>span+.4*depth)continue;
          const gain=Math.round(255*(1-depth/6)**1.6*(1-(across/(span+.4*depth))**2));
          const o=(j*n+i)*4;
          if(gain<=data[o+2] || shadowed(walls,n,u+f.nx*.7,v+f.ny*.7,i,j)) continue;
          data[o]=code%256; data[o+1]=Math.floor(code/256); data[o+2]=gain;
        }
    }
  }
  const tex=new DataTexture(data,n,n);
  tex.needsUpdate=true;
  tex.userData.sources=sources;
  return tex;
}

export const SPILL_GLSL=/* glsl */`
uniform sampler2D uShopMap;
vec3 shopSpill(vec4 hit,float night){
  if(hit.b<.002)return vec3(0.);
  float code=dot(floor(hit.rg*255.+.5),vec2(1.,256.));
  return shopHue(code)*shopLevel(code,night)*hit.b;
}
`;
