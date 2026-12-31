// Offline acceptance contract. This does not install a route or change the viewer.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {eligible,uniqueHost} from './contract.mjs';
import {locations} from '../../../web/places/index.js';
import {makeSite} from '../../../web/places/landmark-studio/kit.js';
import sites from '../../../web/places/landmark-studio/sites.json' with {type:'json'};
import rules from '../../../docs/landmark-studio/viewer-allowlist.json' with {type:'json'};
import data from '../../../web/data-sources.json' with {type:'json'};
import legacyModels from '../../../web/landmarks.json' with {type:'json'};

const base=process.argv[2]??'work/landmark-studio/packs';
const legacy=new Set([...Object.keys(locations), ...legacyModels.landmarks.map(m=>m.id)]);
const source=data.files.buildings;
const keys=Object.keys(rules);
assert(keys.length>0);
let negatives=0;
for(const key of keys){
  const rule=rules[key],site=sites[key];
  const pack=JSON.parse(readFileSync(join(base,key+'.json')));
  const inputs={rules,key,enabled:true,pack,site,legacy,source};
  assert(!legacy.has(key) && !site.refine && !site.beacon && site.name===rule.name);
  assert.deepEqual(site.center,rule.center);
  assert(await eligible(inputs),key+' scene changed, re-review before updating the list');
  const binary=Uint8Array.from(Buffer.from(pack.height.binary,'base64')).buffer;
  assert(await eligible({...inputs,pack:{...pack,height:binary}}));
  const {default:draw}=await import('../../../web/places/landmark-studio/models/'+key+'.js');
  const model=makeSite(site,draw);
  const matches=rows=>rows.filter(b=>b.on===undefined && model.omit(b.rings[0].map(([x,y])=>[x,-y])));
  const buildings=pack.buildings,hits=matches(buildings),host=hits[0];
  assert(uniqueHost(rule,buildings,hits));
  // The legacy overlap test alone would suppress this second, unrelated object.
  const other={...host,id:-1,pn:'other'};
  const extra=[...buildings,other];
  assert.equal(matches(extra).length,2);
  assert(!uniqueHost(rule,extra,matches(extra)));
  assert(!uniqueHost(rule,buildings,[]));
  assert(!uniqueHost(rule,[...buildings,{on:buildings.indexOf(host)}],hits));
  for (const change of [
    {enabled:false},{enabled:undefined},{pack:null},{source:'changed'},{site:{...site,refine:true}},
    {site:{...site,angle:site.angle+1}},{legacy:new Set([key])},{clipRing:[[0,0],[10,0],[0,10]]},
    ...['unknown','all','__proto__','constructor','',null,...Object.keys(sites).filter(k=>k!==key)]
      .map(key=>({key,site:sites[key]})),
  ]){
    assert.equal(await eligible({...inputs,...change}),false,key);
    negatives++;
  }
  for (const change of [
    {size_m:1400},{generator:'cache'},{clip:{ring:[]}},{missing:['tiles']},{satellite:null},
    {center:{...pack.meta.center,lat:pack.meta.center.lat+.00001}},
    {args:{...pack.meta.args,seed:42}},{args:{...pack.meta.args,shape:{kind:'circle'}}}
  ]){
    assert.equal(await eligible({...inputs,pack:{...pack,meta:{...pack.meta,...change}}}),false,key);
    negatives++;
  }
  for(const change of [
    {buildings:extra},{buildings:buildings.filter(b=>b!==host)},{height:null},
    {roads:[...pack.roads,{pts:[[0,0],[1,1]]}]},{water:[...pack.water,{rings:host.rings}]},
    ...[{id:-1},{src:'unknown'},{pn:'unknown'},{lm:'cks'},{on:0},{rings:[host.rings[0].slice(1)]}]
      .map(edit=>({buildings:buildings.map(b=>b===host?{...host,...edit}:b)})),
  ]){
    assert.equal(await eligible({...inputs,pack:{...pack,...change}}),false,key);
    negatives++;
  }
}
console.log('PASS',keys.join(', '),negatives,'rejections plus ambiguous matches and missing hosts');
