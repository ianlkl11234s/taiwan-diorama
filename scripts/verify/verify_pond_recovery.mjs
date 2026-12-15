import assert from 'node:assert/strict';
import { bankWidth, clusteredBasins, eligibleWater, mixedWater, divideBlocks, pondContext, recoverBasins } from '../../web/gen/pond-recovery.js';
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
const nearby=[40,100,150,210].map(x=>[[[x,80],[x+30,80],[x+30,140],[x,140]]]);
const context=pondContext(nearby);
assert.equal(context(100,100).target,4400);
assert.ok(Math.abs(context(100,100).axis)<.0001);
assert.equal(context(500,700),null);
assert.equal(pondContext(nearby.slice(1))(100,100),null);
assert.ok(divideBlocks(mask,n,project,360,context).length>ponds.length);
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

// Only bridge one low bank between two supported footprints on classified land.
const sample={half:25,step:10,n:5,samples:new Uint8Array(25).fill(40)};
const local=[];
local.inland=[rect(-10,0,4),rect(10,0,4)];
for(const [category,expected] of [[40,3],[80,2],[0,2]]){
  sample.samples[12]=category;
  const grid=new Float32Array(25).fill(-.5);
  assert.equal(protectLowlands(grid,5,10,local,[],.3,sample),expected);
  assert.equal(grid[0],-.5);
}
sample.samples[12]=40;
assert.equal(protectLowlands(new Float32Array(25).fill(-.5),5,10,local,[rect(0,0,4)],.3,sample),2);
assert.equal(bankWidth(rect(0,0,15),1),3);
assert.equal(bankWidth(rect(0,0,50),1),5);
assert.equal(bankWidth(rect(0,0,15),.375),4);
assert.equal(bankWidth(rect(0,0,15),1,true),2);
assert.equal(bankWidth(rect(0,0,50),1,true),2);
assert.equal(bankWidth(rect(0,0,15),.375,true),4);
const smallBlock=new Uint8Array(32*32);
for(let i=6;i<26;i++)smallBlock.fill(1,i*32+6,i*32+26);
const intact=divideBlocks(smallBlock,32,project,20,()=>({target:4400,axis:0}));
assert.equal(intact.length,1,'avoid a cut that can erase the smaller pond');

// A continuous, mixed dry strip may extend 160 m from a dense cluster.
// A dry classification alone cannot cross an observed water pixel.
const pitch=51,mid=25,at=(x,y)=>mid*pitch+mid+x-y*pitch;
const patch=[];
patch.inland=[rect(0,0,8),rect(0,20,8),rect(0,-20,8)];
const centres=[[0,0],[0,20],[0,-20]];
const land={n:pitch,half:510,step:20,cells:new Uint8Array(pitch*pitch).fill(30),
  samples:new Uint8Array(pitch*pitch)};
for(let i=0;i<land.cells.length;i+=2)land.cells[i]=50;
function strip(points){
  const dem=new Float32Array(pitch*pitch).fill(-2);
  for(let x=0;x<=20;x++)dem[at(x,0)]=0;
  protectLowlands(dem,pitch,20,patch,[],.3,land,points);
  return dem;
}
assert.ok(strip(centres)[at(16,0)]>.3);
assert.equal(strip(centres)[at(17,0)],0);
assert.equal(strip(centres.slice(1))[at(2,0)],0);
for(const kind of [0,80,90,95]){
  land.cells[at(10,0)]=kind;
  assert.equal(strip(centres)[at(11,0)],0);
}
console.log('Pond recovery, bounds and lowland exclusions passed');
