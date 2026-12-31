import test from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '../../scripts/building-evidence/audit.js';
import { courtyard, refine, restore, ridge, trimAddition } from '../../scripts/building-evidence/refine.js';
import { buildingGeometry, BuildingPicker } from '../../web/geometry.js';
import { survey } from '../../web/vernacular.js';
import { fitRect } from '../../web/lowroof.js';
import { polyArea, centroid, inPoly } from '../../web/gen/geom.js';

const box=(x,y,l,w)=>[[x,y],[x+l,y],[x+l,y+w],[x,y+w]];
const house=(x=0,y=0,l=20,w=10,more={})=>({id:x+200,rings:[box(x,y,l,w)],h:10,src:'ov_est',...more});
const z=()=>0;
const flat={E:new Float32Array(65**2),N:64,half:400};
const pack=(buildings,roads=[],pois=[])=>({
  buildings,roads,pois,height:new Float32Array(41**2).buffer,
  meta:{center:{lon:121.5,lat:25},size_m:800,height:{n:41,res_m:20,extent_m:400},buildings:{}}
});
function verifyRoof({V,T},rings){
  assert.ok(V.flat().every(Number.isFinite));
  let area=0;
  for(let i=0;i<T.length;i+=3) {
    const tri=[T.slice(i,i+3).map(j=>V[j])];
    const a=polyArea(tri);
    area+=a;
    if(a>1e-7) assert.ok(inPoly(...centroid(tri),rings));
  }
  assert.ok(Math.abs(area-polyArea(rings))<.001);
}

test('real batched geometry respects factory footprints, including notches and holes',()=>{
  const rings=[[[0,0],[90,0],[90,27],[64,27],[64,36],[0,36]],box(15,14,8,8)];
  verifyRoof(ridge(rings,fitRect(rings[0]),2,3),rings);
  const b=house(0,0,90,36);
  const opts={landscape:[{kind:'industrial',rings:[box(-5,-5,110,60)]}]};
  const copy=structuredClone(b);
  assert.equal(refine([b],opts)[0].type,'factory');
  refine([copy],opts);
  assert.deepEqual(b,copy);
  verifyRoof(b.hip,b.rings);
  const g=buildingGeometry([b],flat);
  assert.ok(g.attributes.position.array.every(Number.isFinite));
  assert.ok(g.userData.tops[0]>10);
  g.dispose();
});

test('no implicit demolition or mutation of pre-edited buildings',()=>{
  for(const props of [{lm:'tower'},{t:'temple'},{split:'tower'},{school:1},{manual:1},{src:'campus'},{tone:'red'},{hip:{V:[],T:[]}}, {min_h:2}]) {
    const b=house(0,0,60,40,props), old=structuredClone(b);
    assert.deepEqual(refine([b],{landscape:[{kind:'industrial',rings:b.rings}]}),[]);
    assert.deepEqual(b,old);
  }
  const b=house(0,0,60,40,{poi:'edu'});
  assert.deepEqual(refine([b],{reserved:()=>true}),[]);
  assert.deepEqual(refine([b],{tanks:[[0,0,1,1,0]]}),[]);
});

test('restore only disjoint, well contained official voids, once',()=>{
  const b=house(0,0,30,30,{src:'tc114',voids:[box(6,5,9,8),box(29,4,8,9),box(1,1,1,1)]});
  assert.deepEqual(restore({...b,src:'ov_est'}),[]);
  assert.deepEqual(restore(b,()=>true),[]);
  const report=audit(pack([b]));
  assert.equal(report.overlays.length,1);
  assert.equal(restore(b).length,1);
  assert.equal(polyArea(b.rings),828);
  assert.deepEqual(restore(b),[]);
});

test('trim small roof leaks only, never discard ambiguous buildings',()=>{
  const b=house(), top=house(-1,3,6,6,{on:0,src:'roof_add'});
  const report=audit(pack([b,top]));
  assert.equal(report.issues[0].confidence,'confirmed');
  assert.equal(report.issues[0].after.area,30);
  assert.equal(trimAddition(top,b),true);
  assert.equal(trimAddition(top,b),false);
  assert.equal(trimAddition(house(-10,3,12,6,{on:0,src:'roof_add'}),b),false);
});

test('overlap, road, address, needles, missing campus and POI remain candidates',()=>{
  const a=house(0,0,10,10,{src:'v4_addr',h:62});
  const p=pack([a,{...a,id:2},house(5,0,10,10)],
    [{name:'test',c:'primary',w:10,pts:[[-10,5],[25,5]]}],
    [{name:'教室',x:80,y:60,cat:'edu'},{name:'局',x:-70,y:-80,cat:'civic'}]);
  const before=structuredClone(p);
  const {issues,overlays}=audit(p);
  for(const k of ['road','duplicate','overlap','address','needle','campus','missing']) assert.ok(issues.some(o=>o.type===k),k);
  assert.deepEqual(overlays,[]);
  assert.deepEqual(p,before);
});

test('courtyard stays open, ridge geometry follows the three separate wings',()=>{
  const wings=[[box(0,0,8,20)],[box(0,20,30,8)],[box(22,0,8,20)]];
  courtyard(wings).forEach((m,i)=>verifyRoof(m,wings[i]));
  assert.throws(()=>courtyard(wings.slice(0,2)));
});

test('street survey and arcade meshes share indices and preserve road-facing walls',()=>{
  const blds=Array.from({length:10},(_,i)=>house(i*6,0,6,17));
  const {info}=survey({blds,surf:flat,picker:new BuildingPicker(blds),roads:[{c:'primary',w:10,pts:[[-50,-6],[100,-6]]}]});
  const arcs=blds.map(b=>b.arcade);
  assert.ok(arcs.some(Boolean));
  assert.deepEqual(refine(structuredClone(blds),{info,detail:false}),[]);
  const edits=refine(blds,{info});
  assert.ok(edits.some(e=>e.type==='arcade'));
  assert.deepEqual(arcs,blds.map(b=>b.arcade));
  for(const b of blds) if(b.hip) verifyRoof(b.hip,b.rings);
  const g=buildingGeometry(blds,flat);
  assert.ok(g.attributes.position.array.every(Number.isFinite));
  g.dispose();
});

test('typology gates and tower total height',()=>{
  for(const [kind,b,opts] of [
    ['tower',house(0,0,36,28,{h:60,src:'v4_addr_h'}),{}],
    ['market',house(0,0,42,24,{pn:'公有市場'}),{}],
    ['school',house(0,0,48,15,{poi:'edu'}),{}],
    ['farm',house(0,0,18,9,{kind:'farm',h:7}),{}],
    ['hill',house(0,0,14,9,{h:8}),{ground:(x)=>x*.2}]
  ]){
    const original=b.h;
    assert.deepEqual(refine([b],{...opts,only:'row'}),[]);
    assert.equal(refine([b],opts)[0].type,kind);
    verifyRoof(b.hip,b.rings);
    if(kind==='tower') assert.equal(b.h+Math.max(...b.hip.V.map(v=>v[2])),original);
  }
});

test('failed pair clipping retries at native precision, never silently accepts zero',async()=>{
  const {pairArea}=await import('../../scripts/building-evidence/audit.js');
  const g=[box(.3,1,10,12)];
  const old=structuredClone(g);
  const result=pairArea(g,g,(a,b)=>{
    if(!Number.isInteger(a[0][0][0])) throw Error('precision');
    return polyArea(b);
  });
  assert.deepEqual(result,{area:120,retry:'integer-dm'});
  assert.equal(pairArea(g,g,()=>{throw Error('bad rings')}).area,null);
  assert.deepEqual(g,old);
});

test('replay requires matching versions, original rings, current eligibility and rederived output',async()=>{
  const {replay}=await import('../../scripts/building-evidence/review/replay.js');
  const b=house(0,0,30,30,{src:'tc114',voids:[box(6,5,9,8)]});
  const p=pack([b]);
  p.meta.name='sample';
  const bundle={data:'v',generator:'g',quality:'q',frame:'sample',edits:audit(p).overlays};
  assert.throws(()=>replay(p,bundle,{...bundle,data:'new'}));
  assert.throws(()=>replay(p,{...bundle,frame:'other'},bundle));
  const after=replay(p,bundle,bundle);
  assert.equal(p.buildings[0].rings.length,1);
  assert.equal(after.buildings[0].rings.length,2);
  assert.throws(()=>replay(after,bundle,bundle));
  for(const e of [{to:[]},{from:[]},{id:2},{src:'ov_est'}]){
    assert.throws(()=>replay(p,{...bundle,edits:[{...bundle.edits[0],...e}]},bundle));
  }
  b.manual=true;
  assert.throws(()=>replay(p,bundle,bundle));
});
