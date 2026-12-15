import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { localLandscapes, extendBeachSea } from '../../web/gen/landscapes.js';
import { tmerc, inRing } from '../../web/gen/geom.js';

const bytes = await readFile(new URL('../../data/landscape.pmtiles',import.meta.url));
const pm = new PMTiles({getKey:()=> 'landscape', async getBytes(i,n) {
  return {data:bytes.buffer.slice(bytes.byteOffset+i,bytes.byteOffset+i+n)};
}});
async function sample(lon,lat) {
  const map = new Map();
  const X=Math.floor((lon+180)/360*8192), Y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*4096);
  for(let x=X-1;x<=X+1;x++) for(let y=Y-1;y<=Y+1;y++) {
    const tile=await pm.getZxy(13,x,y);
    if (!tile) continue;
    const layer=new VectorTile(new Pbf(tile.data)).layers.landscape;
    for(let n=0;n<layer.length;n++) {
      const f=layer.feature(n);
      assert.ok(f.id);
      if(!map.has(f.id)) map.set(f.id,[]);
      map.get(f.id).push(f.toGeoJSON(x,y,13));
    }
  }
  const features=localLandscapes(map,tmerc(lon,lat),800);
  assert.ok(!features.skipped);
  for(const f of features) for(const [x,y] of f.rings?.flat() || f.pts || [f.point]) {
    assert.ok(Math.max(Math.abs(x),Math.abs(y))<=800.001);
  }
  return features;
}
const beach=await sample(121.944556,25.022306);
assert.ok(beach.some(f=>f.kind==='station' && f.name.includes('福隆') && f.date==='2024-07-09'));
assert.ok(beach.some(f=>f.kind==='beach_resort' && f.rings));
assert.ok(beach.some(f=>f.kind==='beach' && f.rings));
assert.ok(beach.offshore?.length && !beach.some(f=>f.kind==='offshore'));
const mask=new Uint8Array(25), heights=new Float32Array(25).fill(30);
mask[10]=1; heights[11]=7; heights[12]=5; heights[14]=1;
assert.equal(extendBeachSea(mask,heights,5,1,[[[[-3,-3],[3,-3],[3,3],[-3,3]]]]),2);
assert.equal(mask[14],0);
assert.equal(heights[11],7);
assert.ok(beach.coast?.length && !beach.some(f=>f.kind==='coast_hint'));
const coastal={grid:{half:2.5,step:1,n:5,samples:new Uint8Array(25).fill(80)},
  zones:[[[[-3,-3],[3,-3],[3,3],[-3,3]]]],added:0,protectedAt:x=>x===0};
mask.fill(0);mask[10]=1;heights[11]=20;
assert.equal(extendBeachSea(mask,heights,5,1,null,coastal),1);
assert.equal(coastal.added,1);
assert.equal(mask[12],0);
const east=await sample(120.813,24.263);
assert.ok(east.some(f=>f.crop==='citrus'));
assert.ok(east.some(f=>f.conflict && !f.estimate && !f.crop));
assert.ok((await sample(120.4538,23.1193)).some(f=>f.estimate==='mango' && !f.crop));
assert.ok((await sample(121.70466,24.9055)).some(f=>f.crop==='tea'));
const triangle=[[-4,-4],[4,-4],[0,4]];
const raw=new Map([[1,[{properties:{kind:'station'},geometry:{type:'Point',coordinates:[3,3]}}]]]);
assert.ok(!inRing(3,3,triangle));
assert.equal(localLandscapes(raw,{fwd:(x,y)=>[x,y]},4,triangle).length,0);

const {placeDescription}=await import('../../web/landscape-labels.js');
assert.match(placeDescription(beach.find(f=>f.kind==='station')).note,/2024-07-09/);
assert.match(placeDescription(east.find(f=>f.conflict)).label,/衝突/);
const guess=(await sample(120.4538,23.1193)).find(f=>f.estimate==='mango');
assert.equal(placeDescription(guess).label,'果園');
assert.match(placeDescription({...guess,crop:guess.estimate}).label,/芒果園 · 推估/);
assert.equal(placeDescription({...guess,crop:guess.estimate}).url,'https://data.gov.tw/dataset/7302');
console.log('verify_landscapes: ok');

const budai=await sample(120.167,23.392);
assert.ok(budai.plains?.length && budai.inland?.length);
assert.ok(!budai.some(f=>f.kind.startsWith('pond_')));
