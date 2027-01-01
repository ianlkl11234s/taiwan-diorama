import test from 'node:test';
import assert from 'node:assert/strict';
import { tmerc } from '../../web/gen/geom.js';
import { localSites, hostsFor } from '../../web/places/landmark-studio/free-frame.js';
import { approaches, pave } from '../../web/forecourts.js';
import sites from '../../web/places/landmark-studio/sites.json' with {type:'json'};

test('off-centre selection uses the crop and keeps all surveyed footprints',()=>{
  for(const [id,row] of Object.entries(sites)){
    const [lon,lat]=row.center;
    const project=tmerc(lon+.00023,lat).fwd;
    const site=localSites(project,550).find(p=>p.id===id);
    assert.ok(site,id);
    assert.ok(!localSites(project,550,[[0,-300],[300,-300],[300,300],[0,300]]).some(p=>p.id===id));
    assert.ok(!localSites(project,24).some(p=>p.id===id));
  }
});
test('keep neighbouring, protected and partially overlapping buildings',()=>{
  const site=localSites(tmerc(...sites.chengen.center).fwd,400).find(p=>p.id==='chengen');
  const [r]=site.rings, b={rings:[r]}, other={rings:[r.map(([x,y])=>[x+40,y])]};
  assert.deepEqual([...hostsFor(site,[b,other])],[r]);
  assert.equal(hostsFor(site,[other]),null);
  assert.equal(hostsFor(site,[{...b,lm:'existing'}]),null);
  assert.equal(hostsFor(site,[{rings:[r.map(([x,y])=>[x+6,y])]}]),null);
});
test('walks stop at the street edge and skip blocked or distant connections',()=>{
  const ring=[[-6,-6],[6,-6],[6,6],[-6,6]];
  const road=y=>(x,b,r,visit)=>visit({x:-20,y,dx:40,dy:0,d:1600,w:3});
  assert.equal(approaches(ring,road(18),false,()=>true).d,9);
  assert.equal(approaches(ring,road(18),false,(x,y)=>y<10),undefined);
  assert.equal(approaches(ring,road(31),false,()=>true),undefined);
  assert.equal(approaches(ring,road(31),true,()=>true).d,22);
});

test('an ordinary block has no authored gate angle and preserves roads and trails',t=>{
  const ink=new Uint8ClampedArray(64).fill(255),data=new Uint8ClampedArray(64);
  data[0]=255; data[7]=180;
  const ctx={setTransform(){},save(){},restore(){},transform(){},fillRect(){},getImageData:()=>({data:ink})};
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document});
  const image={width:4,data};
  const result=pave({image,half:3,roads:[{c:'service',pts:[[-4,3],[4,3]],w:1}],
    blds:[{rings:[[[-2,-1],[2,-1],[2,1],[-2,1]]],h:6}],picker:{pick:()=>-1},
    ground:()=>0,dry:()=>true,inside:()=>true});
  assert.equal(result.paths,1);
  assert.equal(data[2],0);
  assert.equal(data[6],0);
  assert.equal(data[10],255);
  assert.equal(image.walks[0],252);
});
