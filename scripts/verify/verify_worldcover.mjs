import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PMTiles} from 'pmtiles';
import {tmerc} from '../../web/gen/geom.js';
import {farmEvidence,localCover,localWater,waterSupport,coverAt,auditSites,COVER_Z} from '../../web/gen/worldcover.js';

const data=await readFile(new URL('../../data/worldcover.pmtiles',import.meta.url));
const pm=new PMTiles({getKey:()=> 'worldcover', async getBytes(i,n){
  return {data:data.buffer.slice(data.byteOffset+i,data.byteOffset+i+n)};
}});
async function sample(lon,lat,clip){
  const a=Math.floor((lon+180)/360*4096), b=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*2048);
  const tiles=new Map();
  for(let x=a-1;x<=a+1;x++)for(let y=b-1;y<=b+1;y++){
    const tile=await pm.getZxy(COVER_Z,x,y);
    if(tile)tiles.set(x+'/'+y,new Uint8Array(tile.data));
  }
  return localCover(tiles,tmerc(lon,lat),800,clip);
}
const fulong=await sample(121.944556,25.022306);
assert.equal(fulong.valid,6400);
assert.equal(coverAt(fulong,400,500),80);
assert.notEqual(coverAt(fulong,-200,-500),80);
assert.equal(coverAt(fulong,800,0),0);
const half=await sample(121.944556,25.022306,[[0,-800],[800,-800],[800,800],[0,800]]);
assert.equal(half.valid,3200);
assert.equal(localCover(new Map(),tmerc(120,23),800),null);
const rings=[[[380,480],[420,480],[420,520],[380,520]]];
const building={h:33,rings};
const result=auditSites(fulong,[building,{...building,on:1}],[{kind:'solar',rings}]);
assert.equal(result.waterConflicts,1);
assert.equal(result.openWaterSites,1);
assert.equal(building.h,33);
for(const [x,y,k] of [[120.12068,23.0231,80],[121.213,23.111,40],[121.565,25.033,50],[120.806,23.509,10],[118.319,24.433,50]]){
 const grid=await sample(x,y);
 assert.ok(grid.valid>6000 && grid.cells.includes(k),x+' missing '+k);
}
const coarse={n:2,samples:Uint8Array.of(80,10,40,50)};
assert.deepEqual([...farmEvidence(coarse,2)],[40,50,80,10]);
assert.equal(farmEvidence(null,2),null);
const packed=await readFile(new URL('../../data/watercover.pmtiles',import.meta.url));
const waterPM=new PMTiles({getKey:()=> 'watercover',async getBytes(i,n){
 return {data:packed.buffer.slice(packed.byteOffset+i,packed.byteOffset+i+n)};
}});
const prior= new Uint8Array(262144).fill(255);
const shift=new Uint8Array(524288).fill(255);
shift.fill(0,262144,393216);
function testGrid(tile){
 return localWater(new Map([['2048/2048',tile]]),{inv:()=>[0,0]},100);
}
assert.equal(waterSupport(testGrid(prior),.2,.4),1);
assert.equal(waterSupport(testGrid(prior.fill(0)),.5,.5),null);
assert.equal(testGrid(shift).recent,400);
assert.ok(waterSupport(testGrid(shift),.5,.5)<.41);
shift.fill(0,393216);
assert.equal(waterSupport(testGrid(shift),.5,.5),1);
assert.equal(localWater(new Map(),tmerc(120,23),100),null);
const shoreTiles=new Map();
for(const [lon,lat] of [[121.944556,25.022306],[120.099,23.117]]){
 const x=Math.floor((lon+180)/360*4096),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*2048);
 const tile=await waterPM.getZxy(COVER_Z,x,y);
 shoreTiles.set(x+'/'+y,new Uint8Array(tile.data));
 const grid=localWater(shoreTiles,tmerc(lon,lat),800,[[0,-800],[800,-800],[800,800],[0,800]]);
 assert.equal(waterSupport(grid,.25,.25),null);
 assert.ok(grid.wet>0);
 if(lon<121)assert.ok(grid.recent>0);
}
console.log('verify_worldcover: ok');
