import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Solids,rtinIndex,surfaceHeight,sampleE} from '../../web/geometry.js';
import {densify,eligible,groundPlan,trace} from '../../scripts/building-evidence/relief/ground.js';
import {focusLandmark,prism,verifyFoot,belt} from '../../scripts/building-evidence/relief/landmarks.js';

function surface(f,err=.5){
  const N=32,M=N+1,half=N/2;
  const E=Float32Array.from({length:M*M},(_,i)=>f(i%M-half,half-Math.floor(i/M)));
  const splits=new Uint8Array(M*M);
  const index=rtinIndex(E,M,err,null,null,splits);
  return {E,M,N,half,step:1,WL:new Float32Array(E.length).fill(NaN),splits,index};
}
const ring=[[-9,2],[9,2],[9,4],[-9,4]];
const building={id:1,h:4,src:'tc114',rings:[ring]};
const ref=(s)=>({bicubic:(x,y)=>sampleE(s.E,s.half,s.N,x,y)});

test('a valley below a long facade is found between all four corners',()=>{
  const s=surface((x,y)=>.25*Math.abs(x-.06*y),.001);
  const {walls}=groundPlan(s,s.index,ref(s),[building]);
  assert.equal(walls.length,1);
  assert.ok(Math.abs(walls[0].after[0])<1);
  assert.ok(walls[0].base-walls[0].after[2]>1);
  assert.ok(trace(s,ring).every(p=>p[2]>=walls[0].bottom+.09999));
  assert.equal(building.evidenceBottom,undefined);
  const {hold}=groundPlan(s,s.index,ref(s),[building],()=>true);
  assert.equal(hold[0].reason,'protected');
  s.WL[14*s.M+16]=0;
  assert.equal(groundPlan(s,s.index,ref(s),[building]).walls.length,0);
});

test('respect deep drops, elevated structures, boundary and authored shapes',()=>{
  const s=surface(x=>Math.abs(x));
  const {walls,hold}=groundPlan(s,s.index,ref(s),[building]);
  assert.equal(walls.length,0);
  assert.equal(hold[0].reason,'deep');
  for(const extra of [{lm:'dome'},{special:true},{on:0},{min_h:1},{t:'temple'},{split:'part'},
    {manual:true},{review:{}},{arcade:{}},{school:1},{src:'campus'},{rings:[ring,ring]}])
    assert.equal(eligible({...building,...extra}),false);
  const edge={...building,rings:[ring.map(([x,y])=>[x+6,y])]};
  assert.equal(groundPlan(s,s.index,ref(s),[edge]).inspected,0);
});

test('paired bisections keep mesh and RTIN queries consistent, with no dangling interior edges',()=>{
  const s=surface((x,y)=>Math.sin(.45*x)*Math.cos(.21*y)*.9);
  const mask=new Uint8Array(s.E.length).fill(1);
  const raw=s.E.slice(),before=s.splits.slice(),index=s.index.slice();
  const result=densify(s,index,ref(s),mask);
  assert.ok(result.edits.length>0);
  assert.equal(result.index.length,index.length+result.edits.length*6);
  assert.deepEqual(s.E,raw);
  assert.deepEqual(s.splits,before);
  assert.deepEqual(s.index,index);
  const edges=new Map();
  for(let j=0;j<result.index.length;j+=3){
    const tri=result.index.subarray(j,j+3);
    const x=tri.reduce((a,k)=>a+k%s.M,0)/3-s.half;
    const y=s.half-tri.reduce((a,k)=>a+Math.floor(k/s.M),0)/3;
    const z=tri.reduce((a,k)=>a+s.E[k],0)/3;
    assert.ok(Math.abs(surfaceHeight(result.surface,x,y)-z)<1e-5);
    tri.forEach((a,k)=>{
      const b=tri[(k+1)%3],key=[Math.min(a,b),Math.max(a,b)].join();
      edges.set(key,(edges.get(key)||0)+(a<b?1:-1));
    });
  }
  for(const [key,total] of edges){
    const [a,b]=key.split(',').map(Number);
    if(total) assert.ok([0,s.N].some(k=>(a%s.M===k&&b%s.M===k)||
      (Math.floor(a/s.M)===k && Math.floor(b/s.M)===k)));
  }
  mask.fill(3);
  assert.deepEqual(densify(s,index,ref(s),mask).index,index);
  assert.throws(()=>densify(s,[s.M*s.M,0,1],ref(s),mask));
});

test('a two-courtyard mesh preserves both holes, including a reversed input ring',()=>{
  const rings=[[[0,0],[20,0],[20,10],[0,10]],[[2,2],[5,2],[5,6],[2,6]],[[12,2],[12,6],[15,6],[15,2]]];
  const sol=new Solids(),r={bid:7};
  prism(sol,rings,-.6,7,7,7,0);
  verifyFoot(sol.geometry(),r,{rings});
  assert.deepEqual(r.groundEdges,[4,4,4]);
  assert.ok(r.afterIoU>.99999);
  assert.throws(()=>verifyFoot(sol.geometry(),r,{rings:[rings[0]]}));
  assert.throws(()=>prism(sol,rings,0,-1,7,1,0));
});

test('a transition between unequal closed profiles uses each boundary edge exactly once',()=>{
  const lo=ring.map(([x,y])=>[x,y-3,0]),hi=[[1,0,2],[0,1,2],[-1,0,2],[0,-1,2],[.7,-.7,2]];
  const seen=new Map();
  const tri=(...points)=>{
    for(let i=0;i<3;i++){
      const a=points[i],b=points[(i+1)%3],key=[String(a),String(b)].sort().join('/');
      seen.set(key,(seen.get(key)||0)+1);
    }
  };
  belt({tri},lo,hi,0,0,7,0,0);
  assert.equal([...seen.values()].filter(n=>n===1).length,9);
  assert.equal([...seen.values()].filter(n=>n===2).length,9);
});

test('a landmark requires its reviewed site and unique source identity',()=>{
  const b={...building,id:14051033051786,lm:'presidential'};
  const site={name:'presidential-office',lon:121.51197,lat:25.03999};
  assert.equal(focusLandmark([b],{name:'f001'}),null);
  assert.throws(()=>focusLandmark([b,b],site),/Unverified/);
  assert.throws(()=>focusLandmark([b],{...site,lon:121}),/Unverified/);
});
