import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Solids} from '../../web/geometry.js';
import {verifyFoot} from '../../scripts/building-evidence/relief/landmarks.js';
import {refineOffice} from '../../scripts/building-evidence/office/office.js';
import {entrance,porchPlan,signature} from '../../scripts/building-evidence/office/porch.js';

const quad={rings:[[[1,-2],[9,-3],[10,9],[2,10]]]};
function geometry(role,h){
  const s=new Solids(),b={...quad,h};
  const base=6;
  assert.equal(entrance(role,s,b,42,5,base),base+h);
  const g=s.geometry(),record={bid:42};
  verifyFoot(g,record,b);
  assert.deepEqual(record.groundEdges,[4]);
  const {position,normal,aBid}=g.attributes;
  assert.ok(aBid.array.every(v=>v===42));
  assert.ok(normal.array.every(Number.isFinite));
  for(let i=0;i<normal.count;i++){
    assert.ok(Math.abs(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))-1)<1e-5);
  }
  const zs=Array.from({length:position.count},(_,i)=>position.getY(i)*1000);
  assert.ok(Math.abs(Math.max(...zs)-base-h)<1e-5);
  assert.ok(Math.abs(Math.min(...zs)-(role==='cap'?5.8:4.4))<1e-5);
  return g;
}

test('portico, link and roof keep bottom loops, heights, normals and building IDs',()=>{
  for(const [role,h] of [['porch',5.5],['link',7.6],['cap',3]]){
    const g=geometry(role,h),again=geometry(role,h);
    assert.deepEqual(g.attributes.position.array,again.attributes.position.array);
    assert.deepEqual(g.index.array,again.index.array);
    assert.ok(g.index.count/3<800);
  }
});

test('the entrance is open between the supports',async()=>{
  const {Mesh,Raycaster,Vector3,MeshBasicMaterial,DoubleSide}=await import('three');
  const mesh=new Mesh(geometry('porch',5.5),new MeshBasicMaterial({side:DoubleSide}));
  const hits=(y,z)=>new Raycaster(new Vector3(.02,y/1000,-z/1000),new Vector3(-1,0,0)).intersectObject(mesh);
  assert.equal(hits(7.8,3.5).length,0);
  assert.ok(hits(10.8,3.5).length);
});

test('changed coordinates, unrelated buildings and unresolved dependencies fail closed',()=>{
  const changed=structuredClone(quad);
  changed.rings[0][0][1]+=.1;
  assert.notEqual(signature(quad),signature(changed));
  const list=[quad],copy=structuredClone(list);
  assert.throws(()=>refineOffice(list,null),/reviewed host/);
  assert.throws(()=>refineOffice(list,{bid:0,id:1}),/reviewed host/);
  assert.throws(()=>porchPlan(list,{tanks:[]},()=>false),/Unreviewed entrance/);
  assert.deepEqual(list,copy);
});
