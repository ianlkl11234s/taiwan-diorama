import assert from 'node:assert/strict';
import { largestGaps, waterChanges, waterSummary } from './cover-gaps.mjs';
const model=[0,0,0,80, 0,0,80,80, 80,80,80,0];
const ref=  [0,0,80,1, 80,0,0,1, 1,1,80,0];
// No row wrapping, diagonal connections, unknown pixels or joining opposite signs.
assert.deepEqual(largestGaps(model,ref,4),{
  miss:{cells:1,box:[2,0,3,1]},extra:{cells:2,box:[3,0,4,2]}
});
assert.deepEqual(largestGaps(ref,ref,4),{miss:null,extra:null});
assert.equal(largestGaps(new Uint8Array(25600),new Uint8Array(25600).fill(80)).miss.cells,25600);
assert.throws(()=>largestGaps([80],[],1));
assert.deepEqual(waterChanges(
  [1,80,80,1,80,40,80,1], [80,1,1,80,1,1,80,80], [80,1,80,1,0,1,1,0]
),{recovered:1,removedExtra:1,newMiss:1,newExtra:1,unobserved:2});
assert.throws(()=>waterChanges([80],[1],[]),/Misaligned/);

assert.deepEqual(waterSummary([null,{hit:0,miss:0,extra:0},{hit:3,miss:1,extra:0},{hit:1,miss:0,extra:1}]),
 {sites:2,passed:1,pooled:4/6,mean:.625});
assert.equal(waterSummary([{hit:74999,miss:25001,extra:0}]).passed,0);
assert.equal(waterSummary([]).mean,null);
console.log('Cover gap checks passed');
