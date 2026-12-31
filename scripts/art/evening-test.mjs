import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Vector3 } from 'three';
import { cityGlow, windowRhythm, streetRhythm } from '../../web/alive.js';
import { fitsLandmark } from '../../web/gen/geom.js';
import { buildHeritageGallery, buildCanopyGallery } from '../../web/tainan-art.js';
import { S, Solids } from '../../web/geometry.js';

for (const rhythm of [windowRhythm,streetRhythm]) {
  const cache=new Vector3();
  for(let i=0;i<1152;i++) {
    const h=i/48;
    const value=rhythm(h);
    assert(value.toArray().every(v=>v>=0&&v<=1));
    assert(value.distanceTo(rhythm(h+24,cache))<1e-12);
    assert(value.distanceTo(rhythm((i+1)%1152/48,cache))<.025);
  }
}
assert(windowRhythm(18).x < windowRhythm(21).x);
assert(windowRhythm(18).y > windowRhythm(21).y);
assert(windowRhythm(22).y < windowRhythm(22).x);
assert(windowRhythm(22).y < streetRhythm(22).x);
assert(streetRhythm(23).x < streetRhythm(23).y);
assert(streetRhythm(2).x < .1 && windowRhythm(2).z > .3);
assert(streetRhythm(6).x > streetRhythm(3).x);
assert.equal(cityGlow([],1000),0);
assert.equal(cityGlow(Array(1000).fill({h:90}),1000),1);
assert.equal(cityGlow(Array(1000).fill({h:90,on:0}),1000),0);

const {landmarks}=JSON.parse(fs.readFileSync(new URL('../../web/landmarks.json',import.meta.url)));
const square=r=>[[-r,-r],[r,-r],[r,r],[-r,r]];
for(const [kind,build,span] of [['tnam1',buildHeritageGallery,63],['tnam2',buildCanopyGallery,99]]) {
  const lm=landmarks.find(l=>l.kind===kind);
  const rings=[square(span/2)];
  assert(fitsLandmark(lm,rings,0,0,150,square(120)));
  assert(!fitsLandmark(lm,rings,0,0,lm.site[0]-1));
  assert(!fitsLandmark(lm,rings,0,0,150,square(lm.site[0]-1)));
  assert(!fitsLandmark(lm,[square(10)],0,0,150));
  assert(!fitsLandmark(lm,rings,55,0,150));
  assert(!fitsLandmark(lm,[...rings,square(3)],0,0,150));
  const sol=new Solids(),ground=7;
  const top=build(sol,{h:lm.h,lm_at:[4,6]},3,ground-2,ground);
  assert.equal(top,ground+lm.h);
  assert(sol.vLen>0 && sol.iLen%3===0);
  let maxR=0,maxY=0;
  const at=i=>new Vector3().fromArray(sol.P,i*3).divideScalar(S);
  for(let i=0;i<sol.vLen;i++){
    const {x,y,z}=at(i);
    maxR=Math.max(maxR,Math.hypot(x-4,z+6));
    maxY=Math.max(maxY,y);
    assert.equal(sol.B[i],3);
    assert(Math.abs(new Vector3().fromArray(sol.N,i*3).length()-1)<.0001);
  }
  for(let i=0;i<sol.iLen;i+=3) {
    const a=at(sol.I[i]),b=at(sol.I[i+1]),c=at(sol.I[i+2]);
    assert(b.sub(a).cross(c.sub(a)).length()>1e-6);
  }
  assert(maxR<lm.site[0]);
  assert(Math.abs(maxY-top)<.0001);
  console.log(kind,{radius:maxR,triangles:sol.iLen/3});
}
console.log('pass');
