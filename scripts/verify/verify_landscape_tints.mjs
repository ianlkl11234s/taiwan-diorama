import assert from 'node:assert/strict';
import { landscapeTint } from '../../web/gen/landscape-tints.js';
import data from '../../data/landscape-tints.json' with {type:'json'};

const sample={grid:{origin:[0,0],step:1,cols:2,rows:2},
  px:Buffer.from([255,0,0,255, 0,0,0,0, 0,0,255,255, 0,255,0,255]).toString('base64')};
assert.equal(landscapeTint(sample,1.5,.5),null);
assert.equal(landscapeTint(sample,-.01,.5),null);
assert.equal(landscapeTint(sample,.5,.5)[0],1.1);
assert.equal(landscapeTint(sample,.5,1.5)[2],1.1);
assert.equal(landscapeTint(sample,1,.5)[0],1.05);
assert.equal(landscapeTint(sample,1.5,1.5)[1],1.1);
const tints=[[120.167,23.392],[121.213,23.111],[121.565,25.033],[119.57,23.57]].map(p=>landscapeTint(data,...p));
for(const tint of tints)assert.ok(tint?.every(v=>v>=.9 && v<=1.1));
assert.notDeepEqual(tints[0],tints[1]);
console.log('Regional palette checks passed',tints.map(t=>t.map(v=>v.toFixed(3))));
