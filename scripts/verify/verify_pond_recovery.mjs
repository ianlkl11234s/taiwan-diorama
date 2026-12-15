import assert from 'node:assert/strict';
import { clusteredBasins, eligibleWater, mixedWater, divideBlocks, fitBasins, recoverBasins } from '../../web/gen/pond-recovery.js';
import { inPoly, polyArea } from '../../web/gen/geom.js';
import { protectLowlands } from '../../web/gen/landscapes.js';

const detection={nlsc_code:'0102',solar_symbiotic:false};
assert.ok(eligibleWater(detection));
const mixed = {solar_symbiotic:true, in_osm:true, area_ha:50};
assert.ok(mixedWater(mixed));
for (const override of [{area_ha:1},{in_osm:false},{solar_symbiotic:null},{overlaps_solar:true},{solar_suspect:true},{overlaps_lake:true}])
  assert.ok(!mixedWater({...mixed,...override}));
for(const override of [{nlsc_code:'0101'},{solar_symbiotic:true},{solar_symbiotic:null},{overlaps_lake:true},{mountain_fp:true}]){
  assert.ok(!eligibleWater({...detection,...override}));
}
assert.deepEqual(recoverBasins({candidates:[[]]},[],{cover:null},80),[]);
const n=80, mask=new Uint8Array(n*n).fill(1);
for(let i=0;i<n;i++)mask[i*n+35]=0;
mask[19*n+10]=0;
const project=(x,y)=>[4*x,4*y];
const ponds=divideBlocks(mask,n,project);
assert.ok(ponds.length>=4);
assert.ok(ponds.some(([ring])=>ring.some(([x,y],i)=>{
  const [u,v]=ring[(i+1)%ring.length];
  return Math.abs(x-u)>3 && Math.abs(y-v)>3;
})), 'secondary banks should follow skew cuts');
assert.equal(divideBlocks(mask,n,project,2).length,2);
assert.deepEqual(divideBlocks(mask,n,project),ponds);
assert.ok(ponds.every(p=>polyArea(p)>=2200 && polyArea(p)<15200));
for(let i=0;i<mask.length;i++){
  const [x,y]=project(i%n+.5,Math.floor(i/n)+.5);
  const hits=ponds.filter(p=>inPoly(x,y,p)).length;
  assert.ok(hits<=mask[i],'shared partitions must not overlap or fill a hole');
}
const boxes=fitBasins(mask.slice(),n);
assert.ok(boxes.length>4);
assert.equal(fitBasins(mask.slice(),n,2).length,2);
for(const [x,y,w,h] of boxes){
  assert.ok(w>=7 && w<=26 && h>=7 && h<=20);
  for(let r=y;r<y+h;r++)for(let c=x;c<x+w;c++){
    assert.equal(mask[r*n+c],1,'no overlapping basins or blocked cells');
    mask[r*n+c]=0;
  }
}
const rect=(x,y,s)=>[[[x-s,y-s],[x+s,y-s],[x+s,y+s],[x-s,y+s]]];
const group=[0,65,130,350].map(x=>rect(x,0,14));
assert.deepEqual(clusteredBasins(group,[]),group.slice(0,3));
assert.deepEqual(clusteredBasins(group,[rect(350,70,20)]),group);
assert.deepEqual(clusteredBasins(group.slice(0,2),[]),[]);
const features=[{kind:'wetland',rings:rect(-10,0,3)}];
features.inland=[rect(0,0,16)];
const dem=new Float32Array(25).fill(-1);
dem[7]=-8;
dem[17]=4;
assert.equal(protectLowlands(dem,5,10,features,[rect(10,0,3)],.3),5);
assert.ok(dem[12]>.3);
assert.deepEqual([dem[0],dem[11],dem[13],dem[7],dem[17]],[-1,-1,-1,-8,4]);
console.log('Pond recovery, bounds and lowland exclusions passed');
