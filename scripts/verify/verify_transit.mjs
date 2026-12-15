// Offline readback of the shipped tiles; no network or browser required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { tmerc } from '../../web/gen/geom.js';
import { transitData, stationFootprints } from '../../web/gen/transit.js';
import { trackModels } from '../../web/track-models.js';
import { rollingStock } from '../../web/trains.js';
import { cityDetails } from '../../web/city-details.js';
import { BuildingPicker } from '../../web/geometry.js';

const bytes=readFileSync(new URL('../../data/transit.pmtiles',import.meta.url));
const tiles=new PMTiles({ getKey:()=> 'transit', getBytes:async (start,n)=>({data:Uint8Array.from(bytes.subarray(start,start+n)).buffer}) });
const surf={half:400,N:64,E:new Float32Array(65*65).fill(6)};
const picker=new BuildingPicker([]);
const x13=lon=>Math.floor((lon+180)/360*8192);
const y13=lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*4096);
const features=new Map();
for (const [lon,lat,sys,station] of [
  [121.5435546,25.0333294,'WENHU','大安'],[120.2842225,22.6184985,'LRT','駁二大義'],
  [120.6159381,24.112099,'THSR','台中'],[120.6868667,24.1370662,'TRA','臺中'],
  [121.52498,25.08429,'MRT','劍潭'],[120.6492346,24.1620975,'MRT','市政府'],
  [121.46426,25.0137,'MRT','板橋'],
]) {
  features.clear();
  for(let x=x13(lon-.005);x<=x13(lon+.005);x++) for(let y=y13(lat+.005);y<=y13(lat-.005);y++) {
    const tile=await tiles.getZxy(13,x,y);
    if (!tile) continue;
    const layer=new VectorTile(new Pbf(new Uint8Array(tile.data))).layers.transit;
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i);
      assert.ok(Number.isSafeInteger(f.id));
      features.set(f.id,[f.toGeoJSON(x,y,13)]);
    }
  }
  const P=tmerc(lon,lat);
  const d=transitData(features,P,surf,null);
  assert.ok(d.stations.some(s=>s.sys===sys&&s.name===station),station);
  if (station==='大安'||station==='板橋') {
    assert.ok(d.tunnels>0);
    assert.ok(d.lines.every(l=>l.sys===sys));
  }
  if(station==='駁二大義') assert.ok(d.lines.some(l=>l.grassy&&!l.electrified));
  const args={...d,surf,picker};
  const tracks=trackModels(args), stock=rollingStock(args), details=cityDetails(args);
  assert.ok(tracks.counts.track>0 && stock.trains>0 && stock.moving>0);
  for(const {group} of [tracks,stock,details]) group.traverse(o=>{
    if(o.instanceMatrix) assert.ok(o.instanceMatrix.array.every(Number.isFinite));
  });
  const clip=[[-90,-90],[90,-90],[90,90],[-90,90]];
  const cut=transitData(features,P,surf,clip);
  for(const l of cut.lines) for(const [x,y] of l.pts) assert.ok(Math.max(Math.abs(x),Math.abs(y))<=90.001);
  console.log(station,sys,d.lines.length,'ways',d.tunnels,'hidden underground',stock.trains,'trains');
}
const cable=trackModels({surf,lines:[{sys:'CABLE',pts:[[-180,0,27],[180,0,32]]}]});
assert.ok(cable.counts.cabins && cable.counts.structure);
cable.group.traverse(o=>{ if(o.instanceMatrix) assert.ok(o.instanceMatrix.array.every(Number.isFinite)); });
const b={id:13993719014572,poi:'transit',pn:'駁二大義',h:4.5,rings:[[[0,0],[18,0],[18,5],[0,5]]]};
const feats={tanks:[[0,0,0,0,0],[0,0,0,0,1]]};
stationFootprints([b],feats,tmerc(121,24));
assert.equal(b.h,4.5);
stationFootprints([b],feats,tmerc(120.2842225,22.6184985));
assert.equal(b.h,.32);
assert.equal(feats.tanks.length,1);
const points=[{kind:'fuel',x:0,y:0,angle:0},{kind:'basketball',x:50,y:0,length:28,width:15,angle:0},
  {kind:'bike',x:100,y:0,capacity:16},{kind:'bus',x:-50,y:0,shelter:'yes'}];
const city=cityDetails({points,surf,picker,inside:(x,y,r)=>Math.abs(x)+r<=200});
assert.equal(city.counts.poi,2);
assert.ok(city.counts.bikes>0 && city.counts.buses===1);
assert.ok(city.group.getObjectByName('basketball-rims'));
assert.equal(cityDetails({points,surf,picker,inside:()=>false}).group.children.length,0);

// A level station across two OSM ways, with metre-scale DEM ripples underneath.
// The deck should follow the broad slope, not individual bumps. Keep the bend in plan.
const rolling={half:400,N:160,E:Float32Array.from({length:161**2},(_,i)=>{
  const x=i%161*5-400;
  return 30+.004*x+1.2*Math.sin(x/8);
})};
const local={fwd:(x,y)=>[x,y],inv:()=>[0,0]};
const fixture=new Map();
function add(properties,coordinates) {
  const type=properties.kind==='station'?'Point':'LineString';
  fixture.set(fixture.size,[{properties,geometry:{type,coordinates}}]);
}
const viaduct={kind:'track',sys:'THSR',mode:'bridge',layer:1,name:'test'};
add(viaduct,[[-390,16],[-220,0],[0,0]]);
add(viaduct,[[0,0],[390,0]]);
add(viaduct,[[-390,5],[390,5]]);
add({kind:'station',name:'test',sys:'THSR'},[0,2.5]);
add({...viaduct,sys:'LRT',mode:'surface'},[[-390,90],[390,90]]);
const graded=transitData(fixture,local,rolling,null);
const [west,east,parallel,street]=graded.lines;
assert.equal(west.pts.at(-1)[2],east.pts[0][2]);
assert.ok(west.pts.some(([x,y])=>x===-220 && y===0));
assert.ok(street.pts.some(p=>p[2]<29));
for (const {pts} of [west,east,parallel]) {
  for (let i=1;i<pts.length;i++) {
    const [x,y,h]=pts[i], [a,b,z]=pts[i-1];
    if (Math.abs(x)<122) assert.equal(h,graded.stations[0].z);
    assert.ok(Math.abs(h-z)/Math.hypot(x-a,y-b)<.015);
  }
}
assert.ok(east.pts.at(-1)[2]>west.pts[0][2]+1);
const piers=trackModels({...graded,surf:rolling,picker}).group.getObjectByName('高架橋柱');
const lengths=Array.from({length:piers.count},(_,i)=>piers.instanceMatrix.array[16*i+5]);
assert.ok(Math.max(...lengths)-Math.min(...lengths)>1);
