import assert from 'node:assert/strict';
import * as THREE from 'three';
import { plantingSites, vegetation, ridgeMist } from '../../web/vegetation.js';

const surf = { N:100, M:101, half:100, step:2, seaLevel:0,
  E:new Float32Array(10201).fill(8), WL:new Float32Array(10201).fill(NaN) };
surf.WL[50*101+30]=8;
const ground={width:200,data:new Uint8Array(200*200*4)};
ground.data[(100*200+80)*4]=255;
const farm={width:200,data:new Uint8Array(200*200*4)};
farm.data[(100*200+120)*4+2]=230;
const options={trees:new Float32Array([-40,0,7,-20,0,9,0,0,12,20,0,9,40,0,9,60,0,7,60,0,7]),
  surf,ground,landuse:[],base:0,types:new Uint8Array([0,0,2,0,0,1,1]),farm,
  clearings:[{pts:[[40,-20],[40,20]],width:4}]};
const sites=plantingSites(options);
assert.deepEqual(sites.map(t=>t.x),[0,60]);
assert.deepEqual(sites.map(t=>t.kind),[1,0]);
assert.deepEqual(plantingSites(options),sites);
assert.ok(sites.every(t=>t.g===8 && t.trunk>0 && t.trunk<t.h));
const leaves=new THREE.MeshStandardMaterial({vertexColors:true});
const group=vegetation(options,leaves,new THREE.MeshStandardMaterial(),true);
const {update,shade,dispose}=group.userData;
const broad=group.getObjectByName('broadleaf');
const far=broad.geometry;
update(1,new THREE.Vector3());
assert.notEqual(broad.geometry,far);
update(0.3,new THREE.Vector3());
assert.equal(group.getObjectByName('branches').count,3);
for (const mesh of group.children) assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
update(4,new THREE.Vector3());
assert.equal(broad.geometry,far);
assert.equal(group.getObjectByName('branches').visible,false);
const ao=new Uint8Array(10201).fill(255);
shade(ao);
assert.ok(ao[50*101+50]<255);
assert.equal(ao[50*101+30],255);
assert.equal(ridgeMist(surf,null,{value:0},{value:0}),null);
dispose();

const edge={...options,types:null,trees:new Float32Array([0,0,4,60,0,9])};
const cover={half:100,n:10,step:20,samples:new Uint8Array(100).fill(80)};
assert.equal(plantingSites(edge).length,2);
assert.deepEqual(plantingSites({...edge,cover}).map(t=>t.x),[60]);
cover.samples.fill(10);
assert.ok(plantingSites({...edge,cover})[0].radius>plantingSites(edge)[0].radius);

const mature={...edge,cover,trees:new Float32Array([0,0,18]),types:new Uint8Array([2])};
const dense=plantingSites(mature)[0];
cover.samples[54]=cover.samples[56]=0;
cover.samples[53]=40;
cover.samples[57]=50;
const fringe=plantingSites(mature)[0];
assert.ok(fringe.radius<dense.radius);
assert.equal(fringe.h,dense.h);
cover.samples[53]=cover.samples[57]=0;
assert.equal(plantingSites(mature)[0].radius,dense.radius,'unknown neighbours are not openings');
console.log('verify_vegetation: ok');

// Same worker sampling function, without importing browser-only PMTiles URLs.
{
  const {readFile}=await import('node:fs/promises');
  const {Grid,bbox,inPoly,mulberry32}=await import('../../web/gen/geom.js');
  const {coverAt}=await import('../../web/gen/worldcover.js');
  const source=await readFile(new URL('../../web/gen/build.js',import.meta.url),'utf8');
  const buildTrees=Function('Grid','bbox','inPoly','mulberry32','coverAt','TRAIL',
    source.slice(source.indexOf('function buildTrees('))+';return buildTrees;')(Grid,bbox,inPoly,mulberry32,coverAt,new Set());
  const forest={n:20,half:200,step:20,samples:new Uint8Array(400).fill(10)};
  const rect=(left,right)=>[[[left,-200],[right,-200],[right,200],[left,200]]];
  const make=()=>buildTrees({seed:1,canopy_res:10,tree_keep:1,tree_min_h_urban:3},null,200,null,
    [{_g:rect(-180,-145)}],[{_g:[[0,-200],[0,200]],w:10}],[],null,forest,
    [{rings:rect(-120,-60)}],[{kind:'runway',rings:rect(50,125)}]).trees;
  const trees=make();
  assert.deepEqual(trees,make());
  assert.ok(trees.length>100);
  for(let i=0;i<trees.length;i+=3){
    const x=trees[i];
    assert.ok(Math.abs(x)>=6 && (x<50 || x>125) && (x< -180 || x> -145) && (x< -120 || x> -60));
  }
  forest.samples.fill(0);
  assert.equal(make().length,0);
}
